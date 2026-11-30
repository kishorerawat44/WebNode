import { CheckCircle2 } from 'lucide-react';
import { useDocumentStore } from '../../core/store/documentStore';

/**
 * Validation panel (§6.2, §11). Reads the real document state and reports
 * the graph summary. Deep graph validation (dangling edges, cycles, type
 * mismatches) ships with the graph data system in Phase 6; until then the
 * panel reports the actual graph state without implying checks that do
 * not exist yet.
 */
export function ValidationPanel() {
  const document = useDocumentStore((s) => s.document);
  const nodes = document?.nodeGraph.nodes ?? [];
  const edges = document?.nodeGraph.edges ?? [];

  const isEmpty = nodes.length === 0;

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-border-base px-3 py-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
          Validation
        </h2>
      </div>
      <div className="flex-1 overflow-y-auto p-3">
        {isEmpty ? (
          <div className="flex items-center gap-2 text-sm text-text-secondary">
            <CheckCircle2 size={16} className="text-success" />
            No issues — the node graph is empty.
          </div>
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            <li className="flex items-center justify-between rounded-control bg-elevated px-3 py-2">
              <span className="text-text-secondary">Nodes</span>
              <span className="font-numeric text-text-primary">{nodes.length}</span>
            </li>
            <li className="flex items-center justify-between rounded-control bg-elevated px-3 py-2">
              <span className="text-text-secondary">Connections</span>
              <span className="font-numeric text-text-primary">{edges.length}</span>
            </li>
            <p className="pt-1 text-xs text-text-muted">
              Deep graph validation (type checks, cycles, dangling inputs) arrives with the graph
              data system in Phase 6.
            </p>
          </ul>
        )}
      </div>
    </div>
  );
}
