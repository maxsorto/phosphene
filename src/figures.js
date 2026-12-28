// Figures: which way the plate is singing. Chladni's plates do not glide between patterns, they hold one
// and then snap to the next when the pitch finds another resonance. This picks the resonance from the tune:
// low notes the simple figures, high notes the fine ones, held for a couple of beats so the sand has time to
// settle, then crossed over quickly. Every scene in the Chladni family reads the same figure.

// (m, n, sign) in order of the frequency a square plate rings them at, m*m + n*n. The sign decides whether
// the two halves add or cancel: with a minus the diagonals always stay still.
export const FIGURES = [
  [1, 2, 1], [1, 3, -1], [2, 3, 1], [1, 4, 1], [2, 4, -1], [3, 4, 1], [1, 5, -1], [2, 5, 1], [3, 5, -1], [3, 5, 1],
  [1, 6, 1], [2, 6, -1], [4, 5, 1], [3, 6, 1], [1, 7, -1], [4, 6, -1], [2, 7, 1], [3, 7, -1], [5, 6, 1], [4, 7, 1],
  [3, 8, 1], [5, 7, -1], [4, 8, -1], [5, 8, 1], [6, 7, 1],
];
const CROSS = 0.45;                        // seconds to cross from one figure to the next

export class Figures {
  constructor() { this.a = 4; this.b = 8; this.x = 1; this.n = 0; this.since = 0; this.beat = 0; this.onChange = () => {}; }

  // f: the rhythm (features.f), m: the melody (tones.m), dt already slowed by the look's pace
  update(f, m, dt) {
    this.x = Math.min(1, this.x + dt / CROSS); this.since += dt;
    const beats = f.locked && f.bpm ? this.since * f.bpm / 60 : this.since * 2;
    const h = Math.max(0, Math.min(1, m.raw * 1.25 - 0.1));
    const want = Math.round(h * (FIGURES.length - 1));
    const newBeat = f.beatNo !== this.beat; this.beat = f.beatNo;
    if (f.quiet || !(f.locked ? newBeat : true)) return;
    if (beats >= 1.9 && m.conf > 0.3 && Math.abs(want - this.b) > 1) this.go(want);
    else if (beats >= 7.9) this.go(this.b + (this.b > FIGURES.length - 4 || (this.n % 2 && this.b > 2) ? -2 : 3));   // one held note: move on every two bars
  }
  go(i) {
    this.a = this.b; this.b = Math.max(0, Math.min(FIGURES.length - 1, i));
    this.x = 0; this.since = 0; this.n++; this.onChange();
  }
  // another display leads: take its figure
  follow(s) { if (s && s.n !== this.n) { this.a = this.b; this.b = s.b; this.n = s.n; this.x = 0; this.since = 0; } }
  state() { return { b: this.b, n: this.n }; }

  uniforms(u) {
    const A = FIGURES[this.a], B = FIGURES[this.b];
    u.FIG = [A[0], A[1] * A[2], B[0], B[1] * B[2]];
    u.FIGX = this.x * this.x * (3 - 2 * this.x); u.FIGN = this.n % 1024;
  }
}
