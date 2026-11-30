/**
 * Chat bot turn loop: user message → model → tool calls (validated agent
 * tools on a working copy) → model … → final reply. The caller applies the
 * resulting document as ONE undoable edit.
 */
import type { ProjectDocument } from '../core/document/types';
import { AGENT_TOOLS, findTool, runTool } from './tools';
import type { ChatClient, ChatMessage, ToolSpec } from './chatClient';

export interface ToolStep {
  callId: string;
  name: string;
  args: unknown;
  ok: boolean;
  summary: string;
  changed: boolean;
}

export interface ChatTurnOptions {
  client: ChatClient;
  /** Earlier conversation (user / assistant / tool messages, no system). */
  history: readonly ChatMessage[];
  userText: string;
  doc: ProjectDocument;
  /** When false only read-only tools are offered and write calls are refused. */
  allowEdits: boolean;
  maxSteps?: number;
  signal?: AbortSignal;
  onStep?: (step: ToolStep) => void;
}

export interface ChatTurnResult {
  /** Messages added this turn (user, assistant, tool …, final assistant). */
  added: ChatMessage[];
  reply: string;
  doc: ProjectDocument;
  changed: boolean;
  steps: ToolStep[];
  /** True when the step limit stopped the loop. */
  truncated: boolean;
}

const MAX_TOOL_RESULT = 12_000;
const MAX_HISTORY = 40;

export function toolSpecs(allowEdits: boolean): ToolSpec[] {
  return AGENT_TOOLS.filter((t) => allowEdits || t.readOnly).map((t) => ({ name: t.name, description: t.description, parameters: t.inputSchema }));
}

export function systemPrompt(doc: ProjectDocument, allowEdits: boolean): string {
  const objects = doc.scene.objects.slice(0, 60).map((o) => `${o.name} (${o.kind}, id ${o.id})`).join('; ') || 'none';
  const pages = doc.website.pages.map((p) => `${p.name} (id ${p.id}${p.elements.some((e) => e.type === 'scene3d') ? ', has 3D scene' : ', no 3D scene element'})`).join('; ');
  return [
    'You are the NODEWEB assistant inside a visual editor for interactive 3D websites.',
    'You change the open project only by calling the provided tools. Never claim a change you did not make with a successful tool call.',
    'Use only ids returned by tools or listed below; never invent ids. If a tool fails, read the error, fix the arguments and retry, or explain the problem.',
    'Rotations are in degrees. Colours are #rrggbb. Positions are in metres with +Y up; the ground is y=0.',
    'The 3D scene appears on a website page only inside a scene3d page element.',
    'You cannot import files, generate code, or access the internet. Images and 3D models must be imported by the user.',
    allowEdits ? 'Edits are allowed. All of your changes this turn become one undo step.' : 'Edits are turned OFF: you may only read the project and answer questions.',
    'Keep replies short and say what you changed.',
    '',
    `Project “${doc.meta.name}”. Pages: ${pages}. Scene objects: ${objects}${doc.scene.objects.length > 60 ? ' …' : ''}. Active camera: ${doc.scene.activeCameraId ?? 'none'}. Node graph: ${doc.nodeGraph.nodes.length} nodes.`,
  ].join('\n');
}

function parseArgs(raw: string): { ok: true; value: unknown } | { ok: false; error: string } {
  if (!raw.trim()) return { ok: true, value: {} };
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return { ok: false, error: 'The tool arguments were not valid JSON.' };
  }
}

export async function runChatTurn(o: ChatTurnOptions): Promise<ChatTurnResult> {
  const maxSteps = o.maxSteps ?? 12;
  const tools = toolSpecs(o.allowEdits);
  const added: ChatMessage[] = [{ role: 'user', content: o.userText }];
  const steps: ToolStep[] = [];
  let doc = o.doc;
  let changed = false;

  // Trim old history at a user message so tool results keep their calls.
  let history = o.history.slice(-MAX_HISTORY);
  const firstUser = history.findIndex((m) => m.role === 'user');
  history = firstUser > 0 ? history.slice(firstUser) : firstUser < 0 ? [] : history;

  for (let round = 0; round < maxSteps; round++) {
    if (o.signal?.aborted) throw new DOMException('Stopped', 'AbortError');
    const messages: ChatMessage[] = [{ role: 'system', content: systemPrompt(doc, o.allowEdits) }, ...history, ...added];
    const reply = await o.client.chat(messages, tools, o.signal);
    if (!reply.toolCalls.length) {
      const text = reply.content.trim() || (changed ? 'Done.' : 'I have nothing to add.');
      added.push({ role: 'assistant', content: text });
      return { added, reply: text, doc, changed, steps, truncated: false };
    }
    added.push({ role: 'assistant', content: reply.content || null, tool_calls: reply.toolCalls });
    for (const call of reply.toolCalls) {
      if (o.signal?.aborted) throw new DOMException('Stopped', 'AbortError');
      const parsed = parseArgs(call.function.arguments);
      const tool = findTool(call.function.name);
      let result: Record<string, unknown>;
      let step: ToolStep;
      if (!parsed.ok) {
        result = { error: parsed.error };
        step = { callId: call.id, name: call.function.name, args: call.function.arguments, ok: false, summary: parsed.error, changed: false };
      } else if (tool && !tool.readOnly && !o.allowEdits) {
        result = { error: 'Edits are turned off in the chat panel. Ask the user to enable “Allow edits”.' };
        step = { callId: call.id, name: call.function.name, args: parsed.value, ok: false, summary: 'Refused: edits are off', changed: false };
      } else {
        const out = runTool(doc, call.function.name, parsed.value);
        doc = out.doc;
        changed ||= out.changed;
        result = out.result;
        step = { callId: call.id, name: call.function.name, args: parsed.value, ok: out.ok, summary: out.summary, changed: out.changed };
      }
      steps.push(step);
      o.onStep?.(step);
      let content = JSON.stringify(result);
      if (content.length > MAX_TOOL_RESULT) content = `${content.slice(0, MAX_TOOL_RESULT)}… (truncated)`;
      added.push({ role: 'tool', tool_call_id: call.id, content });
    }
  }
  const text = `Stopped after ${maxSteps} tool rounds.${changed ? ' The changes made so far are applied.' : ''}`;
  added.push({ role: 'assistant', content: text });
  return { added, reply: text, doc, changed, steps, truncated: true };
}
