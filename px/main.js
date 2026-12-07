// @ts-check
// BTC Rewind · 03 (exchange crisis, rain night) on pixelcore: a side-scrolling jetpack flight along the real weekly
// BTC candles of 2013-10 .. 2015-05. The scene (plan.json, from brief.json via mkbrief.py) is baked and lit by the
// engine; the K-line is background UI drawn as fx; the lane is two strings of real bulb lights; coins and red debris
// sit in the lane. Hold SPACE / mouse / touch to thrust. ?demo=1 flies itself.
import plan from './plan.json' with { type: 'json' };
import { WEEKS } from './weeks.js';
import {
  createApp, STEP, setFrame, withUrlEnv, bakeScene, blockoutScene, Z, rampFrom, buildPalette, registerPalette,
  hexToLinear, createWind, createLife, createLamp, shapeOf, formOf, materialOf, paintSurface, font,
} from './engine/pixelcore.js';

const [W, H] = plan.size;
setFrame(W, H);
const SCENE_W = Math.round(W * plan.scene[0]);
const B = blockoutScene(plan, { view: [W, H], figures: false, paint: { shapeOf, formOf, materialOf, paintSurface } });

// ---- palette: the plan's lit ramps + the game's own things ------------------------------------------------------
const SHELL = rampFrom([0x2a2a38, 0x8a8ea0, 0xd8dce6, 0xfafaff], 6);   // the hero's round body
const PACK = rampFrom([0x3a1a0a, 0xa04a18, 0xff8a2a, 0xffd090], 6);   // jetpack + flame
const GOLD = rampFrom([0x4a3008, 0xb07a18, 0xf0c040, 0xfff0a0], 6);
const RED = rampFrom([0x3a0c10, 0xa02a30, 0xe5484d, 0xff9090], 6);
const GREEN = rampFrom([0x08301c, 0x157a4c, 0x1fb06f, 0x90f0c0], 6);
const BULB = rampFrom([0x5a3008, 0xff9613, 0xffc46b, 0xfff0d0], 5);
registerPalette('plan', buildPalette({ colors: B.colors, ramps: [SHELL, PACK, GOLD, RED, GREEN, BULB] }));
const ENV = withUrlEnv(B.stack.apply({ ...B.env, palette: 'plan', areas: [], bloom: { halo: 0 }, lights: { dither: 0.02 } }));

// ---- the course: one candle per week ---------------------------------------------------------------------------
const SP = 24, X0 = 260, TOP = 40, BOT = 190, LANE = 36;            // px per week, first candle, price band, lane half-height
const LO = Math.log(150), HI = Math.log(1200);
const yOf = (/** @type {number} */ p) => TOP + (HI - Math.log(p)) / (HI - LO) * (BOT - TOP);
const N = WEEKS.length, GOAL = X0 + (N - 1) * SP;
/** lane centre at world x: the close, eased between weeks */
const SMOOTH = WEEKS.map((_, i) => { let a = 0, n = 0; for (let j = i - 2; j <= i + 2; j++) if (j >= 0 && j < WEEKS.length) { const w = 3 - Math.abs(j - i); a += yOf(WEEKS[j][4]) * w; n += w; } return a / n; });
function laneY(/** @type {number} */ x) {
  const f = Math.max(0, Math.min(N - 1, (x - X0) / SP)), i = Math.floor(f), t = f - i, j = Math.min(N - 1, i + 1);
  const s = t * t * (3 - 2 * t);
  return SMOOTH[i] * (1 - s) + SMOOTH[j] * s;
}
const dateAt = (/** @type {number} */ x) => WEEKS[Math.max(0, Math.min(N - 1, Math.round((x - X0) / SP)))];
// seeded hash, never Math.random
const hash = (/** @type {number} */ n) => { let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// coins every few weeks, red debris on the crash weeks (Mt.Gox halts, the ban news, the long bleed)
const COINS = [], SHARDS = [];
for (let i = 3; i < N - 2; i++) {
  const x = X0 + i * SP + SP / 2, d = WEEKS[i][0];
  const crash = (d >= '2013-12-02' && d <= '2013-12-23') || (d >= '2014-02-03' && d <= '2014-03-10') || (d >= '2014-08-11' && d <= '2014-09-29') || (d >= '2015-01-05' && d <= '2015-01-19');
  if (crash && i % 2 === 0) SHARDS.push({ x, dy: (hash(i) < 0.5 ? -1 : 1) * (7 + hash(i + 11) * 7), r: 6 + hash(i + 7) * 3, hit: false });
  else if (i % 3 === 0) COINS.push({ x, dy: (hash(i + 3) - 0.5) * LANE * 0.9, got: false });
}
const EVENTS = [['2013-12-02', 'CHINA BANS BANKS'], ['2014-02-24', 'MT.GOX GOES DARK'], ['2014-09-15', 'THE LONG BLEED'], ['2015-01-12', 'BITSTAMP HACK']];

// ---- the sim: fresh on every reset, same seed = same run ----------------------------------------------------------
const HERO_X = 150, V = 30, G = 520, THRUST = 1250, VMAX = 170;
function createSim(/** @type {any} */ app) {
  const demo = !!app.param('demo', false);
  const cam = { x: 0, y: 0 };
  const s = {
    cam, demo, t: 0, x: 0, y: 0, vy: 0, thrust: false, hearts: 3, coins: 0, inv: 0, over: false, won: false, started: demo, flash: 0,
    life: /** @type {any} */ (null), wind: /** @type {any} */ (null),
    reset() {
      s.t = 0; cam.x = 0; s.x = HERO_X; s.y = laneY(HERO_X); s.vy = 0; s.hearts = 3; s.coins = 0; s.inv = 0; s.over = false; s.won = false; s.flash = 0;
      for (const c of COINS) c.got = false; for (const k of SHARDS) k.hit = false;
      s.wind = createWind({ x: 10, gust: 16, seed: app.seed });
      ENV.areas.length = 0;
      s.life = createLife({ wind: s.wind, events: app.events, view: [W, H], seed: app.seed, layers: B.stack });
      for (const [i, l] of B.lamps.entries()) {
        const plane = B.stack.planes.find((p) => p.name === l.layer);
        s.life.add(createLamp({ x: l.x, y: l.y, color: hexToLinear(l.color), intensity: 1, radius: l.radius, model: i % 5 === 3 ? 'flicker' : 'steady', name: `lamp${i}`, ...(plane ? { plane } : {}) }));
      }
    },
    /** the autopilot: aim at the lane centre a little ahead, avoid the next shard */
    pilot() {
      let target = laneY(s.x + 14) + (laneY(s.x + 30) - laneY(s.x)) * 0.6;
      for (const c of COINS) if (!c.got && c.x > s.x && c.x < s.x + 30) target = laneY(c.x) + c.dy;
      for (const k of SHARDS) if (!k.hit && k.x > s.x - 14 && k.x < s.x + 50) { const ky = laneY(k.x) + k.dy; target = k.dy > 0 ? ky - k.r - 12 : ky + k.r + 12; }
      const lc = laneY(s.x); target = Math.max(lc - 17, Math.min(lc + 17, target));
      const want = (target - s.y) * 6 - s.vy * 0.8;
      return want < -10;
    },
    step(/** @type {number} */ dt, /** @type {any} */ input) {
      const press = input && (input.down('jump') || input.down('up') || input.pointer?.down);
      if (s.flash > 0) s.flash -= dt;
      if (!s.started) { if (press) s.started = true; else { s.life.update(dt, cam); return; } }
      if (s.over || s.won) { if (press && s.t > 0.6) { s.reset(); s.started = true; } s.t += dt; s.life.update(dt, cam); return; }
      s.t += dt;
      s.thrust = demo ? s.pilot() : !!press;
      s.vy += (G - (s.thrust ? THRUST : 0)) * dt;
      s.vy = Math.max(-VMAX, Math.min(VMAX, s.vy));
      s.y += s.vy * dt;
      cam.x = Math.min(SCENE_W - W, cam.x + V * dt);
      s.x = cam.x + HERO_X;
      if (s.inv > 0) s.inv -= dt;
      const c = laneY(s.x);
      if (s.y < c - LANE + 9 || s.y > c + LANE - 9) {               // touched a bulb string
        if (s.inv <= 0) { s.hearts--; s.inv = 1.2; s.flash = 0.25; s.laneHits = (s.laneHits || 0) + 1; }
        s.y = Math.max(c - LANE + 10, Math.min(c + LANE - 10, s.y)); s.vy *= -0.3;
      }
      for (const k of COINS) if (!k.got && Math.abs(k.x - s.x) < 12 && Math.abs(laneY(k.x) + k.dy - s.y) < 13) { k.got = true; s.coins++; }
      for (const k of SHARDS) if (!k.hit && s.inv <= 0 && Math.abs(k.x - s.x) < k.r + 2 && Math.abs(laneY(k.x) + k.dy - s.y) < k.r + 2) { k.hit = true; s.shardHits = (s.shardHits || 0) + 1; s.hearts--; s.inv = 1.2; s.flash = 0.25; }
      if (s.hearts <= 0) { s.over = true; s.t = 0; }
      if (s.x >= GOAL) { s.won = true; s.t = 0; }
      s.life.update(dt, cam);
    },
  };
  s.reset();
  return s;
}

// ---- drawing ----------------------------------------------------------------------------------------------------
const C_UP = 0x1fb06f, C_DN = 0xe5484d;
function drawCandles(/** @type {any} */ r, /** @type {any} */ cam) {
  r.fx.style({ blend: 'alpha', lit: false, z: 0.5 });
  const i0 = Math.max(0, Math.floor((cam.x - X0) / SP) - 1), i1 = Math.min(N - 1, Math.ceil((cam.x + W - X0) / SP) + 1);
  for (let i = i0; i <= i1; i++) {
    const [, o, h, l, c] = WEEKS[i], x = X0 + i * SP, col = c >= o ? C_UP : C_DN;
    const yo = Math.round(yOf(o)), yc = Math.round(yOf(c)), yh = Math.round(yOf(h)), yl = Math.round(yOf(l));
    r.fx.rect(x + 7, yh, 2, yl - yh, col, 0.32);
    r.fx.rect(x + 3, Math.min(yo, yc), 10, Math.max(2, Math.abs(yc - yo)), col, 0.42);
  }
}
/** the lane: two wires of bulbs, every bulb a real (small) light */
function drawLane(/** @type {any} */ r, /** @type {any} */ cam, /** @type {number} */ t) {
  const x0 = Math.floor(cam.x / 4) * 4 - 8, x1 = cam.x + W + 8;
  for (const side of [-1, 1]) {
    let px = x0, py = laneY(x0) + side * LANE;
    r.batch.style({ z: Z.ACTOR + 0.02, occ: 0, emis: 0, outline: null, shade: 'flat' });
    for (let x = x0 + 4; x <= x1; x += 4) { const y = laneY(x) + side * LANE; r.batch.line(px, py, x, y, 1, 0x2a2228); px = x; py = y; }
    let n = 0;
    for (let x = Math.ceil(x0 / 12) * 12; x <= x1; x += 12) {
      const k = Math.round(x / 12), y = Math.round(laneY(x) + side * LANE + 2), col = BULB[1 + (k % 3)];
      const on = 0.75 + 0.25 * Math.sin(t * 3 + k * 1.7);
      r.batch.style({ emis: Math.round(95 + 25 * on) }).circle(x, y, 1.5, col);
      if (k % 3 === 0 && n++ < 14) r.addLight({ x, y, color: hexToLinear(0xff9a30), intensity: 0.35 * on, radius: 26, kind: 'plain', gi: 0.5 });
    }
  }
  r.batch.style({ emis: 0 });
}
function drawPickups(/** @type {any} */ r, /** @type {any} */ cam, /** @type {number} */ t) {
  for (const c of COINS) {
    if (c.got || c.x < cam.x - 10 || c.x > cam.x + W + 10) continue;
    const y = Math.round(laneY(c.x) + c.dy), w = Math.max(1, Math.round(4 * Math.abs(Math.cos(t * 3 + c.x))));
    r.batch.style({ z: Z.ACTOR, emis: 40, shade: 'round' }).ellipse(c.x, y, w, 4, 0, GOLD[3]);
    r.batch.style({ emis: 0, shade: 'flat' });
  }
  for (const k of SHARDS) {
    if (k.hit || k.x < cam.x - 12 || k.x > cam.x + W + 12) continue;
    const y = laneY(k.x) + k.dy, a = t * 2 + k.x;
    const p = [0, 1, 2].map((j) => [k.x + Math.cos(a + j * 2.1) * k.r, y + Math.sin(a + j * 2.1) * k.r * 0.8]);
    r.batch.style({ z: Z.ACTOR, emis: 70, shade: 'flat' }).tri(p[0][0], p[0][1], p[1][0], p[1][1], p[2][0], p[2][1], RED[3]);
    r.addLight({ x: k.x, y, color: hexToLinear(0xe5484d), intensity: 0.5, radius: 22, kind: 'plain', gi: 0.3 });
  }
  r.batch.style({ emis: 0 });
}
function drawHero(/** @type {any} */ r, /** @type {any} */ s) {
  if (s.inv > 0 && Math.floor(s.inv * 12) % 2) return;
  const x = Math.round(s.x), y = Math.round(s.y), tilt = Math.max(-0.35, Math.min(0.35, s.vy / 320));
  r.batch.style({ z: Z.HERO + 0.01, occ: 0, emis: 0, shade: 'bevel', outline: 0x1a1a24 }).rect(x - 15, y - 6, 7, 12, PACK[2]);   // jetpack
  r.batch.style({ shade: 'flat', outline: null }).rect(x - 14, y - 5, 2, 10, PACK[3]);
  r.batch.style({ z: Z.HERO, shade: 'round', outline: 0x1a1a24 }).ellipse(x, y, 11, 10, tilt, SHELL[3]);                       // body
  r.batch.style({ shade: 'flat', outline: null }).rect(x + 3, y - 4, 2, 4, 0x14141c).rect(x + 7, y - 4, 2, 4, 0x14141c);   // eyes
  r.batch.rect(x + 2, y - 7, 4, 1, 0x14141c).rect(x + 7, y - 6, 3, 1, 0x14141c);                                          // brows: determined
  r.batch.rect(x + 4, y + 3, 4, 1, 0x14141c);                                                                              // mouth
  r.batch.rect(x - 9, y + 5, 15, 3, RED[2]);                                                                               // scarf
  const flap = (s.t * 8) % 2 < 1 ? 0 : 1;
  r.batch.rect(x - 15 - flap, y + 6 + flap, 6, 2, RED[2]);
  if (s.thrust && !s.over) {
    const f = 6 + ((s.t * 30) % 3);
    r.fx.style({ blend: 'add', lit: false, z: 0, gain: 1.6 });
    r.fx.band(x - 11, y + 7, x - 11, y + 7 + f, 4, 1, 0xffb040, 0.9);
    r.addLight({ x: x - 11, y: y + 10, color: hexToLinear(0xff9030), intensity: 1.2, radius: 56, kind: 'spark' });
  }
  r.fx.style({ blend: 'alpha', gain: 1 });
}
/** rain in front of everything: slanted 15°, seeded drops that fall in whole px */
function drawRain(/** @type {any} */ r, /** @type {any} */ cam, /** @type {number} */ T) {
  r.fx.style({ blend: 'alpha', lit: false, z: 0, air: true });
  for (let i = 0; i < 170; i++) {
    const sp = 260 + hash(i) * 120, len = 5 + Math.round(hash(i + 99) * 5);
    const y = Math.floor((hash(i + 7) * (H + 40) + T * sp) % (H + 40)) - 20;
    const x = Math.floor(cam.x + ((hash(i + 3) * (W + 60) - y * 0.27 - cam.x * 0.1) % (W + 60) + W + 60) % (W + 60)) - 30;
    r.fx.line(x, y, x - Math.round(len * 0.27), y + len, 1, 0x9aa8c0, 0.22 + hash(i + 5) * 0.15);
  }
  r.fx.style({ air: false });
}

let simRef = /** @type {any} */ (null);
function level(/** @type {any} */ app) {
  const baked = bakeScene({ layers: B.stack.layers, stages: B.stages, view: [W, H], size: B.size, seed: B.seed });
  const sim = createSim(app); simRef = sim;
  let clock = 0;
  return {
    camera: sim.cam,
    enter() { app.renderer.setEnvironment(ENV); app.renderer.preloadPalette('plan'); app.setLayers(baked); },
    update(/** @type {number} */ dt) { clock += dt; sim.step(dt, app.input); },
    time(/** @type {number} */ t) { sim.reset(); sim.started = true; clock = 0; const save = sim.demo; sim.demo = true; for (let i = 0, n = Math.round(t / STEP); i < n; i++) { clock += STEP; sim.step(STEP, null); } sim.demo = save; },
    render(/** @type {any} */ r) {
      sim.life.draw(r.batch, 0, r.camera);
      drawCandles(r, sim.cam);
      drawLane(r, sim.cam, clock);
      drawPickups(r, sim.cam, clock);
      drawHero(r, sim);
      sim.life.draw(r.batch, 1);
      sim.life.drawFx(r.fx);
      sim.life.lights(r);
      sim.life.areas(ENV);
      drawRain(r, sim.cam, clock);
      if (sim.flash > 0) { r.fx.style({ blend: 'alpha', z: 0 }); r.fx.rect(sim.cam.x, 0, W, H, 0xe5484d, sim.flash * 0.8); }
    },
    drawUi(/** @type {any} */ ui) {
      const wk = dateAt(sim.x), d = wk[0].replaceAll('-', '.'), p = '$' + Math.round(wk[4]);
      ui.rect(6, 6, 112, 30, 0x0c1018, 0.75);
      font.draw(ui, d, 12, 11, { font: font.FONT_BOLD, color: 0xfff0d8 });
      font.draw(ui, p, 12, 23, { font: font.FONT_UI, color: 0xffb050 });
      ui.rect(W - 82, 6, 76, 30, 0x0c1018, 0.75);
      for (let i = 0; i < 3; i++) ui.rect(W - 76 + i * 10, 12, 7, 7, i < sim.hearts ? 0xe5484d : 0x3a3040, 1);
      font.draw(ui, 'B ' + sim.coins, W - 76, 23, { font: font.FONT_UI, color: 0xf0c040 });
      for (const [day, label] of EVENTS) {                                       // event plate when the week comes by
        const i = WEEKS.findIndex((w) => w[0] >= day), ex = X0 + i * SP - sim.cam.x;
        if (ex > 40 && ex < W - 40) { const tw = font.measure(label, font.FONT_UI) + 10; ui.rect(ex - tw / 2, 44, tw, 13, 0x5a1418, 0.85); font.draw(ui, label, ex, 47, { font: font.FONT_UI, color: 0xffe0e0, align: 'center' }); }
      }
      const prog = Math.max(0, Math.min(1, (sim.x - HERO_X) / (GOAL - HERO_X)));
      ui.rect(20, H - 8, W - 40, 3, 0x1a2030, 0.9); ui.rect(20, H - 8, Math.round((W - 40) * prog), 3, 0xffb050, 1);
      const msg = !sim.started ? 'HOLD SPACE / CLICK TO FLY' : sim.over ? 'REKT - CLICK TO RETRY' : sim.won ? 'MADE IT TO 2015 - B ' + sim.coins : '';
      if (msg) { const tw = font.measure(msg, font.FONT_BOLD) + 16; ui.rect(W / 2 - tw / 2, H / 2 - 12, tw, 22, 0x0c1018, 0.85); font.draw(ui, msg, W / 2, H / 2 - 6, { font: font.FONT_BOLD, color: 0xfff0d8, align: 'center' }); }
    },
    inspect: () => ({ x: Math.round(sim.x), y: Math.round(sim.y), lane: Math.round(laneY(sim.x)), vy: Math.round(sim.vy), camX: Math.round(sim.cam.x), hearts: sim.hearts, lh: sim.laneHits || 0, sh: sim.shardHits || 0, coins: sim.coins, over: sim.over, won: sim.won, warnings: B.warnings }),
    boxes: () => [{ name: 'hero', role: 'actor', x: sim.x - 16, y: sim.y - 11, w: 28, h: 22 }],
  };
}

const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('view'));
const app = await createApp({ canvas, width: W, height: H, seed: B.seed, scenes: { level }, initial: 'level',
  input: { preset: 'platformer' }, rendererOptions: { depth: B.stack.depth } });
const page = /** @type {any} */ (globalThis).__px;
if (page) { page.life = () => simRef?.life.stats; page.lights = () => []; }
app.start();
canvas.focus();
