import { World, ZONES, END, centre, slope, wall, zoneAt } from './world.js';
import { Gfx, M, place, hash } from './gfx.js';
import { Sound } from './audio.js';
const $ = s => document.querySelector(s), cv = $('#cv'), fireBtn = $('#fire');
const store = { zone: 0, best: 0, wins: 0, sound: true, taught: false, gate: false, rock: false, flare: false, run: [0, 0, 0, 0, 0] } /* run: score, crystals, shades, relights, best chain at the last checkpoint */;
try { const d = JSON.parse(localStorage.getItem('dayward.v1') || '{}'); for (const k in store) if (typeof d[k] === typeof store[k]) store[k] = d[k]; store.run = [0, 1, 2, 3, 4].map(i => Math.max(0, store.run?.[i] | 0)); store.zone = Math.max(0, Math.min(ZONES.length - 1, store.zone | 0)); } catch {}
const keep = () => { try { localStorage.setItem('dayward.v1', JSON.stringify(store)); } catch {} };
const sound = new Sound(store), calm = matchMedia('(prefers-reduced-motion: reduce)');
let gfx; try { gfx = new Gfx(cv); } catch (e) { $('#title').innerHTML = `<h1>Dayward</h1><p>${e.message}</p>`; throw e; }

// ---------- state ----------
let mode = 'title', world = new World({ zone: 0, seed: 11 }), clock = 0, last = 0, acc = 0, slow = 1, shake = 0, white = 0, lesson = 0, lowBeep = 0, endAt = 0;
let souls = [], freed0 = 0;
const freed = () => freed0 + world.kills;
let bits = [], flashes = [], trail = [], tags = [], cam = null, W = 1, H = 1;
const input = { tx: 0, ty: 0, fire: false }, held = { steer: null, canvas: new Map(), fire: new Set(), tap: 0, keys: new Set() };
const lerp = (a, b, k) => a + (b - a) * k, smooth = k => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };

function launch(zone) {
  mode = 'fly'; const had = zone && zone === store.zone ? store.run : [0, 0, 0, 0, 0]; freed0 = had[2]; souls = []; world = new World({ zone, score: had[0] }); world.lit = had[1]; world.best = had[4]; acc = 0; slow = 1; white = 0; bits = []; flashes = []; trail = []; tags = []; cam = null; endAt = 0; lowBeep = 0;
  input.tx = 0; input.ty = -1; tipT = 0; $('#tags').innerHTML = '';
  calmDown(); $('#hud').classList.remove('dawn'); show(null); $('#hud').hidden = false; if (!gfx.locked && gfx.scale < 1) { gfx.scale = Math.min(1, gfx.scale / .82); pace = null; gfx.size(W, H); } sound.setZone(zone); title(zone); lesson = store.taught || zone ? 9 : 0; hint('');
}
function calmDown() { held.steer = null; held.fire.clear(); held.canvas.clear(); held.tap = 0; fireBtn.classList.remove('on'); }
function show(id) { for (const x of ['title', 'over', 'won', 'paused']) $('#' + x).hidden = x !== id; $('#hud').classList.toggle('held', id === 'paused'); if (id) { $('#hud').hidden = id !== 'paused'; const p = $('#' + id); p.tabIndex = -1; p.focus({ preventScroll: true }); } }
let cardT = 0;
function title(n) { const c = $('#card'); c.innerHTML = `<b>${ZONES[n].name}</b><span>${ZONES[n].line}</span>`; c.classList.remove('on'); void c.offsetWidth; c.classList.add('on'); clearTimeout(cardT); cardT = setTimeout(() => c.classList.remove('on'), 4600); }
let tipT = 0; // a tip outranks the lessons for a few seconds
function tip(t, secs) { hint(t); tipT = secs; }
function hint(t) { const h = $('#hint'); h.textContent = t; h.classList.toggle('on', !!t); }
function pause() { if (mode !== 'fly') return; mode = 'paused'; calmDown(); $('#quit').textContent = 'Leave the climb'; openAt = performance.now(); show('paused'); sound.sleep(); }
function resume() { if (mode !== 'paused' || gfx.gl.isContextLost()) return; mode = 'fly'; show(null); sound.wake(); sound.ctx?.resume?.(); last = performance.now(); }
const fmt = n => Math.round(n).toLocaleString('en-US');

// ---------- events from the simulation ----------
const at3 = e => place(e.s, e.x, e.y);
function burst(p, c, n, v, size = .5, life = .7) { if (bits.length > 700) return; for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, b = Math.acos(Math.random() * 2 - 1), k = v * (.3 + Math.random()); bits.push({ p: [...p], v: [Math.cos(a) * Math.sin(b) * k, Math.cos(b) * k, Math.sin(a) * Math.sin(b) * k - world.speed * .5], c, z: size * (.5 + Math.random()), t: 0, life: life * (.5 + Math.random()) }); } }
const flash = (p, r, c, life) => flashes.push({ p, r, c, t: 0, life });
const bump = n => { if (!calm.matches) shake = Math.max(shake, n); };
const buzz = n => { try { navigator.vibrate?.(n); } catch {} };
function handle(e) {
  const z = ZONES[world.zone], warm = [1, .62, .28];
  if (mode === 'title' && !['bloom', 'spark', 'hit', 'pop', 'ring', 'open'].includes(e.type)) return;
  const live = mode === 'fly', play = (...a) => live && sound.play(...a);
  switch (e.type) {
    case 'shot': play('shot', world.shotsFired); break;
    case 'flare': play('flare'); bump(.3); flash(place(world.s + 8, world.x, world.y), 46, [1.8, 1.4, .9], .9); break;
    case 'charged': play('charged'); if (live && !store.flare) { store.flare = true; keep(); tip('Full ember! Let go, then fire a flare.', 3.6); } break;
    case 'bar': play('bar'); flash(place(world.s + 30), 44, z.glow.map(a => a * .55), .9); break;
    case 'spark': burst(at3(e), warm, 6, 7, .3, .4); flash(at3(e), 11, [1, .7, .4], .22); break;
    case 'hit': play('hit'); burst(at3(e), [1, .85, .6], 7, 10, .35, .4); flash(at3(e), 14, [1.2, .9, .6], .2); break;
    case 'bloom': play('bloom', world.lit); burst(at3(e), z.glow, 22, 11, .55, 1); flash(at3(e), 30, z.glow.map(a => a * 2), .6); break;
    case 'pop': if (!e.small) souls.push({ p: at3(e), x: e.x, t: 0, id: Math.random() * 9 }); play('pop', world.chain); burst(at3(e), e.small ? z.eye : [1, .8, .5], e.small ? 9 : 26, 14, .6, .8); flash(at3(e), e.small ? 12 : 26, z.eye.map(a => a * 1.6), .4); break;
    case 'ring': play('ring', world.chain); burst(at3(e), z.glow, 16, 9, .4, .6); flash(at3(e), 22, z.glow, .5); break;
    case 'open': if (live && world.hurt < .4 && !store.gate) { store.gate = true; keep(); if (tipT > 0) { tipT = 0; hint(''); } } play('open'); burst(at3(e), z.rock, 46, 22, .7, 1.1); flash(at3(e), 34, [1.6, 1.2, .8], .6); bump(.5); break;
    case 'spit': play('spit'); break;
    case 'sing': play('sing'); flash(at3(e), 13, z.eye, .8); break;
    case 'scrape': play('scrape'); bump(.12); burst(place(world.s, world.x * 1.12, world.y * 1.12), warm, 2, 8, .3, .35); break;
    case 'hurt': play('hurt'); bump(.9); buzz(40); burst(place(world.s, world.x, world.y), warm, 24, 13, .5, .7); break;
    case 'zone': store.zone = e.n; store.run = [Math.round(world.score), world.lit, freed(), store.run[3], world.best]; keep(); sound.setZone(e.n); play('zone'); title(e.n); flash(place(world.s + 20), 60, ZONES[e.n].glow.map(a => a * 1.5), 1.6); break;
    case 'boss': play('boss'); bump(.5); $('#card').classList.remove('on'); $('#bossName').textContent = e.last ? 'The Night Itself' : 'The Lantern Eater'; break;
    case 'bossdown': play('bossdown'); slow = .25; bump(1.4); buzz([40, 60, 80]); for (let i = 0; i < 4; i++) burst(at3(e), i % 2 ? [1, .8, .5] : z.glow, 50, 14 + i * 9, .9, 1.7); flash(at3(e), 70, [1.2, .95, .65], 1.8); souls.push({ p: at3(e), t: 0, id: 2, big: 4.6 }); break;
    case 'fled': play('zone'); flash(at3(e), 40, z.eye, 1); break;
    case 'gain': if (live && e.points >= 40) tag(e); break;
    case 'dead': play('dead'); slow = .3; mode = 'dying'; endAt = clock + 1.7; buzz(120); break;
    case 'won': finish(); break;
  }
}
function tag(e) { tags.push({ p: at3(e), t: 0, el: null, text: '+' + fmt(e.points) }); if (tags.length > 6) tags.shift().el?.remove(); }
function saveScore() { const best = world.score > store.best; store.best = Math.max(store.best, Math.round(world.score)); keep(); return best; }
function stats() { const w = world; return `<div class="stats"><div><b>${fmt(w.score)}</b><span>score</span></div><div><b>${w.lit}</b><span>crystals</span></div><div><b>${freed()}</b><span>freed</span></div><div><b>${w.best}</b><span>best chain</span></div></div>`; }
function over() {
  mode = 'over'; if (world.zone) store.run[3]++; const best = saveScore(), z = world.zone, k = Math.round(100 * world.s / END);
  $('#overBody').innerHTML = `<h2>The ember went out</h2><p>${ZONES[z].name}, ${k}% of the way to daylight${best ? '. Your best score yet' : ''}.</p>${stats()}`;
  $('#again').textContent = z ? `Relight in ${ZONES[z].name}` : 'Relight the ember'; $('#again').onclick = () => { if (ready()) launch(z); }; $('#restart').hidden = !z; show('over'); openAt = performance.now();
}
function newClimb() { store.zone = 0; store.run = [0, 0, 0, 0, 0]; keep(); }
function finish() { store.wins++; const best = saveScore(), relit = store.run[3]; newClimb(); mode = 'won'; $('#wonBody').innerHTML = `<h2>Daylight</h2><p>You carried it all the way up. ${freed() ? `${freed()} ${freed() === 1 ? 'shade' : 'shades'} you lit ${freed() === 1 ? 'is' : 'are'} flying home with you.` : 'You flew it alone. Any shade you hit turns to light and follows you out.'}</p>${stats()}<p class="dim">${relit ? `You relit the ember ${relit === 1 ? 'once' : relit + ' times'}. Next time, try it in one breath.` : best ? 'Your best climb yet.' : `Your best is ${fmt(store.best)}.`}</p>`; show('won'); openAt = performance.now(); }
let openAt = 0; const ready = () => performance.now() - openAt > 450;

// ---------- teaching, one line at a time ----------
function teach(dt) {
  if (tipT > 0) { tipT -= dt; if (tipT <= 0) hint(''); return; }
  if (!store.gate && world.things.some(t => t.type === 'seal' && t.s - world.s < 85 && t.s > world.s)) return tip('A gate. Shoot its bright heart to open it.', 3.4);
  if (!store.rock && world.things.some(t => t.type === 'pillar' && t.s - world.s < 75 && t.s > world.s)) { store.rock = true; keep(); return tip('Rock ahead. Shoot to see it, then steer around.', 3.4); }
  if (lesson >= 9) return;
  lessonT += dt;
  if (lesson === 0) { hint('Drag anywhere to steer.'); if (moved > 60 && lessonT > 1.5) next(); }
  else if (lesson === 1) { hint('Hold the ember button to fire. Your shots light the way.'); if (world.shotsFired > 5) next(); }
  else if (lesson === 2) { hint('Every shot burns a little ember. Hit crystals to win it back.'); if (lessonT > 3.8 && world.lit > 0 || lessonT > 11) next(); }
  else if (lesson === 3) { hint('Fly through rings for speed and a little ember.'); if (lessonT > 4.5) { lesson = 9; store.taught = true; keep(); hint(''); } }
}
let lessonT = 0, moved = 0; const next = () => { lesson++; lessonT = 0; };

// ---------- frame ----------
let frames = 0, span = 0, pace = null, stale = false;
function frame(ts) {
  requestAnimationFrame(frame);
  const real = Math.min(.05, (ts - last) / 1000 || .016); last = ts;
  if (mode === 'paused') { if (stale) { stale = false; render(0, 0); } return; }
  if (document.hidden) return;
  // If the phone cannot keep up, trade sharpness for smoothness.
  // If that buys nothing (low power mode caps the frame rate), give the sharpness back and leave it alone.
  if (mode === 'fly' && !gfx.locked) { span += real; if (++frames >= 75) { const avg = span / frames; frames = span = 0; if (pace && avg > pace * .93) { gfx.scale = Math.min(1, gfx.scale / .82); gfx.locked = true; pace = null; gfx.size(W, H); } else if (avg > .0215 && gfx.scale > .6) { pace = avg; gfx.scale *= .82; gfx.size(W, H); } else pace = null; } }
  slow = lerp(slow, mode === 'dying' ? .3 : 1, Math.min(1, real * 1.6)); const dt = real * slow; clock += real;
  if (mode === 'title' || mode === 'over') demo();
  else { const k = held.keys, v = 13 * real; if (k.has('ArrowLeft') || k.has('a')) input.tx -= v; if (k.has('ArrowRight') || k.has('d')) input.tx += v; if (k.has('ArrowUp') || k.has('w')) input.ty += v; if (k.has('ArrowDown') || k.has('s')) input.ty -= v; clampAim(); held.tap -= real; input.fire = held.fire.size > 0 || held.tap > 0 || k.has(' '); }
  if (mode !== 'over' && mode !== 'dying') { acc += dt; while (acc >= 1 / 60) { acc -= 1 / 60; remember(); world.step(1 / 60, input); const ev = world.events; world.events = []; ev.forEach(handle); if (mode === 'dying' || mode === 'won') { acc = 0; break; } } }
  if (mode === 'won') { world.s += world.speed * dt; world.t += dt; }
  if (mode === 'dying') { world.s += world.speed * .4 * dt; world.speed *= 1 - dt * .6; world.shots = world.shots.filter(q => (q.s += 90 * dt, (q.t += dt) < 1.35)); }
  if (mode === 'dying' && clock > endAt) over();
  if (mode === 'title' && world.s > ZONES[1].s0 + 400) world = new World({ zone: 0, seed: (clock * 1000) | 0 });
  if (mode === 'fly') { teach(real); if (world.s > END && world.zone !== 5) { world.zone = 5; world.zone = 4; if (sound.zone !== 5) { sound.setZone(5); sound.play('dawn'); $('#hud').classList.add('dawn'); hint(''); } } if (world.glow < 25 && clock > lowBeep) { lowBeep = clock + 1.1; sound.play('low'); } }
  sound.fly(world.speed, world.glow, mode === 'fly' || mode === 'won', !!world.boss);
  // The simulation ticks at 60 a second whatever the screen does, so draw in between ticks.
  const mid = mode === 'fly' || mode === 'title' ? blend(acc * 60) : null; render(dt, real); hud(); mid?.forEach(([o, s, x, y, r]) => { o.s = s; o.x = x; o.y = y; if (r !== undefined) o.roll = r; });
}
const movers = () => [world, ...world.things, ...world.shots];
function remember() { for (const o of movers()) { o.ps = o.s; o.px = o.x; o.py = o.y; o.pr = o.roll; } }
function blend(k) { const b = []; for (const o of movers()) if (o.ps !== undefined && Math.abs(o.s - o.ps) < 6) { b.push([o, o.s, o.x, o.y, o.roll]); o.s = lerp(o.ps, o.s, k); o.x = lerp(o.px, o.x, k); o.y = lerp(o.py, o.y, k); if (o.roll !== undefined) o.roll = lerp(o.pr, o.roll, k); } return b; }
function demo() { world.glow = 100; world.safe = 1; const w = world, goal = w.things.find(t => t.s > w.s + 9 && t.s < w.s + 60 && t.hp < 1e8 && t.type !== 'ring' && !t.done); input.tx = goal ? goal.x * .8 : Math.sin(clock * .6) * 2.4; input.ty = goal ? goal.y * .8 : Math.cos(clock * .43) * 1.8; input.fire = goal ? Math.hypot(goal.x - w.x, goal.y - w.y) < 3 : Math.sin(clock * 1.3) > .7; }
function clampAim() { if (world.s >= END) { input.tx = Math.max(-9, Math.min(9, input.tx)); input.ty = Math.max(-4, Math.min(7, input.ty)); return; } const d = Math.hypot(input.tx, input.ty), m = wall(world.s + 4, Math.atan2(input.ty, input.tx)) - 1.42; if (d > m) { input.tx *= m / d; input.ty *= m / d; } }

const EMBER = [1, .58, .22];
function render(dt, real) {
  const w = world, z = ZONES[w.zone], g = w.glow / 100, dawn = smooth((w.s - (END - 45)) / 190), sky = smooth((w.s - (END - 190)) / 150), out = mode === 'dying' ? Math.max(0, (endAt - clock) / 1.7) : mode === 'over' ? 0 : 1;
  // camera
  const cs = w.s - 6.6, lim = Math.min(8, wall(cs, Math.atan2(w.y, w.x)) - 1.3); let ex = w.x * .8, ey = w.y * .74 + 1.55; const ed = Math.hypot(ex, ey); if (ed > lim && w.s < END) { ex *= lim / ed; ey *= lim / ed; }
  const aim = [w.x * .5, w.y * .5 + .25], want = [ex, ey, ...aim]; cam = cam ? cam.map((a, i) => lerp(a, want[i], Math.min(1, real * 11))) : want;
  shake *= Math.exp(-real * 5); const j = () => (Math.random() - .5) * shake, eye = place(cs, cam[0] + j(), cam[1] + j()), to = place(w.s + 15, cam[2], cam[3]), tall = W < H;
  const fov = (tall ? 1.32 : 1.02) + Math.min(.2, w.boost * .013) + dawn * .08;
  gfx.begin({ eye, to, up: [Math.sin(w.roll * .28), Math.cos(w.roll * .28), 0], fov }, { fog: [lerp(.003, .86, dawn), lerp(.004, .55, dawn), lerp(.011, .5, dawn)], dawn, sky, fade: lerp(.00017, .000007, dawn) });
  const ship = place(w.s, w.x, w.y), flick = 1 + Math.sin(clock * 23) * .05 + Math.sin(clock * 37) * .04;
  // lights
  // The ember is small. Rock right beside it glows; everything further needs a shot. Each zone tints the spill.
  const own = EMBER.map((a, i) => (a * .62 + z.glow[i] * .3) * (.3 + g * .75) * flick * out);
  gfx.light([ship[0], ship[1] + .5, ship[2] - 2.6], (8 + g * 13) * (.3 + out * .7), own, 9);
  if (w.s < END) gfx.light(place(w.s + 34, 0, 0), 30, z.glow.map(a => a * .13 * out), .8);
  // Shots carry the colour of the zone, so each place keeps its own palette when lit.
  const beam = [1.5, 1.05, .62].map((a, i) => a * .45 + z.glow[i] * .85);
  for (const q of w.shots) gfx.light(place(q.s, q.x, q.y), q.flare ? 52 : 21, q.flare ? beam.map(a => a * 1.7) : beam, q.flare ? 5 : 1.3);
  for (const o of souls) gfx.light(o.p, 12, [1, .95, .8].map(a => a * Math.max(0, 1 - o.t / 1.6)), .9);
  for (const f of flashes) { const k = 1 - f.t / f.life; gfx.light(f.p, f.r, f.c.map(a => a * k), 1.5); }
  for (const t of w.things) { if (t.type === 'crystal' && t.done) gfx.light(place(t.s, t.x * .8, t.y * .8), 21, z.glow.map(a => a * (w.zone === 4 ? .75 : 1.2) * (.35 + .65 * smooth((t.s - w.s + 2) / 14))), 1); else if (t.type === 'orb') gfx.light(place(t.s, t.x, t.y), 7, z.eye, .5); else if (t.type === 'seal' && !t.dead) gfx.light(place(t.s - 2, 0, 0), 10, [1, .8, .5], .6); else if (t.type === 'boss') gfx.light(place(t.s + 5, t.x, t.y + 1.5), 19, z.eye.map(a => a * (t.burn ? 2.5 : 1.1)), 1.8); }
  if (sky > 0 && w.s < END) gfx.light(place(END - 3), 75, [2.2 * sky, 1.4 * sky, .9 * sky], 8);
  gfx.setup(); gfx.cave(w.s);
  // the carrier
  const sl = slope(w.s), yaw = -Math.atan(sl[0] + w.vx * .022), pitch = Math.atan(sl[1] + w.vy * .02), blink = w.safe > 0 && w.hurt <= 0 && mode === 'fly' && w.t > 2 ? .15 : 0, sm = M.at(ship, yaw, pitch, w.roll, .7);
  if (out > 0) { gfx.draw('ship', sm, [1, 1, 1], .35 + g * .7, 0, Math.sin(clock * 30) > .3 ? blink : 0); gfx.draw('ember', M.at([ship[0] - Math.sin(w.roll) * .14, ship[1] + Math.cos(w.roll) * .14, ship[2] + .5], clock * 1.7, 0, w.roll, .7 * (.6 + g * .45)), [1, .8, .55], (.35 + g * .75) * flick * out); }
  // everything in the cave
  for (const t of w.things) {
    const d = t.s - w.s; if (t.dead || d > 118 || d < (t.type === 'pillar' ? -.8 : -10)) continue; t.show = lerp(t.show ?? (w.zone === 4 ? 0 : 1), w.zone !== 4 || t.seen || d < 15 ? 1 : .05, Math.min(1, real * 9)); const p = place(t.s, t.x, t.y), fl = t.flash ? .55 : 0, big = 1 + (t.flash ? .08 : 0);
    if (t.type === 'crystal') { const on = t.done ? 1.25 : (.16 + .07 * Math.sin(clock * 3 + t.seed)) * t.show; gfx.draw('crystal', M.at(p, 0, 0, t.a + Math.PI / 2, t.done ? 1.25 : 1.05), z.glow, on, 0, fl); if (!t.done) gfx.spark(place(t.s - .5, t.x * .9, t.y * .9), z.glow.map(a => a * .3 * t.show), 1.3, .5); else gfx.spark(place(t.s, t.x * .86, t.y * .86), z.glow.map(a => a * .5), 4.5, 0); }
    else if (t.type === 'pillar') { const [x, y] = [-Math.sin(t.a) * t.off, Math.cos(t.a) * t.off]; gfx.draw('pillar', M.at(place(t.s, x, y), 0, 0, t.a, 1), z.rock.map(a => a * .8 + .12), 0, 0, 0, [.34, .2, .1].map((a, i) => (a + z.glow[i] * .12) * smooth((40 - d) / 18))); }
    else if (t.type === 'ring') { if (!t.done) gfx.draw('torus', M.at(p, 0, 0, clock * .7, t.r + Math.sin(clock * 4 + t.seed) * .06), z.glow, 1.1 * t.show); }
    else if (t.type === 'seal') { gfx.draw('seal', M.at(place(t.s), 0, 0, Math.sin(t.t * .4) * .2, 1), z.rock.map(a => a * .8 + .1), .5); gfx.draw('gem', M.at(place(t.s + 0), clock, 0, 0, 1.05 * big * (.75 + .25 * t.hp / t.max)), [1, .74, .4], .8 + Math.sin(clock * 5) * .2, 0, fl); gfx.spark(place(t.s - 1), [.7, .45, .2], 5, .3); }
    else if (t.type === 'orb') { gfx.draw('dark', M.at(p, clock * 3, clock * 2, 0, 1), [1, 1, 1]); gfx.spark(p, z.eye.map(a => a * .85), 2.6, .7); }
    else {
      const rim = z.eye.map(a => a * .8 * Math.min(1, Math.max(0, 1.5 - d / 60)) * (t.drawn ? 1.7 : 1)), face = Math.atan2(w.x - t.x, d + 6) * .8, eyes = (o, y, zf, size, k = 1) => { for (const s of [-1, 1]) gfx.spark([p[0] + s * o, p[1] + y, p[2] + zf], z.eye.map(a => a * k), size, 1); };
      if (t.type === 'shade') { const m = M.at(p, face, 0, Math.sin(t.t * 1.5 + t.seed) * .25, .95 * big); gfx.draw('body', m, [1, 1, 1], 0, 0, fl, rim); gfx.draw('wings', m, [1, 1, 1].map((a, i) => .75 + z.eye[i] * .3), .8, t.t * 9 + t.seed, fl, rim); eyes(.19, .14, 1.1, .62); }
      if (t.type === 'lunger') { const hot = t.mode === 'aim' ? 1.25 + Math.sin(clock * 26) * .3 : t.mode === 'dive' ? 1 : .8; gfx.draw('eel', M.at(p, face, Math.atan2(t.y - w.y, d + 8) * .6, Math.sin(t.t * 5) * .2, 1.05 * big), [1, 1, 1], .6, 0, fl, rim.map(a => a * (t.mode === 'aim' ? 1.8 : 1.2))); eyes(.24, .16, 1.75, .7 * hot, Math.min(1.2, hot)); }
      if (t.type === 'spitter') { gfx.draw('jelly', M.at(p, clock * .5, .25, 0, [1.05 * big, (1.05 + Math.sin(t.t * 4) * .13) * big, 1.05 * big]), z.eye.map(a => .45 + a * .55), t.load < .5 ? 1.5 : .6, 0, fl, rim); gfx.spark(p, z.eye.map(a => a * (t.load < .5 ? .9 : .35)), 3, .2); }
      if (t.type === 'boss') { const m = M.at(p, face, 0, Math.sin(t.t * .8) * .2, 5 * big); gfx.draw('body', m, t.last ? [.6, .6, .8] : [1, .85, .8], 0, 0, fl + (t.burn ? .35 : 0), rim.map(a => a * 1.5)); gfx.draw('wings', m, [.7 + z.eye[0] * .5, .7 + z.eye[1] * .5, .7 + z.eye[2] * .5], 1.2, t.t * 4.4, fl, rim.map(a => a * 1.3)); if (t.last) gfx.draw('wings', M.at(p, face, .3, Math.sin(t.t * .8) * .2 + .5, 4.1 * big), [.8, .8, 1], 1, t.t * 4.4 + 1.2, fl, rim); eyes(1, .72, 5.6, 1.6, 1); gfx.spark([p[0], p[1] + 1.75, p[2] + 5], z.eye.map(a => a * .7), .7 + (t.load < .4 ? 1.6 : 0), .8); }
    }
  }
  // A shade you hit is not killed. It turns white and climbs away...
  souls = souls.filter(o => { const L = o.big ? 4 : 1.8; o.t += dt; if (o.t > L) return false; const k = o.t / L; o.p[1] += dt * (o.big ? .4 + o.t * .7 : 3 + o.t * 7); o.p[2] -= dt * w.speed * (o.big ? 1.12 : .75); const m = M.at(o.p, Math.PI + Math.sin(o.id) * .6, .35, Math.sin(o.t * 4 + o.id) * .3, (o.big || .95) * (1 - k * .5)); gfx.draw('body', m, [3, 2.9, 2.6], 0, 0, .5 * (1 - k), [.8, .75, .6]); gfx.draw('wings', m, [3, 2.9, 2.5], .8, clock * (o.big ? 6 : 13) + o.id, .45 * (1 - k), [.8, .75, .6]); gfx.spark(o.p, [.5, .46, .36].map(a => a * (1 - k)), 2.6, .3); return true; });
  // ...and at daybreak every one of them is there. The first few fly at your wingtips.
  if (dawn > .15) for (let i = 0, n = Math.min(60, freed()); i < n; i++) { const near = i < 4, a = near ? [.25, 2.9, -.35, 3.5][i] : i * 2.4, r = near ? 3.4 + i * .35 : 5 + hash(i) * 11, ph = clock * .5 + i, p = place(w.s + (near ? 3 + i * 1.6 : 11 + hash(i, 3) * 40) - (1 - dawn) * (25 + i), Math.cos(a + (near ? 0 : ph * .2)) * r + (near ? w.x : 0), (near ? Math.sin(a) * r * .5 : 5.5 + Math.abs(Math.sin(a)) * r * .75) + (near ? w.y + .5 : 0) + Math.sin(ph) * .7), m = M.at(p, Math.PI, .1, Math.sin(ph) * .2, near ? .62 : .8); gfx.draw('body', m, [3, 3, 2.7], .3, 0, .18, [.5, .4, .3]); gfx.draw('wings', m, [3, 2.9, 2.5], .8, clock * (near ? 9 : 6) + i * 2, .22, [.5, .4, .3]); }
  if (sky > 0) gfx.drawSky(clock);
  // glow sprites
  if (out > 0) { gfx.spark([ship[0], ship[1] + .16, ship[2] + .66], EMBER.map(a => a * (.2 + g * .5) * out * flick), 1.5 + g * 1.7, .5); }
  trail.unshift([ship[0], ship[1] + .12, ship[2] + 1]); if (trail.length > 26) trail.pop(); trail.forEach((p, i) => { if (i % 2) gfx.spark(p, EMBER.map(a => a * .5 * (1 - i / 26) * g * out), .85 * (1 - i / 30), .2); });
  for (const q of w.shots) for (let i = 0; i < 6; i++) gfx.spark(place(q.s - i * 1.1, q.x, q.y), [1 - i * .12, .72 - i * .1, .4 - i * .05].map(a => Math.max(0, a)), (1.7 - i * .2) * (q.flare ? 2.6 : 1) * Math.min(1, .35 + q.t * 6), i ? .2 : 1);
  bits = bits.filter(b => { b.t += dt; if (b.t > b.life) return false; const k = 1 - b.t / b.life; for (let i = 0; i < 3; i++) b.p[i] += b.v[i] * dt; b.v[1] -= 4 * dt; gfx.spark(b.p, b.c.map(a => a * k), b.z * (.5 + k * .5), .6); return true; });
  flashes = flashes.filter(f => { f.t += dt; const k = 1 - f.t / f.life; if (k <= 0) return false; gfx.spark(f.p, f.c.map(a => a * k * .45), f.r * .34, 0); return true; });
  // Dust hangs in the air and only shows where there is light: this is what makes speed visible.
  if (dawn < .9) for (let i = Math.floor(w.s / 1.1), e = i + 42; i < e; i++) { const a = hash(i) * 6.283, r = 1.4 + hash(i, 5) * 5.6, s = i * 1.1 + hash(i, 2), x = Math.cos(a) * r, y = Math.sin(a) * r, d = s - w.s; let k = Math.max(0, 1 - d / (12 + g * 16)) * (.3 + g * .5) * out; for (const q of w.shots) { const e = Math.abs(q.s - s); if (e < 11) k += (1 - e / 11) * .8; } if (k > .04) gfx.spark(place(s, x, y), [k * .55, k * .45, k * .34], .22, .5); }
  white = mode === 'won' ? Math.max(0, white - real) : 0;
  gfx.end({ hurt: Math.min(1, w.hurt * 2), t: clock, low: mode === 'fly' ? Math.max(0, .35 - g) * 2 : 0, white: smooth((w.s - (END - 14)) / 14) * (1 - smooth((w.s - END) / 55)) * .75 });
}
// ---------- hud ----------
const el = { ember: $('#ember i'), emberBox: $('#ember'), score: $('#score'), chain: $('#chain'), boss: $('#boss'), bossBar: $('#boss i'), way: $('#way i') }; let hs = {};
const put = (k, v, f) => { if (hs[k] !== v) { hs[k] = v; f(v); } };
function hud() {
  if (mode !== 'fly' && mode !== 'dying') { if (tags.length) { tags.forEach(t => t.el?.remove()); tags = []; } return; }
  const w = world, m = 1 + Math.min(4, Math.floor(w.chain / 6));
  put('g', Math.round(w.glow), v => { el.ember.style.transform = `scaleX(${v / 100})`; el.emberBox.classList.toggle('low', v < 25); el.emberBox.setAttribute('aria-valuenow', v); });
  put('f', w.flare, v => { el.emberBox.classList.toggle('flare', v); fireBtn.classList.toggle('flare', v); });
  put('s', Math.round(w.score / 10) * 10, v => { el.score.textContent = fmt(v); });
  put('c', w.chain > 1 ? `${w.chain} chain${m > 1 ? `, x${m}` : ''}` : '', v => { el.chain.textContent = v; });
  put('b', w.boss ? Math.round(100 * w.boss.hp / w.boss.max) : -1, v => { el.boss.hidden = v < 0; el.bossBar.style.transform = `scaleX(${Math.max(0, v) / 100})`; });
  put('w', Math.round(1000 * Math.min(1, w.s / END)) / 10, v => { el.way.style.width = v + '%'; });
  tags = tags.filter(t => { t.t += .016; if (t.t > .8) { t.el?.remove(); return false; } const v = gfx.VP, [x, y, q] = t.p, c = v[3] * x + v[7] * y + v[11] * q + v[15]; if (!t.el) { t.el = document.createElement('i'); t.el.textContent = t.text; $('#tags').append(t.el); } if (c < .5) { t.el.style.opacity = 0; return true; } const sx = (v[0] * x + v[4] * y + v[8] * q + v[12]) / c, sy = (v[1] * x + v[5] * y + v[9] * q + v[13]) / c; t.el.style.transform = `translate(${Math.max(24, Math.min(W - 60, (sx * .5 + .5) * W))}px,${Math.max(110, Math.min(H - 210, (.5 - sy * .5) * H) - t.t * 40)}px)`; t.el.style.opacity = 1 - t.t / .8; return true; });
}

// ---------- controls ----------
const scale = () => 15.5 / Math.min(W, H * .62);
cv.addEventListener('pointerdown', e => { sound.wake(); if (mode !== 'fly') return; try { cv.setPointerCapture(e.pointerId); } catch {} if (e.pointerType === 'mouse') { held.fire.add('m'); return; } held.canvas.set(e.pointerId, [e.clientX, e.clientY]); if (held.steer === null) grab(e.pointerId, e.clientX, e.clientY); else held.fire.add(e.pointerId); });
const grab = (id, x, y) => { held.steer = { id, x, y, t: performance.now(), far: 0 }; };
cv.addEventListener('pointermove', e => {
  if (mode !== 'fly') return;
  if (e.pointerType === 'mouse') { const k = scale(); moved += 2; input.tx = (e.clientX - W / 2) * k; input.ty = (H / 2 - e.clientY) * k; clampAim(); return; }
  if (held.steer === null) { held.fire.delete(e.pointerId); grab(e.pointerId, e.clientX, e.clientY); } // a finger kept down through a pause
  held.canvas.set(e.pointerId, [e.clientX, e.clientY]); const h = held.steer; if (h.id !== e.pointerId) return; const k = scale(), dx = e.clientX - h.x, dy = e.clientY - h.y; h.x = e.clientX; h.y = e.clientY; h.far += Math.hypot(dx, dy); moved += Math.hypot(dx, dy); input.tx += dx * k; input.ty -= dy * k; clampAim();
});
const lift = e => { held.canvas.delete(e.pointerId); held.fire.delete(e.pointerType === 'mouse' ? 'm' : e.pointerId); if (held.steer?.id === e.pointerId) { if (e.type === 'pointerup' && performance.now() - held.steer.t < 220 && held.steer.far < 12) held.tap = .1; held.steer = null; const [n] = held.canvas; if (n) { held.fire.delete(n[0]); grab(n[0], ...n[1]); } } };
cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);
fireBtn.addEventListener('pointerdown', e => { e.preventDefault(); sound.wake(); try { fireBtn.setPointerCapture(e.pointerId); } catch {} held.fire.add(e.pointerId); fireBtn.classList.add('on'); });
// The fire thumb can also slide to steer, so the whole game works one-handed.
let fx = null; fireBtn.addEventListener('pointermove', e => { if (mode !== 'fly' || !e.buttons && e.pointerType === 'mouse') { fx = null; return; } if (!held.fire.has(e.pointerId)) { held.fire.add(e.pointerId); fireBtn.classList.add('on'); fx = null; } if (held.steer) { fx = null; return; } if (fx && fx[2] !== e.pointerId) return; if (fx) { const k = scale(); input.tx += (e.clientX - fx[0]) * k; input.ty -= (e.clientY - fx[1]) * k; moved += Math.hypot(e.clientX - fx[0], e.clientY - fx[1]); clampAim(); } fx = [e.clientX, e.clientY, e.pointerId]; });
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) fireBtn.addEventListener(n, e => { held.fire.delete(e.pointerId); if (fx?.[2] === e.pointerId) fx = null; if (!held.fire.size) fireBtn.classList.remove('on'); });
addEventListener('keydown', e => { const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k) && mode === 'fly') e.preventDefault(); if (k === 'Escape' || k === 'p') { if (e.repeat) return; mode === 'paused' ? resume() : pause(); return; } if (mode === 'fly') { held.keys.add(k); moved += 20; } });
addEventListener('keyup', e => held.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key)); addEventListener('blur', () => { held.keys.clear(); held.fire.clear(); });
document.addEventListener('pointerdown', () => { if (mode !== 'paused') sound.wake(); }, true); document.addEventListener('touchend', () => { if (mode !== 'paused') sound.wake(); }, true);
document.addEventListener('gesturestart', e => e.preventDefault()); document.addEventListener('touchmove', e => { if (!e.target.closest('.scroll')) e.preventDefault(); }, { passive: false }); document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (mode === 'fly') saveScore(); pause(); sound.sleep(); } else if (mode !== 'paused') sound.ctx?.resume?.().catch?.(() => {}); });
const tap = (id, f) => { $(id).onclick = () => { sound.wake(); sound.play('tap'); f(); if (mode === 'paused') sound.sleep(); }; };
function home() { mode = 'title'; world = new World({ zone: 0, seed: (clock * 997) | 0 }); cam = null; bits = []; flashes = []; trail = []; slow = 1; $('#hud').classList.remove('dawn'); sound.setZone(0); menu(); show('title'); }
function menu() {
  $('#begin').textContent = store.zone ? `Continue in ${ZONES[store.zone].name}` : 'Carry the ember'; $('#fromStart').hidden = !store.zone;
  $('#record').textContent = store.best ? `Best ${fmt(store.best)}${store.wins ? `. Reached daylight ${store.wins === 1 ? 'once' : store.wins + ' times'}` : ''}` : '';
  document.querySelectorAll('.snd').forEach(b => { b.textContent = store.sound ? 'Sound on' : 'Sound off'; });
}
const fly = launch;
tap('#begin', () => fly(store.zone)); tap('#fromStart', () => { newClimb(); fly(0); }); tap('#pause', pause); tap('#resume', () => ready() && resume());
tap('#quit', () => { if (!ready()) return; const b = $('#quit'); if (b.textContent !== 'Tap again to leave') { b.textContent = 'Tap again to leave'; return; } saveScore(); home(); }); tap('#restart', () => { if (ready()) { newClimb(); fly(0); } }); tap('#overHome', () => ready() && home()); tap('#wonAgain', () => ready() && fly(0)); tap('#wonHome', () => ready() && home());
document.querySelectorAll('.snd').forEach(b => { b.onclick = () => { if (mode === 'paused' && !ready()) return; store.sound = !store.sound; keep(); sound.wake(); sound.apply(); menu(); if (mode === 'paused') sound.sleep(); }; });
cv.addEventListener('webglcontextlost', e => { e.preventDefault(); pause(); }); cv.addEventListener('webglcontextrestored', () => { gfx.init(); gfx.size(W, H); stale = true; });
function resize() { W = innerWidth; H = innerHeight; const b = cv.getBoundingClientRect(); W = b.width || W; H = b.height || H; gfx.size(W, H); stale = true; }
addEventListener('resize', resize); new ResizeObserver(resize).observe(cv);
$('#way').insertAdjacentHTML('beforeend', ZONES.slice(1).map(z => `<b style="left:${100 * z.s0 / END}%"></b>`).join(''));
resize(); menu(); show('title'); requestAnimationFrame(frame);
window.__day = { sound, get world() { return world; }, get mode() { return mode; }, gfx, input, launch: fly, store, jump: s => { world.s = s; world.next = s + 60; world.things = []; world.zone = ZONES.indexOf(zoneAt(s)); world.bossDone = { 2: 1, 4: 1 }; }, held };
