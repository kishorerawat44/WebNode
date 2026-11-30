import { lazy, Suspense } from 'react';
import { useSessionStore, type RightDockTab } from '../core/store/sessionStore';
import { Tabs } from '../ui/Tabs';
import { PropertiesPanel } from '../workspaces/properties/PropertiesPanel';
import { OutlinePanel } from '../workspaces/outline/OutlinePanel';
import { AssetsDockPanel } from '../workspaces/assets/AssetsDockPanel';
// Lazy: the assistant pulls in the AI Lab, kept out of the main chunk.
const AssistantPanel = lazy(() => import('../workspaces/assistant/AssistantPanel').then((m) => ({ default: m.AssistantPanel })));
const ChatPanel = lazy(() => import('../workspaces/chat/ChatPanel').then((m) => ({ default: m.ChatPanel })));

/**
 * Right dock (§4.1) — Properties / Outline / Assets / AI / Chat tabs. Properties is
 * the context panel for the current selection; the dock is collapsible
 * via the session store's tab state.
 */
export function RightDock() {
  const tab = useSessionStore((s) => s.rightDockTab);
  const setTab = useSessionStore((s) => s.setRightDockTab);

  return (
    <aside className="flex w-72 shrink-0 flex-col border-l border-border-base bg-panel">
      <Tabs
        items={[
          { id: 'properties', label: 'Properties' },
          { id: 'outline', label: 'Outline' },
          { id: 'assets', label: 'Assets' },
          { id: 'ai', label: 'AI' },
          { id: 'chat', label: 'Chat' },
        ]}
        active={tab}
        onChange={(id) => setTab(id as RightDockTab)}
      />
      <div className="min-h-0 flex-1">
        {tab === 'properties' && <PropertiesPanel />}
        {tab === 'outline' && <OutlinePanel />}
        {tab === 'assets' && <AssetsDockPanel />}
        {tab === 'ai' && (
          <Suspense fallback={<p className="p-3 text-xs text-text-muted">Loading assistant…</p>}>
            <AssistantPanel />
          </Suspense>
        )}
        {tab === 'chat' && (
          <Suspense fallback={<p className="p-3 text-xs text-text-muted">Loading chat…</p>}>
            <ChatPanel />
          </Suspense>
        )}
      </div>
    </aside>
  );
}
