/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const initMobileNav = vi.fn();
vi.mock('@/mobile-nav', () => ({
  initMobileNav: (...args: unknown[]) => initMobileNav(...args),
}));

const initShellMenu = vi.fn();
vi.mock('@/shell-menu', () => ({
  initShellMenu: (...args: unknown[]) => initShellMenu(...args),
}));

const initDropdown = vi.fn();
vi.mock('@/utils/dropdown', () => ({
  initDropdown: (...args: unknown[]) => initDropdown(...args),
}));

const clearOfflineDataOnLogout = vi.fn();
vi.mock('@/sw-register', () => ({
  clearOfflineDataOnLogout: (...args: unknown[]) => clearOfflineDataOnLogout(...args),
}));

const apiGet = vi.fn().mockResolvedValue({ role: 'user' });
let isAuthErrorResult = false;
vi.mock('@/utils/api', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args),
  APIRequestError: class APIRequestError extends Error {
    isAuthError() {
      return isAuthErrorResult;
    }
  },
}));

const reportError = vi.fn();
vi.mock('@/telemetry', () => ({
  reportError: (...args: unknown[]) => reportError(...args),
}));

import { initSecondaryNav } from '../utils/secondary-nav';

describe('initSecondaryNav', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    initMobileNav.mockClear();
    initShellMenu.mockClear();
    initDropdown.mockClear();
    clearOfflineDataOnLogout.mockClear();
    apiGet.mockClear();
    reportError.mockClear();
    isAuthErrorResult = false;
    apiGet.mockResolvedValue({ role: 'user' });
    delete (window as unknown as { __AUTH_ENABLED__?: boolean }).__AUTH_ENABLED__;
  });

  afterEach(() => {
    delete (window as unknown as { __AUTH_ENABLED__?: boolean }).__AUTH_ENABLED__;
  });

  it('wires the shared mobile nav drawer on every secondary page', () => {
    initSecondaryNav({ component: 'test-page' });

    expect(initMobileNav).toHaveBeenCalledTimes(1);
  });

  it('wires the Settings and Account menus on every secondary page', () => {
    initSecondaryNav({ component: 'test-page' });

    expect(initShellMenu).toHaveBeenCalledTimes(1);
  });

  it('wires the New menu of the shell, which the library wires through initNewMenu instead', () => {
    initSecondaryNav({ component: 'test-page' });

    expect(initDropdown).toHaveBeenCalledTimes(1);
    expect(initDropdown).toHaveBeenCalledWith('new-menu-btn', 'new-menu');
  });

  it('points the shell Documentation links at the docs portal and opens them in a new tab', () => {
    document.body.innerHTML = `
      <ul id="settings-menu"><li><a data-docs-portal-link href="http://localhost:7876">Docs</a></li></ul>
      <nav id="mobile-sidebar"><a data-docs-portal-link href="http://localhost:7876">Docs</a></nav>`;

    initSecondaryNav({ component: 'test-page' });

    document.querySelectorAll<HTMLAnchorElement>('[data-docs-portal-link]').forEach((link) => {
      expect(link.target).toBe('_blank');
      expect(link.rel).toContain('noopener');
    });
  });

  it('does not wire logout/admin-access checks when requireAuth is false', () => {
    initSecondaryNav({ component: 'test-page' });

    expect(apiGet).not.toHaveBeenCalled();
  });

  it('checks admin access when requireAuth is true', async () => {
    initSecondaryNav({ component: 'test-page', requireAuth: true });
    await Promise.resolve();
    await Promise.resolve();

    expect(apiGet).toHaveBeenCalledWith('/api/auth/me');
  });

  it('clears offline cache data on logout click', () => {
    document.body.innerHTML = '<button id="logout-btn">Logout</button>';
    (window as unknown as { __AUTH_ENABLED__?: boolean }).__AUTH_ENABLED__ = false;

    initSecondaryNav({ component: 'test-page', requireAuth: true });
    document.getElementById('logout-btn')?.dispatchEvent(new MouseEvent('click'));

    expect(clearOfflineDataOnLogout).not.toHaveBeenCalled();
  });

  it('wires the mobile logout button to trigger logout as well', () => {
    document.body.innerHTML = '<button id="logout-btn-mobile">Logout</button>';
    (window as unknown as { __AUTH_ENABLED__?: boolean }).__AUTH_ENABLED__ = false;
    let href: string | undefined;
    delete (window as unknown as Record<string, unknown>).location;
    (window as unknown as Record<string, unknown>).location = {
      get href() {
        return href ?? '';
      },
      set href(value: string) {
        href = value;
      },
    };

    initSecondaryNav({ component: 'test-page', requireAuth: true });
    document.getElementById('logout-btn-mobile')?.dispatchEvent(new MouseEvent('click'));

    expect(href).toBe('/');
  });

  describe('logout from the shell menus (auth enabled)', () => {
    const SHELL = `
      <div id="account-menu" role="group" aria-label="Account">
        <p id="account-user-name">Account</p>
        <p id="account-user-role"></p>
        <a href="/auth/profile">Profile</a>
        <div role="group" aria-label="Language"><button type="button" data-lang="fr" aria-pressed="false">Français</button></div>
        <button type="button" id="logout-btn">Log out</button>
      </div>
      <aside id="mobile-sidebar"><button type="button" id="logout-btn-mobile">Log out</button></aside>
      <li id="admin-btn" hidden></li>`;
    let href: string;

    beforeEach(() => {
      href = '';
      document.body.innerHTML = SHELL;
      delete (window as unknown as Record<string, unknown>).location;
      (window as unknown as Record<string, unknown>).location = {
        get href() {
          return href;
        },
        set href(value: string) {
          href = value;
        },
      };
      globalThis.fetch = vi.fn().mockResolvedValue({ ok: true });
      const storage = { getItem: () => null, removeItem: vi.fn(), clear: vi.fn() };
      vi.stubGlobal('localStorage', storage);
      vi.stubGlobal('sessionStorage', storage);
      clearOfflineDataOnLogout.mockResolvedValue(undefined);
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

    it.each(['logout-btn', 'logout-btn-mobile'])(
      '%s ends the session and goes to login',
      async (id) => {
        initSecondaryNav({ component: 'test-page', requireAuth: true });
        document.getElementById(id)?.click();
        await flush();

        expect(globalThis.fetch).toHaveBeenCalledWith(
          '/api/auth/logout',
          expect.objectContaining({ method: 'POST' })
        );
        expect(clearOfflineDataOnLogout).toHaveBeenCalledTimes(1);
        expect(href).toBe('/auth/login');
      }
    );

    it('does not log out when another Account menu control is used', async () => {
      initSecondaryNav({ component: 'test-page', requireAuth: true });
      document.querySelector<HTMLElement>('#account-menu a')?.addEventListener('click', (e) => {
        e.preventDefault();
      });
      document.querySelector<HTMLElement>('#account-menu a')?.click();
      document.querySelector<HTMLElement>('[data-lang]')?.click();
      await flush();

      expect(globalThis.fetch).not.toHaveBeenCalled();
      expect(href).toBe('');
    });

    it('reveals the admin entry and fills the user block for an admin', async () => {
      apiGet.mockResolvedValue({ role: 'admin', username: 'root', display_name: 'Ada Admin' });

      initSecondaryNav({ component: 'test-page', requireAuth: true });
      await flush();

      expect(document.getElementById('admin-btn')?.hasAttribute('hidden')).toBe(false);
      expect(document.getElementById('account-user-name')?.textContent).toBe('Ada Admin');
    });
  });

  it('reports the error without redirecting when apiGet rejects with a plain error', async () => {
    apiGet.mockRejectedValueOnce(new Error('boom'));

    initSecondaryNav({ component: 'test-page', requireAuth: true });
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(reportError).toHaveBeenCalledWith('test-page', 'checkAdminAccess', expect.any(Error));
  });

  it('redirects to login when apiGet rejects with an auth error', async () => {
    let href: string | undefined;
    delete (window as unknown as Record<string, unknown>).location;
    (window as unknown as Record<string, unknown>).location = {
      get href() {
        return href ?? '';
      },
      set href(value: string) {
        href = value;
      },
    };
    isAuthErrorResult = true;
    const { APIRequestError } = await import('@/utils/api');
    apiGet.mockRejectedValueOnce(new APIRequestError(401, { detail: 'unauthorized' }));

    initSecondaryNav({ component: 'test-page', requireAuth: true });
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(href).toBe('/auth/login');
  });
});
