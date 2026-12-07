/**
 * Scene environment (Properties with nothing selected): background,
 * exposure, fog (linear / soft, with height fog) and glow. Part of the
 * Lighting & Glow library (docs/LIGHTING.md); the editor viewport, Preview
 * and exported site all render these settings.
 */
import type { Environment, ProjectDocument } from '../../core/document/types';
import { CheckField, ColorField, NumberField, Row, ScrubLabel, Section, SelectField } from '../../ui/fields';
import { previewEnvironmentValue, setEnvironmentValue } from '../viewport/sceneActions';

function EnvNum({ path, label, value, min, max, step = 0.01 }: { path: string; label: string; value: number; min?: number; max?: number; step?: number }) {
  return (
    <Row
      label={label}
      scrub={
        <ScrubLabel value={value} step={step} min={min} max={max} onPreview={(v) => previewEnvironmentValue(path, v)}>
          {label}
        </ScrubLabel>
      }
    >
      <NumberField label={label} value={value} min={min} max={max} step={step} onPreview={(v) => previewEnvironmentValue(path, v)} onCommit={(v) => setEnvironmentValue(path, v)} />
    </Row>
  );
}

const DEFAULT_FOG: NonNullable<Environment['fog']> = { color: '#101218', near: 8, far: 40, mode: 'linear', density: 0.05, heightFalloff: 0, heightBase: 0 };
const DEFAULT_BLOOM: NonNullable<Environment['bloom']> = { strength: 0.8, threshold: 0.8, radius: 0.4 };

export function SceneEnvironmentSection({ doc }: { doc: ProjectDocument }) {
  const env = doc.scene.environment;
  const fog = env.fog;
  const bloom = env.bloom ?? null;
  return (
    <Section title="Scene lighting & glow">
      <Row label="Background">
        <ColorField label="Scene background" value={env.background} onCommit={(v) => setEnvironmentValue('background', v)} />
      </Row>
      <EnvNum path="exposure" label="Exposure" value={env.exposure} min={0} max={8} />
      <Row label="Tone mapping">
        <SelectField
          label="Tone mapping"
          value={env.toneMapping === 'none' ? 'none' : 'aces'}
          options={[
            { value: 'aces', label: 'Filmic (ACES)' },
            { value: 'none', label: 'None' },
          ]}
          onCommit={(v) => setEnvironmentValue('toneMapping', v)}
        />
      </Row>

      <Row label="Fog">
        <CheckField label="Fog" value={!!fog} onCommit={(v) => setEnvironmentValue('fog', v ? { ...DEFAULT_FOG, color: env.background } : null)} />
      </Row>
      {fog && (
        <>
          <Row label="Fog colour">
            <ColorField label="Fog colour" value={fog.color} onCommit={(v) => setEnvironmentValue('fog.color', v)} />
          </Row>
          <Row label="Fog type">
            <SelectField
              label="Fog type"
              value={fog.mode === 'exp2' ? 'exp2' : 'linear'}
              options={[
                { value: 'linear', label: 'Distance (start → end)' },
                { value: 'exp2', label: 'Soft (density)' },
              ]}
              onCommit={(v) => setEnvironmentValue('fog', { ...fog, mode: v, density: fog.density ?? DEFAULT_FOG.density })}
            />
          </Row>
          {fog.mode === 'exp2' ? (
            <EnvNum path="fog.density" label="Density" value={fog.density ?? DEFAULT_FOG.density!} min={0} max={1} step={0.001} />
          ) : (
            <>
              <EnvNum path="fog.near" label="Fog start" value={fog.near} min={0} max={10000} step={0.1} />
              <EnvNum path="fog.far" label="Fog end" value={fog.far} min={0.01} max={10000} step={0.1} />
            </>
          )}
          <EnvNum path="fog.heightFalloff" label="Height fog" value={fog.heightFalloff ?? 0} min={0} max={10} step={0.01} />
          {(fog.heightFalloff ?? 0) > 0 && <EnvNum path="fog.heightBase" label="Fog floor (m)" value={fog.heightBase ?? 0} min={-1000} max={1000} step={0.05} />}
          <p className="pb-1 text-[11px] text-text-muted">Height fog: 0 = even fog; higher values keep the fog low, thinning above the fog floor.</p>
        </>
      )}

      <Row label="Glow">
        <CheckField label="Glow" value={!!bloom} onCommit={(v) => setEnvironmentValue('bloom', v ? { ...DEFAULT_BLOOM } : null)} />
      </Row>
      {bloom && (
        <>
          <EnvNum path="bloom.strength" label="Glow strength" value={bloom.strength} min={0} max={3} />
          <EnvNum path="bloom.threshold" label="Glow threshold" value={bloom.threshold} min={0} max={1} />
          <EnvNum path="bloom.radius" label="Glow size" value={bloom.radius} min={0} max={1} />
          <p className="pb-1 text-[11px] text-text-muted">Bright and emissive parts glow. Lower the threshold to make more of the scene glow.</p>
        </>
      )}
    </Section>
  );
}
