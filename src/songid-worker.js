// Song ID's ears, off the main thread so the visuals never stutter:
//   - fingerprints an excerpt for the recognition service (shazam.js)
//   - keeps the song library (library.js): hears the audio as it plays, says which library song it is
//     and where in it we are, learns the song being played, and stores it all in IndexedDB
import { toPcm16k, fingerprint } from './shazam.js';
import { Library, Listener } from './library.js';

const lib = new Library({ max: 300 }), ears = new Listener(lib);
let db = null, persist = false, saveT = 0;

// ---- storage: one record a song, on this device only ----
const idb = req => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
async function open() {
  try {
    const req = indexedDB.open('phosphene-library', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('songs', { keyPath: 'key' });
    db = await idb(req);
    for (const s of await idb(db.transaction('songs').objectStore('songs').getAll())) if (s && s.key && Array.isArray(s.blocks) && s.blocks.length) lib.put(s);
    persist = true;
  } catch { db = null; persist = false; }                  // private windows and some embedded views: the library lasts for the visit only
  report();
}
function report() { postMessage({ type: 'library', ...lib.stats(), persist }); }
async function save() {
  saveT = performance.now();
  lib.commit();
  const put = [...lib.dirty].map(k => lib.stored(k)).filter(s => s && s.blocks.length), gone = [...lib.gone];
  lib.dirty.clear(); lib.gone.clear();
  if (db && (put.length || gone.length)) {
    try {
      const tx = db.transaction('songs', 'readwrite'), st = tx.objectStore('songs');
      for (const s of put) st.put(s);
      for (const k of gone) st.delete(k);
      await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = tx.onabort = () => rej(tx.error); });
    } catch { for (const s of put) lib.dirty.add(s.key); }
  }
  report();
}
const ready = open();
let ticking = 0;

onmessage = async e => {
  const d = e.data;
  if (d.samples && d.id) {                                   // an excerpt to fingerprint for the service
    try { postMessage({ id: d.id, ...fingerprint(toPcm16k(d.samples, d.rate)) }); }
    catch (err) { postMessage({ id: d.id, error: String(err.message || err) }); }
    return;
  }
  if (d.type === 'ticks') { clearInterval(ticking); ticking = d.on ? setInterval(() => postMessage({ type: 'tick' }), 50) : 0; return; }
  await ready;
  if (d.type === 'feed') {                                   // the audio as it plays, about a second at a time
    postMessage({ type: 'heard', ...ears.feed(d.samples, d.rate, d.at, d.fresh) });
    if (lib.session && performance.now() - saveT > 30000) save();
  }
  else if (d.type === 'song') { const was = lib.session && lib.session.key; ears.song(d.key, d.meta, d.pos, d.at, d); if (was !== String(d.key)) save(); }
  else if (d.type === 'rename') { ears.rename(d.key, d.meta, d.pos, d.at); save(); }
  else if (d.type === 'none') { ears.none(); save(); }
  else if (d.type === 'wrong') { ears.wrong(); save(); }
  else if (d.type === 'cut') ears.cut(d.at);
  else if (d.type === 'meta') { const s = lib.get(d.key); if (s) { s.meta = { ...s.meta, ...d.meta }; lib.dirty.add(s.key); } }
  else if (d.type === 'remove') { if (ears.cur && ears.cur.key === String(d.key)) ears.cur = null; lib.remove(d.key); save(); }
  else if (d.type === 'clear') { ears.cur = null; for (const k of [...lib.songs.keys()]) lib.remove(k); save(); }
  else if (d.type === 'save') save();
  else if (d.type === 'list') postMessage({ type: 'list', songs: [...lib.songs.values()].filter(s => s.blocks.length).sort((a, b) => b.last - a.last)
    .map(s => ({ key: s.key, title: s.meta?.title, artist: s.meta?.artist, plays: s.plays, last: s.last, seconds: lib.coverage(s).reduce((x, y) => x + y, 0) })) });
};
