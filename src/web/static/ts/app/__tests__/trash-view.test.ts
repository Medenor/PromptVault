/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { afterEach, expect, it, vi } from 'vitest';
import { APIRequestError, apiDelete, apiGet, apiPost } from '@/utils/api';
import { confirmAsync } from '@/utils/dialogs';
import { showNotification } from '@/utils/notifications';
import { openTrashView } from '../trash-view';

vi.mock('@/utils/i18n', () => ({
  getCurrentLanguage: () => 'en',
  t: (key: string, values?: object) => (values ? `${key} ${JSON.stringify(values)}` : key),
}));
vi.mock('@/utils/dialogs', () => ({ confirmAsync: vi.fn() }));
vi.mock('@/utils/notifications', () => ({ showNotification: vi.fn() }));
vi.mock('@/utils/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/api')>()),
  apiGet: vi.fn(),
  apiDelete: vi.fn(),
  apiPost: vi.fn(),
}));

afterEach(() => {
  document.body.replaceChildren();
  vi.resetAllMocks();
});

const item = {
  id: 1,
  item_type: 'prompt',
  title: 'Old draft',
  trashed_at: '2026-10-08T01:00:00Z',
  days_remaining: 0,
  version_count: 4,
  operation_id: 'old-cycle',
};

function deleteButton(): HTMLButtonElement {
  const control = Array.from(document.querySelectorAll('button')).find(
    (button) => button.textContent === 'trash.deletePermanently'
  );
  if (!control) throw new Error('Trash delete button is missing');
  return control;
}

it('shows the count and lets the user cancel through the accessible confirmation', async () => {
  vi.mocked(apiGet).mockResolvedValue({ items: [item], total: 1 });
  vi.mocked(confirmAsync).mockResolvedValue(false);
  openTrashView(vi.fn());
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain('trash.daysRemaining {"count":0}')
  );
  expect(document.body.textContent).toContain('trash.versions {"count":4}');
  const control = deleteButton();
  control.focus();
  expect(document.activeElement).toBe(control);
  control.click();
  await vi.waitFor(() =>
    expect(confirmAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'trash.permanentConfirmation {"title":"Old draft","count":4}',
      })
    )
  );
  expect(apiDelete).not.toHaveBeenCalled();
});

it('refreshes a stale confirmation and requires another confirmation for the new cycle', async () => {
  vi.mocked(apiGet)
    .mockResolvedValueOnce({ items: [item], total: 1 })
    .mockResolvedValueOnce({ items: [{ ...item, operation_id: 'new-cycle' }], total: 1 })
    .mockResolvedValueOnce({ items: [], total: 0 });
  vi.mocked(confirmAsync).mockResolvedValue(true);
  vi.mocked(apiDelete).mockRejectedValueOnce(new APIRequestError(409, { detail: 'Stale' }));
  openTrashView(vi.fn());
  await vi.waitFor(() => expect(deleteButton()).toBeDefined());
  deleteButton().click();
  await vi.waitFor(() => expect(showNotification).toHaveBeenCalledWith('trash.stale', 'error'));
  expect(apiDelete).toHaveBeenCalledTimes(1);
  expect(apiDelete).toHaveBeenLastCalledWith('/api/trash/1', { operation_id: 'old-cycle' });
  deleteButton().click();
  await vi.waitFor(() => expect(document.body.textContent).toContain('trash.empty'));
  expect(confirmAsync).toHaveBeenCalledTimes(2);
  expect(apiDelete).toHaveBeenLastCalledWith('/api/trash/1', { operation_id: 'new-cycle' });
});

it('reports a restore as successful when only the library refresh fails', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.mocked(apiGet)
    .mockResolvedValueOnce({ items: [item], total: 1 })
    .mockResolvedValueOnce({ items: [], total: 0 });
  vi.mocked(apiPost).mockResolvedValue({ id: 1, item_type: 'prompt' });
  openTrashView(vi.fn().mockRejectedValue(new Error('offline')));
  await vi.waitFor(() => expect(deleteButton()).toBeDefined());
  Array.from(document.querySelectorAll('button'))
    .find((button) => button.textContent === 'trash.restore')
    ?.click();
  await vi.waitFor(() => expect(document.body.textContent).toContain('trash.empty'));
  expect(showNotification).toHaveBeenCalledWith('trash.restored', 'success');
  expect(showNotification).not.toHaveBeenCalledWith('trash.actionError', 'error');
});
