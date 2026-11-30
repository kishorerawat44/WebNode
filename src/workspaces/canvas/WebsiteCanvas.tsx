import { LayoutTemplate } from 'lucide-react';
import { EmptyWorkspaceScreen } from '../empty/EmptyWorkspaceScreen';

/**
 * Website Canvas workspace (§5.2). Phase 3.1: honest empty state — the
 * visual section builder lands in Phase 17.
 */
export function WebsiteCanvas() {
  return (
    <EmptyWorkspaceScreen
      icon={LayoutTemplate}
      title="Website Canvas"
      description="Build your website visually — arrange sections and components, and design responsive layouts for desktop, tablet, and mobile."
      phaseNote="Interactive section building arrives in Phase 17 (Website builder)."
    />
  );
}
