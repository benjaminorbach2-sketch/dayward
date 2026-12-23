// Synthesised sound. The cave has a slow chord; shots, crystals and creatures all play notes from it.
const ROOTS = [73.4, 82.4, 65.4, 77.8, 69.3, 98], SCALE = [0, 3, 5, 7, 10], BRIGHT = [0, 2, 4, 7, 9], CHORDS = [0, -4, 3, -2], ARPS = [[8, 7, 5, 7, 9, 7, 5, 6], [9, 7, 10, 7, 8, 5, 7, 5], [5, 5, 7, 5, 8, 7, 5, 3], [10, 9, 7, 9, 10, 7, 5, 7], [7, 5, 7, 8, 5, 3, 5, 5], [8, 7, 5, 7, 9, 7, 5, 6]];
const VITAL = new Set(['hurt', 'bossdown', 'boss', 'dead', 'zone', 'dawn', 'flare', 'low', 'bar']);
export class Sound {
  constructor(o) { this.o = o; this.zone = 0; this.last = {}; this.recent = []; }
  wake() {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    if (this.ctx && this.ctx.state !== 'running') { if (this.stuck && performance.now() - this.stuck > 1200) { try { this.ctx.close(); } catch {} this.ctx = null; this.stuck = 0; } else { this.stuck ||= performance.now(); this.ctx.resume?.().then(() => { this.stuck = 0; }, () => {}); } }
    if (!this.ctx) { this.init(new C()); this.ctx.resume?.().catch?.(() => {}); }
  }
  init(c) {
    this.ctx = c; this.beat = 0; this.last = {}; this.recent = [];
    const comp = c.createDynamicsCompressor(); comp.connect(c.destination); this.master = c.createGain(); this.master.connect(comp);
    this.fx = c.createGain(); this.fx.connect(this.master);
    const echo = c.createDelay(1), fb = c.createGain(), lp = c.createBiquadFilter(); echo.delayTime.value = .27; fb.gain.value = .42; lp.type = 'lowpass'; lp.frequency.value = 1700; const send = this.send = c.createGain(); send.gain.value = .38; send.connect(echo); echo.connect(lp).connect(fb).connect(echo); lp.connect(this.master);
    const b = c.createBuffer(1, c.sampleRate, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.noise = b;
    this.pad = c.createGain(); this.pad.gain.value = 0; this.padF = c.createBiquadFilter(); this.padF.type = 'lowpass'; this.padF.frequency.value = 260; this.padF.connect(this.pad).connect(this.master);
    this.osc = [1, 1.005, 1.5, 2.003].map((m, i) => { const o = c.createOscillator(), g = c.createGain(); o.type = i < 2 ? 'sawtooth' : 'triangle'; g.gain.value = [.3, .3, .3, .16][i]; o.connect(g).connect(this.padF); o.start(); return { o, m }; });
    const w = c.createBufferSource(), wf = this.windF = c.createBiquadFilter(), wg = this.wind = c.createGain(); w.buffer = b; w.loop = true; wf.type = 'bandpass'; wf.Q.value = .8; wf.frequency.value = 300; wg.gain.value = 0; w.connect(wf).connect(wg).connect(this.master); w.start();
    this.setZone(this.zone); this.apply();
  }
  apply() { if (this.ctx) this.master.gain.setTargetAtTime(this.o.sound ? .95 : 0, this.ctx.currentTime, .03); }
  sleep() { this.ctx?.suspend?.(); }
  root() { return ROOTS[this.zone] * 2 ** (CHORDS[Math.floor((this.n || 0) / 16) % 4] / 12); }
  tune() { for (const { o, m } of this.osc) o.frequency.setTargetAtTime(this.root() * m, this.ctx.currentTime, .5); }
  setZone(n) { this.zone = n; this.n = 0; if (this.ctx) { this.tune(); this.send.gain.setTargetAtTime(n === 4 ? 0 : .38, this.ctx.currentTime, .4); } } // the Quiet has no echo
  // Follows the flight: faster means more wind, a dying ember closes the chord down.
  fly(speed, glow, live, boss) { if (!this.ctx || this.ctx.state !== 'running') return; const t = this.ctx.currentTime, S = (p, v, k = .25) => p.setTargetAtTime(v, t, k); S(this.wind.gain, live ? .05 + speed * .0035 : .02); S(this.windF.frequency, 220 + speed * 16); S(this.pad.gain, live ? .17 + (boss ? .07 : 0) : .11); S(this.padF.frequency, this.zone === 5 ? 1500 : 170 + glow * 3.4 + (boss ? 260 : 0));
    if (live && t > (this.beat || 0)) { const gap = this.zone === 3 ? .4 : Math.max(.26, 15.5 / (speed + 6)) * (boss ? .5 : 1); this.beat = Math.max(t, this.beat || t) + gap; this.n = (this.n || 0) + 1; if (this.n % 16 === 0) this.tune(); const f = this.root() * (this.n % 8 === 5 ? 1.5 : 1), v = this.n % 4 === 1 ? .28 : .14; this.pluck(f, t, v, .22, 'triangle'); this.pluck(f * (boss ? 3 : 2), t, v * (boss ? .5 : .34), .16, boss ? 'square' : 'triangle'); if (this.n % 2 === 0 && this.zone !== 4) this.puff(t, .16, .05, 6500, 5200, 1); if (this.zone === 5 && this.n % 2) this.pluck(this.note([5, 7, 9, 12, 14, 12][this.n % 6]), t, .1, 1.1); } }
  note(k) { const s = this.zone === 5 ? BRIGHT : SCALE; return ROOTS[this.zone] * 4 * 2 ** ((s[((k % 5) + 5) % 5] + 12 * Math.floor(k / 5)) / 12); }
  pluck(f, t, v, dur = .4, type = 'sine', wet = 0) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g).connect(this.fx); if (wet) g.connect(this.send); o.start(t); o.stop(t + dur + .05); return o; }
  puff(t, v, dur, a, b, q = .8, type = 'bandpass') { const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(a, t); f.frequency.exponentialRampToValueAtTime(b, t + dur); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + dur * .12); g.gain.exponentialRampToValueAtTime(.0001, t + dur); s.connect(f).connect(g).connect(this.fx); s.start(t, Math.random() * .5); s.stop(t + dur + .05); }
  play(name, k = 0) {
    if (!this.ctx || this.ctx.state !== 'running' || !this.o.sound) return; const t = this.ctx.currentTime + .003;
    if (t - (this.last[name] ?? -1) < (name === 'scrape' ? .11 : .04)) return; this.recent = this.recent.filter(x => t - x < .1); if (this.recent.length > 5 && !VITAL.has(name)) return; this.recent.push(t); this.last[name] = t; const n = i => this.note(i);
    ({
      shot: () => { const a = ARPS[this.zone][k % 8], o = this.pluck(n(a), t, k % 4 ? .095 : .13, .16, 'triangle'); o.frequency.exponentialRampToValueAtTime(n(a - 5), t + .15); this.puff(t, .35, .09, 3200, 900); },
      flare: () => { this.puff(t, 1.2, .9, 400, 4200, .7); [3, 5, 8, 10].forEach((q, i) => this.pluck(n(q), t + i * .03, .17, 1.5, 'triangle', 1)); },
      charged: () => [7, 10, 12].forEach((q, i) => this.pluck(n(q), t + i * .07, .13, .5, 'sine', 1)),
      bar: () => { this.beat = t; this.n = Math.ceil((this.n || 0) / 4) * 4; [0, 2, 4].forEach(q => { const o = this.pluck(n(q), t, .1, .9, 'triangle', 1); o.detune.setValueAtTime(-30, t); o.detune.linearRampToValueAtTime(0, t + .2); }); },
      mote: () => this.pluck(n(4 + Math.min(k, 14)), t, .11, .45, 'sine', 1),
      line: () => [9, 11, 12, 14].forEach((q, i) => this.pluck(n(q), t + i * .06, .13, .9, 'sine', 1)),
      take: () => [0, 4, 7, 9, 12].forEach((q, i) => this.pluck(n(q), t + i * .08, .16, 1.6, 'triangle', 1)),
      ward: () => { this.puff(t, .9, .35, 2400, 500); [7, 9].forEach(q => this.pluck(n(q), t, .2, .7, 'triangle', 1)); },
      hit: () => { this.pluck(n(6), t, .12, .1, 'square'); this.puff(t, .4, .06, 2600, 1200); },
      bloom: () => [5, 7, 9].forEach((q, i) => this.pluck(n(q + k % 5), t + i * .05, .2, 1, 'sine', 1)),
      pop: () => { this.puff(t, 1.1, .3, 1800, 160, .7, 'lowpass'); this.pluck(n(2), t, .22, .3, 'triangle', 1); this.pluck(n(7 + k % 5), t + .04, .16, .5, 'sine', 1); },
      ring: () => { this.pluck(n(7 + k % 6), t, .2, .6, 'sine', 1); this.puff(t, .5, .3, 700, 3400); },
      open: () => { this.puff(t, 1.5, .6, 2400, 110, .7, 'lowpass'); [2, 5, 7, 10].forEach((q, i) => this.pluck(n(q), t + i * .06, .17, .8, 'sine', 1)); },
      hurt: () => { this.puff(t, 1.6, .4, 900, 120, .8, 'lowpass'); const o = this.pluck(210, t, .4, .35, 'sawtooth'); o.frequency.exponentialRampToValueAtTime(75, t + .33); },
      scrape: () => this.puff(t, .7, .13, 3600, 1500, 1.4),
      sing: () => { const o = this.pluck(n(4), t, .16, .8, 'sine', 1); o.frequency.linearRampToValueAtTime(n(6), t + .7); },
      spit: () => { const o = this.pluck(n(1), t, .14, .3, 'triangle'); o.frequency.exponentialRampToValueAtTime(n(-2), t + .28); },
      zone: () => [0, 2, 4, 7].forEach((q, i) => this.pluck(n(q + 2), t + i * .16, .18, 2, 'sine', 1)),
      boss: () => { this.puff(t, 1.4, 1.4, 180, 700, 1.2); [0, 1, 2].forEach(i => this.pluck(ROOTS[this.zone] * [1, 1.06, 1.5][i], t + i * .3, .32, 1.5, 'sawtooth')); },
      bossdown: () => { this.puff(t, 1.3, 1.6, 3000, 80, .7, 'lowpass'); for (let i = 0; i < 9; i++) this.pluck(n(3 + i), t + i * .09, .16, 1.3, 'sine', 1); },
      dead: () => { const o = this.pluck(n(5), t, .3, 1.8, 'triangle', 1); o.frequency.exponentialRampToValueAtTime(n(-4), t + 1.7); this.puff(t, .8, 1.4, 900, 90, .7, 'lowpass'); },
      dawn: () => [0, 2, 4, 5, 7, 9, 10, 12].forEach((q, i) => this.pluck(this.note(q), t + i * .2, .16, 3, 'sine', 1)),
      low: () => { this.pluck(n(3), t, .16, .14, 'triangle'); this.pluck(n(3), t + .19, .16, .14, 'triangle'); },
      tap: () => this.pluck(n(6), t, .13, .14),
    })[name]?.();
  }
}
