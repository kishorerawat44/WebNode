/**
 * Wires the error log to the app: global error capture, error toasts,
 * breadcrumbs for workspace / dock / project changes, and redaction of the
 * user's saved AI keys. Returns an uninstaller.
 */
import { useAISettings } from '../ai/aiSettings';
import { useDocumentStore } from '../core/store/documentStore';
import { useSessionStore } from '../core/store/sessionStore';
import { useToastStore } from '../core/store/toastStore';
import { installErrorCapture, recordAction, recordError, registerSecretSource } from './errorLog';

export function installDiagnostics(): () => void {
  const offSecrets = registerSecretSource(() => {
    const s = useAISettings.getState();
    return [s.apiKey, ...Object.values(s.keys ?? {})].filter((k): k is string => typeof k === 'string' && k.length > 0);
  });
  const offCapture = installErrorCapture();

  const seenToasts = new Set<number>();
  const offToasts = useToastStore.subscribe((state) => {
    for (const t of state.toasts) {
      if (seenToasts.has(t.id)) continue;
      seenToasts.add(t.id);
      if (t.kind === 'error') recordError('toast', t.message);
      else recordAction(`Notice: ${t.message}`);
    }
  });

  const offSession = useSessionStore.subscribe((s, prev) => {
    if (s.workspace !== prev.workspace) recordAction(`Opened workspace ${s.workspace}`);
    if (s.rightDockTab !== prev.rightDockTab) recordAction(`Right dock tab ${s.rightDockTab}`);
  });

  const offDoc = useDocumentStore.subscribe((s, prev) => {
    if (s.document?.meta.id !== prev.document?.meta.id) recordAction(s.document ? `Project opened (schema v${s.document.meta.schemaVersion})` : 'Project closed');
    if (s.busy !== prev.busy && s.busy) recordAction(`File operation: ${s.busy}`);
  });

  return () => {
    offSecrets();
    offCapture();
    offToasts();
    offSession();
    offDoc();
  };
}
