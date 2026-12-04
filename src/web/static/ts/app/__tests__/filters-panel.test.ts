/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { initFiltersPanel, isFiltersPanelOpen, setFiltersPanelOpen } from '../filters-panel';

describe('filters panel', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <button id="filters-panel-toggle" aria-expanded="false" aria-controls="filters-panel">
        Filters <svg id="filters-panel-chevron"></svg>
      </button>
      <div id="filters-panel" hidden><input id="search-input-mobile" /></div>`;
  });

  const toggle = (): HTMLElement => document.getElementById('filters-panel-toggle') as HTMLElement;
  const panel = (): HTMLElement => document.getElementById('filters-panel') as HTMLElement;

  it('does nothing when the markup is absent', () => {
    document.body.innerHTML = '';
    expect(() => initFiltersPanel()).not.toThrow();
    expect(() => setFiltersPanelOpen(true)).not.toThrow();
    expect(isFiltersPanelOpen()).toBe(false);
  });

  it('starts collapsed', () => {
    initFiltersPanel();
    expect(isFiltersPanelOpen()).toBe(false);
    expect(panel().hidden).toBe(true);
  });

  it('expands and collapses on click, keeping aria-expanded in sync', () => {
    initFiltersPanel();

    toggle().click();
    expect(panel().hidden).toBe(false);
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(document.getElementById('filters-panel-chevron')?.classList.contains('rotate-180')).toBe(
      true
    );

    toggle().click();
    expect(panel().hidden).toBe(true);
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(document.getElementById('filters-panel-chevron')?.classList.contains('rotate-180')).toBe(
      false
    );
  });

  it('setFiltersPanelOpen opens and closes the panel programmatically', () => {
    setFiltersPanelOpen(true);
    expect(isFiltersPanelOpen()).toBe(true);
    expect(panel().hidden).toBe(false);
    setFiltersPanelOpen(false);
    expect(isFiltersPanelOpen()).toBe(false);
    expect(panel().hidden).toBe(true);
  });
});
