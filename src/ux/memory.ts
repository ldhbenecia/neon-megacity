import * as THREE from 'three';
import type { Ctx } from '../core/types';

export interface MemoryEstimate {
  geometryBytes: number;
  textureBytes: number;
  canvasBytes: number;
  /** MSAA samples of the canvas framebuffer (1 = none). */
  samples: number;
}

// RGB is padded to 4 channels by most drivers, so it is not listed (falls back to 4).
const CHANNELS = new Map<THREE.AnyPixelFormat, number>([
  [THREE.RedFormat, 1],
  [THREE.RedIntegerFormat, 1],
  [THREE.AlphaFormat, 1],
  [THREE.RGFormat, 2],
  [THREE.RGIntegerFormat, 2],
]);

const MIPMAP_FILTERS = new Set<THREE.TextureFilter>([
  THREE.NearestMipmapNearestFilter,
  THREE.NearestMipmapLinearFilter,
  THREE.LinearMipmapNearestFilter,
  THREE.LinearMipmapLinearFilter,
]);

function textureBytes(tex: THREE.Texture): number {
  // KTX2 and other GPU-compressed textures upload their mip data as is.
  if (tex instanceof THREE.CompressedTexture) {
    // Typed as always set, but a hand-built texture may leave it undefined.
    const mips = tex.mipmaps as { data?: ArrayBufferView }[] | undefined;
    let bytes = 0;
    for (const m of mips ?? []) bytes += m.data?.byteLength ?? 0;
    return bytes;
  }
  const img: unknown = tex.image;
  const images = Array.isArray(img) ? img : [img];
  let texels = 0;
  for (const i of images) {
    const {
      width = 0,
      height = 0,
      depth = 1,
    } = (i ?? {}) as {
      width?: number;
      height?: number;
      depth?: number;
    };
    texels += width * height * depth;
  }
  const channel = tex.type === THREE.FloatType ? 4 : tex.type === THREE.HalfFloatType ? 2 : 1;
  const mip = tex.generateMipmaps && MIPMAP_FILTERS.has(tex.minFilter) ? 4 / 3 : 1;
  return texels * channel * (CHANNELS.get(tex.format) ?? 4) * mip;
}

/**
 * Bytes of geometry and textures reachable from the scene graph (plus scene.environment /
 * background). Not counted: render targets owned by post-processing, and textures that only live
 * in an `onBeforeCompile` closure (not on the material or its `uniforms`).
 */
export function estimateMemory(ctx: Ctx): MemoryEstimate {
  const { scene, renderer } = ctx;
  const buffers = new Set<ArrayBufferLike>();
  const textures = new Set<THREE.Texture>();
  let geometryBytes = 0;
  const addArray = (a: { array: ArrayLike<number> & { buffer: ArrayBufferLike } }): void => {
    if (buffers.has(a.array.buffer)) return;
    buffers.add(a.array.buffer);
    geometryBytes += a.array.buffer.byteLength;
  };
  const addTextures = (o: object): void => {
    for (const v of Object.values(o) as unknown[]) {
      const inner: unknown = v && typeof v === 'object' && 'value' in v ? v.value : v;
      for (const t of Array.isArray(inner) ? (inner as unknown[]) : [inner]) {
        if (t instanceof THREE.Texture) textures.add(t as THREE.Texture);
      }
    }
  };
  scene.traverse((obj) => {
    const mesh = obj as Partial<THREE.Mesh> & Partial<THREE.InstancedMesh>;
    if (mesh.geometry) {
      for (const attr of Object.values(mesh.geometry.attributes)) {
        addArray('data' in attr ? attr.data : attr);
      }
      if (mesh.geometry.index) addArray(mesh.geometry.index);
    }
    if (mesh.instanceMatrix) addArray(mesh.instanceMatrix);
    if (mesh.instanceColor) addArray(mesh.instanceColor);
    const mats = mesh.material ? [mesh.material].flat() : [];
    for (const m of mats) {
      addTextures(m);
      if (m instanceof THREE.ShaderMaterial) addTextures(m.uniforms);
    }
  });
  addTextures([scene.environment, scene.background]);
  let texBytes = 0;
  for (const t of textures) texBytes += textureBytes(t);
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const gl = renderer.getContext();
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(null);
  const samples = Math.max(1, Number(gl.getParameter(gl.SAMPLES)));
  renderer.setRenderTarget(prev);
  return {
    geometryBytes,
    textureBytes: texBytes,
    // Color + depth/stencil, 4 bytes each, per sample.
    canvasBytes: size.x * size.y * 8 * samples,
    samples,
  };
}
