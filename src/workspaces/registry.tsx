import type { ComponentType } from 'react';
import {
  LayoutDashboard,
  LayoutTemplate,
  Box,
  Workflow,
  Clock,
  FolderOpen,
  Eye,
  Package2,
  type LucideIcon,
} from 'lucide-react';
import type { WorkspaceId } from '../core/store/sessionStore';
import { Dashboard } from './dashboard/Dashboard';
import { WebsiteCanvas } from './canvas/WebsiteCanvas';
import { Viewport3D } from './viewport/Viewport3D';
import { NodeEditorWorkspace } from './nodeeditor/NodeEditorWorkspace';
import { TimelineWorkspace } from './timeline/TimelineWorkspace';
import { AssetBrowser } from './assets/AssetBrowser';
import { PreviewWorkspace } from './preview/PreviewWorkspace';
import { ExportWorkspace } from './export/ExportWorkspace';

export interface WorkspaceEntry {
  id: WorkspaceId;
  label: string;
  icon: LucideIcon;
  /** Short tooltip for the top-bar tab. */
  tooltip: string;
  component: ComponentType;
}

/**
 * The 9 workspaces (PROJECT_MASTER_PLAN.md §4). Properties lives in the
 * right dock; the registry holds the 8 main-area workspaces. Each entry
 * is a real host for its workspace — early-phase workspaces render honest
 * empty states, never fake interactive mockups (SKILL.md §5).
 */
export const WORKSPACES: WorkspaceEntry[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    tooltip: 'Project dashboard',
    component: Dashboard,
  },
  {
    id: 'canvas',
    label: 'Canvas',
    icon: LayoutTemplate,
    tooltip: 'Website canvas',
    component: WebsiteCanvas,
  },
  {
    id: 'viewport3d',
    label: '3D',
    icon: Box,
    tooltip: '3D viewport',
    component: Viewport3D,
  },
  {
    id: 'nodeEditor',
    label: 'Nodes',
    icon: Workflow,
    tooltip: 'Node editor',
    component: NodeEditorWorkspace,
  },
  {
    id: 'timeline',
    label: 'Timeline',
    icon: Clock,
    tooltip: 'Animation timeline',
    component: TimelineWorkspace,
  },
  {
    id: 'assets',
    label: 'Assets',
    icon: FolderOpen,
    tooltip: 'Asset browser',
    component: AssetBrowser,
  },
  {
    id: 'preview',
    label: 'Preview',
    icon: Eye,
    tooltip: 'Live preview',
    component: PreviewWorkspace,
  },
  {
    id: 'export',
    label: 'Export',
    icon: Package2,
    tooltip: 'Website export',
    component: ExportWorkspace,
  },
];
