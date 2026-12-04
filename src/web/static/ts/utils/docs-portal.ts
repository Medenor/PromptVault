/*
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

const LOCAL_DOCS_PORTAL_URL = 'http://localhost:7876';

export function getDocsPortalUrl(): string {
  return import.meta.env.VITE_DOCS_PORTAL_URL || LOCAL_DOCS_PORTAL_URL;
}

/**
 * Point every `[data-docs-portal-link]` (the shell's Documentation entries in
 * the Settings menu and the drawer) at the configured docs portal and open it
 * in a new tab, as its accessible name announces ("opens the documentation
 * site"). The site is a separate origin, so `noopener noreferrer` applies.
 */
export function initializeDocsPortalLinks(): void {
  document.querySelectorAll<HTMLAnchorElement>('[data-docs-portal-link]').forEach((link) => {
    link.href = getDocsPortalUrl();
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  });
}
