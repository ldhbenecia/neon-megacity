// Geometry the city worker builds after the layout (src/city/layout.worker.ts). Without a worker
// the same functions run on the main thread, loaded on demand (src/boot.ts), so the builders stay
// out of the first-load JS. Both read LAYOUT: call them after setLayout.
import { PUDDLE_SIZE, buildRoads, buildSidewalks, puddleData } from '../buildings/roads';
import { packGeometry } from '../core/packedGeometry';
import { buildChannel, buildGround } from '../terrain/ground';
import type { BuildingsPrebuilt, TerrainPrebuilt } from './loadLayout';
import type { Layout } from './types';

export function terrainGeometry(): TerrainPrebuilt {
  return { ground: packGeometry(buildGround()), channel: packGeometry(buildChannel()) };
}

export function buildingsGeometry(layout: Layout): BuildingsPrebuilt {
  return {
    roads: packGeometry(buildRoads(layout)),
    walks: packGeometry(buildSidewalks(layout)),
    puddle: puddleData(layout.seed, PUDDLE_SIZE),
  };
}
