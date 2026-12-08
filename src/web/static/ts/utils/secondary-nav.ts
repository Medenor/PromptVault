/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

/**
 * Shared app-shell chrome for secondary pages (auth, backup, import/export,
 * manage tags/categories, profile). Wires the hamburger drawer, the Settings,
 * Account and New menus, language buttons, Documentation links, logout, and
 * admin-link visibility so this isn't reimplemented per page. The library (app/index.ts) wires the same pieces
 * itself (including the New menu through `initNewMenu`) and does not use this
 * module.
 */

import { initMobileNav } from '@/mobile-nav';
import { initShellMenu } from '@/shell-menu';
import { initDropdown } from '@/utils/dropdown';
import { initializeDocsPortalLinks } from '@/utils/docs-portal';
import { APIRequestError } from '@/utils/api';
import { reportError } from '@/telemetry';
import { logout, hideAuthOnlyElements, fetchRoleAndRevealAdmin } from '@/utils/auth-nav';
import { loginUrl } from './return-path';

export interface SecondaryNavOptions {
  /** Component name passed to reportError for telemetry. */
  component: string;
  /** Wire #logout-btn/#logout-btn-mobile and admin-link visibility. Default false. */
  requireAuth?: boolean;
}

async function checkAdminAccess(component: string): Promise<void> {
  if (window.__AUTH_ENABLED__ === false) {
    hideAuthOnlyElements();
    return;
  }

  try {
    await fetchRoleAndRevealAdmin();
  } catch (error) {
    reportError(component, 'checkAdminAccess', error);
    if (error instanceof APIRequestError && error.isAuthError()) {
      window.location.href = loginUrl();
    }
  }
}

/**
 * Wires up the app shell for a secondary page: the mobile drawer, the Settings
 * and Account menus (with the language buttons and the offline guard for
 * online-only links), the Documentation links, the New menu, and (when requireAuth) logout + admin-link visibility.
 */
export function initSecondaryNav(options: SecondaryNavOptions): void {
  const { component, requireAuth = false } = options;

  initMobileNav();
  initShellMenu();
  initializeDocsPortalLinks();
  // The New menu is in the shell on every page; the library wires it through initNewMenu instead.
  initDropdown('new-menu-btn', 'new-menu');

  if (!requireAuth) {
    return;
  }

  document.getElementById('logout-btn')?.addEventListener('click', () => {
    void logout(component);
  });
  document.getElementById('logout-btn-mobile')?.addEventListener('click', () => {
    void logout(component);
  });

  void checkAdminAccess(component);
}
