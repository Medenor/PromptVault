/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const apiGet = vi.fn().mockResolvedValue({ role: 'user' });
vi.mock('@/utils/api', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args),
}));

vi.mock('@/utils/i18n', () => ({
  tUnsafe: (key: string) => `tr:${key}`,
}));

const clearOfflineDataOnLogout = vi.fn().mockResolvedValue(undefined);
vi.mock('@/sw-register', () => ({
  clearOfflineDataOnLogout: (...args: unknown[]) => clearOfflineDataOnLogout(...args),
}));

const reportError = vi.fn();
vi.mock('@/telemetry', () => ({
  reportError: (...args: unknown[]) => reportError(...args),
}));

import {
  fetchRoleAndRevealAdmin,
  fillAccountBlock,
  hideAuthOnlyElements,
  logout,
  revealAdminButtons,
  revealEditorEntries,
} from '../utils/auth-nav';

function createStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

describe('logout', () => {
  beforeEach(() => {
    apiGet.mockClear();
    clearOfflineDataOnLogout.mockClear();
    reportError.mockClear();
    delete (window as unknown as { __AUTH_ENABLED__?: boolean }).__AUTH_ENABLED__;
    delete (window as unknown as Record<string, unknown>).location;
    (window as unknown as Record<string, unknown>).location = { href: '' };
    vi.stubGlobal('localStorage', createStorage());
    vi.stubGlobal('sessionStorage', createStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete (window as unknown as { __AUTH_ENABLED__?: boolean }).__AUTH_ENABLED__;
  });

  it('redirects immediately without calling fetch when auth is disabled (anonymous mode)', async () => {
    (window as unknown as { __AUTH_ENABLED__?: boolean }).__AUTH_ENABLED__ = false;
    globalThis.fetch = vi.fn();

    await logout('test-page');

    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(window.location.href).toBe('/');
  });

  it('clears storage, clears offline cache, and redirects to login on success', async () => {
    localStorage.setItem('access_token', 'a');
    localStorage.setItem('refresh_token', 'r');
    localStorage.setItem('user', 'u');
    sessionStorage.setItem('other', 'value');
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true });

    await logout('test-page');

    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/auth/logout',
      expect.objectContaining({ method: 'POST' })
    );
    expect(clearOfflineDataOnLogout).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('access_token')).toBeNull();
    expect(localStorage.getItem('refresh_token')).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();
    expect(sessionStorage.getItem('other')).toBeNull();
    expect(window.location.href).toBe('/auth/login');
  });

  it('sends the refresh token from localStorage in the request body when present', async () => {
    localStorage.setItem('refresh_token', 'stored-refresh-token');
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true });

    await logout('test-page');

    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0] as [
      string,
      { body: string },
    ];
    expect(JSON.parse(init.body)).toEqual({ refresh_token: 'stored-refresh-token' });
  });

  it('still clears storage, reports the error, and redirects when fetch rejects', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('network error'));

    await logout('test-page');

    expect(reportError).toHaveBeenCalledWith(
      'test-page',
      'logout-error',
      expect.any(Error),
      {},
      'warning'
    );
    expect(clearOfflineDataOnLogout).toHaveBeenCalledTimes(1);
    expect(window.location.href).toBe('/auth/login');
  });
});

describe('hideAuthOnlyElements', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('hides the shell log-out buttons when present', () => {
    document.body.innerHTML = `
      <div id="logout-btn"></div>
      <div id="logout-btn-mobile"></div>
    `;

    hideAuthOnlyElements();

    ['logout-btn', 'logout-btn-mobile'].forEach((id) => {
      expect(document.getElementById(id)?.style.display).toBe('none');
    });
  });

  it('does not throw when known elements are absent', () => {
    expect(() => hideAuthOnlyElements()).not.toThrow();
  });

  it('hides shell Profile and Shared with me rows (desktop menu, bar and drawer) with their list item', () => {
    document.body.innerHTML = `
      <ul>
        <li id="bar-shared"><a href="/shared">Shared with me</a></li>
        <li id="menu-profile"><a href="/auth/profile">Profile</a></li>
        <li id="drawer-profile"><a href="/auth/profile">Profile</a></li>
        <li id="categories"><a href="/manage-categories">Categories</a></li>
      </ul>
    `;

    hideAuthOnlyElements();

    expect(document.getElementById('bar-shared')?.style.display).toBe('none');
    expect(document.getElementById('menu-profile')?.style.display).toBe('none');
    expect(document.getElementById('drawer-profile')?.style.display).toBe('none');
    expect(document.getElementById('categories')?.style.display).toBe('');
  });

  it('hides an element marked data-auth-only, using the element itself when it is not in a list', () => {
    document.body.innerHTML = '<div id="user-block" data-auth-only></div>';

    hideAuthOnlyElements();

    expect(document.getElementById('user-block')?.style.display).toBe('none');
  });
});

describe('revealEditorEntries', () => {
  const entry = () => document.querySelector<HTMLElement>('[data-editor-only]')!;

  beforeEach(() => {
    document.body.innerHTML =
      '<ul><li data-editor-only hidden><a href="/manage-tags">Tags</a></li></ul>';
  });

  it.each(['admin', 'editor'])('reveals management entries for %s', (role) => {
    revealEditorEntries(role);

    expect(entry().hasAttribute('hidden')).toBe(false);
  });

  it.each(['viewer', 'user', undefined])('keeps them hidden for %s', (role) => {
    revealEditorEntries(role);

    expect(entry().hasAttribute('hidden')).toBe(true);
  });
});

describe('revealAdminButtons', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <ul>
        <li id="admin-btn" data-admin-only hidden><a href="/admin/users">Admin</a></li>
        <li id="admin-btn-mobile" data-admin-only hidden><a href="/admin/users">Admin</a></li>
      </ul>
    `;
  });

  it('does nothing when role is not admin', () => {
    revealAdminButtons('user');

    expect(document.getElementById('admin-btn')?.hasAttribute('hidden')).toBe(true);
    expect(document.getElementById('admin-btn-mobile')?.hasAttribute('hidden')).toBe(true);
  });

  it('does nothing when role is undefined', () => {
    revealAdminButtons(undefined);

    expect(document.getElementById('admin-btn')?.hasAttribute('hidden')).toBe(true);
  });

  it('removes the hidden attribute from the desktop and drawer admin entries when role is admin', () => {
    revealAdminButtons('admin');

    expect(document.getElementById('admin-btn')?.hasAttribute('hidden')).toBe(false);
    expect(document.getElementById('admin-btn-mobile')?.hasAttribute('hidden')).toBe(false);
  });

  it('reveals only the drawer entry when the desktop entry is absent', () => {
    document.body.innerHTML = '<ul><li id="admin-btn-mobile" data-admin-only hidden></li></ul>';

    expect(() => revealAdminButtons('admin')).not.toThrow();
    expect(document.getElementById('admin-btn-mobile')?.hasAttribute('hidden')).toBe(false);
  });

  it('also clears an inline display:none left by legacy markup', () => {
    document.body.innerHTML = '<div id="admin-btn" style="display:none"></div>';

    revealAdminButtons('admin');

    expect(document.getElementById('admin-btn')?.style.display).toBe('');
  });
});

describe('fetchRoleAndRevealAdmin', () => {
  beforeEach(() => {
    document.body.innerHTML = '<ul><li id="admin-btn" data-admin-only hidden></li></ul>';
    apiGet.mockClear();
  });

  it('fetches the current role and reveals admin buttons when admin', async () => {
    apiGet.mockResolvedValueOnce({ role: 'admin' });

    const result = await fetchRoleAndRevealAdmin();

    expect(apiGet).toHaveBeenCalledWith('/api/auth/me');
    expect(result).toEqual({ role: 'admin' });
    expect(document.getElementById('admin-btn')?.hasAttribute('hidden')).toBe(false);
  });

  it('leaves admin buttons hidden for a non-admin role', async () => {
    apiGet.mockResolvedValueOnce({ role: 'user' });

    await fetchRoleAndRevealAdmin();

    expect(document.getElementById('admin-btn')?.hasAttribute('hidden')).toBe(true);
  });
});

describe('fillAccountBlock', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <p id="account-user-name" data-i18n="nav.account">Account</p>
      <p id="account-user-role"></p>`;
  });

  const name = (): HTMLElement => document.getElementById('account-user-name') as HTMLElement;
  const role = (): HTMLElement => document.getElementById('account-user-role') as HTMLElement;

  it('shows the display name and a translated role', () => {
    fillAccountBlock({ role: 'admin', username: 'root', display_name: 'Ada' });

    expect(name().textContent).toBe('Ada');
    expect(role().textContent).toBe('tr:admin.users.roleAdmin');
    expect(role().getAttribute('data-i18n')).toBe('admin.users.roleAdmin');
  });

  it.each([
    ['viewer', 'admin.users.roleViewer'],
    ['editor', 'admin.users.roleEditor'],
  ])('shows a translated role line for the %s role', (roleName, key) => {
    fillAccountBlock({ role: roleName, username: 'sam' });

    expect(role().textContent).toBe(`tr:${key}`);
    expect(role().getAttribute('data-i18n')).toBe(key);
  });

  it('falls back to the username and stops the placeholder key from overwriting it', () => {
    fillAccountBlock({ role: 'user', username: 'sam', display_name: null });

    expect(name().textContent).toBe('sam');
    expect(name().hasAttribute('data-i18n')).toBe(false);
    expect(role().textContent).toBe('tr:admin.users.roleUser');
  });

  it('writes user-controlled names as text, never markup', () => {
    fillAccountBlock({ username: '<img src=x onerror=alert(1)>' });

    expect(name().textContent).toBe('<img src=x onerror=alert(1)>');
    expect(name().querySelector('img')).toBeNull();
  });

  it('keeps the placeholder when the data is missing and tolerates absent elements', () => {
    fillAccountBlock({ role: 'unknown-role' });
    expect(name().textContent).toBe('Account');
    expect(role().textContent).toBe('');

    document.body.innerHTML = '';
    expect(() => fillAccountBlock({ username: 'x', role: 'admin' })).not.toThrow();
  });

  it('is applied by fetchRoleAndRevealAdmin', async () => {
    apiGet.mockResolvedValueOnce({ role: 'user', username: 'sam' });

    await fetchRoleAndRevealAdmin();

    expect(name().textContent).toBe('sam');
  });
});
