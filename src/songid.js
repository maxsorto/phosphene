// Song ID: names what is playing, and is honest about how sure it is.
//
// States (songId.state):
//   off          Song ID is disabled or the source is the demo beat
//   quiet        a real gap of silence; waiting for music
//   listening    music is playing, collecting enough seconds to ask (stage 0: 4 s, 1: 8 s, 2: 12 s)
//   identifying  a fingerprint is on its way to the service, and the screen says so
//   known        a song is named and nothing says it has changed
//   suspect      the song has probably changed (a skip, or a learned song that stopped sounding like itself);
//                a check runs within a few seconds, always
//   unknown      asked and got no answer; keeps listening and retries with a back-off
//
// Two things can name a song.
//
// The song library (library.js, in the worker) hears every second of audio and knows the songs this device
// has heard before by their sound. A song it knows is named in two or three seconds with no network, and
// then followed: the library says every second whether the song is still where it should be, so nothing
// needs asking, a seek is seen at once, and the lyrics keep exact time.
//
// The recognition service names everything else. A first answer from a short listen is shown at once and
// checked a few seconds later with a longer one, because four seconds of an intro can sound like another
// song. While a new song plays, a quiet check every so often says where in the song we are; each one that
// agrees with the clock lets the library file what it heard in between, which is how it learns.
//
// Checks that the listener should not notice are quiet: the state stays `known`, the name and the lyrics stay
// up, and only an answer naming another song changes anything. Hints that the song may have changed (tempo,
// timbre, key) only ever cause a quiet check. Only the fingerprint (spectral peaks) leaves the device.

const STAGES = [4, 8, 12];           // seconds of music to send on each try
const RETRY_GAP = 30, RETRY_MAX = 6, LONG_GAP = 120, SILENCE = 1.5;
const FALLBACK_LENGTH = 240;         // when the duration is unknown, assume four minutes
const CLUE_WINDOW = 12, MIN_GAP = 20, FALSE_ALARM_COOL = 90;
const DOUBT_DELAY = 4, CHECK_SPACING = 10, AFTER_GAP = 5, FETCH_TIMEOUT = 15000, WORKER_TIMEOUT = 8000;
const WEIGHT = { silence: 9, gap: 4, tempo: 2, timbre: 2, chroma: 2, grid: 2, key: 1 };
const CONFIRM_AFTER = 3;             // a first answer from a short listen is checked again this much later, once eight seconds are in
const REST = 120, REST_MAX = 900;    // the service said we ask too often: no lookups for this long, twice as long each time it says so again
const QUIET_SPACING = 25, SPACING_MAX = 100;   // quiet checks on a hint are this far apart; farther after each false alarm
const EARLY = [10, 20];              // a new name is checked again this soon, then this much later: an intro can belong to two songs (a sample, a remix)
const LEARN_EVERY = 45;              // while a song is being learned, a quiet check this often says where in it we are
const LOST = 4;                      // seconds a learned song may not sound like itself before it is doubted
const FOLLOWED = 5;                  // the library counts as following the song if it confirmed it this recently

const skip = c => c.kind === 'gap' || c.kind === 'silence';
const norm = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
// A title without what tells one release from another: "Song (Instrumental)", "Song - Remastered 2011".
const base = s => norm(String(s || '').replace(/\s*[([][^)\]]*[)\]]/g, ' ').replace(/\s+[-\u2013]\s+.*$/, '')) || norm(s);
const plain = m => norm(m.title) === base(m.title);
// The same song: the same recording, or another release of it (the service keeps several of many songs
// and answers with any of them for the same audio).
export const sameSong = (a, b) => !!a && !!b && (String(a.key) === String(b.key) || (!!base(a.title) && base(a.title) === base(b.title) && norm(a.artist) === norm(b.artist)));
// What the library remembers of a song besides its sound.
export const describe = m => ({ title: m.title, artist: m.artist, album: m.album, year: m.year, genre: m.genre, art: m.art, bg: m.bg, url: m.url, isrc: m.isrc, apple: m.apple, duration: m.duration });

export class SongID {
  constructor(audio, { onMatch = () => {}, onState = () => {}, onError = () => {}, onLibrary = () => {}, onTick = () => {}, endpoint = '/api/recognize' } = {}) {
    this.audio = audio; this.onMatch = onMatch; this.onState = onState; this.onError = onError; this.onLibrary = onLibrary; this.onTick = onTick; this.endpoint = endpoint;
    this.enabled = false; this.busy = false; this.match = null; this.gen = 0;
    this.debug = /[?&]debug/.test(location.search);
    this.useLibrary = !/[?&]library=0/.test(location.search);
    this.library = { songs: 0, landmarks: 0, bytes: 0, persist: false };
    this.counts = { asked: 0, quiet: 0, library: 0 };                  // requests sent, how many of them quiet, songs the library named
    this.reqId = 0; this.pending = new Map();
    this.worker = new Worker(new URL('./songid-worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = e => {
      const d = e.data;
      if (d.id) { const p = this.pending.get(d.id); if (p) { this.pending.delete(d.id); p(d); } }
      else if (d.type === 'tick') this.onTick();
      else if (d.type === 'heard') this.onHeard(d);
      else if (d.type === 'library') { this.library = { songs: d.songs, landmarks: d.landmarks, bytes: d.bytes, persist: d.persist }; this.onLibrary(this.library); }
      else if (d.type === 'list' && this.listed) { this.listed(d.songs); this.listed = null; }
    };
    addEventListener('pagehide', () => this.post({ type: 'save' }));
    this.state = 'off'; this.stateSince = 0; this.heard = 0; this.fed = 0;
    this.reset();
  }

  post(msg, transfer) { this.worker.postMessage(msg, transfer || []); }
  log(...a) { if (this.debug) console.log('[songid]', ...a); }

  // Forget the current song and start listening afresh (new source, toggled on).
  reset() {
    const now = performance.now() / 1000;
    this.gen++;
    this.match = null; this.confirmed = false; this.anchor = null; this.stage = 0; this.failures = 0; this.nextTry = 0; this.musicSince = 0;
    this.expectedEnd = 0; this.clues = []; this.lastTry = 0; this.falseAlarmT = -1e9; this.lastTimbreClue = 0; this.lastChromaClue = 0; this.matchT = 0;
    this.gapAt = 0; this.gapWait = 0; this.suspectAt = 0; this.doubting = false; this.confirmAt = 0; this.learnAt = 0; this.spacing = QUIET_SPACING; this.noAnswer = 0;
    this.okT = -1e9; this.covered = 0; this.lostCool = 0; this.lostBack = 45; this.lostDoubt = false; this.rival = null; this.early = 9; this.hintAt = 0; this.lastHint = -1e9;
    this.fed = this.audio.tapTotal || 0;
    this.post({ type: 'none' }); this.post({ type: 'cut', at: now });
    this.setState(this.active ? 'listening' : 'off');
  }

  get active() { return this.enabled && this.audio.source !== 'demo' && !!this.audio.tap; }
  get need() { return STAGES[Math.min(this.stage, STAGES.length - 1)]; }
  // Where in the song we should be at this moment, by the clock (on the library's timeline).
  expected(at) { return this.anchor ? this.anchor.pos + (at - this.anchor.at) : null; }
  // The library heard the song where it should be a moment ago.
  followed(now) { return now - this.okT < FOLLOWED; }

  setState(s, now = performance.now() / 1000) {
    if (s === this.state) return;
    this.log(this.state, '->', s, this.match ? '(' + this.match.title + ')' : '');
    if (s !== 'suspect' && s !== 'identifying') this.doubting = false;
    this.state = s; this.stateSince = now;
    this.onState(s, now);
  }

  // Hand the worker the audio that arrived since last time, about once a second.
  pump() {
    const a = this.audio, rate = a.tapRate, n = Math.min(a.tapTotal - this.fed, a.tapFilled);
    if (n < rate) return;
    this.fed = a.tapTotal;
    if (!this.useLibrary) return;
    const samples = a.lastSamples(n);
    this.post({ type: 'feed', samples, rate, at: performance.now() / 1000 }, [samples.buffer]);
  }

  // A hint that the song may have changed. Weights add up within CLUE_WINDOW seconds.
  clue(kind, now = performance.now() / 1000) {
    if (!this.active) return;
    this.log('clue', kind);
    const c = { t: now, w: WEIGHT[kind] || 1, kind };
    if (skip(c)) this.post({ type: 'cut', at: now });       // what came before the gap says nothing about what plays now
    if (!this.match) {
      // still searching: a skip means the excerpt would straddle two songs, so start the listen over
      if (skip(c)) { this.musicSince = now; this.stage = 0; this.nextTry = 0; }
      return;
    }
    this.clues.push(c);
    if (!skip(c)) return;                                   // the rest are weighed in update(), and only ever cause a quiet check
    this.gapAt = now;
    // a skip. The library, if it was following the song, says within seconds whether it goes on;
    // otherwise the name is doubted (it stays up, dimmed, and the lyrics wait) until the service has said
    if (this.covered >= 0.8 && this.followed(now)) this.gapWait = now + 4;
    else this.doubt(now);
  }
  // How much it takes for a quiet check: a medium hint; two of them for a while after a false alarm.
  doubtLevel(now) { return now - this.falseAlarmT < FALSE_ALARM_COOL ? 3 : 2; }
  doubt(now) { if (this.state !== 'known') return; this.suspectAt = now; this.doubting = true; this.setState('suspect', now); }
  // When the owed check will run: a short delay after the doubt began, spaced from the
  // last check, and after a skip only once a few seconds of the new song are in.
  checkAt() {
    return Math.max((this.suspectAt || 0) + DOUBT_DELAY, this.lastTry + CHECK_SPACING, this.gapAt ? this.gapAt + AFTER_GAP : 0);
  }
  evidence(now) {
    this.clues = this.clues.filter(c => now - c.t < CLUE_WINDOW);
    return this.clues.reduce((s, c) => s + c.w, 0);
  }
  // When the song should be over, and when the next quiet position check is due (one of them shortly before the end).
  plan(m, at, first = false) {
    this.expectedEnd = at + Math.max(15, (m.duration || FALLBACK_LENGTH) - (m.pos || 0)) + 2;
    if (first) this.early = 0;
    this.learnAt = at + (EARLY[this.early++] || LEARN_EVERY);
    if (this.learnAt > this.expectedEnd - 14) this.learnAt = Math.max(at + 15, this.expectedEnd - 14);
  }
  // The song is over (silence, or its known length ran out): drop it, listen for the next.
  songEnded(at, next = 'listening') {
    this.gen++;                                             // an answer still on its way is about a song that has gone
    this.match = null; this.confirmed = false; this.anchor = null; this.expectedEnd = 0; this.stage = 0; this.failures = 0; this.nextTry = 0; this.musicSince = at;
    this.clues = []; this.gapAt = 0; this.gapWait = 0; this.suspectAt = 0; this.noAnswer = 0; this.okT = -1e9; this.covered = 0;
    this.post({ type: 'none' }); this.post({ type: 'cut', at });
    this.audio.features.resetProfile?.();
    this.onMatch(null, true);
    this.setState(next, at);
  }
  // Stop claiming the song (the checks stopped finding it). wrong: the name was never right, so nothing heard under it is kept.
  drop(t, wrong) {
    this.gen++;
    this.post({ type: wrong ? 'wrong' : 'none' });
    this.match = null; this.confirmed = false; this.anchor = null; this.expectedEnd = 0; this.clues = []; this.gapAt = 0; this.gapWait = 0; this.suspectAt = 0; this.noAnswer = 0;
    this.okT = -1e9; this.covered = 0;
    this.onMatch(null, true);
    this.stage = 1; this.musicSince = t - Math.min(this.audio.tapSeconds, 6); this.nextTry = t + 2;
    this.setState('unknown', t);
  }

  update(now) {
    if (!this.active) { if (this.state !== 'off') this.reset(); return; }
    if (this.state === 'off') { this.fed = this.audio.tapTotal; this.setState('listening', now); }
    this.pump();
    const f = this.audio.features.f;

    if (f.quiet && f.quietFor > SILENCE) {                 // a real gap: whatever played is over
      if (this.state !== 'quiet') {
        if (this.match) this.songEnded(now, 'quiet'); else this.gen++;
        this.musicSince = 0;
        this.setState('quiet', now);
      }
      return;
    }
    if (!this.musicSince) this.musicSince = now;
    this.heard = Math.min(now - this.musicSince, this.audio.tapSeconds);
    const heard = this.heard;
    if (this.state === 'quiet') this.setState('listening', now);
    if (this.debug && now - (this.debugT || 0) > 2) {
      this.debugT = now;
      console.log('[songid]', this.state, { heard: +heard.toFixed(1), stage: this.stage, rms: +(this.audio.rms || 0).toFixed(4), evidence: this.evidence(now), song: this.match?.title || null,
        sure: this.confirmed, covered: +this.covered.toFixed(2), followed: this.followed(now), ...this.counts });
    }

    if (this.match) {
      const followed = this.followed(now);
      // its length ran out. A song the library still hears is not over, whatever the length on record says
      if (this.expectedEnd && now > this.expectedEnd && !followed) { this.songEnded(this.expectedEnd); return; }
      if (f.shiftFor > 3 && now - this.lastTimbreClue > MIN_GAP) { this.lastTimbreClue = now; this.clue('timbre', now); }
      if (f.chromaShiftFor > 3 && now - this.lastChromaClue > MIN_GAP) { this.lastChromaClue = now; this.clue('chroma', now); }
      if (this.gapWait && now >= this.gapWait) {            // a skip in a song the library was following, and it has not heard it since
        this.gapWait = 0;
        if (this.okT < this.gapAt) this.doubt(now); else this.gapAt = 0;
      }
      if (this.busy) return;
      if (this.state === 'suspect') {
        // no lookups for now, so the doubt cannot be settled: better no name than a doubtful one (the library may still name it)
        if (now < (this.restUntil || 0)) { if (now - this.stateSince > 8) this.drop(now, false); return; }
        // doubt is a promise to check: send the newest audio (only what came after a skip)
        if (now >= this.checkAt() && heard >= 5) { const since = this.gapAt ? now - this.gapAt : 99; this.clues = []; this.ask(Math.min(8, since, heard), now, { reason: 'change' }); }
        return;
      }
      if (this.state !== 'known') return;
      // a name from a short listen: ask again with more audio before trusting it
      if (!this.confirmed) { if (now >= this.confirmAt && heard >= 8) this.ask(this.noAnswer ? 12 : 8, now, { quiet: true, reason: 'confirm' }); return; }
      if (followed && this.covered >= 0.8) { this.clues = []; return; }     // the library is the judge of a song it knows
      if (heard < 8) return;
      // enough hints that something changed: ask quietly, but only once five seconds of what came after them
      // are in, and send only those (an excerpt from before a seek or a crossfade would say nothing changed)
      const hinted = this.evidence(now) >= this.doubtLevel(now);
      if (!hinted) this.hintAt = 0; else this.hintAt = Math.max(this.hintAt, (this.clues.findLast(c => c.w >= 2) || this.clues[this.clues.length - 1]).t);
      if (hinted && now - this.lastHint >= this.spacing && now - this.lastTry >= CHECK_SPACING) {
        if (now >= this.hintAt + AFTER_GAP) { const since = now - this.hintAt + 0.5; this.clues = []; this.hintAt = 0; this.lastHint = now; this.ask(Math.min(8, since), now, { quiet: true, reason: 'change' }); }
      }
      else if (now >= this.learnAt && (this.rival || now - this.lastTry >= CHECK_SPACING) && (this.useLibrary || this.rival || this.clues.length)) this.ask(8, now, { quiet: true, reason: 'learn' });
      return;
    }
    if (this.busy) return;
    if (this.stage < STAGES.length) {
      if (heard >= STAGES[this.stage] && now >= this.nextTry) this.ask(STAGES[this.stage], now);
    } else if (now >= this.nextTry && heard >= 12) this.ask(12, now);
  }

  // What the library heard in the last second: { hit, cur }.
  onHeard(d) {
    if (!this.active || !this.useLibrary || this.state === 'quiet') return;
    const now = d.at, m = this.match, c = m && d.cur && String(d.cur.key) === String(m.key) ? d.cur : null;
    if (c) this.covered = c.covered;
    if (c && c.near) {
      // the song is where it should be
      this.okT = now; this.clues = []; this.noAnswer = 0; this.lostDoubt = false;
      if (now > this.gapAt + 1) { this.gapAt = 0; this.gapWait = 0; }
      if (!this.confirmed && c.sole) { this.confirmed = true; this.post({ type: 'song', key: m.key, at: now, learn: true }); }   // the library knows this recording, and no other like it: a second opinion
      const exp = this.expected(now);
      if (exp === null || Math.abs(c.pos - exp) > 0.25) this.move(c.pos, now);       // keep the clock honest (a stream that stuttered)
      if (this.state === 'suspect' && !this.busy) this.setState('known', now);
      return;
    }
    if (d.hit) {
      const h = d.hit;
      if (m && String(h.key) === String(m.key)) {
        // the same song, somewhere else in it: a seek, or a loop back. Only where the library knows the place we
        // thought we were: in a stretch it never heard, a later verse sounding like an earlier one is no seek
        if (!c || (c.covered < 0.8 && this.anchor)) return;
        this.log('moved to', h.pos.toFixed(1));
        this.okT = now; this.confirmed = true; this.clues = []; this.gapAt = 0; this.gapWait = 0; this.noAnswer = 0;
        this.move(h.pos, h.at);
        if (this.state === 'suspect' && !this.busy) this.setState('known', now);
      } else this.adopt(h, now);
      return;
    }
    // a learned song that has not sounded like itself for a few seconds: it has gone, or gone somewhere the library never heard
    if (c && c.lost >= LOST && this.state === 'known' && this.confirmed && now >= this.lostCool && !this.busy) {
      this.log('lost for', c.lost.toFixed(1));
      this.lostDoubt = true; this.gapAt = now - c.lost;
      this.doubt(now); this.suspectAt = now - DOUBT_DELAY; this.lastTry = Math.min(this.lastTry, now - CHECK_SPACING);
    }
  }
  // The song is at `pos` (library timeline) at time `at`: move the clock there, and tell the lyrics and the library.
  move(pos, at) {
    const m = this.match;
    this.anchor = { pos, at };
    this.match = { ...m, pos: pos + (m.shift || 0), at, alt: [] };
    this.expectedEnd = at + Math.max(15, (m.duration || FALLBACK_LENGTH) - this.match.pos) + 2;
    this.post({ type: 'song', key: m.key, pos, at, exact: true, learn: true });
    this.onMatch(this.match, false);
  }
  // The library named the song.
  adopt(h, now) {
    const cur = this.match, meta = h.meta || {}, exp = this.expected(h.at);
    // what was being filed under the other name is not kept if that name was unsure, is another release of this
    // song, or was this same piece of music all along (the song is where the clock says the other one would be)
    const wrong = !!cur && (!this.confirmed || sameSong(cur, meta) || (exp !== null && !this.gapAt && Math.abs(h.pos - exp) < 2));
    if (wrong) this.post({ type: 'wrong' });
    this.gen++; this.counts.library++;
    const m = { ...meta, key: h.key, offset: null, at: h.at, pos: h.pos + (meta.shift || 0), alt: [], lib: true, instead: wrong ? cur.key : null };
    this.match = m; this.confirmed = true; this.anchor = { pos: h.pos, at: h.at }; this.okT = now; this.covered = 1;
    this.stage = STAGES.length; this.failures = 0; this.noAnswer = 0; this.clues = []; this.gapAt = 0; this.gapWait = 0; this.suspectAt = 0;
    this.spacing = QUIET_SPACING; this.lostDoubt = false; this.matchT = now; this.rival = null;
    this.audio.features.resetProfile?.();
    this.plan(m, h.at); this.learnAt = now + 8;
    this.post({ type: 'song', key: h.key, pos: h.pos, at: h.at, exact: true, learn: true });
    this.onMatch(m, true);
    this.setState('known', now);
  }
  // The lyrics settled on where the song is (the service can report another release's clock). Remember the
  // difference with the song, so the library can put the lyrics in the right place next time by itself.
  lyricPosition(p, now) {
    const m = this.match, exp = this.expected(now);
    if (!m || exp === null || !Number.isFinite(p)) return;
    const s = Math.round((p - exp) * 20) / 20;
    if (Math.abs(s - (m.shift || 0)) < 1) return;
    m.shift = Math.abs(s) < 1 ? 0 : s;
    this.post({ type: 'meta', key: m.key, meta: { shift: m.shift } });
  }

  // The identify button.
  identify(seconds, now = performance.now() / 1000, manual = false) { return this.ask(seconds, now, { manual, reason: 'asked' }); }

  // Ask the service. quiet: nobody should notice (the state does not change, and a failure is not announced).
  async ask(seconds, now = performance.now() / 1000, { quiet = false, reason = 'new', manual = false } = {}) {
    if (!this.audio.tap || this.busy) return;
    if (now < (this.restUntil || 0)) { if (manual) this.onError('Too many lookups for now. Trying again in a minute or two'); else { this.nextTry = this.restUntil; this.lastTry = this.restUntil - 30; this.confirmAt = this.learnAt = this.restUntil; } return; }
    const avail = this.audio.tapSeconds;
    if (avail < 3) { if (manual) this.onError('Not enough audio yet'); return; }
    this.busy = true; this.lastTry = now; this.counts.asked++; if (quiet) this.counts.quiet++;
    const gen = this.gen, before = this.state;
    this.log('ask', reason, quiet ? '(quiet)' : '', seconds.toFixed(1) + ' s');
    if (!quiet) this.setState('identifying', now);
    const settle = t => { if (this.state === 'identifying') this.setState(this.match ? 'known' : before === 'identifying' || before === 'suspect' ? 'listening' : before, t); };
    try {
      const samples = this.audio.lastSeconds(Math.min(seconds, avail));
      const heardAt = performance.now() / 1000, took = samples.length / this.audio.tapRate;   // the excerpt ends now
      const sig = await this.fingerprint(samples);
      if (sig.error) throw new Error(sig.error);
      const r = await fetch(this.endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uri: sig.uri, samplems: sig.samplems, language: navigator.language?.slice(0, 5) }),
        signal: AbortSignal.timeout(FETCH_TIMEOUT),
      });
      if (r.status === 429) throw Object.assign(new Error('Too many lookups for now'), { name: 'Busy' });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'service ' + r.status);
      const data = await r.json(), t = performance.now() / 1000;
      this.rest = 0;
      if (gen !== this.gen) { settle(t); return; }           // the song changed or stopped while we were asking
      this.answer(data.match, { t, heardAt, took, quiet, reason, asked: now });
      if (this.match && this.clues.some(skip)) this.doubt(t);            // a skip while we were asking: the answer may be about the song before it
    } catch (e) {
      const t = performance.now() / 1000;
      if (this.debug) console.warn('[songid] error', e);
      // back off. The library goes on naming the songs it knows in the meantime
      const busy = e.name === 'Busy', wait = busy ? (this.rest = Math.min(REST_MAX, (this.rest || REST / 2) * 2)) : 60;
      this.restUntil = busy ? t + wait : 0;
      if (gen === this.gen || busy) {
        this.nextTry = t + wait; this.lastTry = t + wait - 30; this.clues = []; this.confirmAt = t + Math.max(30, wait); this.learnAt = Math.max(this.learnAt, t + wait);
        if (!quiet || (busy && wait === REST)) this.onError(busy ? 'Too many lookups for now. Songs it knows by ear still show' : e.name === 'TimeoutError' ? 'Song ID timed out' : e.message);
      }
      settle(t);
    } finally {
      this.busy = false;
    }
  }

  // The service's answer (m, or null for none) to an excerpt of `took` seconds that ended at `heardAt`.
  answer(m, { t, heardAt, took, quiet, reason, asked }) {
    const cur = this.match, fresh = this.clues.filter(c => c.t > asked);   // hints that arrived while we were asking still count
    const wasSure = this.confirmed, skipped = !!this.gapAt && !this.lostDoubt;      // read now: both are reset below
    if (m) {
      // where the song was when the excerpt ended (the offset is where the excerpt began), and the other
      // candidates when the audio matched more than one recording: what the lyrics keep time from
      m.at = heardAt; m.pos = Number.isFinite(m.offset) ? m.offset + took : null;
      m.alt = (Array.isArray(m.offsets) ? m.offsets : []).filter(Number.isFinite).map(o => o + took);
      this.noAnswer = 0; this.failures = 0; this.stage = STAGES.length; this.clues = fresh; this.suspectAt = 0;
      if (!fresh.some(skip)) { this.gapAt = 0; this.gapWait = 0; }
      const exp = this.expected(heardAt), cands = Number.isFinite(m.pos) ? [m.pos, ...m.alt] : [];
      const best = exp === null || !cands.length ? m.pos : cands.reduce((a, b) => Math.abs(b - exp) < Math.abs(a - exp) ? b : a);   // of the positions offered, the one nearest where the clock says we are
      const fam = cur && sameSong(cur, m), other = fam && String(cur.key) !== String(m.key);
      const swap = other && plain(m) && !plain(cur);         // the plain release of a song we showed as "(Instrumental)" or the like: take its name
      if (fam && !swap) {
        // still the same song. Somewhere else in it (a seek)?
        const moved = !other && Number.isFinite(m.pos) && (exp === null || Math.abs(best - exp) >= 1.5);
        if (reason === 'change' && moved) this.spacing = QUIET_SPACING;      // the hints were right
        else if (reason === 'change') {                      // the hints lied: ask less eagerly for a while
          if (quiet) { this.falseAlarmT = t; this.spacing = Math.min(SPACING_MAX, this.spacing * 1.4); }
          if (this.lostDoubt) { this.lostCool = t + this.lostBack; this.lostBack = Math.min(360, this.lostBack * 2); }
        }
        this.lostDoubt = false; this.confirmed = true; this.rival = null;
        if (!other && Number.isFinite(m.pos)) {
          if (moved) this.anchor = { pos: m.pos, at: heardAt };
          if (cur.shift) m.shift = cur.shift;
          this.match = m;
          this.plan(m, heardAt, reason === 'confirm');       // a name that is seconds old gets one more early check
          this.post({ type: 'song', key: m.key, meta: describe(m), pos: moved ? m.pos : exp, at: heardAt, upTo: heardAt - took + 1, learn: this.useLibrary });
          this.onMatch(m, false);
        } else {
          // another release of the song on screen: its clock may not be ours, so only the name is confirmed
          this.learnAt = t + LEARN_EVERY;
          this.post({ type: 'song', key: cur.key, at: heardAt, learn: this.useLibrary });
        }
        this.setState('known', t);
        return;
      }
      // another name. A song the library is following right now is not given up for one answer
      if (cur && !swap && this.followed(t)) { this.learnAt = t + LEARN_EVERY; this.setState('known', t); return; }
      // the same piece of music under a better name (the first answer was wrong, or an intro two songs share):
      // the new song is exactly where the clock says the old one would be, and nothing skipped
      const same = !!cur && exp !== null && cands.length > 0 && !skipped && Math.abs(best - exp) < 2;
      // a sure name, no skip, and a quiet check names something else somewhere else: wait for a second answer to say so too
      if (cur && this.confirmed && quiet && !same && !swap && !(this.rival && sameSong(this.rival, m))) {
        this.log('a second opinion on', m.title);
        this.rival = { key: m.key, title: m.title, artist: m.artist }; this.learnAt = t + 3;
        this.setState('known', t);
        return;
      }
      this.rival = null;
      if (same) m.instead = cur.key;                         // the history corrects the name it wrote down
      this.match = m; this.confirmed = took >= 7.5; this.confirmAt = t + CONFIRM_AFTER;
      this.anchor = Number.isFinite(m.pos) ? { pos: same ? best : m.pos, at: heardAt } : null;
      this.spacing = QUIET_SPACING; this.lastHint = -1e9; this.okT = -1e9; this.covered = 0; this.lostDoubt = false; this.matchT = t;
      if (!same) this.audio.features.resetProfile?.();
      this.plan(m, heardAt, true);
      if (same && this.useLibrary) { this.confirmed = true; this.log('the same music is', m.title); this.post({ type: 'rename', key: m.key, meta: describe(m), pos: best, at: heardAt }); }
      else {
        if (cur && !wasSure) this.post({ type: 'wrong' });      // the first answer was wrong: nothing heard under it is kept
        this.post({ type: 'song', key: m.key, meta: describe(m), pos: m.pos, at: heardAt, learn: this.confirmed && this.useLibrary });
      }
      this.onMatch(m, true);
      this.setState('known', t);
      return;
    }
    // no answer
    if (!cur) {
      this.stage++;
      if (this.stage >= STAGES.length) {
        this.failures++;
        this.nextTry = t + (this.failures > RETRY_MAX ? LONG_GAP : RETRY_GAP);
        this.setState('unknown', t);
      } else { this.nextTry = t + 0.5; this.setState('listening', t); }
      return;
    }
    this.noAnswer++;
    if (reason === 'confirm') {
      // the longer listen did not find the song the short one named: once more with more audio, then let it go
      if (this.noAnswer >= 2) this.drop(t, true); else this.confirmAt = t + 4;
    } else if (quiet) {
      // the service did not know this stretch. That happens inside songs it knows (a break, a quiet part),
      // so the name goes only when it keeps happening
      if (this.noAnswer >= (reason === 'change' ? 2 : 3)) this.drop(t, false);
      else { this.learnAt = t + 12; this.clues = fresh.concat({ t, w: 2, kind: 'none' }); this.lastTry = t + 12 - this.spacing; }
    } else if (reason === 'change' && this.noAnswer < 2) {
      // after a skip, nothing found in the first few seconds: listen a little longer before giving up the name
      this.suspectAt = t; this.doubting = true; this.setState('suspect', t);
    } else this.drop(t, false);
  }

  fingerprint(samples) {
    return new Promise(res => {
      const id = ++this.reqId;
      this.pending.set(id, res);
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); res({ error: 'fingerprint timed out' }); } }, WORKER_TIMEOUT);
      this.post({ id, samples, rate: this.audio.tapRate }, [samples.buffer]);
    });
  }

  // While the page is not drawing there are no frames to run on: the worker keeps time instead (its timers are not slowed down).
  ticks(on) { this.post({ type: 'ticks', on }); }
  // The songs remembered, newest first: [{ key, title, artist, plays, last, seconds }].
  list() { return new Promise(res => { this.listed = res; this.post({ type: 'list' }); }); }
  // Forget every remembered song.
  forget() { this.post({ type: 'clear' }); }
}
