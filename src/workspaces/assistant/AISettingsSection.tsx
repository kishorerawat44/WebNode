/**
 * Shared AI provider settings (AI Assistant and Chat): provider, model,
 * base URL, key, quick presets (Ollama / LM Studio / OpenRouter), model
 * discovery via `GET /models`, and a connection test. Stored as editor
 * preferences (`nodeweb.ai.settings`), never in project files.
 */
import { useState } from 'react';
import { PROVIDER_DEFAULTS, testConnection, useAISettings, type AISettings, type ProviderKind } from '../../ai/aiSettings';
import { listModels } from '../../agent/chatClient';
import { Button } from '../../ui/Button';
import { cn } from '../../ui/cn';

export const PROVIDER_PRESETS: { id: string; label: string; settings: Pick<AISettings, 'provider' | 'baseUrl' | 'model'> }[] = [
  { id: 'ollama', label: 'Ollama', settings: { provider: 'ollama', baseUrl: 'http://127.0.0.1:11434', model: 'qwen2.5' } },
  { id: 'lmstudio', label: 'LM Studio', settings: { provider: 'openai-compatible', baseUrl: 'http://localhost:1234/v1', model: '' } },
  { id: 'openrouter', label: 'OpenRouter', settings: { provider: 'openai-compatible', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' } },
];

const input = 'rounded-control border border-border-base bg-canvas px-1.5 py-1 text-text-primary';

export function AISettingsSection() {
  const s = useAISettings();
  const [test, setTest] = useState<{ ok: boolean; message: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [models, setModels] = useState<string[] | null>(null);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const d = PROVIDER_DEFAULTS[s.provider];
  return (
    <div className="flex flex-col gap-2 border-b border-border-base p-3 text-xs" data-testid="ai-settings">
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Provider presets">
        <span className="text-text-secondary">Presets:</span>
        {PROVIDER_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            className="rounded-control border border-border-base px-1.5 py-0.5 text-text-secondary hover:border-accent hover:text-text-primary"
            onClick={() => {
              s.update({ ...p.settings });
              setModels(null);
              setTest(null);
            }}
          >
            {p.label}
          </button>
        ))}
      </div>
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
            Base URL
            <input aria-label="AI base URL" className={input} placeholder={d.baseUrl} value={s.baseUrl} maxLength={300} onChange={(e) => s.update({ baseUrl: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1 text-text-secondary">
            Model
            <input aria-label="AI model" list="nodeweb-ai-models" className={input} placeholder={d.model} value={s.model} maxLength={120} onChange={(e) => s.update({ model: e.target.value })} />
            {models && (
              <datalist id="nodeweb-ai-models">
                {models.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            )}
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="text-accent hover:underline"
              onClick={async () => {
                setModelsError(null);
                try {
                  const list = await listModels(useAISettings.getState());
                  setModels(list);
                  if (list.length === 0) setModelsError('The server listed no models.');
                } catch (error) {
                  setModels(null);
                  setModelsError((error as Error).message);
                }
              }}
            >
              Load models from server
            </button>
            {models && models.length > 0 && <span className="text-text-muted">{models.length} found — pick one in the Model box</span>}
          </div>
          {modelsError && <p className="break-words text-danger">{modelsError}</p>}
        </>
      )}
      {s.provider === 'openai-compatible' && (
        <>
          <label className="flex flex-col gap-1 text-text-secondary">
            API key
            <input aria-label="API key" type="password" autoComplete="off" className={input} placeholder="Not needed for LM Studio" value={s.apiKey} maxLength={300} onChange={(e) => s.update({ apiKey: e.target.value })} />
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
      <p className="text-[11px] text-text-muted">
        Keys are never saved in project files. The mock provider works offline and only knows built-in examples. The desktop app may connect to local Ollama (port 11434), LM Studio (port 1234) and OpenRouter; other remote endpoints work in the browser build when the server allows CORS. Ollama needs OLLAMA_ORIGINS and LM Studio needs “Enable CORS” to accept this app.
      </p>
    </div>
  );
}
