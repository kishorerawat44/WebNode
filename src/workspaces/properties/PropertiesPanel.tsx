import { useDocumentStore } from '../../core/store/documentStore';
import { useSessionStore } from '../../core/store/sessionStore';
import { cn } from '../../ui/cn';

/**
 * Properties panel (§5.7) — edits the current selection and always writes
 * to the document model. Phase 3.1: the panel is a real host with the
 * documented no-selection state; typed editors for each selection kind
 * ship with their workspaces (3D objects → Phase 8+, nodes → Phase 5+,
 * sections → Phase 17+, animation → Phase 11+).
 */
export function PropertiesPanel() {
  const selection = useSessionStore((s) => s.selection);
  const document = useDocumentStore((s) => s.document);

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-border-base px-3 py-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
          Properties
        </h2>
      </div>
      <div className="flex-1 overflow-y-auto">
        {!selection ? (
          <div className="p-3">
            <p className="text-sm text-text-secondary">
              Select an object, node, section, track, or asset to edit its properties.
            </p>
            <p className="mt-2 text-xs text-text-muted">
              Properties always reflects the current selection across every panel.
            </p>
            {document && (
              <p className="mt-3 font-numeric text-xs text-text-muted">
                Document: {document.meta.name} · schema v{document.meta.schemaVersion}
              </p>
            )}
          </div>
        ) : (
          <div className="p-3">
            <div
              className={cn(
                'mb-3 rounded-panel border border-accent/40 bg-accent-soft px-3 py-2',
              )}
            >
              <p className="text-xs font-semibold capitalize text-text-primary">
                {selection.kind} · {selection.id}
              </p>
              <p className="mt-0.5 text-xs text-text-secondary">
                Typed editors for this selection type ship with its workspace implementation.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
