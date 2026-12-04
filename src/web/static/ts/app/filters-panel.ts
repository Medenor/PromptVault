/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

/**
 * Collapsible Filters panel for narrow screens (spec 012, FR-010).
 *
 * The panel holds the mobile search field, the case sensitivity toggle, the
 * category and tag lists and "Clear all filters". Its toggle button
 * (`#filters-panel-toggle`) carries `aria-expanded` and `aria-controls`; the
 * panel (`#filters-panel`) is collapsed with the `hidden` attribute. The filter
 * controls inside keep their own ids and handlers (see `search.ts`).
 */

const TOGGLE_ID = 'filters-panel-toggle';
const PANEL_ID = 'filters-panel';
const CHEVRON_ID = 'filters-panel-chevron';

/** Expand or collapse the panel and keep `aria-expanded` in sync. */
export function setFiltersPanelOpen(open: boolean): void {
  const toggle = document.getElementById(TOGGLE_ID);
  const panel = document.getElementById(PANEL_ID);
  if (!toggle || !panel) return;

  panel.hidden = !open;
  toggle.setAttribute('aria-expanded', String(open));
  document.getElementById(CHEVRON_ID)?.classList.toggle('rotate-180', open);
}

export function isFiltersPanelOpen(): boolean {
  return document.getElementById(TOGGLE_ID)?.getAttribute('aria-expanded') === 'true';
}

export function initFiltersPanel(): void {
  const toggle = document.getElementById(TOGGLE_ID);
  if (!toggle || !document.getElementById(PANEL_ID)) return;

  toggle.addEventListener('click', () => {
    setFiltersPanelOpen(!isFiltersPanelOpen());
  });
}
