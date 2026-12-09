// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { test, expect } from '@playwright/test';
import { verifyFocusIndicators } from './utils/keyboard.js';

test('focus indicators are checked on each actual control with shared classes', async ({
  page,
}) => {
  await page.setContent(`
    <style>
      button { outline: none; }
      button.good:focus { outline: 2px solid blue; }
    </style>
    <div class="shared">Not a control</div>
    <button class="shared good">Has indicator</button>
    <button class="shared">No indicator</button>
  `);
  const result = await verifyFocusIndicators(page);
  expect(result.elementsWithFocus).toBe(1);
  expect(result.elementsWithoutFocus).toBe(1);
});

test('closed inert controls are excluded from focus checks', async ({ page }) => {
  await page.setContent(`
    <style>button:focus { outline: 2px solid blue; }</style>
    <aside inert><button>Closed drawer</button></aside>
    <button style="display: none">Hidden action</button>
    <button>Available action</button>
  `);
  const result = await verifyFocusIndicators(page);
  expect(result.elementsWithFocus).toBe(1);
  expect(result.elementsWithoutFocus).toBe(0);
});
