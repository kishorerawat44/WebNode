/**
 * App input snapshot: the Node Lab InputSnapshot plus what only NODEWEB
 * knows — 3D object picking, the timeline playhead, and base scene values.
 * The lab runtime passes `ctx.input` through unchanged, so app nodes read
 * these fields while lab nodes see a normal snapshot.
 */
import { createEmptyInput, type InputSnapshot } from './lab';

export interface AppInput extends InputSnapshot {
  readonly objects: {
    /** Objects clicked this frame (pointer pressed and released on them). */
    readonly clicked: readonly string[];
    /** Object under the pointer (null = none). */
    readonly hovered: string | null;
    /** Object the pointer was pressed on and is still held (drag). */
    readonly pressed: string | null;
  };
  readonly timeline: { readonly time: number; readonly duration: number; readonly playing: boolean };
  /** Base (document + timeline) value of a numeric object property. */
  readonly sample: (objectId: string, property: string) => number | undefined;
}

export function createAppInput(overrides: Partial<AppInput> = {}): AppInput {
  return {
    ...createEmptyInput(),
    objects: { clicked: [], hovered: null, pressed: null },
    timeline: { time: 0, duration: 0, playing: false },
    sample: () => undefined,
    ...overrides,
  };
}

/** Read the app fields of a context input (lab tests pass plain snapshots). */
export function appInputOf(input: InputSnapshot): AppInput {
  const a = input as Partial<AppInput>;
  return {
    ...input,
    objects: a.objects ?? { clicked: [], hovered: null, pressed: null },
    timeline: a.timeline ?? { time: 0, duration: 0, playing: false },
    sample: a.sample ?? (() => undefined),
  };
}
