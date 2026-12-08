// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { authenticatedAdminTest as test, navigateToProtectedRoute } from '../fixtures/auth.js';

test.skip('@diagnostic-a11y Visual verification of landmark rendering', async ({
  authenticatedPage: page,
}, testInfo) => {
  await navigateToProtectedRoute(page, '/admin/users');
  await page.screenshot({ path: testInfo.outputPath('admin-users.png') });

  const landmarks = await page.evaluate(() => ({
    banner: !!document.querySelector('[role="banner"], header:not(header *)'),
    main: !!document.querySelector('[role="main"], main'),
    footer: !!document.querySelector('[role="contentinfo"], footer:not(footer *)'),
  }));
  console.log('Landmarks check result:', landmarks);
});
