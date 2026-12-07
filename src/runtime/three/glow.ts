/**
 * Glow (bloom) renderer — Lighting & Glow library (docs/LIGHTING.md). Its
 * own module so the post-processing code only loads with the 3D viewport
 * and the player (both lazy), not with the main editor chunk.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { Bloom } from '../../core/document/types';
import { normalizeBloom } from './lighting';

/**
 * Renders a scene with glow. One per renderer; settings and size can
 * change at any time. Tone mapping and colour space are applied by the
 * OutputPass from the renderer's settings.
 */
export class GlowRenderer {
  readonly composer: EffectComposer;
  private readonly renderPass: RenderPass;
  readonly bloomPass: UnrealBloomPass;
  private size = { w: 0, h: 0, pr: 0 };

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    // Half-float + 4× MSAA: keeps HDR highlights for the bloom and edges as smooth as the direct render.
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, target);
    this.renderPass = new RenderPass(scene, camera);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.8, 0.4, 0.8);
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  setBloom(b: Bloom): void {
    const n = normalizeBloom(b)!;
    this.bloomPass.strength = n.strength;
    this.bloomPass.threshold = n.threshold;
    this.bloomPass.radius = n.radius;
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    if (this.size.w === width && this.size.h === height && this.size.pr === pixelRatio) return;
    this.size = { w: width, h: height, pr: pixelRatio };
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
  }

  render(scene: THREE.Scene, camera: THREE.Camera, delta?: number): void {
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
    this.composer.render(delta);
  }

  dispose(): void {
    this.bloomPass.dispose();
    this.composer.dispose();
  }
}
