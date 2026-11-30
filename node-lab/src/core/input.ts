/**
 * Input snapshot helpers. The snapshot is the boundary between the
 * input-capture adapter (`src/runtime/inputCapture.ts`, DOM) and input nodes
 * (pure). Tests build snapshots directly with `createInput`.
 */
import type { InputSnapshot, PointerButton } from './types.ts';

export function createEmptyInput(): InputSnapshot {
  return {
    pointer: { x: 0, y: 0, inside: false, down: { primary: false, secondary: false, middle: false } },
    clicks: [],
    surface: { width: 0, height: 0, pixelRatio: 1 },
    scroll: { top: 0, scrollHeight: 0, clientHeight: 0 },
    keys: { down: [], pressed: [], released: [] },
  };
}

export interface InputOverrides {
  pointer?: Partial<Omit<InputSnapshot['pointer'], 'down'>> & { down?: Partial<Record<PointerButton, boolean>> };
  clicks?: readonly PointerButton[];
  surface?: Partial<InputSnapshot['surface']>;
  scroll?: Partial<InputSnapshot['scroll']>;
  keys?: Partial<InputSnapshot['keys']>;
}

export function createInput(overrides: InputOverrides = {}): InputSnapshot {
  const base = createEmptyInput();
  return {
    pointer: {
      ...base.pointer,
      ...overrides.pointer,
      down: { ...base.pointer.down, ...overrides.pointer?.down },
    },
    clicks: overrides.clicks ?? base.clicks,
    surface: { ...base.surface, ...overrides.surface },
    scroll: { ...base.scroll, ...overrides.scroll },
    keys: { ...base.keys, ...overrides.keys },
  };
}
