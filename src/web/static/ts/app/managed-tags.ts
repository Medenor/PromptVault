/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { apiGet } from '@/utils/api';
import type { TagItem } from './types';

let request: Promise<{ items: TagItem[] }> | null = null;

/**
 * The tag list with colors and counts, which the sidebar and the autocomplete
 * each load. Loads started in the same task share one request. A later load
 * always asks again: it may follow a tag edit the pending response predates.
 */
export function fetchManagedTags(): Promise<{ items: TagItem[] }> {
  if (!request) {
    request = apiGet<{ items: TagItem[] }>('/api/tags/manage');
    queueMicrotask(() => {
      request = null;
    });
  }
  return request;
}
