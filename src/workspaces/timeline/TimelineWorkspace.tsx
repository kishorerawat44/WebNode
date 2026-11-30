import { Clock } from 'lucide-react';
import { EmptyWorkspaceScreen } from '../empty/EmptyWorkspaceScreen';

/**
 * Animation Timeline workspace (§7). Phase 3.1: honest empty state — the
 * timeline UI lands in Phase 11.
 */
export function TimelineWorkspace() {
  return (
    <EmptyWorkspaceScreen
      icon={Clock}
      title="Animation Timeline"
      description="No animations yet — keyframe properties over time, refine curves, and play back your animations in sync with the preview."
      phaseNote="The timeline UI arrives in Phase 11 (Animation timeline)."
    />
  );
}
