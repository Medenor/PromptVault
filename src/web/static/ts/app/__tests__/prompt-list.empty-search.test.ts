/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { readFileSync } from 'node:fs';
import i18next from 'i18next';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiGet } from '@/utils/api';
import { changeLanguage, updateStaticTranslations } from '@/utils/i18n';
import en from '../../../locales/en.json';
import fr from '../../../locales/fr.json';
import { searchState } from '../prompt-filters';
import { applyLibraryView } from '../library-view';
import { performSearch } from '../prompt-list';

vi.mock('@/utils/api', () => ({ apiGet: vi.fn() }));

describe('empty search results', () => {
  beforeEach(async () => {
    const template = readFileSync('src/web/templates/index.html', 'utf8');
    const page = new DOMParser().parseFromString(template, 'text/html');
    document.body.replaceChildren(
      page.querySelector('#search-results-info')!,
      page.querySelector('#prompts-empty-state')!,
      page.querySelector('#search-empty-state')!,
      page.querySelector('#prompts-list')!,
      page.querySelector('#library-result-count')!
    );
    searchState.searchTerm = '';
    searchState.itemType = 'all';
    vi.mocked(apiGet).mockResolvedValue({ prompts: {}, has_next: false, total_count: 0 });
    await i18next.init({
      lng: 'fr',
      fallbackLng: 'en',
      resources: { en: { translation: en }, fr: { translation: fr } },
    });
    updateStaticTranslations();
  });

  it('shows one translated message with the literal query and both actions', async () => {
    searchState.searchTerm = '<example>';
    await performSearch();

    const card = document.getElementById('search-empty-state')!;
    expect(card.classList.contains('hidden')).toBe(false);
    expect(document.getElementById('prompts-empty-state')?.classList.contains('hidden')).toBe(true);
    expect(document.getElementById('search-results-info')?.classList.contains('hidden')).toBe(true);
    expect(document.getElementById('prompts-list')?.textContent).toBe('');
    expect(card.querySelector('h2')?.textContent).toBe('Aucun résultat pour « <example> »');
    expect(card.querySelector('example')).toBeNull();
    expect(
      Array.from(card.querySelectorAll('button'), (button) => button.textContent?.trim())
    ).toEqual(['Effacer les filtres', 'Créer un prompt']);

    await changeLanguage('en');
    expect(card.querySelector('h2')?.textContent).toBe('No results for “<example>”');
  });

  it('shows a generic message for filters without a query', async () => {
    searchState.itemType = 'skill';
    await performSearch();

    expect(document.getElementById('search-empty-title')?.textContent).toBe('Aucun résultat');
  });

  it.each(['favorites', 'shared', 'skills'] as const)(
    'shows the view empty state, not "No results", on an empty %s view',
    async (view) => {
      const main = document.createElement('main');
      main.id = 'main-content';
      main.dataset.libraryView = view;
      document.body.append(main);
      applyLibraryView(searchState);

      await performSearch();

      expect(document.getElementById('prompts-empty-state')?.classList.contains('hidden')).toBe(
        false
      );
      expect(document.getElementById('search-empty-state')?.classList.contains('hidden')).toBe(
        true
      );
      // The view's own filter is still sent to the API.
      expect(String(vi.mocked(apiGet).mock.calls.at(-1)?.[0])).toContain('/api/prompts/search');

      // A user filter on top of the view is a search, so "No results" returns.
      searchState.searchTerm = 'x';
      await performSearch();
      expect(document.getElementById('search-empty-state')?.classList.contains('hidden')).toBe(
        false
      );

      main.remove();
      searchState.favorites = false;
      searchState.sharedWithMe = false;
      applyLibraryView(searchState);
    }
  );

  it('announces the item count in the live region', async () => {
    vi.mocked(apiGet).mockResolvedValue({ prompts: {}, has_next: false, total_count: 3 });
    await performSearch();
    expect(document.getElementById('library-result-count')?.textContent).toBe('3 éléments');
  });

  it('ignores a response after the overlay input changes and localizes the current count', async () => {
    const template = readFileSync('src/web/templates/macros/index_mobile_drawer.html', 'utf8');
    const page = new DOMParser().parseFromString(template, 'text/html');
    const overlay = page.querySelector('#mobile-search-overlay')!;
    overlay.classList.remove('hidden');
    document.body.append(overlay);
    const status = overlay.querySelector('#search-overlay-results-info');

    searchState.searchTerm = 'previous';
    const response = { prompts: {}, has_next: false, total_count: 7 };
    vi.mocked(apiGet).mockResolvedValueOnce(response);
    const previousSearch = performSearch();

    searchState.searchTerm = 'current';
    expect(await previousSearch).toBe(false);
    expect(status?.textContent).toBe('');

    await performSearch();
    expect(status?.textContent).toBe('0 élément');
    await changeLanguage('en');
    expect(status?.textContent).toBe('0 items');
  });
});
