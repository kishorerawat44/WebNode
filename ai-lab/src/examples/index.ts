/**
 * Example prompts with the graph shape they must produce. Every example uses
 * real Node Lab nodes; `tools/run-examples.ts` and `tests/examples.test.ts`
 * generate each one (mock provider, offline) and validate it.
 *
 * Adaptations of the suggested list (documented in EXAMPLES.md):
 * - "animated color (Time → Math → Color)": the Color node has no inputs, so
 *   Time → Math(sin) → Map Range drives a Blend between two Color nodes.
 * - "scroll opacity (Clamp → MapRange)": implemented as specified.
 * - There is no output (sink) node in the Node Lab, so every graph exposes
 *   its result in `outputs`.
 */
export interface Example {
  readonly id: string;
  readonly title: string;
  readonly prompt: string;
  /** Planner recipe the analyzer must choose. */
  readonly recipe: string;
  /** Node types the graph must contain, in order of first appearance. */
  readonly types: readonly string[];
  /** Number of connections. */
  readonly edges: number;
  /** Labels the graph must expose as outputs. */
  readonly outputs: readonly string[];
  readonly note?: string;
}

export const EXAMPLES: readonly Example[] = [
  {
    id: 'mouse-parallax',
    title: 'Mouse parallax',
    prompt: 'Create a subtle parallax effect where the hero image follows the mouse on both axes.',
    recipe: 'mouse-parallax',
    types: ['input.mousePosition', 'logic.splitVector', 'logic.mapRange', 'logic.smooth', 'logic.mapRange', 'logic.smooth', 'logic.combineVector'],
    edges: 7,
    outputs: ['offset'],
  },
  {
    id: 'scroll-animation',
    title: 'Scroll animation',
    prompt: 'Rotate the logo one full turn as the page scrolls, smoothly.',
    recipe: 'scroll-map',
    types: ['input.scrollProgress', 'logic.mapRange', 'logic.smooth'],
    edges: 2,
    outputs: ['rotation'],
  },
  {
    id: 'click-trigger-random',
    title: 'Click → Trigger → Random',
    prompt: 'Each time I click, generate a random number between 0 and 10.',
    recipe: 'click-random',
    types: ['input.mouseClick', 'logic.trigger', 'logic.random'],
    edges: 2,
    outputs: ['value'],
  },
  {
    id: 'proximity',
    title: 'Proximity (Distance)',
    prompt: 'Change the card colour from #202040 to #66ccff as the mouse gets near the center.',
    recipe: 'proximity',
    types: ['input.mousePosition', 'logic.distance', 'logic.mapRange', 'logic.color', 'logic.color', 'logic.blend'],
    edges: 5,
    outputs: ['color'],
  },
  {
    id: 'animated-color',
    title: 'Animated colour (Time → Math → Blend)',
    prompt: 'Animate the background colour between red and blue every 4 seconds.',
    recipe: 'animated-color',
    types: ['input.time', 'logic.math', 'logic.mapRange', 'logic.color', 'logic.color', 'logic.blend'],
    edges: 5,
    outputs: ['color'],
    note: 'Color has no inputs: Time → Math(sin) → Map Range is the Blend factor between two Color nodes.',
  },
  {
    id: 'compare-switch',
    title: 'Compare → Switch',
    prompt: 'If the value is above 0.7 output 1, otherwise output 0.',
    recipe: 'conditional',
    types: ['logic.number', 'logic.compare', 'logic.switch'],
    edges: 2,
    outputs: ['value'],
  },
  {
    id: 'smooth-movement',
    title: 'Smooth movement',
    prompt: 'Smoothly ease a value to its new position, slowly.',
    recipe: 'smooth-value',
    types: ['logic.number', 'logic.smooth'],
    edges: 1,
    outputs: ['offset'],
  },
  {
    id: 'random-on-click',
    title: 'Random on click (smoothed)',
    prompt: 'On click, tilt the card to a random rotation between -15 and 15 degrees and smooth it.',
    recipe: 'click-random',
    types: ['input.mouseClick', 'logic.trigger', 'logic.random', 'logic.smooth'],
    edges: 3,
    outputs: ['rotation'],
  },
  {
    id: 'scroll-opacity',
    title: 'Scroll opacity (Clamp → Map Range)',
    prompt: 'Fade in the heading opacity while scrolling from 10% to 40%.',
    recipe: 'scroll-opacity',
    types: ['input.scrollProgress', 'logic.clamp', 'logic.mapRange'],
    edges: 2,
    outputs: ['opacity'],
  },
  {
    id: 'interactive-animation',
    title: 'Interactive animation (→ Animation Progress)',
    prompt: 'Play the intro animation forward as the mouse moves away from the center.',
    recipe: 'interactive-animation',
    types: ['input.mousePosition', 'logic.splitVector', 'logic.math', 'logic.smooth', 'animation.animationProgress'],
    edges: 4,
    outputs: ['progress'],
    note: 'Animation Progress is provisional in the Node Lab (LD-7).',
  },
  {
    id: 'scroll-trigger',
    title: 'Scroll trigger',
    prompt: 'When the page scroll passes 50%, trigger once.',
    recipe: 'scroll-trigger',
    types: ['input.scrollProgress', 'logic.compare', 'logic.trigger'],
    edges: 2,
    outputs: ['fired'],
  },
  {
    id: 'keyboard-toggle',
    title: 'Keyboard toggle',
    prompt: 'Show the menu while the M key is held down.',
    recipe: 'keyboard-switch',
    types: ['input.keyboard', 'logic.switch'],
    edges: 1,
    outputs: ['value'],
  },
  {
    id: 'responsive',
    title: 'Responsive value',
    prompt: 'Use a smaller value on portrait mobile screens based on the viewport.',
    recipe: 'viewport-switch',
    types: ['input.viewportSize', 'logic.compare', 'logic.switch'],
    edges: 2,
    outputs: ['value'],
  },
  {
    id: 'pulse-loop',
    title: 'Looping pulse',
    prompt: 'Pulse back and forth every 2 seconds with easing.',
    recipe: 'time-loop',
    types: ['input.time', 'animation.loop', 'animation.easing'],
    edges: 2,
    outputs: ['progress'],
    note: 'Loop is provisional in the Node Lab (LD-6).',
  },
];

/** Prompts that must NOT produce a graph (features the catalog lacks). */
export const UNSUPPORTED_EXAMPLES: readonly { readonly prompt: string; readonly feature: string }[] = [
  { prompt: 'Make a particle explosion with bloom.', feature: 'particles' },
  { prompt: 'Play a sound when the camera moves.', feature: 'audio' },
];
