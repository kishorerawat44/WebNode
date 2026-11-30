/**
 * Bug report builder (docs/BUG_REPORTS.md). Produces a Markdown report
 * (to paste into a chat / issue) and the same data as JSON, from:
 * the user's description, environment, AI connection (never the key),
 * project summary, recent actions and the error log.
 *
 * The whole report passes through `redact()` once more at the end, so a
 * secret that slipped into any field is still removed.
 */
import { isTauri } from '@tauri-apps/api/core';
import { version as APP_VERSION } from '../../package.json';
import type { ProjectDocument } from '../core/document/types';
import { serializeDocument } from '../core/document/serialize';
import { findReferenceIssues } from '../core/document/validate';
import { presetFor } from '../ai/providers';
import { redact, type ActionEntry, type ErrorEntry } from './errorLog';

export interface BugReportInput {
  description: string;
  errors: readonly ErrorEntry[];
  actions: readonly ActionEntry[];
  doc: ProjectDocument | null;
  /** Attach the full project JSON (asset bytes are never included). */
  includeProject: boolean;
  ai: { preset: string; provider: string; model: string; baseUrl: string; apiKey: string };
  ui: { workspace: string; rightDockTab: string };
  now?: number;
}

export interface BugReport {
  generatedAt: string;
  app: { name: string; version: string; runtime: string };
  environment: Record<string, string>;
  ui: { workspace: string; rightDockTab: string };
  ai: { service: string; protocol: string; model: string; baseUrl: string; apiKeySet: boolean };
  project: Record<string, unknown> | null;
  description: string;
  actions: { time: string; text: string }[];
  errors: { time: string; source: string; message: string; count: number; context?: string; stack?: string }[];
  projectFile?: unknown;
}

function runtimeName(): string {
  try {
    return isTauri() ? 'Desktop app (Tauri)' : 'Web browser';
  } catch {
    return 'Web browser';
  }
}

function webglInfo(): string {
  if (typeof WebGL2RenderingContext === 'undefined' || typeof document === 'undefined') return 'WebGL2 not available';
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return 'WebGL2 not available';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return `WebGL2 — ${renderer}`;
  } catch {
    return 'WebGL2 check failed';
  }
}

function environment(): Record<string, string> {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const scr = typeof screen !== 'undefined' ? screen : undefined;
  return {
    userAgent: nav?.userAgent ?? 'unknown',
    platform: (nav as Navigator & { userAgentData?: { platform?: string } })?.userAgentData?.platform || nav?.platform || 'unknown',
    language: nav?.language ?? 'unknown',
    screen: scr ? `${scr.width}×${scr.height} @${typeof devicePixelRatio === 'number' ? devicePixelRatio : 1}x` : 'unknown',
    window: typeof innerWidth === 'number' ? `${innerWidth}×${innerHeight}` : 'unknown',
    online: nav ? String(nav.onLine) : 'unknown',
    graphics: webglInfo(),
  };
}

function projectSummary(doc: ProjectDocument): Record<string, unknown> {
  let issues: string[];
  try {
    issues = findReferenceIssues(doc).map((i) => `${i.path}: ${i.message}`);
  } catch (error) {
    issues = [`validation crashed: ${(error as Error).message}`];
  }
  return {
    schemaVersion: doc.meta.schemaVersion,
    pages: doc.website.pages.length,
    elements: doc.website.pages.reduce((n, p) => n + p.elements.length, 0),
    sceneObjects: doc.scene.objects.length,
    objectKinds: [...new Set(doc.scene.objects.map((o) => o.kind))].join(', ') || 'none',
    animationTracks: doc.animations.tracks.length,
    graphNodes: doc.nodeGraph.nodes.length,
    graphWires: doc.nodeGraph.edges.length,
    assets: doc.assets.length,
    referenceIssues: issues.slice(0, 20),
  };
}

const iso = (t: number) => new Date(t).toISOString();

export function buildBugReport(input: BugReportInput): BugReport {
  const service = presetFor({ preset: input.ai.preset, provider: input.ai.provider as Parameters<typeof presetFor>[0]['provider'] });
  const report: BugReport = {
    generatedAt: iso(input.now ?? Date.now()),
    app: { name: 'NODEWEB', version: APP_VERSION, runtime: runtimeName() },
    environment: environment(),
    ui: input.ui,
    ai: {
      service: service.label,
      protocol: service.protocol,
      model: input.ai.model || service.model || '(none)',
      baseUrl: input.ai.baseUrl || service.baseUrl || '(none)',
      apiKeySet: input.ai.apiKey.trim().length > 0,
    },
    project: input.doc ? projectSummary(input.doc) : null,
    description: input.description.trim(),
    actions: input.actions.map((a) => ({ time: iso(a.time), text: a.text })),
    errors: input.errors.map((e) => ({
      time: iso(e.time),
      source: e.source,
      message: e.message,
      count: e.count,
      ...(e.context ? { context: e.context } : {}),
      ...(e.stack ? { stack: e.stack } : {}),
    })),
  };
  if (input.includeProject && input.doc) report.projectFile = JSON.parse(serializeDocument(input.doc));
  // Final safety net: redact the serialized report and parse it back.
  return JSON.parse(redact(JSON.stringify(report))) as BugReport;
}

export function bugReportJson(report: BugReport): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}

function fence(text: string): string {
  return `\`\`\`\n${text.replace(/```/g, "'''")}\n\`\`\``;
}

export function bugReportMarkdown(report: BugReport): string {
  const lines: string[] = [];
  lines.push(`# NODEWEB bug report`, '');
  lines.push(`Generated ${report.generatedAt} · NODEWEB ${report.app.version} · ${report.app.runtime}`, '');
  lines.push('## What happened', '', report.description || '_(no description given)_', '');
  lines.push(`## Errors (${report.errors.length})`, '');
  if (!report.errors.length) lines.push('_No errors were recorded in this session._', '');
  report.errors.forEach((e, i) => {
    lines.push(`${i + 1}. **[${e.source}]** ${e.time}${e.count > 1 ? ` (×${e.count})` : ''}${e.context ? ` — ${e.context}` : ''}`);
    lines.push('', fence(e.message), '');
    if (e.stack) lines.push('<details><summary>Stack</summary>', '', fence(e.stack), '', '</details>', '');
  });
  lines.push('## Recent actions', '');
  if (!report.actions.length) lines.push('_None recorded._');
  for (const a of report.actions) lines.push(`- ${a.time.slice(11, 19)} ${a.text}`);
  lines.push('', '## Environment', '');
  for (const [k, v] of Object.entries(report.environment)) lines.push(`- **${k}:** ${v}`);
  lines.push(`- **workspace:** ${report.ui.workspace} · right dock: ${report.ui.rightDockTab}`);
  lines.push('', '## AI connection', '');
  lines.push(`- **service:** ${report.ai.service} (${report.ai.protocol})`, `- **model:** ${report.ai.model}`, `- **base URL:** ${report.ai.baseUrl}`, `- **API key set:** ${report.ai.apiKeySet ? 'yes (not included)' : 'no'}`);
  lines.push('', '## Project', '');
  if (!report.project) lines.push('_No project open._');
  else {
    for (const [k, v] of Object.entries(report.project)) {
      if (Array.isArray(v)) lines.push(`- **${k}:** ${v.length ? '' : 'none'}`, ...v.map((x) => `  - ${String(x)}`));
      else lines.push(`- **${k}:** ${String(v)}`);
    }
  }
  if (report.projectFile !== undefined) {
    lines.push('', '<details><summary>Project file (JSON)</summary>', '', '```json', JSON.stringify(report.projectFile, null, 2), '```', '', '</details>');
  }
  lines.push('', '_API keys and tokens are removed automatically. Check the report before sharing it._', '');
  return lines.join('\n');
}

export function bugReportFileName(report: BugReport, ext: 'md' | 'json'): string {
  return `nodeweb-bug-report-${report.generatedAt.replace(/[:.]/g, '-').slice(0, 19)}.${ext}`;
}
