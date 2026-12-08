/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('i18next', () => ({ default: { t: vi.fn((key: string) => key), language: 'en' } }));

const apiGet = vi.fn();
vi.mock('@/utils/api', () => ({ apiGet: (...args: unknown[]) => apiGet(...args) }));
vi.mock('@/utils/notifications', () => ({ showNotification: vi.fn() }));
vi.mock('../shared', async (orig) => {
  const actual = await orig<typeof import('../shared')>();
  return { ...actual, reportAppIssue: vi.fn() };
});

vi.mock('../prompt-card', () => ({
  createPromptElement: (id: string) => {
    const el = document.createElement('div');
    el.dataset.id = id;
    return el;
  },
  setLastSelectedPromptIdSetter: vi.fn(),
}));

import { searchState } from '../prompt-filters';
import {
  loadMorePrompts,
  loadPrompts,
  paginationState,
  performSearch,
  promptCache,
  setPaginationPageSize,
} from '../prompt-list';

interface Deferred {
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
}

/** Queue a controlled response; returns its resolvers. */
function defer(): Deferred {
  let resolve!: Deferred['resolve'];
  let reject!: Deferred['reject'];
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  apiGet.mockImplementationOnce(() => promise);
  return { resolve, reject };
}

/** URL of the nth apiGet call. */
function urlOf(n: number): string {
  return String((apiGet.mock.calls[n] as unknown[])[0]);
}

function page(ids: string[], hasNext: boolean, total = ids.length): unknown {
  const prompts: Record<string, unknown> = {};
  for (const id of ids) prompts[id] = { id: Number(id), title: `P${id}`, tags: [], content: '' };
  return { prompts, has_next: hasNext, total_count: total };
}

const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

function mount(): void {
  document.body.innerHTML = `
    <div id="prompts-list"></div>
    <div id="prompts-error-state" class="hidden"></div>
    <div id="search-results-info" class="hidden"></div>
    <div id="load-more-container" class="hidden"><button id="load-more-btn" type="button"></button></div>
  `;
}

function resetFilters(): void {
  Object.assign(searchState, {
    searchTerm: '',
    category: 'all',
    tag: 'all',
    favorites: false,
    sharedWithMe: false,
    caseSensitive: false,
    partial: false,
    itemType: 'all',
  });
}

describe('prompt list query ownership', () => {
  beforeEach(() => {
    apiGet.mockReset();
    mount();
    resetFilters();
    setPaginationPageSize(25);
  });

  it('ignores a stale Load More that resolves after a newer query', async () => {
    apiGet.mockResolvedValueOnce(page(['1'], true));
    await loadPrompts();

    const stale = defer();
    const pending = loadMorePrompts();
    searchState.searchTerm = 'b';
    apiGet.mockResolvedValueOnce(page(['9'], false, 1));
    await performSearch();

    stale.resolve(page(['2'], true));
    await pending;

    expect(Object.keys(promptCache)).toEqual(['9']);
    expect(paginationState.currentPage).toBe(1);
    expect(paginationState.hasNext).toBe(false);
    expect(paginationState.isLoadingMore).toBe(false);
    expect(document.getElementById('load-more-container')?.classList.contains('hidden')).toBe(true);
    expect(document.getElementById('search-results-info')?.classList.contains('hidden')).toBe(
      false
    );
  });

  it('ignores a stale Load More failure and keeps the new query controls', async () => {
    apiGet.mockResolvedValueOnce(page(['1'], true));
    await loadPrompts();

    const stale = defer();
    const pending = loadMorePrompts();
    apiGet.mockResolvedValueOnce(page(['7'], true, 30));
    await loadPrompts();
    stale.reject(new Error('boom'));
    await pending;

    expect(Object.keys(promptCache)).toEqual(['7']);
    expect(paginationState.isLoadingMore).toBe(false);
    expect(document.getElementById('load-more-container')?.classList.contains('hidden')).toBe(
      false
    );
  });

  it('lets a new query supersede a pending search and drops its stale completion', async () => {
    searchState.searchTerm = 'a';
    const first = defer();
    const firstRun = performSearch();
    searchState.searchTerm = 'b';
    const second = defer();
    const secondRun = performSearch();

    second.resolve(page(['2'], false));
    await secondRun;
    first.resolve(page(['1'], true));
    await firstRun;

    expect(Object.keys(promptCache)).toEqual(['2']);
    expect(paginationState.hasNext).toBe(false);
    expect(urlOf(1)).toContain('search=b');
  });

  it('ignores a stale search failure after a newer query applied', async () => {
    searchState.searchTerm = 'a';
    const first = defer();
    const firstRun = performSearch();
    searchState.searchTerm = 'b';
    apiGet.mockResolvedValueOnce(page(['2'], false));
    await performSearch();

    first.reject(new Error('boom'));
    await firstRun;
    await settle();

    expect(apiGet).toHaveBeenCalledTimes(2); // no fallback browse
    expect(Object.keys(promptCache)).toEqual(['2']);
    const list = document.getElementById('prompts-list') as HTMLElement;
    expect(list.style.opacity).toBe('');
  });

  it('continues the applied filters and page size when paging', async () => {
    searchState.searchTerm = 'x';
    searchState.favorites = true;
    setPaginationPageSize(50);
    apiGet.mockResolvedValueOnce(page(['1'], true));
    await loadPrompts();

    // Live controls change without being applied.
    searchState.searchTerm = 'changed';
    searchState.favorites = false;
    setPaginationPageSize(100);
    apiGet.mockResolvedValueOnce(page(['2'], false));
    await loadMorePrompts();

    const url = urlOf(1);
    expect(url).toContain('/api/prompts/search?');
    expect(url).toContain('search=x');
    expect(url).toContain('favorites=true');
    expect(url).toContain('page=2');
    expect(url).toContain('limit=50');
    expect(Object.keys(promptCache)).toEqual(['1', '2']);
  });

  it('refreshes through browse when no filter is active and search when one is', async () => {
    apiGet.mockResolvedValue(page(['1'], false));
    await loadPrompts();
    expect(urlOf(0)).toBe('/api/prompts?page=1&limit=25');

    searchState.tag = 'work';
    await loadPrompts();
    expect(urlOf(1)).toContain('/api/prompts/search?');
    expect(urlOf(1)).toContain('tag=work');
  });
});
