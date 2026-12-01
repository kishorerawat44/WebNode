/**
 * Website Canvas workspace (§5.2): pages, element insertion, selection,
 * reordering and the desktop / tablet / mobile frames. Element details are
 * edited in Properties (ElementProperties).
 */
import { useState, type DragEvent, type KeyboardEvent } from 'react';
import { ChevronDown, ChevronUp, Copy, LayoutTemplate, Monitor, Plus, Smartphone, Tablet, Trash2, Pencil, FilePlus2, Sparkles } from 'lucide-react';
import type { BreakpointKey, ElementType } from '../../core/document/types';
import { BREAKPOINT_WIDTHS } from '../../core/document/types';
import { ELEMENT_LABELS } from '../../core/document/factory';
import { useDocumentStore } from '../../core/store/documentStore';
import { useEditorStore } from '../../core/store/editorStore';
import { useSessionStore } from '../../core/store/sessionStore';
import { assetUrl, useAssetUrls } from '../../runtime/assets/assetRuntime';
import { PageView } from '../../website/PageView';
import { ContextMenu } from '../../ui/ContextMenu';
import { IconButton } from '../../ui/IconButton';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { cn } from '../../ui/cn';
import { EmptyWorkspaceScreen } from '../empty/EmptyWorkspaceScreen';
import { droppedPreset, insertSectionPreset, isPresetDrag } from '../../presets/presetActions';
import {
  activePage,
  addElementOfType,
  createPageNamed,
  deletePage,
  deleteSelectedElements,
  duplicateSelectedElements,
  insertStarterLayout,
  renamePage,
  shiftSelected,
} from './canvasActions';

const EMPTY: string[] = [];
const ADDABLE: ElementType[] = ['section', 'container', 'heading', 'text', 'image', 'button', 'link', 'navigation', 'card', 'scene3d', 'video', 'spacer'];
const BP_ICONS = { desktop: Monitor, tablet: Tablet, mobile: Smartphone } as const;

/**
 * Where a section preset dropped at `clientY` over `target` goes: before
 * or after the top-level section under the cursor (end of page otherwise).
 */
export function canvasDropPoint(target: Element | null, clientY: number): { elementId: string | null; after: boolean } {
  let top = target?.closest('[data-element-id]') ?? null;
  for (let up = top?.parentElement?.closest('[data-element-id]'); up; up = up.parentElement?.closest('[data-element-id]')) top = up;
  if (!top) return { elementId: null, after: true };
  const r = top.getBoundingClientRect();
  return { elementId: top.getAttribute('data-element-id'), after: clientY > r.top + r.height / 2 };
}

export function WebsiteCanvas() {
  const [dropping, setDropping] = useState(false);
  const doc = useDocumentStore((s) => s.document);
  useEditorStore((s) => s.activePageId);
  const breakpoint = useEditorStore((s) => s.breakpoint);
  const setBreakpoint = useEditorStore((s) => s.setBreakpoint);
  const zoom = useEditorStore((s) => s.canvasZoom);
  const setZoom = useEditorStore((s) => s.setCanvasZoom);
  const setActivePage = useEditorStore((s) => s.setActivePage);
  const selected = useSessionStore((s) => (s.selection?.kind === 'section' ? s.selected : EMPTY));
  const select = useSessionStore((s) => s.select);
  const toggle = useSessionStore((s) => s.toggleSelect);
  useAssetUrls((s) => s.version);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [pageDialog, setPageDialog] = useState<{ mode: 'new' | 'rename'; name: string } | null>(null);

  if (!doc) {
    return <EmptyWorkspaceScreen icon={LayoutTemplate} title="Website Canvas" description="Open or create a project to build its website." />;
  }
  const page = activePage(doc);
  if (!page) return null;
  const none = selected.length === 0;

  const onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input, select, textarea')) return;
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Delete' || e.key === 'Backspace') deleteSelectedElements();
    else if (mod && e.key.toLowerCase() === 'd') duplicateSelectedElements();
    else if (e.altKey && e.key === 'ArrowUp') shiftSelected(-1);
    else if (e.altKey && e.key === 'ArrowDown') shiftSelected(1);
    else if (e.key === 'Escape') select(null);
    else return;
    e.preventDefault();
  };

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="website-canvas">
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-border-base bg-panel px-2 text-xs">
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-control bg-accent-soft px-2 py-1 font-medium text-accent hover:bg-accent/20"
          aria-haspopup="menu"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setMenu({ x: r.left, y: r.bottom + 4 });
          }}
        >
          <Plus size={14} /> Add element
        </button>
        <div className="mx-1 h-5 border-l border-border-base" />
        <select
          aria-label="Page"
          className="max-w-36 rounded-control border border-border-base bg-canvas px-1 py-0.5 text-text-primary"
          value={page.id}
          onChange={(e) => setActivePage(e.target.value)}
        >
          {doc.website.pages.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} (/{p.slug})
            </option>
          ))}
        </select>
        <IconButton label="New page" onClick={() => setPageDialog({ mode: 'new', name: 'New page' })}>
          <FilePlus2 size={15} />
        </IconButton>
        <IconButton label="Rename page" onClick={() => setPageDialog({ mode: 'rename', name: page.name })}>
          <Pencil size={14} />
        </IconButton>
        <IconButton label="Delete page" disabled={doc.website.pages.length <= 1} disabledReason="A website needs at least one page" onClick={() => deletePage(page.id)}>
          <Trash2 size={14} />
        </IconButton>
        <div className="mx-1 h-5 border-l border-border-base" />
        <IconButton label="Move up (Alt+↑)" disabled={none} disabledReason="Select an element" onClick={() => shiftSelected(-1)}>
          <ChevronUp size={16} />
        </IconButton>
        <IconButton label="Move down (Alt+↓)" disabled={none} disabledReason="Select an element" onClick={() => shiftSelected(1)}>
          <ChevronDown size={16} />
        </IconButton>
        <IconButton label="Duplicate (Ctrl+D)" disabled={none} disabledReason="Select an element" onClick={duplicateSelectedElements}>
          <Copy size={15} />
        </IconButton>
        <IconButton label="Delete (Del)" disabled={none} disabledReason="Select an element" onClick={deleteSelectedElements}>
          <Trash2 size={15} />
        </IconButton>
        <div className="flex-1" />
        <div className="flex rounded-control border border-border-base" role="group" aria-label="Breakpoint">
          {(Object.keys(BP_ICONS) as BreakpointKey[]).map((bp) => {
            const Icon = BP_ICONS[bp];
            return (
              <button
                key={bp}
                type="button"
                aria-label={`${bp[0].toUpperCase()}${bp.slice(1)} (${BREAKPOINT_WIDTHS[bp]}px)`}
                aria-pressed={breakpoint === bp}
                title={`${bp} — ${BREAKPOINT_WIDTHS[bp]}px`}
                className={cn('px-2 py-1', breakpoint === bp ? 'bg-active text-accent' : 'text-text-secondary hover:bg-hover')}
                onClick={() => setBreakpoint(bp)}
              >
                <Icon size={15} />
              </button>
            );
          })}
        </div>
        <select aria-label="Canvas zoom" className="rounded-control border border-border-base bg-canvas px-1 py-0.5" value={zoom} onChange={(e) => setZoom(Number(e.target.value))}>
          {[0.25, 0.5, 0.75, 1, 1.25, 1.5].map((z) => (
            <option key={z} value={z}>
              {Math.round(z * 100)}%
            </option>
          ))}
        </select>
      </div>

      <div
        className={cn('min-h-0 flex-1 overflow-auto bg-canvas p-6 outline-none', dropping && 'ring-2 ring-inset ring-accent')}
        tabIndex={0}
        onKeyDown={onKey}
        onClick={() => select(null)}
        onDragOver={(e: DragEvent) => {
          if (!isPresetDrag(e.dataTransfer)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          setDropping(true);
        }}
        onDragLeave={(e: DragEvent) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
        }}
        onDrop={(e: DragEvent) => {
          setDropping(false);
          if (!isPresetDrag(e.dataTransfer)) return;
          e.preventDefault();
          const preset = droppedPreset(e.dataTransfer, ['section']);
          if (preset) insertSectionPreset(preset.id, canvasDropPoint(e.target as Element, e.clientY));
        }}
      >
        {page.root.length === 0 ? (
          <div className="mx-auto flex max-w-md flex-col items-center gap-3 pt-16 text-center text-sm text-text-muted" onClick={(e) => e.stopPropagation()}>
            <LayoutTemplate size={44} strokeWidth={1.25} />
            <p>This page is empty. Add a section, start from a simple layout you can edit, or drag a section preset here from the Presets rail.</p>
            <div className="flex gap-2">
              <Button variant="primary" onClick={() => addElementOfType('section')}>
                <Plus size={14} /> Add section
              </Button>
              <Button onClick={insertStarterLayout}>
                <Sparkles size={14} /> Starter layout
              </Button>
            </div>
          </div>
        ) : (
          <div
            className="mx-auto origin-top overflow-hidden rounded-panel border border-border-base shadow-lg"
            style={{ width: BREAKPOINT_WIDTHS[breakpoint] * zoom }}
            data-testid="canvas-frame"
            data-breakpoint={breakpoint}
          >
            <div style={{ width: BREAKPOINT_WIDTHS[breakpoint], transform: `scale(${zoom})`, transformOrigin: '0 0' }}>
              <PageView
                page={page}
                theme={doc.website.theme}
                breakpoint={breakpoint}
                assetUrl={assetUrl}
                selected={selected}
                onSelect={(id, e) => (e.shiftKey || e.ctrlKey || e.metaKey ? toggle({ kind: 'section', id }) : select({ kind: 'section', id }))}
              />
            </div>
          </div>
        )}
      </div>

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          label="Add element"
          onClose={() => setMenu(null)}
          items={ADDABLE.map((t) => ({ id: t, label: ELEMENT_LABELS[t], onSelect: () => void addElementOfType(t) }))}
        />
      )}
      {pageDialog && (
        <Dialog
          title={pageDialog.mode === 'new' ? 'New page' : 'Rename page'}
          width="sm"
          onClose={() => setPageDialog(null)}
          footer={
            <>
              <Button onClick={() => setPageDialog(null)}>Cancel</Button>
              <Button
                variant="primary"
                disabled={!pageDialog.name.trim()}
                onClick={() => {
                  if (pageDialog.mode === 'new') createPageNamed(pageDialog.name);
                  else renamePage(page.id, pageDialog.name);
                  setPageDialog(null);
                }}
              >
                {pageDialog.mode === 'new' ? 'Create' : 'Rename'}
              </Button>
            </>
          }
        >
          <input
            autoFocus
            aria-label="Page name"
            maxLength={80}
            className="w-full rounded-control border border-border-base bg-canvas px-2 py-1.5 text-sm text-text-primary"
            value={pageDialog.name}
            onChange={(e) => setPageDialog({ ...pageDialog, name: e.target.value })}
          />
        </Dialog>
      )}
    </div>
  );
}
