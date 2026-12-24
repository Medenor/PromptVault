// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { randomUUID } from 'node:crypto';
import { expect, type Page, type Route } from '@playwright/test';
import { createRegularUser, login, test } from '../e2e/fixtures/auth';
import { createPrompt, deletePrompts } from '../e2e/helpers/library';

/**
 * Search, filter and sort changes while a further page of the list is still on
 * its way (#358): the list follows the last query, each page is asked for once,
 * and keyboard focus and the bulk selection survive.
 */

const WIDTHS = [
  { name: 'desktop', size: { width: 1440, height: 900 } },
  { name: 'mobile', size: { width: 390, height: 844 } },
];

/** Holds back second pages until released, and records every list request. */
async function controlListRequests(page: Page) {
  const held: Route[] = [];
  const requested: string[] = [];
  let holding = true;
  // Held requests that were released, or that the page has given up on.
  const settled = new Set<object>();
  page.on('requestfailed', (request) => settled.add(request));
  const pending = () => held.filter((route) => !settled.has(route.request()));
  await page.route(/\/api\/prompts(\/search)?\?/, async (route) => {
    const url = new URL(route.request().url());
    requested.push(url.pathname + url.search);
    if (holding && url.searchParams.get('page') === '2') held.push(route);
    else await route.continue();
  });
  return {
    /** Bring the end of the list into view and wait for its page to be asked. */
    async startSecondPage(): Promise<Route> {
      await page.locator('#load-more-container').scrollIntoViewIfNeeded();
      await expect.poll(() => pending().length).toBe(1);
      return pending()[0]!;
    },
    async release(route: Route): Promise<void> {
      settled.add(route.request());
      await route.continue();
    },
    /** No page was asked twice since the last call. */
    expectNoRepeats(): void {
      expect(requested).toEqual([...new Set(requested)]);
      requested.length = 0;
    },
    stopHolding(): void {
      holding = false;
    },
  };
}

/** The request the page gave up on. */
function aborted(page: Page, route: Route) {
  return page.waitForEvent('requestfailed', (request) => request === route.request());
}

for (const { name, size } of WIDTHS) {
  test.describe(name, () => {
    // Routed requests must not be answered by the service worker.
    test.use({ viewport: size, serviceWorkers: 'block' });

    // Administrators see these prompts too: left behind, they would push other
    // specs' rows off the first page.
    let created: number[] = [];
    test.afterEach(async ({ page }) => {
      await deletePrompts(page, created);
      created = [];
    });

    test('filters stay responsive while a further page is loading', async ({ page }) => {
      const narrow = size.width < 1024;
      const suffix = randomUUID().slice(0, 8);
      const common = `common-${suffix}`;
      const few = `few-${suffix}`;
      const needle = `needle${suffix}`;
      const title = (index: number): string =>
        `item ${String(index).padStart(2, '0')}${index < 3 ? ` ${needle}` : ''}`;

      await page.goto('/');
      const user = await createRegularUser(page);
      await page.context().clearCookies();
      await login(page, user);
      // 30 items: the first three carry `few`, the other 27 `common`.
      for (let index = 0; index < 30; index += 1) {
        const tags = index < 3 ? few : common;
        created.push(await createPrompt(page, title(index), 'body', { tags }));
      }

      const list = await controlListRequests(page);
      await page.clock.install();
      await page.goto('/');

      const rows = page.locator('#prompts-list .prompt-item');
      const titles = rows.locator('.row-title');
      const loadMore = page.locator('#load-more-btn');
      const selected = page.locator('#selected-count');
      const selectAll = page.locator('#select-all-checkbox');
      const pickTag = async (tag: string): Promise<void> => {
        const panel = page.locator('#filters-panel-toggle');
        if (narrow) await panel.click();
        await page.locator(`#tags-list${narrow ? '-mobile' : ''} [data-tag="${tag}"]`).click();
        if (narrow) await panel.click();
      };
      await expect(rows).toHaveCount(25);

      // A new sort order replaces the query whose second page is pending.
      let stale = await list.startSecondPage();
      let cancelled = aborted(page, stale);
      await page.locator('#sort-order').selectOption('title');
      await cancelled;
      await expect(titles.first()).toHaveText(title(0));
      await expect(rows).toHaveCount(25);
      stale = await list.startSecondPage();

      // Search text typed but not yet applied: the late page must not be added.
      // Freeze the debounce. Jumping far ahead would time the held request out.
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1_000);
      if (narrow) await page.locator('#filters-panel-toggle').click();
      const search = page.locator(narrow ? '#search-input-mobile' : '#search-input');
      await search.fill(needle);
      await expect(loadMore).toHaveText(/Loading/);
      await list.release(stale);
      await expect(loadMore).toHaveText('Load More'); // the late page is handled
      await expect(page.locator('#load-more-error')).toBeHidden();
      await expect(rows).toHaveCount(25);
      await expect(search).toBeFocused();
      await page.clock.resume();
      await expect(titles).toHaveText([title(0), title(1), title(2)]);
      list.expectNoRepeats();

      await search.fill('');
      await expect(rows).toHaveCount(25);
      if (narrow) await page.locator('#filters-panel-toggle').click();
      list.expectNoRepeats();

      // A tag filter replaces the query whose second page is pending.
      await pickTag(common);
      await expect(titles.first()).toHaveText(title(3));
      stale = await list.startSecondPage();
      cancelled = aborted(page, stale);
      await pickTag(few);
      await cancelled;
      await expect(titles).toHaveText([title(0), title(1), title(2)]);
      await expect(loadMore).toBeHidden();
      list.expectNoRepeats();

      // A page appended under a selection keeps it and the focused checkbox.
      await pickTag('all');
      await expect(rows).toHaveCount(25);
      await page.locator('#select-mode-btn').click();
      const checkbox = (index: number) => rows.nth(index).locator('.prompt-checkbox');
      await checkbox(0).check();
      await checkbox(1).check();
      await checkbox(1).focus();
      await list.release(await list.startSecondPage());
      await expect(rows).toHaveCount(30);
      await expect(checkbox(1)).toBeFocused();
      await expect(selected).toContainText('2');
      await expect(selectAll).not.toBeChecked();

      // The selection outlives a filter change; the header box speaks for the rows shown.
      await pickTag(few);
      await expect(rows).toHaveCount(3);
      await expect(selected).toContainText('2');
      await expect(checkbox(0)).toBeChecked();
      await expect(checkbox(2)).not.toBeChecked();
      await expect(selectAll).not.toBeChecked();
      list.expectNoRepeats();

      // Keyboard users keep their place through Load more.
      await page.locator('#clear-selection-btn').click();
      await pickTag('all');
      await expect(rows).toHaveCount(25);
      const pending = list.startSecondPage();
      await loadMore.focus();
      const route = await pending;
      await expect(loadMore).toBeFocused();
      list.stopHolding();
      await list.release(route);
      await expect(rows).toHaveCount(30);
      await expect(rows.nth(25).locator('.row-link')).toBeFocused();
      list.expectNoRepeats();
    });
  });
}
