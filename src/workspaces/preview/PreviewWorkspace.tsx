/**
 * Preview workspace (§5.8): the exported page markup + CSS rendered in an
 * iframe at desktop / tablet / mobile width (real media queries apply) or
 * full screen, with the same player as the exported runtime driving every
 * 3D section (timeline autoplay, node graph, real scroll/pointer/keys).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Eye, Maximize2, Minimize2, Monitor, RotateCw, Smartphone, Tablet } from 'lucide-react';
import type { BreakpointKey, ProjectDocument } from '../../core/document/types';
import { BREAKPOINT_WIDTHS } from '../../core/document/types';
import { useDocumentStore } from '../../core/store/documentStore';
import { useToastStore } from '../../core/store/toastStore';
import { assetUrl, loadModelAsset, useAssetUrls } from '../../runtime/assets/assetRuntime';
import type { Player } from '../../runtime/player/player';
import { buildPageHtml, buildStylesheet, pageFileName, pageHasScene } from '../../export/siteHtml';
import { addElement } from '../../website/elementOps';
import { Button } from '../../ui/Button';
import { IconButton } from '../../ui/IconButton';
import { cn } from '../../ui/cn';
import { EmptyWorkspaceScreen } from '../empty/EmptyWorkspaceScreen';

type Device = BreakpointKey | 'full';
const DEVICES: { id: BreakpointKey; label: string; icon: typeof Monitor }[] = [
  { id: 'desktop', label: 'Desktop', icon: Monitor },
  { id: 'tablet', label: 'Tablet', icon: Tablet },
  { id: 'mobile', label: 'Mobile', icon: Smartphone },
];

export function previewHtml(doc: ProjectDocument, pageId: string): string {
  const page = doc.website.pages.find((p) => p.id === pageId) ?? doc.website.pages[0];
  return buildPageHtml(doc, page, {
    css: { inline: buildStylesheet(doc) },
    assetHref: (id) => assetUrl(id),
    runtimeData: pageHasScene(page) ? { preview: true } : undefined,
  });
}

/**
 * The 3D scene is only shown inside a "3D Scene" element of a page. Append
 * one (in its own section) to the page as one undoable edit.
 */
export function addSceneSectionToPage(pageId: string): void {
  useDocumentStore.getState().updateDocument((d) => {
    const p = d.website.pages.find((x) => x.id === pageId);
    if (!p) return;
    const section = addElement(p, 'section', null);
    section.name = '3D Section';
    addElement(p, 'scene3d', section.id);
  });
  useToastStore.getState().push('success', 'Added a 3D Scene to this page. Edit its size and position in the Canvas workspace.');
}

function MissingSceneHint({ pageId, objects }: { pageId: string; objects: number }) {
  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-warning/40 bg-warning/10 px-3 py-2 text-xs text-text-primary" role="status" data-testid="preview-scene-hint">
      <Box size={14} className="shrink-0 text-warning" />
      <span className="min-w-0 flex-1">
        Your 3D scene ({objects} object{objects === 1 ? '' : 's'}) is not on this page. The 3D scene is shown only inside a <strong>3D Scene</strong> element (Canvas → Add element → 3D Scene).
      </span>
      <Button variant="primary" onClick={() => addSceneSectionToPage(pageId)}>
        Add 3D Scene to this page
      </Button>
    </div>
  );
}

export function PreviewWorkspace() {
  const doc = useDocumentStore((s) => s.document);
  const urlsVersion = useAssetUrls((s) => s.version);
  const [device, setDevice] = useState<Device>('desktop');
  const [pageId, setPageId] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);
  const player = useRef<Player | null>(null);
  const loads = useRef(0);

  // Debounced document snapshot so typing elsewhere doesn't reload on every key.
  const [snapshot, setSnapshot] = useState(doc);
  useEffect(() => {
    const t = setTimeout(() => setSnapshot(doc), 300);
    return () => clearTimeout(t);
  }, [doc]);

  const page = snapshot ? (snapshot.website.pages.find((p) => p.id === pageId) ?? snapshot.website.pages[0]) : undefined;
  const html = useMemo(
    () => (snapshot && page ? previewHtml(snapshot, page.id) : ''),
    [snapshot, page, urlsVersion, nonce], // asset URLs / reload change the markup
  );

  // Assigned on every render so the iframe's load event always sees the current page.
  const onLoadRef = useRef<() => void>(() => undefined);
  onLoadRef.current = () => {
    const iframe = frame.current;
    if (!iframe || !snapshot || !page) return;
      player.current?.dispose();
      player.current = null;
      const win = iframe.contentWindow;
      if (!win) return;
      // Links: switch preview pages; open external links in a new tab.
      win.document.addEventListener('click', (e) => {
        const a = (e.target as HTMLElement).closest?.('a');
        if (!a) return;
        e.preventDefault();
        const href = a.getAttribute('href') ?? '#';
        const target = snapshot.website.pages.find((p) => pageFileName(p) === href);
        if (target) setPageId(target.id);
        else if (/^https?:/i.test(href)) window.open(href, '_blank', 'noopener');
        else if (href.startsWith('#') && href.length > 1) win.document.getElementById(href.slice(1))?.scrollIntoView({ behavior: 'smooth' });
        else if (href !== '#') useToastStore.getState().push('info', `Link “${href}” works in the exported site.`);
      });
      if (pageHasScene(page)) {
        // three.js is loaded on demand, like the 3D viewport.
        const token = ++loads.current;
        void import('../../runtime/player/player')
          .then(({ mountPlayer }) => {
            if (token !== loads.current || iframe.contentWindow !== win) return;
            player.current = mountPlayer({ doc: snapshot, win, assetUrl, loadModel: loadModelAsset });
          })
          .catch((error: Error) => useToastStore.getState().push('error', `Preview runtime failed: ${error.message}`));
      }
  };

  useEffect(
    () => () => {
      player.current?.dispose();
      player.current = null;
    },
    [],
  );

  useEffect(() => {
    if (device !== 'full') return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDevice('desktop');
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [device]);

  if (!doc || !page) return <EmptyWorkspaceScreen icon={Eye} title="Live Preview" description="Open or create a project to preview its website." />;
  const empty = page.root.length === 0;
  const sceneObjects = doc.scene.objects.filter((o) => o.kind !== 'camera' && o.kind !== 'light').length;
  const missingScene = !pageHasScene(page) && sceneObjects > 0;
  const width = device === 'full' ? undefined : BREAKPOINT_WIDTHS[device];

  return (
    <div className={cn('flex h-full min-h-0 flex-col', device === 'full' && 'fixed inset-0 z-50 bg-canvas')} data-testid="preview-workspace">
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-border-base bg-panel px-2 text-xs">
        <select aria-label="Preview page" className="max-w-40 rounded-control border border-border-base bg-canvas px-1 py-0.5 text-text-primary" value={page.id} onChange={(e) => setPageId(e.target.value)}>
          {doc.website.pages.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <IconButton label="Reload preview (restart animations)" onClick={() => setNonce((n) => n + 1)}>
          <RotateCw size={15} />
        </IconButton>
        <div className="flex-1" />
        <div className="flex rounded-control border border-border-base" role="group" aria-label="Device">
          {DEVICES.map((d) => (
            <button
              key={d.id}
              type="button"
              aria-pressed={device === d.id}
              aria-label={`${d.label} (${BREAKPOINT_WIDTHS[d.id]}px)`}
              title={`${d.label} — ${BREAKPOINT_WIDTHS[d.id]}px`}
              className={cn('px-2 py-1', device === d.id ? 'bg-active text-accent' : 'text-text-secondary hover:bg-hover')}
              onClick={() => setDevice(d.id)}
            >
              <d.icon size={15} />
            </button>
          ))}
        </div>
        <IconButton label={device === 'full' ? 'Exit full screen (Esc)' : 'Full screen'} onClick={() => setDevice(device === 'full' ? 'desktop' : 'full')}>
          {device === 'full' ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </IconButton>
      </div>
      {missingScene && <MissingSceneHint pageId={page.id} objects={sceneObjects} />}
      <div className="min-h-0 flex-1 overflow-auto bg-canvas">
        {empty ? (
          <p className="p-8 text-center text-sm text-text-muted">This page has no content yet. Add elements in the Canvas workspace.</p>
        ) : (
          <div className={cn('mx-auto h-full', device !== 'full' && 'py-4')} style={{ width: width ?? '100%', maxWidth: '100%' }}>
            <iframe
              ref={frame}
              key={`${page.id}-${nonce}`}
              title="Website preview"
              srcDoc={html}
              onLoad={() => onLoadRef.current()}
              className={cn('h-full w-full border-0 bg-white', device !== 'full' && 'rounded-panel shadow-lg')}
              data-testid="preview-frame"
              data-device={device}
            />
          </div>
        )}
      </div>
    </div>
  );
}
