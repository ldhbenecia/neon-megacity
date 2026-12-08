import { zoneAt } from '../districts';
import type { LandmarkDef } from '../landmarks';
import { RIVER_CLEARANCE } from '../constants';
import { obbBounds, obbCorners, obbOverlap, toWorld, type Obb } from '../math';
import { waterClear } from '../river';
import { GridHash } from '../spatial';
import type { PalaceBuilding } from '../palace';
import type { Block, DistrictZone, Vec2 } from '../types';
import { Obstacles, buildableGround, sidesFlat, PALACE_FRONT } from './ground';
import type { LocalRect } from './lotGrid';

export interface Lot {
  obb: Obb;
  zone: DistrictZone;
  blockId: number;
  /** Set on tower-field lots of a megacore: fixed height and tier (0 = landmark). */
  tower?: { h: number; tier: number };
  /** Set on 테헤란로 media-slab lots. */
  media?: boolean;
  /** Set on bank-row apartment lots: clear gap (m) to the next row toward the land. */
  rowGap?: number;
  /**
   * Set on bank-row apartment lots: unbroken run of neighbouring slabs (new per row, and again
   * after a rejected slab), so a named complex never spans a row change or a gap.
   */
  aptRun?: number;
  /** Set on bank-row apartment lots: order within the run (a skipped number is a gap). */
  aptSeq?: number;
  /** Set on palace lots: which 경복궁 building (its name and form follow). */
  palace?: PalaceBuilding;
  /** Set on landmark lots (landmarks.ts): the landmark this building is. */
  landmark?: LandmarkDef;
}

/** Lots and blocks placed so far, and the rules a new lot must pass. */
export class LotBook {
  readonly lots: Lot[] = [];
  readonly blocks: Block[] = [];
  readonly alleys: { a: Vec2; b: Vec2; zone: DistrictZone }[] = [];
  private readonly hash = new GridHash();

  constructor(
    private readonly obstacles: Obstacles,
    private readonly keepout: readonly Obb[],
  ) {}

  accept(o: Obb, zone: DistrictZone, own?: Obb): boolean {
    const corners = obbCorners(o);
    for (const p of [...corners, { x: o.x, z: o.z }]) {
      if (zoneAt(p.x, p.z).id !== zone.id) return false;
      if (!waterClear(p.x, p.z, RIVER_CLEARANCE)) return false;
      if (!buildableGround(zone, p.x, p.z)) return false;
    }
    if (!sidesFlat(corners, zone)) return false;
    if (obbOverlap(o, PALACE_FRONT, -1e-6)) return false;
    if (this.keepout.some((k) => k !== own && obbOverlap(o, k, 4))) return false;
    if (this.obstacles.blocked(o)) return false;
    for (const id of this.hash.query(obbBounds(o))) {
      if (obbOverlap((this.lots[id] as Lot).obb, o, -1e-6)) return false; // touching lots are fine
    }
    return true;
  }

  /** Local rectangle (u0..u1, v0..v1) around block center c is free of obstacles. */
  clear(c: Vec2, r: LocalRect, rotY: number): boolean {
    const mid = toWorld((r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2, rotY);
    const o: Obb = {
      x: c.x + mid.x,
      z: c.z + mid.z,
      hw: (r.u1 - r.u0) / 2,
      hd: (r.v1 - r.v0) / 2,
      rotY,
    };
    // A block's alleys run inside this rectangle, so it must not reach a landmark site either.
    return !this.obstacles.blocked(o) && !this.keepout.some((k) => obbOverlap(o, k, 0));
  }

  addLot(lot: Lot): void {
    this.hash.insert(this.lots.length, obbBounds(lot.obb));
    this.lots.push(lot);
  }

  /** A lot that is a block of its own; the block takes `dims` (default: the lot's rectangle). */
  addSingle(
    zone: DistrictZone,
    obb: Obb,
    extra: Partial<Lot>,
    dims: { w: number; d: number; rotY: number } = { w: obb.hw * 2, d: obb.hd * 2, rotY: obb.rotY },
  ): void {
    const blockId = this.blocks.length;
    this.blocks.push({
      id: blockId,
      zoneId: zone.id,
      district: zone.kind,
      x: obb.x,
      z: obb.z,
      ...dims,
      buildingIds: [],
    });
    this.addLot({ obb, zone, blockId, ...extra });
  }
}
