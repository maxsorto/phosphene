import { SCENES } from './shaders.js';
import { Renderer } from './renderer.js';
import { AudioEngine } from './audio.js';
import { Figures } from './figures.js';
import { SongID } from './songid.js';
import { History, historyView, links } from './history.js';
import { paletteFromImage, loadArt, DEFAULT_PALETTE, PALETTES, clonePalette } from './palette.js';
import { readSong, readLine, moodOf, familyPalette } from './wordcolor.js';
import { LyricSync, LyricLayer } from './lyrics.js';

const $ = id => document.getElementById(id);
const body = document.body;
const params = new URLSearchParams(location.search);
const mobile = matchMedia('(pointer: coarse)').matches;
// As a desktop wallpaper (the Mac app loads this page with ?wallpaper) a native host
// pushes the audio in and drives everything through window.phospheneHost.
const wallpaper = params.has('wallpaper');
function post(msg) { try { window.webkit.messageHandlers.phosphene.postMessage(msg); } catch {} }
if (wallpaper) {                                              // the host has no console: send it the engine's errors
  addEventListener('error', e => post({ type: 'error', message: String(e.message) + ' @ ' + String(e.filename).split('/').pop() + ':' + e.lineno }));
  addEventListener('unhandledrejection', e => post({ type: 'error', message: 'promise: ' + String(e.reason && e.reason.message || e.reason) }));
}
const store = {
  get: (k, d) => { try { const v = localStorage.getItem('phosphene.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem('phosphene.' + k, JSON.stringify(v)); } catch {} },
};

// (sixty at most everywhere: on a 120 Hz screen the trails would otherwise die twice as fast as on the desktop)
let fpsCap = wallpaper ? 60 : store.get('fps', 60);

// ---------- Core ----------
let renderer;
try {
  renderer = new Renderer($('gl'), { mobile, transparent: wallpaper });
} catch (e) {
  $('fatal').style.display = 'grid';
  $('fatal').textContent = 'Phosphene needs WebGL2. Try a recent Chrome, Edge, Arc or Safari. (' + e.message + ')';
  throw e;
}
const audio = new AudioEngine($('audio'));
const figures = new Figures();                              // the Chladni figure of the moment
addEventListener('resize', () => renderer.resize());
// The lyrics layer: the words of the named song over the picture, the same in every scene. Off on the
// website until asked for (?lyrics=1 or the switch in Settings); the wallpaper's menu decides for the desktop.
const lyricSync = new LyricSync(), lyricLayer = new LyricLayer($('lyrics'));
let lyricsOn = wallpaper ? false : params.has('lyrics') ? params.get('lyrics') !== '0' : store.get('lyrics', true);
let lyricNow = null, lyricKey = '', glOpacity = 1;
// Colours from the words: the song's lyrics choose its palette (see wordcolor.js). On by default.
let wordsOn = params.has('words') ? params.get('words') !== '0' : store.get('words', true);
const words = { song: null, entry: null, read: null, mood: null, at: 0, lineK: -1, moment: null, momentFam: null, until: 0 };
const MOMENT = 10;                                          // a colour named in the line being sung holds this many seconds
let shownFor;                                               // the menu's stepper showed a preset for this song: it stays until the next

// Everything the shaders read, by uniform name.
const u = {
  T: 0, B: 0, M: 0, H: 0, BEAT: 0, K: 8, Z: 0, C: 0, TR: 0.78,
  KICK: 0, SNARE: 0, HAT: 0, PH: 0, BAR: 0, BT: 0, BPM: 0, EN: 0, DROP: 0, BP: 0,
  MEL: 0.5, NOTE: 0, MELV: 0, MELH: 0, TONE: 0, SP: 0, ARM: 0,
  GOO: 0.5, IRID: 0.4, ARTC: 0, BGA: 0, PA: [0.5, 0.5, 0.5], PB: [0.5, 0.5, 0.5], PF: [1, 1, 1], PD: [0, 0.33, 0.67],
  LG: 1, LS: 1, LE: 0, LW: 0, LR: 1, MODP: 0, MODA: 0,
  FIG: [1, 2, 1, 2], FIGX: 1, FIGN: 0,
  hist: new Float32Array(8), scene: 0,
};
// The palette offset the scenes see is this base plus a lean from the melody.
const base = { C: params.has('colors') ? +params.get('colors') || 0 : Math.random() };
let auto = params.get('auto') !== '0', beatsInScene = 0, sceneStart = 0, trailsSetting = 0.4;
let gooSetting = params.has('goo') ? Math.max(0, Math.min(1, +params.get('goo'))) : store.get('goo', 0.5);
let keyColors = store.get('keycolors', true), cTarget = null;
let melodySetting = params.has('melody') ? Math.max(0, Math.min(2, +params.get('melody'))) : store.get('melody', 1);
let last = performance.now() / 1000;
// The palette eases toward `to`: a preset, or the album's colours once the song is named.
let presetIx = Math.max(0, PALETTES.findIndex(p => p.name.toLowerCase() === (params.get('palette') || '').toLowerCase()));
const palette = { cur: clonePalette(PALETTES[presetIx]), to: PALETTES[presetIx], album: null };
let pinned = false;                                         // the wallpaper's menu chose this palette: neither an album nor a scene change replaces it
// With several displays one engine leads and the others follow its look, so every screen shows the same colours.
let follower = false, lead = null, artUrl = null, followArt = null, lookT = 0;
let autoBefore = null;                                      // what "change with the music" was before the screen saver took over
let saverOn = false;                                        // the Mac app has taken over the screen as a screen saver
let rawBT = 0, btOff = 0;                                   // this engine's own beat count, and a follower's offset onto the leader's
let rotating = false, paletteT = 0, paletteEvery = 45;                         // the wallpaper's "change every so often": a new palette about every 45 seconds
// What the palette eases toward, in order: a palette picked by hand while this song plays; a colour the line
// being sung names; the song's words; a palette pinned in the menu; the album's cover; the preset of the moment.
// The words come before a pinned palette: they are the default, and switching them off hands it back.
function wantedPalette(now) {
  const preset = PALETTES[presetIx];
  if (song && shownFor === song.key) return preset;
  if (wordsOn && words.moment && now < words.until) return words.moment;
  if (wordsOn && palette.words) return palette.words;
  if (pinned || !palette.album) return preset;
  return palette.album;
}
// Read the song's words once its lyrics arrive, the line being sung as each one starts, and the music's mood
// when the words alone say too little.
function readWords(want, line, now, f) {
  if ((want ? want.key : null) === (words.song ? words.song.key : null)) words.song = want;       // the same song, placed anew (a seek, a re-check)
  else { Object.assign(words, { song: want, entry: null, read: null, mood: null, lineK: -1, moment: null, momentFam: null, until: 0 }); palette.words = null; }
  const e = want && lyricSync.entry;
  if (!wordsOn || !e) return;
  if (e.state === 'ready' && words.entry !== e) {
    words.entry = e; words.at = now; words.read = readSong(e.lines, want.title || ''); words.mood = null;
    palette.words = words.read.fam ? words.read.palette : null;
  }
  if (words.read && !words.read.fam && !words.mood && now - words.at > 12) {   // a dozen seconds of music to know its key and tempo
    words.mood = moodOf(words.read.scores, { minor: f.minor, keyConf: f.keyConf, bpm: f.locked ? f.bpm : 0 });
    palette.words = words.mood.palette;
  }
  if (line && line.k !== words.lineK) {
    words.lineK = line.k;
    const fam = readLine(line.cur), songFam = words.read && (words.read.fam || (words.mood && words.mood.fam));
    if (fam && fam !== songFam) { if (fam !== words.momentFam) words.moment = familyPalette(fam); words.momentFam = fam; words.until = now + MOMENT; }
  }
}
function setWords(on, announce) {
  wordsOn = !!on;
  if (!wallpaper && !params.has('words')) store.set('words', wordsOn);
  if (wordsOn && !wallpaper && !songId.enabled) setSongId(true);
  $('wordSwitch').classList.toggle('on', wordsOn); $('wordSwitch').setAttribute('aria-checked', wordsOn);
  if (announce) toast(wordsOn ? 'Colors from the words' : 'Colors from the album', wordsOn && !song ? 'once the song is named' : '');
}

function setPreset(i, announce) {
  presetIx = (i + PALETTES.length) % PALETTES.length;
  if (!palette.album || pinned) palette.to = PALETTES[presetIx];
  if (wallpaper && !follower) post({ type: 'palette', index: presetIx });
  if (announce) toast('Palette ' + PALETTES[presetIx].name, palette.album ? 'after this album' : '');
}

// Which palette, one set of rules for the website's Settings and the Mac app's menu. Zero and up: that palette stays
// until another is picked. -1: the scenes and the album choose. -2: a new one every so often on its own clock.
// byHand: picked just now, so it beats the words for the rest of this song.
let paletteMode = -1;
function setPaletteMode(i, byHand) {
  paletteMode = i; rotating = i === -2; pinned = i >= 0 || rotating;
  if (i >= 0) { setPreset(i, false); if (byHand) shownFor = song ? song.key : null; }
  else if (rotating) paletteT = performance.now() / 1000;
  else if (palette.album) palette.to = palette.album;
  if (!wallpaper) { store.set('palettemode', i); syncPalette(); }
}
// Show this palette now without changing the mode.
function showPreset(i, byHand) {
  presetIx = (i + PALETTES.length) % PALETTES.length; palette.to = PALETTES[presetIx];
  if (byHand) shownFor = song ? song.key : null;
  paletteT = performance.now() / 1000;
  if (wallpaper) post({ type: 'palette', index: presetIx });
}
function stepPalette(dir) {                                 // a pinned palette moves the pin; otherwise only show another
  const i = (presetIx + dir + PALETTES.length) % PALETTES.length;
  if (paletteMode >= 0) setPaletteMode(i, true); else showPreset(i, true);
  toast('Palette ' + PALETTES[i].name);
}

// ---------- Looks ----------
// A look is how the picture behaves. Music is the visualizer as it always was. The calm looks are made for
// functional music (music to work, rest or sleep to): the drums stop reaching the picture, everything slows,
// the edges of vision go quiet, scenes change rarely and by fading, and nothing is looked up or named.
//   react  how much of the beat and drums gets through     pace  the scenes' clock
//   gain sat edge warm  brightness, colour, how far the edges are stilled, how warm the light is
//   hold   seconds on a scene     pulse  how strongly a found modulation is carried on screen
//   breath a slow swell at a resting breathing pace (about five and a half a minute)
const LOOKS = {
  music:    { react: 1,    pace: 1,    gain: 1,    sat: 1,    edge: 0,   warm: 0,    hold: 0,   pulse: 0,   breath: 0 },
  focus:    { react: 0.12, pace: 0.3,  gain: 0.6,  sat: 0.8,  edge: 1,   warm: 0,    hold: 300, pulse: 1,   breath: 0 },
  relax:    { react: 0.3,  pace: 0.5,  gain: 0.78, sat: 0.95, edge: 0.5, warm: 0.15, hold: 180, pulse: 0.6, breath: 0 },
  meditate: { react: 0.08, pace: 0.25, gain: 0.58, sat: 0.7,  edge: 1,   warm: 0.1,  hold: 480, pulse: 0.5, breath: 1 },
  sleep:    { react: 0.05, pace: 0.18, gain: 0.4,  sat: 0.5,  edge: 1,   warm: 1,    hold: 600, pulse: 0,   breath: 0 },
};
const LOOK_NAMES = { auto: 'Auto', music: 'Music', focus: 'Focus', relax: 'Relax', meditate: 'Meditate', sleep: 'Sleep' };
const sceneSet = names => names.map(n => SCENES.findIndex(s => s.name === n)).filter(i => i >= 0);
const LOOK_SCENES = {
  focus: sceneSet(['Ink', 'Oil Slick', 'Liquid Dream', 'Cymatics']),
  relax: sceneSet(['Ink', 'Oil Slick', 'Liquid Dream', 'Cymatics', 'Chladni', 'Singing Sand']),
  meditate: sceneSet(['Ink', 'Oil Slick']), sleep: sceneSet(['Ink', 'Oil Slick']),
};
// 'auto' turns to Focus by itself when the music carries a steady mid-band modulation (the signature
// of functional music, see modlock.js) or the host says the source is such an app, and back when it stops.
let lookSetting = LOOKS[params.get('look')] || params.get('look') === 'auto' ? params.get('look') : store.get('look', 'auto');
let lookNow = 'music', lookSince = 0, hinted = false, autoCalm = false, plainFor = 0;
const lk = { ...LOOKS.music };                              // the values in force, easing toward the look's
let sceneBefore = null;
let dip = 1, fadeTo = null;                                 // a calm look changes scene by dimming, switching, and coming back
let pulseOn = store.get('pulse', true), modAmp = 0, readoutOn = params.has('readout') ? params.get('readout') === '1' : !wallpaper && store.get('readout', false), readoutT = 0, pulseSeen = false;
let sleepMinutes = 20, meter = null;
const stillOnly = matchMedia('(prefers-reduced-motion: reduce)');
function wantedLook(now, dt) {
  if (follower && lead && lead.lk) return lead.lk;
  if (lookSetting !== 'auto') return lookSetting;
  const sig = audio.mod.narrowFor;
  if (sig >= 8) { autoCalm = true; plainFor = 0; } else if (autoCalm && sig <= 0) { plainFor += dt; if (plainFor > 20) autoCalm = false; }
  return hinted || autoCalm ? 'focus' : 'music';
}
function setLook(id, now) {
  const was = lookNow; lookNow = id; lookSince = now;
  body.dataset.look = id;
  if (id !== 'music') { clearSongDisplay(); songId.reset(); }
  // a calm look brings its own scene; the one it replaced comes back with the music
  const set = LOOK_SCENES[id];
  if (!follower) {
    if (set && was === 'music') sceneBefore = u.scene;
    if (set && !set.includes(u.scene)) fadeTo = set[0];
    else if (!set && sceneBefore !== null) { if (!auto) fadeTo = sceneBefore; sceneBefore = null; }
  }
  if (!follower && was !== id) caption(LOOK_NAMES[id] + ' look');
  syncLookButtons();
}
// a short line at the bottom left that fades in and out (the wallpaper names scenes there too)
function caption(text) {
  let el = $('wpLabel');
  if (!el) { el = document.createElement('div'); el.id = 'wpLabel'; el.className = 'wp-label'; body.appendChild(el); }
  el.textContent = text;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
}
function syncLookButtons() { document.querySelectorAll('#look button').forEach(b => b.classList.toggle('on', b.dataset.look === lookSetting)); }
function pickLook(id) { lookSetting = id; if (!wallpaper && !params.has('look')) store.set('look', id); autoCalm = false; syncLookButtons(); }
function nextCalmScene() { const set = LOOK_SCENES[lookNow] || []; if (set.length > 1) fadeTo = set[(set.indexOf(u.scene) + 1) % set.length]; }
// The flicker meter (self-test): a row of pixels each frame, then how far each one's light swings at the pulse's rate.
function meterRead(now) {
  if (!meter) return;
  const m = meter; renderer.strip(m.rows[m.head]); m.t[m.head] = now; m.head = (m.head + 1) % m.rows.length; m.n = Math.min(m.rows.length, m.n + 1);
}
function meterReport() {
  const m = meter, f = audio.mod.rateOut;
  if (!m || m.n < m.rows.length || !f) return null;
  const N = m.rows.length, W = m.rows[0].length, t0 = Math.min(...m.t), w = 2 * Math.PI * f;
  let worst = 0, sum = 0, mre = 0, mim = 0, mean = 0;
  for (let x = 0; x < W; x++) {
    let re = 0, im = 0, dc = 0;
    for (let i = 0; i < N; i++) dc += m.rows[i][x];
    dc /= N; mean += dc / W;
    for (let i = 0; i < N; i++) { const v = m.rows[i][x] - dc, a = w * (m.t[i] - t0); re += v * Math.cos(a); im -= v * Math.sin(a); }
    const swing = 4 * Math.hypot(re, im) / N; worst = Math.max(worst, swing); sum += swing; mre += re / W; mim += im / W;
  }
  // swings are peak to peak, as a fraction of full-scale luminance: per pixel (worst and average), and of the whole row together
  return { rate: +f.toFixed(2), worst: +worst.toFixed(4), average: +(sum / W).toFixed(4), whole: +(4 * Math.hypot(mre, mim) / N).toFixed(4), level: +mean.toFixed(3), frames: N };
}

// ---------- Toast ----------
let toastTimer;
function toast(title, sub = '', ms = 2200) {
  $('toastTitle').textContent = title; $('toastSub').textContent = sub;
  $('toast').classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), ms);
}

// ---------- Now playing pill (top right) ----------
// Rendered from Song ID's state every frame, and only ever for a song it is sure of: the
// card slides in for a few seconds when a song is named or changes (never on a timer) and
// is gone the moment that song is in doubt. While Song ID listens, asks or checks there is
// no card at all. The one exception is when you press the identify button yourself: then
// it says it is searching until it has an answer, and says so if there is none.
const NP_FOR = 6, ASK_FOR = 25;
let npShownAt = -1e9, npKey = '', askedAt = -1e9;
let cardOn = wallpaper ? false : store.get('card', true);     // the song card: the website shows it, the desktop when asked
if (params.get('np') === '1') body.classList.add('np-on');
if (!wallpaper) body.classList.toggle('no-card', !cardOn);
const np = $('np');
function npRender(now) {
  const st = songId.state, working = st === 'listening' || st === 'identifying' || st === 'suspect';
  const asked = now - askedAt < ASK_FOR;
  let show = false, title = '', sub = '', searching = false;
  if (st === 'known' && song) {
    title = song.title; const line = musicLine(); sub = song.artist + (line ? ' · ' + line : '');
    if (npKey !== song.key) { npKey = song.key; npShownAt = now; }   // a song we have not shown yet: show it, then rest
    show = now - npShownAt < NP_FOR;
  } else if (asked && working) {
    show = searching = true; title = 'Searching'; sub = st === 'listening' ? 'listening' : 'Song ID';
  } else if (asked && st === 'unknown') {
    show = now - songId.stateSince < NP_FOR; searching = true; title = 'Unknown song'; sub = 'still listening';
  }
  // the question is answered once Song ID has settled on something since it was asked
  if (asked && !working && songId.stateSince > askedAt && !(st === 'unknown' && show)) askedAt = -1e9;
  if (!song) npKey = '';                                             // cleared (skip, silence, unknown): the next song is news again
  if (show) {
    if ($('npTitle').textContent !== title) $('npTitle').textContent = title;
    if ($('npSub').textContent !== sub) $('npSub').textContent = sub;
  }
  np.classList.toggle('show', show);
  np.classList.toggle('searching', searching);
  np.classList.toggle('busy', show && searching && working);
}

// ---------- Scenes ----------
const num = i => String(i + 1).padStart(2, '0');
const dots = $('dots');
SCENES.forEach((s, i) => {
  const d = document.createElement('button');
  d.title = num(i) + ' ' + s.name; d.onclick = () => setScene(i);
  dots.appendChild(d);
  const b = document.createElement('button');               // the scene list, opened from the name in the dock
  b.innerHTML = `<i>${num(i)}</i><span>${s.name}</span>`; b.title = s.blurb; b.onclick = () => { setScene(i); };
  $('sceneList').appendChild(b);
});
function toggleScenes(on) { $('scenes').classList.toggle('open', on); if ($('scenes').classList.contains('open')) { closeSettings(); toggleHistory(false); } }
function toggleHistory(on) { $('history').classList.toggle('open', on); if ($('history').classList.contains('open')) { closeSettings(); toggleScenes(false); historyPanel.draw(); } }
function setScene(i, { quiet = false } = {}) {
  u.scene = (i + SCENES.length) % SCENES.length;
  while (!renderer.can(u.scene)) u.scene = (u.scene + 1) % SCENES.length;    // a simulation this device cannot run
  beatsInScene = 0; sceneStart = last; pendingSwitch = false;
  $('sceneName').textContent = SCENES[u.scene].name;
  $('sceneNum').textContent = num(u.scene);
  for (const list of [dots, $('sceneList')]) [...list.children].forEach((d, j) => d.classList.toggle('on', j === u.scene));
  renderer.prewarm((u.scene + 1) % SCENES.length);
  if (!quiet) toast(num(u.scene) + '   ' + SCENES[u.scene].name, SCENES[u.scene].blurb);
  if (wallpaper) post({ type: 'scene', index: u.scene });
}
function nextLook() { lookAt(u.scene + 1); }
function lookAt(i) {                                        // a scene with a fresh symmetry, hue and (unless one is pinned) palette
  setScene(i);
  setSymmetry([4, 6, 8, 10, 12][Math.random() * 5 | 0]);
  base.C = cTarget !== null ? cTarget + (Math.random() - 0.5) * 0.2 : Math.random();
  if (!params.has('palette') && !pinned) setPreset(Math.random() < 0.4 ? 0 : 1 + (Math.random() * (PALETTES.length - 1) | 0));   // rainbow often, the others in turn
}
function setAuto(on) {
  auto = on;
  $('autoBtn').classList.toggle('on', on);
  $('autoSwitch').classList.toggle('on', on);
  $('autoSwitch').setAttribute('aria-checked', on);
}
function setSymmetry(k) { u.K = Math.max(2, Math.min(16, k)); $('symVal').textContent = u.K; }
function shiftColors() { base.C += 0.17; if (cTarget !== null) cTarget += 0.17; }

// Scene changes land on a downbeat once the scene has had its eight bars.
let pendingSwitch = false;
const F = () => audio.features.f;
audio.onBeat = now => {
  if (np.classList.contains('show') && songId.state === 'known') { np.classList.remove('beat'); void np.offsetWidth; np.classList.add('beat'); }
  beatsInScene++;
  if (!follower && lookNow === 'music' && Math.random() < 0.1) { base.C += 0.15 + Math.random() * 0.3; if (cTarget !== null) cTarget = base.C; }
  if (auto && lookNow === 'music' && (beatsInScene >= 48 || now - sceneStart > 45)) {
    if (F().locked) pendingSwitch = true; else nextLook();
  }
};
audio.features.onBeat = (n, downbeat, now) => {
  if (pendingSwitch && downbeat) nextLook();
  else if (auto && lookNow === 'music' && downbeat && now - sceneStart > 70) nextLook();
};
figures.onChange = () => { lookT = 0; };                    // the other displays change with it, not a moment later
audio.features.onDrop = now => {
  if (lookNow !== 'music') return;                           // a calm look does not jump at a drop
  if (auto && now - sceneStart > 12) nextLook();
  if (!follower) { base.C += 0.33; if (cTarget !== null) cTarget = base.C; }
};
audio.features.onKey = (name, hueV) => {
  songId.clue('key');
  if (!keyColors || follower) return;
  cTarget = Math.floor(base.C) + hueV;
  updateNow();
};
audio.features.onTempoChange = () => songId.clue('tempo');
audio.features.onGap = (len, now) => songId.clue('gap', now);
audio.features.onGrid = (jump, now) => songId.clue('grid', now);

// ---------- Sources ----------
const SOURCE_TEXT = {
  demo: ['Demo beat', 'Built-in and silent'],
  tab:  ['Browser tab', 'Live, straight from the source'],
  mic:  ['Microphone', 'Listening out loud'],
  native: ['This Mac', 'Whatever is playing'],
};
let song = null;
function musicLine() {
  const f = F(), bits = [];
  if (f.locked && f.bpm) bits.push(Math.round(f.bpm) + ' BPM');
  if (f.key >= 0 && f.keyConf > 0.2) bits.push(f.keyName);
  return bits.join(' · ');
}
function updateNow() {
  const s = audio.source;
  body.classList.remove('src-demo', 'src-tab', 'src-mic', 'src-file');
  body.classList.add('src-' + s);
  const [title, sub] = s === 'file' ? [audio.fileName, 'Local file'] : SOURCE_TEXT[s];
  $('nowTitle').textContent = title; $('nowSub').textContent = sub;
}
async function startSource(kind) {
  try {
    if (kind === 'tab') await audio.useTab();
    else if (kind === 'mic') await audio.useMic();
    else if (kind === 'file') { $('fileInput').click(); return; }
    else audio.useDemo();
    onSourceChanged();
    enter();
  } catch (e) {
    toast(kind === 'tab' ? 'Sharing cancelled' : 'Could not start the microphone', e.message.slice(0, 90));
  }
}
async function startFile(file) {
  try { await audio.useFile(file); body.classList.remove('paused'); onSourceChanged(); enter(); }
  catch (e) { toast('Could not play that file', e.message.slice(0, 90)); }
}
audio.onEnded = () => { onSourceChanged(); updateNow(); toast('Audio sharing stopped', 'Back to the demo beat'); };

function enter() {
  updateNow();
  body.classList.remove('welcome');
  $('welcome').classList.add('gone');
  closeSettings();
  poke();
}
function showWelcome() {
  closeSettings();
  body.classList.add('welcome');
  $('welcome').classList.remove('gone');
}

if (!AudioEngine.tabSupported()) {
  const t = $('srcTab');
  t.disabled = true;
  t.querySelector('.source-sub').textContent = mobile
    ? 'Needs a desktop browser. Use the microphone here.'
    : 'Needs Chrome, Edge or Arc. Safari cannot share tab audio.';
}
document.querySelectorAll('.source').forEach(b => b.onclick = () => startSource(b.dataset.source));
$('fileInput').onchange = e => { const f = e.target.files[0]; if (f) startFile(f); e.target.value = ''; };
addEventListener('dragover', e => { e.preventDefault(); body.classList.add('dragging'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) body.classList.remove('dragging'); });
addEventListener('drop', e => {
  e.preventDefault(); body.classList.remove('dragging');
  const f = [...e.dataTransfer.files].find(f => f.type.startsWith('audio') || /\.(mp3|wav|flac|m4a|aac|ogg|opus)$/i.test(f.name));
  if (f) startFile(f);
});

// File transport
const el = $('audio');
$('playBtn').onclick = () => { if (el.paused) el.play(); else el.pause(); };
el.addEventListener('play', () => body.classList.remove('paused'));
el.addEventListener('pause', () => body.classList.add('paused'));
el.addEventListener('timeupdate', () => {
  if (el.duration) $('progressFill').style.width = (el.currentTime / el.duration * 100) + '%';
});
$('progress').onclick = e => {
  const r = e.currentTarget.getBoundingClientRect();
  if (el.duration) el.currentTime = (e.clientX - r.left) / r.width * el.duration;
};

// ---------- Song ID ----------
let errorToastT = -1e9;
const songId = new SongID(audio, {
  onError: msg => { if (last - errorToastT > 300) { errorToastT = last; toast('Song ID', String(msg).slice(0, 80)); } },
  onState: s => { $('idBtn').classList.toggle('busy', s === 'identifying'); },
  onLibrary: lib => showLibrary(lib),
  onTick: () => { if (document.hidden && !wallpaper) hearOnly(); },
  onMatch: async (m, changed) => {
    if (!m) { clearSongDisplay(); return; }
    const fresh = changed || !song || song.key !== m.key;
    song = m;
    if (!fresh) return;
    body.classList.remove('has-art'); $('npArt').style.backgroundImage = ''; renderer.setArt(null);
    if (m.genre) body.dataset.genre = m.genre.toLowerCase();
    try {
      const img = await loadArt(m.art || m.bg);
      if (!song || song.key !== m.key) return;
      $('npArt').style.backgroundImage = `url("${img.src}")`;
      body.classList.add('has-art');
      renderer.setArt(img);
      const p = paletteFromImage(img);
      artUrl = m.art || m.bg;
      if (p) { palette.album = p; if (!pinned) palette.to = p; cTarget = Math.floor(base.C) + hueOf(p.c1); }
    } catch {}
  },
});
songId.enabled = store.get('songid', true);

// ---------- Songs played ----------
const history = new History(), historyPanel = $('historyBody') ? historyView($('historyBody'), history) : null;
history.onChange = () => { if ($('history').classList.contains('open')) historyPanel.draw(); tellHistory(); };
function tellHistory() { if (wallpaper && !follower) post({ type: 'history', count: history.list().length, songs: history.list().slice(0, 12).map(p => ({ title: p.title, artist: p.artist || '', at: p.at, links: links(p) })) }); }
// Once the name is certain, the song is written down.
function remember() { if (song && !follower && songId.enabled && songId.state === 'known' && songId.confirmed) history.playing(song); }
addEventListener('pagehide', () => history.save());
// The page cannot be seen (another tab is in front, or a full-screen app covers the desktop): nothing is drawn,
// but the songs that play are still named and written down.
let heardOnlyAt = 0;
function hearOnly() {
  if (!songId.active || follower) return;
  const now = performance.now() / 1000, dt = now - heardOnlyAt;
  if (dt < 0.045) return;
  heardOnlyAt = now;
  audio.update(now, Math.min(0.1, dt));
  const want = wantedLook(now, Math.min(0.1, dt)); if (want !== lookNow) setLook(want, now);
  if (lookNow === 'music') { songId.update(now); remember(); }
}
if (!wallpaper) document.addEventListener('visibilitychange', () => { songId.ticks(document.hidden); if (document.hidden) history.save(); });

// a jump in a file you are playing is a skip nobody has to guess at: the name waits while the new place is found
audio.el.addEventListener('seeked', () => { if (audio.source === 'file' && audio.el.currentTime > 0.5) songId.clue('gap', performance.now() / 1000); });
if (songId.debug) window.phosphene = {                               // ?debug exposes the internals
  audio, songId, history, hearOnly, renderer, u, base, palette, setScene: i => setScene(i, { quiet: true }), scenes: SCENES, lyricSync, lyricLayer, words,
  // GPU milliseconds per frame for every scene (or one), at the current resolution
  bench: (only) => { const q = renderer.quality; renderer.setQuality('high'); const out = {};
    SCENES.forEach((s, i) => { if (only === undefined || only === i) out[num(i) + ' ' + s.name] = +renderer.bench(i, audio, u).toFixed(2); });
    renderer.setQuality(q); return out; },
};
function hueOf([r, g, b]) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d < 1e-4) return 0;
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return ((h / 6) + 1) % 1;
}
function clearSongDisplay() {
  song = null; body.classList.remove('has-art'); delete body.dataset.genre;
  $('npArt').style.backgroundImage = ''; renderer.setArt(null); artUrl = null;
  palette.album = null; palette.to = PALETTES[presetIx];
}
function onSourceChanged() { clearSongDisplay(); songId.reset(); cTarget = null; }
function setSongId(on) {
  songId.enabled = on; store.set('songid', on);
  $('idSwitch').classList.toggle('on', on); $('idSwitch').setAttribute('aria-checked', on);
  $('idBtn').classList.toggle('off', !on);
  clearSongDisplay(); songId.reset(); syncLyricSwitch();
}
// Lyrics need the song's name, so switching them on switches Song ID on too.
function setLyrics(on, announce) {
  lyricsOn = !!on;
  if (!wallpaper && !params.has('lyrics')) store.set('lyrics', lyricsOn);
  if (lyricsOn && !wallpaper && !songId.enabled) setSongId(true);
  syncLyricSwitch();
  if (announce) toast(lyricsOn ? 'Lyrics on' : 'Lyrics off', lyricsOn && !song ? 'once the song is named' : '');
}
function syncLyricSwitch() {
  $('lyricSwitch').classList.toggle('on', lyricsOn); $('lyricSwitch').setAttribute('aria-checked', lyricsOn);
  $('lyricRow').classList.toggle('needs-id', !songId.enabled);
}
// The song library: the songs this device has heard, known by their sound (src/library.js).
function showLibrary(lib) {
  const n = lib.songs, row = $('libRow');
  if (wallpaper) post({ type: 'library', songs: n });
  if (!row) return;
  $('libNote').textContent = n ? `${n} song${n === 1 ? '' : 's'} known by ear: named at once, no lookup` + (lib.persist ? '' : ' (this visit only)')
    : 'songs you play are learned by ear, on this device';
  $('libForget').hidden = !n;
}
function forgetLibrary() {
  songId.forget(); clearSongDisplay(); songId.reset();
  toast('Song library emptied', 'songs will be learned again as they play');
}
function identifyNow() {
  if (audio.source === 'demo') { toast('Pick a real source first', 'Song ID needs the mic, a tab or a file'); return; }
  if (!songId.enabled) setSongId(true);
  askedAt = last; npKey = '';                                // you asked: the card may say it is searching, and shows the answer even if it is the same song
  songId.identify(12, last, true);
}

// ---------- Dock and settings ----------
$('nowBtn').onclick = () => { if (song?.url) window.open(song.url, '_blank', 'noopener'); else showWelcome(); };
$('nowBtn').oncontextmenu = e => { e.preventDefault(); showWelcome(); };
$('changeSource').onclick = showWelcome;
$('prevBtn').onclick = () => setScene(u.scene - 1);
$('nextBtn').onclick = () => setScene(u.scene + 1);
$('autoBtn').onclick = () => { setAuto(!auto); toast(auto ? 'Auto-cycle on' : 'Auto-cycle off'); };
$('autoSwitch').onclick = () => setAuto(!auto);
$('colorBtn').onclick = shiftColors;
$('idBtn').onclick = identifyNow;
$('idSwitch').onclick = () => setSongId(!songId.enabled);
$('lyricSwitch').onclick = () => setLyrics(!lyricsOn);
if ($('libForget')) $('libForget').onclick = forgetLibrary;
$('wordSwitch').onclick = () => setWords(!wordsOn, true);
$('wordSwitch').classList.toggle('on', wordsOn); $('wordSwitch').setAttribute('aria-checked', wordsOn);
$('keySwitch').onclick = () => { keyColors = !keyColors; store.set('keycolors', keyColors); $('keySwitch').classList.toggle('on', keyColors); if (!keyColors) cTarget = null; };
$('symDown').onclick = () => setSymmetry(u.K - 2);
$('symUp').onclick = () => setSymmetry(u.K + 2);
$('sens').oninput = e => { audio.sensitivity = +e.target.value; };
$('trails').oninput = e => { trailsSetting = +e.target.value; };
$('goo').oninput = e => { gooSetting = +e.target.value; store.set('goo', gooSetting); };
$('melody').oninput = e => { melodySetting = +e.target.value; store.set('melody', melodySetting); };
$('melody').value = melodySetting;
$('goo').value = gooSetting;
$('idSwitch').classList.toggle('on', songId.enabled); $('idBtn').classList.toggle('off', !songId.enabled);
$('keySwitch').classList.toggle('on', keyColors);
syncLyricSwitch();
document.querySelectorAll('#quality button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#quality button').forEach(x => x.classList.toggle('on', x === b));
  renderer.setQuality(b.dataset.q);
});

const settings = $('settings');
function closeSettings() { settings.classList.remove('open'); }
$('sceneBtn').onclick = e => { e.stopPropagation(); toggleScenes(); };
$('scenesClose').onclick = () => toggleScenes(false);
$('historyBtn').onclick = e => { e.stopPropagation(); toggleHistory(); };
$('historyClose').onclick = () => toggleHistory(false);
// The same choices as the Mac app's menu
const flick = (id, on, set) => { const el = $(id); const show = v => { el.classList.toggle('on', v); el.setAttribute('aria-checked', v); }; show(on); el.onclick = () => { on = !on; show(on); set(on); }; };
flick('cardSwitch', cardOn, v => { cardOn = v; store.set('card', v); body.classList.toggle('no-card', !v); });
flick('randomSwitch', store.get('randomstart', false), v => store.set('randomstart', v));
flick('pulseSwitch', pulseOn, v => { pulseOn = v; store.set('pulse', v); });
flick('readoutSwitch', readoutOn, v => { readoutOn = v; store.set('readout', v); });
document.querySelectorAll('#fps button').forEach(b => { b.classList.toggle('on', +b.dataset.fps === fpsCap);
  b.onclick = () => { fpsCap = +b.dataset.fps; frameGap = 1 / fpsCap; store.set('fps', fpsCap); document.querySelectorAll('#fps button').forEach(x => x.classList.toggle('on', x === b)); }; });
const swatch = p => { const at = t => 'rgb(' + p.a.map((a, i) => Math.round(255 * Math.max(0, Math.min(1, a + p.b[i] * Math.cos(6.2832 * (p.f[i] * t + p.d[i])))))) + ')'; return `linear-gradient(90deg, ${[0, .2, .4, .6, .8, 1].map(at).join(', ')})`; };
PALETTES.forEach((p, i) => { const b = document.createElement('button'); b.dataset.p = i; b.title = p.name; b.setAttribute('aria-label', p.name + ' palette'); b.style.background = swatch(p); $('swatches').appendChild(b); });
document.querySelectorAll('#paletteMode button, #swatches button').forEach(b => { b.onclick = () => setPaletteMode(+b.dataset.p, true); });
function syncPalette() { document.querySelectorAll('#paletteMode button, #swatches button').forEach(b => b.classList.toggle('on', +b.dataset.p === paletteMode)); }
if (!wallpaper && !params.has('palette')) { const m = store.get('palettemode', -1); setPaletteMode(m >= -2 && m < PALETTES.length ? m : -1); } else syncPalette();
$('settingsBtn').onclick = e => { e.stopPropagation(); settings.classList.toggle('open'); toggleScenes(false); toggleHistory(false); };
$('settingsClose').onclick = closeSettings;
$('showKeys').onclick = () => { closeSettings(); $('keys').classList.add('open'); };
$('keysClose').onclick = () => $('keys').classList.remove('open');
$('keys').onclick = e => { if (e.target === $('keys')) $('keys').classList.remove('open'); };

const fsOK = document.fullscreenEnabled || document.webkitFullscreenEnabled;
if (!fsOK) body.classList.add('no-fs');
function toggleFullscreen() {
  if (!fsOK) return;
  const d = document, de = d.documentElement;
  if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
  else (de.requestFullscreen || de.webkitRequestFullscreen).call(de);
}
$('fsBtn').onclick = toggleFullscreen;

// ---------- Idle hiding ----------
const dock = $('dock');
let idleTimer, overDock = false, hiddenByUser = false;
dock.addEventListener('pointerenter', () => { overDock = true; });
dock.addEventListener('pointerleave', () => { overDock = false; poke(); });
function showUI() { body.classList.remove('idle'); if (!hiddenByUser) dock.classList.remove('hidden'); }
function hideUI() {
  if (overDock || settings.classList.contains('open') || $('scenes').classList.contains('open') || $('history').classList.contains('open') || body.classList.contains('welcome')) return;
  dock.classList.add('hidden'); body.classList.add('idle');
}
function poke() { showUI(); clearTimeout(idleTimer); idleTimer = setTimeout(hideUI, 3200); }
addEventListener('pointermove', e => { if (e.pointerType === 'mouse') poke(); });

// ---------- Touch gestures on the canvas ----------
let down = null, lastTap = 0;
const cv = $('gl');
cv.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
cv.addEventListener('pointerup', e => {
  if (!down) return;
  const dx = e.clientX - down.x, dy = e.clientY - down.y; down = null;
  if (body.classList.contains('welcome')) return;
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) { setScene(u.scene + (dx < 0 ? 1 : -1)); return; }
  if (settings.classList.contains('open') || $('scenes').classList.contains('open') || $('history').classList.contains('open')) { closeSettings(); toggleScenes(false); toggleHistory(false); return; }
  if (e.pointerType === 'mouse') return;
  const now = performance.now();
  if (now - lastTap < 300) { toggleFullscreen(); lastTap = 0; return; }
  lastTap = now;
  if (dock.classList.contains('hidden')) poke(); else hideUI();
});
cv.addEventListener('dblclick', toggleFullscreen);

// ---------- Keyboard ----------
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase(), at = e.target;
  if (k !== 'escape' && at instanceof Element && (at.matches('input[type=search]') || (at.closest('#history') && (k === ' ' || k === 'enter')))) return;   // typing, or opening a song with the keyboard
  if (k === 'escape') { closeSettings(); toggleScenes(false); toggleHistory(false); $('keys').classList.remove('open'); return; }
  if (body.classList.contains('welcome') && k !== '?') return;
  const place = k !== '?' && /^(Digit\d|Minus|Equal)$/.test(e.code) ? ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'Minus', 'Equal'].indexOf(e.code.replace('Digit', '')) : -1;   // by where the key is, so every layout works
  const sk = e.shiftKey ? -1 : place, sk2 = e.shiftKey ? place : -1;
  if (e.key.length === 1 && sk >= 0 && sk < SCENES.length) setScene(sk);
  else if (e.key.length === 1 && sk2 >= 0 && sk2 + 12 < SCENES.length) setScene(sk2 + 12);
  else if (k === ' ' || k === 'arrowright') { e.preventDefault(); setScene(u.scene + 1); }
  else if (k === 'arrowleft') setScene(u.scene - 1);
  else if (k === 'a') { setAuto(!auto); toast(auto ? 'Auto-cycle on' : 'Auto-cycle off'); }
  else if (k === ']') { setSymmetry(u.K + 2); toast('Symmetry ' + u.K); }
  else if (k === '[') { setSymmetry(u.K - 2); toast('Symmetry ' + u.K); }
  else if (k === 'c') shiftColors();
  else if (k === 'p') stepPalette(1);
  else if (k === 's') toggleScenes();
  else if (k === 'r') toggleHistory();
  else if (k === 'g') { gooSetting = gooSetting > 0.66 ? 0 : gooSetting > 0.33 ? 1 : 0.5; $('goo').value = gooSetting; store.set('goo', gooSetting); toast('Goo ' + ['off', 'medium', 'max'][gooSetting * 2 | 0]); }
  else if (k === 'i') identifyNow();
  else if (k === 'l') setLyrics(!lyricsOn, true);
  else if (k === 'm') { const ids = Object.keys(LOOK_NAMES); pickLook(ids[(ids.indexOf(lookSetting) + 1) % ids.length]); toast('Look: ' + LOOK_NAMES[lookSetting]); }
  else if (k === 'arrowup' || k === 'arrowdown') {
    e.preventDefault();
    audio.sensitivity = Math.max(0.3, Math.min(3, audio.sensitivity + (k === 'arrowup' ? 0.15 : -0.15)));
    $('sens').value = audio.sensitivity; toast('Sensitivity ' + audio.sensitivity.toFixed(2));
  }
  else if (k === 'f') toggleFullscreen();
  else if (k === 'h') { hiddenByUser = !hiddenByUser; if (hiddenByUser) { dock.classList.add('hidden'); closeSettings(); toggleHistory(false); } else poke(); }
  else if (k === '?') $('keys').classList.toggle('open');
  if (!hiddenByUser) poke();
});

// ---------- Frame loop ----------
const bars = [...document.querySelectorAll('.eq i')];
// The loop. It can be paused (the wallpaper sleeps while nothing plays) and capped
// to a frame rate; the scenes' clock can run slow (the wallpaper idles when asked
// to stay on through silence).
let paused = false, loopOn = false, frameGap = 1 / fpsCap, lastDraw = 0, fpsNow = 60;
let vt = performance.now() / 1000, calm = 1;
let veil = wallpaper ? 1 : 0, veilTo = veil, veilDur = 3.5, hasBackdrop = false;   // how much of the desktop wallpaper shows
function tick() {
  if (paused) { loopOn = false; return; }
  requestAnimationFrame(tick);
  const now = performance.now() / 1000;
  if (now - lastDraw < frameGap - 0.003) return;
  lastDraw = now;
  frame(now);
}
function startLoop() { if (!loopOn) { loopOn = true; last = performance.now() / 1000; requestAnimationFrame(tick); } }
function frame(now) {
  const dt = Math.min(0.1, now - last); last = now;
  audio.update(now, dt);
  const L = audio.level, f = F();
  const want = wantedLook(now, dt);
  if (want !== lookNow) setLook(want, now);
  { const to = LOOKS[lookNow], e = Math.min(1, dt / 2.5); for (const key in lk) lk[key] += (to[key] - lk[key]) * e; }
  fpsNow += (1 / Math.max(dt, 1e-3) - fpsNow) * 0.05;
  let rate = 1;
  if (wallpaper) {
    const playing = !(f.quiet && f.quietFor > 2.5);
    calm += ((playing ? 1 : 0) - calm) * Math.min(1, dt * (playing ? 3 : 0.5));
    rate = 0.12 + 0.88 * calm;                                // nothing playing: the scene drifts at an eighth of its pace
    frameGap = calm > 0.03 ? 1 / fpsCap : 1 / 20;
    if (veil !== veilTo) {
      const step = dt / veilDur; veil = veilTo > veil ? Math.min(veilTo, veil + step) : Math.max(veilTo, veil - step);
      if (veil === 1) post({ type: 'asleep' });               // fully back to the wallpaper: the host hides the window
    }
    u.BGA = veil * veil * (3 - 2 * veil);
  }
  rate *= lk.pace;
  vt += dt * rate;
  if (follower && lead) {                                     // stay on the leader's clock and hue
    const want = lead.T + (now - lead.at) * rate, d = want - vt;
    vt = Math.abs(d) > 1 ? want : vt + d * Math.min(1, dt * 2);
    const dc = lead.C - base.C;
    base.C = Math.abs(dc) > 2 ? lead.C : base.C + dc * Math.min(1, dt * 6);
  }
  // palette eases toward the album's colours, hue toward the key
  if (!follower) palette.to = wantedPalette(now);
  const k = Math.min(1, dt * (words.moment && now < words.until ? 0.9 : 1.5));
  for (const part of 'abfd') for (let i = 0; i < 3; i++) palette.cur[part][i] += (palette.to[part][i] - palette.cur[part][i]) * k;
  if (cTarget !== null) { let d = (cTarget - base.C) % 1; if (d > 0.5) d -= 1; if (d < -0.5) d += 1; base.C += d * Math.min(1, dt * 0.4); }

  Object.assign(u, {
    T: vt, B: L.b, M: L.m, H: L.h, BEAT: Math.max(L.beat, f.kick), TR: 0.62 + 0.4 * trailsSetting,
    KICK: f.kick, SNARE: f.snare, HAT: f.hat, PH: f.phase, BAR: f.bar, BPM: f.bpm, EN: f.energy, DROP: f.drop, BP: f.beatPulse,
    GOO: gooSetting, IRID: 0.25 + 0.6 * gooSetting,
    PA: palette.cur.a, PB: palette.cur.b, PF: palette.cur.f, PD: palette.cur.d,
  });
  // the melody: pitch height (exaggerated or flattened by the Melody setting), note pulses, colour
  const m = audio.tones.m, lean = (m.mel - 0.5) * melodySetting;
  u.MEL = Math.max(0, Math.min(1, 0.5 + lean)); u.NOTE = Math.min(1.5, m.note * melodySetting);
  u.MELV = Math.min(1, m.conf * Math.min(1, melodySetting * 2)); u.MELH = m.hue; u.TONE = m.tone;
  if (lk.react < 0.995) {                                     // a calm look: the drums stop reaching the picture, the bands settle
    const R = lk.react;
    for (const key of ['BEAT', 'KICK', 'SNARE', 'HAT', 'DROP', 'BP', 'NOTE']) u[key] *= R;
    for (const key of ['B', 'M', 'H']) u[key] = u[key] * R + 0.3 * (1 - R);
    u.EN = u.EN * R + 0.4 * (1 - R); u.PH = 1 - (1 - u.PH) * R;
  }
  // the look on screen: brightness (with a scene change's dip, a slow breath, and Sleep's long fade to black)
  if (fadeTo !== null) { dip = Math.max(0, dip - dt / 2); if (dip === 0) { setScene(fadeTo, { quiet: true }); fadeTo = null; } } else dip = Math.min(1, dip + dt / 3);
  const asleep = lookNow === 'sleep' ? Math.max(0, 1 - (now - lookSince) / (sleepMinutes * 60)) : 1;
  u.LG = lk.gain * dip * dip * (3 - 2 * dip) * (1 + 0.12 * lk.breath * Math.sin(now * 2 * Math.PI / 10.9)) * asleep;
  u.LS = lk.sat; u.LE = lk.edge; u.LW = lk.warm; u.LR = lk.react;
  // the pulse: a steady modulation found in the music is carried as fine rings in step with it. If the
  // screen cannot draw that many a second cleanly, it carries every second or fourth one.
  const ml = audio.mod, pulsing = ml.locked && !audio.demoing && audio.source !== 'demo';
  modAmp += ((pulsing && pulseOn && !stillOnly.matches ? lk.pulse : 0) - modAmp) * Math.min(1, dt * 0.7);
  if (pulsing) { let div = 1; while (ml.rateOut / div > fpsNow / 2.6 && div < 8) div *= 2; const c = ml.cycles(now) / div; u.MODP = c - Math.floor(c); }
  u.MODA = modAmp;
  if (pulsing && !pulseSeen && lookNow !== 'music' && !follower) caption('Pulse found  ·  ' + ml.rateOut.toFixed(1) + ' Hz');
  pulseSeen = pulsing;
  u.C = base.C + 0.4 * lean * m.conf;                        // a rising tune slides the palette one way, a falling one the other
  const hh = u.hist; hh[0] = m.mel; hh[1] = m.conf; hh[2] = f.energy; hh[3] = f.locked ? (Math.exp(-f.phase * 3.5) + 0.25 * Math.exp(-(((f.phase - 0.42) / 0.12) ** 2))) * (0.35 + 0.65 * Math.min(1, L.b)) : L.b / 1.5; hh[4] = f.kick / 1.5; hh[5] = m.note; hh[6] = L.m / 1.5; hh[7] = L.h / 1.5;
  const ph = f.phase;
  rawBT = f.bpm ? f.beatNo + ph * ph * (3 - 2 * ph) : rawBT + dt * 2 * rate;
  if (follower && lead && lead.BT != null) {                  // count beats from where the leader does, so beat-timed changes land together
    const d = lead.BT + (now - lead.at) * (f.bpm ? f.bpm / 60 : 2 * rate) - (rawBT + btOff);
    if (!f.bpm) btOff += d; else if (Math.abs(d) > 0.6) btOff += Math.round(d);
  } else if (!follower) btOff = 0;
  u.BT = rawBT + btOff;
  u.Z += dt * rate * (0.35 + u.B * 1.6);
  u.SP = (u.SP + dt * rate * 3.49 * (1 - 2.4 * f.drop)) % 6283.1853;       // 33 1/3 rpm; a drop spins the record back
  if (lookNow !== 'music') { if (auto && !follower && fadeTo === null && lk.hold > 30 && now - sceneStart > lk.hold) nextCalmScene(); }
  else if (auto && now - sceneStart > (calm < 0.5 ? 600 : 90)) setScene(u.scene + 1);   // keep moving through quiet passages
  renderer.adapt(dt, now, frameGap);
  if (follower && lead) figures.follow(lead.fig); else figures.update(f, m, dt * lk.pace * (wallpaper ? 0.12 + 0.88 * calm : 1));
  figures.uniforms(u);
  renderer.render(audio, u);
  meterRead(now);
  if (lookNow === 'music') { songId.update(now); remember(); }   // a calm look names nothing and looks nothing up
  npRender(now);
  if (now - readoutT > 0.25) {                                // the pulse readout, four times a second
    readoutT = now;
    let el = $('pulse');
    const show = readoutOn && pulsing;
    if (show && !el) { el = document.createElement('div'); el.id = 'pulse'; el.className = 'wp-pulse'; body.appendChild(el); }
    if (el) {
      el.classList.toggle('show', show);
      if (show) el.textContent = 'Pulse ' + ml.rateOut.toFixed(1) + ' Hz  ·  depth ' + Math.round(ml.depthOut * 100) + '%  ·  ' + (ml.narrowFor >= 3 ? 'mid band' : 'all bands') + '  ·  locked';
    }
  }
  // how sure we are the album on screen is the song playing: 1 known, 0.4 while a change is suspected, 0 otherwise
  let artc = song && songId.state === 'known' ? 1 : song && (songId.state === 'suspect' || songId.state === 'identifying') ? 0.4 : 0;
  if (follower && lead) artc = lead.artc;
  u.ARTC += (artc - u.ARTC) * Math.min(1, dt * 1.5);
  // the lyrics, under the same rule as the song card: only for a song Song ID is sure of right now. Listening,
  // asking, a suspected change, a skip, silence, an unknown song: no line. A follower shows what its leader shows.
  let ly = null;
  if (follower) ly = lyricsOn && lead && lead.ly || null;
  else {
    const want = (lyricsOn || wordsOn) && songId.enabled ? song : null;
    lyricSync.track(want);
    const line = want && songId.state === 'known' && songId.confirmed ? lyricSync.at(now) : null;   // a name from a first short listen waits for its second opinion
    // once the lyrics know which clock the song runs on, the song library remembers it
    const le = want && lyricSync.entry;
    if (le && le.synced && le.state === 'ready' && le.anchor && !le.cands) songId.lyricPosition(lyricSync.position(now), now);
    if (lyricsOn) ly = line;
    readWords(want && songId.confirmed ? want : null, line, now, f);
  }
  const lyKey = ly ? [ly.k, ly.cur, ly.prev, ly.next].join('|') : '';
  if (lyKey !== lyricKey) { lyricKey = lyKey; lyricNow = ly; lookT = 0; }   // tell the other displays at once
  lyricLayer.show(ly);
  lyricLayer.frame((wallpaper ? 1 - u.BGA : 1) * (saverOn ? 1 : glOpacity), f.beatPulse);
  // the tonearm: down while music plays, lifted in silence and while a skip is being checked
  const checking = songId.doubting || (!song && (songId.state === 'suspect' || songId.state === 'identifying'));
  let arm = audio.source !== 'demo' && ((f.quiet && f.quietFor > 1) || checking) ? 0 : 1;
  if (follower && lead) arm = lead.arm;
  if (rotating && !follower && calm > 0.5 && now - paletteT > paletteEvery && !(wordsOn && palette.words)) {   // a different palette every so often; the colours ease across
    paletteT = now;
    setPreset(presetIx + 1 + (Math.random() * (PALETTES.length - 1) | 0), false);
  }
  if (wallpaper && !follower && now - lookT > 0.2) {          // five times a second, tell the host how this screen looks
    lookT = now;
    const t = palette.to;
    post({ type: 'look', look: { scene: u.scene, K: u.K, C: base.C, T: vt, BT: u.BT, to: { a: [...t.a], b: [...t.b], f: [...t.f], d: [...t.d] }, art: artUrl, artc, arm, ly: lyricNow, fig: figures.state(),
      lk: lookNow, mod: pulsing ? { r: +ml.rateOut.toFixed(2), d: +ml.depthOut.toFixed(3), n: ml.narrowFor >= 3 } : null } });
  }
  u.ARM += (arm - u.ARM) * Math.min(1, dt * 2);
  if (!dock.classList.contains('hidden')) {
    const v = [L.b, L.m, (L.m + L.h) / 2, L.h];
    bars.forEach((b, i) => { b.style.height = (18 + Math.min(1, v[i]) * 82) + '%'; });
  }
}

// ---------- Wallpaper host ----------
if (wallpaper) {
  const setting = {
    goo: v => { gooSetting = +v; }, melody: v => { melodySetting = +v; }, trails: v => { trailsSetting = +v; },
    sensitivity: v => { audio.sensitivity = +v; }, fps: v => { fpsCap = +v || 60; }, quality: v => renderer.setQuality(String(v)),
    opacity: v => { glOpacity = +v; if (!saverOn) $('gl').style.opacity = glOpacity; },  // below 1 the desktop shows through the picture
    songid: v => { if (!!v !== songId.enabled) setSongId(!!v); },
    lyrics: v => setLyrics(!!v),
    words: v => setWords(!!v),
    card: v => { cardOn = !!v; body.classList.toggle('np-on', cardOn); },
    keycolors: v => { keyColors = !!v; if (!keyColors) cTarget = null; }, symmetry: v => setSymmetry(+v || 8),
    stayOn: v => { if (v) { veil = veilTo = 0; } },
    paletteEvery: v => { paletteEvery = Math.max(2, +v || 45); },
    look: v => { if (LOOKS[v] || v === 'auto') pickLook(String(v)); },
    hint: v => { hinted = !!v; },                              // the host knows the source is a functional music app
    pulse: v => { pulseOn = !!v; }, readout: v => { readoutOn = !!v; },
    sleepMinutes: v => { sleepMinutes = Math.max(0.2, +v || 20); },
    meter: v => { meter = v ? { rows: Array.from({ length: 90 }, () => new Float32Array(96)), t: new Float64Array(90), head: 0, n: 0 } : null; },
    follower: v => {
      if (!!v === follower) return;
      follower = !!v;
      if (follower) { history.save(); cTarget = null; clearSongDisplay(); }
      else { if (followArt) renderer.setArt(null); lead = null; followArt = null; }   // this screen leads now: its own Song ID takes over
    },           // keep drawing through silence instead of handing back to the wallpaper
  };
  window.phospheneHost = {
    info: () => ({ scenes: SCENES.map(s => s.name), palettes: PALETTES.map(p => p.name) }),
    // 16-bit mono samples, base64: the audio the Mac is playing
    pcm(b64, rate) {
      if (rate !== audio.tapRate || audio.source !== 'native') audio.useNative(rate);
      const bin = atob(b64), n = bin.length >> 1, out = new Float32Array(n);
      for (let i = 0; i < n; i++) { let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); if (v & 0x8000) v -= 0x10000; out[i] = v / 32768; }
      const gap = performance.now() / 1000 - audio.lastPush;
      audio.pushPCM(out);
      if (paused) { if (gap > 3 && audio.lastPush && songId.match) songId.reset(); hearOnly(); }   // covered: only listen. After a silence, whatever played is over
    },
    set(key, value) { if (setting[key]) setting[key](value); },
    setScene: i => setScene(i, { quiet: true }),
    // music has just started: open on this scene, or in a calm look on one of that look's own
    start: i => { const set = LOOK_SCENES[lookNow]; setScene(set && set.length ? set[Math.random() * set.length | 0] : i, { quiet: true }); },
    next: () => nextLook(),
    go: i => lookAt(i),                                        // the skip button and the menu's stepper
    // a caption that fades in at the bottom left of the desktop and out again (the scene's name after a skip)
    label(text) { caption(text); },
    setAuto: on => setAuto(!!on),
    setPalette: (i, byHand) => setPaletteMode(i, byHand),
    showPreset: (i, byHand) => showPreset(i, byHand),          // the menu's stepper, and the random start
    shift: () => shiftColors(),
    // name this song now: the card shows for the answer even when it is switched off
    identify() { body.classList.add('np-on'); identifyNow(); setTimeout(() => body.classList.toggle('np-on', cardOn), 30000); },
    forgetLibrary: () => forgetLibrary(),
    tellHistory: () => tellHistory(),
    // another display's engine leads: take its scene, symmetry, palette, hue, clock and album art
    follow(s) {
      if (!follower || !s) return;
      const first = !lead;
      lead = { ...s, at: performance.now() / 1000 };
      if (s.scene !== u.scene) setScene(s.scene, { quiet: true });
      if (s.K !== u.K) setSymmetry(s.K);
      palette.to = s.to;
      if (first) { base.C = s.C; vt = s.T; }
      if (s.art !== followArt) {
        followArt = s.art;
        if (!s.art) renderer.setArt(null);
        else loadArt(s.art).then(img => { if (followArt === s.art) renderer.setArt(img); }).catch(() => {});
      }
    },
    // how much of each screen edge the menu bar and Dock take up, so the song card can sit clear of them
    insets(top, right, bottom, left) {
      const st = document.documentElement.style;
      st.setProperty('--inset-t', top + 'px'); st.setProperty('--inset-r', right + 'px'); st.setProperty('--inset-b', bottom + 'px'); st.setProperty('--inset-l', left + 'px');
    },
    // optional: a copy of the user's wallpaper image for this screen, to liquefy it instead of dissolving through it
    backdrop(url) {
      if (!url) { hasBackdrop = false; renderer.setBackdrop(null); return; }
      const img = new Image();
      img.onload = () => { renderer.setBackdrop(img); hasBackdrop = true; };
      img.onerror = () => { hasBackdrop = false; };
      img.src = url;
    },
    // music started: wake up and melt in.  music stopped: melt back, then report asleep.
    wake(seconds = 3.5) { paused = false; veilTo = 0; veilDur = seconds; startLoop(); },
    sleep(seconds = 3) { veilTo = 1; veilDur = seconds; if (paused || veil === 1) { veil = 1; post({ type: 'asleep' }); } },
    setPaused(p) { paused = !!p; if (!paused) startLoop(); },
    // Screen saver: the picture fills the screen over black at full strength, and keeps moving on a silent
    // groove of its own when nothing is playing. Turning it off hands back to the wallpaper's own rules.
    saver(on) {
      saverOn = !!on; audio.idleDemo = saverOn;
      body.classList.toggle('saver', saverOn);
      document.documentElement.style.background = body.style.background = saverOn ? '#000' : 'transparent';
      $('gl').style.opacity = saverOn ? 1 : glOpacity;
      if (saverOn) { paused = false; veilTo = 0; veilDur = 1.5; startLoop(); }
      // a screen saver keeps changing: the leading screen moves through the scenes whatever the menu says
      if (!follower) { if (saverOn) { if (autoBefore === null) autoBefore = auto; setAuto(true); } else if (autoBefore !== null) { setAuto(autoBefore); autoBefore = null; } }
    },
    // what the pulse detector hears right now, for the host's log
    pulse: () => ({ ...audio.mod.info(), bpm: Math.round(F().bpm), look: lookNow, scene: SCENES[u.scene].name }),
    state: () => ({
      scene: u.scene, auto, palette: presetIx, paused, veil: +veil.toFixed(2), calm: +calm.toFixed(2), quiet: F().quiet,
      rms: +(audio.rms || 0).toFixed(4), bpm: Math.round(F().bpm), note: audio.tones.m.name, songState: songId.state,
      song: song ? song.title + ' / ' + song.artist : null, fps: Math.round(fpsNow), size: [renderer.W, renderer.H],
      songLib: { ...songId.library, ...songId.counts, byEar: !!(song && song.lib), followed: songId.followed(performance.now() / 1000) },
      played: history.list().slice(0, 5).map(p => ({ title: p.title, artist: p.artist, heard: p.heard })), canvas: [renderer.CW, renderer.CH], backdrop: hasBackdrop, err: renderer.lastError || null,
      label: $('wpLabel') ? $('wpLabel').textContent : null,
      follower, pinned, rotating, saver: saverOn, demoing: !!audio.demoing, BT: +u.BT.toFixed(2), K: u.K, hue: +base.C.toFixed(3), clock: +vt.toFixed(2), to: palette.to.a.concat(palette.to.d).map(v => +v.toFixed(3)),
      cur: palette.cur.a.concat(palette.cur.d).map(v => +v.toFixed(3)), art: follower ? followArt : artUrl,
      look: { setting: lookSetting, now: lookNow, hinted, gain: +u.LG.toFixed(3), react: +lk.react.toFixed(2), pace: +lk.pace.toFixed(2) },
      pulse: { ...audio.mod.info(), on: pulseOn, amp: +modAmp.toFixed(3), phase: +u.MODP.toFixed(2) }, flicker: meterReport(),
      words: { on: wordsOn, palette: wordsOn && !follower ? wantedPalette(performance.now() / 1000).name : null, by: words.mood ? 'mood' : words.read ? words.read.by || null : null,
        why: words.read ? words.read.why : null, mood: words.mood ? { valence: words.mood.valence, arousal: words.mood.arousal } : null,
        moment: words.moment && performance.now() / 1000 < words.until ? words.moment.name : null },
      lyrics: { on: lyricsOn, showing: !!lyricKey, chars: lyricNow ? lyricNow.cur.length : 0, ...(follower ? {} : lyricSync.info(performance.now() / 1000)) },
    }),
    // the centre pixel as it is composited, alpha included (self-test: 0 alpha means the desktop shows through)
    pixel() {
      if (paused) return null;
      const gl = renderer.gl, px = new Uint8Array(4);
      renderer.render(audio, u); gl.readPixels(renderer.CW >> 1, renderer.CH >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return [...px];
    },
    // one frame as a JPEG data URL (the host's self-test)
    grab() { renderer.render(audio, u); return $('gl').toDataURL('image/jpeg', 0.85); },
  };
}

// ---------- Boot ----------
// ?scene= takes a number or a name (names survive a new running order: ?scene=singing-sand)
const plain = t => t.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');
const qScene = params.get('scene') || '', qByName = SCENES.findIndex(s => plain(s.name) === plain(qScene)), qNum = parseInt(qScene, 10);
setScene(qByName >= 0 ? qByName : qNum >= 1 && qNum <= SCENES.length ? qNum - 1 : !wallpaper && store.get('randomstart', false) ? Math.random() * SCENES.length | 0 : 0, { quiet: true });
setAuto(auto);
document.querySelectorAll('#look button').forEach(b => b.onclick = () => pickLook(b.dataset.look));
syncLookButtons();
updateNow();
if (wallpaper) {
  body.classList.add('clean', 'wallpaper'); hiddenByUser = true; dock.classList.add('hidden');
  document.documentElement.style.background = body.style.background = 'transparent';
  audio.useNative(48000); onSourceChanged();
  paused = true;                                             // asleep until the host hears music
  frame(performance.now() / 1000);                           // one frame now, so the first scene is compiled before it is needed
  post({ type: 'ready', ...window.phospheneHost.info() });
}
else if (params.get('ui') === '0') { body.classList.add('clean'); hiddenByUser = true; dock.classList.add('hidden'); }
else if (params.has('demo') || params.has('scene')) enter();
else body.classList.add('welcome');
// Development host (dev.html): reuse the tab audio the outer page is already capturing.
try {
  const shared = parent !== window && parent.__phospheneStream;
  if (shared) audio.useStream(shared, 'tab').then(() => { onSourceChanged(); enter(); });
} catch {}
startLoop();
