/**
 * Active persistence backend selection.
 *
 * The TauriFsBackend is the production desktop path. The BrowserBackend
 * is used when running outside the Tauri shell (vite dev/preview, tests)
 * so the application and its tests behave identically everywhere.
 */
import { isTauri } from '@tauri-apps/api/core';
import { tauriBackend } from './tauriBackend';
import { browserBackend } from './browserBackend';
import type { StorageBackend } from './types';

let cached: StorageBackend | null = null;

export function getBackend(): StorageBackend {
  if (!cached) {
    cached = isTauri() ? tauriBackend : browserBackend;
  }
  return cached;
}
