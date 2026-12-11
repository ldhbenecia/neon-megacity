import * as THREE from 'three';

export interface Station {
  x: number; // m, 앞이 +x
  w: number; // 단면 폭 비율
  h: number; // 단면 높이 비율
  lift: number; // 바닥을 들어 올리는 비율(끝을 둥글게)
}

export interface HullSpec {
  len: number;
  wid: number;
  hgt: number;
  base: number; // 바닥 높이 m
  z?: number;
  stations: readonly Station[];
  glass: readonly number[]; // 유리인 단면 변(SECTION 인덱스)
  glassFrom?: number; // 유리가 시작하는 스테이션 칸
  glassTo?: number;
}

export interface CarModel {
  name: 'pod' | 'van' | 'shuttle' | 'bus';
  share: number; // 100칸 중 몫
  hulls: readonly HullSpec[];
  lightY: number; // 라이트 바 높이 m
}

// 단면 (z/폭, y/높이), 오른쪽 아래부터 반시계. 변 k는 점 k→k+1
const SECTION: readonly (readonly [number, number])[] = [
  [0.42, 0],
  [0.5, 0.2],
  [0.5, 0.52],
  [0.36, 1],
  [-0.36, 1],
  [-0.5, 0.52],
  [-0.5, 0.2],
  [-0.42, 0],
];
const SIDE_GLASS = [2, 4];

const ends = (half: number, cap: number, w: number, h: number, lift: number): Station[] => [
  { x: -half, w, h, lift },
  { x: -half + cap, w: 1, h: 1, lift: 0 },
  { x: half - cap, w: 1, h: 1, lift: 0 },
  { x: half, w, h, lift },
];

export const CAR_MODELS: readonly CarModel[] = [
  {
    name: 'pod', // 앞뒤가 거의 같은 자율주행 포드
    share: 58,
    lightY: 0.75,
    hulls: [
      {
        len: 4.4,
        wid: 1.9,
        hgt: 1.35,
        base: 0.22,
        stations: [
          { x: -2.2, w: 0.74, h: 0.55, lift: 0.25 },
          { x: -1.4, w: 1, h: 1, lift: 0 },
          { x: 1.4, w: 1, h: 1, lift: 0 },
          { x: 2.2, w: 0.74, h: 0.55, lift: 0.25 },
        ],
        glass: SIDE_GLASS,
      },
    ],
  },
  {
    name: 'van', // 배송 로봇 밴: 짧은 앞머리, 창 없는 화물칸
    share: 18,
    lightY: 0.8,
    hulls: [
      {
        len: 5.4,
        wid: 2,
        hgt: 2.15,
        base: 0.25,
        stations: [
          { x: -2.7, w: 1, h: 1, lift: 0 },
          { x: 1.5, w: 1, h: 1, lift: 0 },
          { x: 2.3, w: 0.95, h: 0.72, lift: 0.05 },
          { x: 2.7, w: 0.8, h: 0.42, lift: 0.14 },
        ],
        glass: [2, 3, 4],
        glassFrom: 1,
        glassTo: 2,
      },
    ],
  },
  {
    name: 'shuttle', // 무인 셔틀: 높은 상자, 넓은 유리
    share: 15,
    lightY: 0.85,
    hulls: [
      {
        len: 5,
        wid: 2.1,
        hgt: 2.35,
        base: 0.22,
        stations: ends(2.5, 0.25, 0.9, 0.9, 0.05),
        glass: SIDE_GLASS,
      },
    ],
  },
  {
    name: 'bus',
    share: 9,
    lightY: 0.9,
    hulls: [
      {
        len: 11,
        wid: 2.5,
        hgt: 3,
        base: 0.3,
        stations: ends(5.5, 0.25, 0.92, 0.93, 0.04),
        glass: SIDE_GLASS,
      },
    ],
  },
];

// 하늘의 비행 차량은 대부분 멀리 보이므로 선체 하나(44 삼각형)
export const FLYER_HULLS: readonly HullSpec[] = [
  {
    len: 6,
    wid: 2.6,
    hgt: 1.15,
    base: -0.5,
    stations: [
      { x: -3, w: 0.55, h: 0.5, lift: 0.28 },
      { x: 0.6, w: 1, h: 1, lift: 0 },
      { x: 3, w: 0.5, h: 0.5, lift: 0.22 },
    ],
    glass: [2, 3, 4],
    glassFrom: 1,
    glassTo: 2,
  },
];

export function carModel(seed: number): number {
  let b = (Math.abs(Math.floor(seed)) % 1000) % 100;
  for (let i = 0; i < CAR_MODELS.length; i++) {
    b -= (CAR_MODELS[i] as CarModel).share;
    if (b < 0) return i;
  }
  return CAR_MODELS.length - 1;
}

// 면마다 법선이 따로인 평면 음영 선체. aGlass 1은 유리
export function hullGeometry(specs: readonly HullSpec[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const glass: number[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  const tri = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3, g: number): void => {
    n.subVectors(q, p).cross(c.subVectors(r, p)).normalize();
    for (const v of [p, q, r]) {
      pos.push(v.x, v.y, v.z);
      nor.push(n.x, n.y, n.z);
      glass.push(g);
    }
  };
  for (const s of specs) {
    const ring = (st: Station): THREE.Vector3[] =>
      SECTION.map(
        ([sz, sy]) =>
          new THREE.Vector3(
            st.x,
            s.base + s.hgt * (st.lift + sy * st.h * (1 - st.lift)),
            (s.z ?? 0) + sz * s.wid * st.w,
          ),
      );
    const rings = s.stations.map(ring);
    const from = s.glassFrom ?? 0;
    const to = s.glassTo ?? rings.length - 1;
    for (let i = 0; i + 1 < rings.length; i++) {
      const r0 = rings[i] as THREE.Vector3[];
      const r1 = rings[i + 1] as THREE.Vector3[];
      for (let k = 0; k < SECTION.length; k++) {
        const k1 = (k + 1) % SECTION.length;
        const g = i >= from && i < to && s.glass.includes(k) ? 1 : 0;
        a.copy(r0[k] as THREE.Vector3);
        b.copy(r1[k] as THREE.Vector3);
        const p2 = (r1[k1] as THREE.Vector3).clone();
        const p3 = (r0[k1] as THREE.Vector3).clone();
        tri(a.clone(), b.clone(), p2, g);
        tri(a.clone(), p2, p3, g);
      }
    }
    for (const [r, flip] of [
      [rings[0] as THREE.Vector3[], false],
      [rings[rings.length - 1] as THREE.Vector3[], true],
    ] as const) {
      for (let k = 1; k + 1 < r.length; k++) {
        const p = r[0] as THREE.Vector3;
        const q = r[k] as THREE.Vector3;
        const w = r[k + 1] as THREE.Vector3;
        if (flip) tri(p, w, q, 0);
        else tri(p, q, w, 0);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aGlass', new THREE.Float32BufferAttribute(glass, 1));
  return g;
}

// 먼 단계: 가까운 선체 단면을 줄인 바닥 없는 육각 기둥(18 삼각형), 위쪽 경사면은 유리.
// 단위 차(길이·높이·폭 1)에 인스턴스 iDim(길이, 높이, 폭)을 곱한다
export function farBoxGeometry(): THREE.BufferGeometry {
  const y0 = 0.14; // 선체 바닥 높이 비율(base / (base + hgt))
  const yb = 0.59; // 옆면이 유리 경사로 꺾이는 높이
  const section: readonly (readonly [z: number, y: number])[] = [
    [0.5, y0],
    [0.5, yb],
    [0.36, 1],
    [-0.36, 1],
    [-0.5, yb],
    [-0.5, y0],
  ];
  const glassEdges = [1, 3];
  const pos: number[] = [];
  const nor: number[] = [];
  const glass: number[] = [];
  const center = new THREE.Vector3(0, 0.57, 0);
  const n = new THREE.Vector3();
  const e = new THREE.Vector3();
  const m = new THREE.Vector3();
  const tri = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3, g: number): void => {
    n.subVectors(q, p).cross(e.subVectors(r, p)).normalize();
    m.copy(p).add(q).add(r).divideScalar(3).sub(center);
    const pts = n.dot(m) < 0 ? [p, r, q] : [p, q, r];
    if (n.dot(m) < 0) n.negate();
    for (const v of pts) {
      pos.push(v.x, v.y, v.z);
      nor.push(n.x, n.y, n.z);
      glass.push(g);
    }
  };
  const ring = (x: number): THREE.Vector3[] => section.map(([z, y]) => new THREE.Vector3(x, y, z));
  const back = ring(-0.5);
  const front = ring(0.5);
  for (let k = 0; k + 1 < section.length; k++) {
    const g = glassEdges.includes(k) ? 1 : 0;
    const a = back[k] as THREE.Vector3;
    const b = front[k] as THREE.Vector3;
    const c = front[k + 1] as THREE.Vector3;
    const d = back[k + 1] as THREE.Vector3;
    tri(a, b, c, g);
    tri(a, c, d, g);
  }
  for (const r of [back, front]) {
    for (let k = 1; k + 1 < r.length; k++)
      tri(r[0] as THREE.Vector3, r[k] as THREE.Vector3, r[k + 1] as THREE.Vector3, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aGlass', new THREE.Float32BufferAttribute(glass, 1));
  return g;
}
