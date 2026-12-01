/**
 * Style inspector inputs for website elements. Single-number values
 * ("24px", "1.5") can be dragged left/right on the label or the field
 * (one undo step per drag; click without dragging types), and padding /
 * margin are edited as Top / Right / Bottom / Left boxes that write the
 * shorthand back. Non-numeric values (auto, gradients, shadows) stay text.
 */
import { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { BreakpointKey, WebElement } from '../../core/document/types';
import { cn } from '../../ui/cn';
import { commitKeys, Row, ScrubLabel } from '../../ui/fields';
import { useScrub } from '../../ui/scrub';
import { resolveStyle, styleSource, type StyleKey } from '../../website/styleKeys';
import { BOX_SIDE_LABELS, cssScrub, formatBox, formatCssNumber, parseBox, type BoxSides } from '../../website/cssNumber';
import { previewStyle, setStyle } from './canvasActions';

export type StyleControl = { key: StyleKey; label: string; options?: readonly string[]; placeholder?: string };

const SCRUB_TITLE = 'Drag left or right to change (Shift: faster, Alt: finer), or click to type';
const inputClass = 'min-w-0 flex-1 rounded-control border border-border-base bg-canvas px-1.5 py-0.5 text-xs';

/**
 * A CSS text input. When `scrubKey` says the current value is a single
 * number, dragging the field scrubs it through `onPreview`; a focused field
 * is a normal text box. Commits on Enter / blur, Escape reverts.
 */
function CssValueInput({
  label,
  value,
  scrubKey,
  placeholder,
  muted,
  onPreview,
  onCommit,
  className,
}: {
  label: string;
  value: string;
  scrubKey: StyleKey;
  placeholder?: string;
  muted: boolean;
  onPreview: (css: string) => void;
  /** Return false to reject (the field reverts). */
  onCommit: (css: string) => boolean;
  className?: string;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const spec = cssScrub(scrubKey, value);
  const scrub = useScrub({
    value: spec?.start ?? 0,
    step: spec?.step ?? 1,
    min: spec?.min,
    max: spec?.max,
    onPreview: (n) => spec && onPreview(formatCssNumber(n, spec.unit)),
    label: `Change ${label}`,
    disabled: !spec,
    focusOnClick: true,
  });
  return (
    <input
      aria-label={label}
      title={spec ? SCRUB_TITLE : undefined}
      placeholder={placeholder}
      maxLength={200}
      value={text}
      {...(spec ? scrub : {})}
      className={cn(inputClass, muted ? 'text-text-muted' : 'text-text-primary', spec && 'cursor-ew-resize focus:cursor-text', className)}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={commitKeys}
      onBlur={(e) => {
        if (e.currentTarget.dataset.cancel) {
          delete e.currentTarget.dataset.cancel;
          setText(value);
          return;
        }
        const v = text.trim();
        if (v === value) return;
        if (!onCommit(v)) setText(value);
      }}
    />
  );
}

function ResetButton({ show, label, onReset }: { show: boolean; label: string; onReset: () => void }) {
  return show ? (
    <button type="button" aria-label={`Reset ${label} to inherited`} title="Reset to inherited value" className="text-text-muted hover:text-text-primary" onClick={onReset}>
      <RotateCcw size={11} />
    </button>
  ) : (
    <span className="w-[11px]" />
  );
}

/** Label that scrubs a single-number style value (plain label otherwise). */
function StyleLabel({ text, styleKey, value, onPreview }: { text: string; styleKey: StyleKey; value: string; onPreview: (css: string) => void }) {
  const spec = cssScrub(styleKey, value);
  if (!spec) return <span className="truncate text-[11px] text-text-secondary">{text}</span>;
  return (
    <ScrubLabel value={spec.start} step={spec.step} min={spec.min} max={spec.max} onPreview={(n) => onPreview(formatCssNumber(n, spec.unit))}>
      {text}
    </ScrubLabel>
  );
}

function styleState(el: WebElement, key: StyleKey, bp: BreakpointKey) {
  const value = resolveStyle(el, bp)[key] ?? '';
  const source = styleSource(el, key, bp);
  const own = source === bp;
  return { value, own, inherited: source !== null && !own };
}

export function StyleRow({ el, c, bp }: { el: WebElement; c: StyleControl; bp: BreakpointKey }) {
  const { value, own, inherited } = styleState(el, c.key, bp);
  if ((c.key === 'padding' || c.key === 'margin') && parseBox(value)) return <BoxStyleRow el={el} c={c} bp={bp} />;
  const preview = (css: string) => previewStyle(el.id, c.key, css, bp);
  return (
    <Row label={c.label} scrub={c.options ? undefined : <StyleLabel text={c.label} styleKey={c.key} value={value} onPreview={preview} />}>
      <div className="flex min-w-0 flex-1 items-center gap-1">
        {c.options ? (
          <select
            aria-label={c.label}
            className={`min-w-0 flex-1 rounded-control border border-border-base bg-canvas px-1 py-0.5 text-xs ${inherited ? 'text-text-muted' : 'text-text-primary'}`}
            value={value}
            onChange={(e) => setStyle(el.id, c.key, e.target.value || undefined, bp)}
          >
            <option value="">—</option>
            {c.options.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        ) : (
          <CssValueInput
            key={`${el.id}-${c.key}-${bp}`}
            label={c.label}
            value={value}
            scrubKey={c.key}
            placeholder={c.placeholder}
            muted={inherited}
            onPreview={preview}
            onCommit={(v) => setStyle(el.id, c.key, v || undefined, bp)}
          />
        )}
        <ResetButton show={own && bp !== 'desktop'} label={c.label} onReset={() => setStyle(el.id, c.key, undefined, bp)} />
      </div>
    </Row>
  );
}

/**
 * Padding / margin as four side boxes. Editing a side writes the whole
 * shorthand at the active breakpoint (built from the inherited value), so
 * desktop → tablet → mobile inheritance keeps working.
 */
function BoxStyleRow({ el, c, bp }: { el: WebElement; c: StyleControl; bp: BreakpointKey }) {
  const { value, own, inherited } = styleState(el, c.key, bp);
  const sides = parseBox(value) ?? ['', '', '', ''];
  const withSide = (i: number, css: string): string => {
    const next = [...sides] as BoxSides;
    next[i] = css;
    return formatBox(next);
  };
  return (
    <div className="py-0.5" role="group" aria-label={c.label}>
      <div className="mb-0.5 flex items-center justify-between">
        <span className="text-[11px] text-text-secondary">{c.label}</span>
        <ResetButton show={own && bp !== 'desktop'} label={c.label} onReset={() => setStyle(el.id, c.key, undefined, bp)} />
      </div>
      <div className="grid grid-cols-4 gap-1">
        {BOX_SIDE_LABELS.map((side, i) => {
          const name = `${c.label} ${side.toLowerCase()}`;
          const preview = (css: string) => previewStyle(el.id, c.key, withSide(i, css), bp);
          return (
            <div key={side} className="flex min-w-0 flex-col gap-0.5">
              <StyleLabel text={side} styleKey={c.key} value={sides[i]} onPreview={preview} />
              <CssValueInput
                key={`${el.id}-${c.key}-${bp}-${i}`}
                label={name}
                value={sides[i]}
                scrubKey={c.key}
                placeholder="0"
                muted={inherited}
                className="w-full px-1"
                onPreview={preview}
                onCommit={(v) => setStyle(el.id, c.key, withSide(i, v) || undefined, bp)}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
