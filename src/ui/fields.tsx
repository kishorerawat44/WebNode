/**
 * Inspector form fields. Text/number fields commit on Enter or blur (one
 * undo step); Escape reverts. Number fields can also be scrubbed by
 * dragging the label (a gesture: live preview, one undo step).
 */
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useDocumentStore } from '../core/store/documentStore';
import { cn } from './cn';

export const fieldClass =
  'min-w-0 rounded-control border border-border-base bg-canvas px-1.5 py-0.5 text-xs text-text-primary focus:border-accent focus:outline-none';

export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  const abs = Math.abs(n);
  if (abs !== 0 && (abs >= 1e5 || abs < 1e-3)) return n.toExponential(2);
  return String(Math.round(n * 1000) / 1000);
}

function commitKeys(event: KeyboardEvent<HTMLInputElement>) {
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
}

export function clampNumber(n: number, min?: number, max?: number, integer?: boolean): number {
  let v = integer ? Math.round(n) : n;
  if (min !== undefined) v = Math.max(min, v);
  if (max !== undefined) v = Math.min(max, v);
  return v;
}

/** Number input: parses, clamps and commits on Enter / blur. */
export function NumberField({ value, onCommit, label, min, max, step, integer, className, disabled }: NumberFieldProps) {
  const [text, setText] = useState(formatNumber(value));
  useEffect(() => setText(formatNumber(value)), [value]);
  return (
    <input
      aria-label={label}
      className={cn(fieldClass, 'nodrag nowheel w-full font-mono', className)}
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
  const start = useRef<{ x: number; v: number } | null>(null);
  return (
    <span
      className="cursor-ew-resize select-none truncate text-[11px] text-text-secondary"
      title="Drag to change"
      onPointerDown={(e) => {
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        start.current = { x: e.clientX, v: value };
        useDocumentStore.getState().beginEdit('Scrub value');
      }}
      onPointerMove={(e) => {
        if (!start.current) return;
        const dx = e.clientX - start.current.x;
        onPreview(clampNumber(start.current.v + dx * step * (e.shiftKey ? 10 : 1), min, max, integer));
      }}
      onPointerUp={() => {
        start.current = null;
        useDocumentStore.getState().commitEdit();
      }}
    >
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
