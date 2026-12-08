// bloom's own full-res additive blend is skipped on purpose: the final pass adds tBloom.
// Never reset renderer.info here: ux aggregates it with autoReset = false.
import {
  ColorManagement,
  Group,
  HalfFloatType,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  RawShaderMaterial,
  SRGBTransfer,
  Vector2,
  WebGLRenderTarget,
  type ToneMapping,
} from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { Ctx } from '../core/types';
import { postEnabled } from '../core/gl';
import { LENS, bloomMipsFor, bloomScaleFor, msaaSamplesFor } from './tiers';
import { TIME_WRAP, wrapTime } from './time';
import { createBloom } from './bloom';
import { FINAL_FRAGMENT, FINAL_VERTEX, toneMappingDefine } from './finalPass';

export interface PostSettings {
  strength: number;
  radius: number;
  threshold: number;
  lens: boolean;
  drops: number;
}

export interface Post {
  render(): void;
  /** Compiles the scene and every post program; resolves once they are linked. */
  warmup(): Promise<void>;
  update(elapsed: number, s: PostSettings): void;
  setTier(tier: number): void;
  dispose(): void;
}

export function createPost(ctx: Ctx): Post | null {
  if (!postEnabled(ctx.env.quality, ctx.renderer)) return null;
  const { renderer, scene, camera } = ctx;
  const cssSize = renderer.getSize(new Vector2());
  let pixelRatio = renderer.getPixelRatio();
  let tier = 0;
  let bloomOn = true;

  const sceneTarget = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    samples: msaaSamplesFor(pixelRatio),
  });
  sceneTarget.texture.name = 'atmosphere.sceneHDR';

  const bloom = createBloom();

  const finalUniforms = {
    tScene: { value: sceneTarget.texture },
    tBloom: { value: bloom.texture },
    uBloomOn: { value: 1 },
    toneMappingExposure: { value: 1 },
    uTime: { value: 0 },
    uAberration: { value: LENS.aberration as number },
    uVignette: { value: LENS.vignette as number },
    uGrain: { value: LENS.grain as number },
    uAspect: { value: 1 },
    uDrops: { value: 0 },
    // ?debug&nan paints non-finite HDR pixels: magenta in the scene, cyan only in the bloom.
    uNanView: { value: ctx.debug?.nan ? 1 : 0 },
  };
  const finalMaterial = new RawShaderMaterial({
    name: 'atmosphere.final',
    uniforms: finalUniforms,
    vertexShader: FINAL_VERTEX,
    fragmentShader: FINAL_FRAGMENT,
    depthTest: false,
    depthWrite: false,
  });
  const finalQuad = new FullScreenQuad(finalMaterial);
  const warmCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  let outColorSpace: string | null = null;
  let outToneMapping: ToneMapping | null = null;

  function resize(): void {
    const w = cssSize.x;
    const h = cssSize.y;
    sceneTarget.setSize(
      Math.max(1, Math.round(w * pixelRatio)),
      Math.max(1, Math.round(h * pixelRatio)),
    );
    const s = bloomScaleFor(pixelRatio, tier);
    bloom.setSize(Math.max(2, Math.round(w * s)), Math.max(2, Math.round(h * s)));
    finalUniforms.uAspect.value = w / Math.max(1, h);
  }

  function syncPixelRatio(): void {
    const pr = renderer.getPixelRatio();
    if (pr === pixelRatio) return;
    pixelRatio = pr;
    const samples = msaaSamplesFor(pr);
    if (samples !== sceneTarget.samples) {
      // three applies a new sample count only after dispose().
      sceneTarget.samples = samples;
      sceneTarget.dispose();
    }
    resize();
  }

  resize();
  // ctx.onResize has no unsubscribe.
  let disposed = false;
  ctx.onResize((w, h) => {
    if (disposed) return;
    cssSize.set(w, h);
    pixelRatio = -1;
    syncPixelRatio();
  });

  function syncOutputDefines(): void {
    if (outColorSpace === renderer.outputColorSpace && outToneMapping === renderer.toneMapping)
      return;
    outColorSpace = renderer.outputColorSpace;
    outToneMapping = renderer.toneMapping;
    const defines: Record<string, string> = {};
    if (ColorManagement.getTransfer(outColorSpace) === SRGBTransfer) defines.SRGB_TRANSFER = '';
    const tm = toneMappingDefine(outToneMapping);
    if (tm) defines[tm] = '';
    finalMaterial.defines = defines;
    finalMaterial.needsUpdate = true;
  }

  return {
    // compileAsync creates the programs synchronously against the bound target, then waits for
    // KHR_parallel_shader_compile to link them, so the boot can await instead of stalling the
    // first rendered frame.
    async warmup() {
      syncOutputDefines();
      renderer.setRenderTarget(sceneTarget);
      const sceneReady = renderer.compileAsync(scene, camera);
      const quadGeo = new PlaneGeometry(2, 2);
      const holder = new Group();
      for (const m of bloom.materials) holder.add(new Mesh(quadGeo, m));
      renderer.setRenderTarget(bloom.warmTarget);
      const bloomReady = renderer.compileAsync(holder, warmCamera);
      const finalHolder = new Group();
      finalHolder.add(new Mesh(quadGeo, finalMaterial));
      renderer.setRenderTarget(null);
      const finalReady = renderer.compileAsync(finalHolder, warmCamera);
      // The programs exist once compileAsync returns; the temporary quads are not needed while
      // linking finishes, and a dispose() during the wait must not find them still alive.
      holder.clear();
      finalHolder.clear();
      quadGeo.dispose();
      await Promise.all([sceneReady, bloomReady, finalReady]);
    },
    render() {
      syncPixelRatio();
      syncOutputDefines();
      renderer.setRenderTarget(sceneTarget);
      renderer.render(scene, camera);
      if (bloomOn) bloom.render(renderer, sceneTarget.texture);
      finalUniforms.toneMappingExposure.value = renderer.toneMappingExposure;
      renderer.setRenderTarget(null);
      finalQuad.render(renderer);
    },
    update(elapsed, s) {
      bloom.pass.strength = s.strength;
      bloom.pass.radius = s.radius;
      bloom.pass.threshold = s.threshold;
      bloomOn = s.strength > 0.005;
      const u = finalUniforms;
      u.uBloomOn.value = bloomOn ? 1 : 0;
      u.uTime.value = wrapTime(elapsed, TIME_WRAP.lens);
      u.uAberration.value = s.lens ? LENS.aberration : 0;
      u.uVignette.value = s.lens ? LENS.vignette : 0;
      u.uGrain.value = s.lens ? LENS.grain : 0;
      u.uDrops.value = s.drops;
    },
    setTier(t) {
      if (t === tier) return;
      tier = t;
      bloom.setMips(bloomMipsFor(tier));
      resize();
    },
    dispose() {
      disposed = true;
      sceneTarget.dispose();
      bloom.dispose();
      finalMaterial.dispose();
      finalQuad.dispose();
    },
  };
}
