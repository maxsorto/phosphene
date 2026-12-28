// The songs that played, newest first: what they were, when, and where to find them again.
//
// A play is written down once Song ID is sure of the name (its second opinion is in), and stays open while
// the song goes on, so a pause, a seek or a loop does not make a second entry. Everything is kept in this
// browser (or in the Mac app) and goes nowhere. Several pages can share one history: every write starts from
// what is stored, and a change made in another page is picked up.
import { sameSong, describe } from './songid.js';

const KEY = 'phosphene.history';
const MAX = 1000;                    // plays kept; the oldest make room
const RESUME = 10 * 60e3;            // the same song again within this long is still the same play
const SAVE_EVERY = 15e3;             // how often the length of the play on now is written down

export class History {
  constructor({ storage = localStorage, max = MAX } = {}) {
    this.storage = storage; this.max = max; this.onChange = () => {};
    this.open = null; this.gone = null; this.tickAt = 0;     // gone: a song taken off the list while it plays; it does not come back by itself
    this.savedAt = 0;
    if (typeof addEventListener === 'function') addEventListener('storage', e => { if (e.key === KEY || e.key === null) { this.check(); this.onChange(); } });
  }
  // [{ at, last, heard, key, title, artist, album, year, genre, art, url }], times in ms, heard in seconds
  list() { try { const l = JSON.parse(this.storage.getItem(KEY)); return Array.isArray(l) ? l.filter(p => p && p.title && p.at) : []; } catch { return []; } }
  check() { if (this.open && !this.list().some(p => p.at === this.open.at)) { this.gone = this.open.key; this.open = null; } }
  write(list) { try { this.storage.setItem(KEY, JSON.stringify(list.slice(0, this.max))); } catch {} }

  // Song ID is sure this is playing right now. Called as often as you like.
  playing(m, now = Date.now()) {
    const key = String(m.key), step = now - this.tickAt; this.tickAt = now;
    if (this.open && this.open.key === key && now - this.open.last < RESUME) {
      if (step > 0 && step < 3000) this.open.heard += step / 1000;
      this.open.last = now;
      if (now - this.savedAt >= SAVE_EVERY) this.save(now);
      return;
    }
    if (this.gone === key) return;
    this.gone = null;
    if (this.open) this.save(now);
    this.open = null;
    const list = this.list(), top = list[0];
    const { title, artist, album, year, genre, art, url } = describe(m), song = { key, title, artist, album, year, genre, art, url };
    const again = top && now - top.last < RESUME && sameSong(top, m);
    const better = top && m.instead && String(m.instead) === top.key && now - top.last < 60e3;    // it was this song all along: the first name was wrong
    if (again || better) this.open = Object.assign(top, song, { last: now });
    else {
      this.open = { at: list.some(p => p.at === now) ? now + 1 : now, last: now, heard: 0, ...song };
      list.unshift(this.open);
    }
    this.savedAt = now; this.write(list); this.onChange();
  }
  save(now = Date.now()) {
    if (!this.open) return;
    this.savedAt = now; this.check();
    if (!this.open) return;
    const list = this.list(), i = list.findIndex(p => p.at === this.open.at);
    list[i] = { ...list[i], last: this.open.last, heard: Math.round(this.open.heard) };
    this.write(list);
  }
  remove(at) { this.write(this.list().filter(p => p.at !== at)); this.check(); this.onChange(); }
  clear() { this.write([]); this.check(); this.onChange(); }
}

// Where to listen to a song: a search, because it works for every song in every country.
export function links(p) {
  const q = encodeURIComponent([p.title, p.artist].filter(Boolean).join(' ')), out = [
    ['Spotify', 'https://open.spotify.com/search/' + q],
    ['Apple Music', 'https://music.apple.com/search?term=' + q],
    ['YouTube', 'https://www.youtube.com/results?search_query=' + q],
  ];
  if (/^https:\/\/([a-z0-9-]+\.)*shazam\.com\//i.test(p.url || '')) out.push(['Shazam', p.url]);
  return out;
}

const day = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
export function dayName(t, now = Date.now()) {
  const n = Math.round((day(now) - day(t)) / 864e5);
  if (n <= 0) return 'Today';
  if (n === 1) return 'Yesterday';
  return new Date(t).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', ...(new Date(t).getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' }) });
}
const clock = t => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
export const asText = list => list.map(p => `${p.title} - ${p.artist || 'Unknown artist'}`).filter((x, i, all) => all.indexOf(x) === i).join('\n');

async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0;user-select:text;-webkit-user-select:text';
  document.body.append(t); t.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch {}
  t.remove(); return ok;
}

// The list itself, drawn into `root`. Returns { draw }: call it when the list comes into view or has changed.
export function historyView(root, history) {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const find = el('input', 'hist-find'), list = el('div', 'hist-list'), foot = el('div', 'hist-foot');
  find.type = 'search'; find.placeholder = 'Find a song or artist'; find.setAttribute('aria-label', 'Find a song or artist'); find.autocomplete = 'off'; find.spellcheck = false;
  const count = el('span', 'hist-count'), copyBtn = el('button', 'pill-btn', 'Copy list'), clearBtn = el('button', 'pill-btn', 'Clear');
  foot.append(count, copyBtn, clearBtn); root.append(find, list, foot);
  let shown = [], sure = 0, rows = new Map();           // rows are kept while their song is unchanged, so a redraw loads no cover twice

  const rowKey = p => JSON.stringify([p.at, p.title, p.artist, p.album, p.year, p.genre, p.art, p.url]);
  function row(p) {
    const d = el('details', 'hist-song'), s = el('summary'), art = el('span', 'hist-art'), text = el('span', 'hist-text');
    if (/^https:/.test(p.art || '')) { const i = new Image(); i.loading = 'lazy'; i.alt = ''; i.src = '/api/art?u=' + encodeURIComponent(p.art.replace(/\/\d+x\d+(cc|bb)?\./, '/120x120$1.')); i.onerror = () => { i.remove(); rows.delete(rowKey(p)); }; art.append(i); }
    text.append(el('b', '', p.title), el('small', '', p.artist || 'Unknown artist'));
    s.append(art, text, el('time', '', clock(p.at)));
    const more = el('div', 'hist-more'), about = [p.album, p.year, p.genre].filter(Boolean).join(' · ');
    if (about) more.append(el('small', '', about));
    const go = el('span', 'hist-links');
    for (const [name, url] of links(p)) { const a = el('a', '', name); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; go.append(a); }
    const gone = el('button', '', 'Remove'); gone.onclick = () => history.remove(p.at); go.append(gone);
    more.append(go); d.append(s, more);
    d.ontoggle = () => { if (d.open) for (const o of list.querySelectorAll('details[open]')) if (o !== d) o.open = false; };
    return d;
  }
  function draw() {
    const all = history.list(), q = find.value.trim().toLowerCase(), top = list.scrollTop, kept = new Map();
    shown = q ? all.filter(p => [p.title, p.artist, p.album, p.genre].some(x => String(x || '').toLowerCase().includes(q))) : all;
    const out = []; let under = '';
    for (const p of shown) { const name = dayName(p.at); if (name !== under) out.push(el('h3', '', under = name)); const k = rowKey(p), e = rows.get(k) || row(p); kept.set(k, e); out.push(e); }
    if (!q) rows = kept; else for (const [k, e] of kept) rows.set(k, e);
    if (!out.length) out.push(el('p', 'hist-none', q ? 'No song like that yet.' : 'Songs appear here as Song ID names them.'));
    list.replaceChildren(...out);
    list.scrollTop = top;
    find.hidden = all.length < 8 && !q; foot.hidden = !all.length;
    count.textContent = q ? `${shown.length} of ${all.length}` : `${all.length} song${all.length === 1 ? '' : 's'}`;
  }
  const calm = () => { clearTimeout(sure); sure = 0; clearBtn.textContent = 'Clear'; };
  find.oninput = draw;
  copyBtn.onclick = async () => { copyBtn.textContent = await copy(asText(shown)) ? 'Copied' : 'Could not copy'; setTimeout(() => { copyBtn.textContent = 'Copy list'; }, 1600); };
  clearBtn.onclick = () => { if (!sure) { clearBtn.textContent = 'Clear all?'; sure = setTimeout(calm, 3500); return; } calm(); find.value = ''; history.clear(); };   // two presses, so one slip loses nothing
  return { draw };
}
