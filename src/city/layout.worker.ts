import { packGeometry, packedBuffers } from '../core/packedGeometry';
import { PUDDLE_SIZE, buildRoads, buildSidewalks, puddleData } from '../buildings/roads';
import { buildChannel, buildGround } from '../terrain/ground';
import { buildGreenbeltData } from '../terrain/greenbelt';
import { generateLayout } from './generate';
import { setLayout } from './layout';
import type { CityMessage } from './loadLayout';

self.onmessage = (e: MessageEvent<{ seed: number }>) => {
  const layout = generateLayout(e.data.seed);
  postMessage({ kind: 'layout', layout } satisfies CityMessage);
  setLayout(layout);
  const greenbelt = buildGreenbeltData(layout);
  const terrain = {
    ground: packGeometry(buildGround()),
    channel: packGeometry(buildChannel()),
    greenbelt,
  };
  postMessage({ kind: 'terrain', terrain } satisfies CityMessage, {
    transfer: [
      ...packedBuffers(terrain.ground),
      ...packedBuffers(terrain.channel),
      greenbelt.field.data.buffer as ArrayBuffer,
      greenbelt.trees.buffer as ArrayBuffer,
      greenbelt.pylons.buffer as ArrayBuffer,
    ],
  });
  const buildings = {
    roads: packGeometry(buildRoads(layout)),
    walks: packGeometry(buildSidewalks(layout)),
    puddle: puddleData(layout.seed, PUDDLE_SIZE),
  };
  postMessage({ kind: 'buildings', buildings } satisfies CityMessage, {
    transfer: [
      ...packedBuffers(buildings.roads),
      ...packedBuffers(buildings.walks),
      buildings.puddle.buffer as ArrayBuffer,
    ],
  });
};
