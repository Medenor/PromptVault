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
      page.querySelector('#prompts-list')!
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
});
