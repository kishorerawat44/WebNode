import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../App';
import { createEmptyProject } from '../core/document/factory';
import { useDocumentStore } from '../core/store/documentStore';
import { useToastStore } from '../core/store/toastStore';
import { useAISettings, resetAISettingsForTests } from '../ai/aiSettings';
import { resetStores } from '../test/resetStores';
import { installErrorCapture, recordAction, recordError, redact, registerSecretSource, useErrorLog } from './errorLog';
import { buildBugReport, bugReportMarkdown, bugReportFileName } from './bugReport';
import { installDiagnostics } from './installDiagnostics';
import { ErrorBoundary } from './ErrorBoundary';

const AI = { preset: 'openai', provider: 'openai-compatible', model: 'gpt-4.1-mini', baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-proj-SECRETSECRETSECRET123456' };

beforeEach(() => {
  resetStores();
  resetAISettingsForTests();
});

describe('redaction', () => {
  it('removes common key formats, auth headers and key query params', () => {
    const text = [
      'Authorization: Bearer abcdefghijklmnop1234',
      'x-api-key: sk-ant-api03-ABCDEFGHIJKL',
      'key sk-or-v1-0123456789abcdef0123',
      'gsk_ABCDEFGHIJKLMNOPQRST',
      'AIzaSyA1234567890123456789012345678901',
      'hf_abcdefghijklmnopqrstuvwxyz',
      'ghp_abcdefghijklmnopqrstuvwxyz12',
      'https://x.test/v1?key=topsecret&a=1',
      '{"api_key":"abc123456789"}',
    ].join('\n');
    const out = redact(text);
    for (const s of ['abcdefghijklmnop1234', 'sk-ant-api03', 'sk-or-v1', 'gsk_', 'AIzaSy', 'hf_abc', 'ghp_', 'topsecret', 'abc123456789']) expect(out).not.toContain(s);
    expect(out).toContain('a=1');
    expect(redact('a plain error: model not found (404)')).toBe('a plain error: model not found (404)');
  });

  it('removes registered live secrets of any shape', () => {
    const off = registerSecretSource(() => ['my-odd-local-key']);
    expect(redact('failed with my-odd-local-key in it')).toBe('failed with [REDACTED] in it');
    off();
    expect(redact('my-odd-local-key')).toBe('my-odd-local-key');
  });
});

describe('error log', () => {
  it('records redacted errors, collapses repeats and stays bounded', () => {
    recordError('ai', new Error('401 for key sk-proj-AAAAAAAAAAAAAAAAAAAA'), 'OpenAI · gpt');
    recordError('ai', new Error('401 for key sk-proj-AAAAAAAAAAAAAAAAAAAA'), 'OpenAI · gpt');
    const [e] = useErrorLog.getState().entries;
    expect(e.message).toBe('401 for key [REDACTED]');
    expect(e.count).toBe(2);
    expect(useErrorLog.getState().unseen).toBe(2);
    for (let i = 0; i < 150; i++) recordError('app', `e${i}`);
    expect(useErrorLog.getState().entries).toHaveLength(100);
    for (let i = 0; i < 60; i++) recordAction(`a${i}`);
    expect(useErrorLog.getState().actions).toHaveLength(40);
  });

  it('captures uncaught errors, unhandled rejections and console.error', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const off = installErrorCapture(window);
    try {
      window.dispatchEvent(new ErrorEvent('error', { error: new Error('boom'), message: 'boom', filename: 'app.js', lineno: 3, colno: 7 }));
      const rejection = new Event('unhandledrejection') as Event & { reason?: unknown };
      rejection.reason = new Error('async boom');
      window.dispatchEvent(rejection);
      console.error('Something failed', { code: 7 });
    } finally {
      off();
      spy.mockRestore();
    }
    const entries = useErrorLog.getState().entries;
    expect(entries.map((e) => [e.source, e.message])).toEqual([
      ['uncaught', 'boom'],
      ['promise', 'async boom'],
      ['console', 'Something failed {"code":7}'],
    ]);
    expect(entries[0].context).toBe('app.js:3:7');
  });
});

describe('bug report', () => {
  it('summarises everything without the API key; project JSON only on request', () => {
    recordError('ai', new Error(`Unauthorized (${AI.apiKey})`));
    recordAction('Opened workspace preview');
    const doc = createEmptyProject('Secret Project', 1);
    const base = { description: 'Chat failed', errors: useErrorLog.getState().entries, actions: useErrorLog.getState().actions, doc, ai: AI, ui: { workspace: 'canvas', rightDockTab: 'chat' }, now: Date.UTC(2026, 10, 30, 12) };
    const report = buildBugReport({ ...base, includeProject: false });
    const md = bugReportMarkdown(report);
    expect(JSON.stringify(report)).not.toContain(AI.apiKey);
    expect(md).not.toContain(AI.apiKey);
    expect(report.ai).toEqual({ service: 'OpenAI', protocol: 'openai', model: 'gpt-4.1-mini', baseUrl: 'https://api.openai.com/v1', apiKeySet: true });
    expect(report.project).toMatchObject({ pages: 1, sceneObjects: doc.scene.objects.length, referenceIssues: [] });
    expect(report.app.name).toBe('NODEWEB');
    expect(report.app.version).toMatch(/^\d+\.\d+\.\d+/);
    expect(md).toContain('## What happened\n\nChat failed');
    expect(md).toContain('**[ai]**');
    expect(md).toContain('Opened workspace preview');
    expect(md).toContain('API key set:** yes (not included)');
    expect(md).not.toContain('Secret Project');
    expect(report.projectFile).toBeUndefined();
    expect(bugReportFileName(report, 'md')).toBe('nodeweb-bug-report-2026-11-30T12-00-00.md');

    const withProject = buildBugReport({ ...base, includeProject: true });
    expect(JSON.stringify(withProject.projectFile)).toContain('Secret Project');
  });
});

describe('error boundary', () => {
  it('shows a fallback, records the crash and recovers on Try again', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let broken = true;
    function Bomb() {
      if (broken) throw new Error('render exploded');
      return <p>works</p>;
    }
    const user = userEvent.setup();
    render(
      <ErrorBoundary area="Test panel">
        <Bomb />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Test panel stopped working.');
    expect(screen.getByRole('alert')).toHaveTextContent('render exploded');
    const entry = useErrorLog.getState().entries.find((e) => e.source === 'panel')!;
    expect(entry).toMatchObject({ message: 'render exploded', context: 'Test panel crashed' });
    expect(entry.stack).toContain('Component stack');
    await user.click(screen.getByRole('button', { name: 'Create bug report' }));
    expect(useErrorLog.getState().open).toBe(true);
    broken = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText('works')).toBeInTheDocument();
    spy.mockRestore();
  });
});

describe('report dialog in the app', () => {
  let off: (() => void) | undefined;
  afterEach(() => off?.());

  it('error toasts raise the top-bar badge; the dialog copies a redacted report', async () => {
    off = installDiagnostics();
    act(() => useAISettings.getState().selectPreset('openai'));
    act(() => useAISettings.getState().update({ apiKey: 'live-key-0123456789' }));
    const user = userEvent.setup();
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<App />);
    await act(async () => {
      await useDocumentStore.getState().createProject('Report test');
    });
    act(() => useToastStore.getState().push('error', 'Export failed: request with live-key-0123456789'));
    const button = await screen.findByRole('button', { name: /Report a problem — 1 new error/ });
    await user.click(button);
    expect(screen.getByTestId('bug-report-dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Report a problem' })).toBeInTheDocument(); // badge cleared
    await user.type(screen.getByLabelText('What happened'), 'Export broke');
    expect(screen.getByTestId('bug-report-preview')).toHaveTextContent('Export failed: request with [REDACTED]');
    await user.click(screen.getByRole('button', { name: /Copy report/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copied = (writeText.mock.calls[0] as unknown as [string])[0];
    expect(copied).toContain('Export broke');
    expect(copied).toContain('[toast]');
    expect(copied).not.toContain('live-key-0123456789');
    expect(copied).toContain('Project opened');
    expect(within(screen.getByTestId('bug-report-dialog')).getByRole('status')).toHaveTextContent('Copied');
  });
});
