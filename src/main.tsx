import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applyDensity, useSessionStore } from './core/store/sessionStore';
import { installDiagnostics } from './diagnostics/installDiagnostics';
import { ErrorBoundary } from './diagnostics/ErrorBoundary';
import './styles/index.css';

const container = document.getElementById('root');
if (!container) {
  throw new Error('Root container #root is missing from index.html');
}

// Capture errors from the very start for bug reports (docs/BUG_REPORTS.md).
installDiagnostics();

// Apply the persisted density preference before the first paint.
applyDensity(useSessionStore.getState().density);

createRoot(container).render(
  <StrictMode>
    <ErrorBoundary area="NODEWEB">
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
