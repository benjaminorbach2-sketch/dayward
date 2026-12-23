// A small WebGL2 renderer written for this game: flat-shaded facets, twelve moving lights, glow sprites and bloom.
import { centre, slope, wall, zoneAt, ZONES, END } from './world.js';
const NL = 12, SIDES = 30, RINGS = 10, STEP = 1.7;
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
const HEAD = '#version 300 es\nprecision highp float;\n';
const SCENE_V = HEAD + `layout(location=0) in vec3 p; layout(location=1) in vec3 c; layout(location=2) in float g; uniform mat4 VP, O; uniform float flap; uniform vec3 eye; out vec3 w; out vec3 col; out float glow;
void main(){ vec3 q=p; if(flap!=0.) { float a=abs(q.x); q.y+=sin(flap)*a*.75; q.x*=1.-abs(sin(flap))*.22; } vec4 v=O*vec4(q,1.); w=v.xyz-eye; col=c; glow=g; gl_Position=VP*v; }`;
const SCENE_F = HEAD + `in vec3 w; in vec3 col; in float glow; uniform vec3 eye, fog, tint; uniform float emis, dawn, fade, flash; uniform vec3 rim; uniform vec4 L[${NL}]; uniform vec3 C[${NL}]; uniform int n; out vec4 o;
void main(){ vec3 N=normalize(cross(dFdx(w),dFdy(w))), V=normalize(-w); if(dot(N,V)<0.) N=-N; vec3 a=vec3(.012,.013,.02)+dawn*vec3(.42,.34,.42);
 for(int i=0;i<${NL};i++){ if(i>=n) break; vec3 d=L[i].xyz-w; float r=length(d), k=clamp(1.-r/L[i].w,0.,1.); if(k<=0.) continue; d/=max(r,.001); float df=max(dot(N,d),0.)*.85+.15, sp=pow(max(dot(N,normalize(d+V)),0.),24.)*.5; a+=C[i]*k*k*(df+sp); }
 a+=dawn*vec3(1.25,.72,.42)*max(dot(N,normalize(vec3(0.,.25,-1.))),0.); a+=dawn*vec3(.2,.2,.3)*max(N.y,0.);
 vec3 r=col*tint*a+col*tint*glow*emis+flash+rim*pow(1.-abs(dot(N,V)),1.5); r/=max(1.,max(r.r,max(r.g,r.b))); float D=length(w); r=mix(fog,r,exp(-D*D*fade)); o=vec4(r,1.); }`;
const SPR_V = HEAD + `layout(location=0) in vec3 p; layout(location=1) in vec4 c; layout(location=2) in float z; uniform mat4 VP; uniform float H; out vec4 col; void main(){ gl_Position=VP*vec4(p,1.); gl_PointSize=min(H*z/max(gl_Position.w,.2),420.); col=c; }`;
const SPR_F = HEAD + `in vec4 col; out vec4 o; void main(){ float d=length(gl_PointCoord-.5)*2.; if(d>1.) discard; float k=pow(1.-d,2.2)+smoothstep(.34,.12,d)*.8*col.a; o=vec4(col.rgb*k,1.); }`;
const QUAD_V = HEAD + `out vec2 u; void main(){ u=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(u*2.-1.,.9999,1.); }`;
const SKY_F = HEAD + `in vec2 u; uniform mat4 inv; uniform float dawn, t; out vec4 o; float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);} float ns(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h(vec2(i,3.)),h(vec2(i+1.,3.)),f);}
void main(){ vec4 q=inv*vec4(u*2.-1.,1.,1.); vec3 d=normalize(q.xyz/q.w); float y=d.y, x=atan(d.x,-d.z); vec3 c=mix(vec3(1.,.62,.36),vec3(.95,.45,.5),smoothstep(0.,.18,y)); c=mix(c,vec3(.42,.4,.72),smoothstep(.12,.45,y)); c=mix(c,vec3(.12,.18,.45),smoothstep(.4,.95,y));
 float s=length(vec2(x,y-.075)); c+=vec3(1.,.75,.4)*exp(-s*5.)*.9; c=mix(c,vec3(1.,.96,.82),smoothstep(.098,.09,s));
 float st=step(.9975,h(floor(vec2(x,y)*170.)))*smoothstep(.35,.8,y); c+=st*.7;
 for(int i=0;i<3;i++){ float f=float(i), m=.045-.03*f+(ns(x*(5.+f*4.)+f*9.)*.10+ns(x*(17.+f*9.)+f)*.03)*(1.-f*.15)-.02; c=mix(c,mix(vec3(.93,.5,.45),vec3(.33,.22,.42),f*.5+.2),smoothstep(m+.002,m-.002,y)); }
 o=vec4(c*dawn,1.); }`;
const BLUR_F = HEAD + `in vec2 u; uniform sampler2D T; uniform vec2 d; uniform float cut; out vec4 o; void main(){ vec3 s=vec3(0); float w[5]=float[](.227,.194,.121,.054,.016); for(int i=-4;i<=4;i++){ vec3 c=texture(T,u+d*float(i)*1.4).rgb; s+=max(c-cut,0.)*w[abs(i)]; } o=vec4(s*(1.+cut),1.); }`;
const OUT_F = HEAD + `in vec2 u; uniform sampler2D T, B; uniform float hurt, t, low, white; out vec4 o; void main(){ vec2 q=u-.5; float r=dot(q,q); vec2 k=q*r*(.012+hurt*.05); vec3 c=vec3(texture(T,u+k).r,texture(T,u).g,texture(T,u-k).b); c+=texture(B,u).rgb*1.15; c+=vec3(.25,.17,.06)*white; c=1.-exp(-c*1.45); c*=1.-r*(.95+low*1.3); c+=vec3(.75,.08,.04)*hurt*r*1.6; c+=(fract(sin(dot(u*913.+t,vec2(12.98,78.23)))*43758.5)-.5)*.022; o=vec4(mix(c,vec3(1.,.95,.85),white),1.); }`;

// ---------- meshes: [x,y,z, r,g,b, glow] triangles ----------
class Mesh {
  constructor() { this.v = []; }
  tri(a, b, c, col, g = 0) { for (const p of [a, b, c]) this.v.push(...p, ...col, g); return this; }
  quad(a, b, c, d, col, g = 0) { return this.tri(a, b, c, col, g).tri(a, c, d, col, g); }
  gem([x, y, z], rx, ry, rz, col, g = 0, n = 5, up = .5) { const ring = Array.from({ length: n }, (_, i) => [x + Math.cos(i * 6.283 / n) * rx, y + (up - .5) * ry * 2, z + Math.sin(i * 6.283 / n) * rz]); ring.forEach((a, i) => { const b = ring[(i + 1) % n], k = .82 + hash(i, n) * .36, c = col.map(q => q * k); this.tri(a, b, [x, y + ry, z], c, g).tri(b, a, [x, y - ry, z], c, g); }); return this; }
}
function meshes() {
  const m = {}, dark = [.34, .30, .42], bone = [.86, .80, .72];
  { // The carrier: a folded-paper glider cradling an ember.
    const a = m.ship = new Mesh(), hull = [.92, .84, .70], under = [.55, .42, .36], trim = [1, .52, .2];
    for (const s of [-1, 1]) {
      a.tri([0, .16, -1.5], [s * .42, .02, .1], [0, .34, .15], hull).tri([0, -.2, .1], [s * .42, .02, .1], [0, .16, -1.5], under);
      a.tri([s * .4, .04, -.35], [s * 1.75, .2, .75], [s * .42, .03, .55], hull).tri([s * .4, -.05, -.35], [s * .42, -.2, .6], [s * 1.75, .13, .77], under).tri([s * .42, .03, .55], [s * 1.75, .2, .75], [s * .42, -.2, .6], hull).tri([s * 1.75, .2, .75], [s * 1.75, .13, .77], [s * .42, -.2, .6], hull);
      a.tri([s * 1.75, .2, .75], [s * 1.45, .75, 1.05], [s * 1.35, .16, .68], trim, .5);
      a.tri([0, .34, .15], [s * .42, .02, .1], [s * .2, .12, 1.0], hull).tri([0, .34, .15], [s * .2, .12, 1.0], [0, .3, .95], hull);
      a.tri([s * .42, .025, .1], [s * .42, .03, .55], [s * .2, .12, 1.0], under);
      a.tri([s * .5, .075, -.2], [s * 1.3, .175, .5], [s * 1.12, .17, .52], trim, .9);
    }
    m.ember = new Mesh().gem([0, 0, 0], .21, .3, .21, [1, .62, .25], 1, 6);
  }
  m.crystal = new Mesh().gem([0, 1.1, 0], .5, 1.5, .5, [1, 1, 1], 1, 5, .42).gem([.62, .6, .2], .3, .95, .3, [.85, .9, 1], 1, 5, .42).gem([-.55, .55, -.25], .34, .85, .34, [.9, .85, 1], 1, 5, .42).gem([.1, .4, .65], .24, .65, .24, [1, .9, .9], 1, 4, .42);
  { const a = m.pillar = new Mesh(), S = 7, N = 12, P = (i, j) => { const t = (j % S) * 6.283 / S, r = .78 + hash(i * 7 + j % S, 4) * .42 + (Math.abs(i - N / 2) / N) ** 2 * 3.2; return [(i / N - .5) * 26, Math.cos(t) * r, Math.sin(t) * r]; }; for (let i = 0; i < N; i++) for (let j = 0; j < S; j++) { const k = .75 + hash(i, j) * .45; a.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), [k, k, k]); } }
  m.body = new Mesh().gem([0, 0, 0], .42, .5, .95, dark, 0, 6).gem([0, .1, .85], .3, .3, .3, dark, 0, 5).tri([.1, .3, .9], [.55, .95, 1.1], [.2, .25, .8], bone).tri([-.1, .3, .9], [-.55, .95, 1.1], [-.2, .25, .8], bone);
  { const a = m.wings = new Mesh(); for (const s of [-1, 1]) { a.tri([s * .25, 0, .5], [s * 2.3, .1, .9], [s * 1.7, 0, -.35], dark).tri([s * .25, 0, .5], [s * 1.7, 0, -.35], [s * .2, 0, -.4], dark).tri([s * .2, 0, -.3], [s * 1.55, 0, -.3], [s * 1.1, -.05, -1.35], [.42, .36, .5]); a.tri([s * 1.35, .03, .45], [s * 1.75, .05, .5], [s * 1.5, .03, .1], [1, 1, 1], .9); } }
  { const a = m.eel = new Mesh().gem([0, 0, .9], .5, .42, 1.1, dark, 0, 6); for (let i = 0; i < 4; i++) a.gem([Math.sin(i) * .15, 0, -.3 - i * .75], .4 - i * .07, .3 - i * .05, .6, dark, 0, 5); for (const s of [-1, 1]) a.tri([s * .3, 0, .6], [s * 1.35, .15, -.5], [s * .25, 0, -.4], [.45, .38, .5]).tri([s * .12, -.1, 1.7], [s * .4, -.3, 2.5], [s * .32, -.05, 1.5], bone); }
  { const a = m.jelly = new Mesh(), n = 9; for (let i = 0; i < n; i++) { const t = i * 6.283 / n, u = t + 6.283 / n, p = (q, r, y) => [Math.cos(q) * r, y, Math.sin(q) * r]; a.tri(p(t, .9, .35), p(u, .9, .35), [0, 1.25, 0], [.42, .34, .52]).quad(p(t, .9, .35), p(u, .9, .35), p(u, 1.25, -.25), p(t, 1.25, -.25), dark).tri(p(t, .75, -.2), p(t + .25, .75, -.2), p(t + .4, .55 + hash(i) * .3, -1.7 - hash(i, 2)), [.5, .42, .6]); } a.gem([0, .1, 0], .42, .42, .42, [1, 1, 1], .9, 6); }
  { const a = m.torus = new Mesh(), n = 22, k = 4; for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { const p = (i, j) => { const t = i * 6.283 / n, u = j * 6.283 / k, r = 1 + Math.cos(u) * .055; return [Math.cos(t) * r, Math.sin(t) * r, Math.sin(u) * .055]; }; a.quad(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), [1, 1, 1], 1); } }
  { const a = m.seal = new Mesh(), n = 9; for (let i = 0; i < n; i++) { const t = i * 6.283 / n, p = (q, r, z) => [Math.cos(t + q) * r, Math.sin(t + q) * r, z], k = .5 + hash(i, 8) * .3, c = [k, k * .95, k]; a.tri(p(0, 1.6, .5), p(.9, 13, -.6), p(-.1, 13, .5), c).tri(p(0, 1.6, .5), p(.698, 1.6, .5), p(.9, 13, -.6), c).tri(p(.35, 1.9, .53), p(.42, 6, .4), p(.3, 6, .4), [1, 1, 1], .8); } }
  m.gem = new Mesh().gem([0, 0, 0], 1, 1.25, 1, [1, 1, 1], 1, 6);
  m.dark = new Mesh().gem([0, 0, 0], .5, .6, .5, [.3, .25, .35], 0, 5);
  return m;
}

const NONE = [0, 0, 0];
export class Gfx {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('This phone does not support WebGL 2.');
    this.cv = canvas; this.scale = 1; this.init();
  }
  init() {
    const gl = this.gl;
    const prog = (v, f) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); } gl.linkProgram(p); const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; i < n; i++) { const a = gl.getActiveUniform(p, i).name; u[a.replace('[0]', '')] = gl.getUniformLocation(p, a); } return { p, u }; };
    this.scene = prog(SCENE_V, SCENE_F); this.spr = prog(SPR_V, SPR_F); this.sky = prog(QUAD_V, SKY_F); this.blur = prog(QUAD_V, BLUR_F); this.fin = prog(QUAD_V, OUT_F);
    this.empty = gl.createVertexArray(); this.mesh = {};
    for (const [k, m] of Object.entries(meshes())) this.mesh[k] = this.upload(new Float32Array(m.v));
    const ix = []; for (let r = 0; r < RINGS; r++) for (let i = 0; i < SIDES; i++) { const a = r * (SIDES + 1) + i, b = a + SIDES + 1; (r + i) % 2 ? ix.push(a, b, a + 1, a + 1, b, b + 1) : ix.push(a, b, b + 1, a, b + 1, a + 1); }
    this.ix = gl.createBuffer(); gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ix); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW); this.ixN = ix.length;
    this.chunks = new Map(); this.pool = [];
    this.pts = new Float32Array(8 * 2600); this.ptN = 0; this.ptB = gl.createBuffer(); this.ptV = gl.createVertexArray(); gl.bindVertexArray(this.ptV); gl.bindBuffer(gl.ARRAY_BUFFER, this.ptB); gl.bufferData(gl.ARRAY_BUFFER, this.pts.byteLength, gl.DYNAMIC_DRAW);
    [[0, 3, 0], [1, 4, 12], [2, 1, 28]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 32, o); }); gl.bindVertexArray(null);
    this.targets = null; this.lights = []; this.w = 0;
  }
  attr() { const gl = this.gl; [[0, 3, 0], [1, 3, 12], [2, 1, 24]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 28, o); }); }
  upload(d) { const gl = this.gl, v = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); this.attr(); gl.bindVertexArray(null); return { v, b, n: d.length / 7 }; }
  size(cssW, cssH) {
    const gl = this.gl, k = Math.min(devicePixelRatio || 1, 2) * this.scale, w = Math.max(2, Math.round(cssW * k)), h = Math.max(2, Math.round(cssH * k));
    if (this.targets && w === this.w && h === this.h) return;
    if (this.targets) { const t = this.targets; [t.ms, t.res, ...t.b.map(x => x.f)].forEach(f => gl.deleteFramebuffer(f)); [t.rc, t.rd].forEach(r => gl.deleteRenderbuffer(r)); [t.tex, ...t.b.map(x => x.t)].forEach(x => gl.deleteTexture(x)); }
    this.w = this.cv.width = w; this.h = this.cv.height = h;
    const tex = (w, h) => { const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h }; };
    const S = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), rb = (fmt, at) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, S, fmt, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r); return r; };
    const main = tex(w, h), ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, ms); const rc = rb(gl.RGBA8, gl.COLOR_ATTACHMENT0), rd = rb(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT);
    const bw = Math.max(2, w >> 2), bh = Math.max(2, h >> 2);
    this.targets = { ms, rc, rd, res: main.f, tex: main.t, b: [tex(bw, bh), tex(bw, bh)] };
  }
  // ---------- cave ----------
  chunk(i) {
    let c = this.chunks.get(i); if (c) return c;
    const gl = this.gl, d = new Float32Array((RINGS + 1) * (SIDES + 1) * 7); let k = 0;
    const s0 = i * RINGS * STEP, open = s0 > END - 1;
    for (let r = 0; r <= RINGS; r++) {
      const s = s0 + r * STEP, q = i * RINGS + r, z = zoneAt(Math.min(s, END - 1)), n = ZONES.indexOf(z), nx = ZONES[n + 1], mix = nx ? Math.max(0, Math.min(1, (s - nx.s0 + 60) / 60)) : 0, c = centre(s);
      for (let j = 0; j <= SIDES; j++) {
        const t = j % SIDES, th = t * 6.283185 / SIDES, h = hash(q, t), h2 = hash(q + 9, t * 3);
        if (open) { const u = (j / SIDES - .5) * 260, y = -15 + h * 3.4 + Math.sin(u * .05 + s * .03) * 2.6 + Math.abs(u) * .03; d.set([c[0] * .0 + centre(END)[0] + u, centre(END)[1] + y, -s, 1, .86 + h2 * .1, .84 + h2 * .12, 0], k); k += 7; continue; }
        const R = wall(s, th) + .12 + h * h * 1.9 + (h2 > .93 ? 1.1 : 0), v = .55 + h2 * .5, rock = z.rock.map((a, m) => (a + ((nx || z).rock[m] - a) * mix) * v * .62 + .1), vein = hash(Math.floor(q / 3), Math.floor(t / 2) + 50) > .955 ? .10 : 0;
        d.set([c[0] + Math.cos(th) * R, c[1] + Math.sin(th) * R, -s, ...rock, vein], k); k += 7;
      }
    }
    const m = this.pool.pop() || { v: gl.createVertexArray(), b: gl.createBuffer() };
    gl.bindVertexArray(m.v); gl.bindBuffer(gl.ARRAY_BUFFER, m.b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); this.attr(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ix); gl.bindVertexArray(null);
    this.chunks.set(i, m); return m;
  }
  // ---------- frame ----------
  begin(cam, look) {
    const gl = this.gl, T = this.targets; this.cam = cam; this.look = look; this.ptN = 0; this.lights.length = 0;
    const view = M.look(cam.eye, cam.to, cam.up); this.VP = M.mul(M.persp(cam.fov, this.w / this.h, .3, 420), view); this.view = view;
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.ms); gl.viewport(0, 0, this.w, this.h); gl.clearColor(...look.fog, 1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
  }
  light(p, r, c, rank = 1) { const d = Math.hypot(...sub(p, this.cam.eye)); if (d - r < 110) this.lights.push({ p, r, c, w: rank * r / (8 + d) }); }
  setup() {
    const gl = this.gl, { u, p } = this.scene; gl.useProgram(p);
    const l = this.lights.sort((a, b) => b.w - a.w).slice(0, NL), a = new Float32Array(NL * 4), c = new Float32Array(NL * 3); l.forEach((q, i) => { a.set([...sub(q.p, this.cam.eye), q.r], i * 4); c.set(q.c, i * 3); });
    gl.uniformMatrix4fv(u.VP, false, this.VP); gl.uniform4fv(u.L, a); gl.uniform3fv(u.C, c); gl.uniform1i(u.n, l.length); gl.uniform3fv(u.eye, this.cam.eye); gl.uniform3fv(u.fog, this.look.fog); gl.uniform1f(u.dawn, this.look.dawn); gl.uniform1f(u.fade, this.look.fade); gl.uniform1f(u.flap, 0); gl.uniform1f(u.flash, 0); gl.uniform3f(u.rim, 0, 0, 0);
  }
  cave(s) {
    const gl = this.gl, { u } = this.scene, L = RINGS * STEP, a = Math.floor((s - 14) / L), b = Math.floor((s + (this.look.sky > .02 ? 340 : 125)) / L);
    for (const [i, m] of this.chunks) if (i < a || i > b) { this.chunks.delete(i); this.pool.push(m); }
    let air = false; gl.uniformMatrix4fv(u.O, false, M.at([0, 0, 0])); gl.uniform3f(u.tint, 1, 1, 1); gl.uniform1f(u.emis, 1);
    for (let i = Math.max(0, a), made = 0; i <= b; i++) { if (!this.chunks.has(i) && i > a + 9 && made++ > 1) break; const open = i * RINGS * STEP > END - 1; if (open && !air) { air = true; this.air(1); } gl.bindVertexArray(this.chunk(i).v); gl.drawElements(gl.TRIANGLES, this.ixN, gl.UNSIGNED_SHORT, 0); }
    if (air) this.air(0);
  }
  // The land outside is already in daylight while you are still in the dark.
  air(on) { const gl = this.gl, { u } = this.scene, k = this.look.sky, l = this.look; gl.uniform1f(u.dawn, on ? Math.max(l.dawn, k) : l.dawn); gl.uniform1f(u.fade, on ? .000007 : l.fade); gl.uniform3fv(u.fog, on ? [.86 * k, .55 * k, .5 * k] : l.fog); }
  draw(name, mat, tint = [1, 1, 1], emis = 0, flap = 0, flash = 0, rim = NONE) { const gl = this.gl, { u } = this.scene, m = this.mesh[name]; gl.uniformMatrix4fv(u.O, false, mat); gl.uniform3fv(u.tint, tint); gl.uniform1f(u.emis, emis); gl.uniform1f(u.flap, flap); gl.uniform1f(u.flash, flash); gl.uniform3fv(u.rim, rim); gl.bindVertexArray(m.v); gl.drawArrays(gl.TRIANGLES, 0, m.n); }
  spark(p, c, size, core = 1) { if (this.ptN >= 2600) return; this.pts.set([p[0], p[1], p[2], c[0], c[1], c[2], core, size], this.ptN++ * 8); }
  drawSky(t) { const gl = this.gl, { u, p } = this.sky; gl.useProgram(p); const v = this.view.slice(); v[12] = v[13] = v[14] = 0; const P = M.persp(this.cam.fov, this.w / this.h, .3, 420), i = new Float32Array(16); // inverse of rotation-only view-projection
    const a = P[0], b = P[5]; for (let r = 0; r < 3; r++) { i[r] = v[r * 4] / a; i[4 + r] = v[r * 4 + 1] / b; i[8 + r] = 0; i[12 + r] = -v[r * 4 + 2]; } i[15] = 1; gl.uniformMatrix4fv(u.inv, false, i); gl.uniform1f(u.dawn, this.look.sky); gl.uniform1f(u.t, t); gl.depthMask(false); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true); }
  end({ hurt = 0, t = 0, low = 0, white = 0 }) {
    const gl = this.gl, T = this.targets;
    if (this.ptN) { const { u, p } = this.spr; gl.useProgram(p); gl.uniformMatrix4fv(u.VP, false, this.VP); gl.uniform1f(u.H, this.h / Math.tan(this.cam.fov / 2)); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.bindVertexArray(this.ptV); gl.bindBuffer(gl.ARRAY_BUFFER, this.ptB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.pts.subarray(0, this.ptN * 8)); gl.drawArrays(gl.POINTS, 0, this.ptN); gl.depthMask(true); gl.disable(gl.BLEND); }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.res); gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(this.empty); gl.activeTexture(gl.TEXTURE0);
    gl.useProgram(this.blur.p); gl.uniform1i(this.blur.u.T, 0); const [a, b] = T.b; gl.viewport(0, 0, a.w, a.h);
    const pass = (src, dst, dx, dy, cut) => { gl.bindFramebuffer(gl.FRAMEBUFFER, dst); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform2f(this.blur.u.d, dx, dy); gl.uniform1f(this.blur.u.cut, cut); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    pass(T.tex, a.f, 1 / a.w, 0, .34); pass(a.t, b.f, 0, 1 / a.h, 0); pass(b.t, a.f, 2.6 / a.w, 0, 0); pass(a.t, b.f, 0, 2.6 / a.h, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.w, this.h); const { u, p } = this.fin; gl.useProgram(p); gl.uniform1i(u.T, 0); gl.uniform1i(u.B, 1); gl.bindTexture(gl.TEXTURE_2D, T.tex); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, b.t);
    gl.uniform1f(u.hurt, hurt); gl.uniform1f(u.t, t % 10); gl.uniform1f(u.low, low); gl.uniform1f(u.white, white); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); gl.bindVertexArray(null);
  }
}
