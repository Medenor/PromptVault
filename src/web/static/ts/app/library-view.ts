/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

/**
 * Library views (spec 012, research R2 and R3).
 *
 * The server renders the same library page at `/`, `/favorites`, `/shared` and
 * `/skills` and names the view in `data-library-view` on `<main id="main-content">`.
 * Each view has a fixed base filter that the client folds into `searchState`
 * once at start. Filters such as search, category, tag and case sensitivity are
 * facets within the view, and "Clear all filters" never removes the base filter.
 */

import type { ItemTypeFilter } from '@/types';
import type { TranslationKey } from '@/types/i18n';
import { t } from '@/utils/i18n';

/** The four library views the server can render. */
export type LibraryView = 'library' | 'favorites' | 'shared' | 'skills';

/** The part of the filter state that a view fixes. */
export interface ViewBaseFilter {
  favorites: boolean;
  sharedWithMe: boolean;
  itemType: ItemTypeFilter;
}

const LIBRARY_VIEWS: readonly LibraryView[] = ['library', 'favorites', 'shared', 'skills'];

const VIEW_TITLE_KEYS: Record<LibraryView, TranslationKey> = {
  library: 'views.library.title',
  favorites: 'views.favorites.title',
  shared: 'views.shared.title',
  skills: 'views.skills.title',
};

const VIEW_BASE_FILTERS: Record<LibraryView, ViewBaseFilter> = {
  library: { favorites: false, sharedWithMe: false, itemType: 'all' },
  favorites: { favorites: true, sharedWithMe: false, itemType: 'all' },
  shared: { favorites: false, sharedWithMe: true, itemType: 'all' },
  skills: { favorites: false, sharedWithMe: false, itemType: 'skill' },
};

/** Title prefix shared with the server-rendered fallback titles. */
const TITLE_PREFIX = 'PromptVault - ';

let currentView: LibraryView = 'library';
let titleListenerAttached = false;

function isLibraryView(value: string | undefined): value is LibraryView {
  return LIBRARY_VIEWS.some((view) => view === value);
}

/** Read the view from `data-library-view`; anything unknown is the plain library. */
export function readLibraryView(): LibraryView {
  const value = document.getElementById('main-content')?.dataset.libraryView;
  return isLibraryView(value) ? value : 'library';
}

/** The view that {@link applyLibraryView} last applied (the plain library before that). */
export function currentLibraryView(): LibraryView {
  return currentView;
}

/** The fixed filter of a view (the current view when none is given). */
export function viewBaseFilter(view: LibraryView = currentView): ViewBaseFilter {
  return VIEW_BASE_FILTERS[view];
}

/** Write the view's base filter into the given filter state. */
export function applyViewBaseFilter(target: ViewBaseFilter, view: LibraryView = currentView): void {
  Object.assign(target, VIEW_BASE_FILTERS[view]);
}

/**
 * Read the view once and fold its base filter into the filter state.
 * Call at start, before the first list load.
 */
export function applyLibraryView(target: ViewBaseFilter): LibraryView {
  currentView = readLibraryView();
  applyViewBaseFilter(target, currentView);
  return currentView;
}

/** Set `document.title` to the localised title of the current view. */
export function applyLibraryViewTitle(view: LibraryView = currentView): void {
  document.title = `${TITLE_PREFIX}${t(VIEW_TITLE_KEYS[view])}`;
}

/**
 * Localise the document title once i18n has loaded and keep it in step when
 * the language changes (`updateStaticTranslations` announces every refresh).
 */
export function initLibraryViewTitle(): void {
  // The title is set before the app reads the view for its filters, so read it here too.
  currentView = readLibraryView();
  applyLibraryViewTitle();
  if (titleListenerAttached) return;
  titleListenerAttached = true;
  document.addEventListener('translations-updated', () => applyLibraryViewTitle());
}
