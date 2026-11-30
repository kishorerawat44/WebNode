/**
 * Inline editors for node params and unconnected input values. All fields
 * carry `nodrag nowheel` so editing never drags the node or zooms the
 * canvas. Text and number fields commit on Enter / blur (one undo step);
 * sliders are a gesture (live preview, one undo step on release).
 */
import { useEffect, useState, type KeyboardEvent } from 'react';
import type { ParamSpec, ParamValue, PortType, Value } from '../../engine/lab';
import { useDocumentStore } from '../../core/store/documentStore';
import { previewParam, setParam } from './actions';
import { formatNumber } from './format';

const field =
  'nodrag nowheel min-w-0 rounded-control border border-border-base bg-canvas px-1.5 py-0.5 text-xs text-text-primary focus:border-accent focus:outline-none';

function blurOnEnter(event: KeyboardEvent<HTMLInputElement>) {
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
}

/** Number input that commits a parsed, clamped value on Enter / blur. */
export function NumberField({ value, onCommit, label, min, max, step, integer, className }: NumberFieldProps) {
  const [text, setText] = useState(formatNumber(value));
  useEffect(() => setText(formatNumber(value)), [value]);
  return (
    <input
      aria-label={label}
      className={`${field} w-full font-mono ${className ?? ''}`}
      inputMode="decimal"
      value={text}
      step={step}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={blurOnEnter}
      onBlur={(e) => {
        if (e.currentTarget.dataset.cancel) {
          delete e.currentTarget.dataset.cancel;
          setText(formatNumber(value));
          return;
        }
        let n = Number(text);
        if (!Number.isFinite(n) || text.trim() === '') {
          setText(formatNumber(value));
          return;
        }
        if (integer) n = Math.round(n);
        if (min !== undefined) n = Math.max(min, n);
        if (max !== undefined) n = Math.min(max, n);
        setText(formatNumber(n));
        if (n !== value) onCommit(n);
      }}
    />
  );
}

function TextField({ value, label, onCommit, maxLength }: { value: string; label: string; onCommit: (v: string) => void; maxLength?: number }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <input
      aria-label={label}
      className={`${field} w-full`}
      value={text}
      maxLength={maxLength}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={blurOnEnter}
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

/** Scene-object picker for the `object` param of app nodes. */
function ObjectPicker({ nodeId, value }: { nodeId: string; value: string }) {
  const objects = useDocumentStore((s) => s.document?.scene.objects);
  const list = objects ?? [];
  const missing = value !== '' && !list.some((o) => o.id === value);
  return (
    <select
      aria-label="Object"
      className={`${field} w-full ${missing ? 'border-danger' : ''}`}
      value={missing ? '__missing' : value}
      onChange={(e) => setParam(nodeId, 'object', e.target.value)}
    >
      <option value="">— pick an object —</option>
      {missing && <option value="__missing">Missing object ({value})</option>}
      {list.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name} · {o.kind}
        </option>
      ))}
    </select>
  );
}

interface ParamFieldProps {
  nodeId: string;
  spec: ParamSpec;
  value: ParamValue | undefined;
}

export function ParamField({ nodeId, spec, value }: ParamFieldProps) {
  const beginEdit = useDocumentStore((s) => s.beginEdit);
  const commitEdit = useDocumentStore((s) => s.commitEdit);
  const label = spec.label;
  let control;
  switch (spec.control) {
    case 'number':
      control = (
        <NumberField
          label={label}
          value={typeof value === 'number' ? value : spec.default}
          min={spec.min}
          max={spec.max}
          step={spec.step}
          integer={spec.integer}
          onCommit={(v) => setParam(nodeId, spec.id, v)}
        />
      );
      break;
    case 'slider': {
      const v = typeof value === 'number' ? value : spec.default;
      control = (
        <div className="flex min-w-0 items-center gap-1">
          <input
            type="range"
            aria-label={label}
            className="nodrag nowheel min-w-0 flex-1 accent-accent"
            min={spec.min ?? 0}
            max={spec.max ?? 1}
            step={spec.step ?? 0.01}
            value={v}
            onPointerDown={() => beginEdit(`Change ${label}`)}
            onPointerUp={() => commitEdit()}
            onKeyUp={() => commitEdit()}
            onChange={(e) => previewParam(nodeId, spec.id, Number(e.target.value))}
          />
          <NumberField
            className="w-14 flex-none"
            label={`${label} value`}
            value={v}
            min={spec.min}
            max={spec.max}
            integer={spec.integer}
            onCommit={(n) => setParam(nodeId, spec.id, n)}
          />
        </div>
      );
      break;
    }
    case 'toggle':
      control = (
        <input
          type="checkbox"
          aria-label={label}
          className="nodrag size-3.5 accent-accent"
          checked={typeof value === 'boolean' ? value : spec.default}
          onChange={(e) => setParam(nodeId, spec.id, e.target.checked)}
        />
      );
      break;
    case 'select':
      control = (
        <select
          aria-label={label}
          className={`${field} w-full`}
          value={String(value ?? spec.default)}
          onChange={(e) => {
            const opt = spec.options.find((o) => String(o.value) === e.target.value);
            if (opt) setParam(nodeId, spec.id, opt.value);
          }}
        >
          {spec.options.map((o) => (
            <option key={String(o.value)} value={String(o.value)}>
              {o.label}
            </option>
          ))}
        </select>
      );
      break;
    case 'color':
      control = (
        <input
          type="color"
          aria-label={label}
          className="nodrag h-5 w-full cursor-pointer rounded-control border border-border-base bg-canvas"
          value={(typeof value === 'string' ? value : spec.default).slice(0, 7)}
          onChange={(e) => setParam(nodeId, spec.id, e.target.value)}
        />
      );
      break;
    case 'text':
      control =
        spec.id === 'object' ? (
          <ObjectPicker nodeId={nodeId} value={typeof value === 'string' ? value : ''} />
        ) : (
          <TextField
            label={label}
            value={typeof value === 'string' ? value : spec.default}
            maxLength={spec.maxLength}
            onCommit={(v) => setParam(nodeId, spec.id, v)}
          />
        );
      break;
  }
  return (
    <label className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-1.5" title={spec.description}>
      <span className="truncate text-[11px] text-text-secondary">{label}</span>
      {control}
    </label>
  );
}

const SIZE: Partial<Record<PortType, number>> = { vec2: 2, vec3: 3, vec4: 4 };

/** Inline value editor for an unconnected input (stored in params[portId]). */
export function InlineInput({ nodeId, portId, label, type, value }: { nodeId: string; portId: string; label: string; type: PortType; value: Value | undefined }) {
  if (type === 'trigger') return null;
  if (type === 'bool') {
    return (
      <input
        type="checkbox"
        aria-label={label}
        className="nodrag size-3.5 accent-accent"
        checked={value === true}
        onChange={(e) => setParam(nodeId, portId, e.target.checked)}
      />
    );
  }
  if (type === 'float') {
    return <NumberField label={label} value={typeof value === 'number' ? value : 0} onCommit={(v) => setParam(nodeId, portId, v)} className="w-16" />;
  }
  const n = SIZE[type] ?? 3;
  const arr = Array.isArray(value) ? value : Array.from({ length: n }, () => (typeof value === 'number' ? value : 0));
  return (
    <div className="flex gap-0.5">
      {arr.slice(0, n).map((c, i) => (
        <NumberField
          key={i}
          label={`${label} ${'xyzw'[i]}`}
          value={c}
          className="w-10 px-1"
          onCommit={(v) => {
            const next = [...arr.slice(0, n)];
            next[i] = v;
            setParam(nodeId, portId, next);
          }}
        />
      ))}
    </div>
  );
}
