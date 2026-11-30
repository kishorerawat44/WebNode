/**
 * Export workspace (§5.9): site settings, live validation (errors block the
 * site export), and the three packages — static site, project, assets —
 * with the produced file list and sizes.
 */
import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Download, Info, Package2 } from 'lucide-react';
import type { ExportSettings } from '../../core/document/types';
import { useDocumentStore } from '../../core/store/documentStore';
import { useToastStore } from '../../core/store/toastStore';
import { blobStore } from '../../core/assets/assetStore';
import { formatBytes } from '../../core/assets/formats';
import { downloadBytes } from '../../core/download';
import { exportAssetPackage, exportProjectPackage, exportStaticSite, usedAssetIds, validateForExport, type ExportReport, type ExportResult } from '../../export/exportSite';
import { loadRuntimeBundle } from '../../export/runtimeSource';
import { Button } from '../../ui/Button';
import { CheckField, NumberField, Row, Section, TextField } from '../../ui/fields';
import { EmptyWorkspaceScreen } from '../empty/EmptyWorkspaceScreen';

type Kind = 'site' | 'project' | 'assets';

const ICONS = { error: AlertCircle, warning: AlertTriangle, info: Info } as const;
const COLORS = { error: 'text-danger', warning: 'text-warning', info: 'text-text-muted' } as const;

function setSetting<K extends keyof ExportSettings>(key: K, value: ExportSettings[K]): void {
  useDocumentStore.getState().updateDocument((d) => {
    d.exportSettings[key] = value;
  });
}

export function ExportWorkspace() {
  const doc = useDocumentStore((s) => s.document);
  const [available, setAvailable] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState<Kind | null>(null);
  const [last, setLast] = useState<{ kind: Kind; report: ExportReport; fileName: string } | null>(null);

  // Which used asset files exist in local storage (async).
  const assetsKey = doc ? doc.assets.map((a) => a.hash).join(',') : '';
  useEffect(() => {
    let live = true;
    if (!doc) return;
    void (async () => {
      const set = new Set<string>();
      const used = usedAssetIds(doc);
      for (const a of doc.assets) if (used.has(a.id) && (await blobStore().has(a.hash))) set.add(a.hash);
      if (live) setAvailable(set);
    })();
    return () => {
      live = false;
    };
  }, [assetsKey]); // recompute when the asset list changes

  const issues = useMemo(() => (doc && available ? validateForExport(doc, available) : []), [doc, available]);
  if (!doc) return <EmptyWorkspaceScreen icon={Package2} title="Website Export" description="Open or create a project to export it." />;
  const errors = issues.filter((i) => i.level === 'error').length;
  const s = doc.exportSettings;

  const run = async (kind: Kind) => {
    setBusy(kind);
    try {
      let res: ExportResult;
      if (kind === 'site') res = await exportStaticSite(doc, loadRuntimeBundle);
      else if (kind === 'project') res = await exportProjectPackage(doc);
      else res = await exportAssetPackage(doc);
      setLast({ kind, report: res.report, fileName: res.fileName });
      if (!res.report.ok || !res.zip.length) {
        useToastStore.getState().push('error', 'Export blocked — fix the errors listed below.');
        return;
      }
      downloadBytes(res.fileName, res.zip);
      useToastStore.getState().push('success', `Exported ${res.fileName} (${formatBytes(res.zip.length)}).`);
    } catch (error) {
      useToastStore.getState().push('error', `Export failed: ${(error as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto" data-testid="export-workspace">
      <div className="mx-auto grid max-w-5xl gap-4 p-6 md:grid-cols-[1fr_1fr]">
        <div className="rounded-panel border border-border-base bg-panel">
          <Section title="Site settings">
            <Row label="Site title">
              <TextField label="Site title" value={s.siteTitle} maxLength={120} onCommit={(v) => setSetting('siteTitle', v.trim())} />
            </Row>
            <Row label="Description">
              <TextField label="Description" value={s.description} maxLength={300} onCommit={(v) => setSetting('description', v.trim())} />
            </Row>
            <Row label="Language">
              <TextField label="Language" value={s.language} maxLength={20} onCommit={(v) => /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(v.trim()) && setSetting('language', v.trim())} />
            </Row>
            <Row label="Max pixel ratio">
              <NumberField label="Max pixel ratio" value={s.maxPixelRatio} min={1} max={3} step={0.25} onCommit={(v) => setSetting('maxPixelRatio', v)} />
            </Row>
            <Row label="Project file">
              <CheckField label="Include editable project file" value={s.includeProjectFile} onCommit={(v) => setSetting('includeProjectFile', v)} />
            </Row>
          </Section>
          <div className="flex flex-col gap-2 p-3">
            <Button variant="primary" disabled={busy !== null || errors > 0 || !available} onClick={() => void run('site')}>
              <Download size={14} /> {busy === 'site' ? 'Exporting…' : 'Export static website (.zip)'}
            </Button>
            <Button disabled={busy !== null} onClick={() => void run('project')}>
              <Download size={14} /> {busy === 'project' ? 'Exporting…' : 'Export project package'}
            </Button>
            <Button disabled={busy !== null || doc.assets.length === 0} onClick={() => void run('assets')}>
              <Download size={14} /> {busy === 'assets' ? 'Exporting…' : 'Export asset package'}
            </Button>
            <p className="text-[11px] text-text-muted">
              The site contains HTML pages, styles.css, runtime.js (three.js + the NODEWEB runtime, only when a page shows the 3D scene) and the used assets.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <div className="rounded-panel border border-border-base bg-panel" data-testid="export-validation">
            <Section title={available ? `Validation — ${errors} error${errors === 1 ? '' : 's'}, ${issues.length - errors} note${issues.length - errors === 1 ? '' : 's'}` : 'Validation — checking…'}>
              {available && issues.length === 0 && (
                <p className="flex items-center gap-1.5 text-xs text-success">
                  <CheckCircle2 size={14} /> Ready to export.
                </p>
              )}
              <ul className="flex flex-col gap-1">
                {issues.map((i, n) => {
                  const Icon = ICONS[i.level];
                  return (
                    <li key={n} className={`flex items-start gap-1.5 text-xs ${COLORS[i.level]}`} data-level={i.level}>
                      <Icon size={13} className="mt-0.5 shrink-0" />
                      <span>{i.message}</span>
                    </li>
                  );
                })}
              </ul>
            </Section>
          </div>
          {last && (
            <div className="rounded-panel border border-border-base bg-panel" data-testid="export-result">
              <Section title={last.report.ok && last.fileName ? `Last export — ${last.fileName}` : 'Last export — blocked'}>
                {last.report.files.length > 0 && (
                  <>
                    <ul className="max-h-64 overflow-y-auto font-mono text-[11px]">
                      {last.report.files.map((f) => (
                        <li key={f.path} className="flex justify-between gap-2 text-text-secondary">
                          <span className="truncate">{f.path}</span>
                          <span className="text-text-muted">{formatBytes(f.size)}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-1 text-xs text-text-secondary">
                      {last.report.files.length} files · {formatBytes(last.report.totalSize)} uncompressed
                    </p>
                  </>
                )}
              </Section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
