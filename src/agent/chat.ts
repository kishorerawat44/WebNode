/**
 * Chat bot turn loop: user message → model → tool calls (validated agent
 * tools on a working copy) → model … → final reply. The caller applies the
 * resulting document as ONE undoable edit.
 */
import type { ProjectDocument } from '../core/document/types';
import { AGENT_TOOLS, findTool, runTool } from './tools';
import { ChatError, hasImages, withoutImages, type ChatClient, type ChatMessage, type ContentPart, type ToolSpec } from './chatClient';
import { WEB_TOOLS, findWebTool, runWebTool, type WebToolContext } from './webTools';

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
  /** Extra user content: attached images (sent to vision models) and document text. */
  attachments?: readonly ContentPart[];
  doc: ProjectDocument;
  /** When false only read-only tools are offered and write calls are refused. */
  allowEdits: boolean;
  maxSteps?: number;
  /** Enables the internet tools (image search/import, Wikipedia). */
  web?: Omit<WebToolContext, 'signal'>;
  signal?: AbortSignal;
  onStep?: (step: ToolStep) => void;
  /** Called when the turn had to drop images because the model cannot read them. */
  onNotice?: (text: string) => void;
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
  /** True when images were dropped because the model rejected them. */
  imagesDropped?: boolean;
}

/** Does a provider error look like “this model cannot take images”? */
export function isVisionUnsupported(error: unknown): boolean {
  const msg = (error as Error)?.message ?? '';
  const status = error instanceof ChatError ? error.status : undefined;
  if (status !== undefined && ![400, 404, 415, 422, 500].includes(status)) return false;
  return /image|vision|multi-?modal|image_url|content.*(must be a string|array|list)|unsupported content/i.test(msg);
}

const MAX_TOOL_RESULT = 12_000;
const MAX_HISTORY = 40;

export function toolSpecs(allowEdits: boolean, web = false): ToolSpec[] {
  const tools = [...AGENT_TOOLS, ...(web ? WEB_TOOLS : [])];
  return tools.filter((t) => allowEdits || t.readOnly).map((t) => ({ name: t.name, description: t.description, parameters: t.inputSchema }));
}

/** How to build a whole website (added to the system prompt when edits are allowed). */
export function websiteBuilderGuide(web: boolean): string {
  return [
    'WEBSITE BUILDER — when the user asks for a website (from a short prompt or by pasting their content):',
    '1. Plan the pages and sections. Use the user\'s own text where they gave it (do not drop content); otherwise write clear, specific copy. Typical sections: navigation, hero, features/services, about, gallery, testimonials, contact, footer.',
    web
      ? '2. Images: call search_images with short keywords for the hero and key sections, then import_image for 2–8 good results (prefer large, relevant ones). Put the returned assetId on image elements. Add the returned credit lines in a small footer text ("Image credits: …"). Use search_wikipedia only for facts about real topics.'
      : '2. Images: internet access is off, so you cannot fetch images. Use existing image assets if any; otherwise design with colour, gradients and 3D, and tell the user they can turn on "Web" in the chat or import images in the Assets workspace.',
    '3. Call build_website ONCE with the whole plan: theme (font, background, text, accent), siteTitle, description and every page with its full element tree. Use replaceExisting:true when the user wants a new site. Use var(--nw-accent), var(--nw-text) and var(--nw-bg) in styles so colours follow the theme. Make it responsive (sections: padding "96px 24px", maxWidth containers, flex/grid; mobileStyle for smaller fonts and single columns). Give headings and cards motion, e.g. motion "fade-up" with motionTrigger "scroll" and staggered motionDelay (0, 120, 240 ms).',
    '4. 3D: put a scene3d element in the hero (style height "70vh" or similar). Build a relevant 3D composition from primitives (box, sphere, cylinder, cone, torus, plane), groups and 3D text with colours matching the theme; add a camera (set_scene_settings activeCameraId) and lights (ambient + directional or point); set the scene background to the theme background.',
    '5. Animate: animate_object for loops (spin, float, pulse, sway) using the same duration for all loops, pop-in/rise-in for entrances; add_interaction for hover-grow / click-spin / scroll-camera.',
    '5b. USER ASSETS come first: when the user attached or listed images, 3D models or documents, use them (list_assets shows ids, pixel sizes, model sizes and animation clips). You can see attached images: choose where each fits (hero, gallery, team, product), write accurate alt text, and pick theme colours that match them. Place 3D models with add_scene_object kind "model" (fitSize in metres, onGround, animation = one of its clips), then animate_object / add_interaction them. Use document text as the site content. Do not search the internet for something the user already supplied.',
    '6. Call validate_project, then reply with a short summary: pages, sections, images (with credits), 3D objects and animations, and remind the user to open Preview.',
    'Work in as few tool rounds as possible (several tool calls per round are fine).',
  ].join('\n');
}

export function systemPrompt(doc: ProjectDocument, allowEdits: boolean, web = false): string {
  const objects = doc.scene.objects.slice(0, 60).map((o) => `${o.name} (${o.kind}, id ${o.id})`).join('; ') || 'none';
  const pages = doc.website.pages.map((p) => `${p.name} (id ${p.id}${p.elements.some((e) => e.type === 'scene3d') ? ', has 3D scene' : ', no 3D scene element'})`).join('; ');
  return [
    'You are the NODEWEB assistant inside a visual editor for interactive 3D websites.',
    'You change the open project only by calling the provided tools. Never claim a change you did not make with a successful tool call.',
    'Use only ids returned by tools or listed below; never invent ids. If a tool fails, read the error, fix the arguments and retry, or explain the problem.',
    'Rotations are in degrees. Colours are #rrggbb. Positions are in metres with +Y up; the ground is y=0.',
    'The 3D scene appears on a website page only inside a scene3d page element.',
    web
      ? 'You can search and import free images (search_images, import_image) and look up facts (search_wikipedia). You cannot import 3D model files, browse arbitrary websites or generate code; build 3D content from primitives.'
      : 'You cannot import files, generate code, or access the internet. Images and 3D model files must be imported by the user.',
    allowEdits ? 'Edits are allowed. All of your changes this turn become one undo step.' : 'Edits are turned OFF: you may only read the project and answer questions.',
    'Keep replies short and say what you changed.',
    ...(allowEdits ? ['', websiteBuilderGuide(web)] : []),
    '',
    assetSummary(doc),
    `Project “${doc.meta.name}”. Pages: ${pages}. Scene objects: ${objects}${doc.scene.objects.length > 60 ? ' …' : ''}. Active camera: ${doc.scene.activeCameraId ?? 'none'}. Node graph: ${doc.nodeGraph.nodes.length} nodes.`,
  ].join('\n');
}

function assetSummary(doc: ProjectDocument): string {
  if (!doc.assets.length) return 'Asset library: empty.';
  const items = doc.assets.slice(0, 40).map((a) => {
    const extra = a.kind === 'image' ? (a.width ? `${a.width}×${a.height}px` : '') : [a.bounds ? `${a.bounds.max.map((v, i) => Math.round((v - a.bounds!.min[i]) * 100) / 100).join('×')} m` : '', a.animations?.length ? `clips: ${a.animations.join(', ')}` : ''].filter(Boolean).join(', ');
    return `${a.name} (${a.kind}, id ${a.id}${extra ? `, ${extra}` : ''})`;
  });
  return `Asset library: ${items.join('; ')}${doc.assets.length > 40 ? ' … (list_assets for all)' : ''}.`;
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
  const maxSteps = o.maxSteps ?? 40;
  const web = !!o.web;
  const tools = toolSpecs(o.allowEdits, web);
  const firstMessage: ChatMessage = o.attachments?.length ? { role: 'user', content: [{ type: 'text', text: o.userText }, ...o.attachments] } : { role: 'user', content: o.userText };
  const added: ChatMessage[] = [firstMessage];
  let imagesDropped = false;
  const steps: ToolStep[] = [];
  let doc = o.doc;
  let changed = false;

  // Trim old history at a user message so tool results keep their calls.
  let history = o.history.slice(-MAX_HISTORY);
  const firstUser = history.findIndex((m) => m.role === 'user');
  history = firstUser > 0 ? history.slice(firstUser) : firstUser < 0 ? [] : history;

  for (let round = 0; round < maxSteps; round++) {
    if (o.signal?.aborted) throw new DOMException('Stopped', 'AbortError');
    let messages: ChatMessage[] = [{ role: 'system', content: systemPrompt(doc, o.allowEdits, web) }, ...history, ...added];
    if (imagesDropped) messages = withoutImages(messages);
    let reply;
    try {
      reply = await o.client.chat(messages, tools, o.signal);
    } catch (error) {
      if (imagesDropped || o.signal?.aborted || !hasImages(messages) || !isVisionUnsupported(error)) throw error;
      imagesDropped = true;
      o.onNotice?.(`This model cannot read images (${(error as Error).message.slice(0, 160)}). Continuing without them — the assistant only knows their names and sizes. Pick a vision model (e.g. GPT-4o, Claude, Gemini, Qwen-VL, LLaVA) to let it see images.`);
      reply = await o.client.chat(withoutImages(messages), tools, o.signal);
    }
    if (!reply.toolCalls.length) {
      const text = reply.content.trim() || (changed ? 'Done.' : 'I have nothing to add.');
      added.push({ role: 'assistant', content: text });
      return { added: withoutImages(added), reply: text, doc, changed, steps, truncated: false, imagesDropped };
    }
    added.push({ role: 'assistant', content: reply.content || null, tool_calls: reply.toolCalls });
    for (const call of reply.toolCalls) {
      if (o.signal?.aborted) throw new DOMException('Stopped', 'AbortError');
      const parsed = parseArgs(call.function.arguments);
      const webTool = o.web ? findWebTool(call.function.name) : undefined;
      const tool = findTool(call.function.name) ?? webTool;
      let result: Record<string, unknown>;
      let step: ToolStep;
      if (!parsed.ok) {
        result = { error: parsed.error };
        step = { callId: call.id, name: call.function.name, args: call.function.arguments, ok: false, summary: parsed.error, changed: false };
      } else if (tool && !tool.readOnly && !o.allowEdits) {
        result = { error: 'Edits are turned off in the chat panel. Ask the user to enable “Allow edits”.' };
        step = { callId: call.id, name: call.function.name, args: parsed.value, ok: false, summary: 'Refused: edits are off', changed: false };
      } else {
        const out = webTool && o.web ? await runWebTool(doc, call.function.name, parsed.value, { ...o.web, signal: o.signal }) : runTool(doc, call.function.name, parsed.value);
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
  return { added: withoutImages(added), reply: text, doc, changed, steps, truncated: true, imagesDropped };
}
