// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test } from '@playwright/test';

for (const [path, fields] of [
  ['/auth/login', ['password']],
  ['/auth/register', ['password', 'confirm-password']],
] as const) {
  for (const width of [375, 1280]) {
    test(`${path} password visibility targets remain usable at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path, { waitUntil: 'networkidle' });
      for (const field of fields) {
        const input = page.locator(`#${field}`);
        const toggle = page.locator(`#toggle-${field}`);
        const box = await toggle.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.width).toBeGreaterThanOrEqual(44);
        expect(box!.height).toBeGreaterThanOrEqual(44);
        const paddingRight = await input.evaluate((element) =>
          parseFloat(getComputedStyle(element).paddingRight)
        );
        expect(paddingRight).toBeGreaterThanOrEqual(box!.width);
        await expect(input).toHaveAttribute('type', 'password');
        await toggle.click();
        await expect(input).toHaveAttribute('type', 'text');
        await toggle.press('Enter');
        await expect(input).toHaveAttribute('type', 'password');
      }
    });
  }
}
