// Dayward simulation: no graphics here, so test pilots can fly it in Node.
// The cave is stored straight along s; the renderer bends it with centre(s). x and y are offsets from the centre line.
export const ZONES = [
  { name: 'Cinder Deep',  line: 'The sun went under the mountain. Carry the last ember up.', rock: [.95, .52, .30], glow: [1, .55, .18], eye: [1, .32, .12], len: 1350, R: 8.2, speed: 27 },
  { name: 'Glasswater',   line: 'Still water. Light one crystal and it runs to the next.', rock: [.34, .74, .90], glow: [.25, .85, 1], eye: [.4, .9, 1], len: 1650, R: 7.6, speed: 30 },
  { name: 'The Rootways', line: 'They follow your light. Draw them where you want them.', rock: [.48, .80, .40], glow: [.55, 1, .35], eye: [.95, 1, .3], len: 1850, R: 7.2, speed: 33 },
  { name: 'Violet Choir', line: 'They sing together, and they strike on the beat.', rock: [.70, .45, .95], glow: [.8, .4, 1], eye: [1, .35, .95], len: 2000, R: 7.0, speed: 36 },
  { name: 'The Quiet',    line: 'No echo. Nothing shows until your light touches it.', rock: [.72, .76, .88], glow: [.95, .95, 1], eye: [1, 1, 1], len: 2150, R: 7.4, speed: 39 },
];
let acc = 0; for (const z of ZONES) { z.s0 = acc; acc += z.len; }
export const END = acc, AHEAD = 125;
export const zoneAt = s => ZONES[Math.max(0, ZONES.findLastIndex(z => s >= z.s0))];
const ramp = s => { const k = Math.max(0, Math.min(1, s / 160)); return k * k * (3 - 2 * k); };
const inside = s => [ramp(s) * (Math.sin(s * .0105) * 17 + Math.sin(s * .0231 + 1.3) * 6), ramp(s) * (Math.sin(s * .0127 + .7) * 10 + Math.sin(s * .029) * 3.2)];
// Past the mouth of the cave the path straightens and climbs into open sky.
export const centre = s => {
  if (s <= END) return inside(s);
  const c = inside(END), b = inside(END - 1), d = s - END, e = 60 * (1 - Math.exp(-d / 60)), k = Math.min(1, d / 340);
  return [c[0] + (c[0] - b[0]) * e, c[1] + (c[1] - b[1]) * e + 16 * k * k * (3 - 2 * k)];
};
export const slope = s => { const a = centre(s - .5), b = centre(s + .5); return [b[0] - a[0], b[1] - a[1]]; };
export const bend = s => { const a = slope(s - 2), b = slope(s + 2); return [(b[0] - a[0]) / 4, (b[1] - a[1]) / 4]; };
// Smooth wall used for collisions; the renderer adds small facets inside this line.
export function wall(s, th) {
  const z = zoneAt(s), n = zoneAt(Math.min(END - 1, s + 40)), k = Math.max(0, (s + 40 - n.s0) / 40), R = n === z ? z.R : z.R + (n.R - z.R) * Math.min(1, k);
  return R + Math.sin(s * .031) * .9 + Math.sin(3 * th + s * .045) * .55 + Math.sin(2 * th - s * .02) * .45;
}

// How far into a zone its boss arrives. The last one gets a longer chase to the mouth of the cave.
const BOSS_AT = { 2: .6, 4: .55 };
export const BAR = 1.6; // seconds between the Choir's strikes
// Sparks: one is chosen after every zone, and each can be taken three times.
export const SPARKS = {
  twin:   { name: 'Twin Flame',   line: ['Fire two shots at once.', 'Fire three shots at once.', 'Fire four shots at once.'] },
  slow:   { name: 'Slow Burn',    line: ['Shots burn a quarter less ember.', 'Shots burn half the ember.', 'Shots burn almost nothing.'] },
  kindle: { name: 'Kindling',     line: ['Everything you light gives back more ember.', 'Even more ember from everything you light.', 'The most ember from everything you light.'] },
  ward:   { name: 'Ward',         line: ['Blocks one hit, then recharges in 14 seconds.', 'Recharges in 10 seconds.', 'Recharges in 6 seconds.'] },
  wide:   { name: 'Broad Light',  line: ['Bigger shots that light more of the cave.', 'Bigger and brighter still.', 'Shots like small suns.'] },
  magnet: { name: 'Lodestone',    line: ['Ember trails and rings pull toward you.', 'They pull from further away.', 'They come from across the tunnel.'] },
  flare:  { name: 'Flareheart',   line: ['Flares charge much faster.', 'Flares charge faster still.', 'Flares charge in moments.'] },
  seek:   { name: 'Seeking Fire', line: ['Shots curve toward what they pass.', 'Shots curve harder.', 'Shots hunt.'] },
  steady: { name: 'Steady Wings', line: ['Hits cost a quarter less ember.', 'Hits cost half the ember.', 'Hits barely hurt or slow you.'] },
};
export const DRAIN = [1.05, .5, .7]; // ember lost per second: base, per zone, per night
const HARM = 1.15;
export class World {
  constructor({ zone = 0, seed = (Math.random() * 2 ** 32) >>> 0, score = 0, night = 1, sparks = {} } = {}) {
    // Each night is quicker and crueller than the last.
    this.night = night; this.sparks = { ...sparks }; const n1 = night > 1 ? night - .7 : 0; this.hard = n1 <= 3.3 ? n1 : Math.min(4.4, 3.3 + (n1 - 3.3) * .25); this.deep = Math.min(8, n1); this.pace = 1 + Math.min(.5, n1 * .1); this.press = Math.max(.7, 1 - n1 * .06); this.tough = Math.min(4, Math.floor(n1 * .67)); this.lines = 0; this.line = {}; this.wardT = 0;
    this.q = seed >>> 0; this.zone = zone; this.s = ZONES[zone].s0 + (zone ? 6 : 0); this.x = 0; this.y = -1; this.vx = this.vy = 0; this.roll = 0;
    this.glow = 100; this.speed = ZONES[zone].speed * .6; this.boost = 0; this.t = 0; this.cool = 0; this.hurt = 0; this.safe = 1.5;
    this.score = score; this.chain = 0; this.best = 0; this.kills = 0; this.lit = 0; this.shotsFired = 0; this.shotsHit = 0; this.over = 0; this.flare = false; this.armed = false; this.bar = 0; this.lure = null;
    this.things = []; this.shots = []; this.next = this.s + 70; this.beat = 0; this.id = 1; this.state = 'fly'; this.events = []; this.boss = null; this.bossDone = zone > 2 ? { 2: 1 } : {};
  }
  has(id) { return this.sparks[id] || 0; }
  offer() { const open = Object.keys(SPARKS).filter(k => this.has(k) < 3), out = []; while (out.length < 3 && open.length) out.push(open.splice(Math.floor(this.rnd() * open.length), 1)[0]); return out; }
  take(id) { this.sparks[id] = Math.min(3, this.has(id) + 1); this.safe = Math.max(this.safe, 1.5); this.glow = Math.min(100, this.glow + 15); }
  rnd() { this.q = (this.q + 0x6d2b79f5) >>> 0; let t = this.q; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; }
  say(type, d = {}) { this.events.push({ type, ...d }); }
  add(type, s, x, y, o = {}) { const t = { id: this.id++, type, s, x, y, t: 0, hp: 1, r: 1, seed: this.rnd() * 9, ...o }; this.things.push(t); return t; }

  // ---------- what the cave throws at you ----------
  _spawn() {
    const z = zoneAt(this.next); let n = ZONES.indexOf(z); const into = (this.next - z.s0) / z.len, s = this.next, r = () => this.rnd(), R = z.R;
    if (s > END - 130) { this.next = 1e9; return; }
    const bossZone = n === 2 || n === 4;
    if (bossZone && into > BOSS_AT[n] && !this.bossDone[n]) { this.next = s + 20; return; }
    if (n < 2) n += Math.min(2, this.night - 1); else if (n === 2 && this.night > 2) n++; // later nights bring the deep zones' dangers down to the first ones
    const spot = k => { const a = r() * 6.283, d = Math.sqrt(r()) * R * k; return [Math.cos(a) * d, Math.sin(a) * d]; };
    const crystal = (ds, a = r() * 6.283) => { const w = wall(s + ds, a) - .5; this.add('crystal', s + ds, Math.cos(a) * w, Math.sin(a) * w, { a, r: 1.7 }); };
    const kinds = [
      ['rings', 1.6], ['crystals', 3], ['trail', 3], ['iris', n ? 1.7 + n * .25 : into > .55 ? 1 : 0], ['mill', n > 1 ? 1.5 : 0], ['pillars', n || into > .35 ? 2.4 + n * .5 : 0], ['shades', into > .22 || n ? 3 : 0], ['seal', n || into > .6 ? 1.5 : 0],
      ['lungers', n > 1 ? 2.4 : n ? 1 : 0], ['spitter', n > 2 ? 2 : 0], ['weave', n > 0 ? 1.6 : 0],
    ].filter(k => this.boss ? k[0] === 'crystals' || k[0] === 'trail' : k[0] !== this.lastKind); // a boss fight keeps its line of fire clear
    let pickAt = r() * kinds.reduce((a, k) => a + k[1], 0), kind = kinds[0][0];
    for (const [k, w] of kinds) { pickAt -= w; if (pickAt <= 0) { kind = k; break; } }
    if (this.beat++ < 1 && this.zone === 0) kind = 'crystals';
    this.lastKind = kind;
    let used = 34; const line = this.id, motes = (from, pts, gap = 4) => { pts.forEach(([x, y], i) => this.add('mote', from + i * gap, x, y, { r: .5, line, i, hx: x, hy: y })); this.line[line] = { n: (this.line[line]?.n || 0) + pts.length, got: 0 }; };
    if (kind === 'trail') { const a = r() * 6.283, b = (r() - .5) * .5, m = R * (.28 + r() * .22), c = 14; motes(s, Array.from({ length: c }, (_, i) => { const k = Math.sin((i + 1) / (c + 1) * 3.1416), q = a + i * b; return [Math.cos(q) * m * (.4 + k * .6), Math.sin(q) * m * (.4 + k * .6)]; })); used = c * 4 + 10; }
    if (kind === 'iris') { const m = 1 + (n > 1 && r() < .5 ? 1 : 0) + (n > 3 ? 1 : 0); let [x, y] = spot(.42); for (let i = 0; i < m; i++) { this.add('iris', s + i * 27, x, y, { r: Math.max(2.35, 2.9 - n * .08 - this.tough * .1), hp: 1e9, hx: x, hy: y, sway: n > 2 ? .9 : 0 }); if (!i || n < 3) motes(s + i * 27 - 9, [[x * .75, y * .75], [x, y], [x, y], [x, y]], 4.5); const a = r() * 6.283; x = Math.max(-3.4, Math.min(3.4, x + Math.cos(a) * 2.6)); y = Math.max(-3, Math.min(3, y + Math.sin(a) * 2.6)); } used = m * 27 + 12; }
    if (kind === 'mill') { const m = 1 + (n > 3 && r() < .5 ? 1 : 0); for (let i = 0; i < m; i++) { const a = r() * 3.14, w = (r() < .5 ? -1 : 1) * (.5 + n * .07 + this.tough * .06); for (const o of [0, 1.5708]) this.add('pillar', s + i * 34, 0, 0, { a: a + o, off: 0, r: .72, hp: 1e9, spin: w, mill: 1 }); } used = m * 34 + 14; }
    if (kind === 'rings') { let [x, y] = spot(.4); const a = r() * 6.283; for (let i = 0; i < 4; i++) { this.add('ring', s + i * 13, x, y, { r: 2.1 }); x += Math.cos(a + i) * 1.5; y += Math.sin(a + i) * 1.5; const d = Math.hypot(x, y); if (d > R * .55) { x *= R * .55 / d; y *= R * .55 / d; } } used = 56; }
    if (kind === 'crystals') { const a = r() * 6.283; for (let i = 0; i < 3 + (n > 1 ? 1 : 0); i++) crystal(i * 11, a + i * (r() < .5 ? .9 : 2.2)); used = 44; }
    if (kind === 'pillars') { const m = 1 + Math.min(3, Math.floor(r() * (n + 1.6))); let a = r() * 3.14; for (let i = 0; i < m; i++) { this.add('pillar', s + i * (20 - n), 0, 0, { a, off: (r() - .5) * R * .7, r: .95, hp: 1e9 }); a += .9 + r() * .9; } if (n && r() < .6) { const g = this.things.filter(t => t.type === 'pillar' && !t.mill && t.s >= s), way = g.map(t => { const d = t.off > 0 ? t.off - 3.1 : t.off + 3.1; return [-Math.sin(t.a) * d, Math.cos(t.a) * d, t.s]; }); for (const [x, y, q] of way) motes(q - 4, [[x, y], [x, y], [x, y]]); } used = m * (20 - n) + 18; }
    if (kind === 'shades') { for (let i = 0; i < 2 + Math.floor(r() * (1 + n * .6)); i++) { const [x, y] = spot(.62); this.add('shade', s + i * 8, x, y, { r: 1.25, hp: (n > 2 ? 2 : 1) + this.tough, hx: x, hy: y }); } used = 42; }
    if (kind === 'lungers') { for (let i = 0; i < 1 + (n > 2 && into > .4 ? 1 : 0); i++) { const [x, y] = spot(.7); this.add('lunger', s + i * 22, x, y, { r: 1.2, hp: 1, mode: 'wait' }); } used = 44; }
    if (kind === 'spitter') { const [x, y] = spot(.5); this.add('spitter', s, x, y, { r: 1.4, hp: 3, hx: x, hy: y, load: 1 }); used = 60; }
    if (kind === 'seal') { this.add('seal', s + 12, 0, 0, { r: 1.7, hp: 3 + (n > 2 ? 2 : 0), max: 3 + (n > 2 ? 2 : 0) }); crystal(2); used = 56; }
    if (kind === 'weave') { for (let i = 0; i < 4; i++) { const a = i * 1.57 + r() * .4; this.add('ring', s + i * 15, Math.cos(a) * R * .42, Math.sin(a) * R * .42, { r: 2 }); if (i % 2) this.add('shade', s + i * 15 + 6, 0, 0, { r: 1.25, hp: 1, hx: 0, hy: 0 }); } used = 74; }
    const far = this.things.reduce((m, t) => (t.type === 'pillar' || t.type === 'iris' || t.type === 'seal') && t.s > m ? t.s : m, s - 20);
    this.next += Math.max(used * (1.02 - Math.min(n, 3) * .055) * this.press, far - s + 20 * this.pace); // always time to see the next thing
  }
  _boss(n) {
    this.bossDone[n] = 1; const last = n === 4;
    this.boss = this.add('boss', this.s + 90, 0, 0, { r: 3.1, hp: Math.round(26 * (1 + this.deep * .35)), max: Math.round(26 * (1 + this.deep * .35)), gap: 90, last, load: 2.4, n });
    this.say('boss', { last });
  }

  // ---------- one tick ----------
  // input: { tx, ty } steering target offset in units, fire
  step(dt, input) {
    if (this.state === 'dead' || this.state === 'won') return;
    this.t += dt; const z = zoneAt(this.s), n = ZONES.indexOf(z);
    if (n !== this.zone) { this.zone = n; this.glow = Math.min(100, this.glow + 30); this.say('zone', { n }); }
    this.bar -= dt; this.onBeat = false; if (this.bar <= 0) { this.bar += BAR; if (n === 3) { this.onBeat = true; this.say('bar'); } }
    if (this.lure && (this.lure.t -= dt) <= 0) this.lure = null;
    if (this.boss?.last && this.s > END - 130) { const t = this.boss; t.burn = true; t.hp -= 16 * dt; if (t.hp <= 0) this._slain(t); } // daylight reaches it before you do
    const out = this.s > END;
    this.speed += (z.speed * this.pace + this.boost + (out ? 6 : 0) - this.speed) * Math.min(1, dt * 1.6);
    this.boost = Math.max(0, this.boost - dt * 5); this.s += this.speed * dt;
    this.hurt = Math.max(0, this.hurt - dt); this.safe = Math.max(0, this.safe - dt); this.cool -= dt;
    // Steering is a soft spring toward the thumb; bends in the cave push you outward.
    const b = bend(this.s), push = this.speed * this.speed * .16;
    this.vx += ((input.tx - this.x) * 46 - this.vx * 10.5 - b[0] * push) * dt; this.vy += ((input.ty - this.y) * 46 - this.vy * 10.5 - b[1] * push) * dt;
    this.x += this.vx * dt; this.y += this.vy * dt; this.roll += (Math.max(-1, Math.min(1, -this.vx * .075)) - this.roll) * Math.min(1, dt * 9);
    if (!out) {
      const th = Math.atan2(this.y, this.x), d = Math.hypot(this.x, this.y), lim = wall(this.s, th) - 1.15;
      if (d > lim) { this.x *= lim / d; this.y *= lim / d; const vn = (this.vx * this.x + this.vy * this.y) / d; if (vn > 0) { this.vx -= vn * 1.5 * this.x / d; this.vy -= vn * 1.5 * this.y / d; } if (this.safe <= 0) { this.glow -= 11 * dt; this.say('scrape'); } }
      this.glow -= (DRAIN[0] + n * DRAIN[1]) * (1 + this.hard * DRAIN[2]) * dt; this.wardT = Math.max(0, this.wardT - dt);
    } else { this.glow = Math.min(100, this.glow + 30 * dt); if (this.s > END + 420) { this.state = 'won'; this.say('won'); } }
    if (!input.fire) this.armed = this.flare; // let go, then fire: the flare is yours to time
    if (input.fire && this.cool <= 0 && !out) {
      this.cool = .17; this.glow -= 1.25 * (1 - .25 * this.has('slow')); this.shotsFired++; const flare = this.flare && this.armed; if (flare) this.flare = this.armed = false;
      { const m = flare ? 1 : 1 + this.has('twin'); for (let i = 0; i < m; i++) { let x = this.x + (i - (m - 1) / 2) * 1.15; const d = Math.hypot(x, this.y), far = wall(this.s + 4, Math.atan2(this.y, x)) - .9; if (d > far) x = Math.sign(x) * Math.sqrt(Math.max(0, far * far - this.y * this.y)); this.shots.push({ id: this.id++, x, y: this.y, s: this.s + 2.4, t: 0, life: 1.35, flare, side: i ? 1 : 0 }); } } this.say(flare ? 'flare' : 'shot');
    }
    while (this.next < this.s + AHEAD) this._spawn();
    if ((n === 2 || n === 4) && !this.bossDone[n] && (this.s - z.s0) / z.len > BOSS_AT[n] && !this.boss) this._boss(n);
    // Nothing follows you out: the first boss slips away at the end of its zone, and daylight burns up the last one.
    if (this.boss && (this.boss.last ? this.s > END - 45 : n !== this.boss.n)) this._leave();
    this._shots(dt); this._things(dt);
    if (this.glow <= 0 && this.state === 'fly') { this.glow = 0; this.state = 'dead'; this.say('dead'); }
    this.score += this.speed * dt * .5;
  }
  _gain(points, glow, t) { glow *= (1 + .25 * this.has('kindle')) * Math.max(.4, 1 - this.hard * .15); this.chain++; this.best = Math.max(this.best, this.chain); const m = 1 + Math.min(4, Math.floor(this.chain / 6)); this.score += points * m; this._feed(glow); this.say('gain', { x: t.x, y: t.y, s: t.s, points: points * m, kind: t.type }); }
  // Ember you have no room for builds into a flare: the next shot is huge, pierces, and lights the whole tunnel.
  _feed(g) { const v = this.glow + g; this.glow = Math.min(100, v); if (v > 100 && !this.flare) { this.over += v - 100; if (this.over >= 26 / (1 + .8 * this.has('flare'))) { this.over = 0; this.flare = true; this.say('charged'); } } }
  _harm(n, why) { if (this.safe > 0 || this.s > END - 20) return; if (this.has('ward') && this.wardT <= 0) { this.wardT = 18 - 4 * this.has('ward'); this.safe = 1.2; this.say('ward'); return; } this.glow -= n * HARM * (1 + this.hard * .32) * (1 - .25 * this.has('steady')); this.safe = 1.1; this.hurt = .5; this.chain = 0; this.boost = 0; this.speed *= this.has('steady') > 2 ? .92 : .7; this.say('hurt', { why }); }
  _shots(dt) {
    for (const q of this.shots) {
      q.t += dt; const s0 = q.s; q.s += (this.speed + 78) * dt;
      // A gentle pull toward whatever is almost lined up, because thumbs are not mice.
      let best = null, bd = 2.9 + this.has('seek') * 1.3;
      for (const t of this.things) if (t.hp < 1e8 && t.type !== 'ring' && t.type !== 'mote' && !t.done && t.s > q.s && t.s < q.s + 34) { const d = Math.hypot(t.x - q.x, t.y - q.y); if (d < bd + t.r * .5) { bd = d; best = t; } }
      if (best) { const k = Math.min(1, dt * (9 + 5 * this.has('seek'))); q.x += (best.x - q.x) * k; q.y += (best.y - q.y) * k; }
      this.lure = { x: q.x, y: q.y, s: q.s, t: .5 };
      for (const t of this.things) if (!t.seen && Math.abs(t.s - q.s) < 7) t.seen = true;
      for (const t of this.things) {
        if (q.flare && q.struck?.has(t.id)) continue;
        if (t.done || t.dead || t.type === 'ring' || t.type === 'mote' || t.s < s0 - t.r || t.s > q.s + t.r * .6) continue;
        if (t.type === 'iris') { if (Math.hypot(t.x - q.x, t.y - q.y) > t.r && t.s >= s0) { q.t = 9; this.say('spark', { x: q.x, y: q.y, s: t.s - 1 }); } continue; }
        if (t.type === 'pillar') { if (this._pillarGap(t, q.x, q.y) < t.r) { q.t = 9; this.say('spark', { x: q.x, y: q.y, s: t.s - 1 }); } continue; }
        if (Math.hypot(t.x - q.x, t.y - q.y) > t.r + (q.flare ? 2.6 : .55 + .4 * this.has('wide'))) { if (t.type === 'seal') { q.t = 9; this.say('spark', { x: q.x, y: q.y, s: t.s - 1 }); } continue; }
        if (q.flare) (q.struck ||= new Set()).add(t.id); else q.t = 9;
        this.shotsHit++; t.hp -= q.flare ? 5 : 1; t.flash = .16; this.say('hit', { x: q.x, y: q.y, s: t.s }); if (t.type === 'boss') this._feed(1.4 / (1 + this.has('twin'))); // a good hit pays for itself
        if (t.hp <= 0) this._slain(t);
        if (q.flare) continue;
        break;
      }
      const w = wall(q.s, Math.atan2(q.y, q.x)); if (q.t < 9 && Math.hypot(q.x, q.y) > w) { q.t = 9; this.say('spark', { x: q.x, y: q.y, s: q.s }); }
    }
    this.shots = this.shots.filter(q => q.t < q.life);
  }
  _leave() {
    const t = this.boss; this.boss = null; t.dead = true; for (const o of this.things) if (o.type === 'orb') o.dead = true;
    if (t.last) { this.score += 500; this.say('bossdown', { x: t.x, y: t.y, s: t.s, last: true, dawn: true }); } else this.say('fled', { x: t.x, y: t.y, s: t.s });
  }
  _pillarGap(t, x, y) { return Math.abs(-Math.sin(t.a) * x + Math.cos(t.a) * y - t.off); }
  _slain(t) {
    if (t.type === 'crystal') { t.done = true; t.lit = 1; this.lit++; this._gain(50, t.fuse !== undefined ? 2 : 4.5, t);
      if (this.zone === 1) for (const o of this.things) if (o.type === 'crystal' && !o.done && o.fuse === undefined && o.s > t.s - 4 && o.s - t.s < 34) o.fuse = Math.max(.08, (o.s - t.s) / 70); this.say('bloom', { x: t.x, y: t.y, s: t.s }); return; }
    t.dead = true;
    if (t.type === 'orb') { this._gain(20, 2, t); this.say('pop', { x: t.x, y: t.y, s: t.s, small: 1 }); return; }
    if (t.type === 'seal') { this._gain(150, 10, t); this.boost = 9; this.say('open', { x: 0, y: 0, s: t.s }); return; }
    if (t.type === 'boss') { this.boss = null; this._gain(1500, 50, t); this.next = Math.max(this.next === 1e9 ? 0 : this.next, this.s + 90); for (const o of this.things) if (o.type === 'orb') o.dead = true; this.say('bossdown', { x: t.x, y: t.y, s: t.s, last: t.last }); return; }
    this.kills++; this._gain({ shade: 100, lunger: 150, spitter: 220 }[t.type], { shade: 5, lunger: 6, spitter: 10 }[t.type], t); this.say('pop', { x: t.x, y: t.y, s: t.s });
  }
  _orb(t, vx = 0, vy = 0) { this.add('orb', t.s - 1, t.x, t.y, { r: .7, v: 15 + this.zone * 2.5, vx, vy }); this.say('spit', { x: t.x, y: t.y, s: t.s }); }
  _things(dt) {
    for (const t of this.things) {
      t.t += dt; t.flash = Math.max(0, (t.flash || 0) - dt); const ds = t.s - this.s;
      if (t.type === 'shade') { t.x = t.hx + Math.sin(t.t * 1.5 + t.seed) * 1.5; t.y = t.hy + Math.cos(t.t * 1.2 + t.seed * 2) * 1.2;
        if (this.zone === 2 && this.lure && ds > 7 && ds < 64) { const k = Math.min(1, dt * 1.5); t.hx += (this.lure.x - t.hx) * k; t.hy += (this.lure.y - t.hy) * k; t.drawn = .4; } t.drawn = Math.max(0, (t.drawn || 0) - dt); }
      if (t.spin) t.a += t.spin * dt;
      if (t.sway) { t.x = t.hx + Math.sin(t.t * .9 + t.seed) * t.sway; t.y = t.hy + Math.cos(t.t * .7 + t.seed) * t.sway * .7; }
      if (t.type === 'mote' || t.type === 'ring') { const m = this.has('magnet'); if (m && ds > 0 && ds < 16) { const k = Math.min(1, dt * (1.5 + m * 1.8)); t.x += (this.x - t.x) * k; t.y += (this.y - t.y) * k; } }
      if (t.type === 'crystal' && t.fuse !== undefined && !t.done && (t.fuse -= dt) <= 0) this._slain(t);
      if (t.type === 'lunger') {
        if (t.mode === 'wait' && ds < 52) { t.mode = 'aim'; t.at = t.t; this.say('sing', { x: t.x, y: t.y, s: t.s }); }
        else if (t.mode === 'aim') { t.s += this.speed * dt * .55; if (this.zone === 3 ? (this.onBeat && t.t - t.at > .5) || ds < 13 : t.t - t.at > .75) { t.mode = 'dive'; const T = Math.max(.35, ds / 42); t.vx = (this.x - t.x) / T; t.vy = (this.y - t.y) / T; } }
        else if (t.mode === 'dive') { t.s += (this.speed - 42) * dt; t.x += t.vx * dt; t.y += t.vy * dt; }
      }
      if (t.type === 'spitter') {
        if (ds < 42 && !t.gone) { t.s += this.speed * dt; t.stay = (t.stay || 0) + dt; t.load -= dt; if (this.zone === 3 ? this.onBeat && t.load < .9 : t.load < 0) { t.load = 1.7; this._orb(t); } if (t.stay > 9) t.gone = true; }
        t.x = t.hx + Math.sin(t.t * .9 + t.seed) * 2.6; t.y = t.hy + Math.sin(t.t * 1.3) * 1.6;
      }
      if (t.type === 'boss') {
        t.gap += (33 - t.gap) * Math.min(1, dt * .9); t.s = this.s + t.gap; const rage = 1 - t.hp / t.max, w = .75 + rage * .55;
        t.ph = (t.ph || 0) + w * dt; t.x = Math.sin(t.ph) * 3.7; t.y = Math.sin(t.ph * 1.7 + 1) * 2.5; t.load -= dt;
        if (t.load < 0 && t.gap < 40) { t.volley = (t.volley || 0) + 1; const fan = t.volley % 3 === 0; if (fan) { const m = t.last ? 8 : 6; for (let i = 0; i < m; i++) this._orb(t, Math.cos(i * 6.283 / m + t.t) * 2.5, Math.sin(i * 6.283 / m + t.t) * 2.5); } else this._orb(t); t.load = (t.last ? 1.4 : 1.55) - rage * .5 + (fan ? .8 : 0); }
      }
      if (t.type === 'orb') { t.s += (this.speed - t.v - 12) * dt; if (!t.vx && !t.vy) { const k = Math.min(1, dt * 1.1); t.x += (this.x - t.x) * k; t.y += (this.y - t.y) * k; } else { t.x += t.vx * dt; t.y += t.vy * dt; } }
      if (t.done || t.dead) continue;
      const near = t.s - this.s, prev = t.prev ?? near; t.prev = near;
      if (near < .9 && prev > -1.2) {
        const d = Math.hypot(t.x - this.x, t.y - this.y);
        if (t.type === 'ring') { if (near <= 0) { t.done = true; if (d < t.r + .5) { t.dead = true; this.boost = Math.min(14, this.boost + 5); this._gain(40, 2, t); this.say('ring', { x: t.x, y: t.y, s: t.s }); } } }
        else if (t.type === 'mote') { if (near <= .4) { t.done = true; if (d < 1.45) { t.dead = true; const l = this.line[t.line]; l.got++; this._feed(.4 * (1 + .25 * this.has('kindle'))); this.score += 15; this.say('mote', { x: t.x, y: t.y, s: t.s, i: l.got }); if (l.got === l.n && l.n > 5) { this.lines++; this._gain(200, 2.5, t); this.say('line', { x: t.x, y: t.y, s: t.s }); } } } }
        else if (t.type === 'iris') { if (near <= .3) { t.done = true; if (d > t.r - .45) this._harm(19 + this.zone * 2, 'iris'); else { this.score += 60; this.say('through', { x: t.x, y: t.y, s: t.s }); } } }
        else if (t.type === 'pillar') { if (Math.abs(near) < t.r + .5 && this._pillarGap(t, this.x, this.y) < t.r + .55) { t.done = true; this._harm(20 + this.zone * 2, 'pillar'); } }
        else if (t.type === 'seal') { if (near < .5) { t.dead = true; this._harm(28, 'seal'); this.say('open', { x: 0, y: 0, s: t.s }); } }
        else if (t.type !== 'crystal' && d < t.r + .75) { t.dead = true; this._harm((t.type === 'orb' ? 13 : 18) + this.zone * 2, t.type); this.say('pop', { x: t.x, y: t.y, s: t.s, small: 1 }); }
      }
    }
    this.things = this.things.filter(t => !t.dead && t.s > this.s - 14);
  }
}
