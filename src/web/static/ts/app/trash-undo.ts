/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { apiPost } from '@/utils/api';
import { t } from '@/utils/i18n';
import { showNotification } from '@/utils/notifications';

export function notifyTrashMove(
  operationId: string | null,
  refresh: () => void | Promise<void>
): void {
  const action = operationId
    ? {
        label: t('trash.undo'),
        run: () => void undo(operationId, refresh),
      }
    : undefined;
  showNotification(t('trash.moved'), 'success', 12_000, action);
}

async function undo(operationId: string, refresh: () => void | Promise<void>): Promise<void> {
  try {
    await apiPost('/api/trash/undo', { operation_id: operationId });
  } catch {
    showNotification(t('trash.undoUnavailable'), 'error');
    return;
  }
  showNotification(t('trash.restored'), 'success');
  await refresh();
}
