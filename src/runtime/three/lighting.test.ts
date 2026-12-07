/**
 * Lighting & Glow library (docs/LIGHTING.md): value normalisation, LED
 * patterns, the height-fog shader patch against three's real shaders,
 * scene environment, and the SceneGraph features (area light, lightmap,
 * emissive pattern, reflective plane). Also the document side: v2 → v3
 * migration, validation, asset references and the lighting presets.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { createEmptyProject, createLight, createMesh } from '../../core/document/factory';
import { migrateDocument } from '../../core/document/migration';
import { deserializeDocument, serializeDocument, validateDocument } from '../../core/document/serialize';
import { assertValidStructure, findReferenceIssues } from '../../core/document/validate';
import { DOCUMENT_SCHEMA_VERSION, type ProjectDocument } from '../../core/document/types';
import { assetUsages } from '../../core/assets/usages';
import { removeAssetsFromDocument } from '../../core/assets/assetLibrary';
import { addObject } from '../../core/scene/sceneOps';
import { buildDemoDocument } from '../../presets/demo/demoProject';
import { applyLightingPreset, PRESETS } from '../../presets/library';
import { NUMERIC_PROPERTIES } from '../properties';
import {
  applySceneEnvironment,
  createFog,
  createHeightFogUniforms,
  HF_FRAGMENT_BODY,
  normalizeBloom,
  normalizePattern,
  normalizeReflection,
  patchFogShader,
  patchHeightFog,
  patternKey,
  patternPixels,
  patternTexture,
} from './lighting';
import { SceneGraph } from './sceneGraph';

/** Raw parsed JSON under test: deliberately untyped so it can be corrupted. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Raw = any;

const lit = (px: Uint8Array, tile: number, x: number, y: number) => px[(y * tile + x) * 4];

describe('lighting helpers', () => {
  it('normalises out-of-range values instead of passing them to three', () => {
    expect(normalizeBloom(null)).toBeNull();
    expect(normalizeBloom({ strength: 9, threshold: -1, radius: Number.NaN })).toEqual({ strength: 3, threshold: 0, radius: 0.4 });
    expect(normalizePattern({ kind: 'stars' as never, count: 4, size: 0.5 })).toBeNull();
    expect(normalizePattern({ kind: 'dots', count: 999.6, size: 0 })).toEqual({ kind: 'dots', count: 200, size: 0.05 });
    expect(normalizeReflection({ strength: 2, resolution: 10 })).toEqual({ strength: 1, resolution: 128 });
  });

  it('draws LED dots, grids and lines as one tile', () => {
    const t = 32;
    const dots = patternPixels('dots', 0.5, t);
    expect(lit(dots, t, 16, 16)).toBe(255); // centre lit
    expect(lit(dots, t, 0, 0)).toBe(0); // corner dark
    const grid = patternPixels('grid', 0.2, t);
    expect(lit(grid, t, 16, 0)).toBe(255); // on the vertical line
    expect(lit(grid, t, 4, 4)).toBe(0);
    const lines = patternPixels('lines', 0.3, t);
    expect(lit(lines, t, 0, 16)).toBe(255);
    expect(lit(lines, t, 0, 0)).toBe(0);
  });

  it('builds a repeating pattern texture keyed by its settings', () => {
    const tex = patternTexture({ kind: 'dots', count: 12, size: 0.4 });
    expect(tex.repeat.x).toBe(12);
    expect(tex.wrapS).toBe(THREE.RepeatWrapping);
    expect(tex.userData.patternKey).toBe(patternKey({ kind: 'dots', count: 12, size: 0.4 }));
    expect(patternKey(null)).toBe('');
    expect(patternKey({ kind: 'grid', count: 3, size: 0.2 })).not.toBe(patternKey({ kind: 'grid', count: 4, size: 0.2 }));
  });

  it('patches three’s real standard shader for height fog and leaves unsuitable shaders alone', () => {
    const u = createHeightFogUniforms();
    const shader = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} as Record<string, { value: unknown }> };
    patchFogShader(shader, u);
    expect(shader.vertexShader).toContain('vNwFogY = ( modelMatrix * vec4( transformed, 1.0 ) ).y;');
    expect(shader.vertexShader).toContain('instanceMatrix');
    expect(shader.fragmentShader).toContain(HF_FRAGMENT_BODY);
    expect(shader.fragmentShader).not.toContain('#include <fog_fragment>');
    expect(shader.uniforms.nwFogFalloff).toBe(u.nwFogFalloff); // shared by reference: no recompiles

    const custom = { vertexShader: 'void main(){}', fragmentShader: 'void main(){}', uniforms: {} as Record<string, { value: unknown }> };
    patchFogShader(custom, u);
    expect(custom.vertexShader).toBe('void main(){}');
  });

  it('patches each fog-enabled material once with a distinct program cache key', () => {
    const u = createHeightFogUniforms();
    const mat = new THREE.MeshStandardMaterial();
    patchHeightFog(mat, u);
    const hook = mat.onBeforeCompile;
    patchHeightFog(mat, u);
    expect(mat.onBeforeCompile).toBe(hook);
    expect(mat.customProgramCacheKey()).toContain('nw-hfog');
    const noFog = new THREE.ShaderMaterial({ fog: false });
    patchHeightFog(noFog, u);
    expect(noFog.userData.nwHeightFog).toBeUndefined();
  });

  it('creates distance or soft fog and sets the height fog uniforms', () => {
    expect(createFog(null)).toBeNull();
    expect(createFog({ color: '#112233', near: 2, far: 20 })).toBeInstanceOf(THREE.Fog);
    const soft = createFog({ color: '#112233', near: 2, far: 20, mode: 'exp2', density: 0.08 }) as THREE.FogExp2;
    expect(soft).toBeInstanceOf(THREE.FogExp2);
    expect(soft.density).toBe(0.08);

    const env = createEmptyProject('E').scene.environment;
    env.fog = { color: '#000000', near: 1, far: 10, heightFalloff: 0.5, heightBase: 2 };
    const scene = new THREE.Scene();
    const u = createHeightFogUniforms();
    applySceneEnvironment(scene, env, u);
    expect(u.nwFogFalloff.value).toBe(0.5);
    expect(u.nwFogBase.value).toBe(2);
    env.fog = null;
    applySceneEnvironment(scene, env, u);
    expect(scene.fog).toBeNull();
    expect(u.nwFogFalloff.value).toBe(0);
  });
});

describe('SceneGraph lighting features', () => {
  function project(): ProjectDocument {
    return createEmptyProject('L', 1);
  }

  it('builds an area light with its size and updates it in place', () => {
    const d = project();
    const area = createLight('area', 'Panel', 'area');
    addObject(d, area);
    const g = new SceneGraph({ helpers: true });
    g.sync(d.scene);
    const light = g.get('area') as THREE.RectAreaLight;
    expect(light).toBeInstanceOf(THREE.RectAreaLight);
    expect([light.width, light.height]).toEqual([2, 1]);
    area.light!.width = 5;
    g.sync(structuredClone(d.scene));
    expect(g.get('area')).toBe(light);
    expect(light.width).toBe(5);
  });

  it('applies the LED pattern as an emissive map and removes it again', () => {
    const d = project();
    const panel = createMesh('box', 'Panel', 'panel');
    panel.material!.emissive = '#ffffff';
    panel.material!.emissivePattern = { kind: 'dots', count: 20, size: 0.3 };
    addObject(d, panel);
    const g = new SceneGraph();
    g.sync(d.scene);
    const mat = (g.get('panel') as THREE.Mesh).material as THREE.MeshStandardMaterial;
    expect(mat.emissiveMap?.repeat.x).toBe(20);
    panel.material!.emissivePattern = null;
    g.sync(structuredClone(d.scene));
    expect(mat.emissiveMap).toBeNull();
  });

  it('samples a lightmap from the second UV set when the mesh has one', () => {
    const d = project();
    const floor = createMesh('plane', 'Floor', 'floor');
    floor.material!.lightMap = 'lm';
    floor.material!.lightMapIntensity = 2.5;
    addObject(d, floor);
    const g = new SceneGraph({ assetUrl: (id) => (id === 'lm' ? 'blob:lm' : undefined) });
    g.sync(d.scene);
    const mesh = g.get('floor') as THREE.Mesh;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    expect(mat.lightMap?.channel).toBe(0); // primitives have one UV set
    expect(mat.lightMapIntensity).toBe(2.5);

    mesh.geometry.setAttribute('uv1', mesh.geometry.attributes.uv.clone());
    floor.material!.lightMapIntensity = 1;
    g.sync(structuredClone(d.scene));
    expect(mat.lightMap?.channel).toBe(1);
  });

  it('adds a mirror behind a reflective plane and restores the surface when turned off', () => {
    const d = project();
    const floor = createMesh('plane', 'Floor', 'floor');
    floor.material!.reflection = { strength: 0.75, resolution: 256 };
    addObject(d, floor);
    const g = new SceneGraph();
    g.sync(d.scene);
    const mesh = g.get('floor') as THREE.Mesh;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    expect(mesh.children.find((c) => c instanceof Reflector)).toBeDefined();
    expect(mat.opacity).toBeCloseTo(0.25);
    expect(mat.transparent).toBe(true);

    floor.material!.reflection = null;
    g.sync(structuredClone(d.scene));
    expect(mesh.children.find((c) => c instanceof Reflector)).toBeUndefined();
    expect(mat.opacity).toBe(1);
    expect(mat.transparent).toBe(false);

    const box = createMesh('box', 'Box', 'box');
    box.material!.reflection = { strength: 1, resolution: 256 };
    addObject(d, box);
    g.sync(structuredClone(d.scene));
    expect(g.get('box')!.children).toHaveLength(0); // planes only
  });

  it('patches scene materials for height fog', () => {
    const d = project();
    addObject(d, createMesh('box', 'Box', 'box'));
    const g = new SceneGraph();
    g.sync(d.scene);
    expect(((g.get('box') as THREE.Mesh).material as THREE.Material).userData.nwHeightFog).toBe(true);
  });

  it('exposes area size and lightmap intensity as keyframable properties', () => {
    const paths = NUMERIC_PROPERTIES.map((p) => p.path);
    expect(paths).toEqual(expect.arrayContaining(['light.width', 'light.height', 'material.lightMapIntensity']));
  });
});

describe('lighting in the document', () => {
  function withLighting(): ProjectDocument {
    const d = createEmptyProject('Doc', 1);
    const floor = createMesh('plane', 'Floor', 'floor');
    floor.material = { ...floor.material!, lightMap: null, lightMapIntensity: 1, emissivePattern: { kind: 'grid', count: 8, size: 0.2 }, reflection: { strength: 0.4, resolution: 512 } };
    addObject(d, floor);
    addObject(d, createLight('area', 'Panel', 'area'));
    d.scene.environment.fog = { color: '#000000', near: 1, far: 30, mode: 'exp2', density: 0.05, heightFalloff: 0.3, heightBase: 0 };
    d.scene.environment.bloom = { strength: 1, threshold: 0.7, radius: 0.5 };
    return d;
  }

  it('writes schema v3 and round-trips every lighting field', () => {
    const d = withLighting();
    expect(DOCUMENT_SCHEMA_VERSION).toBe(3);
    expect(d.meta.schemaVersion).toBe(3);
    expect(deserializeDocument(serializeDocument(d))).toEqual(d);
  });

  it('migrates a v2 project to v3 without changing any data', () => {
    const v3 = buildDemoDocument();
    const v2 = JSON.parse(serializeDocument(v3)) as Raw;
    v2.meta.schemaVersion = 2;
    const migrated = validateDocument(migrateDocument(v2));
    expect(migrated.meta.schemaVersion).toBe(3);
    expect(migrated.meta.migratedFrom).toBe(2);
    const { meta: _a, ...rest } = migrated;
    const { meta: _b, ...expected } = v2;
    expect(rest).toEqual(expected);
    expect(v2.meta.schemaVersion).toBe(2); // input untouched
    // Idempotent: a v3 document comes back as-is.
    expect(migrateDocument(migrated)).toBe(migrated);
  });

  it('migrates v1 files all the way to v3', () => {
    const v1 = { meta: { id: 'old', name: 'Old', schemaVersion: 1, createdAt: 1, updatedAt: 1 } };
    const doc = validateDocument(migrateDocument(v1));
    expect(doc.meta.schemaVersion).toBe(3);
    expect(doc.meta.migratedFrom).toBe(1);
  });

  it.each([
    ['an unknown pattern', (d: Raw) => (d.scene.objects[0].material.emissivePattern = { kind: 'stars', count: 4, size: 0.5 }), /emissivePattern\.kind/],
    ['a non-numeric reflection', (d: Raw) => (d.scene.objects[0].material.reflection = { strength: 'a', resolution: 512 }), /reflection\.strength/],
    ['a bad lightmap reference type', (d: Raw) => (d.scene.objects[0].material.lightMap = 5), /lightMap/],
    ['a bad glow value', (d: Raw) => (d.scene.environment.bloom = { strength: 1, threshold: null, radius: 0.5 }), /bloom\.threshold/],
    ['a bad fog mode', (d: Raw) => (d.scene.environment.fog.mode = 'volumetric'), /fog\.mode/],
    ['a bad area size', (d: Raw) => (d.scene.objects[1].light.width = 'wide'), /light\.width/],
  ])('rejects %s', (_label, corrupt, message) => {
    const raw = JSON.parse(serializeDocument(withLighting())) as Raw;
    corrupt(raw);
    expect(() => assertValidStructure(raw)).toThrow(message);
  });

  it('tracks lightmaps as asset usages and clears them when the asset is deleted', () => {
    const d = withLighting();
    d.scene.objects[0].material!.lightMap = 'missing';
    expect(findReferenceIssues(d).some((i) => i.message.includes('missing'))).toBe(true);
    expect(assetUsages(d, 'missing')).toEqual([{ kind: 'lightMap', ownerId: 'floor', ownerName: 'Floor' }]);
    removeAssetsFromDocument(d, ['missing']);
    expect(d.scene.objects[0].material!.lightMap).toBeNull();
  });

  it('every lighting preset applies, validates and stays editable data', () => {
    const lighting = PRESETS.filter((p) => p.kind === 'lighting');
    expect(lighting.map((p) => p.label)).toEqual(expect.arrayContaining(['Night atrium', 'Soft glow', 'LED ceiling', 'Wet reflective floor']));
    for (const p of lighting) {
      const before = createEmptyProject('P', 1);
      const snapshot = serializeDocument(before);
      const { doc } = applyLightingPreset(before, p.id, { x: 1, y: 0, z: 2 });
      expect(serializeDocument(before), p.id).toBe(snapshot);
      expect(() => validateDocument(deserializeDocument(serializeDocument(doc))), p.id).not.toThrow();
      expect(findReferenceIssues(doc), p.id).toEqual([]);
    }
    const led = applyLightingPreset(createEmptyProject('P', 1), 'lighting-led-ceiling').doc;
    expect(led.scene.objects.find((o) => o.light?.type === 'area')?.light).toMatchObject({ width: 4, height: 4 });
    expect(led.scene.objects.find((o) => o.material?.emissivePattern)?.material?.emissivePattern?.kind).toBe('dots');
    expect(led.scene.environment.bloom).not.toBeNull();
    const floor = applyLightingPreset(createEmptyProject('P', 1), 'lighting-wet-floor').doc;
    expect(floor.scene.objects.find((o) => o.geometry?.type === 'plane')?.material?.reflection?.strength).toBeGreaterThan(0);
  });
});

describe('lazy area light tables', () => {
  it('loads RectAreaLight lookup tables on first use, once', async () => {
    const { ensureAreaLights } = await import('./lighting');
    const first = ensureAreaLights();
    expect(ensureAreaLights()).toBe(first);
    await first;
    expect((THREE.UniformsLib as unknown as { LTC_FLOAT_1?: unknown }).LTC_FLOAT_1).toBeTruthy();
  });
});
