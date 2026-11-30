/**
 * “Report a problem” dialog: describe what happened, review the generated
 * report (errors, actions, environment, AI connection without keys,
 * project summary), then copy it or download it as .md / .json.
 */
import { useMemo, useState } from 'react';
import { Copy, Download, Trash2 } from 'lucide-react';
import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { useDocumentStore } from '../core/store/documentStore';
import { useSessionStore } from '../core/store/sessionStore';
import { useAISettings } from '../ai/aiSettings';
import { downloadBytes } from '../core/download';
import { useErrorLog } from './errorLog';
import { bugReportFileName, bugReportJson, bugReportMarkdown, buildBugReport } from './bugReport';

export function BugReportDialog() {
  const open = useErrorLog((s) => s.open);
  if (!open) return null;
  return <BugReportBody />;
}

function BugReportBody() {
  const setOpen = useErrorLog((s) => s.setOpen);
  const errors = useErrorLog((s) => s.entries);
  const actions = useErrorLog((s) => s.actions);
  const clear = useErrorLog((s) => s.clear);
  const doc = useDocumentStore((s) => s.document);
  const workspace = useSessionStore((s) => s.workspace);
  const rightDockTab = useSessionStore((s) => s.rightDockTab);
  const ai = useAISettings();
  const [description, setDescription] = useState('');
  const [includeProject, setIncludeProject] = useState(false);
  const [status, setStatus] = useState('');

  const report = useMemo(
    () =>
      buildBugReport({
        description,
        errors,
        actions,
        doc,
        includeProject,
        ai: { preset: ai.preset, provider: ai.provider, model: ai.model, baseUrl: ai.baseUrl, apiKey: ai.apiKey },
        ui: { workspace, rightDockTab },
      }),
    [description, errors, actions, doc, includeProject, ai.preset, ai.provider, ai.model, ai.baseUrl, ai.apiKey, workspace, rightDockTab],
  );
  const markdown = useMemo(() => bugReportMarkdown(report), [report]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      setStatus('Copied — paste it into the chat or an issue.');
    } catch {
      setStatus('Copying is blocked here — use Download .md instead.');
    }
  };
  const save = (ext: 'md' | 'json') => {
    const text = ext === 'md' ? markdown : bugReportJson(report);
    downloadBytes(bugReportFileName(report, ext), new TextEncoder().encode(text), ext === 'md' ? 'text/markdown' : 'application/json');
    setStatus(`Saved ${bugReportFileName(report, ext)} to your downloads.`);
  };

  return (
    <Dialog
      title="Report a problem"
      width="md"
      testId="bug-report-dialog"
      onClose={() => setOpen(false)}
      footer={
        <>
          <Button onClick={() => save('json')}>
            <Download className="h-3 w-3" /> .json
          </Button>
          <Button onClick={() => save('md')}>
            <Download className="h-3 w-3" /> Download .md
          </Button>
          <Button variant="primary" onClick={() => void copy()}>
            <Copy className="h-3 w-3" /> Copy report
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-xs">
        <p className="text-text-secondary">
          {errors.length ? `${errors.length} error${errors.length === 1 ? '' : 's'} recorded this session.` : 'No errors recorded this session.'} Describe what you did and what went wrong, then copy or download the report and send it. Nothing is sent automatically.
        </p>
        <label className="flex flex-col gap-1">
          <span className="text-text-secondary">What happened?</span>
          <textarea
            aria-label="What happened"
            autoFocus
            maxLength={4000}
            className="h-20 resize-none rounded-control border border-border-base bg-canvas px-2 py-1.5 text-text-primary"
            placeholder="e.g. I asked the chat to build a website and it showed an error…"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <label className="flex items-center gap-1.5 text-text-secondary" title="Adds the project JSON (texts, scene, graph). Asset files are never included.">
          <input type="checkbox" className="accent-accent" checked={includeProject} disabled={!doc} onChange={(e) => setIncludeProject(e.target.checked)} />
          Include the project file (helps reproduce; contains your texts)
        </label>
        <details>
          <summary className="cursor-pointer text-text-secondary">Preview report</summary>
          <pre data-testid="bug-report-preview" className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-control bg-canvas p-2 font-mono text-[10px] text-text-muted">
            {markdown}
          </pre>
        </details>
        <div className="flex items-center gap-2">
          <span className="flex-1 text-[11px] text-text-muted" role="status">
            {status || 'API keys and tokens are removed automatically.'}
          </span>
          <button type="button" className="flex items-center gap-1 text-[11px] text-text-muted hover:text-text-primary disabled:opacity-40" disabled={!errors.length && !actions.length} onClick={clear}>
            <Trash2 className="h-3 w-3" aria-hidden /> Clear log
          </button>
        </div>
      </div>
    </Dialog>
  );
}
