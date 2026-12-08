import {
  Color,
  Vector2,
  type IUniform,
  type Material,
  type Texture,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { shareBlurProgram } from './bloomBlur';
import { guardHighPass } from './hdrGuard';

// UnrealBloomPass.BlurDirectionX/Y exist in JS but not in the type definitions.
const BLUR_X = new Vector2(1, 0);
const BLUR_Y = new Vector2(0, 1);

const uniform = (uniforms: Record<string, IUniform>, name: string): IUniform => {
  const u = uniforms[name];
  if (!u) throw new Error(`post: missing uniform ${name}`);
  return u;
};

/** UnrealBloomPass used for its targets and materials only; its own render() is never called. */
export interface Bloom {
  readonly pass: UnrealBloomPass;
  readonly texture: Texture | null;
  readonly materials: readonly Material[];
  readonly warmTarget: WebGLRenderTarget;
  setMips(mips: number): void;
  setSize(width: number, height: number): void;
  render(renderer: WebGLRenderer, input: Texture): void;
  dispose(): void;
}

export function createBloom(): Bloom {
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

  function render(renderer: WebGLRenderer, input: Texture): void {
    renderer.getClearColor(oldClear);
    const oldAlpha = renderer.getClearAlpha();
    const oldAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setClearColor(blackClear, 0);

    uniform(highPass, 'tDiffuse').value = input;
    uniform(highPass, 'luminosityThreshold').value = bloom.threshold;
    bloomQuad.material = bloom.materialHighPassFilter;
    renderer.setRenderTarget(bloom.renderTargetBright);
    renderer.clear();
    bloomQuad.render(renderer);

    let source = bloom.renderTargetBright;
    for (let i = 0; i < Math.min(mips, bloom.nMips); i++) {
      const mat = bloom.separableBlurMaterials[i];
      const hTarget = bloom.renderTargetsHorizontal[i];
      const vTarget = bloom.renderTargetsVertical[i];
      if (!mat || !hTarget || !vTarget) break;
      bloomQuad.material = mat;
      uniform(mat.uniforms, 'colorTexture').value = source.texture;
      uniform(mat.uniforms, 'direction').value = BLUR_X;
      renderer.setRenderTarget(hTarget);
      renderer.clear();
      bloomQuad.render(renderer);
      uniform(mat.uniforms, 'colorTexture').value = hTarget.texture;
      uniform(mat.uniforms, 'direction').value = BLUR_Y;
      renderer.setRenderTarget(vTarget);
      renderer.clear();
      bloomQuad.render(renderer);
      source = vTarget;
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
    pass: bloom,
    texture: bloom.renderTargetsHorizontal[0]?.texture ?? null,
    materials: [
      bloom.materialHighPassFilter,
      ...bloom.separableBlurMaterials,
      bloom.compositeMaterial,
    ],
    warmTarget: bloom.renderTargetBright,
    setMips(n) {
      mips = n;
      const f = uniform(composite, 'bloomFactors').value as number[];
      for (let i = 0; i < f.length; i++) f[i] = i < mips ? (baseFactors[i] ?? 0) : 0;
      staleMips = true;
    },
    setSize(width, height) {
      bloom.setSize(width, height);
      // Resized targets come back with undefined contents: clear the skipped mips again.
      staleMips = true;
    },
    render,
    dispose() {
      bloom.dispose();
      bloomQuad.dispose();
    },
  };
}
