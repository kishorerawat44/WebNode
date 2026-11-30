/**
 * AI Assistant (right dock): prompt → pipeline stages → review (nodes,
 * wires, object bindings, output targets, simulated values) → explicit
 * Apply (add, or replace after confirmation). Provider settings with a
 * connection test live in the collapsible settings section.
 */
import { useMemo, useRef, useState } from 'react';
import { Bot, CheckCircle2, CircleSlash, Loader2, Settings2, XCircle } from 'lucide-react';
import { useDocumentStore } from '../../core/store/documentStore';
import { useSessionStore } from '../../core/store/sessionStore';
import { useToastStore } from '../../core/store/toastStore';
import { nodeRegistry } from '../../engine/registry';
import { NUMERIC_PROPERTIES } from '../../runtime/properties';
import { EXAMPLES, MAX_PROMPT_LENGTH } from '../../ai/aiLab';
import { applyProposal, previewValues, runAssistant, type AssistantRun } from '../../ai/assistant';
import { createProvider, PROVIDER_DEFAULTS, testConnection, useAISettings, type ProviderKind } from '../../ai/aiSettings';
import { Button } from '../../ui/Button';
import { cn } from '../../ui/cn';

const STATUS_ICON = { done: CheckCircle2, failed: XCircle, skipped: CircleSlash } as const;
const STATUS_COLOR = { done: 'text-success', failed: 'text-danger', skipped: 'text-text-muted' } as const;

function SettingsSection() {
  const s = useAISettings();
  const [test, setTest] = useState<{ ok: boolean; message: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const d = PROVIDER_DEFAULTS[s.provider];
  return (
    <div className="flex flex-col gap-2 border-b border-border-base p-3 text-xs" data-testid="ai-settings">
      <label className="flex flex-col gap-1 text-text-secondary">
        Provider
        <select aria-label="AI provider" className="rounded-control border border-border-base bg-canvas px-1 py-1 text-text-primary" value={s.provider} onChange={(e) => s.update({ provider: e.target.value as ProviderKind })}>
          {(Object.keys(PROVIDER_DEFAULTS) as ProviderKind[]).map((k) => (
            <option key={k} value={k}>
              {PROVIDER_DEFAULTS[k].label}
            </option>
          ))}
        </select>
      </label>
      {s.provider !== 'mock' && (
        <>
          <label className="flex flex-col gap-1 text-text-secondary">
            Model
            <input aria-label="AI model" className="rounded-control border border-border-base bg-canvas px-1.5 py-1 text-text-primary" placeholder={d.model} value={s.model} maxLength={120} onChange={(e) => s.update({ model: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1 text-text-secondary">
            Base URL
            <input aria-label="AI base URL" className="rounded-control border border-border-base bg-canvas px-1.5 py-1 text-text-primary" placeholder={d.baseUrl} value={s.baseUrl} maxLength={300} onChange={(e) => s.update({ baseUrl: e.target.value })} />
          </label>
        </>
      )}
      {s.provider === 'openai-compatible' && (
        <>
          <label className="flex flex-col gap-1 text-text-secondary">
            API key
            <input aria-label="API key" type="password" autoComplete="off" className="rounded-control border border-border-base bg-canvas px-1.5 py-1 text-text-primary" value={s.apiKey} maxLength={300} onChange={(e) => s.update({ apiKey: e.target.value })} />
          </label>
          <label className="flex items-center gap-1.5 text-text-secondary">
            <input type="checkbox" className="accent-accent" checked={s.rememberKey} onChange={(e) => s.update({ rememberKey: e.target.checked })} />
            Remember key on this device (stored unencrypted in app storage)
          </label>
        </>
      )}
      <div className="flex items-center gap-2">
        <Button
          disabled={testing}
          onClick={async () => {
            setTesting(true);
            setTest(await testConnection(useAISettings.getState()));
            setTesting(false);
          }}
        >
          {testing ? 'Testing…' : 'Test connection'}
        </Button>
        {test && (
          <span className={cn('min-w-0 flex-1 break-words', test.ok ? 'text-success' : 'text-danger')} data-testid="ai-test-result">
            {test.message}
          </span>
        )}
      </div>
      <p className="text-[11px] text-text-muted">Keys are never saved in project files. The mock provider works offline and only knows the built-in recipes. The desktop app's security policy allows local Ollama only; remote OpenAI-compatible endpoints are blocked there (they work in the browser build when the server allows CORS).</p>
    </div>
  );
}

export function AssistantPanel() {
  const doc = useDocumentStore((s) => s.document);
  const selection = useSessionStore((s) => s.selection);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [run, setRun] = useState<AssistantRun | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [bindings, setBindings] = useState<Record<string, string>>({});
  const [sinks, setSinks] = useState<Record<number, { object: string; property: string } | undefined>>({});
  const [mode, setMode] = useState<'add' | 'replace'>('add');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const providerKind = useAISettings((s) => s.provider);

  const proposal = run?.proposal ?? null;
  const values = useMemo(() => (proposal ? previewValues(proposal) : []), [proposal]);
  if (!doc) return <p className="p-3 text-xs text-text-muted">Open a project to use the assistant.</p>;
  const objects = doc.scene.objects.filter((o) => o.kind !== 'light');
  const preferred = selection?.kind === 'object' ? selection.id : objects[0]?.id;

  const generate = async () => {
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy(true);
    setRun(null);
    try {
      const provider = createProvider(useAISettings.getState());
      const r = await runAssistant(prompt, doc, provider, ctrl.signal);
      if (ctrl.signal.aborted) return;
      setRun(r);
      if (r.proposal) {
        setBindings(Object.fromEntries(r.proposal.bindings.map((b) => [b.nodeId, preferred ?? ''])));
        setSinks(Object.fromEntries(r.proposal.sinks.map((s, i) => [i, preferred ? { object: preferred, property: s.portType === 'float' ? 'rotation.y' : '' } : undefined])));
        setMode('add');
        setConfirmReplace(false);
      }
    } catch (error) {
      useToastStore.getState().push('error', (error as Error).message);
    } finally {
      if (abort.current === ctrl) setBusy(false);
    }
  };

  const apply = () => {
    if (!proposal) return;
    let ids: string[] = [];
    try {
      const origin = { x: 80, y: 80 + Math.max(0, ...doc.nodeGraph.nodes.map((n) => n.position.y + 160)) * (mode === 'add' ? 1 : 0) };
      useDocumentStore.getState().updateDocument((d) => {
        ids = applyProposal(d, proposal, { mode, bindings, sinks, origin });
      });
    } catch (error) {
      useToastStore.getState().push('error', (error as Error).message);
      return;
    }
    useSessionStore.getState().selectMany('node', ids);
    useToastStore.getState().push('success', `Applied “${proposal.title}” (${ids.length} nodes). Undo with Ctrl+Z.`);
    setRun(null);
  };

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="assistant-panel">
      <div className="flex items-center justify-between border-b border-border-base px-3 py-2">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-text-muted">
          <Bot size={14} /> AI Assistant
        </h2>
        <button type="button" aria-label="AI settings" aria-expanded={showSettings} className="text-text-muted hover:text-text-primary" onClick={() => setShowSettings(!showSettings)}>
          <Settings2 size={14} />
        </button>
      </div>
      {showSettings && <SettingsSection />}
      <div className="min-h-0 flex-1 overflow-y-auto p-3 text-xs">
        <label className="flex flex-col gap-1 text-text-secondary">
          Describe an interaction or animation
          <textarea
            aria-label="Prompt"
            className="h-20 resize-none rounded-control border border-border-base bg-canvas p-2 text-text-primary"
            maxLength={MAX_PROMPT_LENGTH}
            value={prompt}
            placeholder="On click, tilt the card to a random rotation between -15 and 15 degrees and smooth it."
            onChange={(e) => setPrompt(e.target.value)}
          />
        </label>
        <div className="mt-2 flex items-center gap-2">
          <Button variant="primary" disabled={busy || !prompt.trim()} onClick={() => void generate()}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Bot size={14} />} {busy ? 'Generating…' : 'Generate'}
          </Button>
          {busy && (
            <Button
              onClick={() => {
                abort.current?.abort();
                setBusy(false);
              }}
            >
              Cancel
            </Button>
          )}
          <span className="text-[11px] text-text-muted">{PROVIDER_DEFAULTS[providerKind].label}</span>
        </div>
        {!run && !busy && (
          <div className="mt-3">
            <p className="mb-1 text-[11px] text-text-muted">Examples</p>
            <ul className="flex flex-col gap-1">
              {EXAMPLES.slice(0, 5).map((e) => (
                <li key={e.id}>
                  <button type="button" className="text-left text-[11px] text-accent hover:underline" onClick={() => setPrompt(e.prompt)}>
                    {e.prompt}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {run && (
          <div className="mt-3 flex flex-col gap-3">
            <ol className="flex flex-col gap-1" aria-label="Pipeline">
              {run.stages.map((s) => {
                const Icon = STATUS_ICON[s.status];
                return (
                  <li key={s.id} className="flex items-start gap-1.5" data-stage={s.id} data-status={s.status}>
                    <Icon size={13} className={cn('mt-0.5 shrink-0', STATUS_COLOR[s.status])} />
                    <span>
                      <span className="text-text-primary">{s.label}</span> <span className="text-text-muted">— {s.detail}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
            {run.errors.length > 0 && (
              <div className="rounded-control border border-danger/40 bg-danger/10 p-2 text-danger" role="alert">
                <p className="font-medium">Nothing was applied.</p>
                <ul className="mt-1 list-disc pl-4">
                  {run.errors.slice(0, 6).map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
                {run.result.explanation && <p className="mt-1 text-text-secondary">{run.result.explanation}</p>}
              </div>
            )}
            {run.warnings.map((w, i) => (
              <p key={i} className="text-warning">
                {w}
              </p>
            ))}
            {proposal && (
              <div className="flex flex-col gap-2 rounded-panel border border-border-base p-2" data-testid="ai-proposal">
                <p className="font-medium text-text-primary">Review: {proposal.title}</p>
                <ul className="text-text-secondary">
                  {proposal.nodes.map((n) => (
                    <li key={n.id}>• {nodeRegistry().get(n.type)?.label ?? n.type}</li>
                  ))}
                </ul>
                <p className="text-text-muted">{proposal.edges.length} wires</p>
                {proposal.bindings.map((b) => (
                  <label key={b.nodeId} className="flex flex-col gap-0.5 text-text-secondary">
                    {b.label}
                    <select aria-label={`Bind ${b.label}`} className="rounded-control border border-border-base bg-canvas px-1 py-0.5 text-text-primary" value={bindings[b.nodeId] ?? ''} onChange={(e) => setBindings({ ...bindings, [b.nodeId]: e.target.value })}>
                      <option value="">Choose an object…</option>
                      {objects.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                {proposal.sinks.map((s, i) => (
                  <div key={i} className="flex flex-col gap-0.5 text-text-secondary">
                    <span>
                      Output “{s.label}” <span className="text-text-muted">(≈ {values[i]?.value} after 1 s)</span>
                    </span>
                    <div className="flex gap-1">
                      <select
                        aria-label={`Drive object for ${s.label}`}
                        className="min-w-0 flex-1 rounded-control border border-border-base bg-canvas px-1 py-0.5 text-text-primary"
                        value={sinks[i]?.object ?? ''}
                        onChange={(e) => setSinks({ ...sinks, [i]: e.target.value ? { object: e.target.value, property: sinks[i]?.property || 'rotation.y' } : undefined })}
                      >
                        <option value="">Don’t connect</option>
                        {objects.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name}
                          </option>
                        ))}
                      </select>
                      {s.portType === 'float' && sinks[i] && (
                        <select
                          aria-label={`Property for ${s.label}`}
                          className="min-w-0 flex-1 rounded-control border border-border-base bg-canvas px-1 py-0.5 text-text-primary"
                          value={sinks[i]!.property}
                          onChange={(e) => setSinks({ ...sinks, [i]: { ...sinks[i]!, property: e.target.value } })}
                        >
                          {NUMERIC_PROPERTIES.map((p) => (
                            <option key={p.path} value={p.path}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>
                ))}
                <fieldset className="flex flex-col gap-0.5 text-text-secondary">
                  <label className="flex items-center gap-1.5">
                    <input type="radio" name="ai-mode" checked={mode === 'add'} onChange={() => setMode('add')} /> Add to the current graph
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="radio" name="ai-mode" checked={mode === 'replace'} onChange={() => setMode('replace')} /> Replace the whole graph ({doc.nodeGraph.nodes.length} nodes)
                  </label>
                  {mode === 'replace' && (
                    <label className="flex items-center gap-1.5 text-warning">
                      <input type="checkbox" checked={confirmReplace} onChange={(e) => setConfirmReplace(e.target.checked)} /> I understand the existing graph is removed (undo is available)
                    </label>
                  )}
                </fieldset>
                <div className="flex gap-2">
                  <Button variant="primary" disabled={mode === 'replace' && !confirmReplace} onClick={apply}>
                    Apply
                  </Button>
                  <Button onClick={() => setRun(null)}>Discard</Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
