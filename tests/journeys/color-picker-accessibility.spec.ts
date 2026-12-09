// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect } from '@playwright/test';
import { test } from '../e2e/fixtures/auth';

for (const [path, name] of [
  ['/manage-categories', 'category'],
  ['/manage-tags', 'tag'],
] as const) {
  test(`${name} color picker exposes the color label on its editable input`, async ({ page }) => {
    await page.goto(path, { waitUntil: 'networkidle' });
    const picker = page.locator(`#${name}-create-color-picker-container`);
    const input = picker.locator('input[type="text"]:visible');
    await expect(input).toHaveCount(1);
    await expect(input).toHaveAccessibleName('Color');
    await page.locator(`label[for="${name}-create-color-hex"]`).click();
    await expect(input).toBeFocused();
    await input.fill('#123456');
    await expect(page.locator(`#${name}-create-color`)).toHaveValue('#123456');
  });
}
