/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

const storageKey = 'promptvault.appOrigin';

function getAppOrigin(): string | undefined {
  const pageUrl = new URL(window.location.href);
  const openedFromApp = pageUrl.searchParams.get('fromPromptVault') === '1';
  let source = openedFromApp ? document.referrer : '';
  try {
    if (!openedFromApp) {
      source = sessionStorage.getItem(storageKey) ?? '';
    }
  } catch {
    // The referrer still works on the entry page when tab storage is unavailable.
  }

  const url = URL.canParse(source) ? new URL(source) : undefined;
  const origin =
    url && ['http:', 'https:'].includes(url.protocol) && url.origin !== window.location.origin
      ? url.origin
      : undefined;

  if (openedFromApp) {
    pageUrl.searchParams.delete('fromPromptVault');
    window.history.replaceState(window.history.state, '', pageUrl);
    try {
      if (origin) {
        sessionStorage.setItem(storageKey, origin);
      } else {
        sessionStorage.removeItem(storageKey);
      }
    } catch {
      // Tab storage is optional.
    }
  }
  return origin;
}

if (typeof window !== 'undefined') {
  const appOrigin = getAppOrigin();
  if (appOrigin) {
    const updateLinks = () => {
      document.querySelectorAll<HTMLAnchorElement>('a.promptvault-return-link').forEach((link) => {
        link.href = appOrigin;
      });
    };
    // The theme renders navbar items again when opening the mobile menu.
    new MutationObserver(updateLinks).observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
    updateLinks();
  }
}
