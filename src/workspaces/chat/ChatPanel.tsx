/**
 * Chat (right dock): talk to an AI model that edits the open project
 * through the validated agent tools (src/agent/tools.ts) — the same tools
 * the MCP server exposes. Each AI turn is applied as ONE undo step; if the
 * project changed while the model was working, nothing is applied.
 */
import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { Bot, Bug, CheckCircle2, FileText, Globe, Images, Loader2, Paperclip, Send, Settings2, Sparkles, Square, Trash2, Wrench, X, XCircle } from 'lucide-react';
import type { ProjectDocument } from '../../core/document/types';
import { useDocumentStore } from '../../core/store/documentStore';
import { useAISettings } from '../../ai/aiSettings';
import { presetFor } from '../../ai/providers';
import { runChatTurn, type ToolStep } from '../../agent/chat';
import { createChatClient, MOCK_HELP, type ChatMessage } from '../../agent/chatClient';
import { AISettingsSection } from '../assistant/AISettingsSection';
import { McpConnectInfo } from './McpConnectInfo';
import { Button } from '../../ui/Button';
import { openBugReport, recordError } from '../../diagnostics/errorLog';
import { cn } from '../../ui/cn';
import { AssetThumb } from '../assets/AssetBrowser';
import { ATTACH_ACCEPT, addFiles, assetAttachment, buildAttachmentMessage, type Attachment } from './attachments';

type FileChip = { name: string; assetId?: string };
type EntryInput = { kind: 'user' | 'assistant' | 'error' | 'note'; text: string; files?: FileChip[] } | { kind: 'tool'; step: ToolStep };
type Entry = EntryInput & { id: number };

interface ChatState {
  projectId: string | null;
  history: ChatMessage[];
  entries: Entry[];
  allowEdits: boolean;
  /** Internet tools: image search/import and Wikipedia (docs/MCP_AND_CHAT.md). */
  web: boolean;
}

let seq = 0;
/** Session-only conversation (never saved in the project). */
export const useChatStore = create<ChatState>(() => ({ projectId: null, history: [], entries: [], allowEdits: true, web: true }));

export function resetChatForTests(): void {
  useChatStore.setState({ projectId: null, history: [], entries: [], allowEdits: true, web: true });
}

/** Starter text for the “Build a website” button. */
export const WEBSITE_PROMPT = `Build a complete, fully animated website.

Topic / business: 
Pages: Home, About, Services, Contact
Style: modern, dark, elegant
3D: an animated 3D hero related to the topic

My content (paste everything you have — texts, prices, contact details):
`;

const MAX_MESSAGE = 40_000;

const push = (...e: EntryInput[]) => useChatStore.setState((s) => ({ entries: [...s.entries, ...e.map((x) => ({ ...x, id: ++seq }))] }));

const contentKey = (d: ProjectDocument) => JSON.stringify({ ...d, meta: { ...d.meta, updatedAt: 0 } });

function Chip({ file, doc, onRemove }: { file: FileChip; doc: ProjectDocument; onRemove?: () => void }) {
  const asset = file.assetId ? doc.assets.find((a) => a.id === file.assetId) : undefined;
  return (
    <span className="flex max-w-full items-center gap-1 rounded-control border border-border-base bg-canvas py-0.5 pl-0.5 pr-1.5 text-[11px] text-text-secondary" data-testid="chat-file-chip">
      {asset ? (
        <span className="block h-6 w-6 shrink-0 overflow-hidden rounded-sm [&_svg]:h-4 [&_svg]:w-4">
          <AssetThumb asset={asset} />
        </span>
      ) : (
        <FileText className="h-4 w-4 shrink-0" aria-hidden />
      )}
      <span className="min-w-0 truncate" title={file.name}>
        {file.name}
      </span>
      {onRemove && (
        <button type="button" aria-label={`Remove ${file.name}`} className="text-text-muted hover:text-text-primary" onClick={onRemove}>
          <X className="h-3 w-3" />
        </button>
      )}
    </span>
  );
}

function LibraryPicker({ doc, chosen, onPick, onClose }: { doc: ProjectDocument; chosen: ReadonlySet<string>; onPick: (assetId: string) => void; onClose: () => void }) {
  return (
    <div className="flex max-h-48 flex-col gap-1 overflow-y-auto rounded-control border border-border-base bg-canvas p-1.5" role="dialog" aria-label="Attach from Assets library">
      <div className="flex items-center text-[11px] text-text-muted">
        <span className="flex-1">Assets library</span>
        <button type="button" aria-label="Close library" className="hover:text-text-primary" onClick={onClose}>
          <X className="h-3 w-3" />
        </button>
      </div>
      {doc.assets.length === 0 && <p className="text-[11px] text-text-muted">The library is empty. Use 📎 to add files.</p>}
      {doc.assets.map((a) => (
        <button
          key={a.id}
          type="button"
          disabled={chosen.has(a.id)}
          className="flex items-center gap-1.5 rounded-control px-1 py-0.5 text-left text-[11px] text-text-secondary hover:bg-panel disabled:opacity-40"
          onClick={() => onPick(a.id)}
        >
          <span className="block h-6 w-6 shrink-0 overflow-hidden rounded-sm [&_svg]:h-4 [&_svg]:w-4">
            <AssetThumb asset={a} />
          </span>
          <span className="min-w-0 flex-1 truncate">{a.name}</span>
          <span className="text-text-muted">{a.kind}</span>
        </button>
      ))}
    </div>
  );
}

function ToolLine({ step }: { step: ToolStep }) {
  const Icon = step.ok ? CheckCircle2 : XCircle;
  return (
    <div className="flex items-start gap-1.5 text-[11px] text-text-muted" data-testid="chat-tool-step">
      <Wrench className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 break-words">
        <span className="font-mono text-text-secondary">{step.name}</span> — {step.summary}
      </span>
      <Icon className={cn('mt-0.5 h-3 w-3 shrink-0', step.ok ? 'text-success' : 'text-danger')} aria-label={step.ok ? 'succeeded' : 'failed'} />
    </div>
  );
}

export function ChatPanel() {
  const doc = useDocumentStore((s) => s.document);
  const { entries, allowEdits, projectId, web } = useChatStore();
  const provider = useAISettings((s) => s.provider);
  const model = useAISettings((s) => s.model);
  const presetId = useAISettings((s) => s.preset);
  const service = presetFor({ preset: presetId, provider });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [attaching, setAttaching] = useState(false);
  const [showLibrary, setShowLibrary] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const abort = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement | null>(null);

  // A different project starts a fresh conversation.
  const docId = doc?.meta.id ?? null;
  useEffect(() => {
    if (docId && docId !== projectId) {
      useChatStore.setState({ projectId: docId, history: [], entries: [] });
      setAttachments([]);
    }
  }, [docId, projectId]);

  useEffect(() => {
    bottom.current?.scrollIntoView?.({ block: 'end' });
  }, [entries.length, busy]);

  if (!doc) return <p className="p-3 text-xs text-text-muted">Open a project to chat with the assistant.</p>;

  const attachFiles = async (files: File[]) => {
    if (!files.length || attaching) return;
    setAttaching(true);
    try {
      const r = await addFiles(files);
      setAttachments((cur) => [...cur, ...r.attachments.filter((a) => a.kind === 'document' || !cur.some((c) => c.kind === 'asset' && c.assetId === a.assetId))]);
      if (r.duplicates.length) push({ kind: 'note', text: `Already in the Assets library (reused): ${r.duplicates.join(', ')}.` });
      if (r.errors.length) push({ kind: 'error', text: `Could not attach:\n${r.errors.join('\n')}` });
    } finally {
      setAttaching(false);
    }
  };

  const chosenAssets = new Set(attachments.flatMap((a) => (a.kind === 'asset' ? [a.assetId] : [])));

  const send = async () => {
    const typed = text.trim();
    if ((!typed && !attachments.length) || busy || attaching) return;
    const userText = typed || 'Use the attached files.';
    let client;
    try {
      client = createChatClient(useAISettings.getState());
    } catch (error) {
      recordError('ai', error, `chat setup · ${service.label}`);
      push({ kind: 'error', text: (error as Error).message });
      return;
    }
    const start = useDocumentStore.getState().document;
    if (!start) return;
    const sending = attachments;
    setText('');
    setAttachments([]);
    setShowLibrary(false);
    push({ kind: 'user', text: userText, ...(sending.length ? { files: sending.map((a) => ({ name: a.name, ...(a.kind === 'asset' ? { assetId: a.assetId } : {}) })) } : {}) });
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy(true);
    try {
      const built = await buildAttachmentMessage(userText, sending, start.assets);
      for (const note of built.notes) push({ kind: 'note', text: note });
      const result = await runChatTurn({
        client,
        history: useChatStore.getState().history,
        userText: built.text,
        attachments: built.images,
        onNotice: (note) => push({ kind: 'note', text: note }),
        doc: start,
        allowEdits: useChatStore.getState().allowEdits,
        web: useChatStore.getState().web ? { fetch: (input, init) => fetch(input, init) } : undefined,
        signal: ctrl.signal,
        onStep: (step) => {
          if (!step.ok) recordError('ai', `Tool ${step.name} failed: ${step.summary}`, `${service.label} · ${model || service.model}`);
          push({ kind: 'tool', step });
        },
      });
      useChatStore.setState((s) => ({ history: [...s.history, ...result.added] }));
      push({ kind: 'assistant', text: result.reply });
      if (result.changed) {
        const current = useDocumentStore.getState().document;
        if (!current || contentKey(current) !== contentKey(start)) {
          push({ kind: 'error', text: 'The project changed while the assistant was working, so its changes were NOT applied. Ask again.' });
        } else {
          useDocumentStore.getState().replaceDocument(result.doc);
          push({ kind: 'note', text: 'Changes applied as one undo step (Ctrl+Z to undo).' });
        }
      }
    } catch (error) {
      const stopped = ctrl.signal.aborted;
      if (!stopped) recordError('ai', error, `${service.label} · ${model || service.model}`);
      push({ kind: stopped ? 'note' : 'error', text: stopped ? 'Stopped — nothing was applied.' : (error as Error).message });
    } finally {
      if (abort.current === ctrl) abort.current = null;
      setBusy(false);
    }
  };

  return (
    <div
      className={cn('flex h-full flex-col', dragOver && 'ring-2 ring-inset ring-accent')}
      data-testid="chat-panel"
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        void attachFiles(Array.from(e.dataTransfer?.files ?? []));
      }}
    >
      <div className="flex items-center gap-2 border-b border-border-base px-3 py-2 text-xs">
        <Bot className="h-4 w-4 text-accent" aria-hidden />
        <span className="font-medium text-text-primary">Chat</span>
        <span className="min-w-0 flex-1 truncate text-[11px] text-text-muted" title={provider === 'mock' ? 'Offline mock' : `${service.label} · ${model || service.model}`}>
          {provider === 'mock' ? 'Offline mock' : `${service.label} · ${model || service.model || 'no model'}`}
        </span>
        <button type="button" aria-label="Clear chat" title="Clear chat" className="text-text-muted hover:text-text-primary disabled:opacity-40" disabled={busy || entries.length === 0} onClick={() => useChatStore.setState({ history: [], entries: [] })}>
          <Trash2 className="h-3.5 w-3.5" />
        </button>
        <button type="button" aria-label="Chat AI settings" aria-expanded={showSettings} className="text-text-muted hover:text-text-primary" onClick={() => setShowSettings(!showSettings)}>
          <Settings2 className="h-3.5 w-3.5" />
        </button>
      </div>
      {showSettings && (
        <>
          <AISettingsSection mode="chat" />
          <McpConnectInfo />
        </>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto p-3 text-xs" aria-live="polite">
        {entries.length === 0 && (
          <div className="flex flex-col gap-2 text-text-muted">
            <p>Ask the assistant to build or change your project, for example “add a red sphere and a light”, “put the 3D scene on the home page”, or “make the cube spin over 4 seconds”.</p>
            <p>
              It can also <strong className="text-text-secondary">build a whole website</strong> from a short prompt or from content you paste: pages, text, responsive layout, animations, a 3D hero{web ? ' and free images from the internet' : ''}. It edits through the same validated tools as the MCP server, and every reply is one undo step.
            </p>
            <p>
              <strong className="text-text-secondary">Give it your own material</strong> with 📎 or by dropping files here: images and 3D models (GLB/glTF) go into the Assets library and are used first; documents (.txt, .md, .docx, .pdf) become site text. Vision models (GPT-4o, Claude, Gemini, Qwen-VL, LLaVA…) also see the images.
            </p>
            <Button disabled={!allowEdits} onClick={() => setText(WEBSITE_PROMPT)}>
              <Sparkles className="h-3 w-3" /> Build a website…
            </Button>
            {provider === 'mock' && (
              <>
                <p className="text-warning">{MOCK_HELP}</p>
                <Button onClick={() => setShowSettings(true)}>Connect an AI…</Button>
              </>
            )}
          </div>
        )}
        <div className="flex flex-col gap-2">
          {entries.map((e) =>
            e.kind === 'tool' ? (
              <ToolLine key={e.id} step={e.step} />
            ) : (
              <div
                key={e.id}
                data-testid={`chat-${e.kind}`}
                className={cn(
                  'whitespace-pre-wrap break-words rounded-control px-2 py-1.5',
                  e.kind === 'user' && 'ml-6 bg-accent/15 text-text-primary',
                  e.kind === 'assistant' && 'mr-4 bg-canvas text-text-primary',
                  e.kind === 'error' && 'bg-danger/10 text-danger',
                  e.kind === 'note' && 'px-0 py-0 text-[11px] text-text-muted',
                )}
              >
                {e.text}
                {e.kind === 'user' && e.files && (
                  <span className="mt-1 flex flex-wrap gap-1">
                    {e.files.map((f, i) => (
                      <Chip key={i} file={f} doc={doc} />
                    ))}
                  </span>
                )}
                {e.kind === 'error' && (
                  <button type="button" className="mt-1 flex items-center gap-1 text-[11px] text-text-secondary underline hover:text-text-primary" onClick={openBugReport}>
                    <Bug className="h-3 w-3" aria-hidden /> Create bug report
                  </button>
                )}
              </div>
            ),
          )}
          {busy && (
            <div className="flex items-center gap-1.5 text-text-muted">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Thinking…
            </div>
          )}
          <div ref={bottom} />
        </div>
      </div>
      <div className="flex flex-col gap-1.5 border-t border-border-base p-2">
        {showLibrary && <LibraryPicker doc={doc} chosen={chosenAssets} onPick={(id) => {
          const asset = doc.assets.find((a) => a.id === id);
          if (asset) setAttachments((cur) => [...cur, assetAttachment(asset)]);
        }} onClose={() => setShowLibrary(false)} />}
        {(attachments.length > 0 || attaching) && (
          <div className="flex flex-wrap gap-1" aria-label="Attachments">
            {attachments.map((a) => (
              <Chip key={a.key} file={{ name: a.name, ...(a.kind === 'asset' ? { assetId: a.assetId } : {}) }} doc={doc} onRemove={() => setAttachments((cur) => cur.filter((c) => c.key !== a.key))} />
            ))}
            {attaching && (
              <span className="flex items-center gap-1 text-[11px] text-text-muted">
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> Reading files…
              </span>
            )}
          </div>
        )}
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          accept={ATTACH_ACCEPT}
          aria-label="Attach files"
          data-testid="chat-file-input"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = '';
            void attachFiles(files);
          }}
        />
        <textarea
          aria-label="Message the assistant"
          className={cn('resize-none rounded-control border border-border-base bg-canvas px-2 py-1.5 text-xs text-text-primary', text.includes('\n') || text.length > 200 ? 'h-40' : 'h-16')}
          placeholder="Message… (Enter to send, Shift+Enter for a new line)"
          maxLength={MAX_MESSAGE}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <div className="flex items-center gap-2 text-[11px]">
          <button
            type="button"
            aria-label="Attach files"
            title="Attach images, 3D models (GLB/glTF) or documents (.txt, .md, .docx, .pdf). You can also drop files here."
            className="text-text-muted hover:text-text-primary disabled:opacity-40"
            disabled={busy || attaching}
            onClick={() => fileInput.current?.click()}
          >
            <Paperclip className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label="Attach from Assets library"
            aria-expanded={showLibrary}
            title="Attach images or models already in the Assets library"
            className="text-text-muted hover:text-text-primary disabled:opacity-40"
            disabled={busy}
            onClick={() => setShowLibrary(!showLibrary)}
          >
            <Images className="h-3.5 w-3.5" />
          </button>
          <label className="flex items-center gap-1 text-text-secondary" title="When off, the assistant can only read the project">
            <input type="checkbox" className="accent-accent" checked={allowEdits} onChange={(e) => useChatStore.setState({ allowEdits: e.target.checked })} />
            Allow edits
          </label>
          <label className="flex items-center gap-1 text-text-secondary" title="Let the assistant search and import free images (Openverse, Wikimedia Commons) and look up Wikipedia. Search words are sent to those services.">
            <input type="checkbox" className="accent-accent" checked={web} onChange={(e) => useChatStore.setState({ web: e.target.checked })} />
            <Globe className="h-3 w-3" aria-hidden /> Web
          </label>
          {text.length > MAX_MESSAGE * 0.9 && <span className="text-warning">{text.length}/{MAX_MESSAGE}</span>}
          <span className="flex-1" />
          {busy ? (
            <Button onClick={() => abort.current?.abort()}>
              <Square className="h-3 w-3" /> Stop
            </Button>
          ) : (
            <Button variant="primary" disabled={(!text.trim() && !attachments.length) || attaching} onClick={() => void send()}>
              <Send className="h-3 w-3" /> Send
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
