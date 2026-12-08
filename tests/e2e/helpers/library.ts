// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/**
 * The library list and reading pane (spec 014), as the browser specs drive it.
 */

import { expect, type Locator, type Page } from '@playwright/test';

/** Create a prompt through the API; the page must already be signed in. */
export async function createPrompt(
  page: Page,
  title: string,
  content: string,
  extra: { category?: string; tags?: string } = {}
): Promise<number> {
  const response = await page.request.post('/api/prompts', {
    multipart: { title, prompt: content, ...extra },
  });
  expect(response.ok()).toBe(true);
  return ((await response.json()) as { prompt_id: number }).prompt_id;
}

export async function deletePrompts(page: Page, ids: readonly number[]): Promise<void> {
  for (const id of ids) {
    await page.request.delete(`/api/prompts/${id}`);
  }
}

export const row = (page: Page, title: string): Locator =>
  page.locator('#prompts-list .prompt-item', { hasText: title });

export const pane = (page: Page): Locator => page.locator('#reading-pane');

export const paneTitle = (page: Page): Locator => pane(page).locator('.pane-title');

/** Select a row and wait for the pane to show it. */
export async function openPrompt(page: Page, title: string): Promise<void> {
  await row(page, title).first().locator('.row-link').click();
  await expect(paneTitle(page)).toHaveText(title);
}

/** Open the pane's "…" menu. */
export async function openPaneMenu(page: Page): Promise<void> {
  await pane(page).locator('.pane-menu-btn').click();
  await expect(pane(page).locator('.pane-menu-list')).toBeVisible();
}

/** Select a prompt, then pick an entry of the pane's "…" menu. */
export async function promptAction(page: Page, title: string, selector: string): Promise<void> {
  await openPrompt(page, title);
  await openPaneMenu(page);
  await pane(page).locator(selector).click();
}

/** Search from whichever search field this width offers. */
export async function searchLibrary(page: Page, term: string): Promise<void> {
  const desktop = page.locator('#search-input');
  let input = desktop;
  if (!(await desktop.isVisible())) {
    const toggle = page.locator('#filters-panel-toggle');
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
    input = page.locator('#search-input-mobile');
  }
  await Promise.all([
    page.waitForResponse((response) => response.url().includes('/api/prompts/search')),
    input.fill(term),
  ]);
}

export async function horizontalScroll(page: Page): Promise<number> {
  return page.evaluate(() => {
    const reading = document.getElementById('reading-pane');
    return Math.max(
      document.documentElement.scrollWidth - window.innerWidth,
      reading ? reading.scrollWidth - reading.clientWidth : 0
    );
  });
}

/** Skill rows have no swipe or pane actions, so specs pick prompt rows. */
export const firstPromptRow = (page: Page): Locator =>
  page.locator('#prompts-list .prompt-item[data-item-type="prompt"]').first();

export async function openFirstPrompt(page: Page): Promise<void> {
  await firstPromptRow(page).locator('.row-link').click();
  await expect(pane(page).locator('.pane-menu-btn')).toBeVisible();
}

/** Open the first prompt, then pick an entry of the pane's "…" menu. */
export async function paneAction(page: Page, selector: string): Promise<void> {
  await openFirstPrompt(page);
  await openPaneMenu(page);
  await pane(page).locator(selector).click();
}
