import { FolderOpen } from 'lucide-react';
import { EmptyState } from '../../ui/EmptyState';

/**
 * Compact Assets tab of the right dock (§4.1). Phase 3.1: honest empty
 * state; the full asset browser lands in Phase 9.
 */
export function AssetsDockPanel() {
  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-border-base px-3 py-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-text-muted">Assets</h2>
      </div>
      <div className="flex-1">
        <EmptyState
          icon={<FolderOpen size={40} strokeWidth={1.5} />}
          title="No assets"
          description="Imported assets appear here, organized by category."
        />
      </div>
    </div>
  );
}
