/**
 * Website style scrubbing: number + unit parsing, padding/margin side
 * boxes, and the inspector UI (drag, click-to-type, breakpoint overrides).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { cssScrub, formatBox, formatCssNumber, parseBox, parseCssNumber } from './cssNumber';
import { addElement } from './elementOps';
import { useDocumentStore } from '../core/store/documentStore';
import { useEditorStore } from '../core/store/editorStore';
import { useSessionStore } from '../core/store/sessionStore';
import { createFakeBackend, type FakeBackend } from '../test/fakeBackend';
import { resetStores } from '../test/resetStores';
import { PropertiesPanel } from '../workspaces/properties/PropertiesPanel';

let backend: FakeBackend;
vi.mock('../core/persistence/backend', () => ({ getBackend: () => backend }));

describe('css number helpers', () => {
  it('parses single numbers with units only', () => {
    expect(parseCssNumber('24px')).toEqual({ n: 24, unit: 'px' });
    expect(parseCssNumber(' -0.5em ')).toEqual({ n: -0.5, unit: 'em' });
    expect(parseCssNumber('.8')).toEqual({ n: 0.8, unit: '' });
    expect(parseCssNumber('50%')).toEqual({ n: 50, unit: '%' });
    for (const v of ['auto', 'calc(100% - 2px)', '1px solid #333', '', '10 px']) expect(parseCssNumber(v)).toBeNull();
    expect(formatCssNumber(12.3456, 'px')).toBe('12.346px');
    expect(formatCssNumber(-0.0001, '')).toBe('0');
  });

  it('knows which keys scrub, with what step and limits', () => {
    expect(cssScrub('width', '360px')).toEqual({ start: 360, unit: 'px', step: 1, min: 0, max: undefined });
    expect(cssScrub('opacity', '0.8')).toMatchObject({ start: 0.8, unit: '', step: 0.01, min: 0, max: 1 });
    expect(cssScrub('margin', '-8px')).toMatchObject({ min: undefined });
    expect(cssScrub('padding', '')).toMatchObject({ start: 0, unit: 'px' }); // empty starts at 0px
    expect(cssScrub('margin', '0')).toMatchObject({ start: 0, unit: 'px' }); // bare 0 on a length
    expect(cssScrub('height', 'auto')).toBeNull();
    expect(cssScrub('background', '12px')).toBeNull(); // not a number key
  });

  it('splits and rebuilds the padding/margin shorthand', () => {
    expect(parseBox('16px')).toEqual(['16px', '16px', '16px', '16px']);
    expect(parseBox('16px 24px')).toEqual(['16px', '24px', '16px', '24px']);
    expect(parseBox('0 auto 8px')).toEqual(['0', 'auto', '8px', 'auto']);
    expect(parseBox('1px 2px 3px 4px')).toEqual(['1px', '2px', '3px', '4px']);
    expect(parseBox('')).toEqual(['', '', '', '']);
    expect(parseBox('calc(1px + 2px)')).toBeNull();
    expect(parseBox('1px 2px 3px 4px 5px')).toBeNull();
    expect(formatBox(['8px', '8px', '8px', '8px'])).toBe('8px');
    expect(formatBox(['8px', '4px', '8px', '4px'])).toBe('8px 4px');
    expect(formatBox(['8px', '4px', '2px', '4px'])).toBe('8px 4px 2px');
    expect(formatBox(['1px', '2px', '3px', '4px'])).toBe('1px 2px 3px 4px');
    expect(formatBox(['', '', '', '10px'])).toBe('0 0 0 10px');
    expect(formatBox(['', '', '', ''])).toBe('');
  });
});

describe('style inspector scrubbing', () => {
  const docs = () => useDocumentStore.getState();
  let id = '';
  const el = () => docs().document!.website.pages[0].elements.find((e) => e.id === id)!;
  const props = () => within(screen.getByTestId('element-properties'));
  const drag = (target: HTMLElement, dx: number) => {
    fireEvent.pointerDown(target, { clientX: 100, button: 0, pointerId: 1 });
    fireEvent.pointerMove(target, { clientX: 100 + dx, pointerId: 1 });
    fireEvent.pointerUp(target, { clientX: 100 + dx, pointerId: 1 });
  };

  beforeEach(async () => {
    backend = createFakeBackend();
    resetStores();
    useEditorStore.setState({ breakpoint: 'desktop', activePageId: null });
    await act(async () => {
      await docs().createProject('Site');
    });
    act(() => {
      docs().updateDocument((d) => {
        const p = d.website.pages[0];
        const s = addElement(p, 'section', null);
        id = s.id;
        s.style = { padding: '16px 24px', width: '360px', height: 'auto' };
      });
      useSessionStore.getState().select({ kind: 'section', id });
    });
  });

  it('drags a px field and its label; one undo step per drag; non-numbers stay text', () => {
    render(<PropertiesPanel />);
    const width = props().getByLabelText('Width');
    expect(width).toHaveAttribute('title', expect.stringMatching(/Drag left or right/));
    drag(width, 40);
    expect(el().style.width).toBe('400px');
    act(() => docs().undo());
    expect(el().style.width).toBe('360px');
    drag(props().getByText('Width'), -60); // the label scrubs too
    expect(el().style.width).toBe('300px');
    expect(props().getByLabelText('Height')).not.toHaveAttribute('title');
    drag(props().getByLabelText('Height'), 40);
    expect(el().style.height).toBe('auto');
  });

  it('splits padding into Top/Right/Bottom/Left and writes mobile overrides from the inherited value', () => {
    act(() => useEditorStore.getState().setBreakpoint('mobile'));
    render(<PropertiesPanel />);
    const box = props().getByRole('group', { name: 'Padding' });
    const side = (s: string) => within(box).getByLabelText(`Padding ${s}`);
    expect(['top', 'right', 'bottom', 'left'].map((s) => (side(s) as HTMLInputElement).value)).toEqual(['16px', '24px', '16px', '24px']);
    expect(side('left')).toHaveClass('text-text-muted'); // inherited from desktop
    drag(side('left'), 10);
    expect(el().responsive.mobile).toEqual({ padding: '16px 24px 16px 34px' });
    expect(el().style.padding).toBe('16px 24px'); // desktop untouched
    // Typing into a side (click without moving = type).
    fireEvent.change(side('top'), { target: { value: '0' } });
    fireEvent.blur(side('top'));
    expect(el().responsive.mobile).toEqual({ padding: '0 24px 16px 34px' });
    fireEvent.click(props().getByRole('button', { name: 'Reset Padding to inherited' }));
    expect(el().responsive.mobile).toBeUndefined();
    // Margin starts empty and scrubs from 0px.
    drag(within(props().getByRole('group', { name: 'Margin' })).getByLabelText('Margin bottom'), 12);
    expect(el().responsive.mobile).toEqual({ margin: '0 0 12px' });
  });

  it('keeps an unsplittable shorthand as one text field', () => {
    act(() => {
      docs().updateDocument((d) => {
        d.website.pages[0].elements.find((e) => e.id === id)!.style.padding = 'calc(1rem + 2px)';
      });
    });
    render(<PropertiesPanel />);
    expect(props().queryByRole('group', { name: 'Padding' })).not.toBeInTheDocument();
    expect(props().getByLabelText('Padding')).toHaveValue('calc(1rem + 2px)');
  });
});
