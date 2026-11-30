import { useDocumentStore } from '../core/store/documentStore';
import { useSessionStore } from '../core/store/sessionStore';

/**
 * Status bar (§4.1) — selection summary, save state, and document
 * schema version. All values are read from the real stores.
 */
export function StatusBar() {
  const document = useDocumentStore((s) => s.document);
  const dirty = useDocumentStore((s) => s.dirty);
  const busy = useDocumentStore((s) => s.busy);
  const selection = useSessionStore((s) => s.selection);

  const selectionText = selection
    ? `${selection.kind}: ${selection.id}`
    : 'No selection';

  const saveText =
    busy === 'saving'
      ? 'Saving…'
      : busy === 'opening'
        ? 'Opening…'
        : busy === 'creating'
          ? 'Creating…'
          : dirty
            ? 'Unsaved changes'
            : document
              ? 'All changes saved'
              : 'No project open';

  return (
    <footer className="flex h-6 shrink-0 items-center justify-between border-t border-border-base bg-panel px-3 font-numeric text-[11px] text-text-muted">
      <span>{selectionText}</span>
      <span>{saveText}</span>
      <span>{document ? `Project schema v${document.meta.schemaVersion}` : ''}</span>
    </footer>
  );
}
