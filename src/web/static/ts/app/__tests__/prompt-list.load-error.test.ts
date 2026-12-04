/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('i18next', () => ({ default: { t: vi.fn((key: string) => key), language: 'en' } }));

const apiGet = vi.fn();
vi.mock('@/utils/api', () => ({ apiGet: (...args: unknown[]) => apiGet(...args) }));
vi.mock('../shared', async (orig) => {
  const actual = await orig<typeof import('../shared')>();
  return { ...actual, reportAppIssue: vi.fn() };
});

import { applyLibraryView } from '../library-view';
import { searchState } from '../prompt-filters';
import { initLoadErrorRetry, loadPrompts, updateLoadMoreControl } from '../prompt-list';

function mount(): void {
  document.body.innerHTML = `
    <main id="main-content"></main>
    <div id="prompts-list"><div id="prompts-skeleton" aria-hidden="true"></div></div>
    <div id="prompts-error-state" role="alert" class="hidden">
      <button id="prompts-retry-btn" type="button">retry</button>
    </div>
    <div id="load-more-container"><button id="load-more-btn" type="button"></button></div>
  `;
}

describe('prompt list load failure', () => {
  beforeEach(() => {
    apiGet.mockReset();
    mount();
    initLoadErrorRetry();
  });

  it('replaces the skeleton with the announced error state when the first load fails', async () => {
    apiGet.mockRejectedValueOnce(new Error('network'));
    await loadPrompts();
    expect(document.getElementById('prompts-skeleton')).toBeNull();
    expect(document.getElementById('prompts-error-state')?.classList.contains('hidden')).toBe(
      false
    );
  });

  it('hides the error state and reloads when Try again is pressed', async () => {
    apiGet.mockRejectedValueOnce(new Error('network'));
    await loadPrompts();
    apiGet.mockResolvedValueOnce({ prompts: {}, has_next: false });
    document.getElementById('prompts-retry-btn')?.click();
    expect(document.getElementById('prompts-error-state')?.classList.contains('hidden')).toBe(true);
    expect(apiGet).toHaveBeenCalledTimes(2);
  });

  it('labels Load More through i18n keys instead of hardcoded English', () => {
    updateLoadMoreControl();
    expect(document.getElementById('load-more-btn')?.textContent).toBe('actions.loadMore');
  });

  describe('a failed filtered search', () => {
    const errorHidden = (): boolean =>
      document.getElementById('prompts-error-state')?.classList.contains('hidden') ?? true;

    function openView(view: string): void {
      const main = document.getElementById('main-content') as HTMLElement;
      main.dataset.libraryView = view;
      applyLibraryView(searchState);
    }

    afterEach(() => openView('library'));

    it.each(['favorites', 'shared', 'skills'])(
      'shows the error state on the %s view and never requests the unfiltered list',
      async (view) => {
        openView(view);
        apiGet.mockRejectedValue(new Error('offline'));
        await loadPrompts();
        expect(apiGet).toHaveBeenCalledTimes(1);
        expect(String(apiGet.mock.calls[0]?.[0])).toContain('/api/prompts/search');
        expect(errorHidden()).toBe(false);
        expect(document.getElementById('prompts-list')?.querySelector('[data-id]')).toBeNull();
      }
    );

    it('keeps the unfiltered fallback on the library view', async () => {
      openView('library');
      searchState.searchTerm = 'needle';
      apiGet.mockRejectedValueOnce(new Error('offline'));
      apiGet.mockResolvedValueOnce({ prompts: {}, has_next: false });
      await loadPrompts();
      searchState.searchTerm = '';
      await vi.waitFor(() => expect(apiGet).toHaveBeenCalledTimes(2));
      expect(String(apiGet.mock.calls[1]?.[0])).toContain('/api/prompts?');
    });
  });
});
