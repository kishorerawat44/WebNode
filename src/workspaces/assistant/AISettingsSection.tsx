/**
 * Shared AI connection settings (AI Assistant and Chat): pick a service
 * from the catalog (src/ai/providers.ts — local servers, cloud APIs, any
 * OpenAI-compatible endpoint), edit base URL / model / key, load the
 * server's model list, and test the connection. In the Chat the test also
 * checks tool calling, which the bot needs. Stored as editor preferences
 * (`nodeweb.ai.settings`), never in project files.
 */
import { useState } from 'react';
import { testConnection, useAISettings } from '../../ai/aiSettings';
import { GROUP_LABELS, presetFor, PROVIDER_PRESETS, type ProviderGroup } from '../../ai/providers';
import { listModels, testToolCalling } from '../../agent/chatClient';
import { Button } from '../../ui/Button';
import { cn } from '../../ui/cn';

const input = 'rounded-control border border-border-base bg-canvas px-1.5 py-1 text-text-primary';
const GROUPS: ProviderGroup[] = ['local', 'cloud', 'other'];

export function AISettingsSection({ mode = 'assistant' }: { mode?: 'assistant' | 'chat' }) {
  const s = useAISettings();
  const preset = presetFor(s);
  const [test, setTest] = useState<{ ok: boolean; message: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [models, setModels] = useState<string[] | null>(null);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const suggestions = models ?? preset.models ?? [];
  const showKey = preset.needsKey || preset.id === 'custom';

  return (
    <div className="flex flex-col gap-2 border-b border-border-base p-3 text-xs" data-testid="ai-settings">
      <label className="flex flex-col gap-1 text-text-secondary">
        AI service
        <select
          aria-label="AI service"
          className="rounded-control border border-border-base bg-canvas px-1 py-1 text-text-primary"
          value={preset.id}
          onChange={(e) => {
            s.selectPreset(e.target.value);
            setModels(null);
            setModelsError(null);
            setTest(null);
          }}
        >
          {GROUPS.map((g) => (
            <optgroup key={g} label={GROUP_LABELS[g]}>
              {PROVIDER_PRESETS.filter((p) => p.group === g).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <p className="text-[11px] text-text-muted" data-testid="ai-preset-notes">
        {preset.notes}
        {preset.keyUrl && (
          <>
            {' '}
            Get a key: <span className="select-all break-all text-text-secondary">{preset.keyUrl}</span>
          </>
        )}
      </p>
      {preset.protocol !== 'mock' && (
        <>
          <label className="flex flex-col gap-1 text-text-secondary">
            Base URL
            <input aria-label="AI base URL" className={input} placeholder={preset.baseUrl || 'http://localhost:8080/v1'} value={s.baseUrl} maxLength={300} onChange={(e) => s.update({ baseUrl: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1 text-text-secondary">
            Model
            <input aria-label="AI model" list="nodeweb-ai-models" className={input} placeholder={preset.model || 'model name'} value={s.model} maxLength={200} onChange={(e) => s.update({ model: e.target.value })} />
            <datalist id="nodeweb-ai-models">
              {suggestions.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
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
      {showKey && (
        <>
          <label className="flex flex-col gap-1 text-text-secondary">
            {preset.needsKey ? `${preset.label} API key` : 'API key (optional)'}
            <input aria-label="API key" type="password" autoComplete="off" className={input} value={s.apiKey} maxLength={500} onChange={(e) => s.update({ apiKey: e.target.value })} />
          </label>
          <label className="flex items-center gap-1.5 text-text-secondary">
            <input type="checkbox" className="accent-accent" checked={s.rememberKey} onChange={(e) => s.update({ rememberKey: e.target.checked })} />
            Remember keys on this device (stored unencrypted in app storage)
          </label>
        </>
      )}
      <div className="flex items-center gap-2">
        <Button
          disabled={testing}
          title={mode === 'chat' ? 'Checks that the model answers and can call tools' : 'Checks that the model answers'}
          onClick={async () => {
            setTesting(true);
            setTest(mode === 'chat' ? await testToolCalling(useAISettings.getState()) : await testConnection(useAISettings.getState()));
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
        Each service keeps its own key; keys are never saved in project files. The desktop app can reach the listed cloud services and any server on this computer (localhost). The service must also accept requests from this app (CORS) — local servers usually need an “allow origins / CORS” setting.
      </p>
    </div>
  );
}
