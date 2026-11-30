import { Box, Layers, Workflow } from 'lucide-react';
import { useDocumentStore } from '../../core/store/documentStore';
import { countElements } from '../../core/document/queries';

/**
 * Outline panel (§4.1) — the document's structure tree (page → sections,
 * scene → objects, node graph → nodes). Reads real document data; the
 * tree becomes interactive (select/reorder/rename) with the owning
 * phases (Phase 8, 17, 5).
 */
export function OutlinePanel() {
  const document = useDocumentStore((s) => s.document);

  const elementCount = document ? countElements(document) : 0;
  const objects = document?.scene.objects ?? [];
  const nodes = document?.nodeGraph.nodes ?? [];

  const isEmpty = elementCount === 0 && objects.length === 0 && nodes.length === 0;

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-border-base px-3 py-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-text-muted">Outline</h2>
      </div>
      <div className="flex-1 overflow-y-auto p-2">
        {isEmpty ? (
          <p className="px-1 py-2 text-xs text-text-muted">
            The document is empty — sections, scene objects and nodes will appear here as you build.
          </p>
        ) : (
          <ul className="flex flex-col gap-1">
            <TreeRow icon={<Layers size={14} />} label="Website elements" count={elementCount} empty="No elements yet" />
            <TreeRow icon={<Box size={14} />} label="Scene objects" count={objects.length} empty="No objects yet" />
            <TreeRow icon={<Workflow size={14} />} label="Node graph" count={nodes.length} empty="No nodes yet" />
          </ul>
        )}
      </div>
    </div>
  );
}

function TreeRow({
  icon,
  label,
  count,
  empty,
}: {
  icon: React.ReactNode;
  label: string;
  count: number;
  empty: string;
}) {
  return (
    <li className="rounded-control px-2 py-1.5 text-xs">
      <span className="flex items-center gap-2 text-text-secondary">
        <span className="text-text-muted">{icon}</span>
        {label}
        <span className="ml-auto font-numeric text-text-muted">{count}</span>
      </span>
      {count === 0 && <span className="ml-5 text-text-muted">{empty}</span>}
    </li>
  );
}
