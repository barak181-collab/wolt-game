import './detmath'; // must stay first
import { World, Box, Circle, Polygon, RopeJoint, Vec2 } from 'planck';
import type { Body, Contact, ContactImpulse, Fixture, Joint } from 'planck';
import { KINDS } from './types';
import type { LevelDef, Material, SeedKind, Shot, SimEvent } from './types';

export const DT = 1 / 60;
export const GRAVITY = 14;
export const MAX_SPEED = 16.5;
export const MIN_POWER = 0.18;
export const SEED_R = 0.34;
export const VINE_REACH = 4.2;
const VINE_MIN = 0.9; // a beam it already leans on cannot be pulled closer
const SETTLE_STEPS = 90;

/** density, friction, and how hard a blow (impulse) each material shrugs off / breaks from. */
export const MATERIALS: Record<Material, { density: number; friction: number; restitution: number; minHit: number; hp: number }> = {
  wood: { density: 0.7, friction: 0.62, restitution: 0.08, minHit: 3.2, hp: 10 },
  glass: { density: 1.0, friction: 0.4, restitution: 0.05, minHit: 1.6, hp: 1.6 },
  stone: { density: 2.3, friction: 0.7, restitution: 0.02, minHit: 9, hp: 30 },
};
const MACHINE = { minHit: 1.8, hp: 3.4 };

export interface Block { type: 'block'; id: number; mat: Material; w: number; h: number; hp: number; maxHp: number; body: Body; alive: boolean }
export interface Machine { type: 'machine'; id: number; size: number; look: number; hp: number; body: Body; alive: boolean }
export interface Seed { type: 'seed'; kind: SeedKind; body: Body; age: number; touched: number; still: number; bounceUntil: number }
export interface Plant {
  type: 'plant'; id: number; kind: SeedKind; age: number;
  /** the thing it is rooted in, and where on it */
  host: Body; lx: number; ly: number; la: number;
  /** mushroom */ stage: number; cap: Fixture | null;
  /** root, gourd: a body of their own */ body: Body | null; size: number;
  /** vine */ target: Block | null; tx: number; ty: number; rope: Joint | null; reach: number;
}
interface Ground { type: 'ground' }
type Tag = Block | Machine | Seed | Plant | Ground;

export type Phase = 'ready' | 'moving' | 'won' | 'failed';

export const MUSHROOM = { stem: 0.55, capW: 1.15, capH: 0.62 };
const BOUNCE = { gain: 1.05, min: 8, max: 18 };
export const ROOT = { w: 0.9, h: 2.6, steps: 60 };
export const GOURD = { r: 0.95, density: 2.1, steps: 42, rollFrom: 24, rollTo: 110, speed: 5 };
const GROW_STEPS = [6, 14, 22]; // physical growth in three pushes
const VINE_REACH_STEPS = 24, VINE_PULL_STEPS = 100;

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
  stars = 0;
  events: SimEvent[] = [];

  private ground: Body;
  private nextId = 1;
  private calm = 0;
  private shotSteps = 0;
  private live = false; // damage only counts after the level has settled
  private blows = new Map<Block | Machine, { f: number; x: number; y: number; bySeed: boolean }>();
  private seedVel = { x: 0, y: 0 };
  private bounce: { x: number; y: number } | null = null;

  /** inert: seeds land but nothing grows. Used by the checks to measure how much the plants matter. */
  constructor(readonly level: LevelDef, private readonly inert = false) {
    this.left = { vine: 0, mushroom: 0, root: 0, gourd: 0, ...level.seeds };
    this.world = new World({ gravity: new Vec2(0, -GRAVITY), allowSleep: true });
    this.ground = this.world.createBody({ type: 'static', userData: { type: 'ground' } satisfies Ground });
    this.ground.createFixture({ shape: new Box(60, 2, new Vec2(level.world.width / 2, -2)), friction: 0.8 });
    for (const t of level.terrain ?? []) this.ground.createFixture({ shape: new Box(t.w / 2, t.h / 2, new Vec2(t.x, t.y), t.angle ?? 0), friction: 0.8 });

    for (const b of level.blocks) this.addBlock(b.mat, b.x, b.y, b.w, b.h, b.angle ?? 0);
    for (const m of level.machines) {
      const size = m.size ?? 1;
      const body = this.world.createBody({ type: 'dynamic', position: new Vec2(m.x, m.y), angularDamping: 0.6 });
      const s = size / 2;
      body.createFixture({
        shape: new Polygon([[-s * 0.8, -s], [s * 0.8, -s], [s, -s * 0.5], [s * 0.85, s * 0.6], [s * 0.4, s], [-s * 0.4, s], [-s * 0.85, s * 0.6], [-s, -s * 0.5]].map(([x, y]) => new Vec2(x, y))),
        density: 0.9, friction: 0.7, restitution: 0.1,
      });
      const mach: Machine = { type: 'machine', id: this.nextId++, size, look: m.look ?? 0, hp: MACHINE.hp, body, alive: true };
      body.setUserData(mach);
      this.machines.push(mach);
    }

    for (const g of level.grown ?? []) {
      const p: Plant = { type: 'plant', id: this.nextId++, kind: g.kind, age: 60, host: this.ground, lx: g.x, ly: 0, la: 0, stage: 1, cap: null, body: null, size: 0, target: null, tx: 0, ty: 0, rope: null, reach: 0 };
      this.buildCap(p); this.plants.push(p);
    }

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
    this.updateSeed();
    this.cullFallen();
    if (this.phase === 'moving') this.checkEnd();
  }

  // ---------------------------------------------------------------- contacts

  private preSolve(c: Contact): void {
    const a = tagOf(c.getFixtureA()), b = tagOf(c.getFixtureB());
    const plant = capOf(c.getFixtureA()) ?? capOf(c.getFixtureB());
    const s = this.seed;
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
      if (me.type === 'block' || me.type === 'machine') {
        // A seed is light but quick: give it a little extra bite.
        const force = f * (other.type === 'seed' ? 1.25 : 1);
        const old = this.blows.get(me);
        if (!old || old.f < force) this.blows.set(me, { f: force, x: p.x, y: p.y, bySeed: seedHit });
      }
    }
    if (f > 2 && (a.type === 'ground' || b.type === 'ground')) {
      this.events.push({ t: 'hit', mat: 'ground', x: p.x, y: p.y, force: f, bySeed: seedHit });
    }
  }

  private applyBlows(): void {
    let pierced = false;
    for (const [o, blow] of this.blows) {
      const min = o.type === 'machine' ? MACHINE.minHit : MATERIALS[o.mat].minHit;
      if (blow.f < min) continue;
      this.events.push({ t: 'hit', mat: o.type === 'machine' ? 'machine' : o.mat, x: blow.x, y: blow.y, force: blow.f, bySeed: blow.bySeed });
      o.hp -= blow.f;
      if (o.hp > 0) continue;
      if (o.type === 'machine') this.killMachine(o);
      else { this.breakBlock(o); if (blow.bySeed && o.mat === 'glass') pierced = true; }
    }
    // Glass shatters without swallowing the shot.
    if (pierced && this.seed) this.seed.body.setLinearVelocity(new Vec2(this.seedVel.x * 0.78, this.seedVel.y * 0.78));
  }

  private breakBlock(b: Block): void {
    if (!b.alive) return;
    const p = b.body.getPosition(), v = b.body.getLinearVelocity(), angle = b.body.getAngle(), av = b.body.getAngularVelocity();
    const pos = { x: p.x, y: p.y }, vel = { x: v.x, y: v.y };
    this.events.push({ t: 'break', mat: b.mat, x: pos.x, y: pos.y, w: b.w, h: b.h, angle, vx: vel.x, vy: vel.y });
    this.removeBlock(b);
    // Wood and stone snap into two real pieces; glass is gone.
    const long = Math.max(b.w, b.h);
    if (b.mat === 'glass' || long < 1.1) return;
    const alongX = b.w >= b.h, off = long / 4, w = alongX ? b.w / 2 - 0.02 : b.w, h = alongX ? b.h : b.h / 2 - 0.02;
    for (const s of [-1, 1]) {
      const lx = alongX ? off * s : 0, ly = alongX ? 0 : off * s;
      const c = Math.cos(angle), n = Math.sin(angle);
      const piece = this.addBlock(b.mat, pos.x + lx * c - ly * n, pos.y + lx * n + ly * c, w, h, angle);
      piece.body.setLinearVelocity(new Vec2(vel.x, vel.y));
      piece.body.setAngularVelocity(av + s * 0.8);
    }
  }

  private killMachine(m: Machine): void {
    if (!m.alive) return;
    m.alive = false;
    const p = m.body.getPosition();
    this.events.push({ t: 'dead', x: p.x, y: p.y, id: m.id });
    this.dropPlantsOn(m.body);
    this.world.destroyBody(m.body);
    if (this.machines.every((k) => !k.alive) && this.phase !== 'won') {
      this.phase = 'won';
      const { three, two } = this.level.stars;
      this.stars = this.shotsUsed <= three ? 3 : this.shotsUsed <= two ? 2 : 1;
      this.events.push({ t: 'won', stars: this.stars });
    }
  }

  // ---------------------------------------------------------------- seeds and plants

  private updateSeed(): void {
    const s = this.seed;
    if (!s) return;
    s.age++;
    const p = s.body.getPosition();
    if (p.x < -4 || p.x > this.level.world.width + 5 || p.y < -3) {
      this.events.push({ t: 'lost', x: p.x });
      this.world.destroyBody(s.body);
      this.seed = null;
      return;
    }
    let support: Body | null = null, supportY = 1e9, touching = false;
    for (let e = s.body.getContactList(); e; e = e.next) {
      if (!e.contact.isTouching() || !e.other) continue;
      if (capOf(e.contact.getFixtureA()) || capOf(e.contact.getFixtureB())) continue;
      touching = true;
      const y = e.contact.getWorldManifold(null)?.points[0]?.y ?? p.y;
      if (y < supportY) { supportY = y; support = e.other; }
    }
    if (touching && s.touched < 0) {
      s.touched = s.age;
      s.body.setAngularDamping(5);
      s.body.setLinearDamping(0.9);
    }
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
      stage: 0, cap: null, body: null, size: 0, target: null, tx: 0, ty: 0, rope: null, reach: 0,
    };
    if (s.kind === 'root') this.startRoot(plant, x);
    if (s.kind === 'gourd') this.startGourd(plant, x, p.y);
    if (s.kind === 'vine') this.pickBeam(plant, x, y + 0.2, support);
    this.plants.push(plant);
    this.calm = 0;
    this.events.push({ t: 'root', kind: s.kind, x, y });
  }

  /** The nearest wooden beam with room to pull it. Always the nearest, so the player can plan on it. */
  private pickBeam(plant: Plant, x: number, y: number, support: Body): void {
    let best = VINE_REACH;
    for (const b of this.blocks) {
      if (!b.alive || b.mat !== 'wood' || b.body === support) continue;
      const l = b.body.getLocalPoint(new Vec2(x, y));
      const cx = clamp(l.x, -b.w / 2, b.w / 2), cy = clamp(l.y, -b.h / 2, b.h / 2);
      const d = Math.sqrt((l.x - cx) * (l.x - cx) + (l.y - cy) * (l.y - cy));
      if (d >= VINE_MIN && d < best) { best = d; plant.target = b; plant.tx = cx; plant.ty = cy; }
    }
  }

  private growPlants(): void {
    for (const p of this.plants) {
      p.age++;
      if (p.kind === 'root') { this.growRoot(p); continue; }
      if (p.kind === 'gourd') { this.growGourd(p); continue; }
      if (p.kind === 'mushroom') {
        const i = GROW_STEPS.indexOf(p.age);
        if (i >= 0) { p.stage = (i + 1) / GROW_STEPS.length; this.buildCap(p); }
        continue;
      }
      p.reach = clamp(p.age / VINE_REACH_STEPS, 0, 1);
      const t = p.target;
      if (!t?.alive) { p.target = null; continue; }
      if (p.age < VINE_REACH_STEPS) continue;
      const from = t.body.getWorldPoint(new Vec2(p.tx, p.ty)), to = p.host.getWorldPoint(new Vec2(p.lx, p.ly + 0.2));
      const dx = to.x - from.x, dy = to.y - from.y, d = Math.sqrt(dx * dx + dy * dy);
      if (p.age === VINE_REACH_STEPS) this.events.push({ t: 'grab', x: from.x, y: from.y, plant: p.id });
      const pulling = p.age < VINE_REACH_STEPS + VINE_PULL_STEPS && d > 0.7;
      if (pulling) {
        const v = t.body.getLinearVelocity();
        const closing = d > 0 ? (v.x * dx + v.y * dy) / d : 0;
        const ramp = clamp((p.age - VINE_REACH_STEPS) / 20, 0, 1);
        const f = closing < 5 ? 62 * ramp : 0;
        t.body.applyForce(new Vec2((dx / d) * f, (dy / d) * f), from, true);
        if (p.host.isDynamic()) p.host.applyForce(new Vec2((-dx / d) * f, (-dy / d) * f), to, true);
      } else if (!p.rope && p.age >= VINE_REACH_STEPS + VINE_PULL_STEPS) {
        // Done pulling: the vine stays as a real rope for the shots to come.
        p.rope = this.world.createJoint(new RopeJoint({
          bodyA: p.host, bodyB: t.body, localAnchorA: new Vec2(p.lx, p.ly + 0.2), localAnchorB: new Vec2(p.tx, p.ty),
          maxLength: Math.max(d, 0.7) + 0.05, collideConnected: true,
        }));
      }
    }
  }

  /** The root breaks out of the ground straight below the seed, whatever the seed landed on, and lifts all of it. */
  private startRoot(plant: Plant, x: number): void {
    let top = 0;
    for (const t of this.level.terrain ?? []) if (!t.angle && Math.abs(t.x - x) < t.w / 2) top = Math.max(top, t.y + t.h / 2);
    const body = this.world.createBody({ type: 'kinematic', position: new Vec2(x, top - ROOT.h / 2 - 0.02) });
    const w = ROOT.w / 2, h = ROOT.h / 2;
    body.createFixture({ shape: new Polygon([[-w, -h], [w, -h], [w, h - 0.18], [w * 0.6, h], [-w * 0.6, h], [-w, h - 0.18]].map(([a, b]) => new Vec2(a, b))), friction: 0.9, restitution: 0 });
    body.setUserData(plant);
    plant.body = body; plant.host = body; plant.lx = 0; plant.ly = -h; plant.la = 0; plant.ty = top;
  }
  private growRoot(p: Plant): void {
    if (p.age > ROOT.steps + 1 || !p.body) return;
    // Eases in and out; the last call stops it dead.
    const u = p.age / ROOT.steps, v = p.age <= ROOT.steps ? (6 * u * (1 - u) * ROOT.h) / (ROOT.steps * DT) : 0;
    p.stage = clamp(u, 0, 1);
    p.body.setLinearVelocity(new Vec2(0, v));
    if (p.age % 6 === 0) this.wakeAll();
  }

  /** The gourd swells into a heavy ball that rolls, drops and crushes like any other object. */
  private startGourd(plant: Plant, x: number, y: number): void {
    const body = this.world.createBody({ type: 'dynamic', position: new Vec2(x, y), angularDamping: 1.2, linearDamping: 0.05 });
    body.setUserData(plant);
    plant.body = body; plant.host = body; plant.lx = plant.ly = plant.la = 0;
    this.sizeGourd(plant, SEED_R);
  }
  private growGourd(p: Plant): void {
    if (!p.body) return;
    // It sets off rolling away from the player, which is what makes it a wrecking ball and easy to predict.
    if (p.age > GOURD.rollFrom && p.age < GOURD.rollTo) {
      const v = p.body.getLinearVelocity();
      if (v.x < GOURD.speed) p.body.applyForceToCenter(new Vec2(p.body.getMass() * 9, 0), true);
    }
    if (p.age > GOURD.steps || p.age % 3) return;
    p.stage = p.age / GOURD.steps;
    this.sizeGourd(p, SEED_R + (GOURD.r - SEED_R) * p.stage);
    this.wakeAll();
  }
  private sizeGourd(p: Plant, r: number): void {
    const old = p.body!.getFixtureList();
    p.size = r;
    p.body!.createFixture({ shape: new Circle(r), density: GOURD.density, friction: 0.7, restitution: 0.05 });
    if (old) p.body!.destroyFixture(old);
  }
  private wakeAll(): void {
    for (const b of this.blocks) if (b.alive) b.body.setAwake(true);
    for (const m of this.machines) if (m.alive) m.body.setAwake(true);
    for (const p of this.plants) if (p.kind === 'gourd') p.body?.setAwake(true);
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

  /** Plants whose support is destroyed fall away with it. */
  private dropPlantsOn(body: Body): void {
    for (let i = this.plants.length - 1; i >= 0; i--) if (this.plants[i].host === body) this.plants.splice(i, 1);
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
    for (const p of this.plants) if (p.target === b) { p.target = null; p.rope = null; } // destroying a body destroys its joints
    this.world.destroyBody(b.body);
  }

  private cullFallen(): void {
    const out = (b: Body) => { const p = b.getPosition(); return p.y < -4 || p.x < -8 || p.x > this.level.world.width + 9; };
    for (const b of this.blocks) if (b.alive && out(b.body)) this.removeBlock(b);
    for (const m of this.machines) if (m.alive && out(m.body)) this.killMachine(m);
    for (const p of [...this.plants]) if (p.kind === 'gourd' && p.body && out(p.body)) { const b = p.body; this.dropPlantsOn(b); this.world.destroyBody(b); }
  }

  private checkEnd(): void {
    if (this.seed) return;
    const last = this.plants[this.plants.length - 1];
    const growing = last && last.age < (last.kind === 'mushroom' ? 40 : last.kind === 'root' ? ROOT.steps + 4 : last.kind === 'gourd' ? GOURD.rollTo : last.target ? VINE_REACH_STEPS + VINE_PULL_STEPS + 2 : VINE_REACH_STEPS + 6);
    let moving = false;
    for (const o of [...this.blocks, ...this.machines, ...this.plants.flatMap((p) => (p.kind === 'gourd' && p.body ? [{ alive: true, body: p.body }] : []))]) {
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
      f[0] = p.lx; f[1] = p.ly; f[2] = p.la; u.forEach(add);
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
