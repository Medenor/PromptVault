/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

/**
 * Shared disclosure/dropdown behaviour for header menus (New, More, Settings,
 * Account). A trigger button reveals a menu of links or buttons; this module
 * only manages open/close state, `aria-expanded` and keyboard handling. The
 * menu items keep their own ids and click handlers.
 */

/** Items that take part in arrow-key navigation inside a menu. */
export const DROPDOWN_ITEM_SELECTOR = '[role="menuitem"], a[href], button';

export interface DropdownOptions {
  /**
   * Return true for key events that must be ignored (for example when the
   * event target is a text field). Applies to the trigger and the menu.
   */
  ignoreKeyTarget?: (target: EventTarget | null) => boolean;
}

/**
 * Wire a trigger button and a menu element together.
 *
 * Does nothing when either element is missing. Behaviour: click toggles;
 * Enter, Space and ArrowDown open on the first item; ArrowUp opens on the last;
 * arrows wrap; Home and End jump; Escape closes and returns focus to the
 * trigger; Tab closes without trapping focus; clicking an item or outside
 * closes (an item that does not navigate returns focus to the trigger).
 *
 * @param triggerId - Id of the trigger button.
 * @param menuId - Id of the menu container.
 * @param options - Optional behaviour overrides.
 */
export function initDropdown(
  triggerId: string,
  menuId: string,
  options: DropdownOptions = {}
): void {
  const trigger = document.getElementById(triggerId);
  const menu = document.getElementById(menuId);
  if (!trigger || !menu) {
    return;
  }

  const ignoreKey = (event: KeyboardEvent): boolean =>
    options.ignoreKeyTarget?.(event.target) === true;

  // Only a hidden ancestor between the item and the menu hides it. A wrapper outside the menu may
  // carry `hidden` itself (a responsive `hidden md:flex` container) and must not hide every item.
  const isHiddenInMenu = (el: HTMLElement): boolean => {
    const hidden = el.closest('[hidden], .hidden');
    return hidden !== null && hidden !== menu && menu.contains(hidden);
  };
  const items = (): HTMLElement[] =>
    Array.from(menu.querySelectorAll<HTMLElement>(DROPDOWN_ITEM_SELECTOR)).filter(
      (el) => !isHiddenInMenu(el) && !(el as HTMLButtonElement).disabled
    );
  const isOpen = (): boolean => !menu.classList.contains('hidden');

  const close = (restoreFocus: boolean): void => {
    if (!isOpen()) return;
    menu.classList.add('hidden');
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) trigger.focus();
  };

  const open = (focusIndex: number | null): void => {
    menu.classList.remove('hidden');
    trigger.setAttribute('aria-expanded', 'true');
    if (focusIndex !== null) {
      const list = items();
      list[focusIndex < 0 ? list.length - 1 : focusIndex]?.focus();
    }
  };

  trigger.addEventListener('click', () => {
    if (isOpen()) {
      close(false);
    } else {
      open(null);
    }
  });

  trigger.addEventListener('keydown', (event: KeyboardEvent) => {
    if (ignoreKey(event)) return;
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      // The page-wide button activation (button-keyboard-activation.ts) turns Enter and Space on any
      // button into a click on the trigger, which would toggle the menu shut again right away.
      event.stopPropagation();
      open(0);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      open(-1);
    } else if (event.key === 'Escape') {
      close(true);
    }
  });

  menu.addEventListener('keydown', (event: KeyboardEvent) => {
    if (ignoreKey(event)) return;
    const list = items();
    const index = list.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      list[(index + 1) % list.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      list[(index - 1 + list.length) % list.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      list[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      list[list.length - 1]?.focus();
    } else if (event.key === 'Tab') {
      close(false);
    }
  });

  // Picking an item closes the menu (the item's own handler still runs).
  menu.addEventListener('click', (event: MouseEvent) => {
    const item = (event.target as HTMLElement).closest(DROPDOWN_ITEM_SELECTOR);
    if (!item) return;
    const anchor = item.closest('a[href]');
    const navigates = anchor !== null && anchor.getAttribute('href') !== '#';
    close(false);
    // A selection that stays on the page (a language button, an action) would leave focus on
    // <body> once the menu hides. Return it to the trigger unless the item's own handler already
    // moved it elsewhere (a dialog, the editor). Links that navigate are left alone.
    if (!navigates) {
      const active = document.activeElement;
      if (!active || active === document.body || menu.contains(active)) trigger.focus();
    }
  });

  document.addEventListener('click', (event: MouseEvent) => {
    const target = event.target as Node;
    if (isOpen() && !menu.contains(target) && !trigger.contains(target)) {
      close(false);
    }
  });
}
