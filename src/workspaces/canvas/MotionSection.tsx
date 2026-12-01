/**
 * Inspector section for page-element motion (website/motion.ts): preset,
 * trigger (on load / on scroll), delay and duration. Animations play in
 * Preview and in the exported site; the editor canvas stays still.
 */
import type { WebElement } from '../../core/document/types';
import { NumberField, Row, Section, SelectField } from '../../ui/fields';
import { MOTION_LABELS, MOTION_PRESETS, elementMotion, isLoopPreset } from '../../website/motion';
import { previewElementProp, setElementProp } from './canvasActions';

export function MotionSection({ el }: { el: WebElement }) {
  const m = elementMotion(el);
  const presetOptions = [{ value: '', label: 'None' }, ...MOTION_PRESETS.map((p) => ({ value: p, label: MOTION_LABELS[p] }))];
  return (
    <Section title="Animation">
      <Row label="Effect">
        <SelectField label="Animation effect" value={m?.preset ?? ''} options={presetOptions} onCommit={(v) => setElementProp(el.id, 'motion', v)} />
      </Row>
      {m && (
        <>
          {!isLoopPreset(m.preset) && (
            <Row label="Start">
              <SelectField
                label="Animation start"
                value={m.trigger}
                options={[
                  { value: 'load', label: 'When the page loads' },
                  { value: 'scroll', label: 'When scrolled into view' },
                ]}
                onCommit={(v) => setElementProp(el.id, 'motionTrigger', v)}
              />
            </Row>
          )}
          <Row label="Delay (ms)">
            <NumberField label="Animation delay" value={m.delay} min={0} max={10000} step={10} integer onPreview={(v) => previewElementProp(el.id, 'motionDelay', v)} onCommit={(v) => setElementProp(el.id, 'motionDelay', v)} />
          </Row>
          <Row label="Duration (ms)">
            <NumberField label="Animation duration" value={m.duration} min={100} max={20000} step={10} integer onPreview={(v) => previewElementProp(el.id, 'motionDuration', v)} onCommit={(v) => setElementProp(el.id, 'motionDuration', v)} />
          </Row>
          <p className="text-[11px] text-text-muted">Plays in Preview and the exported site (not on the editing canvas). Visitors who prefer reduced motion see no animation.</p>
        </>
      )}
    </Section>
  );
}
