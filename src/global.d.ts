// Globals shared by the app (src/) and the Node-side tooling (tests/e2e, scripts/).
export {};

/** `?stats` frame counters (ART_DIRECTION 11), one whole frame including post passes. */
interface HangangStats {
  calls: number;
  triangles: number;
  programs: number;
  textures: number;
  geometries: number;
  fps: number;
  dpr: number;
  tier: string;
}

/** Rough GPU memory estimate (bytes) of what the scene graph references, for `npm run perf`. */
interface HangangMemory {
  geometryBytes: number;
  textureBytes: number;
  /** Canvas drawing buffer only (color + depth, × MSAA samples); post targets are not included. */
  canvasBytes: number;
  samples: number;
}

/** Camera rig state for e2e control tests. */
interface HangangCamera {
  mode: 'orbit' | 'fly' | 'cinematic' | 'flight';
  position: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
  fov: number;
  selected: number | null;
}

type HangangVec3 = { x: number; y: number; z: number };

declare global {
  interface Window {
    /**
     * Set every frame by main.ts once boot finished; polled by e2e tests and the screenshot
     * script. `powered` turns true when the loader is gone and the power-on ramp has ended.
     */
    __city?: {
      ready: boolean;
      frames: number;
      powered: boolean;
      /** The lazily loaded control panel, mini-map and zone labels (see src/ux/ui.ts). */
      ui: 'loading' | 'ready' | 'failed';
      /** Moving average of each module's update() CPU time (ms), keyed by module name. */
      cpu: Record<string, number>;
      /** Buildings LOD0 still being built near the camera (screenshots wait for 0). */
      lod0Pending: number;
    };
    /** Only with `?stats`: frame counters and camera rig state (src/ux). */
    __hangang?: {
      stats(): HangangStats;
      camera(): HangangCamera;
      memory(): HangangMemory;
      /** Copy of rig preset `key`'s pose on the loaded layout; throws outside 1..8. */
      preset(key: number): { position: HangangVec3; target: HangangVec3 };
      /** Uncovered canvas point (client px) whose click picks building `id`, center first. */
      buildingPoint(): { x: number; y: number; id: number } | null;
      /** Frames whose camera was inside a building volume since load or `resetInside()`. */
      inside(): { frames: number; last: number | null; at: number[] | null; mode: string | null };
      resetInside(): void;
    };
    // neon 개수와 그리기 호출(콘솔 확인용). neon이 품질 단계가 바뀔 때마다 갱신한다.
    __neon?: {
      quality: 'high' | 'medium' | 'low';
      signs: number;
      tubes: number;
      crosses: number;
      screens: number;
      rings: number;
      holograms: number;
      halos: number;
      decals: number;
      lamps: number;
      vehicles: number;
      flying: number;
      trains: number;
      fountainJets: number;
      pointLights: number;
      drawCalls: number;
    };
  }
}
