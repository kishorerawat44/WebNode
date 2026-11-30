import { FolderOpen } from 'lucide-react';
import { useDocumentStore } from '../../core/store/documentStore';
import { useSessionStore } from '../../core/store/sessionStore';
import { cn } from '../../ui/cn';
import { AssetThumb, assetSummary } from './AssetBrowser';

const EMPTY_IDS: string[] = [];

/** Compact Assets tab of the right dock: the project's assets, selectable. */
export function AssetsDockPanel() {
  const assets = useDocumentStore((s) => s.document?.assets) ?? [];
  const selected = useSessionStore((s) => (s.selection?.kind === 'asset' ? s.selected : EMPTY_IDS));
  const select = useSessionStore((s) => s.select);
  const setWorkspace = useSessionStore((s) => s.setWorkspace);
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-border-base px-3 py-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-text-muted">Assets</h2>
        <button type="button" className="text-[11px] text-accent hover:underline" onClick={() => setWorkspace('assets')}>
          Open browser
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-2">
        {assets.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-4 text-center text-xs text-text-muted">
            <FolderOpen size={32} strokeWidth={1.5} />
            No assets yet. Import images and models in the Assets workspace.
          </div>
        ) : (
          <ul className="flex flex-col gap-1">
            {assets.map((a) => (
              <li
                key={a.id}
                className={cn('flex cursor-default items-center gap-2 rounded-control p-1', selected.includes(a.id) ? 'bg-accent-soft' : 'hover:bg-hover')}
                onClick={() => select({ kind: 'asset', id: a.id })}
              >
                <div className="size-9 flex-none overflow-hidden rounded-control bg-canvas">
                  <AssetThumb asset={a} />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs text-text-primary">{a.name}</p>
                  <p className="truncate text-[10px] text-text-muted">{assetSummary(a)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
