/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('uses the injected build ID for both service worker caches', () => {
  const worker = readFileSync('src/web/static/ts/sw.ts', 'utf8');

  expect(worker).not.toMatch(/\bCACHE_VERSION\b/);
  expect(worker).toContain('promptvault-static-${__BUILD_ID__}');
  expect(worker).toContain('promptvault-api-${__BUILD_ID__}');
});
