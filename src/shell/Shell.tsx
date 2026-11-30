import { Toasts } from '../ui/Toasts';
import { TopBar } from './TopBar';
import { LeftRail } from './LeftRail';
import { WorkspaceArea } from './WorkspaceArea';
import { RightDock } from './RightDock';
import { BottomDock } from './BottomDock';
import { StatusBar } from './StatusBar';
import { ErrorBoundary } from '../diagnostics/ErrorBoundary';

/**
 * The application shell (§4.1): top bar, left rail, workspace area,
 * right dock, bottom dock, status bar — persistent across all workspaces.
 */
export function Shell() {
  return (
    <div className="flex h-screen flex-col bg-canvas text-text-primary">
      <TopBar />
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1">
          <LeftRail />
          <ErrorBoundary area="This workspace">
            <WorkspaceArea />
          </ErrorBoundary>
          <ErrorBoundary area="The right panel">
            <RightDock />
          </ErrorBoundary>
        </div>
        <ErrorBoundary area="The bottom panel">
          <BottomDock />
        </ErrorBoundary>
      </div>
      <StatusBar />
      <Toasts />
    </div>
  );
}
