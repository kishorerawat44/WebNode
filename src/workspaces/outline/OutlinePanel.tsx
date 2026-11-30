/**
 * Outline panel (§4.1) — the document's structure: the scene hierarchy
 * (select, multi-select, rename, show/hide, lock, collapse), the active
 * page's element tree and the node graph. Everything selects through the
 * shared session selection.
 */
import { useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import {
  Box,
  Camera,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Folder,
  Layers,
  Lightbulb,
  Lock,
  Package,
  Type,
  Unlock,
  Workflow,
} from 'lucide-react';
import type { ProjectDocument, SceneObject } from '../../core/document/types';
import { useDocumentStore } from '../../core/store/documentStore';
import { useEditorStore } from '../../core/store/editorStore';
import { useSessionStore, type SelectionKind } from '../../core/store/sessionStore';
import { childObjects } from '../../core/document/queries';
import { ELEMENT_LABELS } from '../../core/document/factory';
import { cn } from '../../ui/cn';
import { deleteSelectedObjects, setObjectProp } from '../viewport/sceneActions';

const EMPTY_IDS: string[] = [];

const ICONS: Record<SceneObject['kind'], typeof Box> = {
  mesh: Box,
  model: Package,
  group: Folder,
  camera: Camera,
  light: Lightbulb,
  text: Type,
};

function useSelect(kind: SelectionKind) {
  const select = useSessionStore((s) => s.select);
  const toggle = useSessionStore((s) => s.toggleSelect);
  return (id: string, e: MouseEvent) => (e.shiftKey || e.ctrlKey || e.metaKey ? toggle({ kind, id }) : select({ kind, id }));
}

function ObjectRow({ doc, obj, depth }: { doc: ProjectDocument; obj: SceneObject; depth: number }) {
  const [open, setOpen] = useState(true);
  const [renaming, setRenaming] = useState(false);
  const selected = useSessionStore((s) => s.selection?.kind === 'object' && s.selected.includes(obj.id));
  const onSelect = useSelect('object');
  const children = childObjects(doc, obj.id);
  const Icon = ICONS[obj.kind];
  return (
    <li>
      <div
        role="treeitem"
        aria-selected={selected}
        aria-expanded={children.length ? open : undefined}
        className={cn(
          'group flex h-6 cursor-default items-center gap-1 rounded-control pr-1 text-xs',
          selected ? 'bg-accent-soft text-text-primary' : 'text-text-secondary hover:bg-hover',
          !obj.visible && 'opacity-50',
        )}
        style={{ paddingLeft: 4 + depth * 12 }}
        onClick={(e) => onSelect(obj.id, e)}
        onDoubleClick={() => setRenaming(true)}
        data-testid="outline-object"
      >
        <button
          type="button"
          aria-label={open ? 'Collapse' : 'Expand'}
          className={cn('text-text-muted', !children.length && 'invisible')}
          onClick={(e) => {
            e.stopPropagation();
            setOpen(!open);
          }}
        >
          {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        </button>
        <Icon size={13} className="flex-none text-text-muted" />
        {renaming ? (
          <input
            autoFocus
            aria-label="Object name"
            defaultValue={obj.name}
            maxLength={120}
            className="min-w-0 flex-1 rounded-control border border-accent bg-canvas px-1 text-xs text-text-primary focus:outline-none"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
              e.stopPropagation();
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') setRenaming(false);
            }}
            onBlur={(e) => {
              setRenaming(false);
              const v = e.currentTarget.value.trim();
              if (v && v !== obj.name) setObjectProp(obj.id, 'name', v);
            }}
          />
        ) : (
          <span className="min-w-0 flex-1 truncate">{obj.name}</span>
        )}
        {doc.scene.activeCameraId === obj.id && <span className="text-[10px] text-success">active</span>}
        <button
          type="button"
          aria-label={obj.visible ? `Hide ${obj.name}` : `Show ${obj.name}`}
          className={cn('text-text-muted hover:text-text-primary', obj.visible && 'opacity-0 group-hover:opacity-100')}
          onClick={(e) => {
            e.stopPropagation();
            setObjectProp(obj.id, 'visible', !obj.visible);
          }}
        >
          {obj.visible ? <Eye size={12} /> : <EyeOff size={12} />}
        </button>
        <button
          type="button"
          aria-label={obj.locked ? `Unlock ${obj.name}` : `Lock ${obj.name}`}
          className={cn('text-text-muted hover:text-text-primary', !obj.locked && 'opacity-0 group-hover:opacity-100')}
          onClick={(e) => {
            e.stopPropagation();
            setObjectProp(obj.id, 'locked', !obj.locked);
          }}
        >
          {obj.locked ? <Lock size={12} /> : <Unlock size={12} />}
        </button>
      </div>
      {open && children.length > 0 && (
        <ul role="group">
          {children.map((c) => (
            <ObjectRow key={c.id} doc={doc} obj={c} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
}

function ElementRows({ doc }: { doc: ProjectDocument }) {
  const activePageId = useEditorStore((s) => s.activePageId);
  const page = doc.website.pages.find((p) => p.id === activePageId) ?? doc.website.pages[0];
  const selectedIds = useSessionStore((s) => (s.selection?.kind === 'section' ? s.selected : EMPTY_IDS));
  const onSelect = useSelect('section');
  if (!page) return <p className="px-2 text-xs text-text-muted">No pages.</p>;
  const byId = new Map(page.elements.map((e) => [e.id, e]));
  const render = (ids: string[], depth: number): ReactNode =>
    ids.map((id) => {
      const el = byId.get(id);
      if (!el) return null;
      return (
        <li key={id}>
          <div
            role="treeitem"
            aria-selected={selectedIds.includes(id)}
            className={cn(
              'flex h-6 items-center gap-1 rounded-control pr-1 text-xs',
              selectedIds.includes(id) ? 'bg-accent-soft text-text-primary' : 'text-text-secondary hover:bg-hover',
              !el.visible && 'opacity-50',
            )}
            style={{ paddingLeft: 8 + depth * 12 }}
            onClick={(e) => onSelect(id, e)}
          >
            <span className="min-w-0 flex-1 truncate">{el.name}</span>
            <span className="text-[10px] text-text-muted">{ELEMENT_LABELS[el.type]}</span>
          </div>
          {el.children.length > 0 && <ul role="group">{render(el.children, depth + 1)}</ul>}
        </li>
      );
    });
  return (
    <>
      <p className="px-2 pb-0.5 text-[10px] text-text-muted">Page: {page.name}</p>
      {page.root.length === 0 ? <p className="px-2 text-xs text-text-muted">No elements yet.</p> : <ul role="tree">{render(page.root, 0)}</ul>}
    </>
  );
}

function Group({ icon, title, count, children }: { icon: ReactNode; title: string; count: number; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="mb-2">
      <button
        type="button"
        className="flex w-full items-center gap-1.5 px-1 py-1 text-[11px] font-semibold uppercase tracking-wide text-text-muted hover:text-text-secondary"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        {icon}
        {title}
        <span className="ml-auto font-numeric">{count}</span>
      </button>
      {open && children}
    </div>
  );
}

export function OutlinePanel() {
  const doc = useDocumentStore((s) => s.document);
  const nodeSel = useSessionStore((s) => (s.selection?.kind === 'node' ? s.selected : EMPTY_IDS));
  const onSelectNode = useSelect('node');

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-border-base px-3 py-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-text-muted">Outline</h2>
      </div>
      <div
        className="flex-1 overflow-y-auto p-2"
        tabIndex={0}
        onKeyDown={(e) => {
          if ((e.target as HTMLElement).closest('input')) return;
          if (e.key === 'Delete' && useSessionStore.getState().selection?.kind === 'object') {
            e.preventDefault();
            deleteSelectedObjects();
          }
        }}
      >
        {!doc ? (
          <p className="px-1 py-2 text-xs text-text-muted">Open a project to see its structure.</p>
        ) : (
          <>
            <Group icon={<Box size={12} />} title="Scene" count={doc.scene.objects.length}>
              {doc.scene.objects.length === 0 ? (
                <p className="px-2 text-xs text-text-muted">No objects yet — add one from the 3D viewport.</p>
              ) : (
                <ul role="tree" aria-label="Scene hierarchy">
                  {childObjects(doc, null).map((o) => (
                    <ObjectRow key={o.id} doc={doc} obj={o} depth={0} />
                  ))}
                </ul>
              )}
            </Group>
            <Group icon={<Layers size={12} />} title="Website" count={doc.website.pages.reduce((n, p) => n + p.elements.length, 0)}>
              <ElementRows doc={doc} />
            </Group>
            <Group icon={<Workflow size={12} />} title="Node graph" count={doc.nodeGraph.nodes.length}>
              {doc.nodeGraph.nodes.length === 0 ? (
                <p className="px-2 text-xs text-text-muted">No nodes yet.</p>
              ) : (
                <ul role="tree" aria-label="Nodes">
                  {doc.nodeGraph.nodes.map((n) => (
                    <li
                      key={n.id}
                      role="treeitem"
                      aria-selected={nodeSel.includes(n.id)}
                      className={cn(
                        'flex h-6 items-center rounded-control px-2 text-xs',
                        nodeSel.includes(n.id) ? 'bg-accent-soft text-text-primary' : 'text-text-secondary hover:bg-hover',
                      )}
                      onClick={(e) => onSelectNode(n.id, e)}
                    >
                      {n.type}
                    </li>
                  ))}
                </ul>
              )}
            </Group>
          </>
        )}
      </div>
    </div>
  );
}
