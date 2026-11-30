import type { LucideIcon } from 'lucide-react';
import { EmptyState } from '../../ui/EmptyState';

interface EmptyWorkspaceScreenProps {
  icon: LucideIcon;
  title: string;
  /** Approved empty-state copy from UI_UX_DESIGN.md. */
  description: string;
  /** Honest note about which phase delivers the interactive tools. */
  phaseNote?: string;
}

/**
 * Honest empty-state screen for a workspace whose interactive tools are
 * not implemented yet (SKILL.md §5: a real host shell, never a fake
 * interactive mockup). The copy is the approved empty-state text; the
 * phase note states exactly when the workspace becomes interactive.
 */
export function EmptyWorkspaceScreen({
  icon: Icon,
  title,
  description,
  phaseNote,
}: EmptyWorkspaceScreenProps) {
  return (
    <div className="flex h-full flex-col">
      <EmptyState
        icon={<Icon size={56} strokeWidth={1.25} />}
        title={title}
        description={description}
      />
      {phaseNote && (
        <p className="pb-4 text-center text-xs text-text-muted">{phaseNote}</p>
      )}
    </div>
  );
}
