/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

/**
 * App shell menus (spec 012): wires the Settings and Account disclosure menus
 * and the offline guard for links that lead to online-only pages.
 *
 * Markup contract: `specs/012-app-shell-navigation/contracts/shell-markup.md`.
 * Trigger and menu ids are defined once in `SHELL_MENUS` below and must match
 * the `app_shell.html` macro.
 */

import { initDropdown } from '@/utils/dropdown';

/** Trigger and menu ids of the shell disclosure menus. */
export const SHELL_MENUS = [
  { triggerId: 'settings-menu-btn', menuId: 'settings-menu' },
  { triggerId: 'account-menu-btn', menuId: 'account-menu' },
] as const;

const ONLINE_ONLY_LINK_SELECTOR = 'a[data-requires-online]';

let onlineNavHandlerInstalled = false;

/** True for form fields and editable regions (same rule as global-shortcuts). */
export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return (
    !!el &&
    (el.tagName === 'INPUT' ||
      el.tagName === 'TEXTAREA' ||
      el.tagName === 'SELECT' ||
      el.isContentEditable === true)
  );
}

function handleOnlineOnlyClick(event: MouseEvent): void {
  if (navigator.onLine) {
    return;
  }
  const target = event.target as Element | null;
  const link = target?.closest?.(ONLINE_ONLY_LINK_SELECTOR) as HTMLAnchorElement | null;
  if (!link) {
    return;
  }
  const href = link.getAttribute('href');
  if (!href || !window.__requireOnlineNav) {
    return;
  }
  event.preventDefault();
  window.__requireOnlineNav(href);
}

/**
 * Initialise the Settings and Account menus and install one delegated click
 * handler for `a[data-requires-online]`. Offline, the click is intercepted and
 * handed to `window.__requireOnlineNav`; online, the browser navigates natively
 * (new tab and middle click keep working). Safe to call more than once.
 */
export function initShellMenu(): void {
  for (const { triggerId, menuId } of SHELL_MENUS) {
    initDropdown(triggerId, menuId, { ignoreKeyTarget: isTypingTarget });
  }

  if (!onlineNavHandlerInstalled) {
    document.addEventListener('click', handleOnlineOnlyClick);
    onlineNavHandlerInstalled = true;
  }
}
