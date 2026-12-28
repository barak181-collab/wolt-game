export type Material = 'wood' | 'glass' | 'stone';
export type SeedKind = 'vine' | 'mushroom';

/** All positions are the centre of the item, in metres. y = 0 is the ground, up is positive. */
export interface BlockDef { mat: Material; x: number; y: number; w: number; h: number; angle?: number }
export interface MachineDef { x: number; y: number; size?: number }
export interface LevelDef {
  id: string;
  world: { width: number; height: number };
  launcher: { x: number; y: number };
  /** Seeds in the bag. The player may pick either kind while any remain. */
  seeds: Record<SeedKind, number>;
  /** Which kind is loaded first. */
  first: SeedKind;
  /** Most shots used that still earns 3 and 2 stars. */
  stars: { three: number; two: number };
  blocks: BlockDef[];
  machines: MachineDef[];
}

export interface Shot { kind: SeedKind; /** degrees above horizontal */ angle: number; /** 0..1 */ power: number }

export type SimEvent =
  | { t: 'launch'; x: number; y: number; power: number }
  | { t: 'hit'; mat: Material | 'ground' | 'machine'; x: number; y: number; force: number; bySeed: boolean }
  | { t: 'break'; mat: Material; x: number; y: number; w: number; h: number; angle: number; vx: number; vy: number }
  | { t: 'dead'; x: number; y: number; id: number }
  | { t: 'bounce'; x: number; y: number; plant: number }
  | { t: 'root'; kind: SeedKind; x: number; y: number }
  | { t: 'grab'; x: number; y: number; plant: number }
  | { t: 'lost'; x: number }
  | { t: 'ready' }
  | { t: 'won'; stars: number }
  | { t: 'failed' };
