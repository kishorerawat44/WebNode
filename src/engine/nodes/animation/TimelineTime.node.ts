import { defineNode } from '../../lab';
import { appInputOf } from '../../appInput';

/** The timeline playhead as node values. */
export const TimelineTimeNode = defineNode({
  type: 'animation.timelineTime',
  typeVersion: 1,
  category: 'animation',
  kind: 'frame',
  label: 'Timeline Time',
  description: 'The timeline playhead: seconds, progress 0..1 and whether it is playing.',
  icon: 'clock-play',
  keywords: ['playhead', 'timeline', 'progress', 'seconds', 'keyframe'],
  inputs: [],
  outputs: [
    { id: 'time', label: 'Time (s)', type: 'float' },
    { id: 'progress', label: 'Progress', type: 'float' },
    { id: 'playing', label: 'Playing', type: 'bool' },
  ],
  params: [],
  docs: {
    whenToUse: 'Drive node logic from the timeline so it stays in sync with keyframes.',
    example: 'Timeline Time.progress → Map Range → Set Property (material.opacity).',
    performance: 'Evaluated every frame.',
  },
  evaluate(ctx) {
    const { timeline } = appInputOf(ctx.input);
    const progress = timeline.duration > 0 ? Math.min(1, Math.max(0, timeline.time / timeline.duration)) : 0;
    return { outputs: { time: timeline.time, progress, playing: timeline.playing }, settled: false };
  },
});
