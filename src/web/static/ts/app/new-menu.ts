/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

/**
 * The app shell's "New" dropdown (New prompt / Import skill), shown at every width.
 *
 * The menu items keep their own ids (#new-prompt-btn, #import-skill-btn) and
 * click handlers; open/close and keyboard behaviour live in `utils/dropdown.ts`.
 * The Settings and Account menus are wired by `shell-menu.ts`.
 */

import { initDropdown } from '@/utils/dropdown';

export function initNewMenu(): void {
  initDropdown('new-menu-btn', 'new-menu');
}

/** Ids of every control that starts the skill import on the current page. */
const IMPORT_SKILL_TRIGGER_IDS = ['import-skill-btn', 'empty-state-import-skill-link'];

/**
 * Run `handler` from the New menu's Import skill item and from the empty
 * Skills state's button. Both act on the current page, so neither navigates
 * (a `/?new=skill` link would fail offline).
 */
export function bindImportSkillTriggers(handler: () => void): void {
  for (const id of IMPORT_SKILL_TRIGGER_IDS) {
    document.getElementById(id)?.addEventListener('click', handler);
  }
}
