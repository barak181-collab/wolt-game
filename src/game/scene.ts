import '../sim/detmath';
import Phaser from 'phaser';
import { BLOOM, BRIDGE, DT, MUSHROOM, JUMP, ROOT, SEED_R, Sim, clamp, launchVelocity, GRAVITY } from '../sim/sim';
import type { Machine, Plant } from '../sim/sim';
import { KINDS } from '../sim/types';
import type { LevelDef, SeedKind, Shot, SimEvent, Theme } from '../sim/types';
import { Vec2 } from 'planck';
import type { Body } from 'planck';
import { solve } from './solver';
import type { Hint } from './solver';
import { say, tell } from './text';
import { C, PX, TEX, THEMES, bakeAll, bakeBackdrop, blockTexture, frameTexture, pondTexture, terrainTexture } from './art';
import type { Sound } from './audio';
import { save, store } from '../save';
import { LEAD, shotThrough, spotOf } from './aim';
import type { Spot } from './aim';

const BREATH = 0.09;       // seconds a breath takes to climb the stalk
const GROUND_SHOWN = 1.35; // metres of soil under the grass
type Img = Phaser.GameObjects.Image;
interface Pose { x: number; y: number; a: number }
interface Bit { img: Img; x: number; y: number; vx: number; vy: number; va: number; life: number; max: number; g: number; grow: number; s: number; drag: number }
export interface Hud { update(sim: Sim, sel: SeedKind): void; end(bloom: number | null): void; /** a line of help, and a smaller one under it; stuck: point at the retry button */ say(text: string | null, more: string | null, stuck: boolean, picture?: SeedKind): void; /** how much of the garden is showing flowers, 0 to 100 */ bloom(pct: number): void }

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const buzz = (ms: number) => { try { navigator.vibrate?.(ms); } catch { /* not supported */ } };

export class GameScene extends Phaser.Scene {
  sim!: Sim;
  selected: SeedKind = 'vine';
  level!: LevelDef;
  hud!: Hud;
  sound2!: Sound;

  /** how long the last retry took, ms (read by the browser test) */
  retryMs = 0;
  booted: () => void = () => {};

  private acc = 0;
  private prev = new Map<Body, Pose>();
  private sprites = new Map<number, Img>();
  private faces = new Map<number, { pupil: Img; lid: Img; glow: Img; blink: number }>();
  private plantViews = new Map<number, { stem: Img; cap: Img | null; squash: number; sv: number }>();
  private back: Img | null = null;
  private grass: Img[] = [];
  /** one entry per half metre of soil: its pictures (a cave floor and the roof above it bloom together) and when they open */
  private beds: { imgs: Img[]; at: number; shown: boolean }[] = [];
  private shownBloom = -1;
  private earth: Img[] = [];
  private scenery: { img: Img; sway: number; base: number }[] = [];
  /** each solid thing and its cast shadow */
  private shades = new Map<Img, Img>();
  private floors: Img[] = [];
  private flowers: { img: Img; t: number }[] = [];
  private motes: { img: Img; x: number; y: number; s: number }[] = [];
  /** false while the map covers the garden */
  running = false;
  private settle = 0;
  private sown = 0;
  private seedImg!: Img;
  private cup!: Img;
  private bulb!: Img;
  private eyes: Img[] = [];
  private hand!: Img;
  private firefly!: Img;
  private flyGlow!: Img;
  private wings: Img[] = [];
  private stalk!: Phaser.GameObjects.Graphics;
  private vines!: Phaser.GameObjects.Graphics;
  private trail!: Phaser.GameObjects.Graphics;
  private aimG!: Phaser.GameObjects.Graphics;
  private bits: Bit[] = [];
  private spare: Img[] = [];

  /** where the finger has led the firefly, metres from the launcher; null when nobody is aiming */
  private lead: Spot | null = null;
  private fly = { x: 0, y: 0 };
  private cupPos = { x: 0, y: 0 };
  private cupVel = { x: 0, y: 0 };
  private breath: { t: number; shot: Shot } | null = null;
  private swell = 0;
  private demo: Shot | null = null;
  private queued: Shot | null = null;
  private snapped = false;
  private lastTick = 0;
  private path: { x: number; y: number }[] = [];
  private oldPath: { x: number; y: number }[] = [];
  private oldSpot: Spot | null = null;

  private freeze = 0;
  private slowT = 0;
  private slowTo = 1;
  private slowCool = 0;
  private trauma = 0;
  private push = 0;
  private focus = { x: 0, y: 0 };
  private clock = 0;
  private idle = 0;
  private endIn = -1;
  private view = { zoom: 1, cx: 0, cy: 0 };

  constructor() { super('game'); }

  create(): void {
    bakeAll(this.textures);
    this.trail = this.add.graphics().setDepth(5);
    this.vines = this.add.graphics().setDepth(25.2); // bridges and roots, in front of the grass
    this.stalk = this.add.graphics().setDepth(16);
    this.aimG = this.add.graphics().setDepth(26);
    this.bulb = this.pic('bulb', 17);
    this.eyes = [-0.24, 0.24].map(() => this.pic('pupil', 18));
    this.seedImg = this.pic('seed-vine', 19);
    this.cup = this.pic('cup', 20).setOrigin(0.5, 0.4);
    this.hand = this.pic('hand', 30).setOrigin(0.3, 0.1).setVisible(false);
    this.flyGlow = this.add.image(0, 0, 'glow').setDepth(27).setBlendMode('ADD'); this.wings = [-1, 1].map(() => this.pic('wing', 27.5).setOrigin(0.5, 1)); this.firefly = this.pic('firefly', 28);
    for (let i = 0; i < 16; i++) this.motes.push({ img: this.pic('p-dust', 7), x: Math.random() * 30, y: 0.8 + Math.random() * 8, s: Math.random() * 100 });
    this.openLevel(this.level);
    this.booted();
  }

  /** Open a level: scenery first, then a fresh game. */
  openLevel(level: LevelDef): void {
    this.level = level;
    const w = level.world.width, theme: Theme = level.theme ?? 'dawn', L = level.launcher, P = THEMES[theme];
    const old = [this.back?.texture.key, this.grass[0]?.texture.key];
    const [bk, gk] = bakeBackdrop(this.textures, theme, w);
    this.back?.destroy(); for (const g of this.grass) g.destroy();
    for (const k of old) if (k && k !== bk && k !== gk) this.textures.remove(k); // one garden in memory at a time
    this.back = this.add.image((w / 2) * PX, 7.5 * -PX, bk).setDisplaySize((w + 18) * PX, 23 * PX).setDepth(0);
    const ponds = [...(level.ponds ?? [])].sort((p, q) => p.x - q.x), full = w + 18, res = this.textures.get(gk).getSourceImage().width / full;
    this.grass = []; let from = -9;
    for (const p of [...ponds, { x: w + 9, w: 0 }]) { // the grass stops at the water's edge
      const to = p.x - p.w / 2;
      this.grass.push(this.add.image((w / 2) * PX, -0.36 * PX, gk).setDisplaySize(full * PX, 0.9 * PX).setCrop((from + 9) * res, 0, (to - from) * res, 999).setDepth(25));
      from = p.x + p.w / 2;
    }
    for (const e of this.earth) e.destroy();
    const land = level.terrain ?? [], topAt = (x: number, y: number) => land.some((t) => t.look !== 'frame' && Math.abs(t.x - x) < t.w / 2 && Math.abs(t.y - y) < t.h / 2);
    this.earth = land.map((t) => {
      const top = t.y + t.h / 2, key = t.look === 'frame' ? frameTexture(this.textures, t.w, t.h) : terrainTexture(this.textures, theme, t.w, t.h, !topAt(t.x, top + 0.1));
      return this.add.image(t.x * PX, -t.y * PX, key).setDisplaySize(t.w * PX, t.h * PX).setDepth(t.look === 'frame' ? 9 : 6);
    });
    for (const p of ponds) this.earth.push(this.add.image(p.x * PX, 0, pondTexture(this.textures, theme, p.w)).setOrigin(0.5, 0).setDisplaySize((p.w + 0.5) * PX, 1.9 * PX).setDepth(24));
    for (const b of this.beds) for (const i of b.imgs) i.destroy();
    this.beds = new Sim(level).beds.map((b, i) => {
      const ys = [0, ...land.filter((t) => t.look !== 'frame' && Math.abs(t.x - b.x) < t.w / 2).map((t) => t.y + t.h / 2)].filter((y) => !topAt(b.x, y + 0.1));
      return { at: -1, shown: false, imgs: ys.map((y) => this.add.image(b.x * PX, -y * PX, `bed-${theme}-${(i * 7) % 3}`).setOrigin(0.5, 1.2 / 1.7).setDepth(9.7).setVisible(false).setFlipX(i % 2 > 0)) };
    });
    // living scenery: ferns behind the action, dark leaves in the corners
    for (const s of this.scenery) s.img.destroy();
    this.scenery = [];
    const put = (key: string, x: number, y: number, s: number, depth: number, sway: number, res: number, ox = 0.4) => { const img = this.add.image(x * PX, -y * PX, key).setOrigin(ox, 1).setDepth(depth).setScale(s * (PX / res)); this.scenery.push({ img, sway, base: 0 }); return img; };
    for (let i = 0; i < w + 6; i += 2.7) { const h = Math.abs(Math.sin(i * 12.9)) , f = put('fern-' + theme, i - 3 + h, -0.1, 0.42 + h * 0.5, 2, 0.035, 64); f.setFlipX(h > 0.5).setAlpha(0.62); this.scenery.at(-1)!.base = (h - 0.5) * 0.5; }
    for (const [x, s] of [[-2.2, 1.1], [-0.4, 0.85], [w + 0.5, 0.9], [w + 2.4, 1.15]]) put('fore-' + theme, x, -1.5, s, 28, 0.03, 48, 0.5);
    for (const m of this.motes) m.img.setTint(P.mote).setBlendMode(theme === 'noon' ? 'NORMAL' : 'ADD');
    this.bulb.setPosition(L.x * PX, -0.62 * PX);
    this.path = []; this.oldPath = []; this.oldSpot = null;
    this.layout();
    this.restart();
  }

  private pic(key: string, depth: number): Img { return this.add.image(0, 0, key).setScale(PX / TEX).setDepth(depth); }

  /** Fit the whole level on any screen shape; extra room becomes sky. */
  layout(): void {
    const { width: W, height: H } = this.scale, lw = this.level.world.width;
    const zoom = Math.min(W / (lw * PX), H / ((this.level.world.height + GROUND_SHOWN) * PX));
    const vh = H / zoom / PX;
    this.view = { zoom, cx: (lw / 2) * PX, cy: (GROUND_SHOWN - vh / 2) * PX };
  }

  /** Rebuild the level from scratch. The last path stays, so the next try can correct it. */
  restart(): void {
    const t0 = performance.now();
    this.sim = new Sim(this.level);
    this.selected = this.level.first;
    for (const i of this.sprites.values()) i.destroy();
    for (const f of this.faces.values()) { f.pupil.destroy(); f.lid.destroy(); f.glow.destroy(); }
    for (const p of this.plantViews.values()) { p.stem.destroy(); p.cap?.destroy(); }
    for (const f of this.flowers) f.img.destroy();
    this.flowers = [];
    for (const b of this.bits) this.recycle(b);
    this.sprites.clear(); this.faces.clear(); this.plantViews.clear(); this.prev.clear(); this.bits = [];
    if (this.path.length) { this.oldPath = this.path; this.path = []; }
    this.lead = null; this.breath = null; this.queued = null; this.swell = 0; this.fired = []; this.clearGuide();
    this.acc = this.freeze = this.slowT = this.trauma = this.push = 0; this.slowTo = 1; this.endIn = -1; this.idle = 0;
    this.settle = 0;
    for (const b of this.beds) { b.at = -1; b.shown = false; for (const i of b.imgs) i.setVisible(false); }
    this.shownBloom = -1; this.sown = 0;
    this.sound2.slow(false);
    const L = this.level.launcher; this.cupPos = { x: L.x, y: L.y }; this.cupVel = { x: 0, y: 0 }; this.fly = { x: L.x + 0.7, y: L.y + 0.7 };
    this.remember();
    this.hud.end(null);
    this.hud.update(this.sim, this.selected);
    this.draw(1);
    this.retryMs = performance.now() - t0;
  }

  select(k: SeedKind): void { if (this.sim.left[k] > 0) { this.selected = k; this.hud.update(this.sim, k); this.sound2.tap(); } }

  // ---------------------------------------------------------------- aiming: the finger leads a firefly, the seed will fly through it

  /** CSS pixels per metre of garden */
  get pxPerMetre(): number { return (this.view.zoom * PX * this.game.canvas.clientWidth) / this.scale.width; }
  /** the point under the finger (CSS pixels), in metres from the launcher */
  spotAt(x: number, y: number, W: number, H: number): Spot {
    const m = this.pxPerMetre, L = this.level.launcher;
    return { x: (x - W / 2) / m + this.level.world.width / 2 - L.x, y: (H - y) / m - GROUND_SHOWN - L.y };
  }
  private get canAim(): boolean { return !this.sim.seed && !this.breath && (this.sim.phase === 'ready' || this.sim.phase === 'moving') && this.sim.left[this.selected] > 0; }
  aimStart(): void { if (this.canAim) { this.lead = { x: 0, y: 0 }; this.queued = null; this.lastTick = 0; } }
  /** dx, dy: metres from the launcher, y up */
  aimMove(dx: number, dy: number): void {
    if (!this.lead) return;
    this.lead = { x: dx, y: dy };
    if (this.exact && this.guide?.step.shot.kind === this.selected) { // close enough to the yellow ring is exactly on it
      const w = spotOf(this.guide.step.shot), on = Math.hypot(w.x - dx, w.y - dy) < 0.8;
      if (on) this.lead = w; if (on && !this.snapped) { buzz(10); this.sound2.tap(); } this.snapped = on;
    }
    const power = shotThrough(this.selected, this.lead)?.power ?? 0, tick = Math.floor(power * 12);
    if (tick !== this.lastTick) { if (tick > this.lastTick) this.sound2.inhale(power); if (tick === 12) buzz(8); this.lastTick = tick; }
  }
  aimEnd(cancel = false): void {
    const p = this.lead; this.lead = null;
    const shot = p && !cancel ? shotThrough(this.selected, p) : null;
    if (!shot) return;
    this.oldSpot = spotOf(shot);
    if (this.sim.phase === 'ready') this.fire(shot); else this.queued = shot;
  }
  private fire(shot: Shot): void {
    this.queued = null;
    if (!this.sim.canLaunch(shot.kind)) return;
    this.breath = { t: 0, shot };
    this.sound2.launch(shot.power);
    if (!save.played) { save.played = true; store(); }
  }

  // ---------------------------------------------------------------- frame

  override update(_t: number, ms: number): void {
    if (!this.running) return;
    const real = Math.min(ms, 50) / 1000;
    this.clock += real; this.idle += real;
    // slow motion changes how often we step, never the size of a step: the shot's result is untouched
    let scale = 1;
    this.slowCool -= real;
    if (this.slowT > 0) { this.slowT -= real; scale = this.slowTo; if (this.slowT <= 0) this.sound2.slow(false); }
    else { this.slowTo = Math.min(1, this.slowTo + real * 5); scale = this.slowTo; }
    if (this.freeze > 0) { this.freeze -= real; scale = 0; }

    this.moveCup(real); this.help(real);
    // once the action is over, hurry the last wobbles along
    this.settle = this.sim.phase === 'moving' && !this.sim.seed ? this.settle + real : 0;
    if (this.settle > 3 && scale === 1) scale = 1.7;
    this.acc += real * scale;
    let n = 0;
    while (this.acc >= DT && n++ < 5) {
      this.acc -= DT;
      this.remember();
      this.sim.step();
      if (this.sim.seed && this.sim.steps % 3 === 0) { const p = this.sim.seed.body.getPosition(); this.path.push({ x: p.x, y: p.y }); if (this.sim.seed.touched < 0) { const b = this.bit('glow', p.x, p.y, 0, 0.3, 0.4, 0.16 * (TEX / 48)); if (b) { b.g = 0; b.va = 0; b.grow = -1.5; b.img.setDepth(18); } } }
      const ev = this.sim.events; this.sim.events = [];
      for (const e of ev) this.react(e);
      if (this.freeze > 0) { this.acc = 0; break; }
    }
    if (n > 5) this.acc = 0;
    if (this.queued && this.sim.phase === 'ready') this.fire(this.queued);
    this.moveBits(real * scale);
    if (this.endIn > 0 && (this.endIn -= real) <= 0) this.hud.end(this.sim.phase === 'won' ? this.sim.bloom : 0);
    this.trauma = Math.max(0, this.trauma - real * 2.4);
    const wantPush = this.sim.phase === 'won' && this.endIn > 0 && !reduced ? 1 : 0;
    this.push += (wantPush - this.push) * Math.min(1, real * 5);
    this.draw(clamp(this.acc / DT, 0, 1));
  }

  private moveCup(dt: number): void {
    const L = this.level.launcher;
    const shot = this.breath?.shot ?? this.queued ?? (this.lead && shotThrough(this.selected, this.lead));
    this.swell += ((shot && !this.breath ? shot.power : 0) - this.swell) * Math.min(1, dt * (this.breath ? 30 : 14));
    // the firefly: with the finger while aiming, else idling beside the seed
    const at = this.lead ? (shot ? spotOf(shot) : this.lead) : this.queued || this.breath || this.sim.seed ? this.oldSpot : null, q = Math.min(1, dt * (this.lead ? 45 : 7));
    const fx = at ? L.x + at.x : L.x + 0.75 + Math.sin(this.clock * 1.3) * 0.16, fy = at ? L.y + at.y : L.y + 0.72 + Math.sin(this.clock * 2.1) * 0.12;
    this.fly.x += (fx - this.fly.x) * q; this.fly.y += (fy - this.fly.y) * q;
    if (shot) { // the stalk only leans towards the spot; nothing is drawn back
      const a = (shot.angle * Math.PI) / 180, k = Math.min(1, dt * 18), lean = this.breath ? 0 : 0.3;
      this.cupPos.x += (L.x + Math.cos(a) * lean - this.cupPos.x) * k; this.cupPos.y += (L.y + Math.sin(a) * lean * 0.6 - this.cupPos.y) * k;
      this.cupVel = { x: 0, y: 0 };
    }
    if (this.breath) {
      const w = this.breath; w.t += dt;
      if (w.t >= BREATH) {
        const v = launchVelocity(w.shot.angle, w.shot.power);
        this.breath = null; this.cupPos = { x: L.x, y: L.y }; this.cupVel = { x: -v.x * 0.35, y: -v.y * 0.35 }; // recoil
        this.remember();
        this.path = [{ x: L.x, y: L.y }];
        if (this.sim.launch(w.shot)) { this.remember(); this.fired.push(w.shot); }
        this.clearGuide();
        this.acc = 0;
        const other = KINDS.find((q) => this.sim.left[q] > 0);
        if (this.sim.left[this.selected] === 0 && other) this.selected = other;
        this.hud.update(this.sim, this.selected);
        buzz(12);
      }
    } else if (!shot) { // a springy stalk, wobbling to rest
      const ax = (L.x - this.cupPos.x) * 420 - this.cupVel.x * 9, ay = (L.y - this.cupPos.y) * 420 - this.cupVel.y * 9;
      const h = Math.min(dt, 0.02);
      this.cupVel.x += ax * h; this.cupVel.y += ay * h; this.cupPos.x += this.cupVel.x * h; this.cupPos.y += this.cupVel.y * h;
    }
  }

  private remember(): void {
    const put = (b: Body) => { const p = b.getPosition(), o = this.prev.get(b); if (o) { o.x = p.x; o.y = p.y; o.a = b.getAngle(); } else this.prev.set(b, { x: p.x, y: p.y, a: b.getAngle() }); };
    for (const b of this.sim.blocks) if (b.alive) put(b.body);
    for (const m of this.sim.machines) if (m.alive) put(m.body);
    if (this.sim.seed) put(this.sim.seed.body);
    for (const p of this.sim.plants) if (p.body) put(p.body);
  }
  private pose(b: Body, k: number): Pose {
    const p = b.getPosition(), a = b.getAngle(), o = this.prev.get(b);
    return o ? { x: o.x + (p.x - o.x) * k, y: o.y + (p.y - o.y) * k, a: o.a + (a - o.a) * k } : { x: p.x, y: p.y, a };
  }

  // ---------------------------------------------------------------- what the player feels

  private react(e: SimEvent): void {
    const s = this.sound2;
    switch (e.t) {
      case 'launch': this.puff(e.x, e.y, 4, 0.3); break;
      case 'hit': {
        s.hit(e.mat, e.force);
        const k = clamp(e.force / 16, 0, 1);
        if (e.bySeed && e.force > 5 && e.mat !== 'machine') { this.freeze = Math.max(this.freeze, 0.025 + 0.035 * k); this.shake(0.2 + 0.35 * k); buzz(10 + 15 * k); }
        else if (e.force > 9) this.shake(0.25 * k);
        if (e.force > 2.5) this.puff(e.x, e.y, 2 + Math.round(k * 5), 0.35 + k * 0.5);
        if (e.mat === 'bamboo' || e.mat === 'scrap') this.chips(e.mat, e.x, e.y, Math.round(k * 5), 3);
        if (e.bySeed && e.force > 11) this.slow(0.16, 0.3, e.x, e.y);
        break;
      }
      case 'break': {
        s.break(e.mat);
        const n = Math.round(clamp(e.w * e.h * (e.mat === 'clay' ? 30 : 12), 6, 22)), c = Math.cos(e.angle), q = Math.sin(e.angle);
        for (let i = 0; i < n; i++) {
          const lx = (Math.random() - 0.5) * e.w, ly = (Math.random() - 0.5) * e.h;
          this.bit('p-' + e.mat, e.x + lx * c - ly * q, e.y + lx * q + ly * c, e.vx * 0.6 + (Math.random() - 0.4) * 6, e.vy * 0.6 + Math.random() * 5, 0.7 + Math.random() * 0.7, 0.6 + Math.random() * 0.8);
        }
        this.puff(e.x, e.y, 5, 0.7);
        this.shake(e.mat === 'scrap' ? 0.5 : 0.3);
        this.slow(e.mat === 'scrap' ? 0.24 : 0.15, 0.28, e.x, e.y);
        break;
      }
      case 'freed': {
        s.freed(); buzz(30); this.shake(0.3); this.flower(e.x, e.y, e.id); this.wake(e.x, BLOOM.machine, 0.25);
        for (let i = 0; i < 5; i++) this.bit('p-gear', e.x, e.y, (Math.random() - 0.5) * 9, 2 + Math.random() * 7, 1 + Math.random() * 0.6, 0.7 + Math.random() * 0.7);
        for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283, b = this.bit('p-petal', e.x, e.y, Math.cos(a) * (3 + Math.random() * 3), 2 + Math.sin(a) * 4, 1.3 + Math.random() * 0.8, 1 + Math.random() * 0.7); if (b) { b.g = 2.2; b.drag = 1.6; b.img.setTint([0xffcf5c, 0xff9db2, 0xfff1dc][i % 3]); } }
        this.ring(e.x, e.y, 0xffe9b8, 3.4);
        { const b = this.bit('glow', e.x, e.y, 0, 0, 0.55, 0.9 * (TEX / 48)); if (b) { b.g = 0; b.va = 0; b.grow = 1.6; b.img.setBlendMode('ADD'); } }
        this.slow(0.32, 0.22, e.x, e.y);
        break;
      }
      case 'bounce': { const v = this.plantViews.get(e.plant); if (v) { v.squash = 0.45; v.sv = 0; } s.bounce(); buzz(15); this.ring(e.x, e.y, 0xff9db2, 2); this.shake(0.2); break; }
      case 'root': s.grow(e.kind); this.wake(e.x, BLOOM.plant, 0.3); if (e.kind === 'root') { this.shake(0.3); buzz(25); this.puff(e.x, 0.1, 8, 0.9); } this.puff(e.x, e.y + 0.1, 6, 0.6); for (let i = 0; i < 7; i++) this.bit('leaf', e.x, e.y + 0.2, (Math.random() - 0.5) * 5, 2 + Math.random() * 3, 0.7, 0.5); break;
      case 'grab': s.grab(); this.ring(e.x, e.y, 0xa8e6a1, 1.3); break;
      case 'sow': { // the seeds that were not needed fly out and are sown
        const n = this.sown++, L = this.level.launcher, T = 0.75, b = this.bit('seed-' + this.spareKind(n), L.x, L.y, (e.x - L.x) / T, (GRAVITY * T) / 2 - L.y / T, T, 0.8);
        if (b) { b.drag = 0; b.img.setDepth(27); }
        this.wake(e.x, this.level.spread / 2, T - 0.05 + n * 0.12); break;
      }
      case 'splash': s.splash(); for (let i = 0; i < 12; i++) this.bit('p-drop', e.x + (Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 4, 3 + Math.random() * 5, 0.6 + Math.random() * 0.3, 0.6 + Math.random() * 0.8); this.ring(e.x, -0.3, 0xffffff, 2); break;
      case 'lost': s.hit('ground', 3); break;
      case 'ready': this.idle = 0; this.hud.update(this.sim, this.selected); break;
      case 'won': {
        const best = save.best[this.level.id] ?? 0; if (e.bloom > best) { save.best[this.level.id] = e.bloom; store(); }
        const d = [...this.sim.machines].reverse().find((m) => !m.alive); if (d) this.slowCool = 0;
        this.slow(0.55, 0.16, this.focus.x, this.focus.y);
        this.endIn = 2.1; this.hud.update(this.sim, this.selected); break;
      }
      case 'failed': s.fail(); this.endIn = 0.35; this.hud.update(this.sim, this.selected); break;
    }
  }

  /** These beds come into flower, spreading outwards from x. */
  private wake(x: number, r: number, delay: number): void {
    this.sim.beds.forEach((b, i) => { const d = Math.abs(b.x - x), v = this.beds[i]; if (b.bloom && v.at < 0 && d <= r) v.at = this.clock + delay + d * 0.09; });
  }
  private spareKind(n: number): SeedKind { let k = n; for (const s of KINDS) { if (k < this.sim.left[s]) return s; k -= this.sim.left[s]; } return 'vine'; }

  private shake(v: number): void { if (!reduced) this.trauma = Math.min(0.8, Math.max(this.trauma, v)); }
  private slow(dur: number, to: number, x: number, y: number): void {
    this.focus = { x, y };
    if (this.slowCool > 0 || reduced) return;
    this.slowT = dur; this.slowTo = to; this.slowCool = dur + 0.7; this.sound2.slow(true);
  }

  private bit(key: string, x: number, y: number, vx: number, vy: number, life: number, s: number): Bit | null {
    if (this.bits.length > 170) return null;
    const img = this.spare.pop() ?? this.add.image(0, 0, key);
    img.setTexture(key).setBlendMode('NORMAL').setVisible(true).setAlpha(1).clearTint().setDepth(22).setOrigin(0.5);
    const b: Bit = { img, x, y, vx, vy, va: (Math.random() - 0.5) * 16, life, max: life, g: GRAVITY, grow: 0, s, drag: 0.3 };
    img.rotation = Math.random() * 6; this.bits.push(b);
    return b;
  }
  private chips(mat: 'bamboo' | 'scrap', x: number, y: number, n: number, v: number): void { for (let i = 0; i < n; i++) this.bit('p-' + mat, x, y, (Math.random() - 0.5) * v * 2, Math.random() * v * 1.4, 0.5 + Math.random() * 0.4, 0.4 + Math.random() * 0.5); }
  private puff(x: number, y: number, n: number, s: number): void { for (let i = 0; i < n; i++) { const b = this.bit('p-dust', x, y, (Math.random() - 0.5) * 3, Math.random() * 1.6, 0.35 + Math.random() * 0.35, s * (0.7 + Math.random() * 0.6) * (TEX / 48)); if (b) { b.g = -0.6; b.drag = 3; b.grow = 1.6; b.va = 0; } } }
  private ring(x: number, y: number, tint: number, size: number): void { const b = this.bit('ring', x, y, 0, 0, 0.38, 0.35 * (TEX / 96)); if (b) { b.g = 0; b.va = 0; b.grow = size * 3; b.img.setTint(tint); } }
  private recycle(b: Bit): void { b.img.setVisible(false); this.spare.push(b.img); }
  private moveBits(dt: number): void {
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i];
      b.life -= dt;
      if (b.life <= 0) { this.recycle(b); this.bits.splice(i, 1); continue; }
      const d = Math.max(0, 1 - b.drag * dt);
      b.vx *= d; b.vy = b.vy * d - b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.y < 0.05 && b.vy < 0 && b.g > 0) { b.y = 0.05; b.vy *= -0.35; b.vx *= 0.6; b.va *= 0.5; }
      b.s += b.s * b.grow * dt;
      b.img.setPosition(b.x * PX, -b.y * PX).setScale(b.s * (PX / TEX)).setAlpha(Math.min(1, (b.life / b.max) * 2.2));
      b.img.rotation += b.va * dt;
    }
  }

  // ---------------------------------------------------------------- drawing

  private draw(k: number): void {
    const cam = this.cameras.main, t = this.trauma * this.trauma, z = this.view.zoom * (1 + 0.13 * this.push);
    const fx = (this.focus.x * PX - this.view.cx) * 0.13 * this.push, fy = (-this.focus.y * PX - this.view.cy) * 0.13 * this.push;
    cam.setZoom(z);
    cam.centerOn(this.view.cx + fx + Math.sin(this.clock * 71) * t * 11, this.view.cy + fy + Math.sin(this.clock * 89 + 1) * t * 11);
    this.drawBlocks(k); this.drawMachines(k); this.drawPlants(k); this.drawAmbience(); this.drawLauncher(k); this.drawShades(); this.drawTrails();
  }

  private place(img: Img, p: Pose): void { img.setPosition(p.x * PX, -p.y * PX).setRotation(-p.a); }

  private drawBlocks(k: number): void {
    for (const b of this.sim.blocks) {
      let img = this.sprites.get(b.id);
      if (!b.alive) { if (img) { img.destroy(); this.sprites.delete(b.id); } continue; }
      const key = blockTexture(this.textures, b.mat, b.w, b.h, b.hp < b.maxHp * 0.62);
      if (!img) { img = this.pic(key, 10); this.sprites.set(b.id, img); }
      else if (img.texture.key !== key) img.setTexture(key);
      this.place(img, this.pose(b.body, k));
    }
  }

  private drawMachines(k: number): void {
    const seed = this.sim.seed?.body.getPosition() ?? (this.lead || this.breath ? this.fly : null);
    for (const m of this.sim.machines as Machine[]) {
      let img = this.sprites.get(m.id), f = this.faces.get(m.id);
      if (!m.alive) { if (img) { img.destroy(); this.sprites.delete(m.id); f?.pupil.destroy(); f?.lid.destroy(); f?.glow.destroy(); this.faces.delete(m.id); } continue; }
      if (!img || !f) { img = this.pic('machine-' + m.look, 12).setScale((PX / TEX) * m.size); f = { pupil: this.pic('pupil', 13), lid: this.pic('lid-' + m.look, 13), glow: this.add.image(0, 0, 'glow').setDepth(13.5).setBlendMode('ADD'), blink: 1 + Math.random() * 3 }; this.sprites.set(m.id, img); this.faces.set(m.id, f); }
      const p = this.pose(m.body, k); this.place(img, p);
      const c = Math.cos(p.a), n = Math.sin(p.a), ex = p.x - 0.13 * n, ey = p.y + 0.13 * c;
      let lx = Math.sin(this.clock * 0.7 + m.id) * 0.05, ly = -0.01;
      if (seed) { const dx = seed.x - ex, dy = seed.y - ey, d = Math.sqrt(dx * dx + dy * dy) || 1; lx = (dx / d) * 0.085; ly = (dy / d) * 0.085; }
      f.pupil.setPosition((ex + lx) * PX, -(ey + ly) * PX).setScale((PX / TEX) * (this.sim.seed ? 0.78 : 1));
      const night = this.level.theme === 'dusk';
      f.glow.setDepth(night ? 11.5 : 13.5).setPosition(ex * PX, -ey * PX).setScale((night ? 0.95 : 0.5) * (PX / 48)).setAlpha((night ? 0.8 : 0.16) + Math.sin(this.clock * 2.3 + m.id) * (night ? 0.1 : 0.04));
      f.blink -= 0.016; if (f.blink < -0.12) f.blink = 1.5 + Math.random() * 3;
      f.lid.setPosition(ex * PX, -ey * PX).setRotation(-p.a).setVisible(f.blink < 0);
      if (m.look === 0 && Math.random() < 0.02) { const b = this.bit('p-dust', p.x + 0.2 * c - 0.75 * n, p.y + 0.2 * n + 0.75 * c, 0.2, 0.9, 1.2, 0.55); if (b) { b.g = -0.2; b.drag = 0.5; b.grow = 0.8; b.va = 0; b.img.setAlpha(0.6); } }
    }
  }

  private drawPlants(k: number): void {
    const g = this.vines; g.clear();
    const seen = new Set<number>();
    for (const p of this.sim.plants) {
      seen.add(p.id);
      const h = this.pose(p.host, k), c = Math.cos(h.a), n = Math.sin(h.a), x = h.x + p.lx * c - p.ly * n, y = h.y + p.lx * n + p.ly * c, a = h.a + p.la;
      if (p.kind === 'vine') { this.drawBridge(p); continue; }
      if (p.kind === 'root') { this.drawRoot(p, x, y); continue; }
      let v = this.plantViews.get(p.id);
      if (!v || !v.cap) { v = { stem: this.pic('stem', 14).setOrigin(0.5, 0.98), cap: this.pic('cap', 15).setOrigin(0.5, 0.78), squash: 0, sv: 0 }; this.plantViews.set(p.id, v); }
      v.sv += (-v.squash * 520 - v.sv * 11) / 60; v.squash += v.sv / 60;
      const t = clamp(p.age / 26, 0, 1), grow = t < 1 ? 1 - Math.pow(1 - t, 3) * Math.cos(t * 9) : 1, s = Math.max(0.02, grow), q = v.squash;
      v.stem.setPosition(x * PX, -y * PX).setRotation(-a).setScale((PX / TEX) * s, (PX / TEX) * s * (0.92 - q));
      if (!v.cap) continue;
      const top = MUSHROOM.stem * s * (0.95 - q);
      v.cap.setPosition((x - Math.sin(a) * top) * PX, -(y + Math.cos(a) * top) * PX).setRotation(-a).setScale((PX / TEX) * s * (0.96 + q * 0.35), (PX / TEX) * s * (0.8 - q * 0.6));
    }
    for (const [id, v] of this.plantViews) if (!seen.has(id)) { v.stem.destroy(); v.cap?.destroy(); this.plantViews.delete(id); }
  }

  /** Where a machine falls silent, the garden takes the spot back. */
  private flower(x: number, y: number, id: number): void {
    let g = 0; for (const t of this.level.terrain ?? []) { const top = t.y + t.h / 2; if (Math.abs(t.x - x) < t.w / 2 && top < y) g = Math.max(g, top); }
    this.flowers.push({ img: this.pic('flower-' + (id % 3), 8).setOrigin(0.5, 0.97).setPosition(x * PX, -(g - 0.05) * PX).setScale(0.001), t: -0.25 });
  }
  /** Cut-paper depth: every solid thing drops a soft copy of itself behind it, and darkens the ground it stands on. */
  private drawShades(): void {
    const solid: Img[] = [...this.sprites.values(), this.bulb, this.cup, this.seedImg];
    for (const v of this.plantViews.values()) { if (v.cap) solid.push(v.stem); if (v.cap) solid.push(v.cap); }
    const keep = new Set(solid);
    for (const [o, s] of this.shades) if (!keep.has(o)) { s.destroy(); this.shades.delete(o); }
    for (const o of solid) {
      let s = this.shades.get(o);
      if (!s) { s = this.add.image(0, 0, o.texture.key).setDepth(8.5).setTint(0x1a0d26).setAlpha(0.26); this.shades.set(o, s); }
      if (s.texture.key !== o.texture.key) s.setTexture(o.texture.key);
      s.setOrigin(o.originX, o.originY).setPosition(o.x + 0.11 * PX, o.y + 0.13 * PX).setRotation(o.rotation).setScale(o.scaleX, o.scaleY).setVisible(o.visible);
    }
    let n = 0;
    const floor = (x: number, y: number, half: number) => {
      if ((this.level.ponds ?? []).some((p) => Math.abs(p.x - x) < p.w / 2)) return;
      let g = 0; for (const t of this.level.terrain ?? []) if (Math.abs(t.x - x) < t.w / 2 && y > t.y) g = Math.max(g, t.y + t.h / 2);
      const up = y - g; if (up > 2.2 || up < -0.3) return;
      const f = (this.floors[n] ??= this.add.image(0, 0, 'floor-shade').setDepth(9.5)); n++;
      f.setVisible(true).setPosition(x * PX, -(g - 0.03) * PX).setScale((half + 0.35) * (PX / 48), 0.85 * (PX / 48)).setAlpha(0.75 * (1 - Math.max(0, up) / 2.2));
    };
    const under = (b: Body, w: number, h: number) => { const p = b.getPosition(), c = Math.abs(Math.cos(b.getAngle())), q = Math.abs(Math.sin(b.getAngle())); floor(p.x, p.y - (w * q + h * c) / 2, (w * c + h * q) / 2); };
    for (const b of this.sim.blocks) if (b.alive) under(b.body, b.w, b.h);
    for (const m of this.sim.machines) if (m.alive) under(m.body, m.size, m.size);
    if (this.sim.seed) under(this.sim.seed.body, 0.68, 0.68);
    floor(this.level.launcher.x, 0, 1);
    for (; n < this.floors.length; n++) this.floors[n].setVisible(false);
  }

  private drawAmbience(): void {
    const dt = 1 / 60;
    for (const [i, s] of this.scenery.entries()) s.img.setRotation(s.base + Math.sin(this.clock * 0.9 + i * 0.8) * s.sway);
    for (const f of this.flowers) { f.t += dt; const t = clamp(f.t / 0.7, 0, 1), s = t <= 0 ? 0.001 : 1 - Math.pow(1 - t, 3) * Math.cos(t * 8); f.img.setScale((PX / TEX) * s).setRotation(Math.sin(this.clock * 1.4 + f.img.x) * 0.05); }
    let open = 0;
    this.beds.forEach((b, i) => {
      if (b.at < 0 || this.clock < b.at) return;
      open++;
      if (!b.shown) { b.shown = true; for (const g of b.imgs) g.setVisible(true); const at = this.sim.beds[i]; if (i % 2) { const p = this.bit('p-petal', at.x, at.y + 0.5, (Math.random() - 0.5) * 2, 2 + Math.random() * 2, 0.8, 0.8); if (p) { p.g = 3; p.drag = 1.5; p.img.setTint([0xffcf5c, 0xff9db2, 0xfff1dc][i % 3]); } } }
      const t = clamp((this.clock - b.at) / 0.6, 0, 1), s = t >= 1 ? 1 : 1 - Math.pow(1 - t, 3) * Math.cos(t * 8), sway = Math.sin(this.clock * 1.7 + i * 0.6) * 0.035;
      for (const g of b.imgs) g.setScale((PX / TEX) * (0.6 + 0.4 * s), (PX / TEX) * Math.max(0.05, s)).setRotation(sway);
    });
    const pct = Math.round((100 * open) / Math.max(1, this.beds.length));
    if (pct !== this.shownBloom) { if (pct > this.shownBloom && pct > 0) this.sound2.petal(Math.floor(pct / 10)); this.shownBloom = pct; this.hud.bloom(pct); }
    const w = this.level.world.width, dusk = this.level.theme === 'dusk';
    for (const m of this.motes) { const u = this.clock * 0.25 + m.s, x = (m.x + this.clock * 0.18) % (w + 4) - 2; m.img.setPosition((x + Math.sin(u * 2.1) * 0.7) * PX, -(m.y + Math.sin(u * 1.7) * 0.6) * PX).setScale(dusk ? 0.5 : 0.28).setAlpha(dusk ? 0.35 + 0.35 * Math.sin(u * 7) : 0.45); }
  }

  private leaf(x: number, y: number, a: number, s: number, col: number = C.leaf): void {
    const dx = Math.cos(a) * s, dy = Math.sin(a) * s, nx = -dy * 0.32, ny = dx * 0.32;
    this.vines.fillStyle(col).fillPoints([[0, 0], [0.3, 1], [0.6, 0.9], [1, 0], [0.6, -0.9], [0.3, -1]].map(([u, w]) => new Phaser.Math.Vector2((x + dx * u + nx * w) * PX, -(y + dy * u + ny * w) * PX)), true);
  }
  private line(pts: number[][], w: number, col: number, alpha = 1): void { const g = this.vines; g.lineStyle(w * PX, col, alpha).beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x * PX, -y * PX) : g.moveTo(x * PX, -y * PX))); g.strokePath(); }

  /** Two twisted vines with a leafy deck. Bright beads run along it, the way it will carry a seed. */
  private drawBridge(p: Plant): void {
    const o = p.body!.getPosition(), L = p.length, g = this.vines, n = Math.max(2, Math.round(L * 5));
    if (L <= 0) { for (const a of [0.6, 1.57, 2.5]) this.leaf(o.x, o.y, a, 0.05 * p.age, C.vine); return; }
    const wave = (ph: number, amp: number) => Array.from({ length: n + 1 }, (_, i) => { const u = (i / n) * L; return [o.x + u, o.y - 0.1 + Math.sin(u * 5 + ph) * amp * Math.min(1, u * 2, (L - u) * 2 + 0.3)]; });
    for (let u = 0.45; u < L - 0.1; u += 0.7) this.leaf(o.x + u, o.y - 0.14, -1.2 + Math.sin(this.clock * 1.6 + u) * 0.18, 0.42, Math.round(u / 0.7) % 2 ? C.vine : C.vineDark);
    this.line([[o.x - 0.05, o.y - 0.12], [o.x + L, o.y - 0.12]], 0.3, 0x1d5238);
    this.line(wave(0, 0.1), 0.14, C.vineDark); this.line(wave(3.14, 0.1), 0.14, C.vine);
    this.line([[o.x + 0.1, o.y + 0.02], [o.x + L, o.y + 0.02]], 0.17, 0x1d5238); this.line([[o.x + 0.12, o.y + 0.035], [o.x + L - 0.03, o.y + 0.035]], 0.1, 0xa8e6a1);
    for (let u = 0.3; u < L; u += 0.7) this.leaf(o.x + u, o.y + 0.04, 0.7, 0.2, C.leaf);
    if (p.done) for (let i = 0; i < 4; i++) { const u = (((this.clock * 0.35 + i / 4) % 1) * L); g.fillStyle(0xfff6c9, 0.9 * Math.min(1, u * 2, (L - u) * 2)).fillCircle((o.x + u) * PX, -(o.y + 0.04) * PX, 0.055 * PX); }
    for (const a of [2.6, 2.1, 1.6]) this.leaf(o.x, o.y, a, 0.45, a > 2 ? C.vine : C.leaf); // where it is rooted
    this.leaf(o.x + L - 0.05, o.y, 0.9, 0.3); this.leaf(o.x + L - 0.05, o.y - 0.05, -0.6, 0.3, C.vine);
  }

  /** Roots shoot out to everything within reach, pull it apart, and stay behind as a knotted stump. */
  private drawRoot(p: Plant, x: number, y: number): void {
    const bark = 0x8a5d3d, dark = 0x4a2c24, light = 0xc9986a;
    const arm = (tx: number, ty: number, u: number, w: number, ph: number) => {
      const dx = tx - x, dy = ty - y - 0.1, N = 10, pts: number[][] = [];
      for (let i = 0; i <= Math.ceil(N * u); i++) { const t = Math.min(i / N, u), b = Math.sin(t * 3.14) * 0.22; pts.push([x + dx * t - dy * b * 0.6 + Math.sin(t * 11 + ph) * 0.05, y + 0.1 + dy * t + Math.abs(dx) * b * 0.5]); }
      if (pts.length < 2) return;
      this.line(pts, w + 0.07, dark); this.line(pts, w, bark); this.line(pts.map(([a, b]) => [a - 0.02, b + 0.03]), w * 0.3, light);
    };
    p.prey.forEach((q, i) => {
      const hit = ROOT.from + i * ROOT.every, u = p.age < hit ? clamp((p.age - hit + 16) / 16, 0, 1) : clamp(1 - (p.age - hit) / 26, 0.38, 1);
      if (u > 0) arm(q.x, q.y, u, 0.13, i);
    });
    const s = clamp(p.age / 14, 0, 1);
    for (const [a, l] of [[0.25, 0.75], [0.9, 0.6], [1.5, 0.7], [2.2, 0.62], [2.9, 0.75]]) arm(x + Math.cos(a) * l, y + Math.sin(a) * l * 0.8, s, 0.12, a);
    this.vines.fillStyle(dark).fillEllipse(x * PX, -(y + 0.12) * PX, 0.62 * s * PX, 0.4 * s * PX); this.vines.fillStyle(bark).fillEllipse(x * PX, -(y + 0.13) * PX, 0.52 * s * PX, 0.31 * s * PX);
    this.leaf(x + 0.05, y + 0.28, 1.2, 0.34 * s); this.leaf(x - 0.05, y + 0.28, 2.0, 0.28 * s, C.vine);
  }

  private drawLauncher(k: number): void {
    const L = this.level.launcher, p = this.cupPos, g = this.stalk, bx = L.x, by = 1.42;
    const dx = p.x - L.x, shot = this.breath?.shot ?? this.queued ?? (this.lead && shotThrough(this.selected, this.lead));
    g.clear();
    // stalk
    const mx = (bx + p.x) / 2 + -dx * 0.3, my = by + (p.y - by) * 0.5 + 0.7;
    for (const [w, col, off] of [[0.34, 0x1a0d26, 0.11], [0.36, 0x1d5238, 0], [0.28, C.vineDark, 0], [0.2, C.vine, 0], [0.06, C.leaf, -0.03]] as const) {
      g.lineStyle(w * PX, col, off > 0 ? 0.22 : 1).beginPath();
      for (let i = 0; i <= 16; i++) { const u = i / 16, q = 1 - u, x = q * q * bx + 2 * q * u * mx + u * u * p.x, y = q * q * by + 2 * q * u * my + u * u * (p.y - 0.4); const sx = (x + off) * PX, sy = -(y - (off > 0 ? off : 0)) * PX; if (i) g.lineTo(sx, sy); else g.moveTo(sx, sy); }
      g.strokePath();
    }
    if (this.breath) { // the breath on its way up
      const u = clamp(this.breath.t / BREATH, 0, 1), q = 1 - u, x = q * q * bx + 2 * q * u * mx + u * u * p.x, y = q * q * by + 2 * q * u * my + u * u * (p.y - 0.4), r = (0.22 + 0.14 * this.breath.shot.power) * PX;
      for (const [d, col] of [[4, 0x1d5238], [0, C.vine]] as const) g.fillStyle(col, 1).fillEllipse(x * PX, -y * PX, r * 2 + d, r * 2.3 + d);
    }
    const aim = shot ? (shot.angle * Math.PI) / 180 : null;
    this.cup.setPosition(p.x * PX, -p.y * PX).setRotation(aim === null ? clamp(this.cupVel.x * 0.02, -0.5, 0.5) : Math.PI / 2 - aim);
    const idle = Math.sin(this.clock * 2) * 0.012, sx = 1 - idle + 0.3 * this.swell, sy = 1 + idle + 0.16 * this.swell; // cheeks full of air
    this.bulb.setScale((PX / TEX) * sx, (PX / TEX) * sy);
    const look = this.sim.seed ? this.pose(this.sim.seed.body, k) : aim !== null ? this.fly : { x: L.x + 9, y: 2 };
    const ld = Math.sqrt((look.x - L.x) ** 2 + (look.y - 0.6) ** 2) || 1;
    this.eyes.forEach((e, i) => e.setPosition((L.x + (i ? 0.24 : -0.24) * sx + ((look.x - L.x) / ld) * 0.05) * PX, -(0.62 - 0.1 * sy + ((look.y - 0.6) / ld) * 0.06) * PX).setScale((PX / TEX) * 0.82));

    const s = this.sim.seed;
    if (s) {
      const o = this.pose(s.body, k), v = s.body.getLinearVelocity(), sp = v.length(), str = s.touched < 0 ? clamp(sp / 90, 0, 0.18) : 0;
      this.seedImg.setTexture('seed-' + s.kind).setVisible(true).setPosition(o.x * PX, -o.y * PX);
      this.seedImg.setRotation(str > 0.02 ? -Math.atan2(v.y, v.x) : -o.a).setScale((PX / TEX) * (1 + str), (PX / TEX) * (1 - str * 0.7));
    } else {
      const kind = this.breath?.shot.kind ?? this.queued?.kind ?? this.selected, has = this.breath || (this.sim.left[kind] > 0 && this.sim.phase !== 'won' && this.sim.phase !== 'failed');
      this.seedImg.setTexture('seed-' + kind).setVisible(!!has).setPosition(p.x * PX, -(p.y + 0.02) * PX).setRotation(aim === null ? 0 : -aim).setScale(PX / TEX);
    }

    // a hand shows how to lead the firefly into the ring
    this.demo = null;
    const show = this.exact && !!this.guide && !this.lead && !this.breath && this.sim.phase === 'ready' && this.idle > 0.7, end = show ? spotOf(this.guide!.step.shot) : { x: 0, y: 0 };
    this.hand.setVisible(show);
    if (show) {
      const u = (this.idle - 0.7) % 2.9, m = clamp((u - 0.35) / 0.95, 0, 1), e = m * m * (3 - 2 * m), up = u > 2, q = { x: 0.75 + (end.x - 0.75) * e, y: 0.72 + (end.y - 0.72) * e };
      if (!up) this.fly = { x: L.x + q.x, y: L.y + q.y };
      if (m > 0 && !up) this.demo = shotThrough(this.selected, q);
      this.hand.setPosition((L.x + q.x + 0.12) * PX, -(L.y + q.y - 0.16) * PX).setAlpha(up ? clamp(1 - (u - 2) * 4, 0, 1) : clamp(u * 4, 0, 1)).setScale((PX / TEX) * (up ? 1.12 : 1));
    }
    const on = this.sim.phase !== 'won' && this.sim.phase !== 'failed', f = this.fly, beat = 0.55 + 0.45 * Math.abs(Math.sin(this.clock * 38)), big = this.lead ? 1.5 : 1.15;
    this.firefly.setVisible(on).setPosition(f.x * PX, -f.y * PX).setScale((PX / TEX) * big);
    this.flyGlow.setVisible(on).setPosition(f.x * PX, -(f.y - 0.1) * PX).setScale((PX / 48) * (0.42 + 0.05 * Math.sin(this.clock * 6)) * big).setAlpha(0.9);
    this.wings.forEach((w, i) => w.setVisible(on).setPosition(f.x * PX, -(f.y + 0.05) * PX).setRotation((i ? 0.75 : -0.75) * beat).setScale((PX / TEX) * big));
  }

  private drawTrails(): void {
    const g = this.trail, a = this.aimG, L = this.level.launcher;
    g.clear(); a.clear();
    const live = this.sim.seed || (this.path.length > 1);
    if (this.oldPath.length && !this.sim.seed && !live) this.dots(g, this.oldPath, 0.85);
    this.dots(g, this.path, 0.95);
    if (this.oldSpot && !this.sim.seed) { // where the firefly was last time
      const x = (L.x + this.oldSpot.x) * PX, y = -(L.y + this.oldSpot.y) * PX, on = this.lead ? 1 : 0.6, r = 0.3 * PX;
      g.lineStyle(8, C.dot, on * 0.75).strokeCircle(x, y, r); g.lineStyle(4, C.paper, on).strokeCircle(x, y, r);
    }
    this.drawGuide();
    const shot = this.lead ? shotThrough(this.selected, this.lead) : this.demo;
    if (shot) this.aimDots(launchVelocity(shot.angle, shot.power));
  }
  /** The way the seed will fly, up to the first thing it touches. Black with a white rim, so it reads on a pale morning and on a dark night alike. */
  private aimDots(v: { x: number; y: number }): void {
    const L = this.level.launcher, g = this.aimG, at: [number, number, number][] = [], T = LEAD / 11, r = SEED_R * 0.95;
    let px = L.x, py = L.y, hit = false, cap = false;
    for (let i = 1; i <= 46 && !hit; i++) {
      const t = i * T, x = L.x + v.x * t, y = L.y + v.y * t - 0.5 * GRAVITY * t * t, d = Math.hypot(x - px, y - py) || 1, nx = (-(y - py) / d) * r, ny = ((x - px) / d) * r, fx = ((x - px) / d) * r, fy = ((y - py) / d) * r;
      for (const s of [-0.8, 0, 0.8]) this.sim.world.rayCast(new Vec2(px + nx * s, py + ny * s), new Vec2(x + nx * s + fx, y + ny * s + fy), (f) => { if (f.getFilterCategoryBits() === 2) return -1; hit = true; cap = (f.getUserData() as { kind?: string } | null)?.kind === 'mushroom' && y < py; return 0; });
      if (y < -0.2) hit = true;
      if (!hit && i !== 11) at.push([x * PX, -y * PX, (i < 11 ? 0.17 - i * 0.007 : 0.075) * PX]);
      px = x; py = y;
    }
    if (cap) this.jump(px, py); else if (hit && py > 0) this.sprout(px, py);
    for (const [x, y, q] of at) g.fillStyle(0xffffff, 1).fillCircle(x, y, q + 0.055 * PX);
    for (const [x, y, q] of at) g.fillStyle(C.dot, 1).fillCircle(x, y, q);
  }

  // ---------------------------------------------------------------- help

  /** An arrow that bobs above a point. */
  private arrow(x: number, y: number): void {
    const g = this.aimG, b = y + 0.25 + 0.14 * Math.sin(this.clock * 5), p = (dx: number, dy: number) => new Phaser.Math.Vector2((x + dx) * PX, -(b + dy) * PX);
    const pts = [p(0, 0), p(-0.34, 0.38), p(-0.13, 0.38), p(-0.13, 0.85), p(0.13, 0.85), p(0.13, 0.38), p(0.34, 0.38)];
    g.lineStyle(9, C.dot, 1).strokePoints(pts, true, true); g.fillStyle(0xffcf5c, 1).fillPoints(pts, true);
  }
  private halo(x: number, y: number, r: number, dash = false): void {
    const g = this.aimG;
    for (const [w, c] of [[10, C.dot], [5, 0xffcf5c]] as const) {
      g.lineStyle(w, c, 1);
      if (!dash) g.strokeCircle(x * PX, -y * PX, r * PX);
      else for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2 + this.clock * 0.3; g.beginPath(); g.arc(x * PX, -y * PX, r * PX, a, a + 0.2); g.strokePath(); }
    }
  }
  /** The jump a mushroom gives to whatever lands on it: always the same, so it can be shown before it happens. */
  private jump(x: number, y: number): void {
    const g = this.aimG, v = JUMP, at: [number, number][] = []; let px = x, py = y, hit = false;
    for (let i = 1; i <= 50 && !hit; i++) {
      const t = i * 0.05, qx = x + v.x * t, qy = y + v.y * t - 0.5 * GRAVITY * t * t;
      this.sim.world.rayCast(new Vec2(px, py), new Vec2(qx, qy), (f) => { if (f.getFilterCategoryBits() === 2 || (i < 5 && (f.getUserData() as { kind?: string } | null)?.kind === 'mushroom')) return -1; hit = true; return 0; });
      if (qy < 0) hit = true;
      if (!hit && i % 2 === 0) at.push([qx, qy]);
      px = qx; py = qy;
    }
    for (const [d, c] of [[0.055, 0xffffff], [0, 0xd6336c]] as const) for (const [a, b] of at) g.fillStyle(c, 1).fillCircle(a * PX, -b * PX, (0.085 + d) * PX);
  }
  /** What will grow where the path ends: nothing is left to guess. Only on top of something; a seed that meets a wall or a plant drops or travels on. */
  private sprout(x: number, y: number): void {
    let top = -1; const g = this.aimG, kind = this.breath?.shot.kind ?? this.selected;
    this.sim.world.rayCast(new Vec2(x, y + 0.3), new Vec2(x, y - 0.9), (f, p, n, u) => { if (f.getFilterCategoryBits() === 2) return -1; const t = (f.getBody().getUserData() as { type?: string } | null)?.type; top = n.y > 0.7 && t !== 'plant' && t !== 'machine' ? p.y : -1; return u; });
    if (top < 0) return;
    if (kind === 'mushroom') this.jump(x, top + 1.3);
    for (const [d, c, a] of [[0.07, C.dot, 0.9], [0, kind === 'mushroom' ? 0xff7f9c : kind === 'root' ? 0xc9986a : C.leaf, 1]] as const) {
      g.lineStyle((0.12 + d) * PX, c, a).fillStyle(c, a);
      if (kind === 'mushroom') g.fillEllipse(x * PX, -(top + 0.62) * PX, (2.1 + d * 2) * PX, (0.5 + d * 2) * PX).fillRect((x - 0.14 - d) * PX, -(top + 0.5) * PX, (0.28 + d * 2) * PX, 0.5 * PX);
      else if (kind === 'root') for (const s of [-0.9, -0.45, 0, 0.45, 0.9]) g.lineBetween(x * PX, -top * PX, (x + s) * PX, -(top + 0.75 - Math.abs(s) * 0.5) * PX);
      else { let far = BRIDGE.max; this.sim.world.rayCast(new Vec2(x + 0.1, top + 0.22), new Vec2(x + BRIDGE.max, top + 0.22), (f, _p, _n, u) => { if (f.getFilterCategoryBits() === 2) return -1; far = u * BRIDGE.max; return u; }); g.lineBetween(x * PX, -(top + 0.05) * PX, (x + far) * PX, -(top + 0.05) * PX); }
    }
  }
  private drawGuide(): void {
    if (this.sim.phase !== 'ready' || this.breath) return;
    const h = this.guide, L = this.level.launcher;
    // what this is all about: the machines
    if (h ? h.step.goal && !h.step.via : !this.sim.shotsUsed && !this.lead) for (const m of this.sim.machines) if (m.alive) { const p = m.body.getPosition(); if (!h || Math.hypot(p.x - h.step.goal!.x, p.y - h.step.goal!.y) < 1.5) this.arrow(p.x, p.y + 0.75); }
    if (!h) return;
    if (h.step.via) this.arrow(h.step.via.x, h.step.via.y + 0.25); // one arrow, and it always means "here"
    const p = h.step.goal ? null : h.step.plant;
    if (p) {
      if (this.lead && this.selected === p.kind) { /* the path already shows what will grow */ }
      else if (p.kind === 'vine') { // where the bridge will be
        const g = this.aimG; for (const [w, c] of [[0.3, C.dot], [0.18, C.leaf]] as const) for (let u = 0; u < p.length; u += 0.55) g.lineStyle(w * PX, c, 0.9).lineBetween((p.x + u) * PX, -(p.y + 0.02) * PX, (p.x + Math.min(u + 0.33, p.length)) * PX, -(p.y + 0.02) * PX);
      } else if (p.kind === 'root') this.halo(p.x, p.y + 0.2, ROOT.reach, true);
      else { this.jump(p.x, p.y + 1.3); const g = this.aimG; for (const [d, c] of [[0.07, C.dot], [0, 0xff7f9c]] as const) g.fillStyle(c, 0.8).fillEllipse(p.x * PX, -(p.y + 0.62) * PX, (2.3 + d * 2) * PX, (0.62 + d * 2) * PX); }
      if (!h.step.via) this.arrow(p.x, p.y + (p.kind === 'mushroom' ? 1 : 0.35));
    }
    if (this.exact) { const w = spotOf(h.step.shot); this.halo(L.x + w.x, L.y + w.y, 0.52 + 0.06 * Math.sin(this.clock * 6)); }
  }

  /** Everything the player has fired since the level began: the hint is worked out from there. */
  private fired: Shot[] = [];
  plan: Shot[] = [];
  /** the hint on show, and whether it gives the exact spot */
  guide: Hint | null = null;
  exact = false;
  /** explain each step without being asked: 0 no, 1 what to do, 2 also exactly where */
  coach: 0 | 1 | 2 = 0;
  private search: { run: Generator<null, Hint | null>; t: number; asked: boolean; exact: boolean } | null = null;
  private searched = false;
  private wanted = false;

  /** The bulb: first what to do next, then exactly where. */
  askHint(): void {
    if (this.sim.phase === 'won' || this.sim.phase === 'failed') return;
    if (this.guide) { this.exact = true; this.showGuide(); return; }
    if (this.search) { this.search.asked = true; return; }
    this.wanted = true;
  }
  private startSearch(asked: boolean, exact: boolean): void {
    this.searched = true; this.wanted = false;
    this.search = { run: solve(this.level, [...this.fired], this.plan), t: 0, asked, exact };
  }
  private showGuide(): void {
    const h = this.guide!;
    if (this.selected !== h.step.shot.kind) { this.selected = h.step.shot.kind; this.hud.update(this.sim, this.selected); }
    this.hud.say(tell(h.step), this.exact ? say('exact') : say('more'), false, h.step.goal ? undefined : h.step.plant?.kind);
  }
  private clearGuide(): void { this.guide = null; this.exact = false; this.search = null; this.searched = false; this.wanted = false; this.hud.say(null, null, false); }
  private help(dt: number): void {
    if (this.sim.phase !== 'ready' || this.breath) return;
    if (!this.guide && !this.search) {
      if (this.wanted) this.startSearch(true, false);
      else if (this.coach && !this.searched && this.idle > 0.5) this.startSearch(false, this.coach === 2);
    }
    const s = this.search; if (!s) return;
    s.t += dt;
    if (s.asked && s.t > 0.25) this.hud.say(say('think'), null, false);
    for (const t0 = performance.now(); performance.now() - t0 < 8;) {
      const r = s.run.next();
      if (!r.done && s.t < 4) continue;
      this.search = null;
      if (r.done && r.value) { this.guide = r.value; this.exact = s.exact; this.showGuide(); }
      else if (s.asked || this.coach === 2) this.hud.say(say('stuck'), null, true);
      break;
    }
  }

  private dots(g: Phaser.GameObjects.Graphics, path: { x: number; y: number }[], alpha: number): void {
    path.forEach((p, i) => { const r = (i % 2 ? 0.075 : 0.105) * PX; g.fillStyle(C.ink, alpha * 0.8).fillCircle(p.x * PX, -p.y * PX, r + 3); g.fillStyle(C.paper, alpha).fillCircle(p.x * PX, -p.y * PX, r); });
  }
}
