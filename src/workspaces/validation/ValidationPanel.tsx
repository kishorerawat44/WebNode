import { useMemo } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useDocumentStore } from '../../core/store/documentStore';
import { findReferenceIssues } from '../../core/document/validate';

/**
 * Validation panel (§6.2, §11). Runs the document reference checks on the
 * open project — graph connections to missing nodes, missing or cyclic
 * object parents, animation tracks targeting missing entities — and lists
 * every issue found. Wire type checks, cycles and node errors are
 * reported live in the Node Editor; publish checks in the Export
 * workspace — the panel points there.
 */
export function ValidationPanel() {
  const document = useDocumentStore((s) => s.document);
  const issues = useMemo(() => (document ? findReferenceIssues(document) : []), [document]);

  return (
    <div className="flex h-full flex-col" data-testid="validation-panel">
      <div className="flex items-center justify-between border-b border-border-base px-3 py-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-text-muted">Validation</h2>
        {document && (
          <span className="font-numeric text-xs text-text-muted">
            {issues.length === 0 ? 'No issues' : `${issues.length} issue${issues.length === 1 ? '' : 's'}`}
          </span>
        )}
      </div>
      <div className="flex-1 overflow-y-auto p-3">
        {!document ? (
          <p className="text-sm text-text-secondary">Open a project to see validation results.</p>
        ) : issues.length === 0 ? (
          <div className="flex flex-col gap-1">
            <p className="flex items-center gap-2 text-sm text-text-secondary">
              <CheckCircle2 size={16} className="shrink-0 text-success" />
              No issues found — all connections, parents and animation targets resolve.
            </p>
            <p className="text-xs text-text-muted">
              Node wiring errors are shown in the Node Editor status bar, and publish checks (missing assets, empty pages) in the Export workspace.
            </p>
          </div>
        ) : (
          <ul className="flex flex-col gap-1.5" aria-label="Validation issues">
            {issues.map((issue, index) => (
              <li
                key={`${issue.path}-${index}`}
                className="flex items-start gap-2 rounded-control bg-elevated px-3 py-2 text-sm text-text-primary"
              >
                <AlertTriangle size={14} className="mt-0.5 shrink-0 text-warning" />
                <span>
                  {issue.message}
                  <span className="ml-2 font-numeric text-xs text-text-muted">{issue.path}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
