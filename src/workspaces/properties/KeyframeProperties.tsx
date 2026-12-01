/** Inspector for selected keyframes: time, value and easing. */
import type { Interpolation, ProjectDocument } from '../../core/document/types';
import { INTERPOLATIONS } from '../../core/document/types';
import { keyframeLocation } from '../../core/animation/trackOps';
import { findObject } from '../../core/document/queries';
import { propertyDef } from '../../runtime/properties';
import { EASING_LABELS } from '../../runtime/timeline';
import { NumberField, Row, Section, SelectField } from '../../ui/fields';
import { previewKeyValue, setKeyTime, setKeyValue, setKeysInterpolation } from '../timeline/timelineActions';

export function KeyframeProperties({ doc, ids }: { doc: ProjectDocument; ids: string[] }) {
  const locs = ids.map((id) => keyframeLocation(doc, id)).filter((l) => l !== undefined);
  if (!locs.length) return null;
  const first = locs[0];
  const target = findObject(doc, first.track.targetId);
  const same = locs.every((l) => l.key.interpolation === first.key.interpolation);
  return (
    <div data-testid="keyframe-properties">
      <Section title={locs.length > 1 ? `${locs.length} keyframes` : 'Keyframe'}>
        <Row label="Track">
          <span className="truncate text-xs text-text-primary">
            {target?.name ?? 'Missing object'} · {propertyDef(first.track.property)?.label ?? first.track.property}
          </span>
        </Row>
        {locs.length === 1 && (
          <>
            <Row label="Time (s)">
              <NumberField label="Keyframe time" value={first.key.time} min={0} max={doc.animations.duration} onCommit={(v) => setKeyTime(first.key.id, v)} />
            </Row>
            <Row label="Value">
              <NumberField label="Keyframe value" value={first.key.value} onPreview={(v) => previewKeyValue(first.key.id, v)} onCommit={(v) => setKeyValue(first.key.id, v)} />
            </Row>
          </>
        )}
        <Row label="Easing">
          <SelectField<Interpolation | ''>
            label="Easing"
            value={same ? first.key.interpolation : ''}
            options={[...(same ? [] : [{ value: '' as const, label: 'Mixed' }]), ...INTERPOLATIONS.map((i) => ({ value: i, label: EASING_LABELS[i] }))]}
            onCommit={(v) => v && setKeysInterpolation(ids, v)}
          />
        </Row>
        <p className="mt-1 text-[11px] text-text-muted">Easing applies from this keyframe to the next one.</p>
      </Section>
    </div>
  );
}
