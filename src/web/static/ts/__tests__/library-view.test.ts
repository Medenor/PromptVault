/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const i18nState = vi.hoisted(() => ({ language: 'en' }));

// `tr:<language>:<key>` makes both the key and the language visible in the title.
vi.mock('i18next', () => ({
  default: {
    t: vi.fn((key: string) => `tr:${i18nState.language}:${key}`),
    get language() {
      return i18nState.language;
    },
  },
}));

const performSearchMock = vi.fn();
const loadPromptsMock = vi.fn();
vi.mock('../app/prompt-list', () => ({
  performSearch: (...args: unknown[]) => performSearchMock(...args),
  loadPrompts: (...args: unknown[]) => loadPromptsMock(...args),
  requestPromptEditorClose: (action: () => void) => action(),
}));

import { updateStaticTranslations } from '@/utils/i18n';
import {
  applyLibraryView,
  applyLibraryViewTitle,
  currentLibraryView,
  initLibraryViewTitle,
  readLibraryView,
  type LibraryView,
} from '../app/library-view';
import { buildSearchUrl, hasUserFilters, searchState } from '../app/prompt-filters';
import { clearAllFilters, handleItemTypeFilter } from '../app/search';

function mountPage(view: string | null): void {
  const attribute = view === null ? '' : ` data-library-view="${view}"`;
  document.body.innerHTML = `
    <main id="main-content"${attribute}>
      <input id="search-input" value="query" />
      <input id="case-sensitive-toggle" type="checkbox" checked />
      <ul id="categories-list">
        <li data-category="all"></li><li data-category="dev" class="active"></li>
      </ul>
      <ul id="tags-list">
        <li data-tag="all"></li><li data-tag="ai" class="active"></li>
      </ul>
      <div id="item-type-control">
        <select id="item-type-filter" class="item-type-filter">
          <option value="all">All</option>
          <option value="prompt">Prompts</option>
          <option value="skill">Skills</option>
        </select>
      </div>
    </main>
  `;
}

function resetSearchState(): void {
  searchState.searchTerm = '';
  searchState.category = 'all';
  searchState.tag = 'all';
  searchState.favorites = false;
  searchState.sharedWithMe = false;
  searchState.itemType = 'all';
  searchState.caseSensitive = false;
  searchState.partial = false;
}

/** Mount the page for a view, start it as the app does, then add user filters on top. */
function startView(view: LibraryView): void {
  mountPage(view);
  resetSearchState();
  applyLibraryView(searchState);
}

function addUserFilters(): void {
  searchState.searchTerm = 'query';
  searchState.category = 'dev';
  searchState.tag = 'ai';
  searchState.caseSensitive = true;
}

beforeEach(() => {
  performSearchMock.mockReset();
  loadPromptsMock.mockReset();
  i18nState.language = 'en';
  resetSearchState();
  document.title = '';
  mountPage('library');
  applyLibraryView(searchState);
});

describe('readLibraryView', () => {
  it.each(['library', 'favorites', 'shared', 'skills'] as const)('reads %s', (view) => {
    mountPage(view);
    expect(readLibraryView()).toBe(view);
  });

  it('falls back to the library when the attribute is missing or unknown', () => {
    mountPage(null);
    expect(readLibraryView()).toBe('library');
    mountPage('archive');
    expect(readLibraryView()).toBe('library');
    document.body.innerHTML = '';
    expect(readLibraryView()).toBe('library');
  });
});

describe('applyLibraryView', () => {
  it('leaves the filters open on the library view', () => {
    startView('library');
    expect(currentLibraryView()).toBe('library');
    expect(searchState.favorites).toBe(false);
    expect(searchState.sharedWithMe).toBe(false);
    expect(searchState.itemType).toBe('all');
  });

  it('sets favorites on the Favorites view', () => {
    startView('favorites');
    expect(currentLibraryView()).toBe('favorites');
    expect(searchState.favorites).toBe(true);
    expect(searchState.sharedWithMe).toBe(false);
    expect(searchState.itemType).toBe('all');
    expect(new URL(buildSearchUrl(1, 25), 'http://x').searchParams.get('favorites')).toBe('true');
  });

  it('sets sharedWithMe on the Shared with me view', () => {
    startView('shared');
    expect(currentLibraryView()).toBe('shared');
    expect(searchState.sharedWithMe).toBe(true);
    expect(searchState.favorites).toBe(false);
    expect(new URL(buildSearchUrl(1, 25), 'http://x').searchParams.get('filter')).toBe(
      'shared-with-me'
    );
  });

  it('sets the item type to skill on the Skills view', () => {
    startView('skills');
    expect(currentLibraryView()).toBe('skills');
    expect(searchState.itemType).toBe('skill');
    expect(searchState.favorites).toBe(false);
    expect(searchState.sharedWithMe).toBe(false);
    expect(new URL(buildSearchUrl(1, 25), 'http://x').searchParams.get('item_type')).toBe('skill');
  });
});

describe('hasUserFilters', () => {
  it.each(['library', 'favorites', 'shared', 'skills'] as const)(
    'ignores the base filter of the %s view',
    (view) => {
      startView(view);
      expect(hasUserFilters({ ...searchState })).toBe(false);
      searchState.searchTerm = 'x';
      expect(hasUserFilters({ ...searchState })).toBe(true);
    }
  );

  it('counts a Type chosen on top of the Favorites view', () => {
    startView('favorites');
    searchState.itemType = 'prompt';
    expect(hasUserFilters({ ...searchState })).toBe(true);
  });
});

describe('clear all filters', () => {
  it('resets search, category, tag and case sensitivity on the library view', () => {
    startView('library');
    addUserFilters();
    searchState.itemType = 'prompt';

    clearAllFilters();

    expect(searchState).toMatchObject({
      searchTerm: '',
      category: 'all',
      tag: 'all',
      caseSensitive: false,
      partial: false,
      itemType: 'all',
      favorites: false,
      sharedWithMe: false,
    });
    expect(loadPromptsMock).toHaveBeenCalledTimes(1);
  });

  it('keeps favorites on the Favorites view', () => {
    startView('favorites');
    addUserFilters();

    clearAllFilters();

    expect(searchState).toMatchObject({
      searchTerm: '',
      category: 'all',
      tag: 'all',
      caseSensitive: false,
      partial: false,
      favorites: true,
      sharedWithMe: false,
      itemType: 'all',
    });
    expect(new URL(buildSearchUrl(1, 25), 'http://x').searchParams.get('favorites')).toBe('true');
  });

  it('keeps sharedWithMe on the Shared with me view', () => {
    startView('shared');
    addUserFilters();

    clearAllFilters();

    expect(searchState.sharedWithMe).toBe(true);
    expect(searchState.favorites).toBe(false);
    expect(searchState.searchTerm).toBe('');
    expect(searchState.caseSensitive).toBe(false);
  });

  it('keeps item type skill on the Skills view and clears the rest', () => {
    startView('skills');
    addUserFilters();

    clearAllFilters();

    expect(searchState.itemType).toBe('skill');
    expect(searchState.searchTerm).toBe('');
    expect(searchState.category).toBe('all');
    expect(searchState.tag).toBe('all');
    expect(searchState.caseSensitive).toBe(false);
    expect((document.getElementById('item-type-filter') as HTMLSelectElement).value).toBe('skill');
  });

  it('puts the Type select back to the Favorites view value, not to all', () => {
    startView('favorites');
    const select = document.getElementById('item-type-filter') as HTMLSelectElement;
    select.value = 'prompt';
    searchState.itemType = 'prompt';

    clearAllFilters();

    expect(searchState.itemType).toBe('all');
    expect(select.value).toBe('all');
  });
});

describe('Type control', () => {
  function changeType(value: string): void {
    const select = document.getElementById('item-type-filter') as HTMLSelectElement;
    select.value = value;
    handleItemTypeFilter({ target: select } as unknown as Event);
  }

  it('is ignored on the Skills view', () => {
    startView('skills');
    changeType('prompt');
    expect(searchState.itemType).toBe('skill');
    expect((document.getElementById('item-type-filter') as HTMLSelectElement).value).toBe('skill');
    expect(loadPromptsMock).not.toHaveBeenCalled();
  });

  it.each(['library', 'favorites', 'shared'] as const)('still filters on the %s view', (view) => {
    startView(view);
    changeType('prompt');
    expect(searchState.itemType).toBe('prompt');
    expect(loadPromptsMock).toHaveBeenCalledTimes(1);
  });
});

describe('document title', () => {
  it.each([
    ['library', 'views.library.title'],
    ['favorites', 'views.favorites.title'],
    ['shared', 'views.shared.title'],
    ['skills', 'views.skills.title'],
  ] as const)('on the %s view is "PromptVault - " plus %s', (view, key) => {
    startView(view);
    applyLibraryViewTitle();
    expect(document.title).toBe(`PromptVault - tr:en:${key}`);
  });

  it('names the view in the page even before the app has read it for its filters', () => {
    startView('library');
    mountPage('favorites');
    initLibraryViewTitle();

    expect(document.title).toBe('PromptVault - tr:en:views.favorites.title');
  });

  it('follows the language when translations are refreshed', () => {
    startView('favorites');
    initLibraryViewTitle();
    expect(document.title).toBe('PromptVault - tr:en:views.favorites.title');

    i18nState.language = 'fr';
    updateStaticTranslations();

    expect(document.title).toBe('PromptVault - tr:fr:views.favorites.title');
  });
});
