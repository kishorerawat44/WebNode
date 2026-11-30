import { describe, expect, it } from 'vitest';
import { createElement, createEmptyProject } from '../core/document/factory';
import { buildStylesheet, elementClass } from '../export/siteHtml';
import { buildMotionCss, elementMotion, MOTION_PRESETS } from './motion';

const el = (props: Record<string, string | number | boolean>) => Object.assign(createElement('heading', 'h1'), { props: { text: 'Hi', ...props } });

describe('element motion', () => {
  it('reads presets, triggers and clamps timings; ignores invalid values', () => {
    expect(elementMotion(el({}))).toBeNull();
    expect(elementMotion(el({ motion: 'explode' }))).toBeNull();
    expect(elementMotion(el({ motion: 'fade-up' }))).toEqual({ preset: 'fade-up', trigger: 'load', delay: 0, duration: 800 });
    expect(elementMotion(el({ motion: 'zoom-in', motionTrigger: 'scroll', motionDelay: -5, motionDuration: 99999 }))).toEqual({ preset: 'zoom-in', trigger: 'scroll', delay: 0, duration: 20000 });
    // loops never use the scroll trigger
    expect(elementMotion(el({ motion: 'float', motionTrigger: 'scroll' }))?.trigger).toBe('load');
  });

  it('emits CSS only for animated elements, inside prefers-reduced-motion', () => {
    expect(buildMotionCss([el({})], () => '.x')).toBe('');
    const css = buildMotionCss([el({ motion: 'fade-up', motionDelay: 120 }), Object.assign(el({ motion: 'pulse' }), { id: 'h2' })], (e) => `.${e.id}`);
    expect(css.startsWith('@media (prefers-reduced-motion:no-preference){')).toBe(true);
    expect(css).toContain('@keyframes nw-fade-up{');
    expect(css).toContain('@keyframes nw-pulse{');
    expect(css).not.toContain('nw-zoom-in');
    expect(css).toContain('.h1{animation:nw-fade-up 800ms cubic-bezier(.2,.7,.2,1) 120ms both}');
    expect(css).toContain('.h2{animation:nw-pulse 2400ms ease-in-out 0ms infinite}');
    expect(css).not.toContain('animation-timeline');
  });

  it('scroll entrances use scroll-driven animations behind @supports (load fallback)', () => {
    const css = buildMotionCss([el({ motion: 'slide-left', motionTrigger: 'scroll' })], () => '.s');
    expect(css).toContain('.s{animation:nw-slide-left');
    expect(css).toMatch(/@supports \(animation-timeline:view\(\)\)\{\.s\{animation-delay:0s;animation-timeline:view\(\);animation-range:entry 0% cover 30%\}\}/);
    // the @supports override comes after the base rule so it wins the cascade
    expect(css.indexOf('@supports')).toBeGreaterThan(css.indexOf('.s{animation:'));
  });

  it('every preset has keyframes', () => {
    for (const p of MOTION_PRESETS) expect(buildMotionCss([el({ motion: p })], () => '.a')).toContain(`@keyframes nw-${p}{`);
  });

  it('exposes theme colours as CSS variables', () => {
    const doc = createEmptyProject('V', 1);
    doc.website.theme.accent = '#ff0066';
    expect(buildStylesheet(doc)).toContain(':root{--nw-accent:#ff0066;');
    doc.website.theme.accent = 'red;}body{x';
    expect(buildStylesheet(doc)).toContain('--nw-accent:#3e63dd');
  });

  it('is part of the exported / preview stylesheet', () => {
    const doc = createEmptyProject('M', 1);
    const page = doc.website.pages[0];
    const h = createElement('heading');
    h.props = { text: 'Hello', motion: 'blur-in' };
    page.elements.push(h);
    page.root.push(h.id);
    const css = buildStylesheet(doc);
    expect(css).toContain(`.${elementClass(h.id)}{animation:nw-blur-in`);
    expect(css).toContain('@keyframes nw-blur-in');
  });
});
