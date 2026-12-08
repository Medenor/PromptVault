/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

/**
 * Type badge of an item (011-skill-packages), used by the library rows, the
 * reading pane and the skill detail view.
 */

import { t } from '@/utils/i18n';

export function createTypeBadge(itemType: 'prompt' | 'skill'): HTMLSpanElement {
  const badge = document.createElement('span');
  badge.dataset.itemType = itemType;
  badge.className =
    itemType === 'skill'
      ? 'type-badge px-2 py-0.5 text-xs font-semibold rounded-full bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-100'
      : 'type-badge px-2 py-0.5 text-xs font-semibold rounded-full bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200';
  badge.textContent = t(`skills.badge.${itemType}`);
  return badge;
}
