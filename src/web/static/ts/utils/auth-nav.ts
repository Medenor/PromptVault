/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

/**
 * Shared auth/nav-chrome logic used by both the homepage (app.ts) and the
 * secondary-page nav helper (utils/secondary-nav.ts): logging out, hiding
 * auth-only UI elements, and revealing the admin link for admin users.
 * Extracted so the logout contract, auth-only element list, and
 * admin-visibility check can't silently diverge between the two call sites.
 */

import { apiGet } from '@/utils/api';
import { clearOfflineDataOnLogout } from '@/sw-register';
import { reportError } from '@/telemetry';
import { tUnsafe } from '@/utils/i18n';

/**
 * Log the current user out: revokes the refresh token server-side (best
 * effort), clears local/session storage and cached offline data, then
 * redirects to the login page. In anonymous mode (AUTH_ENABLED=false) there
 * is no session to revoke, so this just navigates home.
 */
export async function logout(component: string): Promise<void> {
  if (window.__AUTH_ENABLED__ === false) {
    window.location.href = '/';
    return;
  }

  try {
    const refreshToken =
      localStorage.getItem('refresh_token') || sessionStorage.getItem('refresh_token');

    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
      },
      body: refreshToken ? JSON.stringify({ refresh_token: refreshToken }) : '{}',
    });
  } catch (error) {
    reportError(component, 'logout-error', error, {}, 'warning');
  } finally {
    // Clear cached prompt API responses so a different user signing in on
    // this device afterward can't see this user's data. Awaited (with an
    // internal timeout fallback) so navigation doesn't race the cache clear.
    await clearOfflineDataOnLogout();

    // Always clear storage and redirect
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('user');
    sessionStorage.clear();

    window.location.href = '/auth/login';
  }
}

/** Ids of auth-only elements: the shell's log-out buttons. */
const AUTH_ONLY_IDS = ['logout-btn', 'logout-btn-mobile'];

/**
 * Hide elements that only make sense when authentication is enabled
 * (log-out buttons, the Profile and Shared with me entries of the app shell,
 * and the user block).
 *
 * The app shell macro already leaves these out when `auth_enabled` is false;
 * this is the client-side safety net for anonymous mode
 * (`window.__AUTH_ENABLED__ === false`). Shell entries are matched by
 * `[data-auth-only]` or by their destination (`/auth/profile`, `/shared`), and
 * the surrounding `<li>` is hidden with them so no empty row remains.
 */
export function hideAuthOnlyElements(): void {
  AUTH_ONLY_IDS.forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.style.display = 'none';
    }
  });

  const entries = document.querySelectorAll<HTMLElement>(
    '[data-auth-only], a[href="/auth/profile"], a[href="/shared"]'
  );
  entries.forEach((el) => {
    const row = el.closest('li') ?? el;
    row.style.display = 'none';
  });
}

/**
 * Reveal the admin-only entries (Settings menu and drawer) when the given
 * role is 'admin'. The shell renders them as `<li id="admin-btn" hidden>` and
 * `<li id="admin-btn-mobile" hidden>`, so the `hidden` attribute is removed;
 * the inline `display` is cleared too for legacy markup that used it. This is
 * a convenience only: the server still enforces admin access on `/admin/*`.
 * Pages may render only one of the two entries; each lookup tolerates a
 * missing element.
 */
export function revealAdminButtons(role: string | undefined): void {
  if (role !== 'admin') {
    return;
  }
  const entries = new Set<HTMLElement>(
    document.querySelectorAll<HTMLElement>('#admin-btn, #admin-btn-mobile, [data-admin-only]')
  );
  entries.forEach((el) => {
    el.removeAttribute('hidden');
    el.style.display = '';
  });
}

/**
 * Reveal the tag and category management entries for editors and admins. The
 * shell renders them `hidden` when authentication is enabled. A convenience
 * only: the server enforces access to the pages and their API.
 */
export function revealEditorEntries(role: string | undefined): void {
  if (role !== 'admin' && role !== 'editor') {
    return;
  }
  document.querySelectorAll<HTMLElement>('[data-editor-only]').forEach((el) => {
    el.removeAttribute('hidden');
  });
}

/** Locale keys for the roles shown under the user name in the Account menu. */
const ROLE_LABEL_KEYS: Record<string, string> = {
  admin: 'admin.users.roleAdmin',
  editor: 'admin.users.roleEditor',
  user: 'admin.users.roleUser',
  viewer: 'admin.users.roleViewer',
};

/** The part of the `/api/auth/me` response that the shell uses. */
export interface AccountInfo {
  role?: string;
  username?: string;
  display_name?: string | null;
}

/**
 * Fill the user block of the Account menu (`#account-user-name`,
 * `#account-user-role`) with the signed-in user. Both are placeholders in the
 * shell macro and are written with `textContent` only. The name drops its
 * placeholder `data-i18n` so a language change does not overwrite it; the role
 * keeps a locale key so it follows the language. Missing elements (anonymous
 * mode) and missing data are ignored.
 */
export function fillAccountBlock(account: AccountInfo): void {
  const name = account.display_name || account.username;
  const nameEl = document.getElementById('account-user-name');
  if (nameEl && name) {
    nameEl.removeAttribute('data-i18n');
    nameEl.textContent = name;
  }

  const roleKey = account.role ? ROLE_LABEL_KEYS[account.role] : undefined;
  const roleEl = document.getElementById('account-user-role');
  if (roleEl && roleKey) {
    roleEl.setAttribute('data-i18n', roleKey);
    roleEl.textContent = tUnsafe(roleKey);
  }
}

/**
 * Fetch the current user, fill the Account menu's user block and reveal
 * admin-only nav buttons if they are an admin. Callers handle fetch failures
 * (e.g. reporting them and deciding how to react to auth errors, such as
 * redirecting to login).
 */
export async function fetchRoleAndRevealAdmin(): Promise<AccountInfo> {
  const data = await apiGet<AccountInfo>('/api/auth/me');
  revealAdminButtons(data.role);
  revealEditorEntries(data.role);
  fillAccountBlock(data);
  return data;
}
