// The scenes. Each is a GLSL function `vec3 scene(vec2 p)` plus feedback
// settings: zoom (how hard the previous frame is pushed outward), swirl, melt
// (curl-noise smearing, scaled by the Goo setting), keep (trail length) and
// drip (downward ooze). Uniforms and helpers are listed at the top of shaders.js.
//
// What the music gives a scene:
//   spec(x) / specb(x, lod)  the log spectrum, an octave per eighth, notes as peaks
//   chroma(x)                the twelve pitch classes around a circle
//   sg(x, age), hist(i, age) the last 8.5 s of the spectrum and of the features
//   MEL NOTE MELV MELH       the tracked melody: height, a pulse per note, confidence, colour
//   KICK SNARE HAT, B M H    drums and band levels;  PH BAR BT  the beat grid
//
// Flags: res (renders its buffer smaller: heavy raymarchers), split (how much the
// lens parts the colours), sim (keeps a simulation, see scenes-living.js).
import { LIVING } from './scenes-living.js';

const FIRST = [
  { name: 'Chladni', split: .3, blurb: 'Sand on a singing plate: the melody picks the figure', fb: { zoom: .02, swirl: 0, melt: .06, keep: .5 }, glsl: `
vec3 lit(vec3 c){ float l = dot(c, vec3(.3,.5,.2)); return (c + .06)*max(1., .4/(l + .06)); }   // the palette's dark stretches never put the sand out
vec3 scene(vec2 p){
  p *= rot(T*.022+.05*sin(BAR*TAU)*B); float wide = clamp(6./mix(length(FIG.xy),length(FIG.zw),FIGX),.95,1.9);   // simple figures are drawn smaller
  p *= wide*(1.25+.2*sin(T*.043)-.05*KICK); vec2 q = p-1.;   // centred on a corner of the plate, where every figure is its own mirror image; it repeats past the edge, so it fills any screen
  vec2 e = vec2(.003,0); float u = plate(q);
  vec2 g = vec2(plate(q+e)-u, plate(q+e.yx)-u)/e.x; float gl = length(g)+1e-3;
  vec2 dir = sign(u)*g/gl; float d = abs(u)/(gl+1.1);      // about how far the nearest still line is
  // the dunes that gather there: spilling wider when the plate is driven hard
  float w = .03+.016*EN+.02*KICK, gr = hash(floor(q*330.)), gr2 = noise(q*90.+T*(.2+3.*KICK));
  float dune = exp(-d*d/(w*w)), h = dune*(.75+.5*gr2);
  vec2 sl = dir*dune*2.*d/w*1.25 + (gr-.5)*.7*dune;
  vec3 n = normalize(vec3(sl,1.)), l = normalize(vec3(cos(T*.23),sin(T*.23),.62));
  float di = max(dot(n,l),0.), sp = pow(max(reflect(-l,n).z,0.),22.);
  vec3 sand = mix(lit(pal(C+.24*length(p)+.13*FIGN)), vec3(1.,.95,.86), .22);
  vec3 c = sand*smoothstep(.12,.75,h)*(.16+1.25*di)*(.75+.45*EN+.5*gr*(KICK+NOTE)) + sand*sp*dune*.55;
  // the plate itself: contours of how hard it swings, each one lit by its own notes, running outward with the beat
  float a = abs(u)*.5, k = a*9.-BT*.5, aa = fwidth(a*9.)+1e-3, line = smoothstep(aa*1.6+.03,0.,abs(fract(k)-.5));
  float s1 = spec(.12+.62*a); vec3 up = pal(C+.45+.3*a+(u>0.?0.:.3));
  c += up*line*(1.-dune)*(.1+1.5*s1)*smoothstep(.02,.2,a) + up*a*a*(.05+.4*B+.35*KICK)*(1.-dune);
  // and its polish, flexing
  vec3 m = normalize(vec3(-g*.09*sin(BT*PI),1.)); c += mix(up,vec3(1),.5)*pow(max(dot(reflect(vec3(p*.35,-1.),m),l),0.),14.)*.16*(1.-dune);
  fbk = 1.-.75*dune;
  return c*1.05;
}` },

  { name: 'Liquid Dream', split: .4, blurb: 'Molten chrome under studio lights, each light a band of the song', fb: { zoom: .03, swirl: .1, melt: .25, keep: .5 }, glsl: `
// Folding the plane through itself with sines: smooth everywhere, so the reflections run like mercury
float pool(vec2 p){
  float t = T*.21, lean = (MEL-.5)*MELV; vec2 q = p*1.55 + vec2(.3*lean, t*.25);
  for(int i=1;i<6;i++){ float f = float(i); q += (.62+.1*B)/f*sin(f*1.55*q.yx + t*vec2(1.1,-.8) + f*vec2(1.3,2.9) + lean*vec2(.8,-.6)); }
  float v = .5*sin(q.x*1.25)+.5*cos(q.y*1.15+q.x*.35);
  vec2 at = (vec2(hash1(floor(BT)*1.7+.2),hash1(floor(BT)*3.1+.7))-.5)*vec2(1.5,.8);   // every beat something drops in
  float r = length(p-at); v += .05*(.2+B+KICK)*exp(-r*3.4-PH*2.8)*sin(r*24.-PH*15.)*smoothstep(PH*.62+.1,PH*.62-.06,r)*smoothstep(0.,.09,r);
  return v;
}
vec3 room(vec3 h){                                         // six long lights overhead, low notes left to high notes right
  float x = h.x*1.15+.18*h.y, k = clamp((x+1.)*3.,0.,5.999), f = abs(fract(k)-.5), b = specb(.1+.12*floor(k),3.);
  vec3 c = pal(C+.5+.3*h.y+.12*h.x)*(.05+.22*smoothstep(-.7,.9,h.y));
  c += mix(pal(C+.13*floor(k)+.1),vec3(1),.35)*smoothstep(.3,.14,f)*smoothstep(-.35,.2,h.y)*smoothstep(1.,.55,h.y)*(.22+2.6*b);
  return c + vec3(1.,.97,.92)*pow(max(dot(h,normalize(vec3(-.45,.6,.65))),0.),70.)*(1.6+1.4*SNARE);
}
vec3 scene(vec2 p){
  vec2 e = vec2(.004,0); float v = pool(p); vec2 g = vec2(pool(p+e)-v,pool(p+e.yx)-v)/e.x;
  vec3 n = normalize(vec3(-g*.62,1.)), rd = normalize(vec3(p*.65,-1.)), h = reflect(rd,n);
  float fr = pow(1.-max(n.z,0.),2.);
  vec3 film = pal(C+1.15*n.z+.35*v+.1*length(p));          // the skin on the metal
  vec3 c = room(h)*mix(vec3(1),film*1.7,.62) + film*fr*(.3+.7*TONE+.6*NOTE);
  c *= .55+.45*smoothstep(-1.1,.3,v);                      // hollows sit in shade
  fbk = .75;
  return c*(.85+.35*EN);
}` },

  { name: 'Julia Bloom', split: .35, blurb: 'The Julia set as a solid: the melody grows it, every new note opens it', res: .65, fb: { zoom: .05, swirl: .1, melt: .2, keep: .55 }, glsl: `
vec4 seed(){                                               // a walk along the ridge where the solid stays open and folded (off it, it closes up into an egg); the tune hurries it along
  float t = T*.06+.55*(MEL-.5)*MELV, a = -.17+.5*cos(t+2.2), b = .74-.36*(a-.1)*(a-.1)+.015*NOTE, w = .5+.17*sin(t*1.7), r = .6+t*.8;
  return vec4(a, b*sqrt(1.-w*w)*vec2(cos(r),sin(r)), b*w); }
float jul(vec3 p, vec4 k, out vec4 tr){
  vec4 z = vec4(p,0.); float dz = 1., m = dot(z,z); tr = vec4(abs(z.xyz),m);
  for(int i=0;i<10;i++){ dz *= 4.*m; z = vec4(z.x*z.x-dot(z.yzw,z.yzw), 2.*z.x*z.yzw)+k; m = dot(z,z); tr = min(tr,vec4(abs(z.xyz),m)); if(m > 24.) break; }
  return .25*log(m)*sqrt(m/dz);
}
vec3 scene(vec2 p){
  vec4 k = seed(), tr, t1; vec3 ro,rt,up,fw; orbit(1.25+.3*sin(T*.09),T*.11+.08*sin(BAR*TAU),3.05-.12*B-.16*KICK,ro,rt,up,fw);
  vec3 rd = normalize(fw*1.55+rt*p.x+up*p.y);
  float b = dot(ro,rd), q = b*b-dot(ro,ro)+1.6*1.6, near = 9., d = 0.; vec3 c = pal(C+.6+.2*length(p))*.035*(.5+B)*exp(-length(p)*2.);
  if(q < 0.) return c;
  float t = -b-sqrt(q), end = -b+sqrt(q); bool hit = false; int used = 0; vec3 x;
  for(int i=0;i<84;i++){ x = ro+rd*t; d = jul(x,k,tr); if(d < near){ near = d; t1 = tr; } if(d < .0011*t){ hit = true; break; } t += d*.92; used = i; if(t > end) break; }
  vec3 halo = pal(C+.35+.9*sqrt(t1.w));
  if(hit){
    vec2 e = vec2(1.,-1.)*.0011; vec4 w;
    vec3 n = normalize(e.xyy*jul(x+e.xyy,k,w)+e.yyx*jul(x+e.yyx,k,w)+e.yxy*jul(x+e.yxy,k,w)+e.xxx*jul(x+e.xxx,k,w)+1e-9);
    float ao = clamp(1.25-float(used)/62.,.12,1.)*clamp(.35+1.6*sqrt(tr.w),0.,1.);
    vec3 l = normalize(rt*.6+up*.8-fw*.45); float di = max(dot(n,l),0.), ba = max(dot(n,-l),0.), rim = pow(1.-max(dot(n,-rd),0.),3.), sp = pow(max(dot(reflect(rd,n),l),0.),40.);
    float s1 = spec(.12+.55*clamp(tr.x*1.6,0.,1.)), s2 = spec(.2+.6*clamp(tr.y*1.6,0.,1.));   // where the orbit passes decides which notes light it
    vec3 col = mix(pal(C+.12+1.1*tr.x), pal(C+.5+1.2*tr.z), clamp(tr.y*2.4,0.,1.));
    c = col*ao*(.16+.95*di+.25*ba+1.7*s1*s1) + pal(C+.3+tr.y)*rim*ao*(.6+1.6*s2+.7*SNARE) + vec3(1.,.96,.9)*sp*ao*.8;
    c += pal(C+MELH)*exp(-tr.w*16.)*(.35+1.8*NOTE+1.2*KICK);        // the heart, glowing through the folds
  } else c += halo*exp(-near*15.)*(.12+.32*B+.45*NOTE) + halo*.0018/(near+.004);
  fbk = hit ? .55 : 1.;
  return c*1.25;
}` },

  { name: 'Moiré', split: .35, blurb: 'Two printed screens sliding over each other, with the notes pushing up from behind', fb: { zoom: .02, swirl: 0, melt: .05, keep: .3 }, glsl: `
// Checks that shrink toward the middle without ever bending out of square
float checks(vec2 p, float n, float turn, float run){
  float x = log(length(p)+1e-4)*n/PI+run, y = atan(p.y,p.x)*n/PI+turn; return sin(PI*(x+floor(.5+n*.25)/n*y))*sin(PI*y); }
float ink(float v){ return smoothstep(-1.,1.,v/(fwidth(v)*.9+.02)); }
vec3 scene(vec2 p){
  vec2 q = p-.1*vec2(sin(T*.17),cos(T*.13)); float up = 0.; vec3 n = vec3(0,0,1); float who = 0.;
  for(int i=0;i<6;i++){                                    // six spheres under the sheet, each swollen by its part of the scale
    float f = float(i), s = specb(.12+.115*f,3.), rad = .15+.2*min(s*1.5,1.)+.04*KICK;
    vec2 o = vec2(.72*sin(T*(.09+.013*f)+f*2.4), .36*cos(T*(.11-.009*f)+f*1.7)), d = p-o; float r = length(d)/rad;
    if(r < 1.){ float z = sqrt(1.-r*r); q = mix(q, o*.9+d*(1.-.62*z), 1.); up = z; n = vec3(d/rad,z); who = f+1.; }
  }
  float k = K*2., turn = T*.12+.8*(MEL-.5)*MELV, run = -BT*.5;
  float a = checks(q,k,turn,run), slip = .035+.03*sin(T*.21)+.03*M;
  vec3 v;                                                   // the second screen is printed three times, a hair apart: that is where the colour comes from
  for(int j=0;j<3;j++){ float g = float(j)-1.; vec2 z = rot(slip*(1.+.3*g))*(q+.012*vec2(sin(T*.3),cos(T*.26))*(1.+g)); v[j] = ink(a*checks(z,k,-turn*.5,run+.25*sin(T*.19)+.05*g)); }
  v = mix(v,1.-v,smoothstep(.45,.9,SNARE)*.85*step(.5,who));   // snares turn the spheres inside out; never the whole sheet, which would strobe
  float r = length(p), lum = dot(v,vec3(.333));
  vec3 paper = mix(vec3(.97,.94,.88), pal(C+.35*length(q)+.17*who), .42+.45*step(.5,who));
  vec3 c = mix(v*paper, paper*lum, .35);
  if(who > .5){ vec3 l = normalize(vec3(-.5,.6,.65)); float di = max(dot(n,l),0.); c = c*(.22+1.05*di)+vec3(1)*pow(max(reflect(-l,n).z,0.),26.)*.45+pal(C+.17*who+.4)*pow(1.-n.z,3.)*.35; }
  else c *= .5+.5*smoothstep(.0,.22,r);
  c += pal(C+MELH)*.012/(length(q)+.03)*(.3+NOTE+KICK)*step(who,.5);
  fbk = .5;
  return c*(.8+.25*EN+.25*KICK);
}` },

  { name: 'Neon Horizon', split: .4, blurb: 'Flying down a valley whose mountains are your song, rolling in from the sun', res: .85, fb: { zoom: .02, swirl: 0, melt: .06, keep: .42 }, glsl: `
const float FAR = 30.;
float ago(float z){ return clamp(1.-z/FAR,0.,1.)*.985; }   // the sun is now, and what passes beside you was played eight seconds ago
float land(vec2 x){
  float a = abs(x.x)-1.15; if(a < 0.) return 0.;
  float u = .07+.07*a, g = ago(x.y), s = (sg(u-.014,g)+2.*sg(u,g)+sg(u+.014,g))*.25;
  return smoothstep(0.,2.2,a)*(.1+.1*a+1.15*s*s+.95*s)*smoothstep(12.,7.,a)*smoothstep(-.5,5.,x.y); }
vec3 sky(vec3 d){
  float y = max(d.y,0.); vec2 q = vec2(d.x,d.y-.165)/max(d.z,.05); float r = length(q), R0 = .215+.01*B+.016*KICK;
  vec3 c = pal(C+.62)*.34*exp(-y*6.5)*(.6+.6*EN) + pal(C+.8)*.05*exp(-y*1.6);
  float yy = clamp((q.y+R0)/(2.*R0),0.,1.), cut = smoothstep(0.,.05,fract(q.y*18.-T*.22)-.72*max(0.,1.-yy/.62)), disc = smoothstep(R0,R0-.006,r);
  c += mix(pal(C+.3)*1.1,pal(C+.05)+.25,yy)*disc*cut*(1.25+.5*KICK);
  float a = abs(atan(q.x,q.y))/PI, ray = spec(.1+.62*a);   // the corona is the spectrum, low notes at the top
  c += pal(C+.12+.3*a)*(1.-disc)*(.02/(r-R0+.035)*(.35+B) + 1.5*ray*ray*exp(-(r-R0)*(9.-5.*ray)))*step(0.,d.y+.02);
  vec2 sp = d.xy/max(d.z,.2)*42.; vec2 ip = floor(sp); float hs = hash(ip);
  return c + vec3(1)*smoothstep(.1,0.,length(fract(sp)-.5))*step(.94,hs)*(.35+.9*HAT*hash(ip+3.))*(1.-disc)*smoothstep(.03,.2,d.y);
}
vec3 scene(vec2 p){
  vec3 ro = vec3(.35*sin(T*.13),.92+.07*sin(T*.21),0.), rd = normalize(vec3(p.x+.05*sin(T*.13),p.y-.02,1.05)); rd.xy = rot(.05*sin(T*.13)+.02*sin(BAR*TAU))*rd.xy;
  float t = .3, h = 0.; vec3 x = ro; bool hit = false;
  for(int i=0;i<110;i++){ x = ro+rd*t; h = land(x.xz); float g = x.y-h; if(g < .003*t){ hit = true; break; } t += max(g*.36,.009*t); if(t > FAR || x.y > 6.) break; }
  if(!hit) return sky(rd)*1.05;
  vec3 c; float fog = 1.-exp(-t*t*.0034), row = (SGH+SGF-ago(x.z)*255.)/8.;   // the lines are painted on the land, so they ride in with it
  vec2 g = vec2(x.x*1.7+.5, row), f = abs(fract(g)-.5); f = .5-f;
  vec2 wd = vec2(.0045*t+.012,.006*t*(1.+t*.09)+.02); vec2 ln = smoothstep(wd*1.8,wd*.3,f); float line = max(ln.x,ln.y);
  float a = abs(x.x)-1.15;
  if(a < 0.02){                                            // the road is wet: it holds the sky
    vec3 r = rd; r.y = abs(r.y); float wv = noise(vec2(x.x*3.,x.z*5.+T*1.6))+.5*noise(vec2(x.x*9.,x.z*13.-T*2.1))-.75; r.x += wv*.07*(.5+B); r.y += abs(wv)*.045; r = normalize(r);
    float fr = .28+.72*pow(1.-clamp(-rd.y,0.,1.),5.);
    c = sky(r)*fr*.85 + pal(C+.6)*line*(.2+1.6*specb(.12+.1*abs(x.x),2.))*exp(-t*.09);
    c += pal(C+.72)*exp(-abs(x.z-FAR*.6*(1.-PH))*1.3)*(.12+.75*KICK)*exp(-t*.06);      // light runs in on the beat
    c += pal(C+.5)*smoothstep(.06,0.,abs(a+.03))*(1.1+KICK);
  } else {
    float s = sg(.07+.07*a,ago(x.z)); vec2 e = vec2(.09,0); vec3 n = normalize(vec3(h-land(x.xz+e),e.x,h-land(x.xz+e.yx)));
    vec3 sun = normalize(vec3(0,.3,1.)); float di = max(dot(n,sun),0.), rim = pow(1.-max(dot(n,-rd),0.),2.);
    c = pal(C+.55+.12*h)*(.03+.22*di+.3*rim) + pal(C+.42+.16*h+.05*a)*line*(.3+2.3*s+.5*KICK) + pal(C+.05)*pow(clamp(h*.36,0.,1.),2.)*(.25+1.2*s);
  }
  return mix(c, pal(C+.62)*.3*(.6+.6*EN), fog*.8)*1.1;
}` },

  { name: 'Oil Slick', split: .25, blurb: 'A soap film, a thousandth of a millimetre thick, stirred by the song', fb: { zoom: 0, swirl: 0, melt: .05, keep: .25 },
    sim: { field: { h: 620, iters: 1, glsl: `
// x: how thick the film is here. It drains downward, and the music stirs it
vec4 born(vec2 uv){ return vec4(.16+.8*(1.-uv.y)+.5*(fbm(uv*vec2(5.,3.))-.5),0,0,0); }
vec2 wind(vec2 p){
  vec2 v = curl(p*1.1+vec2(T*.05,-T*.035))*.7 + curl(p*2.5+vec2(-T*.07,T*.05)+3.)*.34*(.5+M) + curl(p*6.+vec2(T*.1,T*.08)+7.)*.07*(.2+1.6*H+B);
  vec2 at = vec2((hash1(floor(BT)*2.9+.4)-.5)*1.5,(hash1(floor(BT)*5.3+.1)-.5)*.8), d = p-at; float r = length(d);
  float way = hash1(floor(BT)*1.3) > .5 ? 1. : -1.;        // a beat puts a finger in and turns it
  return v*(.4+.55*EN) + way*vec2(-d.y,d.x)/(r+.03)*exp(-r*r*34.)*(.35*B+1.5*KICK) + vec2(0,.04);
}
vec4 cell(vec2 uv){
  vec2 as = vec2(SR.x/SR.y,1.), p = (uv-.5)*as, e = 1./SR, v = wind(p);
  vec2 b = uv - v/as*.0062; float c = textureLod(S,b,0.).x;
  float l = textureLod(S,b-vec2(e.x,0),0.).x, r = textureLod(S,b+vec2(e.x,0),0.).x, u = textureLod(S,b+vec2(0,e.y),0.).x, d = textureLod(S,b-vec2(0,e.y),0.).x;
  float s = clamp(c+.05*(4.*c-l-r-u-d), min(c,min(min(l,r),min(u,d))), max(c,max(max(l,r),max(u,d))));   // moving a picture blurs it; this gives the edge back
  s += ((.16+.8*(1.-uv.y))-s)*.004;                       // gravity
  vec2 at = vec2((hash1(floor(BT*2.)*1.9+.6)-.5)*as.x, hash1(floor(BT*2.)*4.3+.2)-.5)*.85; float q = length(p-at);
  s += exp(-q*q*260.)*NOTE*.03*(hash1(floor(BT*2.)*7.7) > .4 ? 1. : -1.);   // a note adds a drop, or takes one
  return vec4(clamp(s,.02,1.5),0,0,1);
}` } }, glsl: `
vec3 scene(vec2 p){
  vec2 uv = p*vec2(R.y/R.x,1.)*.94+.5, e = 1.5/SR; float rr = length(p);
  uv += .0035*KICK*sin(rr*34.-T*14.)*p/(rr+.08);
  float x = textureLod(S,uv,0.).x, gx = textureLod(S,uv+vec2(e.x,0),0.).x-textureLod(S,uv-vec2(e.x,0),0.).x, gy = textureLod(S,uv+vec2(0,e.y),0.).x-textureLod(S,uv-vec2(0,e.y),0.).x;
  // light reflected from the front of the film meets light from the back: which colours survive depends on the thickness
  float d = 120.+980.*x+40.*sin(T*.11)+80.*(MEL-.5)*MELV; vec3 ph = TAU*2.66*d*(1.-.12*rr*rr)/vec3(650.,540.,450.);
  vec3 wave3 = cos(ph), film = .5-.5*wave3*exp(-d*.0009);
  film = mix(film, film*(.35+1.3*pal(C+.5*x+.25*rr)), .6);
  film = mix(vec3(dot(film,vec3(.3,.5,.2))), film, .58)+.04;                 // pearl, not paint
  float s1 = specb(.1+.6*abs(fract(x*.8)*2.-1.),1.5);      // each thickness listens to a note
  vec3 n = normalize(vec3(-gx,-gy,.03)), l = normalize(vec3(.6*cos(T*.17),.65,.5));
  float di = max(dot(n,l),0.), sp = pow(max(reflect(-l,n).z,0.),12.), sheen = pow(1.-n.z,1.5);
  vec3 c = film*(.12+1.15*di)*(.62+.45*EN+1.5*s1) + mix(vec3(1.,.98,.95),film,.35)*sp*(.3+.5*SNARE) + pal(C+.4+x)*sheen*(.22+.6*NOTE);
  c *= smoothstep(.0,.16,x);                               // where it is thinnest it stops reflecting at all: the black film, just before a bubble bursts
  fbk = .5;
  return c*1.5;
}` },
];

// The running order. The apps show, number and cycle the scenes in this order; one that is not here is not shown.
const ORDER = [
  'Chladni', 'Singing Sand', 'Liquid Dream', 'Resonance', 'Julia Bloom', 'Event Horizon', 'Moiré',
  'Ink', 'Neon Horizon', 'Cymatics', 'Oil Slick', 'Mycelium', 'Living Skin',
];
export const SCENES = ORDER.map(name => FIRST.concat(LIVING).find(s => s.name === name));
