import './detmath'; // must stay first
import { World, Box, Circle, Polygon, Vec2 } from 'planck';
import type { Body, Contact, ContactImpulse, Fixture } from 'planck';
import { KINDS } from './types';
import type { LevelDef, Material, SeedKind, Shot, SimEvent } from './types';

export const DT = 1 / 60;
export const GRAVITY = 14;
export const MAX_SPEED = 16.5;
export const MIN_POWER = 0.18;
export const SEED_R = 0.34;
const ROLL_DRAG = 1.3;
const SETTLE_STEPS = 90;
/** collision group: only machines touch the pond's surface and the edges of the garden */
const MACHINE = 4;

/** density, friction, and how hard a blow (impulse) each material shrugs off / breaks from. Seeds never break anything. */
export const MATERIALS: Record<Material, { density: number; friction: number; restitution: number; minHit: number; hp: number }> = {
  bamboo: { density: 0.45, friction: 0.6, restitution: 0.16, minHit: 5, hp: 16 },
  clay: { density: 1.1, friction: 0.6, restitution: 0.03, minHit: 1.8, hp: 2.4 },
  scrap: { density: 2.4, friction: 0.7, restitution: 0.03, minHit: 14, hp: 90 },
};

export interface Block { type: 'block'; id: number; mat: Material; w: number; h: number; hp: number; maxHp: number; body: Body; alive: boolean }
export interface Machine { type: 'machine'; id: number; size: number; look: number; body: Body; alive: boolean }
export interface Seed { type: 'seed'; kind: SeedKind; body: Body; age: number; touched: number; still: number; bounceUntil: number }
export interface Plant {
  type: 'plant'; id: number; kind: SeedKind; age: number;
  /** the thing it is rooted in, and where on it */
  host: Body; lx: number; ly: number; la: number;
  /** mushroom */ stage: number; cap: Fixture | null;
  /** vine: the bridge */ body: Body | null; length: number; done: boolean;
  /** root: what it is pulling apart, nearest first */ prey: { block: Block; x: number; y: number }[];
}
interface Ground { type: 'ground' }
/** Half a metre of soil that is either bare or in bloom. */
export interface Bed { x: number; y: number; bloom: boolean }
type Tag = Block | Machine | Seed | Plant | Ground;

export type Phase = 'ready' | 'moving' | 'won' | 'failed';

export const MUSHROOM = { stem: 0.55, capW: 1.35, capH: 0.62 };
const BOUNCE = { gain: 1.05, min: 10, max: 18 };
/** The bridge grows level, away from the player, until something stands in its way. Seeds on it are carried along. */
export const BRIDGE = { max: 7, step: 0.25, every: 2, carry: 4.5, top: 0.08 };
export const ROOT = { reach: 2.1, from: 16, every: 7 };
export const BLOOM = { bed: 0.5, plant: 0.6, machine: 3 };
const GROW_STEPS = [6, 14, 22]; // physical growth in three pushes

/** A level with no screen attached. Same level + same shots = same result, always. */
export class Sim {
  readonly world: World;
  readonly blocks: Block[] = [];
  readonly machines: Machine[] = [];
  readonly plants: Plant[] = [];
  readonly left: Record<SeedKind, number>;
  seed: Seed | null = null;
  phase: Phase = 'ready';
  shotsUsed = 0;
  steps = 0;
  readonly beds: Bed[] = [];
  events: SimEvent[] = [];
  /** closest any seed has come to a machine; only the checks read it */
  near = 99;

  private ground: Body;
  private nextId = 1;
  private calm = 0;
  private shotSteps = 0;
  private live = false; // damage only counts after the level has settled
  private blows = new Map<Block | Machine, { f: number; x: number; y: number; bySeed: boolean }>();
  private seedVel = { x: 0, y: 0 };
  private hugged: Machine | null = null;
  private bounce: { x: number; y: number } | null = null;

  /** inert: seeds land but nothing grows. Used by the checks to measure how much the plants matter. */
  constructor(readonly level: LevelDef, private readonly inert = false) {
    this.left = { vine: 0, mushroom: 0, root: 0, ...level.seeds };
    this.world = new World({ gravity: new Vec2(0, -GRAVITY), allowSleep: true });
    this.ground = this.world.createBody({ type: 'static', userData: { type: 'ground' } satisfies Ground });
    let from = -50;
    for (const p of [...(level.ponds ?? []), { x: 1e9, w: 0 }]) { // the ground, with a gap for every pond
      const to = Math.min(p.x - p.w / 2, level.world.width + 50);
      this.ground.createFixture({ shape: new Box((to - from) / 2, 2, new Vec2((from + to) / 2, -2)), friction: 0.8 });
      from = p.x + p.w / 2;
    }
    for (const t of level.terrain ?? []) this.ground.createFixture({ shape: new Box(t.w / 2, t.h / 2, new Vec2(t.x, t.y)), friction: 0.8 });
    for (let x = BLOOM.bed / 2; x < level.world.width; x += BLOOM.bed) {
      if ((level.ponds ?? []).some((p) => Math.abs(p.x - x) < p.w / 2)) continue;
      let y = 0;
      for (const t of level.terrain ?? []) if (t.look !== 'frame' && Math.abs(t.x - x) < t.w / 2) y = Math.max(y, t.y + t.h / 2);
      this.beds.push({ x, y, bloom: false });
    }

    for (const b of level.blocks) this.addBlock(b.mat, b.x, b.y, b.w, b.h, b.angle ?? 0);
    for (const m of level.machines) {
      const size = m.size ?? 1;
      const body = this.world.createBody({ type: 'dynamic', position: new Vec2(m.x, m.y), angularDamping: 0.6 });
      const s = size / 2;
      body.createFixture({
        shape: new Polygon([[-s * 0.8, -s], [s * 0.8, -s], [s, -s * 0.5], [s * 0.85, s * 0.6], [s * 0.4, s], [-s * 0.4, s], [-s * 0.85, s * 0.6], [-s, -s * 0.5]].map(([x, y]) => new Vec2(x, y))),
        density: 0.9, friction: 0.7, restitution: 0.1, filterCategoryBits: 1 | MACHINE,
      });
      const mach: Machine = { type: 'machine', id: this.nextId++, size, look: m.look ?? 0, body, alive: true };
      body.setUserData(mach);
      this.machines.push(mach);
    }

    // Machines float, and never roll out of the garden: leaving by accident must not count as being reached by a seed.
    const keep = (x: number, y: number, w: number, h: number) => this.ground.createFixture({ shape: new Box(w / 2, h / 2, new Vec2(x, y)), friction: 0.6, filterCategoryBits: 2, filterMaskBits: MACHINE });
    for (const p of level.ponds ?? []) keep(p.x, -1.55, p.w + 0.2, 2);
    for (const x of [-0.3, level.world.width + 0.3]) keep(x, 10, 1, 30);

    this.world.on('pre-solve', (c) => this.preSolve(c));
    this.world.on('post-solve', (c, i) => this.postSolve(c, i));
    for (let i = 0; i < SETTLE_STEPS; i++) this.world.step(DT, 10, 8);
    this.live = true;
  }

  // ---------------------------------------------------------------- shooting

  canLaunch(kind: SeedKind): boolean { return this.phase === 'ready' && this.left[kind] > 0; }

  launch(shot: Shot): boolean {
    if (!this.canLaunch(shot.kind)) return false;
    const q = quantise(shot);
    const { x, y } = this.level.launcher;
    const v = launchVelocity(q.angle, q.power);
    const body = this.world.createBody({ type: 'dynamic', bullet: true, position: new Vec2(x, y), linearVelocity: new Vec2(v.x, v.y), angularVelocity: -6 });
    body.createFixture({ shape: new Circle(SEED_R), density: 2.0, friction: 0.7, restitution: 0.22 });
    this.seed = { type: 'seed', kind: shot.kind, body, age: 0, touched: -1, still: 0, bounceUntil: 0 };
    body.setUserData(this.seed);
    this.left[shot.kind]--;
    this.shotsUsed++;
    this.phase = 'moving';
    this.calm = 0;
    this.shotSteps = 0;
    this.events.push({ t: 'launch', x, y, power: q.power });
    return true;
  }

  /** Advance exactly one 1/60 s step. While the player aims nothing moves, so waiting never changes a shot. */
  step(): void {
    if (this.phase === 'ready' || this.phase === 'failed') return;
    this.forceStep();
  }

  /** Used by the stability check, which needs time to pass without a shot. */
  forceStep(): void {
    this.steps++;
    this.shotSteps++;
    if (this.seed) { const v = this.seed.body.getLinearVelocity(); this.seedVel = { x: v.x, y: v.y }; }
    this.growPlants();
    this.blows.clear();
    this.world.step(DT, 10, 8);
    this.applyBlows();
    if (this.bounce && this.seed) this.seed.body.setLinearVelocity(new Vec2(this.bounce.x, this.bounce.y));
    this.bounce = null;
    if (this.hugged) { const m = this.hugged; this.hugged = null; if (this.seed) { this.world.destroyBody(this.seed.body); this.seed = null; } this.free(m); }
    this.updateSeed();
    this.cullFallen();
    if (this.phase === 'moving') this.checkEnd();
  }

  // ---------------------------------------------------------------- contacts

  private preSolve(c: Contact): void {
    const a = tagOf(c.getFixtureA()), b = tagOf(c.getFixtureB());
    const plant = capOf(c.getFixtureA()) ?? capOf(c.getFixtureB());
    const s = this.seed;
    if (s && this.live) for (const [q, o] of [[a, b], [b, a]] as const) if (q.type === 'seed' && o.type === 'machine' && o.alive) this.hugged = o;
    if (!plant || !s || (a.type !== 'seed' && b.type !== 'seed')) return;
    if (s.age < s.bounceUntil) { c.setEnabled(false); return; }
    // Which way is "out" of the cap here, in world space?
    const p = s.body.getPosition(), l = plant.host.getLocalPoint(p);
    const n = Math.sin(plant.la), k = Math.cos(plant.la);
    const rx = l.x - plant.lx, ry = l.y - plant.ly, x = rx * k + ry * n, y = -rx * n + ry * k;
    if (y < MUSHROOM.stem * plant.stage) return; // hit from the side or below: an ordinary bump
    // Mostly the way the cap points, tilted a little by where on the dome it lands: steerable, never random.
    const nx = 0.26 * clamp(x / MUSHROOM.capW, -1, 1), len = Math.sqrt(1 + nx * nx);
    const out = plant.host.getWorldVector(new Vec2((nx * k - n) / len, (nx * n + k) / len));
    const vn = this.seedVel.x * out.x + this.seedVel.y * out.y;
    if (vn >= -0.5) return;
    c.setEnabled(false);
    s.bounceUntil = s.age + 8;
    const lift = Math.max(-vn * BOUNCE.gain, BOUNCE.min) - vn;
    let vx = this.seedVel.x + out.x * lift, vy = this.seedVel.y + out.y * lift;
    const sp = Math.sqrt(vx * vx + vy * vy);
    if (sp > BOUNCE.max) { vx *= BOUNCE.max / sp; vy *= BOUNCE.max / sp; }
    this.bounce = { x: vx, y: vy };
    this.events.push({ t: 'bounce', x: p.x, y: p.y - SEED_R, plant: plant.id });
  }

  private postSolve(c: Contact, imp: ContactImpulse): void {
    if (!this.live) return;
    const fa = c.getFixtureA(), fb = c.getFixtureB();
    const a = tagOf(fa), b = tagOf(fb);
    let f = 0;
    for (const n of imp.normalImpulses) f = Math.max(f, n);
    if (f < 1) return;
    const p = c.getWorldManifold(null)?.points[0] ?? fa.getBody().getPosition();
    const seedHit = a.type === 'seed' || b.type === 'seed';
    for (const [me, other] of [[a, b], [b, a]] as const) {
      if ((me.type === 'block' || me.type === 'machine') && other.type !== 'plant') {
        const force = f;
        const old = this.blows.get(me);
        if (!old || old.f < force) this.blows.set(me, { f: force, x: p.x, y: p.y, bySeed: seedHit });
      }
    }
    if (f > 2 && (a.type === 'ground' || b.type === 'ground')) {
      this.events.push({ t: 'hit', mat: 'ground', x: p.x, y: p.y, force: f, bySeed: seedHit });
    }
  }

  private applyBlows(): void {
    for (const [o, blow] of this.blows) {
      const min = o.type === 'machine' ? 2 : MATERIALS[o.mat].minHit;
      if (blow.f < (blow.bySeed ? 1.5 : min)) continue;
      this.events.push({ t: 'hit', mat: o.type === 'machine' ? 'machine' : o.mat, x: blow.x, y: blow.y, force: blow.f, bySeed: blow.bySeed });
      if (o.type === 'machine' || blow.bySeed || blow.f < min) continue; // only falling and crushing breaks things, never the shot itself
      o.hp -= blow.f;
      if (o.hp <= 0) this.breakBlock(o, false);
    }
  }

  private breakBlock(b: Block, gone: boolean): void {
    if (!b.alive) return;
    const p = b.body.getPosition(), v = b.body.getLinearVelocity(), angle = b.body.getAngle(), av = b.body.getAngularVelocity();
    const pos = { x: p.x, y: p.y }, vel = { x: v.x, y: v.y };
    this.events.push({ t: 'break', mat: b.mat, x: pos.x, y: pos.y, w: b.w, h: b.h, angle, vx: vel.x, vy: vel.y });
    this.removeBlock(b);
    // Bamboo and iron snap into two real pieces. Clay shatters, and a root leaves nothing standing.
    const long = Math.max(b.w, b.h);
    if (gone || b.mat === 'clay' || long < 1.1) return;
    const alongX = b.w >= b.h, off = long / 4, w = alongX ? b.w / 2 - 0.02 : b.w, h = alongX ? b.h : b.h / 2 - 0.02;
    for (const s of [-1, 1]) {
      const lx = alongX ? off * s : 0, ly = alongX ? 0 : off * s;
      const c = Math.cos(angle), n = Math.sin(angle);
      const piece = this.addBlock(b.mat, pos.x + lx * c - ly * n, pos.y + lx * n + ly * c, w, h, angle);
      piece.body.setLinearVelocity(new Vec2(vel.x, vel.y));
      piece.body.setAngularVelocity(av + s * 0.8);
    }
  }

  /** A living seed reached a machine: it falls silent and the soil around it comes back. */
  private free(m: Machine): void {
    if (!m.alive) return;
    m.alive = false;
    const p = m.body.getPosition(), x = p.x;
    this.events.push({ t: 'freed', x, y: p.y, id: m.id });
    this.dropPlantsOn(m.body);
    this.world.destroyBody(m.body);
    this.wakeAll();
    this.spread(x, BLOOM.machine);
    if (this.machines.some((k) => k.alive) || this.phase === 'won') return;
    // every seed that was not needed is sown where the most soil is still bare
    for (let n = KINDS.reduce((s, k) => s + this.left[k], 0); n > 0; n--) {
      const half = this.level.spread / 2;
      let best = 0, at = 0;
      for (const c of this.beds) { const bare = this.beds.filter((b) => !b.bloom && Math.abs(b.x - c.x) <= half).length; if (bare > best) { best = bare; at = c.x; } }
      if (!best) break;
      this.spread(at, half); this.events.push({ t: 'sow', x: at });
    }
    this.phase = 'won';
    this.events.push({ t: 'won', bloom: this.bloom });
  }
  private spread(x: number, r: number): void { for (const b of this.beds) if (Math.abs(b.x - x) <= r) b.bloom = true; }
  /** How much of the garden is in flower, 0 to 100. */
  get bloom(): number { return Math.round((100 * this.beds.filter((b) => b.bloom).length) / this.beds.length); }

  // ---------------------------------------------------------------- seeds and plants

  private updateSeed(): void {
    const s = this.seed;
    if (!s) return;
    s.age++;
    const p = s.body.getPosition();
    for (const m of this.machines) if (m.alive) { const q = m.body.getPosition(); this.near = Math.min(this.near, Math.sqrt((q.x - p.x) * (q.x - p.x) + (q.y - p.y) * (q.y - p.y))); }
    if (p.y < -0.9) { this.events.push({ t: 'splash', x: p.x }); this.world.destroyBody(s.body); this.seed = null; return; }
    if (p.x < -4 || p.x > this.level.world.width + 5 ) {
      this.events.push({ t: 'lost', x: p.x });
      this.world.destroyBody(s.body);
      this.seed = null;
      return;
    }
    let support: Body | null = null, supportY = 1e9, touching = false, carried = false;
    for (let e = s.body.getContactList(); e; e = e.next) {
      if (!e.contact.isTouching() || !e.other) continue;
      if (capOf(e.contact.getFixtureA()) || capOf(e.contact.getFixtureB())) continue;
      touching = true;
      if ((e.other.getUserData() as Tag | null)?.type === 'plant') carried = true;
      const y = e.contact.getWorldManifold(null)?.points[0]?.y ?? p.y;
      if (y < supportY) { supportY = y; support = e.other; }
    }
    if (touching && s.touched < 0) {
      s.touched = s.age;
      s.body.setAngularDamping(5);
    }
    if (s.touched >= 0) s.body.setLinearDamping(carried ? 0 : ROLL_DRAG);
    if (carried) { const v = s.body.getLinearVelocity(); if (v.x < BRIDGE.carry) s.body.setLinearVelocity(new Vec2(Math.min(BRIDGE.carry, v.x + 0.35), v.y)); }
    const speed = s.body.getLinearVelocity().length();
    s.still = support && speed < 0.45 ? s.still + 1 : 0;
    const tired = s.touched >= 0 && s.age - s.touched > 240;
    if (support && (s.still >= 10 || (tired && speed < 2))) this.root(s, support);
    else if (s.age > 900) { this.world.destroyBody(s.body); this.seed = null; this.events.push({ t: 'lost', x: p.x }); }
  }

  private root(s: Seed, support: Body): void {
    const p = s.body.getPosition(), x = p.x, y = p.y - SEED_R;
    this.world.destroyBody(s.body);
    this.seed = null;
    if (this.inert) { this.calm = 0; return; }
    const l = support.getLocalPoint(new Vec2(x, y));
    const plant: Plant = {
      type: 'plant', id: this.nextId++, kind: s.kind, age: 0, host: support, lx: l.x, ly: l.y, la: -support.getAngle(),
      stage: 0, cap: null, body: null, length: 0, done: false, prey: [],
    };
    if (s.kind === 'vine') this.startBridge(plant, x, y);
    if (s.kind === 'root') this.findPrey(plant, x, y);
    this.spread(x, BLOOM.plant);
    this.plants.push(plant);
    this.calm = 0;
    this.events.push({ t: 'root', kind: s.kind, x, y });
  }

  private startBridge(p: Plant, x: number, y: number): void {
    p.body = this.world.createBody({ type: 'static', position: new Vec2(x, y) });
    p.body.setUserData(p);
  }
  /** Everything built that is within reach, nearest first. Glasshouse, soil and machines are safe. */
  private findPrey(p: Plant, x: number, y: number): void {
    const near: { block: Block; x: number; y: number; d: number }[] = [];
    for (const b of this.blocks) {
      if (!b.alive) continue;
      const l = b.body.getLocalPoint(new Vec2(x, y + 0.2)), q = b.body.getWorldPoint(new Vec2(clamp(l.x, -b.w / 2, b.w / 2), clamp(l.y, -b.h / 2, b.h / 2)));
      const d = Math.sqrt((q.x - x) * (q.x - x) + (q.y - y - 0.2) * (q.y - y - 0.2));
      if (d <= ROOT.reach) near.push({ block: b, x: q.x, y: q.y, d });
    }
    near.sort((a, b) => a.d - b.d || a.block.id - b.block.id);
    p.prey = near;
  }

  private growPlants(): void {
    for (const p of [...this.plants]) {
      p.age++;
      if (p.kind === 'mushroom') {
        const i = GROW_STEPS.indexOf(p.age);
        if (i >= 0) { p.stage = (i + 1) / GROW_STEPS.length; this.buildCap(p); }
        if (p.age > 40) p.done = true;
      } else if (p.kind === 'root') {
        const i = (p.age - ROOT.from) / ROOT.every, v = p.prey[i];
        if (v?.block.alive) { this.events.push({ t: 'grab', x: v.x, y: v.y, plant: p.id }); this.breakBlock(v.block, true); this.wakeAll(); }
        if (i > p.prey.length) p.done = true;
      } else {
        if (p.host.isDynamic()) { const q = p.host.getWorldPoint(new Vec2(p.lx, p.ly)), o = p.body!.getPosition(); if (Math.abs(q.x - o.x) + Math.abs(q.y - o.y) > 0.5) { this.uproot(p); continue; } }
        this.growBridge(p);
      }
    }
  }
  private growBridge(p: Plant): void {
    if (p.done || !p.body || p.age < 8 || p.age % BRIDGE.every) return;
    const { x, y } = p.body.getPosition(), tip = x + p.length;
    let blocked = p.length >= BRIDGE.max;
    this.world.rayCast(new Vec2(tip - 0.05, y + 0.22), new Vec2(tip + BRIDGE.step + 0.02, y + 0.22), (f) => { if (f.getBody() === p.body || f.getBody() === this.seed?.body) return -1; blocked = true; return 0; });
    if (blocked) { p.done = true; return; }
    p.length += BRIDGE.step;
    const old = p.body.getFixtureList(), L = p.length, t = BRIDGE.top, r = Math.min(0.35, L / 2);
    p.body.createFixture({ shape: new Polygon([[-0.1, -0.12], [L, -0.12], [L, t], [r, t], [-0.1, 0]].map(([a, b]) => new Vec2(a, b))), friction: 0.6, restitution: 0 });
    if (old) p.body.destroyFixture(old);
  }

  private wakeAll(): void {
    for (const b of this.blocks) if (b.alive) b.body.setAwake(true);
    for (const m of this.machines) if (m.alive) m.body.setAwake(true);
  }

  private buildCap(p: Plant): void {
    if (p.cap) p.host.destroyFixture(p.cap);
    const s = p.stage, { stem, capW, capH } = MUSHROOM;
    const c = Math.cos(p.la), n = Math.sin(p.la);
    const pts = [[-capW, stem * 0.75], [-capW * 0.5, stem * 0.45], [capW * 0.5, stem * 0.45], [capW, stem * 0.75], [capW * 0.78, stem + capH * 0.55], [capW * 0.35, stem + capH], [-capW * 0.35, stem + capH], [-capW * 0.78, stem + capH * 0.55]]
      .map(([x, y]) => new Vec2(p.lx + (x * c - y * n) * s, p.ly + (x * n + y * c) * s));
    p.cap = p.host.createFixture({ shape: new Polygon(pts), density: 0.15, friction: 0.5, restitution: 0.35, userData: p });
    this.wakeAll();
  }

  /** Plants whose support is destroyed go with it. */
  private dropPlantsOn(body: Body): void {
    for (const p of [...this.plants]) if (p.host === body) this.uproot(p);
  }
  private uproot(p: Plant): void {
    const i = this.plants.indexOf(p);
    if (i < 0) return;
    this.plants.splice(i, 1);
    if (p.body) { this.dropPlantsOn(p.body); this.world.destroyBody(p.body); this.wakeAll(); }
  }

  // ---------------------------------------------------------------- bookkeeping

  private addBlock(mat: Material, x: number, y: number, w: number, h: number, angle: number): Block {
    const m = MATERIALS[mat];
    const body = this.world.createBody({ type: 'dynamic', position: new Vec2(x, y), angle, linearDamping: 0.05, angularDamping: 0.3 });
    body.createFixture({ shape: new Box(w / 2, h / 2), density: m.density, friction: m.friction, restitution: m.restitution });
    const b: Block = { type: 'block', id: this.nextId++, mat, w, h, hp: m.hp, maxHp: m.hp, body, alive: true };
    body.setUserData(b);
    this.blocks.push(b);
    return b;
  }

  private removeBlock(b: Block): void {
    b.alive = false;
    this.dropPlantsOn(b.body);
    this.world.destroyBody(b.body);
  }

  private cullFallen(): void {
    const out = (b: Body) => { const p = b.getPosition(); return p.y < -4 || p.x < -8 || p.x > this.level.world.width + 9; };
    for (const b of this.blocks) if (b.alive && out(b.body)) this.removeBlock(b);
    for (const m of this.machines) if (m.alive && out(m.body)) this.free(m); // cannot happen any more; better than a level that cannot end
  }

  private checkEnd(): void {
    if (this.seed) return;
    const growing = this.plants.some((p) => !p.done);
    let moving = false;
    for (const o of [...this.blocks, ...this.machines]) {
      if (o.alive && o.body.isAwake() && (o.body.getLinearVelocity().length() > 0.12 || Math.abs(o.body.getAngularVelocity()) > 0.15)) { moving = true; break; }
    }
    this.calm = moving || growing ? 0 : this.calm + 1;
    if (this.calm < 12 && this.shotSteps < 1200) return;
    const seedsLeft = KINDS.reduce((n, k) => n + this.left[k], 0);
    this.phase = seedsLeft > 0 ? 'ready' : 'failed';
    this.events.push({ t: seedsLeft > 0 ? 'ready' : 'failed' });
  }

  /** Fingerprint of the exact state, for the "same shot, same result" check. */
  hash(): string {
    const f = new Float64Array(3), u = new Uint32Array(f.buffer);
    let h = 2166136261;
    const add = (n: number) => { h = Math.imul(h ^ n, 16777619) >>> 0; };
    for (const o of [...this.blocks, ...this.machines]) {
      add(o.alive ? 1 : 0);
      if (!o.alive) continue;
      const p = o.body.getPosition();
      f[0] = p.x; f[1] = p.y; f[2] = o.body.getAngle();
      u.forEach(add);
    }
    for (const p of this.plants) {
      f[0] = p.lx; f[1] = p.ly; f[2] = p.la + p.length; u.forEach(add);
      if (p.body) { const q = p.body.getPosition(); f[0] = q.x; f[1] = q.y; f[2] = p.body.getAngle(); u.forEach(add); }
    }
    add(this.steps); add(this.shotsUsed);
    return h.toString(16).padStart(8, '0');
  }
}

/** Snap to the finest step a thumb can mean, so a repeated aim is truly the same shot. */
export function quantise(s: Shot): Shot {
  return { kind: s.kind, angle: Math.round(s.angle * 4) / 4, power: clamp(Math.round(s.power * 100) / 100, MIN_POWER, 1) };
}
export function launchVelocity(angle: number, power: number): { x: number; y: number } {
  const a = (angle * Math.PI) / 180, v = MAX_SPEED * power;
  return { x: Math.cos(a) * v, y: Math.sin(a) * v };
}
export function clamp(v: number, lo: number, hi: number): number { return v < lo ? lo : v > hi ? hi : v; }
function tagOf(f: Fixture): Tag { return (f.getBody().getUserData() as Tag | null) ?? { type: 'ground' }; }
function capOf(f: Fixture): Plant | null { return (f.getUserData() as Plant | null) ?? null; }
