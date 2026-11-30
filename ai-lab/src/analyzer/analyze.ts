/**
 * Prompt Analyzer — turns a natural-language request into a structured,
 * deterministic Intent. No AI is involved: this is plain keyword and number
 * extraction, so the same prompt always gives the same intent. The intent
 * drives catalog retrieval and graph planning, and is sent to the provider
 * as context.
 */

export type Concept =
  | 'mouse'
  | 'parallax'
  | 'follow'
  | 'scroll'
  | 'click'
  | 'proximity'
  | 'color'
  | 'condition'
  | 'smooth'
  | 'random'
  | 'opacity'
  | 'animation'
  | 'loop'
  | 'easing'
  | 'keyboard'
  | 'time'
  | 'viewport'
  | 'trigger'
  | 'value'
  | 'rotation'
  | 'scale'
  | 'position';

export interface UnsupportedFeature {
  readonly term: string;
  readonly feature: string;
  readonly reason: string;
}

export interface Intent {
  /** The prompt, trimmed and with control characters removed. */
  readonly prompt: string;
  /** Detected concepts, in a stable order. */
  readonly concepts: readonly Concept[];
  readonly amount: 'subtle' | 'normal' | 'strong';
  readonly speed: 'slow' | 'normal' | 'fast';
  /** Axes mentioned for movement; empty = not specified. */
  readonly axes: readonly ('x' | 'y')[];
  readonly durationSeconds?: number;
  /** Fraction 0..1 (from "50%", "half", "0.3"). */
  readonly threshold?: number;
  /** "between A and B" / "from A to B". */
  readonly range?: readonly [number, number];
  /** KeyboardEvent.code, e.g. "Space", "KeyW". */
  readonly key?: string;
  /** Colours mentioned, as sRGB hex. */
  readonly colors: readonly string[];
  /** Comparison wording: "above"/"below"/… */
  readonly comparison?: 'greater' | 'greaterEqual' | 'less' | 'lessEqual' | 'equal';
  /** Click/key edge: press (default) or release. */
  readonly edge?: 'rising' | 'falling';
  /** Features the request needs that the catalog does not have (yet). */
  readonly unsupported: readonly UnsupportedFeature[];
}

export const MAX_PROMPT_LENGTH = 2000;

const CONCEPT_TERMS: readonly (readonly [Concept, RegExp])[] = [
  ['mouse', /\b(mouse|cursor|pointer)\b/],
  ['parallax', /\bparallax\b/],
  ['follow', /\b(follows?|following|track(s|ing)?|chases?)\b/],
  ['scroll', /\b(scroll(s|ing|ed)?|scrollbar)\b/],
  ['click', /\b(click(s|ed|ing)?|taps?|press(es|ed)? the mouse)\b/],
  ['proximity', /\b(proximity|distance|near(er|by)?|close(r)? to|closeness|far(ther)? from|hover glow)\b/],
  ['color', /\b(colou?rs?|tint|hue)\b/],
  ['condition', /\b(if|when(ever)?|condition(al)?|compare|threshold|otherwise|else|above|below|greater|less than)\b/],
  ['smooth', /\b(smooth(ly|ed|ing)?|eases? (in|to|towards)|ease|soft(ly)?|glides?|gentl[ey]|inertia|lag|damp(ing|ed)?)\b/],
  ['random', /\b(random(ly|ize|ise)?|shuffle|surprise|chance)\b/],
  ['opacity', /\b(opacity|fade(s|d)?|transparen(t|cy)|alpha|visible|visibility)\b/],
  ['animation', /\b(animat(e|ed|es|ion|ing)|progress)\b/],
  ['loop', /\b(loop(s|ing|ed)?|repeat(s|ing)?|cycl(e|es|ing)|ping[- ]?pong|back and forth|oscillat(e|es|ing)|puls(e|es|ing))\b/],
  ['easing', /\b(eas(e|ing)[- ]?(in|out|in-?out)?|easing)\b/],
  ['keyboard', /\b(key(board)?|keys|space ?bar|keypress|hotkey)\b/],
  ['time', /\b(time|seconds?|over time|clock|continuous(ly)?|constantly|every \d)\b/],
  ['viewport', /\b(viewport|screen size|window size|aspect ratio|resize|mobile|responsive)\b/],
  ['trigger', /\b(trigger(s|ed)?|fires?|once|each time|every time|on (press|release))\b/],
  ['rotation', /\b(rotat(e|es|ion|ing)|spin(s|ning)?|tilt(s|ed|ing)?|turn(s|ing)?)\b/],
  ['scale', /\b(scal(e|es|ing)|size|grow(s|ing)?|shrink(s|ing)?|zoom)\b/],
  ['position', /\b(position|move(s|ment)?|moving|offset|shift(s)?|translate)\b/],
  ['value', /\b(number|value|amount)\b/],
];

/** Features the Node Lab marks BLOCKED / NOT STARTED (node-lab/NODE_INVENTORY.md). */
const UNSUPPORTED_TERMS: readonly (readonly [RegExp, string, string])[] = [
  [/\bparticles?\b/, 'Particles', 'Particles is BLOCKED in the Node Lab (wave 5, Phases 14–16).'],
  [/\b(ripples?)\b/, 'Ripple', 'Ripple is BLOCKED (wave 5 effect framework).'],
  [/\b(dissolves?)\b/, 'Dissolve', 'Dissolve is BLOCKED (wave 5 effect framework).'],
  [/\b(glow(s|ing)?|bloom)\b/, 'Glow', 'Glow is BLOCKED (wave 5; renderer decision ND-7). A colour Blend can approximate a colour change only.'],
  [/\bblur(s|red)?\b/, 'Blur', 'Blur is BLOCKED (wave 5; renderer decision ND-7).'],
  [/\b(noise|perlin|simplex)\b/, 'Noise', 'Noise is BLOCKED (wave 5). Random gives one value per trigger instead.'],
  [/\b(distort(ion|s)?|displac(e|ement))\b/, 'Distortion', 'Distortion/Displacement are BLOCKED (wave 5).'],
  [/\b(morph(s|ing)?|liquid|flow ?field|trails?)\b/, 'Effects', 'Morph, Liquid, Flow Field and Trail are not available (wave 5).'],
  [/\b(cameras?)\b/, 'Camera', 'Camera and Camera Output are BLOCKED (wave 4, needs the 3D viewport).'],
  [/\b(materials?|shaders?|textures?)\b/, 'Material', 'Material nodes are BLOCKED (wave 4).'],
  [/\b(lights?|lighting|shadows?)\b/, 'Light', 'Light is BLOCKED (wave 4).'],
  [/\b(3d model|glb|gltf|mesh(es)?|3d objects?)\b/, '3D Object', '3D Object/Model nodes and outputs are BLOCKED (wave 4). The graph can compute the values, but not bind them yet.'],
  [/\b(timeline|keyframes?)\b/, 'Timeline', 'Timeline and Keyframe are BLOCKED (wave 3, needs TD-002).'],
  [/\b(delay(ed)?|sequence)\b/, 'Delay/Sequence', 'Delay and Sequence are deferred in the catalog.'],
  [/\b(hover(s|ed|ing)?)\b(?! glow)/, 'Mouse Hover', 'Mouse Hover is BLOCKED until hover targets exist (Phases 10/17). Mouse Position + Distance can approximate proximity.'],
  [/\b(sections?|website output)\b/, 'Website Section', 'Website Section Output is BLOCKED (wave 6, Phase 17).'],
  [/\b(touch(es)?|swipe|pinch)\b/, 'Touch', 'Touch is not in the Node Lab catalog (pointer events cover single touch via Mouse Position/Click).'],
  [/\b(sound|audio|music|microphone)\b/, 'Audio', 'Audio input is not part of the NODEWEB catalog.'],
];

const COLOR_NAMES: Readonly<Record<string, string>> = {
  red: '#ff3b30', orange: '#ff9500', yellow: '#ffcc00', green: '#34c759', teal: '#30b0c7', cyan: '#32ade6',
  blue: '#007aff', indigo: '#5856d6', purple: '#af52de', pink: '#ff2d55', white: '#ffffff', black: '#000000',
  gray: '#8e8e93', grey: '#8e8e93',
};

const KEY_NAMES: Readonly<Record<string, string>> = {
  space: 'Space', spacebar: 'Space', 'space bar': 'Space', enter: 'Enter', return: 'Enter', escape: 'Escape', esc: 'Escape',
  shift: 'ShiftLeft', tab: 'Tab', 'arrow up': 'ArrowUp', 'up arrow': 'ArrowUp', 'arrow down': 'ArrowDown', 'down arrow': 'ArrowDown',
  'arrow left': 'ArrowLeft', 'left arrow': 'ArrowLeft', 'arrow right': 'ArrowRight', 'right arrow': 'ArrowRight',
};

/** Remove control characters (except newline/tab) and collapse whitespace. */
export function sanitizePrompt(raw: string): string {
  return raw
    // eslint-disable-next-line no-control-regex -- stripping control characters is the point
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const num = (s: string): number => Number.parseFloat(s);

function extractThreshold(text: string): number | undefined {
  const pct = /(\d{1,3}(?:\.\d+)?)\s?(%|percent)/.exec(text);
  if (pct) return Math.min(1, Math.max(0, num(pct[1] as string) / 100));
  if (/\bhalf(way)?\b/.test(text)) return 0.5;
  if (/\b(a |one )?quarter\b/.test(text)) return 0.25;
  if (/\bthree quarters\b/.test(text)) return 0.75;
  const frac = /\b(?:past|above|below|over|under|reaches|at|than)\s+(0?\.\d+|1(?:\.0+)?|0)\b/.exec(text);
  if (frac) return num(frac[1] as string);
  return undefined;
}

function extractRange(text: string): [number, number] | undefined {
  const m = /\b(?:between|from)\s+(-?\d+(?:\.\d+)?)\s*(?:deg(?:rees)?|px|%)?\s+(?:and|to)\s+(-?\d+(?:\.\d+)?)/.exec(text);
  return m ? [num(m[1] as string), num(m[2] as string)] : undefined;
}

function extractDuration(text: string): number | undefined {
  const m = /(\d+(?:\.\d+)?)\s?(seconds?|secs?|s|milliseconds?|ms)\b/.exec(text);
  if (!m) return undefined;
  const v = num(m[1] as string);
  return /^m/.test(m[2] as string) ? v / 1000 : v;
}

function extractKey(text: string): string | undefined {
  for (const [name, code] of Object.entries(KEY_NAMES)) if (new RegExp(`\\b${name}\\b`).test(text)) return code;
  const letter = /\b(?:the\s+)?([a-z])\s+key\b|\bkey\s+([a-z])\b|\bpress(?:es|ing)?\s+([a-z])\b/.exec(text);
  const ch = letter?.[1] ?? letter?.[2] ?? letter?.[3];
  if (ch) return `Key${ch.toUpperCase()}`;
  const digit = /\b(?:the\s+)?(\d)\s+key\b/.exec(text);
  return digit ? `Digit${digit[1] as string}` : undefined;
}

function extractComparison(text: string): Intent['comparison'] {
  if (/\b(at least|or more|greater than or equal|past|reaches|beyond)\b/.test(text)) return 'greaterEqual';
  if (/\b(above|greater than|more than|over|exceeds|higher than)\b/.test(text)) return 'greater';
  if (/\b(at most|or less|less than or equal)\b/.test(text)) return 'lessEqual';
  if (/\b(below|less than|under|lower than)\b/.test(text)) return 'less';
  if (/\b(equals?|exactly)\b/.test(text)) return 'equal';
  return undefined;
}

export function analyzePrompt(raw: string): Intent {
  const prompt = sanitizePrompt(raw).slice(0, MAX_PROMPT_LENGTH);
  const text = prompt.toLowerCase();

  const concepts = CONCEPT_TERMS.filter(([, re]) => re.test(text)).map(([c]) => c);
  const amount: Intent['amount'] = /\b(subtle|slight(ly)?|gentle|gently|small|little|soft|minimal)\b/.test(text)
    ? 'subtle'
    : /\b(strong(ly)?|big|large|dramatic(ally)?|intense|lots|very much|exaggerated)\b/.test(text)
      ? 'strong'
      : 'normal';
  const speed: Intent['speed'] = /\b(slow(ly)?|lazy|leisurely|calm)\b/.test(text)
    ? 'slow'
    : /\b(fast|quick(ly)?|snappy|rapid(ly)?|instant(ly)?)\b/.test(text)
      ? 'fast'
      : 'normal';

  const axes: ('x' | 'y')[] = [];
  const explicitBoth = /\b(both axes|x and y|y and x|all directions|in two dimensions|2d)\b/.test(text);
  const wantsX = /\b(horizontal(ly)?|left (and|or|to) right|x[- ]axis|sideways)\b/.test(text);
  const wantsY = /\b(vertical(ly)?|up (and|or) down|y[- ]axis)\b/.test(text);
  // "follows the mouse" implies both axes unless one axis is named explicitly.
  const both = explicitBoth || (!wantsX && !wantsY && /\bfollows? the (mouse|cursor|pointer)\b/.test(text));
  if (both || wantsX) axes.push('x');
  if (both || wantsY) axes.push('y');

  const colors = [...new Set([...text.matchAll(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/g)].map((m) => m[0]))];
  for (const [name, hex] of Object.entries(COLOR_NAMES)) {
    if (new RegExp(`\\b${name}\\b`).test(text)) colors.push(hex);
  }

  const unsupported: UnsupportedFeature[] = [];
  for (const [re, feature, reason] of UNSUPPORTED_TERMS) {
    const m = re.exec(text);
    if (m) unsupported.push({ term: m[0], feature, reason });
  }

  const durationSeconds = extractDuration(text);
  const threshold = extractThreshold(text);
  const range = extractRange(text);
  const key = concepts.includes('keyboard') ? extractKey(text) : undefined;
  const comparison = extractComparison(text);
  const edge: Intent['edge'] | undefined = /\b(release(s|d)?|let go|mouse ?up|key ?up)\b/.test(text)
    ? 'falling'
    : /\b(press(es|ed)?|click(s|ed)?|mouse ?down|key ?down|tap(s|ped)?)\b/.test(text)
      ? 'rising'
      : undefined;

  return {
    prompt,
    concepts,
    amount,
    speed,
    axes,
    colors: [...new Set(colors)],
    unsupported,
    ...(durationSeconds !== undefined ? { durationSeconds } : {}),
    ...(threshold !== undefined ? { threshold } : {}),
    ...(range ? { range } : {}),
    ...(key ? { key } : {}),
    ...(comparison ? { comparison } : {}),
    ...(edge ? { edge } : {}),
  };
}

export const has = (intent: Intent, ...cs: Concept[]): boolean => cs.some((c) => intent.concepts.includes(c));
