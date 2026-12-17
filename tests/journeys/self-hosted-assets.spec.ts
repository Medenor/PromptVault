// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { expect, type BrowserContext, type Page } from '@playwright/test';
import { test } from '../e2e/fixtures/auth';

const baseURL = process.env.ACCESSIBILITY_BASE_URL ?? 'http://127.0.0.1:8003';

/** Abort every request that leaves the app's own origin and record it. */
async function blockThirdParty(context: BrowserContext): Promise<string[]> {
  const blocked: string[] = [];
  const own = new URL(baseURL).origin;
  await context.route(
    (url) => !['data:', 'blob:', 'about:'].includes(url.protocol) && url.origin !== own,
    (route) => {
      blocked.push(route.request().url());
      return route.abort();
    }
  );
  return blocked;
}

async function outfitLoaded(page: Page): Promise<boolean> {
  return page.evaluate(async () => {
    await document.fonts.ready;
    const faces = [...document.fonts].filter(
      (face) => face.family.replaceAll('"', '') === 'Outfit'
    );
    return faces.length > 0 && faces.some((face) => face.status === 'loaded');
  });
}

const SIGNED_OUT_PAGES = ['/auth/login', '/auth/register', '/auth/forgot-password'];

for (const path of SIGNED_OUT_PAGES) {
  test(`${path} translates and loads Outfit with third parties blocked`, async ({ browser }) => {
    const context = await browser.newContext({
      baseURL,
      storageState: { cookies: [], origins: [] },
    });
    try {
      const blocked = await blockThirdParty(context);
      const page = await context.newPage();
      await page.goto(path, { waitUntil: 'networkidle' });
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await page.locator('.language-selector').first().selectOption('fr');
      await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
      await expect(page.locator('.skip-link')).toHaveText('Aller au contenu principal');
      expect(await outfitLoaded(page)).toBe(true);
      expect(blocked).toEqual([]);
    } finally {
      await context.close();
    }
  });
}

test('a browser set to a regional French locale opens the login page in French', async ({
  browser,
}) => {
  const context = await browser.newContext({
    baseURL,
    locale: 'fr-FR',
    storageState: { cookies: [], origins: [] },
  });
  try {
    const blocked = await blockThirdParty(context);
    const page = await context.newPage();
    await page.goto('/auth/login', { waitUntil: 'networkidle' });
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await expect(page.locator('.skip-link')).toHaveText('Aller au contenu principal');
    expect(blocked).toEqual([]);
  } finally {
    await context.close();
  }
});

for (const path of ['/', '/organize', '/auth/profile']) {
  test(`${path} switches language and loads Outfit with third parties blocked`, async ({
    page,
  }) => {
    const blocked = await blockThirdParty(page.context());
    await page.goto(path, { waitUntil: 'networkidle' });
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    expect(await outfitLoaded(page)).toBe(true);

    await page.locator('#account-menu-btn').click();
    await page.locator('#account-menu .language-option[data-lang="fr"]').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await expect(page.locator('.skip-link')).toHaveText('Aller au contenu principal');

    expect(blocked).toEqual([]);
  });
}
