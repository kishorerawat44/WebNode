/**
 * Asset Browser workspace (§9): import (picker or drop), thumbnails,
 * metadata, search and filter, replace, delete with usage report, and
 * quick actions (add model to scene, apply texture to the selected mesh).
 */
import { useMemo, useRef, useState, type DragEvent } from 'react';
import { Box, FolderOpen, Image as ImageIcon, Paintbrush, Plus, RefreshCw, Search, Trash2, Upload } from 'lucide-react';
import type { Asset } from '../../core/document/types';
import { useDocumentStore } from '../../core/store/documentStore';
import { useSessionStore } from '../../core/store/sessionStore';
import { ACCEPT, formatBytes } from '../../core/assets/formats';
import { assetUsages, deleteAssets } from '../../core/assets/assetLibrary';
import { assetUrl, useAssetUrls } from '../../runtime/assets/assetRuntime';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { IconButton } from '../../ui/IconButton';
import { cn } from '../../ui/cn';
import { EmptyWorkspaceScreen } from '../empty/EmptyWorkspaceScreen';
import { addModelToScene, applyTexture, importWithFeedback, replaceWithFeedback } from './assetActions';

type Filter = 'all' | 'image' | 'model';

export function AssetThumb({ asset, className }: { asset: Asset; className?: string }) {
  useAssetUrls((s) => s.version);
  const url = asset.kind === 'image' ? assetUrl(asset.id) : undefined;
  if (url) return <img src={url} alt="" className={cn('h-full w-full object-contain', className)} draggable={false} />;
  return (
    <div className={cn('flex h-full w-full items-center justify-center text-text-muted', className)}>
      {asset.kind === 'model' ? <Box size={32} strokeWidth={1.25} /> : <ImageIcon size={32} strokeWidth={1.25} />}
    </div>
  );
}

export function assetSummary(a: Asset): string {
  const parts = [a.mime.split('/')[1]?.replace('svg+xml', 'svg').replace('gltf-binary', 'glb').replace('gltf+json', 'gltf').toUpperCase(), formatBytes(a.size)];
  if (a.width && a.height) parts.push(`${a.width}×${a.height}`);
  if (a.kind === 'model') parts.push(`${a.nodeCount ?? 0} nodes`, `${a.animations?.length ?? 0} anim.`);
  return parts.filter(Boolean).join(' · ');
}

export function AssetBrowser() {
  const doc = useDocumentStore((s) => s.document);
  const selection = useSessionStore((s) => s.selection);
  const selected = useSessionStore((s) => s.selected);
  const select = useSessionStore((s) => s.select);
  const toggle = useSessionStore((s) => s.toggleSelect);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [dragOver, setDragOver] = useState(false);
  const [confirm, setConfirm] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const replaceTarget = useRef<string | null>(null);

  const assets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (doc?.assets ?? []).filter((a) => (filter === 'all' || a.kind === filter) && (!q || a.name.toLowerCase().includes(q)));
  }, [doc, query, filter]);

  if (!doc) {
    return <EmptyWorkspaceScreen icon={FolderOpen} title="Assets" description="Open or create a project to import images and 3D models." />;
  }

  const total = doc.assets.reduce((n, a) => n + a.size, 0);
  const assetSel = selection?.kind === 'asset' ? selected : [];
  const objectSel = selection?.kind === 'object' ? selected : [];
  const run = async (files: File[]) => {
    setBusy(true);
    try {
      await importWithFeedback(files);
    } finally {
      setBusy(false);
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length) void run(files);
  };

  const usages = confirm ? confirm.flatMap((id) => assetUsages(doc, id)) : [];

  return (
    <div
      className={cn('relative flex h-full min-h-0 flex-col', dragOver && 'ring-2 ring-inset ring-accent')}
      data-testid="asset-browser"
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={onDrop}
    >
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border-base bg-panel px-3">
        <Button variant="primary" onClick={() => input.current?.click()} disabled={busy}>
          <Upload size={14} /> {busy ? 'Importing…' : 'Import'}
        </Button>
        <input
          ref={input}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          data-testid="asset-file-input"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = '';
            void run(files);
          }}
        />
        <input
          ref={replaceInput}
          type="file"
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file && replaceTarget.current) void replaceWithFeedback(replaceTarget.current, file);
          }}
        />
        <div className="flex items-center gap-1 rounded-control border border-border-base bg-canvas px-2">
          <Search size={13} className="text-text-muted" />
          <input
            aria-label="Search assets"
            placeholder="Search assets…"
            className="w-44 bg-transparent py-1 text-xs text-text-primary placeholder:text-text-muted focus:outline-none"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="flex rounded-control border border-border-base text-xs" role="group" aria-label="Filter">
          {(['all', 'image', 'model'] as const).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              className={cn('px-2 py-1 capitalize', filter === f ? 'bg-active text-text-primary' : 'text-text-secondary hover:bg-hover')}
              onClick={() => setFilter(f)}
            >
              {f === 'all' ? 'All' : f === 'image' ? 'Images' : 'Models'}
            </button>
          ))}
        </div>
        <div className="flex-1" />
        <IconButton label="Delete selected assets" disabled={!assetSel.length} disabledReason="Select assets" onClick={() => setConfirm(assetSel)}>
          <Trash2 size={16} />
        </IconButton>
        <span className="text-xs text-text-muted" data-testid="asset-total">
          {doc.assets.length} assets · {formatBytes(total)}
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {doc.assets.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-sm text-text-muted">
            <FolderOpen size={44} strokeWidth={1.25} />
            <p>No assets yet. Import PNG, JPG, WebP or SVG images and GLB / glTF models — or drop files here.</p>
          </div>
        ) : assets.length === 0 ? (
          <p className="text-sm text-text-muted">No asset matches.</p>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-3" aria-label="Assets">
            {assets.map((a) => {
              const isSel = assetSel.includes(a.id);
              const used = assetUsages(doc, a.id).length;
              return (
                <li
                  key={a.id}
                  className={cn(
                    'group flex cursor-default flex-col overflow-hidden rounded-panel border bg-elevated',
                    isSel ? 'border-accent ring-1 ring-accent' : 'border-border-base hover:border-border-strong',
                  )}
                  onClick={(e) => (e.shiftKey || e.ctrlKey || e.metaKey ? toggle({ kind: 'asset', id: a.id }) : select({ kind: 'asset', id: a.id }))}
                  data-testid="asset-card"
                  aria-selected={isSel}
                >
                  <div className="h-28 bg-[repeating-conic-gradient(#1c1f28_0_25%,#15171e_0_50%)] bg-[length:16px_16px]">
                    <AssetThumb asset={a} />
                  </div>
                  <div className="flex flex-col gap-0.5 p-2">
                    <span className="truncate text-xs font-medium text-text-primary" title={a.name}>
                      {a.name}
                    </span>
                    <span className="truncate text-[10px] text-text-muted">{assetSummary(a)}</span>
                    <span className="text-[10px] text-text-muted">{used ? `Used ${used}×` : 'Unused'}</span>
                    <div className="mt-1 flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                      {a.kind === 'model' ? (
                        <IconButton label="Add to scene" size={14} onClick={() => addModelToScene(a.id)}>
                          <Plus size={14} />
                        </IconButton>
                      ) : (
                        <IconButton
                          label="Apply as texture to the selected mesh"
                          size={14}
                          disabled={!objectSel.length}
                          disabledReason="Select a mesh in the 3D viewport first"
                          onClick={() => applyTexture(a.id)}
                        >
                          <Paintbrush size={14} />
                        </IconButton>
                      )}
                      <IconButton
                        label="Replace file"
                        size={14}
                        onClick={() => {
                          replaceTarget.current = a.id;
                          replaceInput.current?.click();
                        }}
                      >
                        <RefreshCw size={14} />
                      </IconButton>
                      <IconButton label="Delete" size={14} onClick={() => setConfirm([a.id])}>
                        <Trash2 size={14} />
                      </IconButton>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {confirm && (
        <Dialog
          title={confirm.length === 1 ? 'Delete asset?' : `Delete ${confirm.length} assets?`}
          role="alertdialog"
          onClose={() => setConfirm(null)}
          footer={
            <>
              <Button onClick={() => setConfirm(null)}>Cancel</Button>
              <Button
                variant="danger"
                onClick={() => {
                  deleteAssets(confirm);
                  select(null);
                  setConfirm(null);
                }}
              >
                Delete
              </Button>
            </>
          }
          testId="asset-delete-dialog"
        >
          {usages.length === 0 ? (
            <p className="text-sm text-text-secondary">The asset is not used anywhere. This can be undone.</p>
          ) : (
            <div className="text-sm text-text-secondary">
              <p>It is used {usages.length}×. Deleting will:</p>
              <ul className="mt-1 list-disc pl-5 text-xs">
                {usages.slice(0, 8).map((u, i) => (
                  <li key={i}>
                    {u.kind === 'model' ? 'remove the model object' : u.kind === 'element' ? 'clear the image of' : 'clear the texture of'} “{u.ownerName}”
                  </li>
                ))}
                {usages.length > 8 && <li>…and {usages.length - 8} more</li>}
              </ul>
              <p className="mt-2 text-xs text-text-muted">This can be undone with Ctrl+Z.</p>
            </div>
          )}
        </Dialog>
      )}
    </div>
  );
}
