// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { test } from '../e2e/fixtures/auth';

async function createPrompt(
  page: Page,
  title: string,
  body: string,
  organisation?: { category: string; tag: string }
) {
  await page.locator('#new-menu-btn').click();
  await page.locator('#new-prompt-btn').click();
  await page.locator('#prompt-title').fill(title);
  await page.locator('#prompt-content').fill(body);
  if (organisation) {
    await page.locator('#prompt-category').selectOption({ label: organisation.category });
    const tags = page.locator('#prompt-tags-input');
    await tags.fill(organisation.tag);
    await tags.press('Enter');
  }
  await page.locator('#prompt-form').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#prompt-editor')).toBeHidden();
}

test('creates and applies categories and tags, searches prompt bodies, and reflects a rename', async ({
  page,
}) => {
  const suffix = randomUUID().slice(0, 8);
  const category = `Research ${suffix}`;
  const tag = `notes-${suffix}`;
  const renamedTag = `observations-${suffix}`;
  const matchingTitle = `Research prompt ${suffix}`;
  const otherTitle = `Comparable prompt ${suffix}`;
  const missing = `missing${suffix}`;
  const cards = page.locator('.prompt-item');
  const matchingCard = cards.filter({ hasText: matchingTitle });
  const otherCard = cards.filter({ hasText: otherTitle });
  const tagRow = (name: string) =>
    page.locator('tbody tr', { has: page.locator(`input[data-field="name"][value="${name}"]`) });

  await page.goto('/manage-categories');
  await page.locator('#category-create-name').fill(category);
  await page.locator('#category-create-form button[type="submit"]').click();
  await expect(page.locator(`input[data-field="name"][value="${category}"]`)).toBeVisible();

  await page.goto('/manage-tags');
  await page.locator('#tag-create-name').fill(tag);
  await page.locator('#tag-create-form button[type="submit"]').click();
  await expect(tagRow(tag)).toBeVisible();

  await page.goto('/');
  await createPrompt(page, matchingTitle, 'Summarize findings about sedimentology.', {
    category,
    tag,
  });
  await createPrompt(page, otherTitle, 'Summarize the field notes.');
  await expect(otherCard).toBeVisible();
  await expect(matchingCard.locator('[data-category-pill]')).toHaveText(category);
  await expect(matchingCard.locator('[data-tag-pill]')).toHaveText(tag);

  for (const selector of [
    `#tags-list [data-tag="${tag}"]`,
    `#categories-list [data-category="${category}"]`,
  ]) {
    await page.locator(selector).click();
    await expect(cards).toHaveCount(1);
    await expect(matchingCard).toBeVisible();
    await page.locator('#clear-all-filters-btn').click();
    await expect(otherCard).toBeVisible();
  }

  await page.locator('#search-input').fill('sedimentology');
  await expect(cards).toHaveCount(1);
  await expect(matchingCard).toBeVisible();
  await page.locator('#search-input').fill(missing);
  await expect(page.getByText(`No results for “${missing}”`)).toBeVisible();
  await expect(cards).toHaveCount(0);

  await page.goto('/manage-tags');
  await tagRow(tag).locator('[data-field="name"]').fill(renamedTag);
  await tagRow(tag).locator('[data-action="save"]').click();
  await expect(tagRow(renamedTag)).toBeVisible();
  await page.goto('/');
  await expect(matchingCard.locator('[data-tag-pill]')).toHaveText(renamedTag);
  await expect(page.locator(`#tags-list [data-tag="${renamedTag}"]`)).toBeVisible();
  await expect(page.locator(`#tags-list [data-tag="${tag}"]`)).toHaveCount(0);
});
