// A small WebGL2 renderer written for this game. Light is worked out per facet corner, not per pixel, so phones stay smooth.
import { centre, slope, wall, zoneAt, ZONES, END } from './world.js?v=2';
const NL = 10, SIDES = 28, RINGS = 10, STEP = 1.7, F = 10;
export const hash = (a, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
export const M = {
  mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; },
  persp(f, asp, n, z) { const t = 1 / Math.tan(f / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (z + n) / (n - z), -1, 0, 0, 2 * z * n / (n - z), 0]); },
  look(e, c, u) { const z = norm(sub(e, c)), x = norm(cross(u, z)), y = cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]); },
  // position, yaw, pitch, roll, scale
  at(p, ry = 0, rx = 0, rz = 0, s = 1) { const [sx, sy, sz] = s.length ? s : [s, s, s], a = Math.cos(ry), b = Math.sin(ry), c = Math.cos(rx), d = Math.sin(rx), e = Math.cos(rz), f = Math.sin(rz);
    return new Float32Array([(a * e + b * d * f) * sx, c * f * sx, (-b * e + a * d * f) * sx, 0, (-a * f + b * d * e) * sy, c * e * sy, (b * f + a * d * e) * sy, 0, b * c * sz, -d * sz, a * c * sz, 0, p[0], p[1], p[2], 1]); },
};
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const place = (s, x = 0, y = 0) => { const c = centre(s); return [c[0] + x, c[1] + y, -s]; };

// ---------- shaders ----------
const HEAD = '#version 300 es\nprecision highp float;\n', LOW = '#version 300 es\nprecision mediump float;\n';
const SCENE_V = HEAD + `layout(location=0) in vec3 p; layout(location=1) in vec3 nr; layout(location=2) in vec3 c; layout(location=3) in float g;
uniform mat4 VP, O; uniform vec3 eye, fog, tint, rim; uniform float flap, emis, dawn, fade, flash, t; uniform vec4 L[${NL}]; uniform vec3 C[${NL}]; uniform int n; out mediump vec3 col;
void main(){ vec3 q=p, m=nr; if(flap!=0.){ float a=abs(q.x), f=sin(flap); q.y+=f*a*.75; q.x*=1.-abs(f)*.22; m.x-=sign(q.x)*f*.6*sign(m.y); } if(g<0.) q.y+=sin(q.z*.9+t*2.2)*.10+sin(q.x*1.7-t*1.6)*.07;
 vec4 v=O*vec4(q,1.); vec3 w=v.xyz-eye, N=normalize(mat3(O)*m), V=normalize(-w); if(dot(N,V)<0.) N=-N; float face=dot(N,V);
 vec3 a=vec3(.016,.017,.026)+dawn*vec3(.42,.34,.42);
 for(int i=0;i<n;i++){ vec3 d=L[i].xyz-w; float r=length(d), k=max(0.,1.-r/L[i].w); d/=max(r,.001); k*=k; float s=max(dot(N,normalize(d+V)),0.); s*=s; s*=s; s*=s; a+=C[i]*k*(max(dot(N,d),0.)*.88+.12+s*(g<0.?1.6:.35)); }
 a+=dawn*(vec3(1.25,.72,.42)*max(dot(N,vec3(0.,.243,-.97)),0.)+vec3(.2,.2,.3)*max(N.y,0.));
 vec3 r=c*tint*(a+max(g,0.)*emis)+flash+rim*pow(1.-face,1.5); r/=max(1.,max(r.r,max(r.g,r.b))); float D2=dot(w,w); col=mix(fog,r,exp(-D2*fade)); gl_Position=VP*v; }`;
const SCENE_F = LOW + `in vec3 col; out vec4 o; void main(){ o=vec4(col,1.); }`;
const SPR_V = HEAD + `layout(location=0) in vec3 p; layout(location=1) in vec4 c; layout(location=2) in float z; uniform mat4 VP; uniform float H; out mediump vec4 col; void main(){ gl_Position=VP*vec4(p,1.); float w=gl_Position.w; gl_PointSize=min(H*z/max(w,.2),H*.22); col=vec4(c.rgb*smoothstep(1.5,6.,w),c.a); }`;
const SPR_F = LOW + `in vec4 col; out vec4 o; void main(){ vec2 q=gl_PointCoord*2.-1.; float d=1.-dot(q,q); if(d<=0.) discard; float k=d*d*d*.75+smoothstep(.80,.96,d)*.8*col.a; o=vec4(col.rgb*k,1.); }`;
const RIB_V = HEAD + `layout(location=0) in vec3 p; layout(location=1) in vec3 c; layout(location=2) in float e; uniform mat4 VP; out mediump vec3 col; out mediump float x; void main(){ gl_Position=VP*vec4(p,1.); col=c*smoothstep(.6,3.,gl_Position.w); x=e; }`;
const RIB_F = LOW + `in vec3 col; in float x; out vec4 o; void main(){ float k=1.-x*x; o=vec4(col*k*k,1.); }`;
const QUAD_V = HEAD + `out vec2 u; void main(){ u=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(u*2.-1.,.9999,1.); }`;
const SKY_F = HEAD + `in vec2 u; uniform mat4 inv; uniform float dawn, t; out vec4 o; float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);} float ns(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h(vec2(i,3.)),h(vec2(i+1.,3.)),f);}
void main(){ vec4 q=inv*vec4(u*2.-1.,1.,1.); vec3 d=normalize(q.xyz/q.w); float y=d.y, x=atan(d.x,-d.z); vec3 c=mix(vec3(1.,.62,.36),vec3(.95,.45,.5),smoothstep(0.,.18,y)); c=mix(c,vec3(.42,.4,.72),smoothstep(.12,.45,y)); c=mix(c,vec3(.12,.18,.45),smoothstep(.4,.95,y));
 float s=length(vec2(x,y-.075)); c+=vec3(1.,.75,.4)*exp(-s*5.)*.9; c=mix(c,vec3(1.,.96,.82),smoothstep(.098,.09,s));
 float st=step(.9975,h(floor(vec2(x,y)*170.)))*smoothstep(.35,.8,y); c+=st*.7;
 for(int i=0;i<3;i++){ float f=float(i), m=.045-.03*f+(ns(x*(5.+f*4.)+f*9.)*.10+ns(x*(17.+f*9.)+f)*.03)*(1.-f*.15)-.02; c=mix(c,mix(vec3(.93,.5,.45),vec3(.33,.22,.42),f*.5+.2),smoothstep(m+.002,m-.002,y)); }
 o=vec4(c*dawn,1.); }`;
const BLUR_F = LOW + `in highp vec2 u; uniform sampler2D T; uniform highp vec2 d; uniform highp vec4 k; uniform float cut; out vec4 o; vec3 s(vec2 v){ return max(texture(T,clamp(v,vec2(0.),k.zw)).rgb-cut,0.); } void main(){ highp vec2 q=u*k.xy; o=vec4((s(q)*.227+(s(q+d*1.385)+s(q-d*1.385))*.316+(s(q+d*3.231)+s(q-d*3.231))*.0703)*(1.+cut),1.); }`;
const OUT_F = HEAD + `in vec2 u; uniform sampler2D T, B; uniform vec4 k; uniform float hurt, low, white; out vec4 o; void main(){ vec2 q=u-.5; float r=dot(q,q); vec3 c=texture(T,min(u*k.xy,k.zw)).rgb+texture(B,u).rgb*.95+vec3(.25,.17,.06)*white; c=1.-exp(-c*1.5); c*=1.-r*(.6+low*1.5); c+=vec3(.8,.08,.04)*hurt*r*1.7; c+=(fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))-.5)/255.; o=vec4(mix(c,vec3(1.,.95,.85),white),1.); }`;

// ---------- meshes: x y z, normal, r g b, glow ----------
class Mesh {
  constructor() { this.v = []; }
  tri(a, b, c, col, g = 0) { const n = norm(cross(sub(b, a), sub(c, a))); for (const p of [a, b, c]) this.v.push(...p, ...n, ...col, g); return this; }
  quad(a, b, c, d, col, g = 0) { return this.tri(a, b, c, col, g).tri(a, c, d, col, g); }
  gem([x, y, z], rx, ry, rz, col, g = 0, n = 5, up = .5) { const ring = Array.from({ length: n }, (_, i) => [x + Math.cos(i * 6.283 / n) * rx, y + (up - .5) * ry * 2, z + Math.sin(i * 6.283 / n) * rz]); ring.forEach((a, i) => { const b = ring[(i + 1) % n], k = .62 + hash(i, n) * .5, c = col.map(q => q * k), e = col.map(q => Math.min(1.2, q * k * 1.25)); this.tri(a, b, [x, y + ry, z], e, g).tri(b, a, [x, y - ry, z], c, g); }); return this; }
}
function meshes() {
  const m = {}, dark = [.34, .30, .42], bone = [.86, .80, .72];
  { // The carrier: a folded-paper manta cradling an ember. Wings are pitched so their tops face the camera.
    const a = m.ship = new Mesh(), ivory = [.98, .93, .84], cream = [.86, .74, .60], shade = [.42, .34, .40], trim = [1, .55, .2];
    for (const s of [-1, 1]) {
      const nose = [0, .06, -2], top = [0, .42, -.05], tail = [0, .16, 1.05], side = [s * .36, .08, -.1], hip = [s * .3, -.02, .85], keel = [0, -.24, .1];
      a.tri(nose, side, top, ivory, .2).tri(top, side, hip, ivory, .2).tri(top, hip, tail, cream, .14).tri(nose, keel, side, shade).tri(side, keel, hip, shade).tri(hip, keel, tail, shade);
      const f = [s * .3, .1, -.75], m1 = [s * 1.2, .26, .0], tip = [s * 2.15, .5, 1.0], b = [s * .3, -.06, .8], m2 = [s * 1.15, .0, .78];
      a.tri(f, m1, b, ivory, .2).tri(m1, m2, b, cream, .14).tri(m1, tip, m2, ivory, .2);
      const lo = p => [p[0], p[1] - .09, p[2]]; a.tri(lo(f), lo(b), lo(m1), shade).tri(lo(m1), lo(b), lo(m2), shade).tri(lo(m1), lo(m2), lo(tip), shade).quad(b, m2, lo(m2), lo(b), shade).quad(m2, tip, lo(tip), lo(m2), shade);
      const back = (p, q, w) => { const d = p => [p[0], p[1] + .012, p[2]]; a.quad(d(p), d(q), d([q[0], q[1] + .03, q[2] - w]), d([p[0], p[1] + .03, p[2] - w]), trim, 1); }; back(b, m2, .13); back(m2, [s * 1.95, .4, .97], .1);
    }
    m.ember = new Mesh().gem([0, 0, 0], .2, .3, .2, [1, .66, .3], 1, 6);
  }
  m.crystal = new Mesh().gem([0, 1.1, 0], .5, 1.5, .5, [1, 1, 1], 1, 6, .42).gem([.62, .6, .2], .3, .95, .3, [.85, .9, 1], 1, 5, .42).gem([-.55, .55, -.25], .34, .85, .34, [.9, .85, 1], 1, 5, .42).gem([.1, .4, .65], .24, .65, .24, [1, .9, .9], 1, 4, .42);
  { const a = m.pillar = new Mesh(), S = 7, N = 12, P = (i, j) => { const t = (j % S) * 6.283 / S, r = .8 + hash(i * 7 + j % S, 4) * .22 + (Math.abs(i - N / 2) / N) ** 2 * 3.2; return [(i / N - .5) * 26, Math.cos(t) * r, Math.sin(t) * r]; }; for (let i = 0; i < N; i++) for (let j = 0; j < S; j++) { const k = .85 + hash(i, j) * .25; a.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), [k, k, k]); } }
  { // A mill arm: a straight stone beam with lit edges, so its turn can be read in the dark.
    const a = m.beam = new Mesh(), P = (x, y, z) => [x, y, z], q = .72; for (const [u, v] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const w = [-v, u], c = [.8, .8, .85]; a.quad(P(-13, (u + w[0]) * q, (v + w[1]) * q), P(13, (u + w[0]) * q, (v + w[1]) * q), P(13, (u - w[0]) * q, (v - w[1]) * q), P(-13, (u - w[0]) * q, (v - w[1]) * q), c); }
    for (const y of [-1, 1]) a.quad([-13, y * .76, .3], [13, y * .76, .3], [13, y * .42, .76], [-13, y * .42, .76], [1, 1, 1], 1); }
  { // An iris: stone blades round an open eye. Its lit rim is the way through.
    const a = m.iris = new Mesh(), n = 10; for (let i = 0; i < n; i++) { const A = i * 6.283 / n, p = (q, r, z) => [Math.cos(A + q) * r, Math.sin(A + q) * r, z], w = 6.283 / n, k = .62 + (i % 2) * .16; a.quad(p(0, 1, .25), p(w, 1, .1), p(w + .5, 6, -.2), p(.5, 6, .5), [k, k, k]); a.quad(p(.5, 6, .5), p(w + .5, 6, -.2), p(w + .7, 6.6, -.5), p(.7, 6.6, .4), [k * .7, k * .7, k * .7]); a.quad(p(0, 1, .28), p(w, 1, .28), p(w, 1.07, .28), p(0, 1.07, .28), [1, 1, 1], 1); } }
  m.body = new Mesh().gem([0, 0, 0], .42, .5, .95, dark, 0, 6).gem([0, .1, .85], .3, .3, .3, dark, 0, 5).tri([.1, .3, .9], [.55, .95, 1.1], [.2, .25, .8], bone).tri([-.1, .3, .9], [-.55, .95, 1.1], [-.2, .25, .8], bone);
  { const a = m.wings = new Mesh(); for (const s of [-1, 1]) { a.tri([s * .25, 0, .5], [s * 2.3, .1, .9], [s * 1.7, 0, -.35], dark).tri([s * .25, 0, .5], [s * 1.7, 0, -.35], [s * .2, 0, -.4], dark).tri([s * .2, 0, -.3], [s * 1.55, 0, -.3], [s * 1.1, -.05, -1.35], [.42, .36, .5]); a.tri([s * 1.35, .03, .45], [s * 1.75, .05, .5], [s * 1.5, .03, .1], [1, 1, 1], .9); } }
  { const a = m.eel = new Mesh().gem([0, 0, .9], .5, .42, 1.1, dark, 0, 6); for (let i = 0; i < 4; i++) a.gem([Math.sin(i) * .15, 0, -.3 - i * .75], .4 - i * .07, .3 - i * .05, .6, dark, 0, 5); for (const s of [-1, 1]) a.tri([s * .3, 0, .6], [s * 1.35, .15, -.5], [s * .25, 0, -.4], [.45, .38, .5]).tri([s * .12, -.1, 1.7], [s * .4, -.3, 2.5], [s * .32, -.05, 1.5], bone); }
  { const a = m.jelly = new Mesh(), n = 9; for (let i = 0; i < n; i++) { const t = i * 6.283 / n, u = t + 6.283 / n, p = (q, r, y) => [Math.cos(q) * r, y, Math.sin(q) * r]; a.tri(p(t, .9, .35), p(u, .9, .35), [0, 1.25, 0], [.42, .34, .52]).quad(p(t, .9, .35), p(u, .9, .35), p(u, 1.25, -.25), p(t, 1.25, -.25), dark).tri(p(t, .75, -.2), p(t + .25, .75, -.2), p(t + .4, .55 + hash(i) * .3, -1.7 - hash(i, 2)), [.5, .42, .6]); } a.gem([0, .1, 0], .42, .42, .42, [1, 1, 1], .9, 6); }
  { const a = m.torus = new Mesh(), n = 36, k = 4; for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { const p = (i, j) => { const t = i * 6.283 / n, u = j * 6.283 / k, r = 1 + Math.cos(u) * .045; return [Math.cos(t) * r, Math.sin(t) * r, Math.sin(u) * .045]; }; a.quad(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), [1, 1, 1], 1); } }
  { const a = m.seal = new Mesh(), n = 9; for (let i = 0; i < n; i++) { const t = i * 6.283 / n, p = (q, r, z) => [Math.cos(t + q) * r, Math.sin(t + q) * r, z], k = .55 + hash(i, 8) * .2, c = [k, k * .95, k]; a.tri(p(0, 1.6, .5), p(.9, 13, -.6), p(-.1, 13, .5), c).tri(p(0, 1.6, .5), p(.698, 1.6, .5), p(.9, 13, -.6), c).tri(p(.35, 1.9, .53), p(.42, 6, .4), p(.3, 6, .4), [1, 1, 1], .8); } }
  m.gem = new Mesh().gem([0, 0, 0], 1, 1.25, 1, [1, 1, 1], 1, 6);
  m.mote = new Mesh().gem([0, 0, 0], .2, .3, .2, [1, 1, 1], 1, 4);
  m.dark = new Mesh().gem([0, 0, 0], .5, .6, .5, [.3, .25, .35], 0, 5);
  return m;
}

// ---------- each zone is built differently ----------
// Returns how far the rock sits outside the collision wall, and how bright its glowing seams are.
const RELIEF = [
(s, th, q, t) => { const c = Math.floor(t / 4), k = q + (c % 2) * 3; return [Math.floor(hash(c, Math.floor(k / 6)) * 2.99) * .7, 0]; }, // Cinder Deep: stepped basalt blocks
  (s, th, q, t) => [.35 + .5 * Math.sin(s * .16 + Math.sin(th * 2) * 2) ** 2 + hash(q, t) * .25, 0],                                                                              // Glasswater: smooth, water-worn waves
  (s, th, q, t) => { const a = Math.sin(th * 3 + s * .11), b = Math.sin(th * 2 - s * .15 + 1), r = Math.max(a, b); return [r > .45 ? .1 : 1.35 + hash(q, t) * .3, 0]; },             // The Rootways: great roots wound round the tunnel
  (s, th, q, t) => { const arch = q % 9; return arch < 2 ? [.1, arch === 0 ? .22 : 0] : [1.15 + .45 * (t % 2), 0]; },                                                              // Violet Choir: vaulted arches and pipes
  (s, th, q, t) => [hash(Math.floor((t + Math.floor(q / 5) * 3) / 4), Math.floor(q / 5)) * 1.7, 0],                                                                               // The Quiet: huge plain slabs
];

// Cut stone: every block has its own shade, and the joints between blocks are dark.
const CUT = {
  0: (q, t) => { const c = Math.floor(t / 4), k = q + (c % 2) * 3; return (t % 4 === 3 || k % 6 === 5 ? .72 : .9) + hash(c, Math.floor(k / 6)) * .2; },
  4: (q, t) => { const r = Math.floor(q / 5), k = t + r * 3; return (k % 4 === 3 || q % 5 === 4 ? .72 : .9) + hash(Math.floor(k / 4), r) * .2; },
};
const NONE = [0, 0, 0], WHITE = [1, 1, 1];
export class Gfx {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('This phone does not support WebGL 2.');
    this.cv = canvas; this.k = 1; this.init();
  }
  init() {
    const gl = this.gl;
    const prog = (v, f) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); } gl.linkProgram(p); const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; i < n; i++) { const a = gl.getActiveUniform(p, i).name; u[a.replace('[0]', '')] = gl.getUniformLocation(p, a); } return { p, u }; };
    this.scene = prog(SCENE_V, SCENE_F); this.spr = prog(SPR_V, SPR_F); this.rib = prog(RIB_V, RIB_F); this.sky = prog(QUAD_V, SKY_F); this.blur = prog(QUAD_V, BLUR_F); this.fin = prog(QUAD_V, OUT_F);
    this.empty = gl.createVertexArray(); this.mesh = {}; this.LA = new Float32Array(NL * 4); this.LC = new Float32Array(NL * 3); this.I = M.at([0, 0, 0]);
    for (const [k, m] of Object.entries(meshes())) this.mesh[k] = this.upload(new Float32Array(m.v));
    this.chunks = new Map(); this.pool = []; this.cd = new Float32Array(RINGS * SIDES * 6 * F); this.cp = new Float32Array((RINGS + 1) * (SIDES + 1) * 5);
    const dyn = (floats, stride, at) => { const a = new Float32Array(floats), b = gl.createBuffer(), v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, a.byteLength, gl.DYNAMIC_DRAW); at.forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, stride * 4, o * 4); }); gl.bindVertexArray(null); return { a, b, v, n: 0, stride }; };
    this.pt = dyn(8 * 1400, 8, [[0, 3, 0], [1, 4, 3], [2, 1, 7]]); this.rb = dyn(7 * 6 * 1100, 7, [[0, 3, 0], [1, 3, 3], [2, 1, 6]]);
    this.targets = null; this.lights = []; this.w = 0;
  }
  attr() { const gl = this.gl; [[0, 3, 0], [1, 3, 12], [2, 3, 24], [3, 1, 36]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, F * 4, o); }); }
  upload(d, use) { const gl = this.gl, v = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, use || gl.STATIC_DRAW); this.attr(); gl.bindVertexArray(null); return { v, b, n: d.length / F }; }
  size(cssW, cssH) {
    const gl = this.gl, k = Math.min(devicePixelRatio || 1, 2), w = Math.max(2, Math.round(cssW * k)), h = Math.max(2, Math.round(cssH * k));
    if (this.targets && w === this.w && h === this.h) return;
    if (this.targets) { const t = this.targets; t.b.forEach(x => { gl.deleteFramebuffer(x.f); gl.deleteTexture(x.t); }); this.drop(); }
    this.w = this.cv.width = w; this.h = this.cv.height = h;
    this.tex = (w, h) => { const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h }; };
    const tex = this.tex, bw = Math.max(2, w >> 3), bh = Math.max(2, h >> 3);
    this.targets = { b: [tex(bw * 2, bh * 2), tex(bw, bh), tex(bw, bh)] }; this.fit();
  }
  drop() { const gl = this.gl, t = this.targets; if (!t.ms) return; gl.deleteFramebuffer(t.ms); gl.deleteFramebuffer(t.res); gl.deleteRenderbuffer(t.rc); gl.deleteRenderbuffer(t.rd); gl.deleteTexture(t.tex); t.ms = null; }
  // The scene buffers are exactly as big as the picture being drawn. On a phone the traffic in and out of them is the cost.
  fit() {
    this.drop(); const gl = this.gl, k = this.fitted = this.k, w = this.vw = Math.max(2, Math.round(this.w * k)), h = this.vh = Math.max(2, Math.round(this.h * k));
    const S = Math.min(2, gl.getParameter(gl.MAX_SAMPLES)), rb = (fmt, at) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, S, fmt, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r); return r; };
    const main = this.tex(w, h), ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, ms); const rc = rb(gl.RGBA8, gl.COLOR_ATTACHMENT0), rd = rb(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT);
    Object.assign(this.targets, { ms, rc, rd, res: main.f, tex: main.t });
  }
  // ---------- cave ----------
  chunk(i) {
    let c = this.chunks.get(i); if (c) return c;
    const gl = this.gl, d = this.cd, P = this.cp, s0 = i * RINGS * STEP, open = s0 > END - 1, W = SIDES + 1; let k = 0;
    for (let r = 0; r <= RINGS; r++) {
      const s = s0 + r * STEP, q = i * RINGS + r, z = zoneAt(Math.min(s, END - 1)), n = ZONES.indexOf(z), nx = ZONES[n + 1], mix = nx ? Math.max(0, Math.min(1, (s - nx.s0 + 40) / 40)) : 0, c = centre(s), floor = -wall(s, -1.5708) - .35;
      for (let j = 0; j <= SIDES; j++) {
        const t = j % SIDES, th = t * 6.283185 / SIDES, o = (r * W + j) * 5;
        if (open) { const u = (j / SIDES - .5) * 260, e = centre(END), h = hash(q, t); P[o] = e[0] + u; P[o + 1] = e[1] - 15 + h * .35 + Math.sin(u * .05 + s * .03) * 3 + Math.sin(u * .021 - s * .05) * 2 + Math.abs(u) * .03; P[o + 2] = -s; P[o + 3] = 0; P[o + 4] = 0; continue; }
        const A = RELIEF[n](s, th, q, t), B = mix ? RELIEF[n + 1](s, th, q, t) : A, off = A[0] + (B[0] - A[0]) * mix, R = wall(s, th) + .12 + off; let x = Math.cos(th) * R, y = Math.sin(th) * R, wet = 0;
        const water = n === 1 ? 1 - mix : nx && n === 0 ? mix : 0; if (water && Math.sin(th) < -.62) { x *= 1 + .22 * water; y += (floor - y) * water; wet = water > .6 ? 1 : 0; }
        P[o] = c[0] + x; P[o + 1] = c[1] + y; P[o + 2] = -s; P[o + 3] = wet ? -1 : A[1] + (B[1] - A[1]) * mix; P[o + 4] = off;
      }
    }
    for (let r = 0; r < RINGS; r++) {
      const s = s0 + (r + .5) * STEP, q = i * RINGS + r, z = zoneAt(Math.min(s, END - 1)), n = ZONES.indexOf(z), nx = ZONES[n + 1], mix = nx ? Math.max(0, Math.min(1, (s - nx.s0 + 40) / 40)) : 0, c = centre(s);
      for (let j = 0; j < SIDES; j++) {
        const cut = open || !CUT[n] ? 1 : 1 + (CUT[n](q, j) - 1) * (1 - mix), a = (r * W + j) * 5, b = a + 5, e = a + W * 5, f = e + 5, flip = (r + j) % 2, wet = P[a + 3] < 0 && P[b + 3] < 0 && P[e + 3] < 0 && P[f + 3] < 0, glow = wet ? -1 : Math.max(0, Math.min(P[a + 3], P[b + 3]));
        for (let h = 0; h < 2; h++) {
          const [i0, i1, i2] = flip ? (h ? [b, e, f] : [a, e, b]) : (h ? [a, f, b] : [a, e, f]);
          const ux = P[i1] - P[i0], uy = P[i1 + 1] - P[i0 + 1], uz = P[i1 + 2] - P[i0 + 2], vx = P[i2] - P[i0], vy = P[i2 + 1] - P[i0 + 1], vz = P[i2 + 2] - P[i0 + 2]; let nx1 = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx1, ny, nz) || 1, sg = open ? Math.sign(ny) || 1 : (c[0] - P[i0]) * nx1 + (c[1] - P[i0 + 1]) * ny < 0 ? -1 : 1; nx1 *= sg / l; ny *= sg / l; nz *= sg / l;
          const v = open ? 1 : cut * (CUT[n] ? .97 : .9 + hash(q * 2 + h, j) * .16) * (1 - Math.min(1.6, (P[i0 + 4] + P[i1 + 4] + P[i2 + 4]) / 3) * .26); let cr = 1, cg = .84, cb = .86;
          if (open) { const g = hash(q, j + h) * .06; cr = .98 - g; cg = .80 - g; cb = .84 - g * .5; } else { const A = z.rock, B = (nx || z).rock; cr = ((A[0] + (B[0] - A[0]) * mix) * .72 + .04) * v; cg = ((A[1] + (B[1] - A[1]) * mix) * .72 + .04) * v; cb = ((A[2] + (B[2] - A[2]) * mix) * .72 + .04) * v; if (n === 2) { const k = Math.max(0, Math.min(1, 1.25 - (P[i0 + 4] + P[i1 + 4] + P[i2 + 4]) / 3)) * (1 - mix); cr *= 1 + .5 * k; cb *= 1 - .05 * k; } if (wet) { cr *= .5; cg *= .8; } }
          for (const o of [i0, i1, i2]) { d[k] = P[o]; d[k + 1] = P[o + 1]; d[k + 2] = P[o + 2]; d[k + 3] = nx1; d[k + 4] = ny; d[k + 5] = nz; d[k + 6] = cr; d[k + 7] = cg; d[k + 8] = cb; d[k + 9] = glow; k += F; }
        }
      }
    }
    let m = this.pool.pop(); if (m) { gl.bindBuffer(gl.ARRAY_BUFFER, m.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d); } else m = this.upload(d, gl.DYNAMIC_DRAW);
    this.chunks.set(i, m); return m;
  }
  // ---------- frame ----------
  begin(cam, look, t) {
    if (this.k !== this.fitted) this.fit(); const gl = this.gl, T = this.targets; this.cam = cam; this.look = look; this.pt.n = this.rb.n = 0; this.lights.length = 0; this.t = t % 1000;
    const view = M.look(cam.eye, cam.to, cam.up); this.VP = M.mul(M.persp(cam.fov, this.w / this.h, .3, 420), view); this.view = view;
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.ms); gl.viewport(0, 0, this.vw, this.vh); gl.clearColor(...look.fog, 1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
  }
  light(p, r, c, rank = 1) { const d = Math.hypot(p[0] - this.cam.eye[0], p[1] - this.cam.eye[1], p[2] - this.cam.eye[2]); if (d - r < 110) this.lights.push({ p, r, c, w: rank * r / (8 + d) }); }
  setup() {
    const gl = this.gl, { u, p } = this.scene, e = this.cam.eye; gl.useProgram(p); this.lights.sort((a, b) => b.w - a.w); const n = Math.min(NL, this.lights.length);
    for (let i = 0; i < n; i++) { const q = this.lights[i]; this.LA[i * 4] = q.p[0] - e[0]; this.LA[i * 4 + 1] = q.p[1] - e[1]; this.LA[i * 4 + 2] = q.p[2] - e[2]; this.LA[i * 4 + 3] = q.r; this.LC.set(q.c, i * 3); }
    gl.uniformMatrix4fv(u.VP, false, this.VP); gl.uniform4fv(u.L, this.LA); gl.uniform3fv(u.C, this.LC); gl.uniform1i(u.n, n); gl.uniform3fv(u.eye, e); gl.uniform3fv(u.fog, this.look.fog); gl.uniform1f(u.dawn, this.look.dawn); gl.uniform1f(u.fade, this.look.fade); gl.uniform1f(u.t, this.t); gl.uniform1f(u.flap, 0); gl.uniform1f(u.flash, 0); gl.uniform3f(u.rim, 0, 0, 0);
  }
  cave(s) {
    const gl = this.gl, { u } = this.scene, L = RINGS * STEP, a = Math.max(0, Math.floor((s - 12) / L)), b = Math.floor((s + (this.look.sky > .02 ? 340 : 118)) / L); let made = 0;
    for (const [i, m] of this.chunks) if (i < a || i > b + 1) { this.chunks.delete(i); this.pool.push(m); }
    let air = false; gl.uniformMatrix4fv(u.O, false, this.I); gl.uniform3f(u.tint, 1, 1, 1); gl.uniform1f(u.emis, 1);
    for (let i = a; i <= b; i++) { if (!this.chunks.has(i)) { if (i > a + 5 && made) break; made++; } const m = this.chunk(i), open = i * L > END - 1; if (open && !air) { air = true; this.air(1); } gl.bindVertexArray(m.v); gl.drawArrays(gl.TRIANGLES, 0, m.n); }
    if (air) this.air(0); if (!made) this.chunk(b + 1); // stay one ahead, so nothing is built in a hurry
  }
  // The land outside is already in daylight while you are still in the dark.
  air(on) { const gl = this.gl, { u } = this.scene, k = this.look.sky, l = this.look; gl.uniform1f(u.dawn, on ? Math.max(l.dawn, k) : l.dawn); gl.uniform1f(u.fade, on ? .000007 : l.fade); gl.uniform3fv(u.fog, on ? [.86 * k, .55 * k, .5 * k] : l.fog); }
  draw(name, mat, tint = WHITE, emis = 0, flap = 0, flash = 0, rim = NONE) { const gl = this.gl, { u } = this.scene, m = this.mesh[name]; gl.uniformMatrix4fv(u.O, false, mat); gl.uniform3fv(u.tint, tint); gl.uniform1f(u.emis, emis); gl.uniform1f(u.flap, flap); gl.uniform1f(u.flash, flash); gl.uniform3fv(u.rim, rim); gl.bindVertexArray(m.v); gl.drawArrays(gl.TRIANGLES, 0, m.n); }
  spark(p, c, size, core = 1, f = 1) { const b = this.pt; if (b.n >= 1400) return; const a = b.a, i = b.n++ * 8; a[i] = p[0]; a[i + 1] = p[1]; a[i + 2] = p[2]; a[i + 3] = c[0] * f; a[i + 4] = c[1] * f; a[i + 5] = c[2] * f; a[i + 6] = core; a[i + 7] = size; }
  // A soft-edged band of light from p to q, always turned to the camera. fp and fq are brightness at each end.
  streak(p, q, c, w, fp = 1, fq = 0, wq = w) {
    const b = this.rb; if (b.n + 6 > 6600) return; const e = this.cam.eye, dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], vx = e[0] - p[0], vy = e[1] - p[1], vz = e[2] - p[2]; let x = dy * vz - dz * vy, y = dz * vx - dx * vz, z = dx * vy - dy * vx; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    const a = b.a; let i = b.n * 7; const put = (o, sd, w, f) => { a[i++] = o[0] + x * sd * w; a[i++] = o[1] + y * sd * w; a[i++] = o[2] + z * sd * w; a[i++] = c[0] * f; a[i++] = c[1] * f; a[i++] = c[2] * f; a[i++] = sd; };
    put(p, -1, w, fp); put(p, 1, w, fp); put(q, 1, wq, fq); put(p, -1, w, fp); put(q, 1, wq, fq); put(q, -1, wq, fq); b.n += 6;
  }
  drawSky(t) { const gl = this.gl, { u, p } = this.sky; gl.useProgram(p); const v = this.view, P = M.persp(this.cam.fov, this.w / this.h, .3, 420), i = new Float32Array(16), a = P[0], b = P[5]; for (let r = 0; r < 3; r++) { i[r] = v[r * 4] / a; i[4 + r] = v[r * 4 + 1] / b; i[12 + r] = -v[r * 4 + 2]; } i[15] = 1; gl.uniformMatrix4fv(u.inv, false, i); gl.uniform1f(u.dawn, this.look.sky); gl.uniform1f(u.t, t); gl.depthMask(false); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true); }
  end({ hurt = 0, low = 0, white = 0 }) {
    const gl = this.gl, T = this.targets, W = this.vw, H = this.vh;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    for (const [b, q, how] of [[this.rb, this.rib, gl.TRIANGLES], [this.pt, this.spr, gl.POINTS]]) if (b.n) { gl.useProgram(q.p); gl.uniformMatrix4fv(q.u.VP, false, this.VP); if (q.u.H) gl.uniform1f(q.u.H, H / Math.tan(this.cam.fov / 2)); gl.bindVertexArray(b.v); gl.bindBuffer(gl.ARRAY_BUFFER, b.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.a, 0, b.n * b.stride); gl.drawArrays(how, 0, b.n); }
    gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.res); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindVertexArray(this.empty); gl.activeTexture(gl.TEXTURE0); 
    const bl = this.blur.u; gl.useProgram(this.blur.p); gl.uniform1i(bl.T, 0); const [a, b, c] = T.b;
    const pass = (src, to, dx, dy, cut, x = 1, y = 1, mx = 1, my = 1) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, to.w, to.h); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform2f(bl.d, dx, dy); gl.uniform4f(bl.k, x, y, mx, my); gl.uniform1f(bl.cut, cut); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    pass(T.tex, a, .5 / a.w, .5 / a.h, .42); pass(a.t, b, 1 / b.w, 0, 0); pass(b.t, c, 0, 1 / b.h, 0); pass(c.t, b, 2.2 / b.w, 0, 0); pass(b.t, c, 0, 2.2 / b.h, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.w, this.h); const { u, p } = this.fin; gl.useProgram(p); gl.uniform1i(u.T, 0); gl.uniform1i(u.B, 1); gl.uniform4f(u.k, 1, 1, 1, 1); gl.bindTexture(gl.TEXTURE_2D, T.tex); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, c.t);
    gl.uniform1f(u.hurt, hurt); gl.uniform1f(u.low, low); gl.uniform1f(u.white, white); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); gl.bindVertexArray(null);
  }
}
