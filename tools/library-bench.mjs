// Bench for the song library (src/library.js): plays real songs a second at a time, the way the app hears
// them, and reports how fast and how surely the library names them again.
//
//   node tools/library-bench.mjs song1.wav song2.wav ... songN.wav
//
// Give it at least four songs as 48 kHz mono 16-bit WAV files; the last one is never learned and stands for
// "a song the library has not heard". To make one from any audio file on a Mac:
//   afconvert -f WAVE -d LEI16@48000 -c 1 song.mp3 song.wav
// (or: ffmpeg -i song.mp3 -ac 1 -ar 48000 -c:a pcm_s16le song.wav). Nothing is sent anywhere.
import { readFileSync } from 'node:fs';
import { Library, Listener, FPS } from '../src/library.js';
const files = process.argv.slice(2);
if (files.length < 4) { console.error('usage: node tools/library-bench.mjs a.wav b.wav c.wav d.wav [more.wav]'); process.exit(1); }
const wav = p => { const b = readFileSync(p); let o = 12; while (b.toString('ascii', o, o + 4) !== 'data') o += 8 + b.readUInt32LE(o + 4); const n = b.readUInt32LE(o + 4) >> 1, x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = b.readInt16LE(o + 8 + 2 * i) / 32768; return { x, rate: b.readUInt32LE(24) }; };
const songs = files.map((f, i) => ({ ...wav(f), key: 'song' + (i + 1) })), K = songs.length - 1, stranger = songs[K];
const rnd = (() => { let s = 777; return () => (s = (s * 1103515245 + 12345) >>> 0) / 4294967296; })();
const noisy = (x, amt) => { if (!amt) return x; let p = 0; for (const v of x) p += v * v; const sd = Math.sqrt(p / x.length + 1e-9) * amt, o = new Float32Array(x.length); let lp = 0, hp = 0; for (let i = 0; i < x.length; i++) { const v = x[i] + (rnd() + rnd() + rnd() - 1.5) * 2 * sd; lp += 0.25 * (v - lp); hp += 0.04 * (lp - hp); o[i] = (lp - hp) * 0.4; } return o; };
const lib = new Library(), L = new Listener(lib);
let wall = 1000;
// play `secs` of a song from `from`, a second at a time (with jitter on the delivery time); cb(rep, songPos, t) each second
function play(song, from, secs, cb, noise = 0) {
  const { x, rate } = song; let a = Math.round(from * rate);
  for (let t = 1; t <= secs && a + rate <= x.length; t++) {
    const chunk = noisy(x.subarray(a, a + rate), noise); a += rate; wall += 1;
    const rep = L.feed(chunk, rate, wall + rnd() * 0.04);
    if (cb && cb(rep, a / rate, t) === false) break;
  }
}
// 1. first play of every song but the last (which stays unknown), with position checks from "the service": first at 5 s, again at 11 s, then every 45 s
let t0 = performance.now(), fed = 0;
for (const s of songs.slice(0, K)) {
  const dur = s.x.length / s.rate, err = () => (rnd() - 0.5) * 0.6;
  let anchorErr = err();
  play(s, 0, Math.floor(dur) - 1, (rep, pos, t) => {
    fed++;
    if (rep.hit) console.log('  !! hit during first play', s.key, rep.hit.key, rep.hit.n);
    if (t === 5) L.song(s.key, { title: s.key }, pos + anchorErr, rep.at, { learn: false });
    else if (t === 11 || (t > 11 && (t - 11) % 45 === 0) || t === Math.floor(dur) - 14) L.song(s.key, null, pos + err(), rep.at, { learn: true });
  });
  L.none(); L.cut(wall); wall += 3;
}
console.log(`first plays: ${fed} s of audio in ${((performance.now() - t0) / 1000).toFixed(1)} s`, JSON.stringify(lib.stats()));
for (const s of lib.songs.values()) { const o = songs.find(x => x.key === s.key), dur = o.x.length / o.rate; console.log(`  ${s.key}: learned ${s.cov.reduce((a, b) => a + b, 0)} of ${dur.toFixed(0)} s, blocks ${s.blocks.length}`); }

// 2. repeat plays from random places: time to name, where it says we are, then tracking for 40 s
for (const [label, noise] of [['clean', 0], ['small speaker + noise', 0.7]]) {
  let named = 0, n = 0, tt = [], perr = [], wrong = 0, nearS = 0, covS = 0, missRuns = 0, secsT = 0;
  for (const s of songs.slice(0, K)) for (let k = 0; k < 6; k++) {
    const dur = s.x.length / s.rate, from = 3 + rnd() * (dur - 70);
    let got = null, run = 0; n++;
    L.none(); L.cut(wall);
    play(s, from, 45, (rep, pos, t) => {
      if (!got && rep.hit) {
        got = t; tt.push(t);
        if (rep.hit.key !== s.key) wrong++;
        perr.push(rep.hit.pos - pos);                 // library timeline vs the file's (includes the first play's service error)
        L.song(rep.hit.key, null, rep.hit.pos, rep.hit.at, { exact: true });
      } else if (got && rep.cur) {
        secsT++; if (rep.cur.covered >= 0.8) covS++; if (rep.cur.near) nearS++;
        if (rep.cur.lost >= 4) { if (!run) missRuns++; run = 1; } else run = 0;
        if (rep.cur.near) L.song(s.key, null, rep.cur.pos, rep.at, { exact: true });
      }
    }, noise);
    if (got) named++;
    wall += 3;
  }
  tt.sort((a, b) => a - b); const abs = perr.map(Math.abs).sort((a, b) => a - b);
  console.log(`repeat plays (${label}): named ${named}/${n}, wrong song ${wrong}, seconds to name: median ${tt[tt.length >> 1]}, worst ${tt[tt.length - 1]}; position off by median ${abs[abs.length >> 1]?.toFixed(2)} s, worst ${abs[abs.length - 1]?.toFixed(2)} s; while following: heard as itself ${(100 * nearS / secsT).toFixed(1)}% of seconds, false "lost it" ${missRuns}`);
}
// 3. a song the library has never heard, 3 minutes
{ L.none(); L.cut(wall); let hits = 0; play(stranger, 10, 180, rep => { if (rep.hit) hits++; }); console.log('unknown song, 180 s: false names', hits); wall += 3; }
// 4. a seek inside a known song, with no gap: how long until the new place is known
{ const tt = []; let fail = 0;
  for (let k = 0; k < 14; k++) { const s = songs[k % K], dur = s.x.length / s.rate; L.none(); L.cut(wall);
    let ok = false; play(s, 20, 12, rep => { if (rep.hit) { L.song(rep.hit.key, null, rep.hit.pos, rep.hit.at, { exact: true }); ok = true; } });
    const to = 60 + rnd() * (dur - 110); let got = 0;
    play(s, to, 15, (rep, pos, t) => { if (rep.hit && rep.hit.key === s.key && !(rep.cur && rep.cur.near) && Math.abs(rep.hit.pos - pos) < 1.2) { got = t; return false; } });
    if (got) tt.push(got); else fail++; wall += 3; }
  tt.sort((a, b) => a - b); console.log(`seek inside a known song: found ${tt.length}/14, median ${tt[tt.length >> 1]} s, worst ${tt[tt.length - 1]} s`); }
// 5. straight into another known song with no gap; and into the unknown one
{ const tt = []; let fail = 0, lost = [];
  for (let k = 0; k < 14; k++) { const a = songs[k % K], b = songs[(k + 1 + (k % (K - 1))) % K === k % K ? (k + 1) % K : (k + 1 + (k % (K - 1))) % K]; L.none(); L.cut(wall);
    play(a, 40, 12, rep => { if (rep.hit) L.song(rep.hit.key, null, rep.hit.pos, rep.hit.at, { exact: true }); else if (rep.cur?.near) L.song(a.key, null, rep.cur.pos, rep.at, { exact: true }); });
    let got = 0; play(b, 30 + rnd() * 60, 15, (rep, pos, t) => { if (rep.hit && rep.hit.key === b.key && !(rep.cur && rep.cur.near)) { got = t; return false; } });
    if (got) tt.push(got); else fail++; wall += 3; }
  for (let k = 0; k < K; k++) { const a = songs[k]; L.none(); L.cut(wall);
    play(a, 40, 12, rep => { if (rep.hit) L.song(rep.hit.key, null, rep.hit.pos, rep.hit.at, { exact: true }); else if (rep.cur?.near) L.song(a.key, null, rep.cur.pos, rep.at, { exact: true }); });
    let run = 0, got = 0; play(stranger, 30 + k * 15, 20, (rep, pos, t) => { if (rep.cur?.lost >= 4) { got = t; return false; } });
    lost.push(got); wall += 3; }
  tt.sort((a, b) => a - b); console.log(`straight into another known song: named ${tt.length}/14, median ${tt[tt.length >> 1]} s, worst ${tt[tt.length - 1]} s`);
  console.log('straight into an unknown song: seconds until the old one is doubted', lost.join(' ')); }
