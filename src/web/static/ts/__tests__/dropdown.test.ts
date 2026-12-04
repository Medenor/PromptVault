/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { initButtonKeyboardActivation } from '@/utils/button-keyboard-activation';
import { initDropdown } from '@/utils/dropdown';

function key(target: Element, k: string): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
}

describe('initDropdown', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div>
        <button id="trg" aria-expanded="false" aria-controls="mnu">Menu</button>
        <div id="mnu" class="hidden">
          <a id="a" href="/one">One</a>
          <a id="no-href">Not an item</a>
          <a id="hidden-a" href="/hidden" hidden>Hidden</a>
          <button id="off" disabled>Disabled</button>
          <button id="b" type="button">Two</button>
          <span id="c" role="menuitem" tabindex="0">Three</span>
        </div>
      </div>
      <input id="field" type="text" />
      <p id="outside">outside</p>`;
  });

  const trigger = (): HTMLElement => document.getElementById('trg') as HTMLElement;
  const menu = (): HTMLElement => document.getElementById('mnu') as HTMLElement;
  const el = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
  const isOpen = (): boolean => !menu().classList.contains('hidden');

  it('does nothing when the trigger or the menu is missing', () => {
    expect(() => initDropdown('nope', 'mnu')).not.toThrow();
    expect(() => initDropdown('trg', 'nope')).not.toThrow();
    trigger().click();
    expect(isOpen()).toBe(false);
  });

  it('opens and closes on click and reflects aria-expanded', () => {
    initDropdown('trg', 'mnu');
    trigger().click();
    expect(isOpen()).toBe(true);
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    trigger().click();
    expect(isOpen()).toBe(false);
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
  });

  it.each(['Enter', ' ', 'ArrowDown'])('opens with %j and focuses the first item', (k) => {
    initDropdown('trg', 'mnu');
    key(trigger(), k);
    expect(isOpen()).toBe(true);
    expect(document.activeElement).toBe(el('a'));
  });

  it('ArrowUp on the trigger opens on the last item', () => {
    initDropdown('trg', 'mnu');
    key(trigger(), 'ArrowUp');
    expect(document.activeElement).toBe(el('c'));
  });

  it('matches links with href, buttons and menuitems, skipping hidden and disabled ones', () => {
    initDropdown('trg', 'mnu');
    key(trigger(), 'ArrowDown');
    key(el('a'), 'ArrowDown');
    expect(document.activeElement).toBe(el('b'));
    key(el('b'), 'ArrowDown');
    expect(document.activeElement).toBe(el('c'));
  });

  it('still finds the items when a wrapper outside the menu carries the hidden class', () => {
    // The shell wraps each trigger and menu in `hidden md:flex` (shown from 768 px up).
    const wrapper = document.createElement('div');
    wrapper.className = 'relative hidden md:flex';
    wrapper.append(trigger(), menu());
    document.body.prepend(wrapper);
    initDropdown('trg', 'mnu');
    key(trigger(), 'ArrowDown');
    expect(document.activeElement).toBe(el('a'));
    key(el('a'), 'ArrowDown');
    expect(document.activeElement).toBe(el('b'));
  });

  it('Enter and Space on the trigger open the menu and are not turned into a second click', () => {
    initDropdown('trg', 'mnu');
    initButtonKeyboardActivation();
    for (const k of ['Enter', ' ']) {
      key(trigger(), k);
      expect(isOpen()).toBe(true);
      expect(trigger().getAttribute('aria-expanded')).toBe('true');
      expect(document.activeElement).toBe(el('a'));
      key(el('a'), 'Escape');
      expect(isOpen()).toBe(false);
    }
  });

  it('wraps around with arrows and jumps with Home and End', () => {
    initDropdown('trg', 'mnu');
    key(trigger(), 'ArrowDown');
    key(el('a'), 'ArrowUp');
    expect(document.activeElement).toBe(el('c'));
    key(el('c'), 'ArrowDown');
    expect(document.activeElement).toBe(el('a'));
    key(el('a'), 'End');
    expect(document.activeElement).toBe(el('c'));
    key(el('c'), 'Home');
    expect(document.activeElement).toBe(el('a'));
  });

  it('Escape in the menu closes it and returns focus to the trigger', () => {
    initDropdown('trg', 'mnu');
    key(trigger(), 'ArrowDown');
    key(el('a'), 'Escape');
    expect(isOpen()).toBe(false);
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger());
  });

  it('Escape on the trigger closes the open menu and keeps focus there', () => {
    initDropdown('trg', 'mnu');
    trigger().click();
    trigger().focus();
    key(trigger(), 'Escape');
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(trigger());
  });

  it('Tab closes the menu without trapping or stealing focus', () => {
    initDropdown('trg', 'mnu');
    key(trigger(), 'ArrowDown');
    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    el('a').dispatchEvent(event);
    expect(isOpen()).toBe(false);
    expect(event.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(el('a'));
  });

  it('closes on an outside click but stays open on a click inside the menu padding', () => {
    initDropdown('trg', 'mnu');
    trigger().click();
    menu().click();
    expect(isOpen()).toBe(true);
    el('outside').click();
    expect(isOpen()).toBe(false);
  });

  it('picking an item closes the menu and still runs the item handler', () => {
    initDropdown('trg', 'mnu');
    const handler = vi.fn();
    el('b').addEventListener('click', handler);
    trigger().click();
    el('b').click();
    expect(handler).toHaveBeenCalledTimes(1);
    expect(isOpen()).toBe(false);
  });

  it('ignores key events when ignoreKeyTarget returns true', () => {
    const ignore = vi.fn((target: EventTarget | null) => target === el('field'));
    initDropdown('trg', 'mnu', { ignoreKeyTarget: ignore });
    // A key event that originates from an ignored target is not handled.
    key(el('field'), 'ArrowDown');
    expect(isOpen()).toBe(false);
    // Bubbling through the trigger and menu from an ignored descendant.
    menu().insertAdjacentHTML('beforeend', '<input id="inner" type="text" />');
    const inner = el('inner');
    ignore.mockImplementation((target) => target === inner);
    trigger().click();
    el('a').focus();
    key(inner, 'Escape');
    expect(isOpen()).toBe(true);
    key(el('a'), 'Escape');
    expect(isOpen()).toBe(false);
  });

  it('picking a button item returns focus to the trigger instead of leaving it on body', () => {
    initDropdown('trg', 'mnu');
    trigger().click();
    el('b').focus();
    el('b').click();
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(trigger());
  });

  it('keeps focus where the item handler moved it', () => {
    initDropdown('trg', 'mnu');
    el('b').addEventListener('click', () => el('field').focus());
    trigger().click();
    el('b').click();
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(el('field'));
  });

  it('does not move focus for a link that navigates', () => {
    initDropdown('trg', 'mnu');
    trigger().click();
    el('a').addEventListener('click', (e) => e.preventDefault());
    el('a').focus();
    el('a').click();
    expect(isOpen()).toBe(false);
    expect(document.activeElement).not.toBe(trigger());
  });

  it('ignoreKeyTarget also guards the trigger', () => {
    initDropdown('trg', 'mnu', { ignoreKeyTarget: () => true });
    key(trigger(), 'ArrowDown');
    expect(isOpen()).toBe(false);
  });
});
