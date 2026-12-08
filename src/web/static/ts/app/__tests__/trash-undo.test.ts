/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { notifyTrashMove } from '../trash-undo';
import { initializeBulkActions, selectedPromptIds } from '../bulk-actions';
import { deleteSkill } from '@/skills/skill-api';
import { showNotification } from '@/utils/notifications';

vi.mock('@/utils/i18n', () => ({ t: (key: string) => key }));
vi.mock('@/utils/notifications', () => ({ showNotification: vi.fn() }));

afterEach(() => {
  selectedPromptIds.clear();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('uses the bulk operation ID and keeps the selection on 422', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Validation failed', invalid_ids: [2] }), {
        status: 422,
        headers: { 'Content-Type': 'application/json' },
      })
    )
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          deleted_count: 2,
          operation_id: 'bulk-operation',
        }),
        { headers: { 'Content-Type': 'application/json' } }
      )
    )
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ restored_ids: [1, 2] }), {
        headers: { 'Content-Type': 'application/json' },
      })
    );
  vi.stubGlobal('fetch', fetch);
  const refresh = vi.fn(async () => {});
  const button = document.createElement('button');
  button.id = 'confirm-bulk-delete-btn';
  document.body.append(button);
  initializeBulkActions({ loadPrompts: refresh, loadTags: refresh, loadAvailableTags: refresh });
  selectedPromptIds.add(1).add(2);
  button.click();
  await vi.waitFor(() =>
    expect(showNotification).toHaveBeenCalledWith('trash.invalidSelection', 'error')
  );
  expect([...selectedPromptIds]).toEqual([1, 2]);
  expect(refresh).not.toHaveBeenCalled();

  button.click();
  await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(3));
  expect(selectedPromptIds.size).toBe(0);
  const action = vi.mocked(showNotification).mock.calls.find(([key]) => key === 'trash.moved')?.[3];
  expect(action?.label).toBe('trash.undo');
  action?.run();
  await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(6));
  expect(fetch).toHaveBeenLastCalledWith(
    '/api/trash/undo',
    expect.objectContaining({
      body: JSON.stringify({ operation_id: 'bulk-operation' }),
    })
  );
});

describe('Trash Undo', () => {
  it('reads the operation from a 204 and offers Undo once', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 204,
          headers: { 'X-Undo-Operation-Id': 'operation-id' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ restored_ids: [4] }), {
          headers: { 'Content-Type': 'application/json' },
        })
      );
    vi.stubGlobal('fetch', fetch);
    const operationId = await deleteSkill(4);
    const refresh = vi.fn();
    notifyTrashMove(operationId, refresh);
    const [message, type, , action] = vi.mocked(showNotification).mock.calls[0] ?? [];
    expect([message, type, action?.label]).toEqual(['trash.moved', 'success', 'trash.undo']);
    expect(showNotification).toHaveBeenCalledTimes(1);
    action?.run();
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(fetch).toHaveBeenLastCalledWith(
      '/api/trash/undo',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ operation_id: 'operation-id' }),
      })
    );
  });

  it('reports an invalidated batch without refreshing active items', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(new Response(JSON.stringify({ detail: 'Expired' }), { status: 409 }))
    );
    const refresh = vi.fn();
    notifyTrashMove('stale-operation', refresh);
    vi.mocked(showNotification).mock.calls[0]?.[3]?.run();
    await vi.waitFor(() =>
      expect(showNotification).toHaveBeenCalledWith('trash.undoUnavailable', 'error')
    );
    expect(refresh).not.toHaveBeenCalled();
  });
});
