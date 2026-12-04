/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

/**
 * Desktop header dropdowns: "New" (New prompt / Import skill) and "More"
 * (Import/Export, Backup, Documentation; shown only between md and xl) keep
 * the header on a single line.
 *
 * The menu items keep their own ids (#new-prompt-btn, #import-skill-btn) and
 * click handlers; open/close and keyboard behaviour live in `utils/dropdown.ts`.
 */

import { initDropdown } from '@/utils/dropdown';

export function initNewMenu(): void {
  initDropdown('new-menu-btn', 'new-menu');
  initDropdown('more-menu-btn', 'more-menu');
}
