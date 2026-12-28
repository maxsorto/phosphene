// GLSL ES 3.00. Every scene is its own program: COMMON + the scene's function +
// the feedback pass, which melts, swirls, zooms and hue-drifts the previous
// frame before the new one is laid on top. A display pass then adds bloom,
// clarity, iridescence, chromatic aberration, tone mapping, grain and a vignette.
import { SCENES } from './scenes.js';
export { SCENES };

export const VS = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a,0.,1.); }`;

// Shared by every fragment program. Uniform cheat sheet:
//   R resolution  T time  B M H bass/mid/high  BEAT kick envelope (old detector)
//   KICK SNARE HAT onset envelopes  PH beat phase 0..1  BAR bar phase 0..1  BT beats elapsed (eased)
//   BPM tempo  EN energy 0..1  DROP section-drop envelope  BP predicted-beat pulse
//   MEL melody pitch height 0..1 (A2..A6, eased)  NOTE pulse on every new melody note
//   MELV how sure the melody tracker is  MELH the note's colour (pitch class by fifths)  TONE harmonic energy
//   K symmetry  Z bass-driven distance  SP turntable angle  C palette offset  TR trail length
//   GOO melt amount  IRID iridescence  SGH SGF spectrogram head row and fraction
//   PA PB PF PD cosine palette (album art and the palette presets set these)
//   HASART art texture loaded  ARTC confidence the art is the song playing (0..1)  ARM tonearm down (music playing, not mid-check)
// Samplers and the helpers that read them:
//   P previous frame   F log spectrum -> spec(x)   CH chroma -> chroma(x)   W waveform -> wave(x)
//   SG history ring -> sg(x, age) and hist(i, age)   ART album art
//   S  the scene's own simulated field   GR its grains (see sim.js)
//   FIG FIGX FIGN the Chladni figure of the moment (figures.js): read it with plate(q)   SR the field's size in cells
const UNIFORMS = `
uniform vec2 R; uniform float T,B,M,H,BEAT,K,Z,C,TR;
uniform float KICK,SNARE,HAT,PH,BAR,BT,BPM,EN,DROP,BP,GOO,IRID,SGH,SGF,HASART,ARTC,ARM,SP;
uniform float MEL,NOTE,MELV,MELH,TONE;
uniform vec3 PA,PB,PF,PD;
uniform vec4 FIG; uniform float FIGX,FIGN; uniform vec2 SR;
#define TAU 6.28318530718
#define PI 3.14159265359
vec3 pal(float t){ return PA + PB*cos(TAU*(PF*t + PD)); }
float hash1(float n){ return fract(sin(n)*43758.5453); }
// a square plate ringing at one of its resonances: 0 along the lines that stay still. q runs -1..1 across it
float mode(vec2 q, vec2 mn){ vec2 a=(q.x+1.)*.5*PI*mn, b=(q.y+1.)*.5*PI*mn; return cos(a.x)*cos(b.y)+sign(mn.y)*cos(a.y)*cos(b.x); }
float plate(vec2 q){ return FIGX>=1. ? mode(q,FIG.zw) : mix(mode(q,FIG.xy), mode(q,FIG.zw), FIGX); }   // the figure of the moment, crossing to the next
// a camera circling a table at the origin: a from above (0) to level (1.5), z round it, l lens, d distance
void orbit(float a, float z, float d, out vec3 ro, out vec3 rt, out vec3 up, out vec3 fw){
  ro = d*vec3(sin(z)*sin(a), cos(a), -cos(z)*sin(a)); fw = -normalize(ro);
  rt = vec3(cos(z),0.,sin(z)); up = cross(fw,rt); }
`;

export const COMMON = `#version 300 es
precision highp float;
${UNIFORMS}
uniform sampler2D P, F, W, SG, ART, CH, S, GR;
out vec4 o;
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y); }
float fbm(vec2 p){ float v=0.,a=.5; for(int i=0;i<5;i++){ v+=a*noise(p); p=rot(.5)*p*2.03; a*=.5; } return v; }
float fbm3(vec2 p){ float v=0.,a=.5; for(int i=0;i<3;i++){ v+=a*noise(p); p=rot(.5)*p*2.03; a*=.5; } return v; }
// value noise with its gradient, for flows that need no finite differences
vec3 noised(vec2 p){ vec2 i=floor(p),f=fract(p); vec2 u=f*f*(3.-2.*f), du=6.*f*(1.-f);
  float a=hash(i), b=hash(i+vec2(1,0)), c=hash(i+vec2(0,1)), d=hash(i+1.);
  return vec3(a+(b-a)*u.x+(c-a)*u.y+(a-b-c+d)*u.x*u.y, du*(vec2(b-a,c-a)+(a-b-c+d)*u.yx)); }
vec2 curl(vec2 p){ vec2 g = noised(p).yz + noised(p*2.03+7.3).yz*.9; return vec2(g.y,-g.x)*.7; }
vec2 kale(vec2 p,float n){ float a=atan(p.y,p.x), r=length(p), s=TAU/n; a=mod(a,s); a=abs(a-s*.5); return r*vec2(cos(a),sin(a)); }
// the musical spectrum: x 0..1 runs A1 (55 Hz) to 14 kHz, one octave per eighth, notes stand out as peaks
float spec(float x){ return textureLod(F,vec2(clamp(x,0.,1.),.5),0.).r; }
// the same, averaged over a wider band: l = 2 is about a tone, 3.5 a fifth, 4.6 an octave
float specb(float x,float l){ return textureLod(F,vec2(clamp(x,0.,1.),.5),l).r; }
#define MELX (.125+MEL*.5)                          // where the melody's note sits in spec()
// the twelve pitch classes around a circle: note i (A, A#, B ...) sits at x = (i+.5)/12
float chroma(float x){ return texture(CH,vec2(x,.5)).r; }
float wave(float x){ return texture(W,vec2(fract(x),.5)).r*2.-1.; }
// 8.5 s of history, scrolling smoothly: age 0 is now, 1 is the oldest row
float sgRow(float age){ return (SGH-.5+SGF-age*255.)/256.; }
float sg(float x,float age){ return texture(SG,vec2((clamp(x,0.,1.)*191.+.5)/256., sgRow(age))).r; }
// feature history: 0 melody pitch, 1 its confidence, 2 energy, 3 bass, 4 kick, 5 note-ons, 6 mids, 7 highs
float hist(float i,float age){ return texture(SG,vec2((224.5+i)/256., sgRow(age))).r; }
vec3 hue(vec3 c,float a){ const vec3 k=vec3(.57735); float ca=cos(a); return c*ca+cross(k,c)*sin(a)+k*dot(k,c)*(1.-ca); }
float pulse(float w){ return exp(-PH*w); }          // a punch on every predicted beat
float seg(vec2 p, vec2 a, vec2 b){ vec2 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.); return length(pa-ba*h); }
vec2 scr(vec2 p){ return p*vec2(R.y/R.x,1.)+.5; }   // scene coordinates to a texture coordinate of the previous frame
float fbk = 1.;                                     // a scene may lower this per pixel to keep part of the picture crisp
`;

// The feedback pass. FB_* constants are substituted per scene.
export const FEEDBACK = `
void main(){
  vec2 p = (gl_FragCoord.xy-.5*R)/R.y;
  vec3 col = scene(p);
  if(any(isnan(col)) || any(isinf(col))) col = vec3(0);
  float goo = GOO*FB_MELT;
  vec2 q = p;
  vec2 cn = curl(p*1.4 + vec2(T*.06, -T*.04) + .3*sin(T*.1));
  q += cn*(.004+.012*M+.02*DROP)*goo;                       // melt along a slowly turning flow
  q.y += (.003+.004*B)*goo*FB_DRIP;                         // and drip
  q = rot(FB_SWIRL*(.003 + .018*M*sin(T*.3) + .02*(MEL-.5)*MELV)) * q;   // the melody leans the swirl
  q *= 1. - FB_ZOOM*(.008 + .03*B + .04*BEAT + .03*DROP + .012*NOTE);
  q += .002*vec2(sin(p.y*7.+T*.7), cos(p.x*7.-T*.6))*(1.+goo);
  vec3 prev = textureLod(P, scr(q), 0.).rgb;
  // every new note tints the trails, so a tune leaves rings of different colours behind it
  prev = max(hue(prev, .02 + .1*H + .4*DROP + .03*NOTE)*min(TR*FB_KEEP + .08*M, .985) - .004, 0.);
  vec3 acc = col*.55 + prev*fbk;
  acc /= 1. + acc*.07;                                      // soft ceiling so loud music never whites out
  o = vec4(acc, 1.);
}`;

export function sceneSource(s) {
  if (s.full) return COMMON + s.glsl;                       // a scene that looks after its own trails
  const fb = Object.assign({ zoom: 1, swirl: 1, melt: 1, keep: 1, drip: 0 }, s.fb);
  const consts = `const float FB_ZOOM=${f(fb.zoom)}, FB_SWIRL=${f(fb.swirl)}, FB_MELT=${f(fb.melt)}, FB_KEEP=${f(fb.keep)}, FB_DRIP=${f(fb.drip)};\n`;
  return COMMON + consts + s.glsl + FEEDBACK;
}
const f = n => Number(n).toFixed(3);

// The display pass reads the frame's mip chain: level 0 for the picture, the
// middle levels for clarity and bloom, the top (1 x 1) level for exposure.
// A look (Focus, Relax, Meditate, Sleep) quiets the picture here: LG brightness, LS saturation, LE how far
// the edges of vision are stilled, LW warmth, LR how much of the beat still reaches the lens.
// The pulse: when a steady modulation is found in the music (modlock.js), fine rings travel outward in
// step with it. MODP is its phase, MODA its strength. It never goes into overall brightness: the rings
// average out across the screen, and each pixel's swing is capped at 4.5% of its own value and 6% of full-scale luminance, under the
// 10% that accessibility rules count as a flash (WCAG 2.3.1).
// As a desktop wallpaper it also blends with the user's own wallpaper. BGA is how
// much of that shows, from 1 (only the wallpaper) to 0 (only the picture). By
// default the canvas simply goes transparent there, so the real desktop shows
// through, whatever it is. With BGM set, a copy of the wallpaper image (BG) is
// drawn instead and pushed around as it gives way, so it seems to liquefy.
export const DISPLAY_FS = COMMON + `
uniform sampler2D BG; uniform float BGA, BGM; uniform vec2 BGS;
uniform float SPLIT, LG, LS, LE, LW, LR, MODP, MODA;
void main(){
  vec2 uv = gl_FragCoord.xy/R;
  vec2 cc = uv-.5; float r2 = dot(cc,cc);
  uv = .5 + cc*(1. + .025*r2*(.5+.5*sin(BAR*TAU))*LR - .02*r2*DROP);   // the lens breathes with the bar
  vec2 d = cc*(.003+.014*BEAT+.006*B+.012*DROP)*SPLIT;                   // colours part toward the edges; fine-grained scenes ask for less
  vec3 c = vec3(textureLod(P,uv+d,0.).r, textureLod(P,uv,0.).g, textureLod(P,uv-d,0.).b);
  c = max(c + (c - textureLod(P,uv,3.).rgb)*.3, 0.);                     // clarity: lift detail over its surroundings
  vec3 bl = textureLod(P,uv,2.5).rgb*.5 + textureLod(P,uv,4.).rgb*.35 + textureLod(P,uv,5.5).rgb*.15;
  vec3 br = max(bl-.5, 0.); c += br*br/(1.+br)*(.55+.6*DROP);           // bloom from the bright regions only, never a haze
  float l = dot(c,vec3(.299,.587,.114));
  c = hue(c, IRID*.5*sin(l*5.+T*.4));                                    // thin-film iridescence
  float avg = dot(textureLod(P,vec2(.5),20.).rgb, vec3(.299,.587,.114)); // the whole frame, for exposure
  float ex = clamp(.9/(avg+.3), .3, 2.2);
  c = 1.-exp(-c*ex);
  l = dot(c,vec3(.299,.587,.114));
  c = clamp(mix(vec3(l),c,1.45*LS),0.,1.);                               // (past 1 the curve below turns back down, and the brightest spots would go black)
  c = c*c*(3.-2.*c);
  c += (hash(gl_FragCoord.xy+fract(T))-.5)*.03;                          // grain
  c *= mix(.35,1.,smoothstep(1.1,.3,length(uv-.5)));
  vec2 ar = cc*vec2(R.x/R.y,1.);
  c *= LG*mix(1., smoothstep(.78,.14,length(ar*vec2(.6,1.))), LE*.75);    // a calm look dims and stills the edges of vision
  c = mix(c, c*vec3(1.,.7,.36), LW);
  if(MODA > .0005){                                                       // the pulse, as fine rings moving outward
    float rr = length(ar) + .014*noise(ar*5.+T*.05);
    float lum = dot(c,vec3(.299,.587,.114));
    float amp = min(.045, .0136/pow(max(lum,.05),2.2));                   // 4.5% of the pixel, and never more than 6% of full-scale light
    c *= 1. + MODA*amp*sin(TAU*(rr*26. - MODP))*smoothstep(.66,.22,rr);
  }
  float cover = 1.;
  if(BGA > .001){                                         // the desktop wallpaper, giving way to the picture or coming back
    float m = 1.-BGA;
    vec2 su = gl_FragCoord.xy/R, sa = su*vec2(R.x/R.y,1.);
    float th = .55*noise(sa*3.5+T*.07) + .45*dot(c,vec3(.34));   // the bright parts of the picture burn through first
    float v = smoothstep(BGA*1.3-.3, BGA*1.3, th);
    vec3 seam = pal(th+C)*v*(1.-v)*.9;                     // a glowing edge where one gives way to the other
    if(BGM > .5){
      vec2 flow = curl(sa*2.5+T*.08)*.035 + (c.rg-c.gb)*.12;   // the wallpaper is pushed around by what replaces it
      c = mix(texture(BG, (su-.5)*BGS+.5 + flow*m*(.3+.7*m)).rgb, c, v) + seam;
    } else {
      c = c*v + seam; cover = clamp(v + 3.*v*(1.-v), 0., 1.);   // premultiplied: the real desktop shows through the rest
    }
  }
  o = vec4(c,cover);
}`;

// ---------- Simulations (sim.js) ----------
// A field scene writes `vec4 cell(vec2 uv)`, the next state of one cell from S, and `vec4 born(vec2 uv)`, its first.
// TURN counts the passes within one step (field.iters of them), for rules that take several kinds of pass.
const SIM = 'uniform float SEED, FRAME; uniform int TURN;\n';
export const fieldSource = f => COMMON + SIM + f.glsl + `
void main(){ vec2 uv = gl_FragCoord.xy/SR; o = SEED>.5 ? born(uv) : cell(uv); if(any(isnan(o))||any(isinf(o))) o = born(uv); }`;
// A grain scene writes `vec4 move(vec4 g, vec2 id)`, where one grain goes next, and `vec4 born(vec2 id)`.
export const grainSource = g => COMMON + SIM + `
vec2 rnd(vec2 id, float k){ vec3 p = fract(vec3(id.xyx)*vec3(.1031,.1030,.0973)+fract((FRAME+k*37.)*.6180339)); p += dot(p,p.yzx+33.33); return fract((p.xx+p.yz)*p.zy); }
` + g.glsl + `
void main(){ ivec2 i = ivec2(gl_FragCoord.xy); vec4 g = texelFetch(GR,i,0); o = SEED>.5 ? born(vec2(i)) : move(g,vec2(i));
  if(any(isnan(o))||any(isinf(o))) o = born(vec2(i)); }`;
// And how a grain is drawn: `void put(vec4 g, float h, out vec2 p, out float size, out vec3 c)`, p in scene coordinates.
export const pointSource = body => `#version 300 es
precision highp float;
${UNIFORMS}
uniform sampler2D F, W, CH, SG, S, GR; uniform float FRAME;
out vec3 vc;
float spec(float x){ return textureLod(F,vec2(clamp(x,0.,1.),.5),0.).r; }
` + body + `
void main(){ int side = textureSize(GR,0).x; vec4 g = texelFetch(GR, ivec2(gl_VertexID%side, gl_VertexID/side), 0);
  vec2 p; float size; vec3 c; put(g, hash1(float(gl_VertexID)*.137+.5), p, size, c);
  gl_Position = vec4(p*2.*vec2(R.y/R.x,1.), 0., 1.); gl_PointSize = max(size,1.); vc = c*min(size,1.); }`;
export const POINTS_FS = `#version 300 es
precision highp float; in vec3 vc; out vec4 o;
void main(){ vec2 d = gl_PointCoord-.5; o = vec4(vc*smoothstep(.55,.15,length(d)), 1.); }`;
