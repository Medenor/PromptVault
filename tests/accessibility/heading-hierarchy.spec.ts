// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { test, expect } from '@playwright/test';
import { validateHeadingHierarchy } from './utils/aria.js';

test('heading hierarchy checks exposed headings in document order', async ({ page }) => {
  await page.setContent(`
    <aside inert><h2>Closed drawer</h2></aside>
    <div hidden><h3>Closed dialog</h3></div>
    <h1>Page</h1><h2>Section</h2><h3>Subsection</h3>
  `);
  const result = await validateHeadingHierarchy(page);
  expect(result.headings.map((heading) => heading.text)).toEqual(['Page', 'Section', 'Subsection']);
  expect(result.validHierarchy).toBe(true);
});

test('heading hierarchy reports an exposed skipped level', async ({ page }) => {
  await page.setContent('<h1>Page</h1><h3>Skipped</h3>');
  const result = await validateHeadingHierarchy(page);
  expect(result.validHierarchy).toBe(false);
  expect(result.issues).toEqual(['Heading hierarchy skip: H1 to H3 at "Skipped"']);
});
