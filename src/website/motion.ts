/**
 * Page-element motion (entrance and loop animations) for Preview and
 * export. Stored as plain element props — no schema change:
 *
 *   motion          one of MOTION_PRESETS ('' / missing = none)
 *   motionTrigger   'load' (default) | 'scroll'  (entrance presets only)
 *   motionDelay     ms, 0–10000 (default 0)
 *   motionDuration  ms, 100–20000 (default per preset)
 *
 * Output is pure CSS (no script, CSP-safe): `@keyframes` + one rule per
 * animated element. Scroll-triggered entrances use CSS scroll-driven
 * animations (`animation-timeline: view()`) where supported (Chromium /
 * WebView2, Safari 26+); other browsers play the entrance on load.
 * Everything sits inside `prefers-reduced-motion: no-preference`, so users
 * who ask for reduced motion see the final state immediately.
 *
 * The editor canvas does not animate (editing stays stable); Preview and
 * the exported site do.
 */
import type { WebElement } from '../core/document/types';

export const ENTRANCE_PRESETS = ['fade-in', 'fade-up', 'fade-down', 'slide-left', 'slide-right', 'zoom-in', 'blur-in'] as const;
export const LOOP_PRESETS = ['float', 'pulse', 'sway'] as const;
export const MOTION_PRESETS = [...ENTRANCE_PRESETS, ...LOOP_PRESETS] as const;
export type MotionPreset = (typeof MOTION_PRESETS)[number];
export const MOTION_TRIGGERS = ['load', 'scroll'] as const;
export type MotionTrigger = (typeof MOTION_TRIGGERS)[number];

export const MOTION_LABELS: Record<MotionPreset, string> = {
  'fade-in': 'Fade in',
  'fade-up': 'Fade up',
  'fade-down': 'Fade down',
  'slide-left': 'Slide in from right',
  'slide-right': 'Slide in from left',
  'zoom-in': 'Zoom in',
  'blur-in': 'Blur in',
  float: 'Float (loop)',
  pulse: 'Pulse (loop)',
  sway: 'Sway (loop)',
};

const KEYFRAMES: Record<MotionPreset, string> = {
  'fade-in': 'from{opacity:0}to{opacity:1}',
  'fade-up': 'from{opacity:0;transform:translateY(40px)}to{opacity:1;transform:none}',
  'fade-down': 'from{opacity:0;transform:translateY(-40px)}to{opacity:1;transform:none}',
  'slide-left': 'from{opacity:0;transform:translateX(60px)}to{opacity:1;transform:none}',
  'slide-right': 'from{opacity:0;transform:translateX(-60px)}to{opacity:1;transform:none}',
  'zoom-in': 'from{opacity:0;transform:scale(.85)}to{opacity:1;transform:none}',
  'blur-in': 'from{opacity:0;filter:blur(12px)}to{opacity:1;filter:none}',
  float: '0%,100%{transform:translateY(0)}50%{transform:translateY(-12px)}',
  pulse: '0%,100%{transform:scale(1)}50%{transform:scale(1.05)}',
  sway: '0%,100%{transform:rotate(-2deg)}50%{transform:rotate(2deg)}',
};

const DEFAULT_DURATION: Record<MotionPreset, number> = {
  'fade-in': 800,
  'fade-up': 800,
  'fade-down': 800,
  'slide-left': 900,
  'slide-right': 900,
  'zoom-in': 800,
  'blur-in': 900,
  float: 4000,
  pulse: 2400,
  sway: 3000,
};

export interface ElementMotion {
  preset: MotionPreset;
  trigger: MotionTrigger;
  delay: number;
  duration: number;
}

export function isMotionPreset(v: unknown): v is MotionPreset {
  return typeof v === 'string' && (MOTION_PRESETS as readonly string[]).includes(v);
}

export function isLoopPreset(p: MotionPreset): boolean {
  return (LOOP_PRESETS as readonly string[]).includes(p);
}

function clampMs(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? Math.round(Math.min(max, Math.max(min, n))) : fallback;
}

/** The element's motion, or null when it has none (invalid values are ignored). */
export function elementMotion(el: Pick<WebElement, 'props'>): ElementMotion | null {
  const preset = el.props.motion;
  if (!isMotionPreset(preset)) return null;
  const trigger: MotionTrigger = el.props.motionTrigger === 'scroll' && !isLoopPreset(preset) ? 'scroll' : 'load';
  return {
    preset,
    trigger,
    delay: clampMs(el.props.motionDelay, 0, 10_000, 0),
    duration: clampMs(el.props.motionDuration, 100, 20_000, DEFAULT_DURATION[preset]),
  };
}

/**
 * Motion CSS for the given elements (`selector` maps an element to its CSS
 * selector). Returns '' when nothing is animated.
 */
export function buildMotionCss(elements: readonly WebElement[], selector: (el: WebElement) => string): string {
  const rules: string[] = [];
  const scroll: string[] = [];
  const used = new Set<MotionPreset>();
  for (const el of elements) {
    const m = elementMotion(el);
    if (!m) continue;
    used.add(m.preset);
    const sel = selector(el);
    if (isLoopPreset(m.preset)) {
      rules.push(`${sel}{animation:nw-${m.preset} ${m.duration}ms ease-in-out ${m.delay}ms infinite}`);
    } else {
      rules.push(`${sel}{animation:nw-${m.preset} ${m.duration}ms cubic-bezier(.2,.7,.2,1) ${m.delay}ms both}`);
      if (m.trigger === 'scroll') scroll.push(`${sel}{animation-delay:0s;animation-timeline:view();animation-range:entry 0% cover 30%}`);
    }
  }
  if (!rules.length) return '';
  const frames = MOTION_PRESETS.filter((p) => used.has(p)).map((p) => `@keyframes nw-${p}{${KEYFRAMES[p]}}`);
  const supports = scroll.length ? `@supports (animation-timeline:view()){${scroll.join('')}}` : '';
  return `@media (prefers-reduced-motion:no-preference){${frames.join('')}${rules.join('')}${supports}}`;
}
