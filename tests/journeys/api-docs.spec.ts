// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, test } from '@playwright/test';

for (const path of ['/docs', '/redoc']) {
  test(`${path} renders the OpenAPI schema using local assets`, async ({ page, baseURL }) => {
    const origin = new URL(baseURL!).origin;
    const externalRequests: string[] = [];
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      externalRequests.push(url.href);
      return route.abort();
    });

    const schema = page.waitForResponse((response) => response.url() === `${origin}/openapi.json`);
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    expect((await schema).status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1, name: /PromptVault API/ })).toBeVisible();
    const operation = path === '/docs' ? /^POST \/api\/auth\/register(?: |$)/ : /^get \/health$/;
    await expect(page.getByRole('button', { name: operation })).toBeVisible();
    expect(externalRequests).toEqual([]);
  });
}
