import '../sim/detmath';
import Phaser from 'phaser';
import { DT, GOURD, MIN_POWER, MUSHROOM, ROOT, SEED_R, Sim, clamp, launchVelocity, quantise, GRAVITY } from '../sim/sim';
import type { Block, Machine, Plant } from '../sim/sim';
import { KINDS } from '../sim/types';
import type { LevelDef, SeedKind, Shot, SimEvent, Theme } from '../sim/types';
import type { Body } from 'planck';
import { C, PX, TEX, THEMES, bakeAll, bakeBackdrop, blockTexture, terrainTexture } from './art';
import type { Sound } from './audio';
import { save, store } from '../save';

const PULL = 2.9;          // how far the cup can be drawn back, metres
const WHIP = 0.055;        // seconds the stalk takes to snap forward
const GROUND_SHOWN = 1.35; // metres of soil under the grass
type Img = Phaser.GameObjects.Image;
interface Pose { x: number; y: number; a: number }
interface Bit { img: Img; x: number; y: number; vx: number; vy: number; va: number; life: number; max: number; g: number; grow: number; s: number; drag: number }
export interface Hud { update(sim: Sim, sel: SeedKind): void; end(stars: number | null): void; fired(): void }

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
  private grass: Img | null = null;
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
  private seedImg!: Img;
  private cup!: Img;
  private bulb!: Img;
  private eyes: Img[] = [];
  private hand!: Img;
  private stalk!: Phaser.GameObjects.Graphics;
  private vines!: Phaser.GameObjects.Graphics;
  private trail!: Phaser.GameObjects.Graphics;
  private aimG!: Phaser.GameObjects.Graphics;
  private bits: Bit[] = [];
  private spare: Img[] = [];

  private pull: { x: number; y: number } | null = null;
  private cupPos = { x: 0, y: 0 };
  private cupVel = { x: 0, y: 0 };
  private whip: { t: number; from: { x: number; y: number }; shot: Shot } | null = null;
  private queued: Shot | null = null;
  private lastTick = 0;
  private path: { x: number; y: number }[] = [];
  private oldPath: { x: number; y: number }[] = [];
  private oldPull: { x: number; y: number } | null = null;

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
    this.vines = this.add.graphics().setDepth(14);
    this.stalk = this.add.graphics().setDepth(16);
    this.aimG = this.add.graphics().setDepth(26);
    this.bulb = this.pic('bulb', 17);
    this.eyes = [-0.24, 0.24].map(() => this.pic('pupil', 18));
    this.seedImg = this.pic('seed-vine', 19);
    this.cup = this.pic('cup', 20).setOrigin(0.5, 0.4);
    this.hand = this.pic('hand', 30).setOrigin(0.3, 0.1).setVisible(false);
    for (let i = 0; i < 16; i++) this.motes.push({ img: this.pic('p-dust', 7), x: Math.random() * 30, y: 0.8 + Math.random() * 8, s: Math.random() * 100 });
    this.openLevel(this.level);
    this.booted();
  }

  /** Open a level: scenery first, then a fresh game. */
  openLevel(level: LevelDef): void {
    this.level = level;
    const w = level.world.width, theme: Theme = level.theme ?? 'dawn', L = level.launcher, P = THEMES[theme];
    const old = [this.back?.texture.key, this.grass?.texture.key];
    const [bk, gk] = bakeBackdrop(this.textures, theme, w);
    this.back?.destroy(); this.grass?.destroy();
    for (const k of old) if (k && k !== bk && k !== gk) this.textures.remove(k); // one garden in memory at a time
    this.back = this.add.image((w / 2) * PX, 7.5 * -PX, bk).setDisplaySize((w + 18) * PX, 23 * PX).setDepth(0);
    this.grass = this.add.image((w / 2) * PX, -0.36 * PX, gk).setDisplaySize((w + 18) * PX, 0.9 * PX).setDepth(25);
    for (const e of this.earth) e.destroy();
    this.earth = (level.terrain ?? []).map((t) => this.add.image(t.x * PX, -t.y * PX, terrainTexture(this.textures, theme, t.w, t.h)).setDisplaySize(t.w * PX, t.h * PX).setRotation(-(t.angle ?? 0)).setDepth(6));
    // living scenery: ferns behind the action, dark leaves in the corners
    for (const s of this.scenery) s.img.destroy();
    this.scenery = [];
    const put = (key: string, x: number, y: number, s: number, depth: number, sway: number, res: number, ox = 0.4) => { const img = this.add.image(x * PX, -y * PX, key).setOrigin(ox, 1).setDepth(depth).setScale(s * (PX / res)); this.scenery.push({ img, sway, base: 0 }); return img; };
    for (let i = 0; i < w + 6; i += 2.7) { const h = Math.abs(Math.sin(i * 12.9)) , f = put('fern-' + theme, i - 3 + h, -0.1, 0.42 + h * 0.5, 2, 0.035, 64); f.setFlipX(h > 0.5).setAlpha(0.62); this.scenery.at(-1)!.base = (h - 0.5) * 0.5; }
    for (const [x, s] of [[-2.2, 1.1], [-0.4, 0.85], [w + 0.5, 0.9], [w + 2.4, 1.15]]) put('fore-' + theme, x, -1.5, s, 28, 0.03, 48, 0.5);
    for (const m of this.motes) m.img.setTint(P.mote).setBlendMode(theme === 'noon' ? 'NORMAL' : 'ADD');
    this.bulb.setPosition(L.x * PX, -0.62 * PX);
    this.path = []; this.oldPath = []; this.oldPull = null;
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
    this.pull = null; this.whip = null; this.queued = null;
    this.acc = this.freeze = this.slowT = this.trauma = this.push = 0; this.slowTo = 1; this.endIn = -1; this.idle = 0;
    this.settle = 0;
    this.sound2.slow(false);
    const L = this.level.launcher; this.cupPos = { x: L.x, y: L.y }; this.cupVel = { x: 0, y: 0 };
    this.remember();
    this.hud.end(null);
    this.hud.update(this.sim, this.selected);
    this.draw(1);
    this.retryMs = performance.now() - t0;
  }

  select(k: SeedKind): void { if (this.sim.left[k] > 0) { this.selected = k; this.hud.update(this.sim, k); this.sound2.tap(); } }

  // ---------------------------------------------------------------- the pull. dx, dy: finger travel as a share of a full pull, y up

  private get canAim(): boolean { return !this.sim.seed && !this.whip && (this.sim.phase === 'ready' || this.sim.phase === 'moving') && this.sim.left[this.selected] > 0; }
  pullStart(): void { if (this.canAim) { this.pull = { x: 0, y: 0 }; this.queued = null; this.lastTick = 0; } }
  pullMove(dx: number, dy: number): void {
    if (!this.pull) return;
    let x = dx, y = dy;
    const len = Math.sqrt(x * x + y * y);
    if (len > 1) { x /= len; y /= len; }
    if (len > 0.02) { // keep the shot pointing into the garden
      const a = clamp((Math.atan2(-y, -x) * 180) / Math.PI, -180, 180), k = a > 85 ? 85 : a < -35 ? (a < -125 ? 85 : -35) : a;
      if (k !== a) { const m = Math.min(1, len), r = (k * Math.PI) / 180; x = -Math.cos(r) * m; y = -Math.sin(r) * m; }
    }
    this.pull = { x, y };
    const tick = Math.floor(Math.min(1, len) * 12);
    if (tick !== this.lastTick) { this.sound2.stretch(Math.min(1, len)); if (tick === 12) buzz(8); this.lastTick = tick; }
  }
  pullEnd(cancel = false): void {
    const p = this.pull; this.pull = null;
    if (!p || cancel) return;
    const shot = this.shotOf(p);
    if (!shot) return;
    this.oldPull = { ...p };
    if (this.sim.phase === 'ready') this.fire(shot); else this.queued = shot;
  }
  private shotOf(p: { x: number; y: number }): Shot | null {
    const power = Math.sqrt(p.x * p.x + p.y * p.y);
    if (power < MIN_POWER) return null;
    return quantise({ kind: this.selected, angle: (Math.atan2(-p.y, -p.x) * 180) / Math.PI, power });
  }
  private fire(shot: Shot): void {
    this.queued = null;
    if (!this.sim.canLaunch(shot.kind)) return;
    this.whip = { t: 0, from: { ...this.cupPos }, shot };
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

    this.moveCup(real);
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
    if (this.endIn > 0 && (this.endIn -= real) <= 0) this.hud.end(this.sim.phase === 'won' ? this.sim.stars : 0);
    this.trauma = Math.max(0, this.trauma - real * 2.4);
    const wantPush = this.sim.phase === 'won' && this.endIn > 0 && !reduced ? 1 : 0;
    this.push += (wantPush - this.push) * Math.min(1, real * 5);
    this.draw(clamp(this.acc / DT, 0, 1));
  }

  private moveCup(dt: number): void {
    const L = this.level.launcher;
    if (this.pull) {
      const k = Math.min(1, dt * 40); // close enough to the finger to feel direct, soft enough not to jitter
      this.cupPos.x += (L.x + this.pull.x * PULL - this.cupPos.x) * k; this.cupPos.y += (L.y + this.pull.y * PULL - this.cupPos.y) * k;
      this.cupVel = { x: 0, y: 0 };
    } else if (this.whip) {
      const w = this.whip; w.t += dt;
      const k = Math.min(1, w.t / WHIP), e = k * k;
      this.cupPos = { x: w.from.x + (L.x - w.from.x) * e, y: w.from.y + (L.y - w.from.y) * e };
      if (k >= 1) {
        const v = launchVelocity(w.shot.angle, w.shot.power);
        this.whip = null; this.cupVel = { x: v.x * 1.1, y: v.y * 1.1 };
        this.remember();
        this.path = [{ x: L.x, y: L.y }];
        if (this.sim.launch(w.shot)) this.remember();
        this.acc = 0;
        const other = KINDS.find((q) => this.sim.left[q] > 0);
        if (this.sim.left[this.selected] === 0 && other) this.selected = other;
        this.hud.update(this.sim, this.selected); this.hud.fired();
        buzz(12);
      }
    } else { // a springy stalk, wobbling to rest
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
        if (e.bySeed && e.force > 5) { this.freeze = Math.max(this.freeze, 0.025 + 0.035 * k); this.shake(0.2 + 0.35 * k); buzz(10 + 15 * k); }
        else if (e.force > 9) this.shake(0.25 * k);
        if (e.force > 2.5) this.puff(e.x, e.y, 2 + Math.round(k * 5), 0.35 + k * 0.5);
        if (e.mat === 'wood' || e.mat === 'stone') this.chips(e.mat, e.x, e.y, Math.round(k * 5), 3);
        if (e.bySeed && e.force > 11) this.slow(0.16, 0.3, e.x, e.y);
        break;
      }
      case 'break': {
        s.break(e.mat);
        const n = Math.round(clamp(e.w * e.h * (e.mat === 'glass' ? 40 : 12), 6, 22)), c = Math.cos(e.angle), q = Math.sin(e.angle);
        for (let i = 0; i < n; i++) {
          const lx = (Math.random() - 0.5) * e.w, ly = (Math.random() - 0.5) * e.h;
          this.bit('p-' + e.mat, e.x + lx * c - ly * q, e.y + lx * q + ly * c, e.vx * 0.6 + (Math.random() - 0.4) * 6, e.vy * 0.6 + Math.random() * 5, 0.7 + Math.random() * 0.7, 0.6 + Math.random() * 0.8);
        }
        this.puff(e.x, e.y, 5, 0.7);
        this.shake(e.mat === 'stone' ? 0.6 : 0.35);
        this.slow(e.mat === 'stone' ? 0.28 : 0.15, 0.28, e.x, e.y);
        break;
      }
      case 'dead': {
        s.dead(); buzz(30); this.shake(0.55); this.bloom(e.x, e.id);
        for (let i = 0; i < 7; i++) this.bit('p-gear', e.x, e.y, (Math.random() - 0.5) * 9, 2 + Math.random() * 7, 1 + Math.random() * 0.6, 0.7 + Math.random() * 0.7);
        for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283, b = this.bit('p-petal', e.x, e.y, Math.cos(a) * (3 + Math.random() * 3), 2 + Math.sin(a) * 4, 1.3 + Math.random() * 0.8, 1 + Math.random() * 0.7); if (b) { b.g = 2.2; b.drag = 1.6; b.img.setTint([0xffcf5c, 0xff9db2, 0xfff1dc][i % 3]); } }
        this.ring(e.x, e.y, 0xffe9b8, 3.4);
        { const b = this.bit('glow', e.x, e.y, 0, 0, 0.55, 0.9 * (TEX / 48)); if (b) { b.g = 0; b.va = 0; b.grow = 1.6; b.img.setBlendMode('ADD'); } }
        this.slow(0.32, 0.22, e.x, e.y);
        break;
      }
      case 'bounce': { const v = this.plantViews.get(e.plant); if (v) { v.squash = 0.45; v.sv = 0; } s.bounce(); buzz(15); this.ring(e.x, e.y, 0xff9db2, 2); this.shake(0.2); break; }
      case 'root': s.grow(e.kind); if (e.kind === 'root') { this.shake(0.3); buzz(25); this.puff(e.x, 0.1, 8, 0.9); } this.puff(e.x, e.y + 0.1, 6, 0.6); for (let i = 0; i < 7; i++) this.bit('leaf', e.x, e.y + 0.2, (Math.random() - 0.5) * 5, 2 + Math.random() * 3, 0.7, 0.5); break;
      case 'grab': s.grab(); this.ring(e.x, e.y, 0xa8e6a1, 1.3); break;
      case 'lost': s.hit('ground', 3); break;
      case 'ready': this.idle = 0; this.hud.update(this.sim, this.selected); break;
      case 'won': {
        const best = save.best[this.level.id] ?? 0; if (e.stars > best) { save.best[this.level.id] = e.stars; store(); }
        const d = [...this.sim.machines].reverse().find((m) => !m.alive); if (d) this.slowCool = 0;
        this.slow(0.55, 0.16, this.focus.x, this.focus.y);
        this.endIn = 1.5; this.hud.update(this.sim, this.selected); break;
      }
      case 'failed': s.fail(); this.endIn = 0.35; this.hud.update(this.sim, this.selected); break;
    }
  }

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
  private chips(mat: 'wood' | 'stone', x: number, y: number, n: number, v: number): void { for (let i = 0; i < n; i++) this.bit('p-' + mat, x, y, (Math.random() - 0.5) * v * 2, Math.random() * v * 1.4, 0.5 + Math.random() * 0.4, 0.4 + Math.random() * 0.5); }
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
      if (!img) { img = this.pic(key, b.mat === 'glass' ? 11 : 10); this.sprites.set(b.id, img); }
      else if (img.texture.key !== key) img.setTexture(key);
      this.place(img, this.pose(b.body, k));
    }
  }

  private drawMachines(k: number): void {
    const seed = this.sim.seed?.body.getPosition() ?? (this.pull || this.whip ? this.cupPos : null);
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
      if (p.kind === 'vine') { this.drawVine(p, x, y, k); continue; }
      if (p.kind === 'root' || p.kind === 'gourd') { this.drawBody(p, k); continue; }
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

  private drawBody(p: Plant, k: number): void {
    let v = this.plantViews.get(p.id);
    if (!v) { v = { stem: this.pic(p.kind, p.kind === 'root' ? 9 : 14), cap: null, squash: 0, sv: 0 }; this.plantViews.set(p.id, v); }
    const q = this.pose(p.body!, k);
    if (p.kind === 'gourd') { this.place(v.stem, q); v.stem.setScale((PX / TEX) * (p.size / GOURD.r) * (1 + (p.age < GOURD.steps ? Math.sin(p.age * 0.6) * 0.04 : 0))); return; }
    // only the part that has broken through the soil shows
    const shown = clamp(q.y + ROOT.h / 2 + 0.05 - p.ty, 0, 2.7), shake = p.age < ROOT.steps ? Math.sin(p.age * 2.1) * 0.03 : 0;
    v.stem.setOrigin(0.5, 0.05 / 2.7).setPosition((q.x + shake) * PX, -(q.y + ROOT.h / 2) * PX).setCrop(0, 0, 1.2 * TEX, shown * TEX);
    if (p.age < ROOT.steps && p.age % 5 === 0) this.puff(q.x + (Math.random() - 0.5), p.ty + 0.1, 1, 0.6);
  }

  /** Where a machine falls silent, the garden takes the spot back. */
  private bloom(x: number, id: number): void {
    let y = 0; for (const t of this.level.terrain ?? []) if (!t.angle && Math.abs(t.x - x) < t.w / 2) y = Math.max(y, t.y + t.h / 2);
    this.flowers.push({ img: this.pic('flower-' + (id % 3), 8).setOrigin(0.5, 0.97).setPosition(x * PX, -(y - 0.05) * PX).setScale(0.001), t: -0.5 });
  }
  /** Cut-paper depth: every solid thing drops a soft copy of itself behind it, and darkens the ground it stands on. */
  private drawShades(): void {
    const solid: Img[] = [...this.sprites.values(), this.bulb, this.cup, this.seedImg];
    for (const v of this.plantViews.values()) { if (v.cap || v.stem.texture.key === 'gourd') solid.push(v.stem); if (v.cap) solid.push(v.cap); }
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
      let g = 0; for (const t of this.level.terrain ?? []) if (!t.angle && Math.abs(t.x - x) < t.w / 2 && y > t.y) g = Math.max(g, t.y + t.h / 2);
      const up = y - g; if (up > 2.2 || up < -0.3) return;
      const f = (this.floors[n] ??= this.add.image(0, 0, 'floor-shade').setDepth(9.5)); n++;
      f.setVisible(true).setPosition(x * PX, -(g - 0.03) * PX).setScale((half + 0.35) * (PX / 48), 0.85 * (PX / 48)).setAlpha(0.75 * (1 - Math.max(0, up) / 2.2));
    };
    const under = (b: Body, w: number, h: number) => { const p = b.getPosition(), c = Math.abs(Math.cos(b.getAngle())), q = Math.abs(Math.sin(b.getAngle())); floor(p.x, p.y - (w * q + h * c) / 2, (w * c + h * q) / 2); };
    for (const b of this.sim.blocks) if (b.alive) under(b.body, b.w, b.h);
    for (const m of this.sim.machines) if (m.alive) under(m.body, m.size, m.size);
    for (const p of this.sim.plants) if (p.kind === 'gourd' && p.body) under(p.body, p.size * 2, p.size * 2);
    if (this.sim.seed) under(this.sim.seed.body, 0.68, 0.68);
    floor(this.level.launcher.x, 0, 1);
    for (; n < this.floors.length; n++) this.floors[n].setVisible(false);
  }

  private drawAmbience(): void {
    const dt = 1 / 60;
    for (const [i, s] of this.scenery.entries()) s.img.setRotation(s.base + Math.sin(this.clock * 0.9 + i * 0.8) * s.sway);
    for (const f of this.flowers) { f.t += dt; const t = clamp(f.t / 0.7, 0, 1), s = t <= 0 ? 0.001 : 1 - Math.pow(1 - t, 3) * Math.cos(t * 8); f.img.setScale((PX / TEX) * s).setRotation(Math.sin(this.clock * 1.4 + f.img.x) * 0.05); }
    const w = this.level.world.width, dusk = this.level.theme === 'dusk';
    for (const m of this.motes) { const u = this.clock * 0.25 + m.s, x = (m.x + this.clock * 0.18) % (w + 4) - 2; m.img.setPosition((x + Math.sin(u * 2.1) * 0.7) * PX, -(m.y + Math.sin(u * 1.7) * 0.6) * PX).setScale(dusk ? 0.5 : 0.28).setAlpha(dusk ? 0.35 + 0.35 * Math.sin(u * 7) : 0.45); }
  }

  private drawVine(p: Plant, x: number, y: number, k: number): void {
    const g = this.vines, grow = clamp(p.age / 18, 0, 1), sway = Math.sin(this.clock * 2 + p.id) * 0.06;
    const leaf = (lx: number, ly: number, a: number, s: number, col = C.leaf) => {
      const dx = Math.cos(a) * s, dy = Math.sin(a) * s, nx = -dy * 0.32, ny = dx * 0.32;
      g.fillStyle(col).fillPoints([[0, 0], [0.3, 1], [0.6, 0.9], [1, 0], [0.6, -0.9], [0.3, -1]].map(([u, w]) => new Phaser.Math.Vector2((lx + dx * u + nx * w) * PX, -(ly + dy * u + ny * w) * PX)), true);
    };
    for (const [a, s] of [[0.5, 0.5], [2.6, 0.5], [1.1, 0.62], [2.0, 0.62], [1.55, 0.5]]) leaf(x, y, a + sway, s * grow, s > 0.55 ? C.vine : C.leaf);
    const b = p.target as Block | null;
    if (!b?.alive || p.reach <= 0) return;
    const bp = this.pose(b.body, k), c = Math.cos(bp.a), n = Math.sin(bp.a), ax = bp.x + p.tx * c - p.ty * n, ay = bp.y + p.tx * n + p.ty * c;
    const sx = x, sy = y + 0.2, dx = ax - sx, dy = ay - sy, d = Math.sqrt(dx * dx + dy * dy) || 1, slack = p.age < 26 ? 0.5 : p.rope ? 0.1 : 0.03;
    const pts: { x: number; y: number }[] = [], N = 18, M = Math.max(1, Math.round(N * p.reach));
    for (let i = 0; i <= M; i++) { const u = i / N, w = Math.sin(u * Math.PI) * slack * Math.sin(u * 9 + this.clock * 3) * Math.min(1, d); pts.push({ x: sx + dx * u - (dy / d) * w, y: sy + dy * u + (dx / d) * w }); }
    for (const [w, col, o] of [[0.17, C.vineDark, 0], [0.09, C.vine, 0.02]] as const) { g.lineStyle(w * PX, col).beginPath(); pts.forEach((q, i) => (i ? g.lineTo(q.x * PX, -(q.y + o) * PX) : g.moveTo(q.x * PX, -(q.y + o) * PX))); g.strokePath(); }
    for (let i = 3; i < pts.length - 1; i += 3) leaf(pts[i].x, pts[i].y, Math.atan2(dy, dx) + (i % 2 ? 1 : -1) * 1 + sway, 0.3);
    if (p.reach >= 1) { const r = Math.min(b.w, b.h) * 0.62; g.lineStyle(0.1 * PX, C.vine); for (const o of [-0.13, 0, 0.13]) { const vert = b.h > b.w, ox = vert ? 0 : clamp(p.tx + o, -b.w / 2, b.w / 2), oy = vert ? clamp(p.ty + o, -b.h / 2, b.h / 2) : 0; const pa = vert ? [[-r, oy - 0.05], [r, oy + 0.05]] : [[ox - 0.05, -r], [ox + 0.05, r]]; const w = pa.map(([u, v]) => [bp.x + u * c - v * n, bp.y + u * n + v * c]); g.lineBetween(w[0][0] * PX, -w[0][1] * PX, w[1][0] * PX, -w[1][1] * PX); } }
  }

  private drawLauncher(k: number): void {
    const L = this.level.launcher, p = this.cupPos, g = this.stalk, bx = L.x, by = 1.42;
    const dx = p.x - L.x, dy = p.y - L.y, st = Math.sqrt(dx * dx + dy * dy) / PULL;
    g.clear();
    // stalk: a curve that bows away from the pull and thins as it stretches
    const mx = (bx + p.x) / 2 + (dx ? -dx * 0.1 : 0), my = by + (p.y - by) * 0.5 + 0.7 + Math.max(0, -dy) * 0.45;
    for (const [w, col, off] of [[0.34, 0x1a0d26, 0.11], [0.36, 0x1d5238, 0], [0.28, C.vineDark, 0], [0.2, C.vine, 0], [0.06, C.leaf, -0.03]] as const) {
      g.lineStyle(w * (1 - 0.3 * Math.min(1, st)) * PX, col, off > 0 ? 0.22 : 1).beginPath();
      for (let i = 0; i <= 16; i++) { const u = i / 16, q = 1 - u, x = q * q * bx + 2 * q * u * mx + u * u * p.x, y = q * q * by + 2 * q * u * my + u * u * (p.y - 0.4); const sx = (x + off) * PX, sy = -(y - (off > 0 ? off : 0)) * PX; if (i) g.lineTo(sx, sy); else g.moveTo(sx, sy); }
      g.strokePath();
    }
    const aim = this.pull && st > 0.05 ? Math.atan2(-dy, -dx) : null;
    this.cup.setPosition(p.x * PX, -p.y * PX).setRotation(aim === null ? clamp(this.cupVel.x * 0.02, -0.5, 0.5) : Math.PI / 2 - aim);
    const squash = 1 - 0.1 * Math.min(1, st) + Math.sin(this.clock * 2) * 0.012;
    this.bulb.setScale((PX / TEX) * (2 - squash), (PX / TEX) * squash);
    const look = this.sim.seed ? this.pose(this.sim.seed.body, k) : aim !== null ? { x: L.x + Math.cos(aim) * 9, y: 1 + Math.sin(aim) * 9 } : { x: L.x + 9, y: 2 };
    const ld = Math.sqrt((look.x - L.x) ** 2 + (look.y - 0.6) ** 2) || 1;
    this.eyes.forEach((e, i) => e.setPosition((L.x + (i ? 0.24 : -0.24) + ((look.x - L.x) / ld) * 0.05) * PX, -(0.52 + ((look.y - 0.6) / ld) * 0.06) * PX).setScale((PX / TEX) * 0.82));

    const s = this.sim.seed;
    if (s) {
      const o = this.pose(s.body, k), v = s.body.getLinearVelocity(), sp = v.length(), str = s.touched < 0 ? clamp(sp / 90, 0, 0.18) : 0;
      this.seedImg.setTexture('seed-' + s.kind).setVisible(true).setPosition(o.x * PX, -o.y * PX);
      this.seedImg.setRotation(str > 0.02 ? -Math.atan2(v.y, v.x) : -o.a).setScale((PX / TEX) * (1 + str), (PX / TEX) * (1 - str * 0.7));
    } else {
      const kind = this.whip?.shot.kind ?? this.queued?.kind ?? this.selected, has = this.whip || (this.sim.left[kind] > 0 && this.sim.phase !== 'won' && this.sim.phase !== 'failed');
      this.seedImg.setTexture('seed-' + kind).setVisible(!!has).setPosition(p.x * PX, -(p.y + 0.02) * PX).setRotation(aim === null ? 0 : -aim).setScale(PX / TEX);
    }

    // without words: a hand shows the pull until the first shot is ever made
    const show = !save.played && this.level.id === '1-1' && !this.pull && !this.whip && this.sim.phase === 'ready' && this.idle > 0.7;
    this.hand.setVisible(show);
    if (show) { const u = (this.idle - 0.7) % 2.3, m = clamp((u - 0.35) / 0.85, 0, 1), e = m * m * (3 - 2 * m), up = u > 1.5; this.hand.setPosition((L.x - 1.9 * e) * PX, -(L.y - 1.1 * e) * PX).setAlpha(up ? clamp(1 - (u - 1.5) * 4, 0, 1) : clamp(u * 4, 0, 1)).setScale((PX / TEX) * (up ? 1.12 : 1)); if (m > 0 && !up) this.cupPos = { x: L.x - 1.9 * e, y: L.y - 1.1 * e }; }
  }

  private drawTrails(): void {
    const g = this.trail, a = this.aimG, L = this.level.launcher;
    g.clear(); a.clear();
    const live = this.sim.seed || (this.path.length > 1);
    if (this.oldPath.length && !this.sim.seed && !live) this.dots(g, this.oldPath, 0.85);
    this.dots(g, this.path, 0.95);
    if (this.oldPull && !this.sim.seed) { // where the finger let go last time
      const x = (L.x + this.oldPull.x * PULL) * PX, y = -(L.y + this.oldPull.y * PULL) * PX;
      const on = this.pull ? 1 : 0.6, r = (SEED_R + 0.09) * PX;
      g.lineStyle(8, C.dot, on * 0.75).strokeCircle(x, y, r); g.lineStyle(4, C.paper, on).strokeCircle(x, y, r);
    }
    if (this.pull) {
      const shot = this.shotOf(this.pull);
      if (shot) { const v = launchVelocity(shot.angle, shot.power); this.aimDots(v); }
    }
  }
  /** Where this shot is heading: black with a white rim, so it reads on a pale morning and on a dark night alike. */
  private aimDots(v: { x: number; y: number }): void {
    const L = this.level.launcher, g = this.aimG, at: [number, number, number][] = [];
    for (let i = 1; i <= 11; i++) { const t = i * 0.055; at.push([(L.x + v.x * t) * PX, -(L.y + v.y * t - 0.5 * GRAVITY * t * t) * PX, (0.17 - i * 0.007) * PX]); }
    for (const [x, y, r] of at) g.fillStyle(0xffffff, 1).fillCircle(x, y, r + 0.055 * PX);
    for (const [x, y, r] of at) g.fillStyle(C.dot, 1).fillCircle(x, y, r);
  }
  private dots(g: Phaser.GameObjects.Graphics, path: { x: number; y: number }[], alpha: number): void {
    path.forEach((p, i) => { const r = (i % 2 ? 0.075 : 0.105) * PX; g.fillStyle(C.ink, alpha * 0.8).fillCircle(p.x * PX, -p.y * PX, r + 3); g.fillStyle(C.paper, alpha).fillCircle(p.x * PX, -p.y * PX, r); });
  }
}
