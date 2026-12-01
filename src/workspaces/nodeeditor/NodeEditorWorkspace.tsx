/**
 * Node Editor workspace (§6) — @xyflow/react canvas over the document's
 * node graph, evaluated live by the Node Lab runtime (src/engine).
 *
 * The document is the source of truth: React Flow nodes/edges are derived
 * from `document.nodeGraph` every render, and every user change is turned
 * into a document edit (drags are gestures → one undo step). Selection of
 * nodes/comments is the shared session selection; edge selection is local.
 */
import '@xyflow/react/dist/style.css';
import './nodeEditor.css';
import { useCallback, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChangeset,
  type IsValidConnection,
  type NodeChangeset,
  type NodeTypes,
} from '@xyflow/react';
import {
  Activity,
  Eye,
  EyeOff,
  Map as MapIcon,
  MessageSquarePlus,
  Pause,
  PanelLeft,
  Play,
  Sparkles,
  Square,
  Workflow,
} from 'lucide-react';
import type { Vec2 } from '../../core/document/types';
import { useDocumentStore } from '../../core/store/documentStore';
import { useEditorStore } from '../../core/store/editorStore';
import { useSessionStore } from '../../core/store/sessionStore';
import { checkConnection, nodePorts } from '../../engine/graphOps';
import { PORT_COLORS } from '../../engine/registry';
import { editorRuntime, useRuntimeStore } from '../../runtime/editorRuntime';
import { ContextMenu, type MenuEntry } from '../../ui/ContextMenu';
import { IconButton } from '../../ui/IconButton';
import { cn } from '../../ui/cn';
import { EmptyWorkspaceScreen } from '../empty/EmptyWorkspaceScreen';
import { droppedPreset, insertInteractionPreset, isPresetDrag, selectedInteractionTarget } from '../../presets/presetActions';
import {
  addComment,
  addNode,
  connect,
  copySelection,
  cutSelection,
  deleteItems,
  deleteSelection,
  duplicateSelection,
  hasClipboard,
  moveItems,
  paste,
  selectAll,
  selectedGraphIds,
  setCollapsed,
} from './actions';
import { CommentNodeView, type CommentFlowNode } from './CommentNodeView';
import { GraphNodeView, type GraphFlowNode } from './GraphNodeView';
import { NodePalette } from './NodePalette';
import { TemplatesDialog } from './TemplatesDialog';
import { formatMs } from './format';
import { useNodeEditorView } from './viewStore';

type FlowNode = GraphFlowNode | CommentFlowNode;

const NODE_TYPES: NodeTypes = { graph: GraphNodeView, comment: CommentNodeView };

type Menu =
  | { kind: 'pane'; x: number; y: number; flow: Vec2 }
  | { kind: 'node'; x: number; y: number; id: string }
  | { kind: 'edge'; x: number; y: number; id: string }
  | { kind: 'add'; x: number; y: number; flow: Vec2 };

function NodeEditorCanvas() {
  const graph = useDocumentStore((s) => s.document?.nodeGraph);
  const beginEdit = useDocumentStore((s) => s.beginEdit);
  const commitEdit = useDocumentStore((s) => s.commitEdit);
  const selection = useSessionStore((s) => s.selection);
  const selectedIds = useSessionStore((s) => s.selected);
  const selectMany = useSessionStore((s) => s.selectMany);
  const select = useSessionStore((s) => s.select);
  const view = useNodeEditorView();
  const playing = useEditorStore((s) => s.playing);
  const setPlaying = useEditorStore((s) => s.setPlaying);
  useRuntimeStore((s) => s.version);
  const flow = useReactFlow();
  const wrapper = useRef<HTMLDivElement>(null);
  const measured = useRef(new Map<string, { width: number; height: number }>());
  const [sizeVersion, bump] = useState(0);
  const [edgeSel, setEdgeSel] = useState<string[]>([]);
  const [menu, setMenu] = useState<Menu | null>(null);
  const pointer = useRef<Vec2>({ x: 0, y: 0 });

  const nodeSel = useMemo(
    () => new Set(selection?.kind === 'node' ? selectedIds : []),
    [selection, selectedIds],
  );
  const controller = editorRuntime.runtime?.graph;
  const rejected = controller?.rejectedEdges() ?? new Map<string, string>();

  const nodes: FlowNode[] = useMemo(() => {
    if (!graph) return [];
    const list: FlowNode[] = graph.comments.map((c) => ({
      id: c.id,
      type: 'comment' as const,
      position: c.position,
      data: { commentId: c.id },
      width: c.width,
      height: c.height,
      zIndex: -1,
      selected: nodeSel.has(c.id),
      measured: { width: c.width, height: c.height },
    }));
    for (const n of graph.nodes) {
      list.push({
        id: n.id,
        type: 'graph' as const,
        position: n.position,
        data: { nodeId: n.id },
        selected: nodeSel.has(n.id),
        measured: measured.current.get(n.id),
      });
    }
    void sizeVersion; // `measured` is a ref; sizeVersion re-runs this after a size change
    return list;
  }, [graph, nodeSel, sizeVersion]);

  const edges: Edge[] = useMemo(() => {
    if (!graph) return [];
    return graph.edges.map((e) => {
      const src = graph.nodes.find((n) => n.id === e.source);
      const type = src ? nodePorts(src).outputs.find((p) => p.id === e.sourcePort)?.type : undefined;
      const bad = rejected.has(e.id);
      return {
        id: e.id,
        source: e.source,
        sourceHandle: e.sourcePort,
        target: e.target,
        targetHandle: e.targetPort,
        selected: edgeSel.includes(e.id),
        animated: type === 'trigger',
        style: {
          stroke: bad ? 'var(--color-danger)' : type ? PORT_COLORS[type] : 'var(--color-text-muted)',
          strokeWidth: edgeSel.includes(e.id) ? 3 : 2,
          strokeDasharray: bad ? '6 4' : undefined,
        },
        ariaLabel: bad ? `Rejected connection: ${rejected.get(e.id)}` : undefined,
      };
    });
  }, [graph, edgeSel, rejected]);

  const onNodesChange = useCallback(
    (changes: NodeChangeset<FlowNode>) => {
      let sizeChanged = false;
      const moves = new Map<string, Vec2>();
      let selChanged = false;
      const next = new Set(nodeSel);
      for (const c of changes) {
        if (c.type === 'dimensions' && c.dimensions && !c.resizing) {
          const prev = measured.current.get(c.id);
          if (!prev || prev.width !== c.dimensions.width || prev.height !== c.dimensions.height) {
            measured.current.set(c.id, c.dimensions);
            sizeChanged = true;
          }
        } else if (c.type === 'position' && c.position) {
          moves.set(c.id, c.position);
        } else if (c.type === 'select') {
          selChanged = true;
          if (c.selected) next.add(c.id);
          else next.delete(c.id);
        }
      }
      if (sizeChanged) bump((v) => v + 1);
      if (moves.size) moveItems(moves, true);
      if (selChanged) {
        if (next.size) selectMany('node', [...next]);
        else if (useSessionStore.getState().selection?.kind === 'node') select(null);
      }
    },
    [nodeSel, selectMany, select],
  );

  const onEdgesChange = useCallback((changes: EdgeChangeset<Edge>) => {
    setEdgeSel((prev) => {
      const next = new Set(prev);
      for (const c of changes) {
        if (c.type === 'select') {
          if (c.selected) next.add(c.id);
          else next.delete(c.id);
        }
      }
      return [...next];
    });
  }, []);

  const isValidConnection: IsValidConnection = useCallback(
    (c) => {
      const g = useDocumentStore.getState().document?.nodeGraph;
      if (!g || !c.sourceHandle || !c.targetHandle) return false;
      return checkConnection(g, c.source, c.sourceHandle, c.target, c.targetHandle).ok;
    },
    [],
  );

  const onConnect = useCallback((c: Connection) => {
    if (c.sourceHandle && c.targetHandle) connect(c.source, c.sourceHandle, c.target, c.targetHandle);
  }, []);

  const [templateAt, setTemplateAt] = useState<Vec2 | null>(null);
  const [templateId, setTemplateId] = useState<string | undefined>(undefined);
  const [dropping, setDropping] = useState(false);
  /** Interaction preset dropped on the graph: insert for the selected object, or ask for the target. */
  const onPresetDrop = useCallback(
    (e: DragEvent) => {
      setDropping(false);
      if (!isPresetDrag(e.dataTransfer)) return;
      e.preventDefault();
      const preset = droppedPreset(e.dataTransfer, ['interaction']);
      if (!preset || preset.kind !== 'interaction') return;
      const p = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY });
      const at = Number.isFinite(p.x) && Number.isFinite(p.y) ? p : { x: 0, y: 0 };
      const target = selectedInteractionTarget(preset.id);
      if (target) insertInteractionPreset(preset.id, target, at);
      else {
        setTemplateId(preset.templateId);
        setTemplateAt(at);
      }
    },
    [flow],
  );
  const centerFlow = useCallback((): Vec2 => {
    const rect = wrapper.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const p = flow.screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    return { x: p.x - 120, y: p.y - 40 };
  }, [flow]);

  const openQuickAdd = useCallback(
    (x: number, y: number) => setMenu({ kind: 'add', x, y, flow: flow.screenToFlowPosition({ x, y }) }),
    [flow],
  );

  const removeSelected = useCallback(() => {
    deleteSelection(edgeSel);
    setEdgeSel([]);
  }, [edgeSel]);

  const onKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, select, [contenteditable="true"]')) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      let handled = true;
      if (key === 'delete' || key === 'backspace') removeSelected();
      else if (mod && key === 'c') copySelection();
      else if (mod && key === 'x') cutSelection();
      else if (mod && key === 'v') paste(flow.screenToFlowPosition(pointer.current));
      else if (mod && key === 'd') duplicateSelection();
      else if (mod && key === 'a') selectAll();
      else if (!mod && key === 'f') void flow.fitView({ padding: 0.2, duration: 200 });
      else if (!mod && e.shiftKey && key === 'a') openQuickAdd(pointer.current.x, pointer.current.y);
      else if (!mod && key === 'h' && selectedGraphIds().length) setCollapsed(selectedGraphIds());
      else handled = false;
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    [flow, openQuickAdd, removeSelected],
  );

  if (!graph) return null;
  const errors = controller?.diagnostics().filter((d) => d.severity === 'error') ?? [];
  const warnings = controller?.diagnostics().filter((d) => d.severity === 'warning') ?? [];
  const stats = controller?.frameStats();
  const sel = selectedGraphIds();

  const menuItems = (): MenuEntry[] => {
    if (!menu) return [];
    if (menu.kind === 'pane') {
      return [
        { id: 'add', label: 'Add node…', shortcut: 'Shift+A', onSelect: () => setMenu({ ...menu, kind: 'add' }) },
        { id: 'comment', label: 'Add comment', onSelect: () => addComment(menu.flow) },
        'separator',
        { id: 'paste', label: 'Paste', shortcut: 'Ctrl+V', disabled: !hasClipboard(), disabledReason: 'Nothing copied', onSelect: () => paste(menu.flow) },
        { id: 'all', label: 'Select all', shortcut: 'Ctrl+A', onSelect: selectAll },
        { id: 'fit', label: 'Fit view', shortcut: 'F', onSelect: () => void flow.fitView({ padding: 0.2, duration: 200 }) },
      ];
    }
    if (menu.kind === 'edge') {
      return [{ id: 'del', label: 'Delete connection', danger: true, onSelect: () => deleteItems([menu.id]) }];
    }
    if (menu.kind === 'node') {
      const isComment = graph.comments.some((c) => c.id === menu.id);
      return [
        { id: 'dup', label: 'Duplicate', shortcut: 'Ctrl+D', onSelect: duplicateSelection },
        { id: 'copy', label: 'Copy', shortcut: 'Ctrl+C', onSelect: () => void copySelection() },
        { id: 'cut', label: 'Cut', shortcut: 'Ctrl+X', onSelect: cutSelection },
        ...(isComment
          ? []
          : [{ id: 'collapse', label: 'Collapse / expand', shortcut: 'H', onSelect: () => setCollapsed(selectedGraphIds()) } as MenuEntry]),
        'separator',
        { id: 'del', label: 'Delete', shortcut: 'Del', danger: true, onSelect: () => deleteSelection() },
      ];
    }
    return [];
  };

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="node-editor">
      <div className="flex h-9 shrink-0 items-center gap-1 border-b border-border-base bg-panel px-2">
        <IconButton label={view.paletteOpen ? 'Hide node palette' : 'Show node palette'} onClick={view.togglePalette}>
          <PanelLeft size={16} />
        </IconButton>
        <IconButton label="Add comment" onClick={() => addComment(centerFlow())}>
          <MessageSquarePlus size={16} />
        </IconButton>
        <button
          type="button"
          className="ml-1 inline-flex items-center gap-1 rounded-control bg-accent-soft px-2 py-1 text-xs font-medium text-accent hover:bg-accent/20"
          onClick={() => setTemplateAt(centerFlow())}
        >
          <Sparkles size={13} /> Interactions
        </button>
        <div className="mx-1 h-5 border-l border-border-base" />
        <IconButton label={playing ? 'Pause' : 'Play (run the graph)'} onClick={() => setPlaying(!playing)}>
          {playing ? <Pause size={16} /> : <Play size={16} />}
        </IconButton>
        <IconButton label="Stop and reset node state" onClick={() => editorRuntime.resetPlayback()}>
          <Square size={14} />
        </IconButton>
        <span className="ml-1 text-xs text-text-muted" data-testid="run-mode">
          {playing ? 'Running — node outputs drive the scene' : 'Edit mode — evaluated once per change; press Play to run'}
        </span>
        <div className="flex-1" />
        <IconButton label={view.showValues ? 'Hide debug values' : 'Show debug values'} onClick={view.toggleValues}>
          {view.showValues ? <Eye size={16} /> : <EyeOff size={16} />}
        </IconButton>
        <IconButton label={view.showMinimap ? 'Hide minimap' : 'Show minimap'} onClick={view.toggleMinimap}>
          <MapIcon size={16} />
        </IconButton>
      </div>

      {templateAt && (
        <TemplatesDialog
          origin={templateAt}
          initialTemplateId={templateId}
          onClose={() => {
            setTemplateAt(null);
            setTemplateId(undefined);
          }}
        />
      )}
      <div className="flex min-h-0 flex-1">
        {view.paletteOpen && (
          <aside className="w-56 shrink-0 border-r border-border-base bg-panel" aria-label="Node palette">
            <NodePalette onPick={(type) => addNode(type, centerFlow())} />
          </aside>
        )}
        <div
          ref={wrapper}
          className={cn('relative min-w-0 flex-1', dropping && 'ring-2 ring-inset ring-accent')}
          tabIndex={0}
          onDragOver={(e: DragEvent) => {
            if (!isPresetDrag(e.dataTransfer)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
            setDropping(true);
          }}
          onDragLeave={(e: DragEvent) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
          }}
          onDrop={onPresetDrop}
          onKeyDown={onKeyDown}
          onPointerMove={(e) => {
            pointer.current = { x: e.clientX, y: e.clientY };
          }}
          onDoubleClick={(e: ReactMouseEvent) => {
            if ((e.target as HTMLElement).classList.contains('react-flow__pane')) openQuickAdd(e.clientX, e.clientY);
          }}
        >
          <ReactFlow<FlowNode, Edge>
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            isValidConnection={isValidConnection}
            onNodeDragStart={() => beginEdit('Move nodes')}
            onNodeDragStop={() => commitEdit()}
            onSelectionDragStart={() => beginEdit('Move nodes')}
            onSelectionDragStop={() => commitEdit()}
            onPaneClick={() => {
              setEdgeSel([]);
              if (useSessionStore.getState().selection?.kind === 'node') select(null);
            }}
            onPaneContextMenu={(e) => {
              e.preventDefault();
              setMenu({ kind: 'pane', x: e.clientX, y: e.clientY, flow: flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }) });
            }}
            onNodeContextMenu={(e, node) => {
              e.preventDefault();
              if (!nodeSel.has(node.id)) select({ kind: 'node', id: node.id });
              setMenu({ kind: 'node', x: e.clientX, y: e.clientY, id: node.id });
            }}
            onEdgeContextMenu={(e, edge) => {
              e.preventDefault();
              setEdgeSel([edge.id]);
              setMenu({ kind: 'edge', x: e.clientX, y: e.clientY, id: edge.id });
            }}
            deleteKeyCode={null}
            selectionKeyCode="Shift"
            multiSelectionKeyCode={['Shift', 'Control', 'Meta']}
            zoomOnDoubleClick={false}
            minZoom={0.15}
            maxZoom={2.5}
            fitView
            fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
            forceColorMode="dark"
            className="nodeweb-flow"
            proOptions={{ hideAttribution: true }}
          >
            <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#2a2e3a" />
            <Controls showInteractive={false} position="bottom-left" />
            {view.showMinimap && <MiniMap pannable zoomable position="bottom-right" maskColor="rgba(13,14,18,0.7)" />}
          </ReactFlow>
          {graph.nodes.length === 0 && graph.comments.length === 0 && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="max-w-sm text-center text-sm text-text-muted">
                <Workflow size={40} strokeWidth={1.25} className="mx-auto mb-2" />
                Your graph is empty. Pick a node from the palette, double-click the canvas or press Shift+A to add one,
                then drag from an output to an input to connect.
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="flex h-7 shrink-0 items-center gap-3 border-t border-border-base bg-panel px-3 text-xs text-text-secondary" data-testid="graph-debug-bar">
        <span className="flex items-center gap-1">
          <Activity size={12} /> {graph.nodes.length} nodes · {graph.edges.length} wires
        </span>
        <span>{sel.length ? `${sel.length} selected` : ''}</span>
        <span>Frame {formatMs(stats?.ms)}</span>
        <button
          type="button"
          className={cn('hover:underline', errors.length ? 'text-danger' : 'text-text-muted')}
          disabled={!errors.length && !warnings.length}
          title={[...errors, ...warnings].map((d) => d.message).join('\n')}
          onClick={() => {
            const first = [...errors, ...warnings].find((d) => d.nodeId);
            if (first?.nodeId) {
              select({ kind: 'node', id: first.nodeId });
              void flow.fitView({ nodes: [{ id: first.nodeId }], duration: 200, maxZoom: 1.2 });
            }
          }}
          data-testid="graph-diagnostics"
        >
          {errors.length} errors · {warnings.length} warnings
        </button>
      </div>

      {menu && menu.kind !== 'add' && (
        <ContextMenu x={menu.x} y={menu.y} items={menuItems()} onClose={() => setMenu(null)} />
      )}
      {menu?.kind === 'add' && (
        <ContextMenu x={menu.x} y={menu.y} items={[]} onClose={() => setMenu(null)} label="Add node">
          <div className="w-64">
            <NodePalette
              compact
              autoFocus
              onClose={() => setMenu(null)}
              onPick={(type) => {
                addNode(type, menu.flow);
                setMenu(null);
                wrapper.current?.focus();
              }}
            />
          </div>
        </ContextMenu>
      )}
    </div>
  );
}

export function NodeEditorWorkspace() {
  const hasDocument = useDocumentStore((s) => s.document !== null);
  if (!hasDocument) {
    return (
      <EmptyWorkspaceScreen
        icon={Workflow}
        title="Node Editor"
        description="Open or create a project to build node graphs that drive your scene."
      />
    );
  }
  return (
    <ReactFlowProvider>
      <NodeEditorCanvas />
    </ReactFlowProvider>
  );
}
