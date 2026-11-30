/**
 * Theme colours as CSS custom properties, so element styles can follow the
 * theme: `var(--nw-accent)`, `var(--nw-text)`, `var(--nw-bg)`. Set on the
 * canvas page root and in the exported stylesheet's `:root`. Only #rrggbb
 * values are emitted (anything else falls back to a safe default).
 */
import type { WebsiteTheme } from '../core/document/types';

const HEX = /^#[0-9a-fA-F]{6}$/;
const safe = (v: string, fallback: string) => (HEX.test(v) ? v : fallback);

export function themeVars(theme: WebsiteTheme): Record<'--nw-accent' | '--nw-text' | '--nw-bg', string> {
  return {
    '--nw-accent': safe(theme.accent, '#3e63dd'),
    '--nw-text': safe(theme.text, '#ffffff'),
    '--nw-bg': safe(theme.background, '#0d0e12'),
  };
}
