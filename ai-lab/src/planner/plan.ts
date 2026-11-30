/**
 * Graph Planning — picks the simplest known graph shape (a "recipe") for the
 * analysed intent and fills its settings from the prompt (amount, speed,
 * axes, thresholds, ranges, colours, keys).
 *
 * The plan is a SUGGESTION sent to the provider (and what the mock provider
 * returns). It only ever references real catalog nodes; `planGraph` verifies
 * that every planned type exists in the registry and drops recipes that do
 * not. If nothing fits, the result is `null` and the provider gets the
 * catalog only.
 */
import { has } from '../analyzer/analyze.ts';
import type { Intent } from '../analyzer/analyze.ts';
import type { NodeRegistry, ParamValue } from '../catalog/nodeLab.ts';

export interface PlanNode {
  readonly id: string;
  readonly type: string;
  readonly params: Readonly<Record<string, ParamValue>>;
}

export interface PlanEdge {
  readonly id: string;
  readonly source: string;
  readonly sourcePort: string;
  readonly target: string;
  readonly targetPort: string;
}

export interface PlanOutput {
  readonly nodeId: string;
  readonly port: string;
  readonly label: string;
}

export interface GraphPlan {
  readonly recipe: string;
  readonly title: string;
  readonly graph: { readonly nodes: readonly PlanNode[]; readonly edges: readonly PlanEdge[] };
  readonly outputs: readonly PlanOutput[];
  /** Assumptions made while filling settings, shown to the user. */
  readonly notes: readonly string[];
}

interface Recipe {
  readonly id: string;
  readonly title: string;
  score(intent: Intent): number;
  build(intent: Intent, b: PlanBuilder): void;
}

/** Small helper so recipes read like the graph they build. */
export class PlanBuilder {
  readonly nodes: PlanNode[] = [];
  readonly edges: PlanEdge[] = [];
  readonly outputs: PlanOutput[] = [];
  readonly notes: string[] = [];

  node(id: string, type: string, params: Record<string, ParamValue> = {}): string {
    this.nodes.push({ id, type, params });
    return id;
  }

  /** `link('mouse.position', 'split.vector')` */
  link(from: string, to: string): void {
    const [source, sourcePort] = from.split('.') as [string, string];
    const [target, targetPort] = to.split('.') as [string, string];
    this.edges.push({ id: `e${this.edges.length + 1}`, source, sourcePort, target, targetPort });
  }

  output(ref: string, label: string): void {
    const [nodeId, port] = ref.split('.') as [string, string];
    this.outputs.push({ nodeId, port, label });
  }

  note(text: string): void {
    this.notes.push(text);
  }
}

const AMOUNT = { subtle: 0.15, normal: 0.4, strong: 1 } as const;
const HALF_LIFE = { slow: 0.4, normal: 0.15, fast: 0.06 } as const;
const round = (n: number, digits = 4): number => Number(n.toFixed(digits));

function halfLife(intent: Intent): number {
  return intent.amount === 'subtle' && intent.speed === 'normal' ? 0.2 : HALF_LIFE[intent.speed];
}

function outputLabel(intent: Intent, fallback: string): string {
  if (has(intent, 'opacity')) return 'opacity';
  if (has(intent, 'rotation')) return 'rotation';
  if (has(intent, 'scale')) return 'scale';
  if (has(intent, 'color')) return 'color';
  if (has(intent, 'position', 'parallax', 'follow')) return 'offset';
  return fallback;
}

/** Interpret a range/threshold as a 0..1 fraction (accepts 0..1 and 0..100). */
const fraction = (v: number): number => Math.min(1, Math.max(0, v > 1 ? v / 100 : v));

const RECIPES: readonly Recipe[] = [
  {
    id: 'mouse-parallax',
    title: 'Mouse parallax',
    score: (i) =>
      (has(i, 'parallax') ? 5 : 0) + (has(i, 'follow') ? 4 : 0) + (has(i, 'mouse') ? 2 : 0) + (has(i, 'position') ? 1 : 0) +
      (has(i, 'smooth') ? 1 : 0) - (has(i, 'proximity') ? 4 : 0) - (has(i, 'click') ? 3 : 0) - (has(i, 'animation') && !has(i, 'parallax') ? 3 : 0),
    build(i, b) {
      const axes = i.axes.length ? i.axes : has(i, 'follow') ? (['x', 'y'] as const) : (['x'] as const);
      const amp = AMOUNT[i.amount];
      b.node('mouse', 'input.mousePosition', { space: 'normalized' });
      b.node('split', 'logic.splitVector', { size: 2 });
      b.link('mouse.position', 'split.vector');
      for (const axis of axes) {
        b.node(`map${axis.toUpperCase()}`, 'logic.mapRange', { fromMin: -1, fromMax: 1, toMin: -amp, toMax: amp, clamp: true, interpolation: 'linear' });
        b.node(`smooth${axis.toUpperCase()}`, 'logic.smooth', { halfLife: halfLife(i) });
        b.link(`split.${axis}`, `map${axis.toUpperCase()}.value`);
        b.link(`map${axis.toUpperCase()}.result`, `smooth${axis.toUpperCase()}.target`);
      }
      if (axes.length === 2) {
        b.node('combine', 'logic.combineVector', { size: 2 });
        b.link('smoothX.value', 'combine.x');
        b.link('smoothY.value', 'combine.y');
        b.output('combine.vector', outputLabel(i, 'offset'));
      } else {
        b.output(`smooth${(axes[0] as string).toUpperCase()}.value`, outputLabel(i, 'offset'));
      }
      b.note(`Movement range ±${amp} (${i.amount}); smoothing half-life ${halfLife(i)} s; axes: ${axes.join(', ')}.`);
    },
  },
  {
    id: 'scroll-opacity',
    title: 'Scroll-based opacity',
    score: (i) => (has(i, 'scroll') ? 3 : 0) + (has(i, 'opacity') ? 5 : 0) - (has(i, 'trigger') ? 2 : 0),
    build(i, b) {
      const [start, end] = i.range ? [fraction(i.range[0]), fraction(i.range[1])] : i.threshold !== undefined ? [0, i.threshold] : [0.1, 0.5];
      const fadeOut = /\bfade(s|d)? out|disappear|hide/.test(i.prompt.toLowerCase());
      b.node('scroll', 'input.scrollProgress', { scope: 'page' });
      b.node('clamp', 'logic.clamp', { min: start, max: end });
      b.node('map', 'logic.mapRange', { fromMin: start, fromMax: end, toMin: fadeOut ? 1 : 0, toMax: fadeOut ? 0 : 1, clamp: false, interpolation: 'linear' });
      b.link('scroll.progress', 'clamp.value');
      b.link('clamp.result', 'map.value');
      b.output('map.result', 'opacity');
      b.note(`Fades ${fadeOut ? 'out' : 'in'} between ${start * 100}% and ${end * 100}% scroll. Clamp limits the window; Map Range turns it into 0..1 (its own clamp is off to avoid clamping twice).`);
    },
  },
  {
    id: 'scroll-trigger',
    title: 'Scroll trigger',
    score: (i) => (has(i, 'scroll') ? 3 : 0) + (has(i, 'trigger') ? 3 : 0) + (has(i, 'condition') ? 2 : 0) - (has(i, 'opacity') ? 3 : 0),
    build(i, b) {
      const t = i.threshold ?? 0.5;
      b.node('scroll', 'input.scrollProgress', { scope: 'page' });
      b.node('compare', 'logic.compare', { op: 'greaterEqual', b: t, epsilon: 0.000001 });
      b.node('trigger', 'logic.trigger', { edge: 'rising' });
      b.link('scroll.progress', 'compare.a');
      b.link('compare.result', 'trigger.condition');
      if (has(i, 'random')) {
        b.node('random', 'logic.random', { min: 0, max: 1, seed: 1 });
        b.link('trigger.fired', 'random.resample');
        b.output('random.value', 'value');
      } else {
        b.output('trigger.fired', 'fired');
      }
      b.note(`Fires once each time the page is scrolled past ${t * 100}%.`);
    },
  },
  {
    id: 'scroll-map',
    title: 'Scroll animation',
    score: (i) =>
      (has(i, 'scroll') ? 4 : 0) + (has(i, 'animation') ? 1 : 0) + (has(i, 'smooth') ? 1 : 0) + (has(i, 'rotation', 'scale', 'position') ? 1 : 0) -
      (has(i, 'opacity') ? 3 : 0) - (has(i, 'trigger') ? 2 : 0),
    build(i, b) {
      const range: readonly [number, number] = i.range ?? (has(i, 'rotation') ? [0, round(2 * Math.PI)] : has(i, 'scale') ? [1, 1.5] : [0, 1]);
      b.node('scroll', 'input.scrollProgress', { scope: 'page' });
      b.node('map', 'logic.mapRange', {
        fromMin: 0, fromMax: 1, toMin: range[0], toMax: range[1], clamp: true, interpolation: has(i, 'easing') ? 'smoothstep' : 'linear',
      });
      b.link('scroll.progress', 'map.value');
      if (has(i, 'smooth')) {
        b.node('smooth', 'logic.smooth', { halfLife: halfLife(i) });
        b.link('map.result', 'smooth.target');
        b.output('smooth.value', outputLabel(i, 'value'));
      } else {
        b.output('map.result', outputLabel(i, 'value'));
      }
      b.note(`Scroll 0..100% maps to ${range[0]}..${range[1]}${has(i, 'rotation') && !i.range ? ' (radians, one full turn)' : ''}.`);
    },
  },
  {
    id: 'click-random',
    title: 'Random on click',
    score: (i) => (has(i, 'click') ? 3 : 0) + (has(i, 'random') ? 4 : 0),
    build(i, b) {
      const [min, max] = i.range ?? (has(i, 'rotation') ? [-15, 15] : [0, 1]);
      const edge = i.edge ?? 'rising';
      b.node('click', 'input.mouseClick', { button: 'primary' });
      b.node('trigger', 'logic.trigger', { edge });
      b.node('random', 'logic.random', { min, max, seed: 1 });
      b.link('click.isDown', 'trigger.condition');
      b.link('trigger.fired', 'random.resample');
      if (has(i, 'smooth')) {
        b.node('smooth', 'logic.smooth', { halfLife: halfLife(i) });
        b.link('random.value', 'smooth.target');
        b.output('smooth.value', outputLabel(i, 'value'));
      } else {
        b.output('random.value', outputLabel(i, 'value'));
      }
      b.note(`A new random value between ${min} and ${max} on every ${edge === 'falling' ? 'release' : 'press'} of the primary button (seed 1, deterministic).`);
    },
  },
  {
    id: 'proximity',
    title: 'Proximity effect',
    score: (i) => (has(i, 'proximity') ? 5 : 0) + (has(i, 'mouse') ? 1 : 0) + (has(i, 'color') ? 1 : 0),
    build(i, b) {
      const radius = { subtle: 0.3, normal: 0.6, strong: 1 }[i.amount];
      b.node('mouse', 'input.mousePosition', { space: 'normalized' });
      b.node('distance', 'logic.distance', { size: 2 });
      b.node('map', 'logic.mapRange', { fromMin: 0, fromMax: radius, toMin: 1, toMax: 0, clamp: true, interpolation: 'linear' });
      b.link('mouse.position', 'distance.a');
      b.link('distance.distance', 'map.value');
      let last = 'map.result';
      if (has(i, 'smooth')) {
        b.node('smooth', 'logic.smooth', { halfLife: halfLife(i) });
        b.link(last, 'smooth.target');
        last = 'smooth.value';
      }
      if (has(i, 'color')) {
        const [c1, c2] = [i.colors[0] ?? '#202040', i.colors[1] ?? '#66ccff'];
        b.node('base', 'logic.color', { color: c1 });
        b.node('near', 'logic.color', { color: c2 });
        b.node('blend', 'logic.blend', { valueType: 'vec4', clampFactor: true });
        b.link('base.color', 'blend.a');
        b.link('near.color', 'blend.b');
        b.link(last, 'blend.factor');
        b.output('blend.result', 'color');
      } else {
        b.output(last, 'strength');
      }
      b.note(`Strength is 1 at the centre of the surface and 0 at distance ${radius} or more (normalized units).`);
    },
  },
  {
    id: 'animated-color',
    title: 'Animated colour',
    score: (i) => (has(i, 'color') ? 3 : 0) + (has(i, 'time') ? 2 : 0) + (has(i, 'loop') ? 2 : 0) + (has(i, 'animation') ? 1 : 0) - (has(i, 'proximity', 'mouse', 'scroll') ? 3 : 0),
    build(i, b) {
      const speed = i.durationSeconds ? Math.min(10, round((2 * Math.PI) / i.durationSeconds)) : { slow: 0.5, normal: 1, fast: 3 }[i.speed];
      const [c1, c2] = [i.colors[0] ?? '#ff3b30', i.colors[1] ?? '#007aff'];
      b.node('time', 'input.time', { speed, paused: false });
      b.node('wave', 'logic.math', { op: 'sin' });
      b.node('map', 'logic.mapRange', { fromMin: -1, fromMax: 1, toMin: 0, toMax: 1, clamp: true, interpolation: 'linear' });
      b.node('colorA', 'logic.color', { color: c1 });
      b.node('colorB', 'logic.color', { color: c2 });
      b.node('blend', 'logic.blend', { valueType: 'vec4', clampFactor: true });
      b.link('time.seconds', 'wave.a');
      b.link('wave.result', 'map.value');
      b.link('map.result', 'blend.factor');
      b.link('colorA.color', 'blend.a');
      b.link('colorB.color', 'blend.b');
      b.output('blend.result', 'color');
      b.note(`Colour cycles ${c1} ↔ ${c2} every ${round((2 * Math.PI) / speed, 2)} s. Color nodes have no inputs, so Time → Math drives a Blend between two Color nodes.`);
    },
  },
  {
    id: 'interactive-animation',
    title: 'Interactive animation',
    score: (i) => (has(i, 'mouse') ? 2 : 0) + (has(i, 'animation') ? 4 : 0) - (has(i, 'parallax') ? 3 : 0) - (has(i, 'scroll') ? 3 : 0),
    build(i, b) {
      const axis = i.axes.includes('y') && !i.axes.includes('x') ? 'y' : 'x';
      b.node('mouse', 'input.mousePosition', { space: 'normalized' });
      b.node('split', 'logic.splitVector', { size: 2 });
      b.node('abs', 'logic.math', { op: 'abs' });
      b.node('smooth', 'logic.smooth', { halfLife: halfLife(i) });
      b.node('progress', 'animation.animationProgress', { start: 0, duration: 1 });
      b.link('mouse.position', 'split.vector');
      b.link(`split.${axis}`, 'abs.a');
      b.link('abs.result', 'smooth.target');
      b.link('smooth.value', 'progress.time');
      b.output('progress.progress', 'progress');
      b.note(`Moving the mouse away from the centre (${axis} axis) plays the animation forward: |${axis}| 0..1 → progress 0..1, smoothed.`);
    },
  },
  {
    id: 'keyboard-switch',
    title: 'Keyboard toggle',
    score: (i) => (has(i, 'keyboard') ? 5 : 0),
    build(i, b) {
      const key = i.key ?? 'Space';
      b.node('key', 'input.keyboard', { key });
      b.node('switch', 'logic.switch', { valueType: 'float', ifTrue: 1, ifFalse: 0 });
      b.link('key.pressed', 'switch.condition');
      if (has(i, 'smooth')) {
        b.node('smooth', 'logic.smooth', { halfLife: halfLife(i) });
        b.link('switch.result', 'smooth.target');
        b.output('smooth.value', outputLabel(i, 'value'));
      } else {
        b.output('switch.result', outputLabel(i, 'value'));
      }
      b.note(`Outputs 1 while ${key} is held, otherwise 0.`);
    },
  },
  {
    id: 'viewport-switch',
    title: 'Responsive value',
    score: (i) => (has(i, 'viewport') ? 5 : 0),
    build(_i, b) {
      b.node('viewport', 'input.viewportSize');
      b.node('portrait', 'logic.compare', { op: 'less', b: 1, epsilon: 0.000001 });
      b.node('switch', 'logic.switch', { valueType: 'float', ifTrue: 0.5, ifFalse: 1 });
      b.link('viewport.aspect', 'portrait.a');
      b.link('portrait.result', 'switch.condition');
      b.output('switch.result', 'value');
      b.note('Portrait screens (aspect < 1, e.g. phones) get 0.5, landscape screens get 1.');
    },
  },
  {
    id: 'time-loop',
    title: 'Looping animation',
    score: (i) => (has(i, 'loop') ? 4 : 0) + (has(i, 'time') ? 2 : 0) + (has(i, 'animation') ? 1 : 0) + (has(i, 'easing') ? 2 : 0) - (has(i, 'mouse', 'scroll', 'click', 'color') ? 3 : 0),
    build(i, b) {
      const duration = i.durationSeconds ?? 2;
      const pingpong = /\b(ping[- ]?pong|back and forth|oscillat|puls|bounce)/.test(i.prompt.toLowerCase());
      b.node('time', 'input.time', { speed: 1, paused: false });
      b.node('loop', 'animation.loop', { duration, mode: pingpong ? 'pingpong' : 'repeat' });
      b.link('time.seconds', 'loop.time');
      let last = 'loop.progress';
      if (has(i, 'easing', 'smooth')) {
        b.node('ease', 'animation.easing', { preset: 'easeInOut' });
        b.link(last, 'ease.t');
        last = 'ease.value';
      }
      if (i.range) {
        b.node('map', 'logic.mapRange', { fromMin: 0, fromMax: 1, toMin: i.range[0], toMax: i.range[1], clamp: true, interpolation: 'linear' });
        b.link(last, 'map.value');
        last = 'map.result';
      }
      b.output(last, outputLabel(i, 'progress'));
      b.note(`${pingpong ? 'Ping-pong' : 'Repeating'} loop of ${duration} s${has(i, 'easing', 'smooth') ? ', eased in-out' : ''}.`);
    },
  },
  {
    id: 'conditional',
    title: 'Conditional logic',
    score: (i) => (has(i, 'condition') ? 3 : 0) + (has(i, 'value') ? 2 : 0) - (has(i, 'scroll', 'click', 'keyboard', 'proximity', 'viewport', 'mouse') ? 4 : 0),
    build(i, b) {
      const threshold = i.threshold ?? 0.5;
      const op = i.comparison ?? 'greater';
      b.node('number', 'logic.number', { value: 0 });
      b.node('compare', 'logic.compare', { op, b: threshold, epsilon: 0.000001 });
      b.node('switch', 'logic.switch', { valueType: 'float', ifTrue: 1, ifFalse: 0 });
      b.link('number.value', 'compare.a');
      b.link('compare.result', 'switch.condition');
      b.output('switch.result', 'value');
      b.note(`Outputs 1 when the Number is ${op} ${threshold}, otherwise 0. Change the Number node (or connect a source to Compare.a) to drive it.`);
    },
  },
  {
    id: 'smooth-value',
    title: 'Smooth movement',
    score: (i) =>
      (has(i, 'smooth') ? 2 : 0) + (has(i, 'value', 'position') ? 2 : 0) -
      (has(i, 'mouse', 'scroll', 'click', 'keyboard', 'time', 'loop', 'viewport', 'proximity', 'random', 'color') ? 4 : 0),
    build(i, b) {
      b.node('target', 'logic.number', { value: i.range?.[1] ?? 1 });
      b.node('smooth', 'logic.smooth', { halfLife: halfLife(i) });
      b.link('target.value', 'smooth.target');
      b.output('smooth.value', outputLabel(i, 'value'));
      b.note(`Changing the Number glides the output to the new value (half-life ${halfLife(i)} s).`);
    },
  },
];

export const RECIPE_IDS = RECIPES.map((r) => r.id);
export const MIN_RECIPE_SCORE = 3;
/**
 * When the request needs features the catalog lacks, a weak match (e.g. only
 * the word "when") must not turn it into an unrelated graph.
 */
export const MIN_RECIPE_SCORE_WITH_UNSUPPORTED = 5;

export function rankRecipes(intent: Intent): { id: string; score: number }[] {
  return RECIPES.map((r) => ({ id: r.id, score: r.score(intent) })).sort((a, b) => b.score - a.score);
}

/** Build the best-fitting plan, or `null` when no recipe fits or a planned node is missing from the registry. */
export function planGraph(intent: Intent, registry: NodeRegistry): GraphPlan | null {
  const ranked = rankRecipes(intent);
  const min = intent.unsupported.length ? MIN_RECIPE_SCORE_WITH_UNSUPPORTED : MIN_RECIPE_SCORE;
  for (const { id, score } of ranked) {
    if (score < min) break;
    const recipe = RECIPES.find((r) => r.id === id) as Recipe;
    const b = new PlanBuilder();
    recipe.build(intent, b);
    if (!b.nodes.every((n) => registry.has(n.type))) continue;
    if (intent.unsupported.length) {
      b.note(`Not available in the catalog: ${intent.unsupported.map((u) => u.feature).join(', ')}.`);
    }
    b.note('The Node Lab has no output (sink) nodes yet; the result is exposed as a graph output to bind later.');
    return { recipe: recipe.id, title: recipe.title, graph: { nodes: b.nodes, edges: b.edges }, outputs: b.outputs, notes: b.notes };
  }
  return null;
}
