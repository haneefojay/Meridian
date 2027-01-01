// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SettingsModal } from '../src/components/SettingsModal';
import { createBlankState, createSeedState } from '../src/lib/seed';
import { createSyncCode } from '../src/lib/storage';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function settings() {
  const replace = vi.fn().mockResolvedValue(undefined);
  const close = vi.fn();
  render(<SettingsModal state={createSeedState()} onClose={close} onUpdateSettings={vi.fn()}
    onReplaceState={replace} getPrevious={vi.fn()} canInstallPwa={false} onInstallPwa={vi.fn()} />);
  return { replace, close };
}

it('previews counts and requires explicit replacement confirmation', async () => {
  const { replace } = settings();
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  fireEvent.click(screen.getByText('Start Blank'));
  await waitFor(() => expect(confirm).toHaveBeenCalledWith(expect.stringContaining('0 budgets')));
  expect(replace).not.toHaveBeenCalled();
  confirm.mockReturnValue(true);
  fireEvent.click(screen.getByText('Start Blank'));
  await waitFor(() => expect(replace).toHaveBeenCalledWith(createBlankState()));
});

it('keeps the dialog open on invalid code or failed commit', async () => {
  const { replace, close } = settings();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const input = screen.getByPlaceholderText(/Paste MRD1/);
  fireEvent.change(input, { target: { value: '???' } });
  fireEvent.click(screen.getByText('Restore'));
  await screen.findByRole('alert');
  expect(replace).not.toHaveBeenCalled();
  replace.mockRejectedValueOnce(new Error('Quota exceeded'));
  fireEvent.change(input, { target: { value: createSyncCode(createBlankState()) } });
  fireEvent.click(screen.getByText('Restore'));
  await screen.findByText(/Quota exceeded/);
  expect(close).not.toHaveBeenCalled();
});
