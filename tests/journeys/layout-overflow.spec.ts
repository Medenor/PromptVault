// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { randomUUID } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';
import { test } from '../e2e/fixtures/auth';
import { createPrompt, deletePrompts } from '../e2e/helpers/library';

/**
 * Issue #312: the Library controls stay inside the list column, Organize keeps a
 * row's actions together, and categories look different from tags.
 */

async function box(locator: Locator) {
  const b = await locator.boundingBox();
  expect(b).not.toBeNull();
  return b!;
}

/** Right edge incl. the 2px focus ring must stay within the column. */
async function expectInside(inner: Locator, outer: Locator, ring = 2) {
  const i = await box(inner);
  const o = await box(outer);
  expect(i.x - ring).toBeGreaterThanOrEqual(o.x);
  expect(i.x + i.width + ring).toBeLessThanOrEqual(o.x + o.width);
}

test.describe('Library controls', () => {
  for (const columnWidth of [400, 300, 240]) {
    test(`stay inside a ${columnWidth}px desktop list column`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/');
      await page.addStyleTag({
        content: `#library-layout{grid-template-columns:${columnWidth}px minmax(0,1fr)!important}`,
      });
      const column = page.locator('#library-list-column');
      await expect(page.locator('#item-type-filter')).toBeVisible();
      await expectInside(page.locator('#item-type-filter'), column);
      await expectInside(page.locator('#sort-order'), column);
      await expectInside(page.locator('#select-mode-btn'), column);
      await page.locator('#item-type-filter').focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expectInside(page.locator('#item-type-filter'), column);
      const overflow = await column.evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  test('sort and type move together to a second line when tight', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await page.addStyleTag({
      content: '#library-layout{grid-template-columns:240px minmax(0,1fr)!important}',
    });
    const sort = await box(page.locator('#sort-order'));
    const type = await box(page.locator('#item-type-filter'));
    expect(Math.abs(sort.y - type.y)).toBeLessThan(2);
    const select = await box(page.locator('#select-mode-btn'));
    expect(sort.y).toBeGreaterThan(select.y);
  });

  for (const columnWidth of [400, 340, 300]) {
    test(`Select mode keeps every control on screen in a ${columnWidth}px column`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/');
      await page.addStyleTag({
        content: `#library-layout{grid-template-columns:${columnWidth}px minmax(0,1fr)!important}`,
      });
      const column = page.locator('#library-list-column');
      await page.locator('#select-mode-btn').click();

      for (const id of [
        'clear-selection-btn',
        'select-all-checkbox',
        'bulk-edit-btn',
        'bulk-delete-btn',
      ]) {
        await expectInside(page.locator(`#${id}`), column);
      }
      const toolbar = page.locator('#bulk-actions-toolbar');
      expect(await toolbar.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(
        0
      );
    });
  }

  test('Select mode does not move the list', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await page.addStyleTag({
      content: '#library-layout{grid-template-columns:340px minmax(0,1fr)!important}',
    });
    const list = page.locator('#library-list-scroll');
    const before = await box(list);
    await page.locator('#select-mode-btn').click();
    const during = await box(list);
    expect(during.y).toBe(before.y);
  });

  test('Escape leaves Select mode and the Edit menu closes first', async ({ page }) => {
    const id = await createPrompt(page, `Bulk bar ${randomUUID().slice(0, 8)}`, 'Body');
    try {
      await page.goto('/');
      await page.locator('#select-mode-btn').click();
      await expect(page.locator('#bulk-actions-toolbar')).toBeVisible();
      await expect(page.locator('#bulk-edit-btn')).toBeDisabled();

      await page.locator('#select-all-checkbox').check();
      await page.locator('#bulk-edit-btn').click();
      await expect(page.locator('#bulk-edit-menu')).toBeVisible();
      await expect(page.locator('#bulk-tag-btn')).toBeVisible();
      await expect(page.locator('#bulk-category-btn')).toBeVisible();

      await page.keyboard.press('Escape');
      await expect(page.locator('#bulk-edit-menu')).toBeHidden();
      await expect(page.locator('#bulk-actions-toolbar')).toBeVisible();

      await page.keyboard.press('Escape');
      await expect(page.locator('#bulk-actions-toolbar')).toBeHidden();
      await expect(page.locator('#select-mode-btn')).toBeFocused();
    } finally {
      await deletePrompts(page, [id]);
    }
  });

  test('fit a narrow viewport', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto('/');
    await expectInside(page.locator('#item-type-filter'), page.locator('#library-list-column'));
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe('Organize actions', () => {
  for (const width of [320, 390, 1280]) {
    test(`group Details, Rename and Delete at ${width}px`, async ({ page }) => {
      const longName = `A very long category name that keeps going ${width} ${randomUUID().slice(0, 8)}`;
      const created = await page.request.post('/api/categories', { data: { name: longName } });
      expect(created.status()).toBeLessThan(300);
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/organize');
      const item = page.locator('#organize-categories li', { hasText: longName });
      const buttons = ['Details', 'Rename', 'Delete'].map((n) =>
        item.getByRole('button', { name: new RegExp(`^${n}`) })
      );
      const boxes = await Promise.all(buttons.map(box));
      const li = await box(item);
      for (const b of boxes) {
        expect(b.x).toBeGreaterThanOrEqual(li.x);
        expect(b.x + b.width).toBeLessThanOrEqual(li.x + li.width + 0.5);
      }
      const sameLine = boxes.every((b) => Math.abs(b.y - boxes[0].y) < 2);
      // Whenever all three fit the row's width they share one line; otherwise they move as a group.
      const needed = boxes.reduce((sum, b) => sum + b.width, 0) + 16;
      if (needed <= li.width) expect(sameLine).toBe(true);
      if (width >= 1280) expect(sameLine).toBe(true);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
});

test.describe('Category and tag badges', () => {
  test('differ in shape and icon, also after a refresh', async ({ page }) => {
    const stamp = randomUUID().slice(0, 8);
    const title = `Badges ${stamp}`;
    const id = await createPrompt(page, title, 'Body', {
      category: `Cat${stamp}`,
      tags: `tag${stamp}`,
    });
    try {
      for (const theme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: theme });
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto('/');
        await verify(page, title);
        await page.reload();
        await verify(page, title);
      }
    } finally {
      await deletePrompts(page, [id]);
    }
  });
});

async function verify(page: Page, title: string) {
  const rowEl = page.locator('#prompts-list .prompt-item', { hasText: title }).first();
  const category = rowEl.locator('[data-category-pill]');
  const tag = rowEl.locator('[data-tag-pill]');
  await expect(category).toBeVisible();
  await expect(category.locator('svg')).toHaveCount(1);
  await expect(tag.locator('svg')).toHaveCount(0);
  const radius = async (l: Locator) =>
    parseFloat(await l.evaluate((el) => getComputedStyle(el).borderTopLeftRadius));
  expect(await radius(category)).toBeLessThan(await radius(tag));
}
