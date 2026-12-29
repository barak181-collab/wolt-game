/** Garden and scrapyard: springy bamboo, brittle clay, heavy scrap iron. */
export type Material = 'bamboo' | 'clay' | 'scrap';
/** vine: a bridge that carries seeds forward. mushroom: a trampoline. root: takes apart every built thing within reach. */
export type SeedKind = 'vine' | 'mushroom' | 'root';
export const KINDS: readonly SeedKind[] = ['vine', 'mushroom', 'root'];

/** All positions are the centre of the item, in metres. y = 0 is the ground, up is positive. */
export interface BlockDef { mat: Material; x: number; y: number; w: number; h: number; angle?: number }
export interface MachineDef { x: number; y: number; size?: number; /** appearance only */ look?: 0 | 1 | 2 }
/** Solid and never moves. earth: soil the garden can bloom on. frame: the old glasshouse, which nothing can break. */
export interface TerrainDef { x: number; y: number; w: number; h: number; look?: 'earth' | 'frame' }
/** A gap in the ground filled with water. Seeds that fall in are gone. */
export interface PondDef { x: number; w: number }
export type Theme = 'dawn' | 'noon' | 'dusk';
export interface LevelDef {
  id: string;
  theme?: Theme;
  world: { width: number; height: number };
  launcher: { x: number; y: number };
  /** Seeds in the bag. The player may pick either kind while any remain. */
  seeds: Partial<Record<SeedKind, number>>;
  /** A kind the player meets here for the first time. */
  teaches?: SeedKind;
  /** Which kind is loaded first. */
  first: SeedKind;
  /** Metres of bare soil each seed still in the bag turns green after a win. */
  spread: number;
  ponds?: PondDef[];
  terrain?: TerrainDef[];
  blocks: BlockDef[];
  machines: MachineDef[];
}

export interface Shot { kind: SeedKind; /** degrees above horizontal */ angle: number; /** 0..1 */ power: number }

export type SimEvent =
  | { t: 'launch'; x: number; y: number; power: number }
  | { t: 'hit'; mat: Material | 'ground' | 'machine'; x: number; y: number; force: number; bySeed: boolean }
  | { t: 'break'; mat: Material; x: number; y: number; w: number; h: number; angle: number; vx: number; vy: number }
  | { t: 'freed'; x: number; y: number; id: number }
  | { t: 'bounce'; x: number; y: number; plant: number }
  | { t: 'root'; kind: SeedKind; x: number; y: number }
  | { t: 'grab'; x: number; y: number; plant: number }
  | { t: 'splash'; x: number }
  | { t: 'lost'; x: number }
  | { t: 'ready' }
  | { t: 'sow'; x: number }
  | { t: 'won'; bloom: number }
  | { t: 'failed' };
