import * as THREE from 'three';
import { clamp } from '../city/math';
import { CAR_PAINT, MATERIAL, NEON, VEHICLE_SHELL } from '../core/palette';
import { PATH_PARS, type NeonUniforms } from './glsl';
import { GlowMode, glowMaterial } from './glow';
import { mergeParts, toInstanced } from './geom';
import { packPaths, type Path, type Vehicle } from './lanes';
import { CAR_MODELS, FLYER_HULLS, carModel, hullGeometry, type CarModel } from './vehicleModels';

export const PATH_TEX_WIDTH = 512;

function pathTexture(paths: readonly Path[]): THREE.DataTexture {
  const data = packPaths(paths, PATH_TEX_WIDTH);
  const tex = new THREE.DataTexture(
    data,
    PATH_TEX_WIDTH,
    Math.max(1, paths.length),
    THREE.RGBAFormat,
    THREE.FloatType,
  );
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function instanceAttributes(
  geo: THREE.InstancedBufferGeometry,
  paths: readonly Path[],
  list: readonly Vehicle[],
): void {
  const n = list.length;
  const iPath = new Float32Array(n * 4);
  const iMotion = new Float32Array(n * 4);
  const iExtra = new Float32Array(n * 2);
  list.forEach((v, i) => {
    const p = paths[v.path] as Path;
    iPath.set(
      [
        v.path,
        p.closed ? 1 : 0,
        Math.min(0.45, p.fade / Math.max(p.length, 1)),
        p.kind === 'flying' ? 1 : 0,
      ],
      i * 4,
    );
    iMotion.set([v.u0, v.speed, v.dir, v.lane], i * 4);
    iExtra.set([v.lift, v.seed % 1000], i * 2);
  });
  geo.setAttribute('iPath', new THREE.InstancedBufferAttribute(iPath, 4));
  geo.setAttribute('iMotion', new THREE.InstancedBufferAttribute(iMotion, 4));
  geo.setAttribute('iExtra', new THREE.InstancedBufferAttribute(iExtra, 2));
  geo.instanceCount = n;
}

const PAINT_TOTAL = CAR_PAINT.reduce((a, [, w]) => a + w, 0);

export function carPaint(seed: number): number {
  let r = (((Math.abs(Math.floor(seed)) * 2654435761) % 4294967296) / 4294967296) * PAINT_TOTAL;
  for (const [color, w] of CAR_PAINT) {
    if (r < w) return color;
    r -= w;
  }
  return (CAR_PAINT[0] as readonly [number, number])[0];
}

function paintAttribute(
  geo: THREE.InstancedBufferGeometry,
  list: readonly Vehicle[],
  kind: 'car' | 'fly' | 'train',
): void {
  const paint = new Float32Array(list.length * 3);
  const c = new THREE.Color();
  list.forEach((v, i) => {
    const hex =
      kind === 'car'
        ? carPaint(v.seed)
        : kind === 'fly'
          ? VEHICLE_SHELL.flyer
          : VEHICLE_SHELL.train;
    c.setHex(hex).toArray(paint, i * 3);
  });
  geo.setAttribute('iPaint', new THREE.InstancedBufferAttribute(paint, 3));
}

// aKind = 종류 + 10 × (차종 + 1). 차종 0은 모든 인스턴스(비행 차량). 셰이더가 맞지 않는 차종을 버린다
// 5, 6은 전조등과 후미등 라이트 바: 가로는 월드 길이, 두께는 화면에서 최소 굵기를 지킨다
function lightGeometry(model: CarModel | null): THREE.BufferGeometry {
  const pos: number[] = [];
  const corner: number[] = [];
  const kind: number[] = [];
  const index: number[] = [];
  const tag = model ? (CAR_MODELS.indexOf(model) + 1) * 10 : 0;
  const quad = (
    pts: readonly (readonly [number, number, number, number, number])[],
    k: number,
  ): void => {
    const base = pos.length / 3;
    for (const [x, y, z, cx, cy] of pts) {
      pos.push(x, y, z);
      corner.push(cx, cy);
      kind.push(k + tag);
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const sprite = (x: number, y: number, z: number, k: number): void =>
    quad(
      [
        [x, y, z, -1, -1],
        [x, y, z, 1, -1],
        [x, y, z, 1, 1],
        [x, y, z, -1, 1],
      ],
      k,
    );
  const bar = (x: number, y: number, half: number, k: number): void =>
    quad(
      [
        [x, y, -half, -1, -1],
        [x, y, half, 1, -1],
        [x, y, half, 1, 1],
        [x, y, -half, -1, 1],
      ],
      k,
    );
  const hull = model
    ? (model.hulls[0] as (typeof model.hulls)[number])
    : (FLYER_HULLS[0] as (typeof FLYER_HULLS)[number]);
  const front = hull.len / 2 + 0.04;
  const y = model ? model.lightY : 0.05;
  const side = hull.wid * 0.36;
  sprite(front, y, -side, 0);
  sprite(front, y, side, 0);
  sprite(-front, y, -side, 1);
  sprite(-front, y, side, 1);
  bar(front, y + 0.05, hull.wid * 0.4, 5);
  bar(-front, y + 0.05, hull.wid * 0.42, 6);
  if (!model) {
    sprite(0, -0.75, 0, 3);
  } else {
    const x0 = front + 0.2;
    quad(
      [
        [x0, 0.06, -1.4, 0, -1.4 / 2.6],
        [x0 + 9.6, 0.06, -2.6, 1, -1],
        [x0 + 9.6, 0.06, 2.6, 1, 1],
        [x0, 0.06, 1.4, 0, 1.4 / 2.6],
      ],
      2,
    );
    index.splice(index.length - 6, 6, ...[0, 2, 1, 0, 3, 2].map((i) => pos.length / 3 - 4 + i));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aCorner', new THREE.Float32BufferAttribute(corner, 2));
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 1));
  g.setIndex(index);
  return g;
}

function carLightsGeometry(): THREE.BufferGeometry {
  return mergeParts(CAR_MODELS.map((m) => lightGeometry(m)));
}

const TRAIN_CARS = 6;
const CAR_LEN = 20;

// aKind 4 = 창문 띠. 칸마다 경로 위 자기 위치라 열차가 휘어짐
function carLightGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const corner: number[] = [];
  const kind: number[] = [];
  const index: number[] = [];
  const x0 = -CAR_LEN / 2 + 1;
  const x1 = CAR_LEN / 2 - 1;
  for (const z of [-1.62, 1.62]) {
    const base = pos.length / 3;
    for (const [x, y, cx, cy] of [
      [x0, 1.5, 0, 0],
      [x1, 1.5, x1 - x0, 0],
      [x1, 2.6, x1 - x0, 1],
      [x0, 2.6, 0, 1],
    ] as const) {
      pos.push(x, y, z);
      corner.push(cx, cy);
      kind.push(4);
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aCorner', new THREE.Float32BufferAttribute(corner, 2));
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 1));
  g.setIndex(index);
  return g;
}

function withGlass(g: THREE.BufferGeometry, cabin: boolean): THREE.BufferGeometry {
  const normal = g.getAttribute('normal');
  const glass = new Float32Array(normal.count);
  if (cabin)
    for (let i = 0; i < normal.count; i++) glass[i] = Math.abs(normal.getY(i)) < 0.5 ? 1 : 0;
  g.setAttribute('aGlass', new THREE.Float32BufferAttribute(glass, 1));
  return g;
}

function carBodyGeometry(): THREE.BufferGeometry {
  return withGlass(new THREE.BoxGeometry(CAR_LEN - 0.8, 3.2, 3.1).translate(0, 1.8, 0), false);
}

export function trainCars(trains: readonly Vehicle[], paths: readonly Path[]): Vehicle[] {
  const out: Vehicle[] = [];
  for (const t of trains) {
    const len = paths[t.path]?.length ?? 1;
    for (let k = 0; k < TRAIN_CARS; k++) {
      out.push({ ...t, u0: (t.u0 - (k * CAR_LEN) / len + 1) % 1 });
    }
  }
  return out;
}

function bodyGeometry(model: CarModel | null): THREE.BufferGeometry {
  return hullGeometry(model ? model.hulls : FLYER_HULLS);
}

function lightMaterial(shared: NeonUniforms, pathTex: THREE.DataTexture): THREE.ShaderMaterial {
  return glowMaterial(shared, GlowMode.vehicle, {
    uniforms: {
      uPath: { value: pathTex },
      uHead: { value: new THREE.Color(MATERIAL.headlight).multiplyScalar(3.5) },
      uTail: { value: new THREE.Color(MATERIAL.taillight).multiplyScalar(3.2) },
      uGlowA: { value: new THREE.Color(NEON.neonCyan.hex).multiplyScalar(1.6) },
      uGlowB: { value: new THREE.Color(NEON.neonOrange.hex).multiplyScalar(1.6) },
    },
  });
}

export function bodyMaterial(
  shared: NeonUniforms,
  pathTex: THREE.DataTexture,
): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ metalness: 0.35, roughness: 0.4 });
  const glass = new THREE.Color(VEHICLE_SHELL.glass);
  const cabin = new THREE.Color(VEHICLE_SHELL.cabin).multiplyScalar(0.12);
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uPath = { value: pathTex };
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uGlass = { value: glass };
    shader.uniforms.uCabin = { value: cabin };
    shader.uniforms.uNight = shared.uNight;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uGlass;\nuniform vec3 uCabin;\nuniform float uNight;\nvarying vec3 vPaint;\nvarying float vGlass;',
      )
      .replace('#include <color_fragment>', 'diffuseColor.rgb = mix(vPaint, uGlass, vGlass);')
      .replace(
        '#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.0, vGlass);',
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.08, vGlass);',
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uCabin * vGlass * uNight; // 밤의 옅은 실내등',
      );
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform float uTime;\nattribute vec3 iPaint;\nattribute float aGlass;\nvarying vec3 vPaint;\nvarying float vGlass;\n${PATH_PARS}`,
      )
      .replace(
        '#include <beginnormal_vertex>', // begin_vertex보다 먼저 실행됨
        `vec3 vP; vec3 vF; vec3 vR; float vFade;
        vehicleFrame(vP, vF, vR, vFade);
        vPaint = iPaint;
        vGlass = aGlass;
        vec3 objectNormal = vF * normal.x + vec3(0.0, normal.y, 0.0) + vR * normal.z;
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3(tangent.xyz);
        #endif`,
      )
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = vP + (vF * position.x + vec3(0.0, position.y, 0.0) + vR * position.z) * vFade;`,
      );
  };
  m.customProgramCacheKey = () => 'neon-vehicle-body';
  return m;
}

export interface Traffic {
  group: THREE.Group;
  vehicles: number;
  flying: number;
  trains: number;
  setShare(share: number): void;
  drawn(): { vehicles: number; flying: number };
  update(dt: number): void;
  dispose(): void;
}

const SHARE_FADE_S = 1.5;

// 경로마다 첫 차가 모든 둘째 차보다 앞: 앞부분만 그려도 빈 경로가 없음
export function shareOrder(list: readonly Vehicle[]): Vehicle[] {
  const byPath = new Map<number, Vehicle[]>();
  for (const v of list) {
    const g = byPath.get(v.path);
    if (g) g.push(v);
    else byPath.set(v.path, [v]);
  }
  const keyed: { v: Vehicle; k: number }[] = [];
  for (const g of byPath.values()) {
    g.sort((a, z) => a.seed - z.seed);
    g.forEach((v, r) => keyed.push({ v, k: r / g.length }));
  }
  keyed.sort((a, z) => a.k - z.k || a.v.seed - z.v.seed);
  return keyed.map((e) => e.v);
}

export function buildTraffic(
  shared: NeonUniforms,
  paths: readonly Path[],
  vehicles: readonly Vehicle[],
): Traffic {
  const group = new THREE.Group();
  group.name = 'neon-traffic';
  const tex = pathTexture(paths);
  const disposables: { dispose(): void }[] = [tex];
  const kindOf = (v: Vehicle): 'car' | 'fly' | 'train' => {
    const k = paths[v.path]?.kind;
    return k === 'flying' ? 'fly' : k === 'rail' ? 'train' : 'car';
  };
  const cars = vehicles.filter((v) => kindOf(v) === 'car');
  const flyers = vehicles.filter((v) => kindOf(v) === 'fly');
  const trains = trainCars(
    vehicles.filter((v) => kindOf(v) === 'train'),
    paths,
  );
  const sets: ['car' | 'fly' | 'train', Vehicle[]][] = [
    ['car', cars],
    ['fly', flyers],
    ['train', trains],
  ];
  // 비율로 줄일 때 그리는 범위: 전체 목록 앞 p대. 차종별 몸체는 그 안에 든 자기 차종 수만큼
  const scaled: { geo: THREE.InstancedBufferGeometry; n: number; count: (p: number) => number }[] =
    [];
  const bm = bodyMaterial(shared, tex);
  const lm = lightMaterial(shared, tex);
  disposables.push(lm, bm);
  const addMesh = (
    geo: THREE.InstancedBufferGeometry,
    mat: THREE.Material,
    name: string,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.frustumCulled = false; // 위치는 셰이더가 정함
    m.castShadow = false;
    m.receiveShadow = false;
    group.add(m);
    disposables.push(geo);
    return m;
  };
  for (const [kind, raw] of sets) {
    if (!raw.length) continue;
    const list = kind === 'train' ? raw : shareOrder(raw);
    const lg = toInstanced(
      kind === 'train'
        ? carLightGeometry()
        : kind === 'car'
          ? carLightsGeometry()
          : lightGeometry(null),
    );
    instanceAttributes(lg, paths, list);
    addMesh(lg, lm, `${kind}-lights`).renderOrder = 2;
    if (kind !== 'train') scaled.push({ geo: lg, n: list.length, count: (p) => p });
    const bodies: [string, Vehicle[], THREE.BufferGeometry, (p: number) => number][] = [];
    if (kind === 'car') {
      CAR_MODELS.forEach((m, mi) => {
        const sub = list.filter((v) => carModel(v.seed) === mi);
        const before = new Uint32Array(list.length + 1);
        list.forEach(
          (v, i) => (before[i + 1] = (before[i] as number) + (carModel(v.seed) === mi ? 1 : 0)),
        );
        if (sub.length)
          bodies.push([
            `car-${m.name}-bodies`,
            sub,
            bodyGeometry(m),
            (p) => before[p] ?? sub.length,
          ]);
      });
    } else {
      bodies.push([
        `${kind}-bodies`,
        list,
        kind === 'train' ? carBodyGeometry() : bodyGeometry(null),
        (p) => p,
      ]);
    }
    for (const [name, sub, geo, count] of bodies) {
      const bg = toInstanced(geo);
      instanceAttributes(bg, paths, sub);
      paintAttribute(bg, sub, kind);
      addMesh(bg, bm, name);
      if (kind !== 'train') scaled.push({ geo: bg, n: list.length, count });
    }
  }
  let target = 1;
  let current = 1;
  return {
    group,
    vehicles: cars.length,
    flying: flyers.length,
    trains: trains.length / TRAIN_CARS,
    setShare(share) {
      target = Number.isFinite(share) ? clamp(share, 0, 1) : 1;
    },
    drawn() {
      return {
        vehicles: Math.round(cars.length * target),
        flying: Math.round(flyers.length * target),
      };
    },
    update(dt) {
      if (current === target) return;
      const step = dt / SHARE_FADE_S;
      current =
        current < target ? Math.min(target, current + step) : Math.max(target, current - step);
      for (const s of scaled) s.geo.instanceCount = s.count(Math.round(s.n * current));
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
