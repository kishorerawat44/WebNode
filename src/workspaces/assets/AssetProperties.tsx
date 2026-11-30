/** Inspector for an asset: name, metadata, usages and actions. */
import type { ProjectDocument } from '../../core/document/types';
import { assetUsages, renameAsset } from '../../core/assets/assetLibrary';
import { formatBytes } from '../../core/assets/formats';
import { useSessionStore } from '../../core/store/sessionStore';
import { Row, Section, TextField } from '../../ui/fields';
import { AssetThumb } from './AssetBrowser';
import { addModelToScene } from './assetActions';

export function AssetProperties({ doc, id }: { doc: ProjectDocument; id: string }) {
  const asset = doc.assets.find((a) => a.id === id);
  const select = useSessionStore((s) => s.select);
  if (!asset) return null;
  const usages = assetUsages(doc, id);
  return (
    <div data-testid="asset-properties">
      <div className="h-36 border-b border-border-base bg-canvas">
        <AssetThumb asset={asset} />
      </div>
      <Section title="Asset">
        <Row label="Name">
          <TextField label="Asset name" value={asset.name} maxLength={200} onCommit={(v) => renameAsset(id, v)} />
        </Row>
        <Row label="Type">
          <span className="text-xs text-text-primary">{asset.mime}</span>
        </Row>
        <Row label="Size">
          <span className="text-xs text-text-primary">{formatBytes(asset.size)}</span>
        </Row>
        {asset.width !== undefined && (
          <Row label="Dimensions">
            <span className="text-xs text-text-primary">
              {asset.width} × {asset.height} px
            </span>
          </Row>
        )}
        {asset.kind === 'model' && (
          <>
            <Row label="Nodes">
              <span className="text-xs text-text-primary">{asset.nodeCount ?? 0}</span>
            </Row>
            <Row label="Animations">
              <span className="text-xs text-text-primary">{asset.animations?.length ? asset.animations.join(', ') : 'None'}</span>
            </Row>
            <button type="button" className="mt-1 text-xs text-accent hover:underline" onClick={() => addModelToScene(id)}>
              Add to scene
            </button>
          </>
        )}
        <Row label="SHA-256">
          <span className="truncate font-mono text-[10px] text-text-muted" title={asset.hash}>
            {asset.hash.slice(0, 16)}…
          </span>
        </Row>
      </Section>
      <Section title={`Used by (${usages.length})`}>
        {usages.length === 0 ? (
          <p className="text-xs text-text-muted">Not used yet.</p>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {usages.map((u, i) => (
              <li key={i}>
                <button
                  type="button"
                  className="text-left text-xs text-text-secondary hover:text-accent"
                  onClick={() => select({ kind: u.kind === 'element' ? 'section' : 'object', id: u.ownerId })}
                >
                  {u.ownerName} <span className="text-text-muted">({u.kind})</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
