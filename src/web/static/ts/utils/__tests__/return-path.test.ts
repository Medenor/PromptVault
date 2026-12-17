/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isSafeReturnPath, loginUrl, returnPathFromSearch, safeReturnPath } from '../return-path';

const cases = JSON.parse(readFileSync('tests/fixtures/return_paths.json', 'utf8')) as {
  valid: string[];
  invalid: string[];
};

describe('safeReturnPath', () => {
  it.each(cases.valid)('accepts %j', (path) => {
    expect(isSafeReturnPath(path)).toBe(true);
    expect(safeReturnPath(path)).toBe(path);
  });

  it.each(cases.invalid)('rejects %j', (path) => {
    expect(isSafeReturnPath(path)).toBe(false);
    expect(safeReturnPath(path)).toBe('/');
  });

  it('falls back when there is no value', () => {
    expect(safeReturnPath(null)).toBe('/');
  });
});

describe('returnPathFromSearch', () => {
  it('decodes the query value once', () => {
    expect(returnPathFromSearch('?next=%2Fprompts%2F3')).toBe('/prompts/3');
    expect(returnPathFromSearch('?next=%252Fprompts%252F3')).toBe('/');
    expect(returnPathFromSearch('?next=%2F%2Fevil.example')).toBe('/');
    expect(returnPathFromSearch('')).toBe('/');
  });
});

describe('loginUrl', () => {
  it('carries a library path as next', () => {
    expect(loginUrl('/favorites/prompts/12')).toBe('/auth/login?next=%2Ffavorites%2Fprompts%2F12');
    expect(loginUrl('/skills')).toBe('/auth/login?next=%2Fskills');
  });

  it('adds nothing for the root or a page outside the allow-list', () => {
    expect(loginUrl('/')).toBe('/auth/login');
    expect(loginUrl('/api/admin/users')).toBe('/auth/login');
  });

  it('defaults to the current path', () => {
    window.history.replaceState(null, '', '/prompts/5');
    expect(loginUrl()).toBe('/auth/login?next=%2Fprompts%2F5');
    window.history.replaceState(null, '', '/');
  });
});
