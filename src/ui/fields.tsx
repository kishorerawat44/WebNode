/**
 * Inspector form fields. Text/number fields commit on Enter or blur (one
 * undo step); Escape reverts. Number fields can also be scrubbed by
 * click-and-drag on the label or on the field itself (a gesture: live
 * preview, one undo step; see scrub.ts).
 */
import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from './cn';
import { useScrub } from './scrub';

export const fieldClass =
  'min-w-0 rounded-control border border-border-base bg-canvas px-1.5 py-0.5 text-xs text-text-primary focus:border-accent focus:outline-none';

export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  const abs = Math.abs(n);
  if (abs !== 0 && (abs >= 1e5 || abs < 1e-3)) return n.toExponential(2);
  return String(Math.round(n * 1000) / 1000);
}

export function commitKeys(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key === 'Enter') event.currentTarget.blur();
  if (event.key === 'Escape') {
    event.currentTarget.dataset.cancel = '1';
    event.currentTarget.blur();
  }
  event.stopPropagation();
}

interface NumberFieldProps {
  value: number;
  onCommit: (value: number) => void;
  label: string;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  className?: string;
  disabled?: boolean;
  /** Enables click-and-drag on the field: live value while dragging (`step` per pixel, default 0.01). */
  onPreview?: (value: number) => void;
}

export function clampNumber(n: number, min?: number, max?: number, integer?: boolean): number {
  let v = integer ? Math.round(n) : n;
  if (min !== undefined) v = Math.max(min, v);
  if (max !== undefined) v = Math.min(max, v);
  return v;
}

/** Number input: parses, clamps and commits on Enter / blur. */
export function NumberField({ value, onCommit, label, min, max, step, integer, className, disabled, onPreview }: NumberFieldProps) {
  const [text, setText] = useState(formatNumber(value));
  useEffect(() => setText(formatNumber(value)), [value]);
  const scrub = useScrub({ value, step: step ?? 0.01, min, max, integer, onPreview: onPreview ?? (() => {}), label: `Change ${label}`, disabled: disabled || !onPreview, focusOnClick: true });
  return (
    <input
      aria-label={label}
      title={onPreview ? 'Drag left or right to change (Shift: faster, Alt: finer), or click to type' : undefined}
      {...(onPreview ? scrub : {})}
      className={cn(fieldClass, 'nodrag nowheel w-full font-mono', onPreview && 'cursor-ew-resize focus:cursor-text', className)}
      inputMode="decimal"
      value={text}
      step={step}
      disabled={disabled}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={commitKeys}
      onBlur={(e) => {
        if (e.currentTarget.dataset.cancel) {
          delete e.currentTarget.dataset.cancel;
          setText(formatNumber(value));
          return;
        }
        const n = Number(text);
        if (!Number.isFinite(n) || text.trim() === '') {
          setText(formatNumber(value));
          return;
        }
        const v = clampNumber(n, min, max, integer);
        setText(formatNumber(v));
        if (v !== value) onCommit(v);
      }}
    />
  );
}

/** A label that scrubs a number when dragged horizontally. */
export function ScrubLabel({
  children,
  value,
  step = 0.01,
  min,
  max,
  integer,
  onPreview,
}: {
  children: ReactNode;
  value: number;
  step?: number;
  min?: number;
  max?: number;
  integer?: boolean;
  onPreview: (v: number) => void;
}) {
  const scrub = useScrub({ value, step, min, max, integer, onPreview });
  return (
    <span className="cursor-ew-resize select-none truncate text-[11px] text-text-secondary" title="Drag to change" {...scrub}>
      {children}
    </span>
  );
}

export function TextField({ value, label, onCommit, maxLength, className }: { value: string; label: string; onCommit: (v: string) => void; maxLength?: number; className?: string }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <input
      aria-label={label}
      className={cn(fieldClass, 'nodrag w-full', className)}
      value={text}
      maxLength={maxLength}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={commitKeys}
      onBlur={(e) => {
        if (e.currentTarget.dataset.cancel) {
          delete e.currentTarget.dataset.cancel;
          setText(value);
          return;
        }
        if (text !== value) onCommit(text);
      }}
    />
  );
}

export function ColorField({ value, label, onCommit }: { value: string; label: string; onCommit: (v: string) => void }) {
  return (
    <div className="flex items-center gap-1.5">
      <input
        type="color"
        aria-label={label}
        className="h-5 w-8 cursor-pointer rounded-control border border-border-base bg-canvas"
        value={value.slice(0, 7)}
        onChange={(e) => onCommit(e.target.value)}
      />
      <span className="font-mono text-[11px] text-text-muted">{value}</span>
    </div>
  );
}

export function SelectField<T extends string>({ value, label, options, onCommit }: { value: T; label: string; options: readonly { value: T; label: string }[]; onCommit: (v: T) => void }) {
  return (
    <select aria-label={label} className={cn(fieldClass, 'w-full')} value={value} onChange={(e) => onCommit(e.target.value as T)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function CheckField({ value, label, onCommit }: { value: boolean; label: string; onCommit: (v: boolean) => void }) {
  return (
    <input type="checkbox" aria-label={label} className="size-3.5 accent-accent" checked={value} onChange={(e) => onCommit(e.target.checked)} />
  );
}

/** Label + control row. */
export function Row({ label, children, scrub }: { label: string; children: ReactNode; scrub?: ReactNode }) {
  return (
    <div className="grid grid-cols-[88px_minmax(0,1fr)] items-center gap-2 py-0.5">
      {scrub ?? <span className="truncate text-[11px] text-text-secondary">{label}</span>}
      {children}
    </div>
  );
}

export function Section({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="border-b border-border-base px-3 py-2">
      <div className="mb-1 flex items-center justify-between">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">{title}</h3>
        {actions}
      </div>
      {children}
    </section>
  );
}
