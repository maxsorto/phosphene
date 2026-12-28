// The song library: what phosphene has heard before, kept on this device.
//
// Every song Song ID names is remembered by its sound. While it plays, the audio is boiled down to
// landmarks (pairs of spectral peaks: two frequencies and the time between them, the method Shazam
// made famous) and those are filed under the song with the second they were heard at. The next time
// the same recording plays, a few seconds of it land on the same landmarks at the same spacing, and
// that names the song and says exactly where in it we are, with no network and no waiting.
//
// It is used three ways:
//   find     nothing is known: which song in the library is this, and where in it?
//   verify   a song is known: is this still it, and is the position still right?
//   learn    a song is known: file what is being heard, for next time
//
// Only landmarks are kept (a few dozen small numbers a second). They cannot be turned back into sound.
// Works in a Worker and in Node. Storage is someone else's job (see songid-worker.js).

export const RATE = 8000, N = 512, HOP = 256, FPS = RATE / HOP;      // 31.25 frames a second
const LO = 8, HI = 244;                  // bins searched for peaks: 125 Hz to 3.8 kHz
const SPAN_F = 12, SPAN_T = 4;           // a peak is the loudest point this many bins and frames around
const PER_FRAME = 5;                     // at most this many peaks in one frame
const FAN = 3, MAX_DT = 63, MAX_DF = 63; // each peak pairs with the three before it, up to two seconds back
const WINDOW = 8;                        // seconds of landmarks kept for queries
const TAU = Math.PI * 2;

// ---- signal: any sample rate in, 8 kHz frames out ----
function lowpass(f, rate, q) {
  const w = TAU * f / rate, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
  return { b0: (1 - c) / 2 / a0, b1: (1 - c) / a0, b2: (1 - c) / 2 / a0, a1: -2 * c / a0, a2: (1 - al) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
}
const WIN = new Float32Array(N); for (let i = 0; i < N; i++) WIN[i] = 0.5 - 0.5 * Math.cos(TAU * (i + 0.5) / N);
const REV = new Uint16Array(N); for (let i = 0; i < N; i++) { let r = 0, x = i; for (let b = 0; b < 9; b++) { r = (r << 1) | (x & 1); x >>= 1; } REV[i] = r; }
const TR = new Float32Array(N / 2), TI = new Float32Array(N / 2);
for (let i = 0; i < N / 2; i++) { TR[i] = Math.cos(-TAU * i / N); TI[i] = Math.sin(-TAU * i / N); }
const re = new Float32Array(N), im = new Float32Array(N);

// Turns a stream of audio into landmarks: { h: hash, f: frame } pairs, frames counted from the stream's start.
export class Landmarks {
  constructor(rate = 48000) { this.reset(rate); }
  reset(rate = this.rate) {
    this.rate = rate;
    this.lp = [lowpass(3300, rate, 0.541), lowpass(3300, rate, 1.307)];      // fourth-order Butterworth
    this.step = rate / RATE; this.phase = 0; this.prev = 0;
    this.buf = new Float32Array(N); this.fill = 0; this.sinceHop = 0;
    this.frames = 0;                                 // frames made so far
    this.spec = Array.from({ length: 2 * SPAN_T + 1 }, () => new Float32Array(HI + SPAN_F + 1));
    this.peaks = [];                                 // recent peaks, [frame, bin] pairs flattened, oldest first
    this.h = []; this.f = [];                        // recent landmarks, for queries
    this.samples = 0;                                // input samples taken so far
  }

  // samples at this.rate. Calls out(hash, frame) for every new landmark.
  push(chunk, out) {
    const lp = this.lp, step = this.step;
    let phase = this.phase, prev = this.prev;
    for (let i = 0; i < chunk.length; i++) {
      let x = chunk[i];
      for (let j = 0; j < 2; j++) { const s = lp[j], y = s.b0 * x + s.b1 * s.x1 + s.b2 * s.x2 - s.a1 * s.y1 - s.a2 * s.y2; s.x2 = s.x1; s.x1 = x; s.y2 = s.y1; s.y1 = Math.abs(y) < 1e-20 ? 0 : y; x = y; }
      // one output sample each time the input has moved `step` samples on, taken between the last two
      phase += 1;
      while (phase >= step) {
        phase -= step;
        const v = x - (x - prev) * (phase < 1 ? phase : 1);
        this.sample(v, out);
      }
      prev = x;
    }
    this.phase = phase; this.prev = prev; this.samples += chunk.length;
    // forget landmarks older than the query window
    const keep = this.frames - Math.ceil(WINDOW * FPS);
    let drop = 0; while (drop < this.f.length && this.f[drop] < keep) drop++;
    if (drop) { this.h.splice(0, drop); this.f.splice(0, drop); }
  }

  sample(v, out) {
    const buf = this.buf;
    if (this.fill < N) buf[this.fill++] = v;
    else { buf.copyWithin(0, 1); buf[N - 1] = v; }           // small and rare enough: 8000 moves of 512 floats a second
    if (this.fill < N || ++this.sinceHop < HOP) return;
    this.sinceHop = 0;
    this.frame(out);
  }

  frame(out) {
    const buf = this.buf;
    for (let i = 0; i < N; i++) { re[REV[i]] = buf[i] * WIN[i]; im[REV[i]] = 0; }
    for (let size = 2; size <= N; size <<= 1) {
      const half = size >> 1, stride = N / size;
      for (let start = 0; start < N; start += size) for (let k = 0; k < half; k++) {
        const wr = TR[k * stride], wi = TI[k * stride], a = start + k, b = a + half;
        const tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
    const ring = this.spec, R = ring.length, row = ring[this.frames % R];
    for (let b = 0; b < row.length; b++) row[b] = Math.log(1e-12 + re[b] * re[b] + im[b] * im[b]);
    const i = this.frames++;
    if (i < R - 1) return;
    // the frame in the middle of the ring now has SPAN_T frames either side of it
    const c = i - SPAN_T, mid = ring[c % R];
    let top = -Infinity; for (let b = LO; b < HI; b++) if (mid[b] > top) top = mid[b];
    if (top < -14) return;                                   // silence
    const found = [];
    for (let b = LO; b < HI; b++) {
      const v = mid[b];
      if (v < top - 6.5) continue;                           // more than 28 dB under the frame's loudest
      let peak = true;
      for (let d = 1; d <= SPAN_F && peak; d++) if (mid[b - d < 0 ? 0 : b - d] >= v || mid[b + d] > v) peak = false;
      for (let t = 1; t <= SPAN_T && peak; t++) {
        const before = ring[(c - t) % R], after = ring[(c + t) % R];
        for (let d = -SPAN_F; d <= SPAN_F; d++) { const bb = b + d < 0 ? 0 : b + d; if (before[bb] >= v || after[bb] > v) { peak = false; break; } }
      }
      if (peak) found.push(b);
    }
    if (found.length > PER_FRAME) found.sort((x, y) => mid[y] - mid[x]).splice(PER_FRAME);
    const peaks = this.peaks;
    while (peaks.length && peaks[0] < c - MAX_DT) peaks.splice(0, 2);
    for (const b of found) {
      // pair with the most recent peaks before it: the anchor's bin, the jump in pitch, the gap in time
      let made = 0;
      for (let k = peaks.length - 2; k >= 0 && made < FAN; k -= 2) {
        const dt = c - peaks[k], df = b - peaks[k + 1];
        if (dt < 1 || df > MAX_DF || df < -MAX_DF) continue;
        const hash = (peaks[k + 1] << 13) | ((df + 64) << 6) | dt;
        this.h.push(hash); this.f.push(peaks[k]);
        if (out) out(hash, peaks[k]);
        made++;
      }
    }
    for (const b of found) peaks.push(c, b);
  }

  // The landmarks of the last `seconds`, as a query.
  recent(seconds = WINDOW) {
    const from = this.frames - Math.ceil(seconds * FPS);
    let i = 0; while (i < this.f.length && this.f[i] < from) i++;
    return { h: this.h.slice(i), f: this.f.slice(i), end: this.frames };
  }
}

// ---- the library ----
const OFF = 512, SLOTS = 65536 + 2 * OFF;      // room for a query that began before the song did
const votes = new Uint16Array(SLOTS);

// One sorted block of a song's landmarks: h ascending, t the frame in the song each was heard at.
function block(h, t) {
  const order = Uint32Array.from(h, (_, i) => i).sort((a, b) => h[a] - h[b] || t[a] - t[b]);
  const H = new Uint32Array(order.length), T = new Uint16Array(order.length);
  for (let i = 0; i < order.length; i++) { H[i] = h[order[i]]; T[i] = t[order[i]]; }
  return { h: H, t: T };
}
function lower(a, x) { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; } return lo; }

export class Library {
  constructor({ max = 300 } = {}) { this.songs = new Map(); this.max = max; this.session = null; this.dirty = new Set(); this.gone = new Set(); }

  get size() { return this.songs.size; }
  has(key) { return this.songs.has(String(key)); }
  get(key) { return this.songs.get(String(key)) || null; }

  // A song as it is stored: { key, meta, plays, last, blocks: [{ h, t, id }], cov }
  put(song) { song.cov = song.cov || new Uint8Array(0); song.blocks = song.blocks || []; this.songs.set(String(song.key), song); }

  // How many of the query's landmarks line up with one song at one offset, and where that puts us:
  // song frame = stream frame + delta. With `expect` (a delta), also the best count within a third of a
  // second of it ("is the song still where we think it is") and the newest query frame that agreed with it
  // ("since when is it not"). `skip` leaves out one block (the one being written).
  score(song, q, { skip = null, expect = null } = {}) {
    const none = { n: 0, delta: 0, near: 0, nearDelta: expect || 0, last: -1 };
    if (!q.h.length || !song.blocks.length) return none;
    const f0 = q.f[0], touched = [], c0 = expect === null ? -1e9 : expect + f0 + OFF;
    let last = -1;                                           // the newest query frame that agreed with the expected offset
    for (const bl of song.blocks) {
      if (skip !== null && bl.id === skip) continue;
      const H = bl.h, T = bl.t;
      for (let i = 0; i < q.h.length; i++) {
        const x = q.h[i];
        for (let j = lower(H, x); j < H.length && H[j] === x; j++) {
          const d = T[j] - (q.f[i] - f0) + OFF;              // the song frame the query's first frame would sit on
          if (d < 1 || d >= SLOTS - 1) continue;
          if (!votes[d]++) touched.push(d);
          if (d - c0 < 3 && c0 - d < 3 && q.f[i] > last) last = q.f[i];
        }
      }
    }
    let n = 0, at = OFF;
    for (const d of touched) { const v = votes[d - 1] + votes[d] + votes[d + 1]; if (v > n || (v === n && votes[d] > votes[at])) { n = v; at = d; } }
    let near = 0, nearAt = 0;
    if (expect !== null) {
      const c = expect + f0 + OFF;
      for (let d = Math.max(1, c - 10); d <= Math.min(SLOTS - 2, c + 10); d++) { const v = votes[d - 1] + votes[d] + votes[d + 1]; if (v > near || (v === near && votes[d] > votes[nearAt])) { near = v; nearAt = d; } }
    }
    for (const d of touched) votes[d] = 0;
    return { n, delta: at - OFF - f0, near, nearDelta: near ? nearAt - OFF - f0 : expect || 0, last };
  }

  // Which song is this? The best and the runner-up, so the caller can judge how clear the win is.
  find(q, opts) {
    let best = null, second = 0;
    for (const song of this.songs.values()) {
      const s = this.score(song, q, opts);
      if (!best || s.n > best.n) { if (best) second = Math.max(second, best.n); best = { key: song.key, song, n: s.n, delta: s.delta }; }
      else second = Math.max(second, s.n);
    }
    return best ? { ...best, second } : null;
  }

  // How much of the song around these frames has been learned, 0..1.
  covered(song, fromFrame, toFrame) {
    const a = Math.max(0, Math.floor(fromFrame / FPS)), b = Math.floor(toFrame / FPS);
    if (b < a) return 0;
    let n = 0; for (let s = a; s <= b; s++) if (song.cov[s]) n++;
    return n / (b - a + 1);
  }

  // The seconds learned, counting a session still open (all but its last second, which may be cut short).
  coverage(song, s = this.session && this.session.song === song ? this.session : null) {
    if (!s || !s.seen.size) return song.cov;
    const secs = [...s.seen].sort((a, b) => a - b); secs.pop();
    if (!secs.length) return song.cov;
    const cov = new Uint8Array(Math.max(song.cov.length, secs[secs.length - 1] + 1)); cov.set(song.cov);
    for (const sec of secs) cov[sec] = 1;
    return cov;
  }
  // A song in the form it is stored in.
  stored(key) { const s = this.get(key); return s && { key: s.key, meta: s.meta, plays: s.plays, last: s.last, blocks: s.blocks, cov: this.coverage(s) }; }

  // ---- learning: one session per stretch of one song ----
  begin(key, meta, again = false) {
    this.end();
    key = String(key);
    let song = this.songs.get(key);
    if (!song) { song = { key, meta: {}, plays: 0, last: 0, blocks: [], cov: new Uint8Array(0) }; this.songs.set(key, song); }
    song.meta = { ...song.meta, ...meta }; if (!again) song.plays++; song.last = Date.now();
    this.session = { key, song, id: Date.now() + Math.random(), h: [], t: [], seen: new Set(), n0: 0 };
    this.dirty.add(key); this.trim();
  }
  // One landmark heard at this frame of the song. Seconds already learned are not learned twice.
  learn(hash, songFrame) {
    const s = this.session;
    if (!s || songFrame < 0 || songFrame > 65535) return;
    const sec = Math.floor(songFrame / FPS);
    if (s.song.cov[sec]) return;
    s.h.push(hash); s.t.push(songFrame); s.seen.add(sec);
  }
  // File what the session has so far as one block (replacing its earlier one), and mark the seconds it spans.
  commit() {
    const s = this.session;
    if (!s || s.h.length === s.n0) return false;
    s.n0 = s.h.length;
    const song = s.song, b = { ...block(s.h, s.t), id: s.id };
    const at = song.blocks.findIndex(x => x.id === s.id);
    if (at >= 0) song.blocks[at] = b; else song.blocks.push(b);
    this.dirty.add(s.key);
    return true;
  }
  // The session is over. Its seconds count as learned from now on (all but the last, which may be cut short).
  end() {
    const s = this.session;
    if (!s) return;
    this.commit(); this.session = null;
    const song = s.song;
    if (!song.blocks.length) { this.remove(s.key); return; }           // named but never learned: nothing worth keeping
    song.cov = this.coverage(song, s);
    if (!s.seen.size) return;
    if (song.blocks.length > 4) {                            // many short visits: fold them into one block
      const n = song.blocks.reduce((x, b) => x + b.h.length, 0), h = new Uint32Array(n), t = new Uint16Array(n);
      let o = 0; for (const b of song.blocks) { h.set(b.h, o); t.set(b.t, o); o += b.h.length; }
      song.blocks = [{ ...block(h, t), id: 0 }];
    }
    this.dirty.add(s.key);
  }
  // What this session learned was filed under the wrong song: throw it away (and the song, if that leaves nothing).
  unlearn() {
    const s = this.session;
    if (!s) return;
    this.session = null;
    const song = s.song;
    song.blocks = song.blocks.filter(b => b.id !== s.id); song.plays = Math.max(0, song.plays - 1);
    if (!song.blocks.length) this.remove(s.key); else this.dirty.add(s.key);
  }
  remove(key) { key = String(key); if (this.session?.key === key) this.session = null; if (this.songs.delete(key)) { this.dirty.delete(key); this.gone.add(key); } }
  // Over the limit: the songs not played for longest go first.
  trim() {
    if (this.songs.size <= this.max) return;
    const old = [...this.songs.values()].filter(s => s !== this.session?.song).sort((a, b) => a.last - b.last);
    for (const s of old.slice(0, this.songs.size - this.max)) this.remove(s.key);
  }
  stats() { let n = 0, songs = 0; for (const s of this.songs.values()) { if (s.blocks.length) songs++; for (const b of s.blocks) n += b.h.length; } return { songs, landmarks: n, bytes: n * 6 }; }
}

// ---- the listener: hears the audio as it plays, and answers two questions about it ----
//   hit   which library song is this, and where in it are we (asked of every second of audio)
//   cur   for the song we were told is playing: is it still where it should be
// It also does the learning. Landmarks wait in a queue and are filed under the song only up to a moment
// when its position was confirmed (by the recognition service or by the library itself) and agreed with
// where the clock said we should be. A seek or a wrong name therefore never files audio in the wrong place.
const SHORT = 3, LONG = 6;               // seconds: the short window notices a change fast, the long one hears through noise

export class Listener {
  constructor(lib) { this.lib = lib; this.lm = null; this.w0 = 0; this.cutF = 0; this.lastAt = 0; this.queue = []; this.cur = null; this.prev = null; }

  window(seconds, from) {
    const q = this.lm.recent(seconds);
    let i = 0; while (i < q.f.length && q.f[i] < from) i++;
    return i ? { h: q.h.slice(i), f: q.f.slice(i) } : q;
  }

  // About a second of audio that ended at wall-clock time `at` (seconds).
  feed(samples, rate, at, fresh) {
    if (!this.lm || this.lm.rate !== rate || fresh) { this.lm = new Landmarks(rate); this.w0 = null; this.cutF = 0; this.queue = []; this.prev = null; if (this.cur) this.cur.seen = -1; }
    const lm = this.lm, lib = this.lib, got = [], before = lm.frames;
    lm.push(samples, (h, f) => got.push(h, f));
    // when the stream's frame 0 was: audio arrives in bursts, so follow it gently. A hole in the audio
    // (the clock moved on and the stream did not) is a cut: what came before it is another moment.
    const w = at - lm.samples / rate;
    if (this.w0 === null) this.w0 = w;
    else if (Math.abs(w - this.w0) > 0.3) { this.w0 = w; this.cutF = before; this.prev = null; }
    else this.w0 += (w - this.w0) * 0.1;
    const w0 = this.w0, queue = this.queue; this.lastAt = at;
    for (let i = 0; i < got.length; i += 2) queue.push([got[i], w0 + got[i + 1] / FPS]);
    let old = 0; while (old < queue.length && queue[old][1] < at - 100) old++;
    if (old) queue.splice(0, old);

    let from = this.cutF;
    const rep = { at, hit: null, cur: null }, skip = lib.session ? lib.session.id : null, c = this.cur;
    if (c) {
      const expect = Math.round((c.a.pos - c.a.at + w0) * FPS), exp = c.a.pos + (at - c.a.at);
      const short = this.window(SHORT, from), long = this.window(LONG, from);
      const s = lib.score(c.song, short, { skip, expect }), l = lib.score(c.song, long, { skip, expect });
      const covered = lib.covered(c.song, (exp - 5) * FPS, (exp - 1) * FPS);
      if (l.last > c.seen) c.seen = l.last;
      // how long the audio has not sounded like this song where it should be (counting only audio with something in it)
      let fresh = 0; for (let i = long.f.length - 1; i >= 0 && long.f[i] > c.seen; i--) fresh++;
      const since = c.seen >= 0 && fresh >= 40 ? (lm.frames - c.seen) / FPS : 0;
      const near = (s.near >= 4 || l.near >= 8) && since < 1.5;
      rep.cur = { key: c.key, near, covered, lost: covered >= 0.8 ? since : 0, pos: at - w0 + (l.near >= 8 ? l.nearDelta : s.nearDelta) / FPS, sole: true, votes: Math.max(s.near, l.near) };
      if (near) this.fileTo(w0 + c.seen / FPS);              // the library itself says we are where we thought, as of the last landmark that agreed
      else if (since >= 1.5) from = Math.max(from, c.seen + 1);  // it left about then: only what came after can say what plays now
    }
    // which song is this? clear of every other song, and twice in a row at places a second apart (or once, overwhelmingly)
    let cand = null;
    for (const secs of [SHORT, LONG]) {
      const q = this.window(secs, from);
      if (q.h.length < 8) continue;
      const b = lib.find(q, { skip });
      // does another song explain this audio about as well as the current one? (two songs that share an intro or a sample)
      if (b && rep.cur && (b.key === rep.cur.key ? b.second : b.n) * 2 >= Math.max(8, rep.cur.votes)) rep.cur.sole = false;
      if (b && b.n >= 8 && b.n >= 2 * b.second + 2) { cand = { key: b.key, meta: b.song.meta, n: b.n, second: b.second, pos: at - w0 + b.delta / FPS, at }; break; }
    }
    const p = this.prev;
    if (cand && ((p && p.key === cand.key && at - p.at < 2.6 && Math.abs(cand.pos - p.pos - (at - p.at)) < 0.3) || (cand.n >= 30 && cand.n >= 5 * cand.second))) rep.hit = cand;
    this.prev = cand;
    return rep;
  }

  // File the landmarks heard up to this moment under the current song.
  fileTo(at) {
    const c = this.cur, q = this.queue;
    if (!c || !c.learn) return;
    let i = 0;
    for (; i < q.length && q[i][1] <= at; i++) if (q[i][1] >= c.from) this.lib.learn(q[i][0], Math.round((c.a.pos + (q[i][1] - c.a.at)) * FPS));
    if (i) q.splice(0, i);
  }

  // The song that is playing, and where it was (pos seconds in) at wall-clock time `at`. Called again for the
  // same song it is a position check: agreeing with the clock files what was heard since the last one,
  // disagreeing (a seek) starts a new stretch. alts: other positions the service offered. exact: the position
  // is the library's own measurement, so take it as the new reference. upTo: the moment the check vouches for
  // (an answer from the service says the song was playing when its excerpt began, not that it still is at the end).
  song(key, meta, pos, at, { learn = true, exact = false, alts = [], upTo = at } = {}) {
    key = String(key);
    const c = this.cur, lib = this.lib;
    if (c && c.key === key) {
      if (meta) { c.song.meta = { ...c.song.meta, ...meta }; lib.dirty.add(key); }
      c.learn = learn;
      if (!Number.isFinite(pos)) return;
      const exp = c.a.pos + (at - c.a.at), best = [pos, ...alts].reduce((a, b) => Math.abs(b - exp) < Math.abs(a - exp) ? b : a);
      if (Math.abs(best - exp) < 1) { if (!exact) this.fileTo(Math.min(at, upTo)); else c.a = { pos, at }; return; }
      lib.end();
      if (!lib.has(key)) { this.cur = null; return this.song(key, c.song.meta, pos, at, { learn, exact, alts }); }
      lib.begin(key, null, true);
      c.a = { pos, at }; c.from = at - 3.5; c.seen = -1; c.first = Math.min(c.first, pos);
      this.queue = this.queue.filter(x => x[1] >= c.from);
      this.fileTo(at);
      return;
    }
    this.none();
    if (!Number.isFinite(pos)) return;
    lib.begin(key, meta || {});
    this.cur = { key, song: lib.get(key), a: { pos, at }, from: at - 3.5, learn, seen: -1, first: pos };
    this.queue = this.queue.filter(x => x[1] >= at - 3.5);
    this.fileTo(at);
  }
  // The music that has been playing under one name is this other song, and has been all along (the first name
  // was wrong, or two songs share the stretch): what was filed under the old name in this play moves to the new
  // one, and what the library already knew of the stretch is copied, since it is this song's too.
  rename(key, meta, pos, at) {
    const c = this.cur, lib = this.lib, ses = lib.session;
    key = String(key);
    if (!c || !ses || c.key === key) return this.song(key, meta, pos, at);
    const was = c.a.pos + (at - c.a.at), shift = Math.round((pos - was) * FPS);        // new song frame = old song frame + shift
    const h = ses.h.slice(), t = ses.t.slice(), lo = (c.first - 4) * FPS, hi = (was + 1) * FPS;
    for (const b of c.song.blocks) if (b.id !== ses.id) for (let i = 0; i < b.h.length; i++) if (b.t[i] >= lo && b.t[i] <= hi) { h.push(b.h[i]); t.push(b.t[i]); }
    lib.unlearn(); this.cur = null;
    lib.begin(key, meta || {});
    for (let i = 0; i < h.length; i++) lib.learn(h[i], t[i] + shift);
    this.cur = { key, song: lib.get(key), a: { pos, at }, from: c.from, learn: true, seen: -1, first: c.first + shift / FPS };
    this.fileTo(at);
  }
  // Nothing is known to be playing. What was heard since the last position check is not kept.
  none() { if (this.cur) { this.lib.end(); this.cur = null; } }
  // The name was wrong: nothing heard under it is kept.
  wrong() { if (this.cur) { this.lib.unlearn(); this.cur = null; } }
  // The music was interrupted here: what came before says nothing about what is playing now.
  cut(at) { if (this.lm) this.cutF = this.lm.frames + Math.round(Math.max(0, Math.min(2, at - this.lastAt)) * FPS); this.prev = null; if (this.cur) this.cur.seen = -1; }
}
