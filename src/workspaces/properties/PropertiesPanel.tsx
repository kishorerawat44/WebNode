import { useDocumentStore } from '../../core/store/documentStore';
import { useSessionStore } from '../../core/store/sessionStore';
import { findObject } from '../../core/document/queries';
import { ObjectProperties } from './ObjectProperties';
import { NodeProperties } from './NodeProperties';
import { KeyframeProperties } from './KeyframeProperties';
import { ElementPropertiesSlot, AssetPropertiesSlot } from './slots';
import { SiteThemeSection } from '../canvas/SiteThemeSection';
import { SceneEnvironmentSection } from './SceneEnvironmentSection';

/**
 * Properties panel (§5.7) — typed editors for the current selection; every
 * change is an undoable document edit.
 */
export function PropertiesPanel() {
  const selection = useSessionStore((s) => s.selection);
  const selected = useSessionStore((s) => s.selected);
  const document = useDocumentStore((s) => s.document);

  let body;
  if (!selection || !document) {
    body = (
      <>
      <div className="p-3">
        <p className="text-sm text-text-secondary">Select an object, node, section, keyframe, or asset to edit its properties.</p>
        {document && (
          <p className="mt-3 font-numeric text-xs text-text-muted">
            Document: {document.meta.name} · schema v{document.meta.schemaVersion}
          </p>
        )}
      </div>
      {document && <SceneEnvironmentSection doc={document} />}
      {document && <SiteThemeSection doc={document} />}
      </>
    );
  } else if (selection.kind === 'object') {
    const obj = findObject(document, selection.id);
    body = obj ? <ObjectProperties doc={document} obj={obj} /> : null;
  } else if (selection.kind === 'node') {
    body = <NodeProperties doc={document} id={selection.id} />;
  } else if (selection.kind === 'keyframe') {
    body = <KeyframeProperties doc={document} ids={selected} />;
  } else if (selection.kind === 'section') {
    body = <ElementPropertiesSlot doc={document} id={selection.id} />;
  } else if (selection.kind === 'asset') {
    body = <AssetPropertiesSlot doc={document} id={selection.id} />;
  } else {
    body = <p className="p-3 text-xs text-text-muted">{selection.kind} selected.</p>;
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-border-base px-3 py-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-text-muted">Properties</h2>
        {selected.length > 1 && <span className="text-[11px] text-text-muted">{selected.length} selected · editing primary</span>}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">{body}</div>
    </div>
  );
}
