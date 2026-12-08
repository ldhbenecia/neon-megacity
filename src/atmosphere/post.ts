// bloom's own full-res additive blend is skipped on purpose: the final pass adds tBloom.
// Never reset renderer.info here: ux aggregates it with autoReset = false.
import {
  Color,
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
  type IUniform,
  type ToneMapping,
} from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { Ctx } from '../core/types';
import { postEnabled } from '../core/gl';
import { LENS, bloomMipsFor, bloomScaleFor, msaaSamplesFor } from './tiers';
import { TIME_WRAP, wrapTime } from './time';
import { shareBlurProgram } from './bloomBlur';
import { guardHighPass } from './hdrGuard';
import { FINAL_FRAGMENT, FINAL_VERTEX, toneMappingDefine } from './finalPass';

// UnrealBloomPass.BlurDirectionX/Y exist in JS but not in the type definitions.
const BLUR_X = new Vector2(1, 0);

const BLUR_Y = new Vector2(0, 1);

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

const uniform = (uniforms: Record<string, IUniform>, name: string): IUniform => {
  const u = uniforms[name];
  if (!u) throw new Error(`post: missing uniform ${name}`);
  return u;
};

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

  const bloom = new UnrealBloomPass(new Vector2(256, 256), 0.7, 0.42, 0.85);
  shareBlurProgram(bloom);
  bloom.materialHighPassFilter.fragmentShader = guardHighPass(
    bloom.materialHighPassFilter.fragmentShader,
  );
  const bloomQuad = new FullScreenQuad();
  const blackClear = new Color(0, 0, 0);
  const oldClear = new Color();
  const highPass = bloom.materialHighPassFilter.uniforms;
  const composite = bloom.compositeMaterial.uniforms;
  const baseFactors = [...(uniform(composite, 'bloomFactors').value as number[])];
  let mips = bloom.nMips;
  let staleMips = false;

  const finalUniforms = {
    tScene: { value: sceneTarget.texture },
    tBloom: { value: bloom.renderTargetsHorizontal[0]?.texture ?? null },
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
    // Resized targets come back with undefined contents: clear the skipped mips again.
    staleMips = true;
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

  function renderBloom(): void {
    renderer.getClearColor(oldClear);
    const oldAlpha = renderer.getClearAlpha();
    const oldAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setClearColor(blackClear, 0);

    uniform(highPass, 'tDiffuse').value = sceneTarget.texture;
    uniform(highPass, 'luminosityThreshold').value = bloom.threshold;
    bloomQuad.material = bloom.materialHighPassFilter;
    renderer.setRenderTarget(bloom.renderTargetBright);
    renderer.clear();
    bloomQuad.render(renderer);

    let input = bloom.renderTargetBright;
    for (let i = 0; i < Math.min(mips, bloom.nMips); i++) {
      const mat = bloom.separableBlurMaterials[i];
      const hTarget = bloom.renderTargetsHorizontal[i];
      const vTarget = bloom.renderTargetsVertical[i];
      if (!mat || !hTarget || !vTarget) break;
      bloomQuad.material = mat;
      uniform(mat.uniforms, 'colorTexture').value = input.texture;
      uniform(mat.uniforms, 'direction').value = BLUR_X;
      renderer.setRenderTarget(hTarget);
      renderer.clear();
      bloomQuad.render(renderer);
      uniform(mat.uniforms, 'colorTexture').value = hTarget.texture;
      uniform(mat.uniforms, 'direction').value = BLUR_Y;
      renderer.setRenderTarget(vTarget);
      renderer.clear();
      bloomQuad.render(renderer);
      input = vTarget;
    }

    // Skipped mips are cleared to black once and stay black, so they add nothing: the composite
    // still weights them (lerpBloomFactor gives a factor of 0 up to 1.2 × radius).
    if (staleMips) {
      for (let i = mips; i < bloom.nMips; i++) {
        const v = bloom.renderTargetsVertical[i];
        if (!v) continue;
        renderer.setRenderTarget(v);
        renderer.clear();
      }
      staleMips = false;
    }

    bloomQuad.material = bloom.compositeMaterial;
    uniform(composite, 'bloomStrength').value = bloom.strength;
    uniform(composite, 'bloomRadius').value = bloom.radius;
    uniform(composite, 'bloomTintColors').value = bloom.bloomTintColors;
    const out = bloom.renderTargetsHorizontal[0];
    if (out) {
      renderer.setRenderTarget(out);
      renderer.clear();
      bloomQuad.render(renderer);
    }

    renderer.setClearColor(oldClear, oldAlpha);
    renderer.autoClear = oldAutoClear;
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
      const mats = [
        bloom.materialHighPassFilter,
        ...bloom.separableBlurMaterials,
        bloom.compositeMaterial,
      ];
      for (const m of mats) holder.add(new Mesh(quadGeo, m));
      renderer.setRenderTarget(bloom.renderTargetBright);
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
      if (bloomOn) renderBloom();
      finalUniforms.toneMappingExposure.value = renderer.toneMappingExposure;
      renderer.setRenderTarget(null);
      finalQuad.render(renderer);
    },
    update(elapsed, s) {
      bloom.strength = s.strength;
      bloom.radius = s.radius;
      bloom.threshold = s.threshold;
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
      mips = bloomMipsFor(tier);
      const f = uniform(composite, 'bloomFactors').value as number[];
      for (let i = 0; i < f.length; i++) f[i] = i < mips ? (baseFactors[i] ?? 0) : 0;
      resize(); // resize가 staleMips를 세워 건너뛴 mip을 다시 지운다
    },
    dispose() {
      disposed = true;
      sceneTarget.dispose();
      bloom.dispose();
      bloomQuad.dispose();
      finalMaterial.dispose();
      finalQuad.dispose();
    },
  };
}
