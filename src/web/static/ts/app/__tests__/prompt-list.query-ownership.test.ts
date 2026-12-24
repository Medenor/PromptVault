/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('i18next', () => ({ default: { t: vi.fn((key: string) => key), language: 'en' } }));

const apiGet = vi.fn();
vi.mock('@/utils/api', () => ({ apiGet: (...args: unknown[]) => apiGet(...args) }));
const showNotification = vi.fn();
vi.mock('@/utils/notifications', () => ({
  showNotification: (...args: unknown[]) => showNotification(...args),
}));
const reportAppIssue = vi.fn();
vi.mock('../shared', async (orig) => {
  const actual = await orig<typeof import('../shared')>();
  return { ...actual, reportAppIssue: (...args: unknown[]) => reportAppIssue(...args) };
});

import { setSelectionMode } from '../bulk-actions';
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

    // Live controls change without being applied. Unapplied search text is
    // different: it stops paging (see below).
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
    expect(urlOf(0)).toBe('/api/prompts?page=1&limit=25&view=list');

    searchState.tag = 'work';
    await loadPrompts();
    expect(urlOf(1)).toContain('/api/prompts/search?');
    expect(urlOf(1)).toContain('tag=work');
    expect(urlOf(1)).toContain('view=list');
  });
});

/** The signal of the nth apiGet call. */
function signalOf(n: number): AbortSignal {
  return (apiGet.mock.calls[n] as [string, { signal: AbortSignal }])[1].signal;
}

const loadMoreButton = (): HTMLButtonElement =>
  document.getElementById('load-more-btn') as HTMLButtonElement;
const rowOf = (id: string): HTMLElement =>
  document.querySelector<HTMLElement>(`.prompt-item[data-id="${id}"]`) as HTMLElement;
const checkboxOf = (id: string): HTMLInputElement =>
  rowOf(id).querySelector('.prompt-checkbox') as HTMLInputElement;

describe('typed search text that is not applied yet', () => {
  beforeEach(() => {
    apiGet.mockReset();
    reportAppIssue.mockReset();
    mount();
    resetFilters();
    setPaginationPageSize(25);
  });

  it('does not append a late page once new text has been typed', async () => {
    apiGet.mockResolvedValueOnce(page(['1'], true));
    await loadPrompts();
    const stale = defer();
    const pending = loadMorePrompts();

    searchState.searchTerm = 'b'; // the debounced search has not fired yet
    stale.resolve(page(['2'], false));
    await pending;

    expect(Object.keys(promptCache)).toEqual(['1']);
    expect(paginationState.currentPage).toBe(1);
    expect(paginationState.isLoadingMore).toBe(false);
    expect(loadMoreButton().textContent).toBe('actions.loadMore');

    // Reverting the text leaves nothing stuck: the same page can be asked again.
    searchState.searchTerm = '';
    apiGet.mockResolvedValueOnce(page(['2'], false));
    await loadMorePrompts();
    expect(Object.keys(promptCache)).toEqual(['1', '2']);
  });

  it('does not report the failure of such a page', async () => {
    apiGet.mockResolvedValueOnce(page(['1'], true));
    await loadPrompts();
    const stale = defer();
    const pending = loadMorePrompts();

    searchState.searchTerm = 'b';
    stale.reject(new Error('boom'));
    await pending;

    expect(reportAppIssue).not.toHaveBeenCalled();
    expect(paginationState.isLoadingMore).toBe(false);
  });

  it('does not request a further page of the query being replaced', async () => {
    apiGet.mockResolvedValueOnce(page(['1'], true));
    await loadPrompts();

    searchState.searchTerm = 'b';
    await loadMorePrompts();

    expect(apiGet).toHaveBeenCalledTimes(1);
  });
});

describe('superseded requests', () => {
  beforeEach(() => {
    apiGet.mockReset();
    reportAppIssue.mockReset();
    showNotification.mockReset();
    mount();
    resetFilters();
    setPaginationPageSize(25);
  });

  it('aborts the pending requests of the replaced query, silently', async () => {
    apiGet.mockResolvedValueOnce(page(['1'], true));
    await loadPrompts();
    // Both pending requests fail the way apiFetch fails an aborted one.
    apiGet.mockImplementation(
      (_url: string, options: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          options.signal.addEventListener('abort', () => reject(new Error('Request timeout')));
        })
    );
    const morePages = loadMorePrompts();
    searchState.searchTerm = 'a';
    const search = performSearch();
    expect(signalOf(1).aborted).toBe(true);
    expect(signalOf(2).aborted).toBe(false);

    apiGet.mockResolvedValueOnce(page(['9'], false));
    searchState.searchTerm = 'ab';
    await performSearch();
    await Promise.all([morePages, search]);
    await settle();

    expect(signalOf(2).aborted).toBe(true);
    expect(signalOf(3).aborted).toBe(false);
    expect(apiGet).toHaveBeenCalledTimes(4); // no fallback browse
    expect(reportAppIssue).not.toHaveBeenCalled();
    expect(showNotification).not.toHaveBeenCalled();
    expect(Object.keys(promptCache)).toEqual(['9']);
  });
});

describe('appending a page', () => {
  beforeEach(() => {
    apiGet.mockReset();
    mount();
    resetFilters();
    setPaginationPageSize(25);
    setSelectionMode(false);
    document.body.insertAdjacentHTML(
      'beforeend',
      '<input id="select-all-checkbox" type="checkbox">'
    );
  });

  async function firstPage(hasNext = true): Promise<void> {
    apiGet.mockResolvedValueOnce(page(['1', '2'], hasNext, 4));
    await loadPrompts();
  }

  it('keeps the rows already shown and the focus on a row checkbox', async () => {
    await firstPage();
    const row = rowOf('2');
    checkboxOf('2').focus();
    apiGet.mockResolvedValueOnce(page(['3'], false, 3));
    await loadMorePrompts();

    expect(rowOf('2')).toBe(row);
    expect(document.activeElement).toBe(checkboxOf('2'));
    expect(rowOf('3')).not.toBeNull();
  });

  it('keeps the focused row as the list tab stop', async () => {
    await firstPage();
    const link = rowOf('2').querySelector<HTMLElement>('.row-link') as HTMLElement;
    link.focus();
    link.blur(); // Tab moved on; the row stays the list's tab stop.
    apiGet.mockResolvedValueOnce(page(['3'], false, 3));
    await loadMorePrompts();

    const tabStops = Array.from(document.querySelectorAll<HTMLElement>('.row-link')).filter(
      (item) => item.tabIndex === 0
    );
    expect(tabStops).toEqual([link]);
  });

  it('keeps the selection and no longer shows everything as selected', async () => {
    await firstPage();
    setSelectionMode(true);
    const selectAll = document.getElementById('select-all-checkbox') as HTMLInputElement;
    for (const id of ['1', '2']) checkboxOf(id).click();
    selectAll.checked = true;

    apiGet.mockResolvedValueOnce(page(['3'], false, 3));
    await loadMorePrompts();

    expect(checkboxOf('1').checked).toBe(true);
    expect(checkboxOf('3').checked).toBe(false);
    expect(selectAll.checked).toBe(false);
  });

  it('does not show the header checkbox as selected for rows of another query', async () => {
    await firstPage(false);
    setSelectionMode(true);
    for (const id of ['1', '2']) checkboxOf(id).click();

    searchState.searchTerm = 'x';
    apiGet.mockResolvedValueOnce(page(['8', '9'], false, 2));
    await performSearch();

    const selectAll = document.getElementById('select-all-checkbox') as HTMLInputElement;
    expect(selectAll.checked).toBe(false);
  });

  it('keeps the focus on Load more while its page loads', async () => {
    await firstPage();
    loadMoreButton().focus();
    const next = defer();
    const pending = loadMorePrompts();

    expect(loadMoreButton().disabled).toBe(false);
    expect(loadMoreButton().getAttribute('aria-disabled')).toBe('true');
    next.resolve(page(['3'], true, 9));
    await pending;

    expect(document.activeElement).toBe(loadMoreButton());
    expect(loadMoreButton().getAttribute('aria-disabled')).toBe('false');
  });

  it('moves the focus to the first new row when Load more goes away', async () => {
    await firstPage();
    loadMoreButton().focus();
    apiGet.mockResolvedValueOnce(page(['3', '4'], false, 4));
    await loadMorePrompts();

    expect(document.activeElement).toBe(rowOf('3').querySelector('.row-link'));
  });
});

describe('one request per page', () => {
  beforeEach(() => {
    apiGet.mockReset();
    mount();
    resetFilters();
    setPaginationPageSize(25);
  });

  it('asks once when both triggers fire, before and after a filter change', async () => {
    apiGet.mockResolvedValueOnce(page(['1'], true));
    await loadPrompts();
    const stale = defer();
    const first = loadMorePrompts();
    await loadMorePrompts();
    expect(apiGet).toHaveBeenCalledTimes(2);

    const filtered = defer();
    searchState.tag = 'work';
    const applied = loadPrompts();
    await loadMorePrompts(); // the new query has no page to continue yet
    expect(apiGet).toHaveBeenCalledTimes(3);
    filtered.resolve(page(['5'], true));
    await applied;
    stale.resolve(page(['2'], true));
    await first;

    const next = defer();
    const second = loadMorePrompts();
    await loadMorePrompts();
    expect(apiGet).toHaveBeenCalledTimes(4);
    expect(urlOf(3)).toContain('page=2');
    next.reject(new Error('network'));
    await second;

    const retry = defer();
    const third = loadMorePrompts();
    await loadMorePrompts();
    expect(apiGet).toHaveBeenCalledTimes(5);
    retry.resolve(page(['6'], false));
    await third;
    expect(Object.keys(promptCache)).toEqual(['5', '6']);
  });
});
