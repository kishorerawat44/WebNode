import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applyDensity, useSessionStore } from './core/store/sessionStore';
import './styles/index.css';

const container = document.getElementById('root');
if (!container) {
  throw new Error('Root container #root is missing from index.html');
}

// Apply the persisted density preference before the first paint.
applyDensity(useSessionStore.getState().density);

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
