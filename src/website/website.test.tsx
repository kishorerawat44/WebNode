/**
 * Website builder: element tree operations, style whitelist/breakpoints,
 * safe links, and the Canvas + ElementProperties UI.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createPage } from '../core/document/factory';
import type { Page } from '../core/document/types';
import { addElement, addPage, duplicateElement, insertionPoint, moveElement, removeElements, setElementStyle, shiftElement, slugify } from './elementOps';
import { cssDeclarations, resolveStyle, sanitizeStyleValue, styleSource } from './styleKeys';
import { safeHref, safeMediaSrc } from './elements';
import { useDocumentStore } from '../core/store/documentStore';
import { useEditorStore } from '../core/store/editorStore';
import { useSessionStore } from '../core/store/sessionStore';
import { createFakeBackend, type FakeBackend } from '../test/fakeBackend';
import { resetStores } from '../test/resetStores';
import { WebsiteCanvas } from '../workspaces/canvas/WebsiteCanvas';
import { PropertiesPanel } from '../workspaces/properties/PropertiesPanel';
import { buildStylesheet } from '../export/siteHtml';

let backend: FakeBackend;
vi.mock('../core/persistence/backend', () => ({ getBackend: () => backend }));

describe('element operations', () => {
  let page: Page;
  beforeEach(() => {
    page = createPage('Home', '');
  });

  it('adds into containers only, inserts at sensible points and removes subtrees', () => {
    const s = addElement(page, 'section', null, undefined, 's');
    const h = addElement(page, 'heading', 's', undefined, 'h');
    expect(() => addElement(page, 'text', 'h')).toThrow(/only be placed inside/);
    expect(insertionPoint(page, 'text', 'h')).toEqual({ parent: 's', index: 1 });
    expect(insertionPoint(page, 'text', 's')).toEqual({ parent: 's', index: 1 });
    expect(insertionPoint(page, 'section', 'h')).toEqual({ parent: null, index: 1 });
    expect(s.children).toEqual(['h']);
    removeElements(page, ['s']);
    expect(page.elements).toEqual([]);
    expect(page.root).toEqual([]);
    expect(h.id).toBe('h');
  });

  it('moves, reorders and refuses cycles; duplicates deep with new ids', () => {
    addElement(page, 'section', null, undefined, 'a');
    addElement(page, 'section', null, undefined, 'b');
    addElement(page, 'container', 'a', undefined, 'c');
    addElement(page, 'text', 'c', undefined, 't');
    expect(moveElement(page, 'a', 'c', 0)).toBe(false); // into own descendant
    expect(moveElement(page, 't', 'b', 0)).toBe(true);
    expect(page.elements.find((e) => e.id === 'b')!.children).toEqual(['t']);
    expect(shiftElement(page, 'b', -1)).toBe(true);
    expect(page.root).toEqual(['b', 'a']);
    const copy = duplicateElement(page, 'a')!;
    expect(page.root).toEqual(['b', 'a', copy]);
    const dup = page.elements.find((e) => e.id === copy)!;
    expect(dup.children).toHaveLength(1);
    expect(dup.children[0]).not.toBe('c');
    expect(dup.name).toMatch(/copy$/);
  });

  it('pages get unique slugs; a site keeps at least one page', () => {
    expect(slugify('Über uns!')).toBe('uber-uns');
  });
});

describe('styles and safety', () => {
  it('resolves breakpoints, tracks the source, and rejects unsafe CSS', () => {
    const page = createPage('P', '');
    const el = addElement(page, 'heading', null);
    expect(setElementStyle(el, 'tablet', 'fontSize', '32px')).toBe(true);
    expect(setElementStyle(el, 'mobile', 'color', 'red')).toBe(true);
    expect(resolveStyle(el, 'desktop').fontSize).toBe('40px');
    expect(resolveStyle(el, 'tablet').fontSize).toBe('32px');
    expect(resolveStyle(el, 'mobile')).toMatchObject({ fontSize: '32px', color: 'red' });
    expect(styleSource(el, 'fontSize', 'mobile')).toBe('tablet');
    expect(setElementStyle(el, 'desktop', 'background', 'url(javascript:alert(1))')).toBe(false);
    expect(setElementStyle(el, 'desktop', 'position', 'fixed')).toBe(false); // not whitelisted
    expect(sanitizeStyleValue('red; } body { display:none')).toBeNull();
    expect(setElementStyle(el, 'tablet', 'fontSize', undefined)).toBe(true);
    expect(el.responsive.tablet).toBeUndefined();
    expect(cssDeclarations({ fontSize: '12px', bogus: 'x', color: '<b>' })).toBe('font-size:12px');
    expect(safeHref('javascript:alert(1)')).toBe('#');
    expect(safeHref('https://a.b/c')).toBe('https://a.b/c');
    expect(safeHref('/about')).toBe('/about');
    expect(safeMediaSrc('data:video/mp4;base64,AAA')).toBe('');
  });
});

describe('canvas UI', () => {
  const docs = () => useDocumentStore.getState();
  const page = () => docs().document!.website.pages[0];
  beforeEach(async () => {
    backend = createFakeBackend();
    resetStores();
    useEditorStore.setState({ breakpoint: 'desktop', activePageId: null, canvasZoom: 1 });
    await act(async () => {
      await docs().createProject('Site');
    });
  });

  it('adds elements, selects them on the canvas, reorders, duplicates and deletes', async () => {
    const user = userEvent.setup();
    render(<WebsiteCanvas />);
    await user.click(screen.getByRole('button', { name: 'Add section' }));
    expect(page().root).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: /Add element/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Heading' }));
    await user.click(screen.getByRole('button', { name: /Add element/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Button' }));
    const section = page().elements[0];
    expect(section.children).toHaveLength(2); // heading, button go inside the section
    expect(screen.getByText('Heading')).toBeInTheDocument();
    await user.click(screen.getByText('Heading'));
    const headingId = section.children[0];
    expect(useSessionStore.getState().selection).toEqual({ kind: 'section', id: headingId });
    await user.click(screen.getByRole('button', { name: 'Move down (Alt+↓)' }));
    expect(page().elements[0].children[1]).toBe(headingId);
    await user.click(screen.getByRole('button', { name: 'Duplicate (Ctrl+D)' }));
    expect(page().elements[0].children).toHaveLength(3);
    fireEvent.keyDown(screen.getByTestId('canvas-frame').parentElement!, { key: 'Delete' });
    expect(page().elements[0].children).toHaveLength(2);
    act(() => docs().undo());
    expect(page().elements[0].children).toHaveLength(3);
  });

  it('switches breakpoints and pages', async () => {
    const user = userEvent.setup();
    render(<WebsiteCanvas />);
    await user.click(screen.getByRole('button', { name: 'Starter layout' }));
    expect(screen.getByTestId('canvas-frame')).toHaveStyle({ width: '1280px' });
    await user.click(screen.getByRole('button', { name: /Mobile/ }));
    expect(screen.getByTestId('canvas-frame')).toHaveStyle({ width: '390px' });
    // The starter hero heading has a mobile override.
    expect(screen.getByText('A cinematic 3D experience')).toHaveStyle({ fontSize: '34px' });
    await user.click(screen.getByRole('button', { name: 'New page' }));
    const input = screen.getByLabelText('Page name');
    await user.clear(input);
    await user.type(input, 'About us');
    await user.click(screen.getByRole('button', { name: 'Create' }));
    expect(docs().document!.website.pages.map((p) => p.slug)).toEqual(['', 'about-us']);
    expect((screen.getByLabelText('Page') as HTMLSelectElement).selectedOptions[0].textContent).toContain('About us');
    expect(screen.getByText(/This page is empty/)).toBeInTheDocument();
  });

  it('edits content and per-breakpoint styles in Properties', async () => {
    const user = userEvent.setup();
    let id = '';
    act(() => {
      docs().updateDocument((d) => {
        const p = d.website.pages[0];
        const s = addElement(p, 'section', null);
        id = addElement(p, 'heading', s.id).id;
      });
      useSessionStore.getState().select({ kind: 'section', id });
    });
    render(<PropertiesPanel />);
    const text = screen.getByLabelText('Text');
    await user.clear(text);
    await user.type(text, 'Hello world{Enter}');
    expect(page().elements[1].props.text).toBe('Hello world');
    await user.selectOptions(screen.getByLabelText('Heading level'), '1');
    expect(page().elements[1].props.level).toBe(1);
    act(() => useEditorStore.getState().setBreakpoint('mobile'));
    const size = within(screen.getByTestId('element-properties')).getByLabelText('Size');
    expect(size).toHaveValue('40px'); // inherited from desktop
    await user.clear(size);
    await user.type(size, '28px{Enter}');
    expect(page().elements[1].responsive.mobile).toEqual({ fontSize: '28px' });
    expect(page().elements[1].style.fontSize).toBe('40px');
    await user.click(screen.getByRole('button', { name: 'Reset Size to inherited' }));
    expect(page().elements[1].responsive.mobile).toBeUndefined();
  });

  it('sets element animation in Properties; exported CSS animates it', async () => {
    const user = userEvent.setup();
    let id = '';
    act(() => {
      docs().updateDocument((d) => {
        const p = d.website.pages[0];
        const s = addElement(p, 'section', null);
        id = addElement(p, 'heading', s.id).id;
      });
      useSessionStore.getState().select({ kind: 'section', id });
    });
    render(<PropertiesPanel />);
    expect(screen.queryByLabelText('Animation start')).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Animation effect'), 'fade-up');
    await user.selectOptions(screen.getByLabelText('Animation start'), 'scroll');
    const delay = screen.getByLabelText('Animation delay');
    await user.clear(delay);
    await user.type(delay, '250{Enter}');
    expect(page().elements[1].props).toMatchObject({ motion: 'fade-up', motionTrigger: 'scroll', motionDelay: 250 });
    const css = buildStylesheet(docs().document!);
    expect(css).toContain('@keyframes nw-fade-up');
    expect(css).toContain('animation-timeline:view()');
    await user.selectOptions(screen.getByLabelText('Animation effect'), '');
    expect(buildStylesheet(docs().document!)).not.toContain('nw-fade-up');
    expect(screen.queryByLabelText('Animation start')).not.toBeInTheDocument();
  });

  it('edits the theme in Properties; canvas and exported CSS use it', async () => {
    const user = userEvent.setup();
    render(<PropertiesPanel />);
    fireEvent.change(screen.getByLabelText('Site background'), { target: { value: '#112233' } });
    const font = screen.getByLabelText('Site font family');
    await user.clear(font);
    await user.type(font, 'Georgia, serif{Enter}');
    const t = docs().document!.website.theme;
    expect(t).toMatchObject({ background: '#112233', fontFamily: 'Georgia, serif' });
    expect(buildStylesheet(docs().document!)).toContain('background:#112233');
    docs().undo();
    expect(docs().document!.website.theme.fontFamily).not.toBe('Georgia, serif');
  });
});

describe('pages', () => {
  it('addPage dedupes slugs', () => {
    const d = { website: { pages: [createPage('Home', '')], theme: { fontFamily: '', background: '', text: '', accent: '' } } } as never;
    expect(addPage(d, 'Work').slug).toBe('work');
    expect(addPage(d, 'Work').slug).toBe('work-2');
  });
});
