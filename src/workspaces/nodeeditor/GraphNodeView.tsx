/**
 * Node card: category-coloured header, typed input/output handles, inline
 * values for unconnected inputs, params, and the debug overlay (live output
 * values, per-node evaluate time, diagnostics).
 */
import { memo } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { AlertTriangle, ChevronDown, ChevronRight, CircleAlert, Clock } from 'lucide-react';
import { useDocumentStore } from '../../core/store/documentStore';
import { isValueOfType, type ParamSpec, type ParamValue, type ResolvedPort } from '../../engine/lab';
import { nodePorts } from '../../engine/graphOps';
import { CATEGORY_COLORS, PORT_COLORS } from '../../engine/registry';
import { editorRuntime, useRuntimeStore } from '../../runtime/editorRuntime';
import { cn } from '../../ui/cn';
import { setCollapsed } from './actions';
import { InlineInput, ParamField } from './ParamField';
import { formatMs, formatValue } from './format';
import { useNodeEditorView } from './viewStore';

export type GraphNodeData = { nodeId: string };
export type GraphFlowNode = Node<GraphNodeData, 'graph'>;

const HANDLE = '!size-2.5 !border-2 !border-elevated';

function PortHandle({ port, type, connected }: { port: ResolvedPort; type: 'source' | 'target'; connected: boolean }) {
  return (
    <Handle
      id={port.id}
      type={type}
      position={type === 'target' ? Position.Left : Position.Right}
      className={cn(HANDLE, type === 'target' ? '!-left-[5px]' : '!-right-[5px]')}
      style={{ background: connected ? PORT_COLORS[port.type] : 'var(--color-canvas)', borderColor: PORT_COLORS[port.type] }}
      title={`${port.label} · ${port.type}`}
      data-port-type={port.type}
    />
  );
}

function GraphNodeViewImpl({ data, selected }: NodeProps<GraphFlowNode>) {
  const node = useDocumentStore((s) => s.document?.nodeGraph.nodes.find((n) => n.id === data.nodeId));
  const edges = useDocumentStore((s) => s.document?.nodeGraph.edges);
  const showValues = useNodeEditorView((s) => s.showValues);
  useRuntimeStore((s) => s.version); // live debug refresh (~10 Hz)
  if (!node) return null;

  const { inputs, outputs, def } = nodePorts(node);
  const controller = editorRuntime.runtime?.graph;
  const diagnostics = controller?.diagnostics().filter((d) => d.nodeId === node.id) ?? [];
  const errors = diagnostics.filter((d) => d.severity === 'error');
  const warnings = diagnostics.filter((d) => d.severity === 'warning');
  const values = controller?.outputs(node.id);
  const ms = controller?.nodeTime(node.id);
  const active = controller?.isActive(node.id) ?? true;
  const connectedIn = new Set((edges ?? []).filter((e) => e.target === node.id).map((e) => e.targetPort));
  const connectedOut = new Set((edges ?? []).filter((e) => e.source === node.id).map((e) => e.sourcePort));
  const color = def ? CATEGORY_COLORS[def.category] : 'var(--color-danger)';
  const params = node.params as Record<string, ParamValue>;
  const visibleParams: ParamSpec[] = def ? [...def.params] : [];

  return (
    <div
      className={cn(
        'w-60 rounded-overlay border bg-elevated text-xs shadow-lg',
        selected ? 'border-accent ring-1 ring-accent' : errors.length ? 'border-danger' : 'border-border-base',
        !active && 'opacity-80',
      )}
      data-testid="graph-node"
      data-node-id={node.id}
      data-node-type={node.type}
    >
      <div
        className="flex items-center gap-1.5 rounded-t-overlay border-b border-border-base px-2 py-1.5"
        style={{ boxShadow: `inset 3px 0 0 ${color}` }}
      >
        <button
          type="button"
          className="nodrag text-text-muted hover:text-text-primary"
          aria-label={node.collapsed ? 'Expand node' : 'Collapse node'}
          onClick={() => setCollapsed([node.id])}
        >
          {node.collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
        </button>
        <span className="min-w-0 flex-1 truncate font-medium text-text-primary" title={def?.description}>
          {def?.label ?? `Unknown node (${node.type})`}
        </span>
        {errors.length > 0 && (
          <span title={errors.map((d) => d.message).join('\n')} className="text-danger" data-testid="node-error">
            <CircleAlert size={13} />
          </span>
        )}
        {errors.length === 0 && warnings.length > 0 && (
          <span title={warnings.map((d) => d.message).join('\n')} className="text-warning">
            <AlertTriangle size={13} />
          </span>
        )}
      </div>

      {node.collapsed ? (
        <div className="relative h-3">
          {inputs.map((p) => (
            <PortHandle key={p.id} port={p} type="target" connected={connectedIn.has(p.id)} />
          ))}
          {outputs.map((p) => (
            <PortHandle key={p.id} port={p} type="source" connected={connectedOut.has(p.id)} />
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-1 py-1.5">
          {outputs.map((p) => (
            <div key={p.id} className="relative flex items-center justify-end gap-2 px-3">
              {showValues && (
                <span className="min-w-0 truncate font-mono text-[10px] text-text-muted" data-testid="output-value">
                  {formatValue(values?.[p.id])}
                </span>
              )}
              <span className="text-text-secondary">{p.label}</span>
              <PortHandle port={p} type="source" connected={connectedOut.has(p.id)} />
            </div>
          ))}
          {inputs.map((p) => {
            const connected = connectedIn.has(p.id);
            const inline = params[p.id];
            return (
              <div key={p.id} className="relative flex min-h-5 items-center gap-2 px-3">
                <PortHandle port={p} type="target" connected={connected} />
                <span className={cn('flex-none', p.required && !connected ? 'text-warning' : 'text-text-secondary')}>
                  {p.label}
                  {p.required && !connected ? ' *' : ''}
                </span>
                {!connected && !p.required && (
                  <span className="ml-auto">
                    <InlineInput
                      nodeId={node.id}
                      portId={p.id}
                      label={p.label}
                      type={p.type}
                      value={isValueOfType(inline, p.type) || typeof inline === 'number' ? (inline as never) : undefined}
                    />
                  </span>
                )}
              </div>
            );
          })}
          {visibleParams.length > 0 && (
            <div className="mt-1 flex flex-col gap-1 border-t border-border-base px-2 pt-1.5">
              {visibleParams.map((spec) => (
                <ParamField key={spec.id} nodeId={node.id} spec={spec} value={params[spec.id]} />
              ))}
            </div>
          )}
          {showValues && (
            <div className="flex items-center gap-1 px-2 pt-0.5 text-[10px] text-text-muted">
              <Clock size={10} />
              <span data-testid="node-time">{active ? formatMs(ms) : 'inactive'}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export const GraphNodeView = memo(GraphNodeViewImpl);
