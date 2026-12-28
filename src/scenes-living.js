// The living scenes: three more ways to see what Chladni saw, and four that grow, flow or fall.
// Most keep a simulation (sim.js) that runs from one frame to the next, so what you see depends on
// everything the song has done so far. Same rules as scenes.js, plus:
//   sim.field   { h, iters, glsl }   cells: `vec4 cell(vec2 uv)` and `vec4 born(vec2 uv)`, read back as S
//   sim.grains  { side, glsl, draw, mark }   particles: `move`, `born`, how one is drawn, what it leaves on the field
//   split       how much the lens parts the colours toward the edges (1 is the usual amount)
//   full        the scene writes its own main() and looks after its own trails

// The table the sand dances on, shared by the plate, its grains and their light.
const TABLE = `
void table(out vec3 ro, out vec3 rt, out vec3 up, out vec3 fw){
  orbit(.66+.26*sin(T*.071), T*.05+.03*sin(BAR*TAU), 2.35-.04*B, ro, rt, up, fw); }
const float LENS = 1.75;
`;

export const LIVING = [
  { name: 'Singing Sand', split: .12, blurb: 'A quarter of a million grains on a ringing plate, thrown up by every kick', fb: { zoom: 0, swirl: 0, melt: .12, keep: .55 },
    sim: { grains: { side: 512, glsl: `
vec4 born(vec2 id){ vec2 a = rnd(id,1.); return vec4((a.x*2.-1.)*1.3, 0., (a.y*2.-1.)*1.3, 0.); }
vec4 move(vec4 g, vec2 id){
  vec2 r1 = rnd(id,1.), r2 = rnd(id,2.), q = g.xz;
  float u = plate(q), a = min(abs(u),1.4), e = .004;
  float loud = .35 + .8*B + .5*M + 1.6*KICK;             // how hard the plate is being driven
  if(g.y <= 0.){                                          // on the plate: shaken where it moves, at rest where it does not
    vec2 gr = vec2(plate(q+vec2(e,0))-u, plate(q+vec2(0,e))-u)/e;
    vec2 d = -sign(u)*gr/(length(gr)+2.);
    q += d*min(a,.6)*.011*loud + (r1-.5)*a*.02*loud;
    // a hop, the harder the plate swings; a kick throws whatever is lying around
    if(r2.x < a*.05*loud) g.w = (.25+.9*r2.y)*sqrt(a)*(.5+.5*loud);
    if(KICK > .75 && r2.x < .1*KICK) g.w = max(g.w, (.5+1.5*r2.y*r2.y)*(.45+.55*a)*KICK);
    if(DROP > .9 && r2.x < .5) g.w = 1.2+2.*r2.y;
    g.y = max(g.w,0.)/60.;
  } else {                                                // in the air
    g.w -= 5.2/60.; g.y += g.w/60.; q += (r1-.5)*.004;
    if(g.y <= 0.){ g.y = 0.; g.w = 0.; }
  }
  if(max(abs(q.x),abs(q.y)) > 1.3 || r2.y < .0022) return born(id);   // off the edge: a fresh grain is sprinkled on
  return vec4(q.x, g.y, q.y, g.w);
}`, draw: TABLE + `
void put(vec4 g, float h, out vec2 p, out float size, out vec3 c){
  vec3 ro,rt,up,fw; table(ro,rt,up,fw); vec3 v = g.xyz-ro; float d = dot(v,fw);
  p = LENS*.5*vec2(dot(v,rt),dot(v,up))/d + vec2(0,.03);
  size = (1.15+.9*h)*R.y/900.*(2.6/d);
  float air = clamp(g.y*5.,0.,1.);
  c = mix(pal(C+.12*h+.28*length(g.xz)+.12*FIGN), vec3(1.,.96,.9), .18+.5*air*h);
  c *= (.34+.5*h)*(.75+.5*EN+.5*air)*smoothstep(1.32,1.15,max(abs(g.x),abs(g.z)));
}` } }, glsl: TABLE + `
vec3 scene(vec2 p){
  vec3 ro,rt,up,fw; table(ro,rt,up,fw);
  p.y -= .03; vec3 rd = normalize(fw*LENS*.5 + rt*p.x + up*p.y);
  fbk = .55;
  if(rd.y > -.02) return vec3(0);
  vec2 q = (ro - rd*(ro.y/rd.y)).xz; float m = max(abs(q.x),abs(q.y));
  vec3 c = vec3(0);
  if(m < 1.3){                                            // dark glass, lit from under wherever it is swinging
    float u = plate(q), t = sin(T*9.);
    c = pal(C+.55+.1*u)*(.015 + .05*u*u*(.25+B+KICK));
    vec2 e = vec2(.01,0); vec3 n = normalize(vec3(-(plate(q+e)-u)*t*.12, 1., -(plate(q+e.yx)-u)*t*.12));
    vec3 h = reflect(rd,n); c += pal(C+.3)*pow(max(dot(h,normalize(vec3(.3,.7,.6))),0.),24.)*.22*(.4+EN);
  }
  c += pal(C+.2)*.0022/(abs(m-1.3)+.006)*(.25+KICK+.4*SNARE);   // the plate's edge
  c += pal(C+.6)*.03*exp(-max(m-1.3,0.)*5.)*step(1.3,m)*(.5+B);
  return c;
}` },

  { name: 'Cymatics', split: .45, blurb: 'A dish of water singing: each note stands up its own mandala', fb: { zoom: .04, swirl: .1, melt: .18, keep: .6 }, glsl: `
// Standing waves from N directions at once: h, and its slope in yz
vec3 swell(vec2 p, float n, float k, float ph){
  vec3 s = vec3(0); float N = floor(n+.5);
  for(int j=0;j<9;j++){ if(float(j) >= N) break;
    float a = PI*float(j)/N; vec2 d = vec2(cos(a),sin(a)); float x = k*dot(p,d);
    s += vec3(cos(x+ph), -sin(x+ph)*k*d); }
  return s/N;
}
vec3 dish(vec2 p, vec2 mn, float t){                      // a figure (and the Symmetry setting) becomes so many sides and so fine a ripple
  float n = 2.+floor(K*.25+.5)+mod(mn.x*2.+abs(mn.y),4.), k = 9.+4.6*length(mn);
  return swell(p,n,k,0.)*cos(t) + swell(p*rot(PI/n*.5),n,k*.62,0.)*sin(t)*.7;
}
vec3 scene(vec2 p){
  p *= rot(T*.03); float r = length(p);
  float t = BT*PI*.5;
  vec3 w = FIGX>=1. ? dish(p,FIG.zw,t) : mix(dish(p,FIG.xy,t),dish(p,FIG.zw,t),FIGX);
  // the kick drops in the middle, and its ring runs out
  float rk = r*46.-T*14., ring = exp(-r*3.)*(KICK+.7*NOTE)*.5;
  w += vec3(sin(rk), cos(rk)*46.*p/(r+.02))*ring*.45;
  float amp = .5+.55*B+.35*EN;
  vec2 s = w.yz*amp*.034;                                 // the slope of the water
  vec3 n = normalize(vec3(-s*1.6,1.));
  vec3 v = normalize(vec3(p*.55,-1.)), h = reflect(v,n);
  float lap = w.x*amp;                                    // crests focus the light below them, troughs spread it
  float foc = 1./(abs(1.-lap*1.25)+.16);
  vec3 c = pal(C+.55+.22*lap+.12*r)*.05*foc;
  c += pal(C+.12*foc+.3*r+MELH*.25)*pow(foc*.19,3.)*1.3*(.6+.7*TONE);
  // a ring of twelve lamps hangs over the dish, one for each note of the scale
  float hr = length(h.xy), ha = atan(h.y,h.x)/TAU+.5, ch = chroma((floor(ha*12.)+.5)/12.);
  float lamp = smoothstep(.17,0.,abs(hr-.62));
  c += mix(vec3(1), pal(ha+C), .6)*lamp*(.12+1.5*ch*ch)*(.7+.5*SNARE);
  c += vec3(1)*pow(max(dot(h,normalize(vec3(-.25,.35,.9))),0.),90.)*(.35+.9*HAT);
  return c*1.15;
}` },

  { name: 'Resonance', split: .6, blurb: 'Chladni in three dimensions: the still surfaces of a ringing ball, carved out and lit from inside', res: .7, fb: { zoom: .05, swirl: .1, melt: .12, keep: .55 }, glsl: `
// The same resonance in a ball, with a third number between the other two
float ball(vec3 p, vec2 mn){
  float m = mn.x, n = abs(mn.y), l = floor((m+n)*.5);
  p = (p+1.)*PI*.5; vec3 a = cos(p*m), b = cos(p*n), d = cos(p*l);
  return a.x*b.y*d.z + sign(mn.y)*b.x*d.y*a.z + d.x*a.y*b.z;
}
float f3(vec3 p){ return FIGX>=1. ? ball(p,FIG.zw) : mix(ball(p,FIG.xy),ball(p,FIG.zw),FIGX); }
vec3 scene(vec2 p){
  vec3 ro = vec3(0,0,-3.), rd = normalize(vec3(p,1.32));
  mat2 ry = rot(.5*sin(T*.13)+.6*(MEL-.5)*MELV), rx = rot(T*.16+.1*sin(BAR*TAU));
  ro.yz = ry*ro.yz; rd.yz = ry*rd.yz; ro.xz = rx*ro.xz; rd.xz = rx*rd.xz;
  float R0 = 1.1+.04*B+.05*KICK, b = dot(ro,rd), q = b*b-dot(ro,ro)+R0*R0, near = length(ro-rd*b);   // how close the ray passes the heart
  vec3 heart = mix(pal(C+MELH+.1), vec3(1), .25);
  vec3 c = pal(C+.6)*.004/(abs(near-R0)+.03)*(.35+B+.5*KICK);
  if(q < 0.) return c;
  float t = -b-sqrt(q), t1 = -b+sqrt(q);
  float wall = .13+.07*M+.1*KICK, lip = 1./(1.2+.95*mix(length(FIG.xy),length(FIG.zw),FIGX));   // walls this thick stand where nothing moves
  bool hit = false; vec3 x; float f = 0., air = 0.;
  for(int i=0;i<44;i++){
    x = ro+rd*t; f = f3(x); float d = (abs(f)-wall)*lip;
    if(d < .004){ hit = true; break; }
    d = clamp(d,.012,.12); air += d*exp(-dot(x,x)*3.2); t += d;
    if(t > t1) break;
  }
  if(hit){
    vec2 e = vec2(.004,0); vec3 n = normalize(vec3(abs(f3(x+e.xyy))-abs(f),abs(f3(x+e.yxy))-abs(f),abs(f3(x+e.yyx))-abs(f))+1e-5);
    float rr = length(x)/R0; if(rr > .985) n = normalize(mix(n,x,.75));      // the cut skin of the ball
    vec3 toH = -x/(length(x)+1e-3);
    float in_ = max(dot(n,toH),0.)/(.25+3.*rr*rr), rim = pow(1.-max(dot(n,-rd),0.),3.), top = max(dot(n,normalize(vec3(.4,.8,-.5))),0.);
    float s1 = spec(.1+.6*rr);                             // from the heart to the skin is up the scale
    vec3 col = pal(C+.42*rr+.09*FIGN+.1*n.y);
    c += col*(.12+.45*top+.8*s1*s1)*(.6+.5*EN) + heart*in_*(.55+1.3*NOTE+1.2*KICK) + pal(C+.35+rr*.3)*rim*(.35+.8*s1+.5*SNARE);
  }
  c += heart*air*(.35+.9*NOTE+.9*KICK+.4*MELV);            // and the light hanging in the hollows
  if(!hit) c += heart*.006/(near*near+.012)*(.4+NOTE+KICK);
  return c;
}` },

  { name: 'Ink', split: .5, blurb: 'Real fluid: every note pours its own colour, every kick stirs the tank', full: true,
    sim: { field: { h: 320, iters: 16, glsl: `
// Six taps round the tank, one for each pair of notes; the tune as a brush crossing it; each kick a spoon
vec2 tap(int i, out float n, out vec2 dir){ float fi = float(i), an = fi/6.*TAU+T*.11+.35*sin(T*.17+fi);
  n = max(chroma((fi*2.+.5)/12.),chroma((fi*2.+1.5)/12.)); n = smoothstep(.35,1.,n)*smoothstep(.02,.2,EN);
  vec2 at = vec2(cos(an)*.6,sin(an)*.34); dir = normalize(-at)*rot(1.1*sin(T*.5+fi*2.1)); return at; }
vec2 brush(out vec2 dir){ float a = T*.55; dir = normalize(vec2(-sin(a)*1.2,cos(a*1.7))+1e-3); return vec2(.44*sin(a)*cos(T*.13), .62*(MEL-.5)+.08*sin(a*1.7)); }
vec2 spoon(out float k){ k = hash1(floor(BT)*1.7+.3); return .27*vec2(cos(k*TAU)*1.5,sin(k*TAU)); }

// Water: velocity in xy, pressure in z, spin in w. One step is a turn to carry and push it, a dozen to find the
// pressure that keeps it from being squeezed, and one to let that pressure act. So it can only swirl.
#define AT(d) textureLod(S, uv+(d)/SR, 0.)
vec4 born(vec2 uv){ return vec4(0); }
vec4 cell(vec2 uv){
  vec4 c = AT(vec2(0)), r = AT(vec2(1,0)), l = AT(vec2(-1,0)), u = AT(vec2(0,1)), d = AT(vec2(0,-1));
  if(TURN == 0){
    vec2 v = AT(-c.xy).xy, cf = vec2(abs(u.w)-abs(d.w), abs(l.w)-abs(r.w));
    v += cf/(length(cf)+1e-3)*c.w*.16;                      // keep small curls curling
    vec2 p = (uv-.5)*vec2(SR.x/SR.y,1.), dir;
    for(int i=0;i<6;i++){ float n; vec2 e = p-tap(i,n,dir); v += dir*exp(-dot(e,e)*700.)*n*(.35+.5*EN); }
    vec2 e = p-brush(dir); v += dir*exp(-dot(e,e)*600.)*MELV*(.2+.9*NOTE);
    float k; e = p-spoon(k); v += vec2(-e.y,e.x)*(k>.5?1.:-1.)*exp(-dot(e,e)*70.)*KICK*KICK*9.;
    v += vec2(-p.y,p.x)*.004*sin(T*.07);
    vec2 w = smoothstep(vec2(0),vec2(.03),uv)*smoothstep(vec2(0),vec2(.03),1.-uv);          // glass on every side
    return vec4(clamp(v*.997,-7.,7.)*mix(.9,1.,w.x*w.y), c.z*.8, 0.);
  }
  if(TURN < 15) return vec4(c.xy, .25*(r.z+l.z+u.z+d.z - .5*(r.x-l.x+u.y-d.y)), 0.);
  return vec4(c.xy-.5*vec2(r.z-l.z,u.z-d.z), c.z, .5*(r.y-l.y-u.x+d.x));
}` } }, glsl: `uniform float STEPS;
// Six taps round the tank, one for each pair of notes; the tune as a brush crossing it; each kick a spoon
vec2 tap(int i, out float n, out vec2 dir){ float fi = float(i), an = fi/6.*TAU+T*.11+.35*sin(T*.17+fi);
  n = max(chroma((fi*2.+.5)/12.),chroma((fi*2.+1.5)/12.)); n = smoothstep(.35,1.,n)*smoothstep(.02,.2,EN);
  vec2 at = vec2(cos(an)*.6,sin(an)*.34); dir = normalize(-at)*rot(1.1*sin(T*.5+fi*2.1)); return at; }
vec2 brush(out vec2 dir){ float a = T*.55; dir = normalize(vec2(-sin(a)*1.2,cos(a*1.7))+1e-3); return vec2(.44*sin(a)*cos(T*.13), .62*(MEL-.5)+.08*sin(a*1.7)); }
vec2 spoon(out float k){ k = hash1(floor(BT)*1.7+.3); return .27*vec2(cos(k*TAU)*1.5,sin(k*TAU)); }

void main(){
  vec2 uv = gl_FragCoord.xy/R, p = (uv-.5)*vec2(R.x/R.y,1.), e = 1./R, dir;
  vec2 at = uv-textureLod(S,uv,0.).xy/SR*STEPS;             // the dye rides the water
  vec3 c = textureLod(P,at,0.).rgb, a = textureLod(P,at+vec2(e.x,0),0.).rgb, b = textureLod(P,at-vec2(e.x,0),0.).rgb, f = textureLod(P,at+vec2(0,e.y),0.).rgb, g = textureLod(P,at-vec2(0,e.y),0.).rgb;
  c = clamp(c+(c*4.-a-b-f-g)*.05, min(c,min(min(a,b),min(f,g))), max(c,max(max(a,b),max(f,g))));   // and stays sharp
  c = max(c*pow(.9975-.002*EN,STEPS) - .0002*STEPS, 0.);
  for(int i=0;i<6;i++){ float n; vec2 q = p-tap(i,n,dir); c += STEPS*pal(float(i)/6.+C)*exp(-dot(q,q)*1300.)*n*(.09+.15*EN); }
  vec2 q = p-brush(dir); c += STEPS*pal(MELH+C+.1)*exp(-dot(q,q)*1900.)*MELV*(.07+.4*NOTE);
  float k; q = p-spoon(k); float rr = length(q); c += STEPS*pal(k*2.+C)*smoothstep(.022,0.,abs(rr-.07))*KICK*KICK*.09;
  c /= 1.+max(max(c.r,max(c.g,c.b))-1.1,0.)*.3;
  if(any(isnan(c))||any(isinf(c))) c = vec3(0);
  o = vec4(c,1.);
}` },

  { name: 'Mycelium', split: .5, blurb: 'A living web of a quarter of a million feelers, three breeds, each fed by its own part of the song', fb: { zoom: .02, swirl: 0, melt: .1, keep: .5 },
    sim: { field: { h: 540, glsl: `
vec4 born(vec2 uv){ return vec4(0); }
vec4 cell(vec2 uv){                                       // the trails soak outward a little and fade
  vec2 e = 1./SR; vec4 s = vec4(0);
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++) s += textureLod(S,uv+vec2(i,j)*e,0.);
  return max(mix(textureLod(S,uv,0.), s/9., .42)*.945 - .0012, 0.);
}` }, grains: { side: 512, glsl: `
// x y the place (0..1), z the heading, w which breed
vec4 born(vec2 id){ vec2 a = rnd(id,1.), b = rnd(id,2.); float t = a.x*TAU, r = sqrt(a.y)*.33;
  return vec4(.5+vec2(cos(t)*SR.y/SR.x,sin(t))*r, t+PI*.5, floor(b.x*2.9999)); }
float smell(vec2 at, vec3 like){ return dot(textureLod(S,at,0.).rgb, like); }
vec4 move(vec4 g, vec2 id){
  vec2 r1 = rnd(id,1.); float k = g.w;
  vec3 like = vec3(-.55); if(k<.5) like.r = 1.; else if(k<1.5) like.g = 1.; else like.b = 1.;   // drawn to its own, put off by the others
  float e = k<.5 ? B : k<1.5 ? M : H*1.3;                 // the bass, the middle and the top each feed one breed
  vec2 asp = vec2(SR.y/SR.x,1.);
  float reach = (.012+.02*k*.5)*(1.+.8*sin(T*.05+k*2.))+.012*e, sa = .38+.3*k+.35*(MEL-.5)*MELV;
  float f = smell(g.xy+asp*reach*vec2(cos(g.z),sin(g.z)),like), l = smell(g.xy+asp*reach*vec2(cos(g.z+sa),sin(g.z+sa)),like), r = smell(g.xy+asp*reach*vec2(cos(g.z-sa),sin(g.z-sa)),like);
  float turn = .3+.25*k*.5;
  if(f > l && f > r){} else if(f < l && f < r) g.z += (r1.x<.5?-1.:1.)*turn; else g.z += l>r ? turn : -turn;
  g.z += (r1.y-.5)*(.12+.9*SNARE*step(1.5,k)+.5*NOTE*step(.5,k)*step(k,1.5));
  float sp = (.0011+.0026*min(e,1.3))*(1.+.8*KICK*step(k,.5));
  // each beat something lands in the web and everything near it runs
  vec2 hit = .5+.36*(vec2(hash1(floor(BT)*3.1+.2),hash1(floor(BT)*5.7+.9))-.5)*2.; vec2 d = (g.xy-hit)/asp; float dl = length(d);
  if(KICK>.7 && dl<.13) g.z = atan(d.y,d.x)+(r1.x-.5);
  g.xy = fract(g.xy + asp*sp*vec2(cos(g.z),sin(g.z)));
  if(DROP>.95) g.z = r1.x*TAU;
  return g;
}`, mark: `
void put(vec4 g, float h, out vec2 p, out float size, out vec3 c){
  p = (g.xy-.5)*vec2(R.x/R.y,1.); size = 1.; c = vec3(g.w<.5, g.w>.5&&g.w<1.5, g.w>1.5)*.11; }` } }, glsl: `
vec3 scene(vec2 p){
  vec2 uv = p*vec2(R.y/R.x,1.)+.5, e = 1.5/SR;
  vec3 s = textureLod(S,uv,0.).rgb, sx = textureLod(S,uv+vec2(e.x,0),0.).rgb-textureLod(S,uv-vec2(e.x,0),0.).rgb, sy = textureLod(S,uv+vec2(0,e.y),0.).rgb-textureLod(S,uv-vec2(0,e.y),0.).rgb;
  vec3 t = 1.-exp(-s*vec3(1.15,1.25,1.35));
  vec3 g = vec3(.35+1.1*B, .35+1.2*M, .35+1.5*H);          // each breed glows with what feeds it
  vec3 c = pal(C+.02+.22*t.r)*t.r*t.r*g.r + pal(C+.36+.22*t.g)*t.g*t.g*g.g + pal(C+.68+.22*t.b)*t.b*t.b*g.b;
  float hgt = dot(sx,vec3(1)), vgt = dot(sy,vec3(1));      // lit from one side, so the threads stand up
  vec3 n = normalize(vec3(-hgt,-vgt,.55)); float li = max(dot(n,normalize(vec3(-.5,.6,.6))),0.);
  c *= .5+1.1*li; c += vec3(1)*pow(li,14.)*dot(t,vec3(.33))*(.25+.6*NOTE);
  fbk = .55;
  return c*1.5;
}` },

  { name: 'Event Horizon', split: .3, blurb: 'A black hole bending its own light, the song falling in as rings', res: .7, fb: { zoom: .02, swirl: 0, melt: .05, keep: .45 }, glsl: `
vec3 sky(vec3 d){                                          // what lies behind, bent on the way here
  vec2 s = vec2(atan(d.z,d.x)/TAU*2., asin(clamp(d.y,-1.,1.))/PI)*vec2(90.,90.);
  vec2 i = floor(s), f = fract(s)-.5; float h = hash(i); vec2 off = (vec2(hash(i+3.1),hash(i+7.7))-.5)*.6;
  float st = smoothstep(.12,0.,length(f-off))*step(.93,h);
  float n = fbm3(d.xy*2.3+d.z*1.7+4.);
  return mix(vec3(1),pal(h*9.+C),.5)*st*(.5+1.6*HAT*fract(h*91.)) + pal(n*1.2+C+.55)*n*n*n*.5*(.5+.6*TONE);
}
vec3 scene(vec2 p){
  float el = 1.38+.13*sin(T*.06), dist = 13.5-1.2*sin(T*.05)-.7*KICK*.3;
  vec3 ro,rt,up,fw; orbit(el, T*.03, dist, ro, rt, up, fw);
  p = rot(.28+.1*sin(T*.04))*p;
  vec3 rd = normalize(fw*1.12+rt*p.x+up*p.y), x = ro, v = rd;
  vec3 hv = cross(x,v); float h2 = dot(hv,hv);             // light keeps its angular momentum: that is all the bending needs
  vec3 c = vec3(0); float vis = 1.; bool gone = false;
  const float RI = 2.7, RO = 9.5;
  for(int i=0;i<84;i++){
    float r2 = dot(x,x), r = sqrt(r2);
    if(r < 1.02){ gone = true; break; }
    if(r > 18. && dot(x,v) > 0.) break;
    float ds = clamp(r*.11,.07,1.5);
    vec3 ac = -1.5*h2*x/(r2*r2*r);
    vec3 v1 = v+ac*ds, x1 = x+(v+v1)*.5*ds;
    if(x.y*x1.y < 0.){                                     // through the disc
      vec3 y = mix(x,x1,x.y/(x.y-x1.y)); float q = length(y.xz);
      if(q > RI && q < RO){
        float t = (RO-q)/(RO-RI), om = 5.2/pow(q,1.5), a = atan(y.z,y.x)+T*om*.55;
        float age = t*.5;                                   // the rim is now; what is about to fall in is four seconds old
        float around = abs(fract(a/TAU*3.)-.5)*2.;
        float e = sg(.08+.6*around, age), kk = hist(4.,age), nn = hist(5.,age), en = hist(2.,age);
        float gas = .35+.65*fbm3(vec2(q*2.6+2.2*cos(a), 2.2*sin(a)+T*.05)), ln = .7+.3*sin(q*24.+6.*gas);
        vec3 col = pal(C+hist(0.,age)*.8+.18*t)*(.16+.75*en+1.5*e+1.5*nn) + vec3(1.,.93,.85)*kk*1.1;
        col = mix(col, col*vec3(1.25,1.05,.85)+.25*pow(t,3.), .6*t);
        vec3 dir = vec3(-y.z,0.,y.x)/q; float dop = 1./(1.+.62*dot(dir,normalize(v))*sqrt(2.6/q));   // the side coming at you is brighter
        float al = smoothstep(RI,RI+.5,q)*smoothstep(RO,RO-3.,q)*gas;
        c += col*ln*gas*al*dop*dop*dop*vis*(.55+1.5*t*t);
        vis *= 1.-.72*al;
      }
    }
    x = x1; v = v1;
    c += pal(C+.08)*.0011*ds/(abs(r-1.55)*abs(r-1.55)+.012)*vis*(.35+B+KICK);   // light that nearly got caught
    if(vis < .03) break;
  }
  if(!gone) c += sky(normalize(v))*vis;
  fbk = .75;
  return c*1.05;
}` },

  { name: 'Living Skin', split: .5, blurb: 'A chemistry that grows spots, stripes and mazes to the tune', fb: { zoom: .06, swirl: .15, melt: .35, keep: .6 },
    sim: { field: { h: 270, iters: 10, glsl: `
// Two chemicals: x feeds, y eats x and spreads. Where the balance tips decides spots, worms or mazes
vec4 born(vec2 uv){ vec2 p = uv*vec2(SR.x/SR.y,1.); return vec4(1.,smoothstep(.62,.72,noise(p*14.)),0,0); }
vec4 cell(vec2 uv){
  vec2 e = 1./SR; vec4 c = textureLod(S,uv,0.);
  vec2 l = .2*(textureLod(S,uv+vec2(e.x,0),0.).xy+textureLod(S,uv-vec2(e.x,0),0.).xy+textureLod(S,uv+vec2(0,e.y),0.).xy+textureLod(S,uv-vec2(0,e.y),0.).xy)
         + .05*(textureLod(S,uv+e,0.).xy+textureLod(S,uv-e,0.).xy+textureLod(S,uv+vec2(e.x,-e.y),0.).xy+textureLod(S,uv+vec2(-e.x,e.y),0.).xy) - c.xy;
  vec2 p = (uv-.5)*vec2(SR.x/SR.y,1.); float r = length(p);
  float z = .5+.5*sin(noise(p*1.7+T*.03)*5.+T*.05+3.*(MEL-.5)*MELV);   // the tune moves the borders between the kinds
  float F = mix(.029,.046,z)+.002*(B-.4), K = mix(.0565,.0612,z);
  float xyy = c.x*c.y*c.y;
  vec2 n = c.xy + vec2(1.,.5)*l + vec2(-xyy+F*(1.-c.x), xyy-(F+K)*c.y);
  vec2 at = vec2((hash1(floor(BT)*2.3+.4)-.5)*SR.x/SR.y, hash1(floor(BT)*4.9+.1)-.5)*.85;
  n.y += smoothstep(.05,.0,abs(length(p-at)-.02-.1*(1.-KICK)))*KICK*step(.35,KICK)*.05;   // a kick is a drop of the second chemical
  return vec4(clamp(n,0.,1.), mix(c.z,n.y,.02), 0.);       // z remembers where it has lately been
}` } }, glsl: `
vec3 scene(vec2 p){
  vec2 uv = p*vec2(R.y/R.x,1.)+.5; float r = length(p);
  uv += .004*(KICK+NOTE)*sin(r*40.-T*12.)*p/(r+.1);
  vec2 e = 1.2/SR; vec4 s = textureLod(S,uv,0.);
  float gx = textureLod(S,uv+vec2(e.x,0),0.).y-textureLod(S,uv-vec2(e.x,0),0.).y, gy = textureLod(S,uv+vec2(0,e.y),0.).y-textureLod(S,uv-vec2(0,e.y),0.).y;
  vec3 n = normalize(vec3(-gx,-gy,.16)), l = normalize(vec3(.6*cos(T*.2),.6*sin(T*.2),.6));
  float h = smoothstep(.06,.3,s.y), di = max(dot(n,l),0.), sp = pow(max(reflect(-l,n).z,0.),26.);
  float e1 = spec(.12+.6*fract(s.z*1.6+r*.3));             // each patch listens to its own notes
  float lines = .5+.5*cos(s.x*34.-BT*PI*.5);               // contours of the food left between them
  vec3 lo = pal(C+.55+.5*s.x+.15*r)*(.1+.2*B+.5*lines*lines*lines*(.25+.8*e1)), hi = pal(C+.05+.55*s.z+.25*r-.02*BT)*(.35+1.5*e1+.3*EN);
  vec3 c = mix(lo,hi,h)*(.45+.75*di) + mix(vec3(1),pal(C+n.y*.4+.3),.5)*sp*(.3+.7*SNARE+.5*NOTE)*h;
  fbk = .6;
  return c*1.2;
}` },
];
