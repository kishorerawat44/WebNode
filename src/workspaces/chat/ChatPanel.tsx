/**
 * Chat (right dock): talk to an AI model that edits the open project
 * through the validated agent tools (src/agent/tools.ts) — the same tools
 * the MCP server exposes. Each AI turn is applied as ONE undo step; if the
 * project changed while the model was working, nothing is applied.
 */
import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { Bot, Bug, CheckCircle2, Globe, Loader2, Send, Settings2, Sparkles, Square, Trash2, Wrench, XCircle } from 'lucide-react';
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

type EntryInput = { kind: 'user' | 'assistant' | 'error' | 'note'; text: string } | { kind: 'tool'; step: ToolStep };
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
  const abort = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement | null>(null);

  // A different project starts a fresh conversation.
  const docId = doc?.meta.id ?? null;
  useEffect(() => {
    if (docId && docId !== projectId) useChatStore.setState({ projectId: docId, history: [], entries: [] });
  }, [docId, projectId]);

  useEffect(() => {
    bottom.current?.scrollIntoView?.({ block: 'end' });
  }, [entries.length, busy]);

  if (!doc) return <p className="p-3 text-xs text-text-muted">Open a project to chat with the assistant.</p>;

  const send = async () => {
    const userText = text.trim();
    if (!userText || busy) return;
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
    setText('');
    push({ kind: 'user', text: userText });
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy(true);
    try {
      const result = await runChatTurn({
        client,
        history: useChatStore.getState().history,
        userText,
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
    <div className="flex h-full flex-col" data-testid="chat-panel">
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
            <Button variant="primary" disabled={!text.trim()} onClick={() => void send()}>
              <Send className="h-3 w-3" /> Send
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
