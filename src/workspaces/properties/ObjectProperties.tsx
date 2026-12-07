/** Typed inspector for a 3D scene object (transform, geometry, material, light, camera, text, model). */
import type { ReactNode } from 'react';
import { Diamond, Link2, Unlink2 } from 'lucide-react';
import type { Material, ProjectDocument, SceneObject } from '../../core/document/types';
import { descendantIds } from '../../core/document/queries';
import { useEditorStore } from '../../core/store/editorStore';
import { CheckField, ColorField, NumberField, Row, ScrubLabel, Section, SelectField, TextField } from '../../ui/fields';
import { previewLockedScale, previewObjectProp, setActiveCamera, setLockedScale, setObjectProp, setParent } from '../viewport/sceneActions';
import { propertyDef } from '../../runtime/properties';
import { addKeyframeAt, hasKeyAt } from '../timeline/timelineActions';

const DEG = 180 / Math.PI;

function get(obj: SceneObject, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), obj);
}

/** "Add keyframe" button for animatable numeric properties. */
function KeyButton({ obj, path, value }: { obj: SceneObject; path: string; value: number }) {
  const time = useEditorStore((s) => s.time);
  if (!propertyDef(path)) return null;
  const on = hasKeyAt(obj.id, path, time);
  return (
    <button
      type="button"
      aria-label={`Add keyframe for ${path}`}
      title={on ? 'Keyframe at the playhead (click to update)' : 'Add keyframe at the playhead'}
      className={on ? 'text-warning' : 'text-text-muted hover:text-warning'}
      onClick={() => addKeyframeAt(obj.id, path, time, value)}
    >
      <Diamond size={11} fill={on ? 'currentColor' : 'none'} />
    </button>
  );
}

function Num({ obj, path, label, step = 0.01, min, max, integer, scale = 1, fallback = 0 }: { obj: SceneObject; path: string; label: string; step?: number; min?: number; max?: number; integer?: boolean; scale?: number; fallback?: number }) {
  const raw = Number(get(obj, path) ?? fallback);
  const shown = raw * scale;
  return (
    <Row
      label={label}
      scrub={
        <ScrubLabel value={shown} step={step} min={min} max={max} integer={integer} onPreview={(v) => previewObjectProp(obj.id, path, v / scale)}>
          {label}
        </ScrubLabel>
      }
    >
      <div className="flex items-center gap-1">
        <NumberField label={label} value={shown} min={min} max={max} integer={integer} step={step} onPreview={(v) => previewObjectProp(obj.id, path, v / scale)} onCommit={(v) => setObjectProp(obj.id, path, v / scale)} />
        <KeyButton obj={obj} path={path} value={raw} />
      </div>
    </Row>
  );
}

function Vec({ obj, base, label, step = 0.01, scale = 1 }: { obj: SceneObject; base: 'position' | 'rotation' | 'scale'; label: string; step?: number; scale?: number }) {
  const scaleLocked = useEditorStore((s) => s.scaleLocked);
  const toggleScaleLock = useEditorStore((s) => s.toggleScaleLock);
  const locked = base === 'scale' && scaleLocked;
  const preview = (axis: 'x' | 'y' | 'z', v: number) => (locked ? previewLockedScale(obj.id, axis, v) : previewObjectProp(obj.id, `${base}.${axis}`, v / scale));
  const commit = (axis: 'x' | 'y' | 'z', v: number) => (locked ? setLockedScale(obj.id, axis, v) : setObjectProp(obj.id, `${base}.${axis}`, v / scale));
  // With the lock on, scale cannot reach 0 (it would lose the proportions).
  const min = locked ? 0.001 : undefined;
  return (
    <div className="py-0.5">
      <div className="mb-0.5 flex items-center gap-1 text-[11px] text-text-secondary">
        <span>{label}</span>
        {base === 'scale' && (
          <button
            type="button"
            aria-label={scaleLocked ? 'Unlock scale proportions' : 'Lock scale proportions'}
            aria-pressed={scaleLocked}
            title={scaleLocked ? 'Scale X/Y/Z change together (click to unlock)' : 'Lock X/Y/Z so they change together'}
            className={scaleLocked ? 'text-accent' : 'text-text-muted hover:text-text-primary'}
            onClick={toggleScaleLock}
          >
            {scaleLocked ? <Link2 size={12} /> : <Unlink2 size={12} />}
          </button>
        )}
      </div>
      <div className="grid grid-cols-3 gap-1">
        {(['x', 'y', 'z'] as const).map((axis) => {
          const path = `${base}.${axis}`;
          const raw = obj[base][axis];
          return (
            <div key={axis} className="flex items-center gap-0.5">
              <ScrubLabel value={raw * scale} step={step} min={min} onPreview={(v) => preview(axis, v)}>
                <span className={axis === 'x' ? 'text-danger' : axis === 'y' ? 'text-success' : 'text-accent'}>{axis.toUpperCase()}</span>
              </ScrubLabel>
              <NumberField label={`${label} ${axis}`} value={raw * scale} step={step} min={min} onPreview={(v) => preview(axis, v)} onCommit={(v) => commit(axis, v)} />
              <KeyButton obj={obj} path={path} value={raw} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Check({ obj, path, label }: { obj: SceneObject; path: string; label: string }) {
  return (
    <Row label={label}>
      <CheckField label={label} value={Boolean(get(obj, path))} onCommit={(v) => setObjectProp(obj.id, path, v)} />
    </Row>
  );
}

function Color({ obj, path, label }: { obj: SceneObject; path: string; label: string }) {
  return (
    <Row label={label}>
      <ColorField label={label} value={String(get(obj, path) ?? '#ffffff')} onCommit={(v) => setObjectProp(obj.id, path, v)} />
    </Row>
  );
}

const GEOMETRY_FIELDS: Record<string, { key: string; label: string; integer?: boolean; min?: number }[]> = {
  box: [{ key: 'width', label: 'Width' }, { key: 'height', label: 'Height' }, { key: 'depth', label: 'Depth' }],
  sphere: [{ key: 'radius', label: 'Radius' }, { key: 'widthSegments', label: 'Segments W', integer: true, min: 3 }, { key: 'heightSegments', label: 'Segments H', integer: true, min: 2 }],
  plane: [{ key: 'width', label: 'Width' }, { key: 'height', label: 'Height' }],
  cylinder: [{ key: 'radiusTop', label: 'Radius top', min: 0 }, { key: 'radiusBottom', label: 'Radius bottom', min: 0 }, { key: 'height', label: 'Height' }, { key: 'radialSegments', label: 'Segments', integer: true, min: 3 }],
  cone: [{ key: 'radius', label: 'Radius' }, { key: 'height', label: 'Height' }, { key: 'radialSegments', label: 'Segments', integer: true, min: 3 }],
  torus: [{ key: 'radius', label: 'Radius' }, { key: 'tube', label: 'Tube' }, { key: 'radialSegments', label: 'Radial seg.', integer: true, min: 3 }, { key: 'tubularSegments', label: 'Tubular seg.', integer: true, min: 3 }],
};

function AssetSelect({ doc, value, label, kind, onCommit }: { doc: ProjectDocument; value: string | null; label: string; kind: 'image' | 'model'; onCommit: (v: string | null) => void }) {
  const assets = doc.assets.filter((a) => a.kind === kind);
  const missing = value !== null && !assets.some((a) => a.id === value);
  return (
    <Row label={label}>
      <select
        aria-label={label}
        className={`min-w-0 rounded-control border bg-canvas px-1.5 py-0.5 text-xs text-text-primary ${missing ? 'border-danger' : 'border-border-base'}`}
        value={value ?? ''}
        onChange={(e) => onCommit(e.target.value || null)}
      >
        <option value="">None</option>
        {missing && <option value={value ?? ''}>Missing asset</option>}
        {assets.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
    </Row>
  );
}

const PATTERN_OPTIONS = [
  { value: '', label: 'None' },
  { value: 'dots', label: 'LED dots' },
  { value: 'grid', label: 'Grid' },
  { value: 'lines', label: 'Lines' },
];
const RESOLUTIONS = ['256', '512', '1024', '2048'].map((v) => ({ value: v, label: `${v} px` }));

/** Lighting & Glow library: baked lightmap, LED / emissive pattern, reflection (docs/LIGHTING.md). */
function MaterialLightingSection({ doc, obj, m }: { doc: ProjectDocument; obj: SceneObject; m: Material }) {
  const pattern = m.emissivePattern ?? null;
  const reflection = m.reflection ?? null;
  const isPlane = obj.geometry?.type === 'plane';
  return (
    <Section title="Lighting & glow">
      <AssetSelect doc={doc} kind="image" label="Lightmap" value={m.lightMap ?? null} onCommit={(v) => setObjectProp(obj.id, 'material.lightMap', v)} />
      {m.lightMap && <Num obj={obj} path="material.lightMapIntensity" label="Lightmap ×" min={0} max={10} fallback={1} />}
      {m.type === 'standard' && (
        <>
          <Row label="Glow pattern">
            <SelectField
              label="Glow pattern"
              value={pattern?.kind ?? ''}
              options={PATTERN_OPTIONS}
              onCommit={(v) => setObjectProp(obj.id, 'material.emissivePattern', v ? { kind: v, count: pattern?.count ?? 16, size: pattern?.size ?? 0.4 } : null)}
            />
          </Row>
          {pattern && (
            <>
              <Num obj={obj} path="material.emissivePattern.count" label="Repeats" min={1} max={200} step={0.25} integer />
              <Num obj={obj} path="material.emissivePattern.size" label="Lit size" min={0.05} max={1} />
              {/^#0{6}$/i.test(m.emissive) && <p className="py-1 text-[11px] text-warning">Set an Emissive colour above: the pattern glows in that colour.</p>}
            </>
          )}
        </>
      )}
      {isPlane && (
        <>
          <Row label="Reflective">
            <CheckField label="Reflective" value={!!reflection} onCommit={(v) => setObjectProp(obj.id, 'material.reflection', v ? { strength: 0.5, resolution: 512 } : null)} />
          </Row>
          {reflection && (
            <>
              <Num obj={obj} path="material.reflection.strength" label="Mirror" min={0} max={1} />
              <Row label="Sharpness">
                <SelectField
                  label="Reflection resolution"
                  value={String(reflection.resolution)}
                  options={RESOLUTIONS}
                  onCommit={(v) => setObjectProp(obj.id, 'material.reflection.resolution', Number(v))}
                />
              </Row>
            </>
          )}
        </>
      )}
    </Section>
  );
}

export function ObjectProperties({ doc, obj }: { doc: ProjectDocument; obj: SceneObject }) {
  const invalidParents = new Set([obj.id, ...descendantIds(doc, obj.id)]);
  const parents = doc.scene.objects.filter((o) => !invalidParents.has(o.id));
  const m = obj.material;
  const l = obj.light;
  const c = obj.camera;
  let extra: ReactNode = null;

  if (obj.kind === 'model' && obj.model) {
    const asset = doc.assets.find((a) => a.id === obj.model?.assetId);
    extra = (
      <Section title="Model">
        <AssetSelect doc={doc} kind="model" label="Model asset" value={obj.model.assetId} onCommit={(v) => v && setObjectProp(obj.id, 'model.assetId', v)} />
        <Row label="Animation">
          <SelectField
            label="Animation"
            value={obj.model.animation ?? ''}
            options={[{ value: '', label: asset?.animations?.length ? 'None' : 'No animations' }, ...(asset?.animations ?? []).map((a) => ({ value: a, label: a }))]}
            onCommit={(v) => setObjectProp(obj.id, 'model.animation', v || null)}
          />
        </Row>
      </Section>
    );
  }

  return (
    <div data-testid="object-properties">
      <Section title="Object">
        <Row label="Name">
          <TextField label="Name" value={obj.name} maxLength={120} onCommit={(v) => v.trim() && setObjectProp(obj.id, 'name', v.trim())} />
        </Row>
        <Row label="Type">
          <span className="text-xs capitalize text-text-primary">{obj.kind === 'mesh' ? obj.geometry?.type : obj.kind === 'light' ? `${l?.type} light` : obj.kind}</span>
        </Row>
        <Row label="Parent">
          <SelectField
            label="Parent"
            value={obj.parent ?? ''}
            options={[{ value: '', label: 'Scene (root)' }, ...parents.map((p) => ({ value: p.id, label: p.name }))]}
            onCommit={(v) => setParent(obj.id, v || null)}
          />
        </Row>
        <Check obj={obj} path="visible" label="Visible" />
        <Check obj={obj} path="locked" label="Locked" />
      </Section>

      <Section title="Transform">
        <Vec obj={obj} base="position" label="Position" />
        <Vec obj={obj} base="rotation" label="Rotation (°)" step={1} scale={DEG} />
        <Vec obj={obj} base="scale" label="Scale" />
      </Section>

      {obj.kind === 'mesh' && obj.geometry && (
        <Section title="Geometry">
          {(GEOMETRY_FIELDS[obj.geometry.type] ?? []).map((f) => (
            <Row key={f.key} label={f.label}>
              <NumberField
                label={f.label}
                value={obj.geometry?.params[f.key] ?? 0}
                integer={f.integer}
                min={f.min ?? 0.001}
                max={f.integer ? 256 : undefined}
                onCommit={(v) => setObjectProp(obj.id, `geometry.params.${f.key}`, v)}
              />
            </Row>
          ))}
        </Section>
      )}

      {obj.kind === 'text' && obj.text && (
        <Section title="Text">
          <Row label="Content">
            <TextField label="Text content" value={obj.text.content} maxLength={200} onCommit={(v) => setObjectProp(obj.id, 'text.content', v)} />
          </Row>
          <Row label="Size">
            <NumberField label="Text size" value={obj.text.size} min={0.01} onCommit={(v) => setObjectProp(obj.id, 'text.size', v)} />
          </Row>
        </Section>
      )}

      {m && (
        <Section title="Material">
          <Row label="Type">
            <SelectField
              label="Material type"
              value={m.type}
              options={[{ value: 'standard', label: 'Standard (lit)' }, { value: 'basic', label: 'Basic (unlit)' }]}
              onCommit={(v) => setObjectProp(obj.id, 'material.type', v)}
            />
          </Row>
          <Color obj={obj} path="material.color" label="Color" />
          {m.type === 'standard' && (
            <>
              <Num obj={obj} path="material.metalness" label="Metalness" min={0} max={1} />
              <Num obj={obj} path="material.roughness" label="Roughness" min={0} max={1} />
              <Color obj={obj} path="material.emissive" label="Emissive" />
              <Num obj={obj} path="material.emissiveIntensity" label="Emissive ×" min={0} max={50} />
            </>
          )}
          <Num obj={obj} path="material.opacity" label="Opacity" min={0} max={1} />
          <Check obj={obj} path="material.transparent" label="Transparent" />
          {obj.kind === 'mesh' && (
            <>
              <AssetSelect doc={doc} kind="image" label="Texture" value={m.map} onCommit={(v) => setObjectProp(obj.id, 'material.map', v)} />
              {m.type === 'standard' && (
                <AssetSelect doc={doc} kind="image" label="Normal map" value={m.normalMap} onCommit={(v) => setObjectProp(obj.id, 'material.normalMap', v)} />
              )}
              <Row label="UV repeat">
                <div className="grid grid-cols-2 gap-1">
                  <NumberField label="UV repeat x" value={m.uvRepeat.x} onCommit={(v) => setObjectProp(obj.id, 'material.uvRepeat.x', v)} />
                  <NumberField label="UV repeat y" value={m.uvRepeat.y} onCommit={(v) => setObjectProp(obj.id, 'material.uvRepeat.y', v)} />
                </div>
              </Row>
              <Row label="UV offset">
                <div className="grid grid-cols-2 gap-1">
                  <NumberField label="UV offset x" value={m.uvOffset.x} onCommit={(v) => setObjectProp(obj.id, 'material.uvOffset.x', v)} />
                  <NumberField label="UV offset y" value={m.uvOffset.y} onCommit={(v) => setObjectProp(obj.id, 'material.uvOffset.y', v)} />
                </div>
              </Row>
            </>
          )}
          <Check obj={obj} path="material.wireframe" label="Wireframe" />
          <Check obj={obj} path="material.doubleSided" label="Double-sided" />
        </Section>
      )}

      {m && obj.kind === 'mesh' && <MaterialLightingSection doc={doc} obj={obj} m={m} />}

      {l && (
        <Section title="Light">
          <Color obj={obj} path="light.color" label="Color" />
          {l.type === 'hemisphere' && <Color obj={obj} path="light.groundColor" label="Ground color" />}
          <Num obj={obj} path="light.intensity" label="Intensity" min={0} step={0.05} />
          {(l.type === 'point' || l.type === 'spot') && (
            <>
              <Num obj={obj} path="light.distance" label="Distance" min={0} step={0.1} />
              <Num obj={obj} path="light.decay" label="Decay" min={0} max={4} />
            </>
          )}
          {l.type === 'spot' && (
            <>
              <Num obj={obj} path="light.angle" label="Angle (°)" min={1} max={90} step={0.5} scale={DEG} />
              <Num obj={obj} path="light.penumbra" label="Penumbra" min={0} max={1} />
            </>
          )}
          {l.type === 'area' && (
            <>
              <Num obj={obj} path="light.width" label="Width" min={0.01} max={100} step={0.05} fallback={2} />
              <Num obj={obj} path="light.height" label="Height" min={0.01} max={100} step={0.05} fallback={1} />
              <p className="py-1 text-[11px] text-text-muted">Shines from one side (the yellow rectangle) along its local −Z. Lights Standard materials only and casts no shadows.</p>
            </>
          )}
        </Section>
      )}

      {c && (
        <Section title="Camera">
          <Row label="Projection">
            <SelectField
              label="Camera projection"
              value={c.projection}
              options={[{ value: 'perspective', label: 'Perspective' }, { value: 'orthographic', label: 'Orthographic' }]}
              onCommit={(v) => setObjectProp(obj.id, 'camera.projection', v)}
            />
          </Row>
          {c.projection === 'perspective' && <Num obj={obj} path="camera.fov" label="FOV (°)" min={5} max={150} step={0.5} />}
          <Row label="Near">
            <NumberField label="Near" value={c.near} min={0.001} onCommit={(v) => setObjectProp(obj.id, 'camera.near', v)} />
          </Row>
          <Row label="Far">
            <NumberField label="Far" value={c.far} min={0.01} onCommit={(v) => setObjectProp(obj.id, 'camera.far', v)} />
          </Row>
          <Num obj={obj} path="camera.zoom" label="Zoom" min={0.01} max={100} />
          <Row label="Active">
            {doc.scene.activeCameraId === obj.id ? (
              <span className="text-xs text-success">Active scene camera</span>
            ) : (
              <button type="button" className="text-left text-xs text-accent hover:underline" onClick={() => setActiveCamera(obj.id)}>
                Use as scene camera
              </button>
            )}
          </Row>
        </Section>
      )}

      {extra}

      {(obj.kind === 'mesh' || obj.kind === 'model' || obj.kind === 'text' || (l && (l.type === 'directional' || l.type === 'spot' || l.type === 'point'))) && (
        <Section title="Shadows">
          <Check obj={obj} path="castShadow" label="Cast" />
          {obj.kind !== 'light' && <Check obj={obj} path="receiveShadow" label="Receive" />}
        </Section>
      )}
    </div>
  );
}
