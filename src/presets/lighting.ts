/**
 * Lighting presets (Lighting & Glow library, docs/LIGHTING.md): ready-made
 * moods and light fixtures. Applying one only writes normal project data —
 * scene environment (fog, glow, exposure) and ordinary objects — so
 * everything stays editable in Properties afterwards.
 */
import type { Bloom, ProjectDocument, Vec3 } from '../core/document/types';
import type { LightingPreset } from './types';
import { at, group, light, mesh } from './sceneKit';

/** Turn glow on (keeps existing glow settings). */
function ensureGlow(doc: ProjectDocument, bloom: Bloom = { strength: 0.8, threshold: 0.8, radius: 0.4 }): void {
  if (!doc.scene.environment.bloom) doc.scene.environment.bloom = { ...bloom };
}

function nightAtrium(doc: ProjectDocument, origin: Vec3): string[] {
  const env = doc.scene.environment;
  env.background = '#07080c';
  env.exposure = 0.9;
  env.toneMapping = 'aces';
  env.fog = { color: '#0b0d14', near: 6, far: 45, mode: 'exp2', density: 0.045, heightFalloff: 0.35, heightBase: origin.y };
  env.bloom = { strength: 0.9, threshold: 0.75, radius: 0.5 };
  const root = group(doc, { name: 'Night lighting', position: { x: 0, y: 0, z: 0 } });
  light(doc, 'hemisphere', { name: 'Sky fill', parent: root.id, color: '#8fa6d9', groundColor: '#0a0b10', intensity: 0.25 });
  light(doc, 'directional', { name: 'Moonlight', parent: root.id, color: '#a9bde0', intensity: 0.7, position: at(origin, -6, 12, -4) });
  return [root.id];
}

function softGlow(doc: ProjectDocument): string[] {
  doc.scene.environment.bloom = { strength: 0.7, threshold: 0.85, radius: 0.4 };
  return [];
}

function morningHaze(doc: ProjectDocument, origin: Vec3): string[] {
  const env = doc.scene.environment;
  env.background = '#b9c3cc';
  env.exposure = 1.1;
  env.toneMapping = 'aces';
  env.fog = { color: '#c9c2b6', near: 4, far: 60, mode: 'exp2', density: 0.03, heightFalloff: 0.6, heightBase: origin.y };
  env.bloom = { strength: 0.4, threshold: 0.9, radius: 0.6 };
  const root = group(doc, { name: 'Morning lighting' });
  light(doc, 'hemisphere', { name: 'Sky', parent: root.id, color: '#dfe8f2', groundColor: '#6b6256', intensity: 0.6 });
  light(doc, 'directional', { name: 'Low sun', parent: root.id, color: '#ffd9a8', intensity: 2, position: at(origin, 8, 4, 6) });
  return [root.id];
}

function ledCeiling(doc: ProjectDocument, origin: Vec3): string[] {
  ensureGlow(doc);
  const root = group(doc, { name: 'LED ceiling', position: at(origin, 0, 4, 0) });
  mesh(doc, 'box', {
    name: 'LED panel',
    parent: root.id,
    params: { width: 4, height: 0.08, depth: 4 },
    material: {
      color: '#0d0f14',
      metalness: 0.4,
      roughness: 0.6,
      emissive: '#cfe3ff',
      emissiveIntensity: 3,
      emissivePattern: { kind: 'dots', count: 24, size: 0.35 },
    },
    castShadow: false,
  });
  const panel = light(doc, 'area', { name: 'Panel light', parent: root.id, color: '#cfe3ff', intensity: 6, position: { y: -0.05 }, rotation: { x: -90 } });
  panel.light!.width = 4;
  panel.light!.height = 4;
  return [root.id];
}

function wetFloor(doc: ProjectDocument, origin: Vec3): string[] {
  const floor = mesh(doc, 'plane', {
    name: 'Wet floor',
    position: at(origin, 0, 0.002, 0),
    rotation: { x: -90 },
    params: { width: 12, height: 12 },
    material: { color: '#15171c', metalness: 0.2, roughness: 0.3, reflection: { strength: 0.45, resolution: 1024 } },
    receiveShadow: true,
    castShadow: false,
  });
  return [floor.id];
}

function neonStrip(doc: ProjectDocument, origin: Vec3): string[] {
  ensureGlow(doc, { strength: 1, threshold: 0.7, radius: 0.45 });
  const root = group(doc, { name: 'Neon strip', position: at(origin, 0, 1.5, 0) });
  mesh(doc, 'box', {
    name: 'Tube',
    parent: root.id,
    params: { width: 2, height: 0.05, depth: 0.05 },
    material: { color: '#ff7be4', emissive: '#ff4fd8', emissiveIntensity: 4 },
    castShadow: false,
  });
  light(doc, 'point', { name: 'Neon light', parent: root.id, color: '#ff4fd8', intensity: 6, position: { z: 0.3 } });
  return [root.id];
}

export const LIGHTING_PRESETS: LightingPreset[] = [
  {
    id: 'lighting-night-atrium',
    kind: 'lighting',
    label: 'Night atrium',
    description: 'Dark blue night: soft low fog that thins upward, moonlight, sky fill and glow.',
    build: nightAtrium,
  },
  {
    id: 'lighting-morning-haze',
    kind: 'lighting',
    label: 'Morning haze',
    description: 'Warm low sun, pale sky and ground haze with a gentle glow.',
    build: morningHaze,
  },
  {
    id: 'lighting-soft-glow',
    kind: 'lighting',
    label: 'Soft glow',
    description: 'Turns on glow: bright and emissive parts of the scene softly bloom.',
    build: (doc) => softGlow(doc),
  },
  {
    id: 'lighting-led-ceiling',
    kind: 'lighting',
    label: 'LED ceiling',
    description: 'A 4 × 4 m ceiling panel of glowing LED dots with an area light shining down.',
    build: ledCeiling,
  },
  {
    id: 'lighting-wet-floor',
    kind: 'lighting',
    label: 'Wet reflective floor',
    description: 'A dark 12 × 12 m floor that mirrors the scene, like wet concrete.',
    build: wetFloor,
  },
  {
    id: 'lighting-neon-strip',
    kind: 'lighting',
    label: 'Neon strip',
    description: 'A glowing pink tube with a matching light; turns glow on.',
    build: neonStrip,
  },
];
