# Lighting & Glow library

Status: **IMPLEMENTED and TESTED (jsdom).** Every effect is built from three.js's own WebGL classes and adds no new dependencies. The look has **not** been checked in a real browser or in the Tauri window: the sandbox has no WebGL. The tests cover the data, the validation, the shader patch text and the object setup, not the pixels.

All features use WebNode's existing WebGL renderer (decision: no WebGPURenderer). They work in the editor viewport, in Preview and in the exported site, because all three use the same `SceneGraph` and environment helpers (`src/runtime/three/lighting.ts`).

## What you get

| Feature | Where | Settings | Keyframes |
|---|---|---|---|
| **Baked lightmap** | Mesh → *Lighting & glow* → Lightmap | image asset, intensity | intensity |
| **LED / glow pattern** | Mesh (Standard material) → *Glow pattern* | none / LED dots / grid / lines, repeats, lit size; colour and brightness come from *Emissive* | emissive intensity (existing) |
| **Reflective floor / water** | Plane → *Reflective* | mirror strength, sharpness (256–2048 px) | — |
| **Area light (light panel)** | 3D toolbar → Add → Area Light | colour, intensity, width, height | intensity, width, height |
| **Glow (bloom)** | Properties with nothing selected → *Scene lighting & glow* | on/off, strength, threshold, size | — |
| **Fog** | same section | colour; *distance* (start/end) or *soft* (density); height fog (falloff and floor height) | — |
| **Exposure / tone mapping** | same section | exposure, Filmic (ACES) or none | — |

Every change is one undo step. Scrubbing a label previews the value live and commits once.

The AI assistant (and the MCP server) can turn on glow, soft fog and height fog with `set_scene_settings` (`glow`, `fogDensity`, `fogHeight`), and can add area lights with `add_scene_object`.

## Presets (Preset Library → *Lighting* tab)

| Preset | What it does |
|---|---|
| Night atrium | Dark blue background, soft fog that thins upward (height fog), moonlight, sky fill, glow |
| Morning haze | Warm low sun, pale sky, ground haze, gentle glow |
| Soft glow | Turns glow on (strength 0.7, threshold 0.85) |
| LED ceiling | 4 × 4 m panel of glowing LED dots and a 4 × 4 m area light shining down; turns glow on |
| Wet reflective floor | Dark 12 × 12 m plane, reflection 0.45 at 1024 px |
| Neon strip | Glowing pink tube with a matching point light; turns glow on |

Mood presets (night, morning, soft glow) change the scene settings. Fixtures (LED ceiling, wet floor, neon) land where you drop them in the 3D viewport, or at the centre with +. Everything they create is normal project data, editable in Properties.

## How it works

- **Lightmap:** `material.lightMap` is sampled from the mesh's second UV set (`uv1`) when it has one, which is what Blender lightmap bakes use. Primitives have only one UV set, so they use `uv`. Models keep their own materials for now; applying lightmaps to imported model parts comes with zip import.
- **Glow:** `GlowRenderer` (`src/runtime/three/glow.ts`, kept out of the main editor chunk) = EffectComposer → RenderPass → UnrealBloomPass → OutputPass, with a half-float 4× MSAA target. When glow is off, nothing changes: the scene renders directly, as before. In the editor it takes over rendering at `useFrame` priority 1, and the axis gizmo draws on top at priority 2. The player creates one per scene mount.
- **Height fog:** built-in materials are patched once (`onBeforeCompile`, program cache key `|nw-hfog`). The fog factor is multiplied by `exp(-max(y - floor, 0) × falloff)`. The two values are shared uniforms, so moving the sliders never recompiles shaders. A falloff of 0 is ordinary fog. Instanced meshes are handled.
- **LED pattern:** a generated 64 × 64 greyscale tile (`patternPixels`) is used as the `emissiveMap`, repeated *Repeats* times. White = lit in the *Emissive* colour.
- **Reflection:** a three `Reflector` (a mirror camera) sits 2 mm behind the plane. The plane's own surface becomes `1 − strength` opaque, so the mirror shows through.
- **Area light:** `RectAreaLight`. Its lookup tables (`RectAreaLightUniformsLib`, about 250 kB) load on demand the first time an area light is built, so the light is dark for the first frame or two. three reads the tables every frame, so no shader recompile is needed.

## Limitations (honest)

- **No reflection blur.** The approved plan listed "mirror strength, blur". Only strength and a resolution setting exist. A lower resolution looks softer, but it is not a real blur and it does not get blurrier with distance. Wet-floor roughness is therefore only approximated.
- **Reflection cost:** every reflective plane renders the scene a second time. Use one per scene, and 512–1024 px.
- **Reflections work on planes only.** Other shapes ignore the setting, and the control is only shown for planes.
- **Area lights** light Standard materials only, cast **no shadows**, and do not light Basic materials.
- **Glow** affects the whole scene, editor helpers included, if they are brighter than the threshold.
- **Height fog** skips custom shader materials. None exist in WebNode today.
- **Bundle size:**
  - The editor's main chunk grew by about 21 kB (1.38 → 1.40 MB).
  - The area-light tables are a separate lazy chunk.
  - The exported `runtime.js` is one file, so it now always includes them: 728 kB → 1.0 MB, about 300 kB gzipped. Shipping them only for sites that use area lights would need a second runtime file (possible follow-up).
- **Visual quality is unverified.** How close a scene gets to a reference site (for example the Bricelab atrium) cannot be judged without a browser. The atrium's water curtain, particles, light shafts and SSR are **not** part of this library.

## Project format

Schema **v3** (`DOCUMENT_SCHEMA_VERSION = 3`). All the new fields are optional:

- `material.lightMap`, `material.lightMapIntensity`, `material.emissivePattern`, `material.reflection`;
- `light.type: 'area'`, `light.width`, `light.height`;
- `environment.fog.mode`, `environment.fog.density`, `environment.fog.heightFalloff`, `environment.fog.heightBase`;
- `environment.bloom`.

The v2 → v3 migration only changes the version number, because a v2 document is already valid v3. The bump exists so that older WebNode builds **refuse** v3 files with a clear "newer version" message, instead of loading them and silently dropping the lighting data when they save. Opening a v2 project shows the usual upgrade notice. In the browser, the first save keeps a "(v2 backup)" copy.

## Code map

| File | Role |
|---|---|
| `src/runtime/three/lighting.ts` | normalisers, LED patterns, height fog patch, fog/environment/tone mapping, lazy area light tables |
| `src/runtime/three/glow.ts` | `GlowRenderer` (bloom) |
| `src/runtime/three/sceneGraph.ts` | area light, lightmap, pattern, reflector, height fog on every sync |
| `src/runtime/player/player.ts` | glow per mount (Preview and export); `createGlow` override for tests |
| `src/workspaces/viewport/ViewportCanvas.tsx` | editor glow and environment |
| `src/workspaces/properties/ObjectProperties.tsx` | *Lighting & glow* section, area light size |
| `src/workspaces/properties/SceneEnvironmentSection.tsx` | scene background, exposure, fog, glow |
| `src/workspaces/viewport/sceneActions.ts` | `setEnvironmentValue` / `previewEnvironmentValue` (undoable) |
| `src/presets/lighting.ts` | the six lighting presets |
| `src/core/document/{types,validate,migration}.ts` | fields, validation, v2 → v3 |

## Tests

- `src/runtime/three/lighting.test.ts` (24):
  - normalisers, patterns, and the shader patch against three's real standard shader;
  - material patching, fog;
  - SceneGraph area light, pattern, lightmap UV channel, reflector add/remove (opacity restored), height fog patch, keyframe properties;
  - lazy area light tables;
  - schema v3 round-trip, v2 → v3 and v1 → v3 migration, six validation failures, lightmap asset usage and deletion, every lighting preset.
- `player.test.tsx`: glow replaces the direct render, gets the document's settings and is disposed; no glow pass without bloom.
- `scene3d.test.tsx`: the scene settings panel (glow, undo, soft and height fog) and the mesh, plane and area light controls.
- `tools.test.ts`: `set_scene_settings` glow and fog.
