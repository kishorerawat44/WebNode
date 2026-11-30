import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Dialog } from './Dialog';

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open dialog
      </button>
      {open && (
        <Dialog title="Example" onClose={() => setOpen(false)} footer={<button type="button">OK</button>}>
          <input aria-label="Field" autoFocus />
        </Dialog>
      )}
    </>
  );
}

describe('Dialog', () => {
  it('is a labelled modal sized by container tokens and clamped to the window', () => {
    render(
      <Dialog title="Sized" onClose={() => {}} width="md">
        content
      </Dialog>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Sized' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    // Full width up to the 28rem container token; never taller than the window.
    expect(dialog).toHaveClass('w-full', 'max-w-md', 'max-h-full');
    // The overlay keeps a margin on small windows.
    expect(dialog.parentElement).toHaveClass('p-4');
    // The body scrolls instead of overflowing the window.
    expect(screen.getByText('content')).toHaveClass('overflow-y-auto');
  });

  it('defaults to the small width preset', () => {
    render(
      <Dialog title="Small" onClose={() => {}}>
        x
      </Dialog>,
    );
    expect(screen.getByRole('dialog', { name: 'Small' })).toHaveClass('max-w-sm');
  });

  it('moves focus in, closes on Esc, and restores focus to the opener', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Open dialog' });
    await user.click(opener);
    expect(screen.getByLabelText('Field')).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('focuses the panel itself when nothing inside requests focus', () => {
    render(
      <Dialog title="Plain" onClose={() => {}}>
        text only
      </Dialog>,
    );
    expect(screen.getByRole('dialog', { name: 'Plain' })).toHaveFocus();
  });

  it('closes on overlay click but not on panel click', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Open dialog' }));
    await user.click(screen.getByRole('dialog'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.click(screen.getByRole('dialog').parentElement!);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
