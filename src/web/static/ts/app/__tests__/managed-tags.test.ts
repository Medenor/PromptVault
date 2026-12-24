/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('i18next', () => ({ default: { t: vi.fn((key: string) => key), language: 'en' } }));

const apiGet = vi.fn();
vi.mock('@/utils/api', () => ({ apiGet: (...args: unknown[]) => apiGet(...args) }));

import { loadTags } from '../prompt-filters';
import { getAvailableTags, loadAvailableTags } from '../tag-autocomplete';

const tags = (name: string): unknown => ({ items: [{ name, usage_count: 1 }] });

describe('the tag list shared by the sidebar and autocomplete', () => {
  beforeEach(() => {
    apiGet.mockReset();
    document.body.innerHTML = '<ul id="tags-list"></ul>';
  });

  it('is requested once when both are loaded together', async () => {
    apiGet.mockResolvedValue(tags('work'));
    await Promise.all([loadAvailableTags(), loadTags()]);

    expect(apiGet).toHaveBeenCalledTimes(1);
    expect(getAvailableTags().map((tag) => tag.name)).toEqual(['work']);
    expect(document.getElementById('tags-list')?.textContent).toContain('work');
  });

  it('is not reused by a later load, which may follow a tag edit', async () => {
    let answerFirst!: (value: unknown) => void;
    apiGet.mockImplementationOnce(() => new Promise((resolve) => (answerFirst = resolve)));
    const before = loadAvailableTags();
    await Promise.resolve();

    apiGet.mockResolvedValueOnce(tags('renamed'));
    await loadTags();
    answerFirst(tags('old'));
    await before;

    expect(apiGet).toHaveBeenCalledTimes(2);
    expect(document.getElementById('tags-list')?.textContent).toContain('renamed');
  });
});
