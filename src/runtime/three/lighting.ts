/**
 * Lighting & Glow library — the three.js side, shared by the editor
 * viewport, the Preview and the exported site (docs/LIGHTING.md):
 *
 *  - environment: background, linear / exp2 fog, height fog, tone mapping
 *  - height fog: a small, shared shader patch on every lit material
 *  - glow (bloom): see glow.ts (kept out of the main chunk)
 *  - emissive patterns: procedural LED dots / grid / lines (DataTexture)
 *  - area lights: RectAreaLight setup
 *
 * WebGL renderer only, three.js built-ins only (no extra dependencies).
 */
import * as THREE from 'three';
import type { Bloom, EmissivePattern, Environment, Fog, ReflectionProps } from '../../core/document/types';

const clamp = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.min(max, Math.max(min, n));
};

/* ------------------------------------------------------------------ */
/* Value normalisation (documents may hold out-of-range numbers)       */
/* ------------------------------------------------------------------ */

export function normalizeBloom(b: Bloom | null | undefined): Bloom | null {
  if (!b) return null;
  return { strength: clamp(b.strength, 0, 3, 0.8), threshold: clamp(b.threshold, 0, 1, 0.8), radius: clamp(b.radius, 0, 1, 0.4) };
}

export function normalizePattern(p: EmissivePattern | null | undefined): EmissivePattern | null {
  if (!p || !['dots', 'grid', 'lines'].includes(p.kind)) return null;
  return { kind: p.kind, count: Math.round(clamp(p.count, 1, 200, 16)), size: clamp(p.size, 0.05, 1, 0.4) };
}

export function normalizeReflection(r: ReflectionProps | null | undefined): ReflectionProps | null {
  if (!r) return null;
  return { strength: clamp(r.strength, 0, 1, 0.5), resolution: Math.round(clamp(r.resolution, 128, 2048, 512)) };
}

/* ------------------------------------------------------------------ */
/* Emissive patterns                                                   */
/* ------------------------------------------------------------------ */

const TILE = 64;

/**
 * One tile of a pattern as greyscale RGBA bytes (white = lit). `size` is
 * the lit part of the cell: dot diameter, line width.
 */
export function patternPixels(kind: EmissivePattern['kind'], size: number, tile = TILE): Uint8Array {
  const data = new Uint8Array(tile * tile * 4);
  const s = clamp(size, 0.05, 1, 0.4);
  for (let y = 0; y < tile; y++) {
    for (let x = 0; x < tile; x++) {
      const u = (x + 0.5) / tile - 0.5;
      const v = (y + 0.5) / tile - 0.5;
      let lit: number;
      if (kind === 'dots') {
        // Soft-edged round dot (an LED seen from below).
        const r = Math.hypot(u, v) / (s / 2);
        lit = r <= 1 ? Math.min(1, (1 - r) * 4) : 0;
      } else if (kind === 'grid') {
        const d = Math.min(Math.abs(u), Math.abs(v)) * 2; // 0 on the lines
        lit = d <= s * 0.5 ? 1 : 0;
      } else {
        lit = Math.abs(v) * 2 <= s ? 1 : 0;
      }
      const c = Math.round(lit * 255);
      const i = (y * tile + x) * 4;
      data[i] = c;
      data[i + 1] = c;
      data[i + 2] = c;
      data[i + 3] = 255;
    }
  }
  return data;
}

/** A repeating emissive-map texture for a pattern (`count` cells across the surface). */
export function patternTexture(p: EmissivePattern): THREE.DataTexture {
  const n = normalizePattern(p)!;
  const tex = new THREE.DataTexture(patternPixels(n.kind, n.size), TILE, TILE, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(n.count, n.count);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.patternKey = patternKey(n);
  tex.needsUpdate = true;
  return tex;
}

export function patternKey(p: EmissivePattern | null | undefined): string {
  const n = normalizePattern(p);
  return n ? `${n.kind}:${n.count}:${n.size.toFixed(3)}` : '';
}

/* ------------------------------------------------------------------ */
/* Height fog                                                          */
/* ------------------------------------------------------------------ */

export interface HeightFogUniforms {
  nwFogBase: { value: number };
  /** 0 = off. */
  nwFogFalloff: { value: number };
}

export function createHeightFogUniforms(): HeightFogUniforms {
  return { nwFogBase: { value: 0 }, nwFogFalloff: { value: 0 } };
}

const HF_VERTEX_DECL = 'varying float vNwFogY;\n';
const HF_VERTEX_BODY = `#include <fog_vertex>
  #ifdef USE_INSTANCING
    vNwFogY = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).y;
  #else
    vNwFogY = ( modelMatrix * vec4( transformed, 1.0 ) ).y;
  #endif`;
const HF_FRAGMENT_DECL = 'varying float vNwFogY;\nuniform float nwFogBase;\nuniform float nwFogFalloff;\n';
/** three's fog_fragment with the fog factor thinned above `nwFogBase`. */
export const HF_FRAGMENT_BODY = `#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  if ( nwFogFalloff > 0.0 ) fogFactor *= clamp( exp( - max( vNwFogY - nwFogBase, 0.0 ) * nwFogFalloff ), 0.0, 1.0 );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`;

/** Shader rewrite used by the patch (exported for tests). */
export function patchFogShader(shader: { vertexShader: string; fragmentShader: string; uniforms: Record<string, { value: unknown }> }, uniforms: HeightFogUniforms): void {
  const v = shader.vertexShader;
  // Needs the world position (`transformed`): sprites and custom shaders are left alone.
  if (!v.includes('#include <fog_vertex>') || !v.includes('#include <begin_vertex>') || !shader.fragmentShader.includes('#include <fog_fragment>')) return;
  shader.uniforms.nwFogBase = uniforms.nwFogBase;
  shader.uniforms.nwFogFalloff = uniforms.nwFogFalloff;
  shader.vertexShader = HF_VERTEX_DECL + shader.vertexShader.replace('#include <fog_vertex>', HF_VERTEX_BODY);
  shader.fragmentShader = HF_FRAGMENT_DECL + shader.fragmentShader.replace('#include <fog_fragment>', HF_FRAGMENT_BODY);
}

/**
 * Patch a material once so it honours height fog. The uniforms are shared
 * by reference, so changing the fog never recompiles shaders.
 */
export function patchHeightFog(material: THREE.Material, uniforms: HeightFogUniforms): void {
  if (material.userData.nwHeightFog || !(material as THREE.Material & { fog?: boolean }).fog) return;
  material.userData.nwHeightFog = true;
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous?.call(material, shader, renderer);
    patchFogShader(shader, uniforms);
  };
  const key = material.customProgramCacheKey?.bind(material);
  material.customProgramCacheKey = () => `${key ? key() : ''}|nw-hfog`;
  material.needsUpdate = true;
}

/** Patch every material under `root` (cheap: already-patched materials are skipped). */
export function patchSceneHeightFog(root: THREE.Object3D, uniforms: HeightFogUniforms): void {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (!m) return;
    for (const mat of Array.isArray(m) ? m : [m]) patchHeightFog(mat, uniforms);
  });
}

/* ------------------------------------------------------------------ */
/* Environment                                                         */
/* ------------------------------------------------------------------ */

export function createFog(fog: Fog | null): THREE.Fog | THREE.FogExp2 | null {
  if (!fog) return null;
  if (fog.mode === 'exp2') return new THREE.FogExp2(fog.color, clamp(fog.density, 0, 1, 0.05));
  return new THREE.Fog(fog.color, Math.max(0, fog.near), Math.max(fog.near + 0.001, fog.far));
}

/** Background, fog (incl. height fog uniforms) on a three scene. */
export function applySceneEnvironment(scene: THREE.Scene, env: Environment, heightFog?: HeightFogUniforms): void {
  scene.background = new THREE.Color(env.background);
  scene.fog = createFog(env.fog);
  if (heightFog) {
    const falloff = env.fog ? clamp(env.fog.heightFalloff, 0, 10, 0) : 0;
    heightFog.nwFogFalloff.value = falloff;
    heightFog.nwFogBase.value = env.fog ? clamp(env.fog.heightBase, -1000, 1000, 0) : 0;
  }
}

export function applyToneMapping(renderer: THREE.WebGLRenderer, env: Environment): void {
  renderer.toneMapping = env.toneMapping === 'none' ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = env.exposure;
}

/* ------------------------------------------------------------------ */
/* Area lights                                                         */
/* ------------------------------------------------------------------ */

let areaLights: Promise<void> | null = null;

/**
 * RectAreaLight needs its lookup tables once per page. They are ~300 kB of
 * data, so they load on first use: an area light is dark for the first
 * frame or two, then lights up (three reads the tables every frame, no
 * shader recompile needed).
 */
export function ensureAreaLights(): Promise<void> {
  areaLights ??= import('three/examples/jsm/lights/RectAreaLightUniformsLib.js')
    .then((m) => m.RectAreaLightUniformsLib.init())
    .catch((error: unknown) => {
      areaLights = null; // retry with the next area light
      console.warn('Area light tables failed to load; area lights stay dark.', error);
    });
  return areaLights;
}
