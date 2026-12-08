import { zoneAt } from '../districts';
import { onBridge } from '../highways';
import { footprintObb, obbBounds, obbOverlap, type Obb } from '../math';
import { HALF_X, HALF_Z, bankPoint, RIVER, parkWidthAt, riverFrame, surfaceHeight } from '../river';
import { GridHash } from '../spatial';
import type {
  Bridge,
  BuildingSpec,
  DistrictZone,
  Road,
  SlotKind,
  StreetSlot,
  Vec2,
} from '../types';
import { zoneRng, buildableGround, inKeepout } from './ground';
import type { LotsResult } from './lots';

const SIGN_STREETS = new Set<DistrictZone['kind']>(['sangga', 'nightlife', 'oldtown']);

/** Street slots (ART_DIRECTION 6.2). */
export function buildSlots(
  seed: number,
  roads: readonly Road[],
  buildings: readonly BuildingSpec[],
  bridges: readonly Bridge[],
  alleys: LotsResult['alleys'],
  keepout: readonly Obb[],
): StreetSlot[] {
  const rng = zoneRng(seed, 'slots');
  const hash = new GridHash();
  const footprints = buildings.map(footprintObb);
  footprints.forEach((o, id) => hash.insert(id, obbBounds(o)));
  const slots: StreetSlot[] = [];
  const free = (p: Vec2): boolean => {
    const probe: Obb = { x: p.x, z: p.z, hw: 0.8, hd: 0.8, rotY: 0 };
    for (const id of hash.query(obbBounds(probe))) {
      if (obbOverlap(footprints[id] as Obb, probe)) return false;
    }
    if (inKeepout(keepout, p.x, p.z, 1)) return false;
    // Park strips (둔치) are fine; open water, 샛강 included, forest and the mountain feet are not.
    return (
      Math.abs(p.x) < HALF_X &&
      Math.abs(p.z) < HALF_Z &&
      surfaceHeight(p.x, p.z) > RIVER.waterY + 0.5 &&
      buildableGround(zoneAt(p.x, p.z), p.x, p.z)
    );
  };
  const add = (kind: SlotKind, p: Vec2, rotY: number): void => {
    if (!free(p)) return;
    slots.push({ kind, x: p.x, z: p.z, y: surfaceHeight(p.x, p.z), rotY, seed: rng.int(0, 1e9) });
  };
  /** Point on a road at parameter t, `offset` from its center line (side ±1). */
  const along = (r: Road, t: number, side: number, offset: number): Vec2 => {
    const dx = r.b.x - r.a.x;
    const dz = r.b.z - r.a.z;
    const len = Math.hypot(dx, dz);
    return {
      x: r.a.x + dx * t + (-dz / len) * offset * side,
      z: r.a.z + dz * t + (dx / len) * offset * side,
    };
  };
  const roadYaw = (r: Road): number => Math.atan2(-(r.b.z - r.a.z), r.b.x - r.a.x);

  let busAcc = 700;
  let signAcc = 0;
  for (const r of roads) {
    const len = Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z);
    const yaw = roadYaw(r);
    const curb = r.width / 2 + 1.2;
    if (r.kind === 'stair') {
      for (let s = 4, k = 0; s < len; s += 9, k++) {
        add('stairLamp', along(r, s / len, k % 2 ? 1 : -1, r.width / 2 + 0.6), yaw);
      }
      continue;
    }
    if (r.kind !== 'arterial' && r.kind !== 'street') continue;
    const lightStep = r.kind === 'arterial' ? 50 : 120;
    for (let s = lightStep / 2, k = 0; s < len; s += lightStep, k++) {
      add('streetLight', along(r, s / len, k % 2 ? 1 : -1, curb), yaw);
    }
    if (!SIGN_STREETS.has(r.district)) {
      const treeStep = r.district === 'apartment' || r.kind === 'arterial' ? 40 : 75;
      for (let s = treeStep / 3, k = 0; s < len; s += treeStep, k++) {
        add('tree', along(r, s / len, k % 2 ? -1 : 1, r.width / 2 + 2), yaw);
      }
    } else {
      signAcc += len;
      while (signAcc > 110) {
        signAcc -= 110;
        add('signPole', along(r, rng.range(0.1, 0.9), rng.chance(0.5) ? 1 : -1, curb - 0.4), yaw);
      }
    }
    busAcc += len;
    if (busAcc > 1500 && len > 80) {
      busAcc = 0;
      add('busStop', along(r, 0.5, 1, curb + 0.6), yaw);
    }
  }
  // 포장마차: riverside park strips and a few sangga alleys.
  for (const side of [-1, 1] as const) {
    for (let x = -HALF_X + 40; x <= HALF_X - 40; x += 75) {
      if (!rng.chance(0.75)) continue;
      const f = riverFrame(x);
      // Middle of the park strip (둔치).
      const p = bankPoint(x, side, -parkWidthAt(x) / 2);
      if (onBridge(bridges, p, 8)) continue;
      add('pojangmacha', p, Math.atan2(-f.along.z, f.along.x));
    }
  }
  for (const a of alleys) {
    if (!rng.chance(0.05)) continue;
    const t = rng.range(0.2, 0.8);
    add(
      'pojangmacha',
      { x: a.a.x + (a.b.x - a.a.x) * t, z: a.a.z + (a.b.z - a.a.z) * t },
      a.zone.gridAngle,
    );
  }
  return slots;
}
