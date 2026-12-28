// Simulations: scenes that remember. A scene may keep
//   a field   a texture of cells stepped sixty times a second (a fluid, a chemistry, a trail map)
//   grains    a texture of particles, each one four numbers, drawn as points
// or both. Each scene writes only the rule for one cell or one grain (see `sim` in scenes.js);
// this file owns the textures, the clock and the order things happen in:
//   grains move (reading the field), grains leave their mark on the field, the field evolves.
// Steps follow the scenes' clock, not the frame rate, so 30, 60 and 120 frames a second look the same,
// and a calm look or a silent room slows a simulation down like everything else.
import { VS, POINTS_FS, fieldSource, grainSource, pointSource } from './shaders.js';

const STEP = 1 / 60, MOST = 3;             // never more than three steps a frame: a slow machine falls behind instead of locking up

export class Sim {
  constructor(renderer, spec) {
    this.r = renderer; this.gl = renderer.gl; this.spec = spec;
    this.t = null; this.fresh = true; this.frame = 0; this.did = 0;
    const { field, grains } = spec;
    if (field) this.stepField = renderer.program(VS, fieldSource(field));
    if (grains) {
      this.side = renderer.mobile ? 256 : grains.side || 512;
      this.count = this.side * this.side;
      this.stepGrains = renderer.program(VS, grainSource(grains));
      if (grains.draw) this.drawGrains = renderer.program(pointSource(grains.draw), POINTS_FS);
      if (grains.mark) this.markField = renderer.program(pointSource(grains.mark), POINTS_FS);
    }
  }

  target(w, h, internal, type, filter) {
    const gl = this.gl, t = gl.createTexture(), f = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, gl.RGBA, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    const wrap = filter === gl.LINEAR ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    if (ok) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    return { t, f, w, h, ok };
  }
  free(pair) { if (pair) pair.forEach(b => { this.gl.deleteTexture(b.t); this.gl.deleteFramebuffer(b.f); }); }

  // The textures, made when first needed and made again when the window changes shape.
  ready(W, H) {
    const gl = this.gl, { field, grains } = this.spec;
    if (grains && !this.grains) {
      const make = (i, ty) => [0, 1].map(() => this.target(this.side, this.side, i, ty, gl.NEAREST));
      this.grains = make(gl.RGBA32F, gl.FLOAT);
      if (!this.grains[0].ok) { this.free(this.grains); this.grains = make(gl.RGBA16F, gl.HALF_FLOAT); }   // phones that cannot draw to full floats
      this.fresh = true;
    }
    if (field) {
      const h = Math.round((field.h || 360) * (this.r.mobile ? 0.6 : 1)), w = Math.max(16, Math.round(h * W / H));
      if (!this.field || this.field[0].w !== w || this.field[0].h !== h) {
        this.free(this.field);
        this.field = [0, 1].map(() => this.target(w, h, gl.RGBA16F, gl.HALF_FLOAT, gl.LINEAR));
        this.fresh = true;
      }
    }
  }

  get fieldTex() { return this.field ? this.field[0].t : null; }
  get grainTex() { return this.grains ? this.grains[0].t : null; }
  get size() { return this.field ? [this.field[0].w, this.field[0].h] : [1, 1]; }

  release() { this.free(this.field); this.free(this.grains); this.field = this.grains = null; this.t = null; this.fresh = true; }

  pass(prog, state, pair, seed, turn = 0) {
    const gl = this.gl, [src, dst] = pair;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f); gl.viewport(0, 0, dst.w, dst.h);
    gl.useProgram(prog.p); this.uniforms(prog.u, state, seed);
    if (prog.u.TURN) gl.uniform1i(prog.u.TURN, turn);
    this.r.bindAll(this.r.bufs[0].t, this);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    pair[0] = dst; pair[1] = src;
  }
  uniforms(u, state, seed = 0) {
    this.r.uniforms(u, state, this.r.W, this.r.H);
    if (u.SEED) this.gl.uniform1f(u.SEED, seed);
    if (u.FRAME) this.gl.uniform1f(u.FRAME, this.frame % 4096);
  }
  points(prog, state) {                    // additive points into whatever is bound
    const gl = this.gl;
    gl.useProgram(prog.p); this.uniforms(prog.u, state);
    this.r.bindAll(this.r.bufs[0].t, this);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.disableVertexAttribArray(0);
    gl.drawArrays(gl.POINTS, 0, this.count);
    gl.enableVertexAttribArray(0); gl.disable(gl.BLEND);
  }

  advance(state) {
    const { field, grains } = this.spec, gl = this.gl;
    this.ready(this.r.W, this.r.H);
    if (this.fresh) {
      this.fresh = false; this.t = state.T;
      if (field) this.pass(this.stepField, state, this.field, 1);
      if (grains) this.pass(this.stepGrains, state, this.grains, 1);
    }
    if (this.t === null || Math.abs(state.T - this.t) > 0.5) this.t = state.T - STEP;
    this.did = 0;                          // steps taken for this frame: STEPS in the scene
    for (let k = 0; state.T - this.t >= STEP * 0.98; k++) {
      if (k === MOST) { this.t = state.T; break; }
      this.t += STEP; this.frame++; this.did++;
      if (grains) this.pass(this.stepGrains, state, this.grains, 0);
      if (this.markField) {
        // the grains read the field's own texture nowhere in this pass, so nothing is both read and written
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.field[0].f); gl.viewport(0, 0, this.field[0].w, this.field[0].h);
        const keep = this.field; this.field = [keep[1], keep[0]];
        this.points(this.markField, state);
        this.field = keep;
      }
      if (field) for (let i = 0; i < (field.iters || 1); i++) this.pass(this.stepField, state, this.field, 0, i);
    }
  }
}
