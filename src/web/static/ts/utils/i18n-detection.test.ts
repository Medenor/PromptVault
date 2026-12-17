/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

// Runs the real i18next, language detector and backend: the page declares
// <html lang="en">, so a regional browser language such as fr-FR must still win.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

async function detect(languages: string[]): Promise<string> {
  // A fresh module graph per case: i18next is a process-wide singleton.
  vi.resetModules();
  const { default: i18next } = await import('i18next');
  const { initI18n } = await import('@/utils/i18n');
  vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(languages);
  vi.spyOn(window.navigator, 'language', 'get').mockReturnValue(languages[0] ?? 'en');
  document.documentElement.lang = 'en';
  return new Promise((resolve) => {
    initI18n(() => resolve(i18next.language));
  });
}

describe('language detection', () => {
  beforeEach(() => {
    const store: Record<string, string> = {};
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store[key] ?? null,
      setItem: (key: string, value: string) => {
        store[key] = value;
      },
    });
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 200 }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    [['fr-FR'], 'fr'],
    [['es-MX', 'en-US'], 'es'],
    [['de'], 'de'],
    [['pt-BR'], 'en'],
  ])('maps browser languages %j to %s', async (languages, expected) => {
    expect(await detect(languages)).toBe(expected);
  });
});
