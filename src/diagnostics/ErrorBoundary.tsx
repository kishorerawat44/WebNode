/**
 * Catches render crashes in one area of the shell so the rest of the app
 * keeps working; records the error for bug reports and offers “Try again”
 * and “Create bug report”.
 */
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { openBugReport, recordError } from './errorLog';

interface Props {
  /** Area name shown to the user and in the report (e.g. “Workspace”). */
  area: string;
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    const err = error instanceof Error ? error : new Error(String(error));
    const stack = [err.stack, info.componentStack ? `Component stack:${info.componentStack}` : ''].filter(Boolean).join('\n');
    recordError('panel', Object.assign(new Error(err.message), { name: err.name, stack }), `${this.props.area} crashed`);
  }

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div role="alert" data-testid="error-boundary" className="flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center gap-2 p-4 text-center text-xs">
        <p className="font-medium text-danger">{this.props.area} stopped working.</p>
        <p className="max-w-sm break-words text-text-muted">{error.message || 'Unknown error'}</p>
        <div className="flex gap-2">
          <button type="button" className="rounded-control border border-border-base px-2 py-1 text-text-primary hover:bg-hover" onClick={() => this.setState({ error: null })}>
            Try again
          </button>
          <button type="button" className="rounded-control bg-accent px-2 py-1 text-white hover:opacity-90" onClick={openBugReport}>
            Create bug report
          </button>
        </div>
      </div>
    );
  }
}
