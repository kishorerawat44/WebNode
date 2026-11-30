import { beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SettingsDialog } from './SettingsDialog';
import { applyDensity, DENSITY_STORAGE_KEY, useSessionStore } from '../core/store/sessionStore';

describe('density preference', () => {
  beforeEach(() => {
    localStorage.clear();
    act(() => {
      useSessionStore.setState({ density: 'comfortable', settingsOpen: true });
      applyDensity('comfortable');
    });
  });

  it('applies the chosen density to the document root and persists it', async () => {
    const user = userEvent.setup();
    render(<SettingsDialog />);
    expect(document.documentElement.dataset.density).toBe('comfortable');

    await user.click(screen.getByRole('radio', { name: /Compact/ }));
    expect(document.documentElement.dataset.density).toBe('compact');
    expect(localStorage.getItem(DENSITY_STORAGE_KEY)).toBe('compact');
    expect(useSessionStore.getState().density).toBe('compact');

    await user.click(screen.getByRole('radio', { name: /Comfortable/ }));
    expect(document.documentElement.dataset.density).toBe('comfortable');
    expect(localStorage.getItem(DENSITY_STORAGE_KEY)).toBe('comfortable');
  });

  it('ignores unknown density values', () => {
    act(() => useSessionStore.getState().setDensity('huge' as never));
    expect(useSessionStore.getState().density).toBe('comfortable');
    expect(document.documentElement.dataset.density).toBe('comfortable');
    expect(localStorage.getItem(DENSITY_STORAGE_KEY)).toBeNull();
  });

  it('describes what each level does', () => {
    render(<SettingsDialog />);
    expect(screen.getByText(/4 px spacing unit/)).toBeInTheDocument();
    expect(screen.getByText(/3\.5 px spacing unit/)).toBeInTheDocument();
  });
});
