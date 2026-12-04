/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  closeMobileDrawer,
  initKeyboardSafeScroll,
  initMobileNav,
  isMobileDrawerOpen,
  openMobileDrawer,
  toggleMobileDrawer,
} from '../mobile-nav';

function renderDrawerMarkup(): void {
  document.body.innerHTML = `
    <button id="mobile-menu-toggle" aria-label="Open menu">Menu</button>
    <div id="sidebar-backdrop" class="hidden"></div>
    <aside id="mobile-sidebar" class="translate-x-full" inert role="dialog" aria-modal="true">
      <button id="sidebar-close" aria-label="Close sidebar">Close</button>
      <button id="sidebar-toggle">Toggle</button>
      <nav>
        <button id="new-prompt-btn-mobile">New Prompt</button>
        <button id="logout-btn-mobile">Logout</button>
      </nav>
    </aside>
  `;
}

describe('mobile-nav drawer', () => {
  beforeEach(() => {
    renderDrawerMarkup();
    document.body.style.overflow = '';
  });

  afterEach(() => {
    closeMobileDrawer();
    document.body.style.overflow = '';
  });

  it('is closed by default', () => {
    expect(isMobileDrawerOpen()).toBe(false);
  });

  it('opens the drawer, removes backdrop hidden class, and locks body scroll', () => {
    openMobileDrawer();

    const drawer = document.getElementById('mobile-sidebar')!;
    const backdrop = document.getElementById('sidebar-backdrop')!;

    expect(drawer.classList.contains('translate-x-full')).toBe(false);
    expect(drawer.hasAttribute('inert')).toBe(false);
    expect(backdrop.classList.contains('hidden')).toBe(false);
    expect(document.body.style.overflow).toBe('hidden');
    expect(isMobileDrawerOpen()).toBe(true);
  });

  it('closes the drawer, restores backdrop hidden class, and unlocks body scroll', () => {
    openMobileDrawer();
    closeMobileDrawer();

    const drawer = document.getElementById('mobile-sidebar')!;
    const backdrop = document.getElementById('sidebar-backdrop')!;

    expect(drawer.classList.contains('translate-x-full')).toBe(true);
    expect(drawer.hasAttribute('inert')).toBe(true);
    expect(backdrop.classList.contains('hidden')).toBe(true);
    expect(document.body.style.overflow).toBe('');
    expect(isMobileDrawerOpen()).toBe(false);
  });

  it('toggles open then closed', () => {
    toggleMobileDrawer();
    expect(isMobileDrawerOpen()).toBe(true);

    toggleMobileDrawer();
    expect(isMobileDrawerOpen()).toBe(false);
  });

  it('sets aria-expanded=true on both triggers when opened', () => {
    initMobileNav();
    openMobileDrawer();

    const toggle = document.getElementById('mobile-menu-toggle')!;
    const sidebarToggle = document.getElementById('sidebar-toggle')!;

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(sidebarToggle.getAttribute('aria-expanded')).toBe('true');
  });

  it('sets aria-expanded=false on both triggers when closed', () => {
    initMobileNav();
    openMobileDrawer();
    closeMobileDrawer();

    const toggle = document.getElementById('mobile-menu-toggle')!;
    const sidebarToggle = document.getElementById('sidebar-toggle')!;

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(sidebarToggle.getAttribute('aria-expanded')).toBe('false');
  });

  it('closes on Escape keydown while open', () => {
    openMobileDrawer();
    expect(isMobileDrawerOpen()).toBe(true);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(isMobileDrawerOpen()).toBe(false);
  });

  it('closes when the backdrop is clicked', () => {
    initMobileNav();
    openMobileDrawer();

    const backdrop = document.getElementById('sidebar-backdrop')!;
    backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(isMobileDrawerOpen()).toBe(false);
  });

  it('closes on outside tap (click outside drawer and toggles)', () => {
    initMobileNav();
    openMobileDrawer();

    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(isMobileDrawerOpen()).toBe(false);
  });

  it('does not close when tapping inside the drawer', () => {
    initMobileNav();
    openMobileDrawer();

    const newPromptBtn = document.getElementById('new-prompt-btn-mobile')!;
    newPromptBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(isMobileDrawerOpen()).toBe(true);
  });

  it('closes via the close button', () => {
    initMobileNav();
    openMobileDrawer();

    const closeBtn = document.getElementById('sidebar-close')!;
    closeBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(isMobileDrawerOpen()).toBe(false);
  });

  it('keeps the closed drawer inert from start-up, even if the markup forgot the attribute', () => {
    const drawer = document.getElementById('mobile-sidebar')!;
    drawer.removeAttribute('inert');

    initMobileNav();

    expect(drawer.hasAttribute('inert')).toBe(true);
    expect(isMobileDrawerOpen()).toBe(false);
  });

  it('opens from the trigger click and closes from it again', () => {
    initMobileNav();
    const toggle = document.getElementById('mobile-menu-toggle')!;

    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(isMobileDrawerOpen()).toBe(true);

    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(isMobileDrawerOpen()).toBe(false);
  });

  it('does not lose the closed state after a second open and close', () => {
    openMobileDrawer();
    closeMobileDrawer();
    openMobileDrawer();
    closeMobileDrawer();

    const drawer = document.getElementById('mobile-sidebar')!;
    expect(drawer.classList.contains('translate-x-full')).toBe(true);
    expect(drawer.hasAttribute('inert')).toBe(true);
  });

  it('does nothing when drawer markup is missing', () => {
    document.body.innerHTML = '';
    expect(() => openMobileDrawer()).not.toThrow();
    expect(() => closeMobileDrawer()).not.toThrow();
    expect(() => initMobileNav()).not.toThrow();
  });
});

describe('mobile-nav legacy left-hand drawer', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <button id="mobile-menu-toggle">Menu</button>
      <div id="sidebar-backdrop" class="hidden"></div>
      <aside id="mobile-sidebar" class="-translate-x-full"><button>Item</button></aside>
    `;
  });

  afterEach(() => {
    closeMobileDrawer();
    document.body.style.overflow = '';
  });

  it('opens and closes using its own translate class', () => {
    initMobileNav();
    const drawer = document.getElementById('mobile-sidebar')!;
    expect(isMobileDrawerOpen()).toBe(false);

    openMobileDrawer();
    expect(isMobileDrawerOpen()).toBe(true);
    expect(drawer.classList.contains('-translate-x-full')).toBe(false);
    expect(drawer.hasAttribute('inert')).toBe(false);

    closeMobileDrawer();
    expect(drawer.classList.contains('-translate-x-full')).toBe(true);
    expect(drawer.classList.contains('translate-x-full')).toBe(false);
    expect(drawer.hasAttribute('inert')).toBe(true);
  });
});

describe('mobile-nav breakpoint (768 px)', () => {
  type ChangeListener = (event: MediaQueryListEvent) => void;
  let listeners: ChangeListener[];
  let queries: string[];
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    renderDrawerMarkup();
    listeners = [];
    queries = [];
    window.matchMedia = vi.fn().mockImplementation((query: string) => {
      queries.push(query);
      return {
        matches: false,
        media: query,
        addEventListener: (_type: string, cb: ChangeListener) => listeners.push(cb),
        removeEventListener: (_type: string, cb: ChangeListener) => {
          listeners = listeners.filter((l) => l !== cb);
        },
      };
    }) as unknown as typeof window.matchMedia;
  });

  afterEach(() => {
    closeMobileDrawer();
    document.body.style.overflow = '';
    window.matchMedia = originalMatchMedia;
  });

  function crossBreakpoint(matches: boolean): void {
    listeners.forEach((cb) => cb({ matches } as MediaQueryListEvent));
  }

  it('watches the 768 px breakpoint', () => {
    initMobileNav();

    expect(queries).toEqual(['(min-width: 768px)']);
    expect(listeners).toHaveLength(1);
  });

  it('closes an open drawer, unlocks scroll and re-inerts it when the viewport reaches 768 px', () => {
    initMobileNav();
    openMobileDrawer(document.getElementById('mobile-menu-toggle'));
    expect(document.body.style.overflow).toBe('hidden');

    crossBreakpoint(true);

    const drawer = document.getElementById('mobile-sidebar')!;
    expect(isMobileDrawerOpen()).toBe(false);
    expect(drawer.hasAttribute('inert')).toBe(true);
    expect(document.getElementById('sidebar-backdrop')!.classList.contains('hidden')).toBe(true);
    expect(document.body.style.overflow).toBe('');
    expect(document.getElementById('mobile-menu-toggle')!.getAttribute('aria-expanded')).toBe(
      'false'
    );
  });

  it('does not return focus to the (now hidden) trigger when closing on a breakpoint change', () => {
    vi.useFakeTimers();
    try {
      initMobileNav();
      const toggle = document.getElementById('mobile-menu-toggle')!;
      const focusSpy = vi.spyOn(toggle, 'focus');
      openMobileDrawer(toggle);

      crossBreakpoint(true);
      vi.runAllTimers();

      expect(focusSpy).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves an open drawer alone when the viewport shrinks below 768 px', () => {
    initMobileNav();
    openMobileDrawer();

    crossBreakpoint(false);

    expect(isMobileDrawerOpen()).toBe(true);
  });

  it('does not stack breakpoint listeners when initialised again', () => {
    initMobileNav();
    initMobileNav();

    expect(listeners).toHaveLength(1);
  });

  it('still initialises when matchMedia is unavailable', () => {
    (window as unknown as { matchMedia?: unknown }).matchMedia = undefined;

    expect(() => initMobileNav()).not.toThrow();
  });
});

describe('initKeyboardSafeScroll', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <input id="prompt-title" />
      <textarea id="prompt-content"></textarea>
    `;
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('scrolls the focused field into view after a delay', () => {
    initKeyboardSafeScroll(['#prompt-title', '#prompt-content']);
    const title = document.getElementById('prompt-title') as HTMLInputElement;
    const scrollIntoViewSpy = vi.fn();
    title.scrollIntoView = scrollIntoViewSpy;

    title.dispatchEvent(new FocusEvent('focus'));
    vi.runAllTimers();

    expect(scrollIntoViewSpy).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
  });

  it('wires each selector independently', () => {
    initKeyboardSafeScroll(['#prompt-title', '#prompt-content']);
    const content = document.getElementById('prompt-content') as HTMLTextAreaElement;
    const scrollIntoViewSpy = vi.fn();
    content.scrollIntoView = scrollIntoViewSpy;

    content.dispatchEvent(new FocusEvent('focus'));
    vi.runAllTimers();

    expect(scrollIntoViewSpy).toHaveBeenCalled();
  });

  it('does nothing when the selector matches no element', () => {
    expect(() => initKeyboardSafeScroll(['#does-not-exist'])).not.toThrow();
  });
});
