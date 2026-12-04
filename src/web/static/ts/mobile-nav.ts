/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

/**
 * Unified mobile navigation drawer: hamburger toggle, slide-out drawer,
 * focus trap, outside-tap/Escape close, ARIA state.
 *
 * The drawer (#mobile-sidebar, rendered by `macros/app_shell.html`) is the only
 * navigation exposed below 768 px; from 768 px up it is `display: none` (CSS
 * `md:hidden`). Its closed state is `inert` plus a translate class, so closed
 * links are out of the tab order and the accessibility tree (spec 012, FR-028).
 * The drawer also closes when the viewport grows to 768 px or more while it is
 * open, so scroll lock and focus trap never outlive the layout switch.
 */

import {
  createFocusTrap,
  focusFirstElement,
  restoreFocusToTrigger,
} from '@/utils/focus-management';
import { lockBodyScroll, unlockBodyScroll } from '@/utils/scroll-lock';

/** Tailwind `md` breakpoint: the desktop navigation shows and the drawer is hidden from here up. */
export const DESKTOP_MEDIA_QUERY = '(min-width: 768px)';

/** Closed-state translate class used by the shell drawer (it slides in from the right). */
const CLOSED_CLASS = 'translate-x-full';
/**
 * Closed-state translate class of the left-hand minimal drawer that the signed-out pages
 * (sign-in, registration, password reset) still render from `macros/mobile_drawer.html`.
 */
const LEGACY_CLOSED_CLASS = '-translate-x-full';

let removeFocusTrap: (() => void) | null = null;
let closedClass = CLOSED_CLASS;
let viewportQuery: MediaQueryList | null = null;
let viewportListener: ((event: MediaQueryListEvent) => void) | null = null;
const lastTrigger: { current: HTMLElement | null } = { current: null };

function getDrawerElements(): {
  drawer: HTMLElement;
  backdrop: HTMLElement;
  toggles: HTMLElement[];
} | null {
  const drawer = document.getElementById('mobile-sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  if (!drawer || !backdrop) return null;

  const toggles = Array.from(document.querySelectorAll<HTMLElement>('#mobile-menu-toggle'));

  return { drawer, backdrop, toggles };
}

/** Remember which translate class marks this drawer closed (right-hand shell, or left-hand minimal drawer). */
function rememberClosedClass(drawer: HTMLElement): void {
  if (drawer.classList.contains(LEGACY_CLOSED_CLASS)) {
    closedClass = LEGACY_CLOSED_CLASS;
  } else if (drawer.classList.contains(CLOSED_CLASS)) {
    closedClass = CLOSED_CLASS;
  }
}

function isDrawerClosed(drawer: HTMLElement): boolean {
  return (
    drawer.hasAttribute('inert') ||
    drawer.classList.contains(CLOSED_CLASS) ||
    drawer.classList.contains(LEGACY_CLOSED_CLASS)
  );
}

export function isMobileDrawerOpen(): boolean {
  const drawer = document.getElementById('mobile-sidebar');
  return !!drawer && !isDrawerClosed(drawer);
}

export function openMobileDrawer(triggerElement?: HTMLElement | null): void {
  const els = getDrawerElements();
  if (!els) return;
  const { drawer, backdrop, toggles } = els;

  if (triggerElement) {
    lastTrigger.current = triggerElement;
  }

  rememberClosedClass(drawer);
  drawer.removeAttribute('inert');
  drawer.classList.remove(CLOSED_CLASS, LEGACY_CLOSED_CLASS);
  backdrop.classList.remove('hidden');
  lockBodyScroll('mobile-nav');

  toggles.forEach((toggle) => toggle.setAttribute('aria-expanded', 'true'));

  focusFirstElement(drawer);
  removeFocusTrap?.();
  removeFocusTrap = createFocusTrap(drawer);

  document.addEventListener('keydown', handleDrawerKeydown);
}

export interface CloseDrawerOptions {
  /** Return focus to the trigger that opened the drawer. Default true; false when the trigger is no longer visible. */
  restoreFocus?: boolean;
}

export function closeMobileDrawer(options: CloseDrawerOptions = {}): void {
  const els = getDrawerElements();
  if (!els) return;
  const { drawer, backdrop, toggles } = els;

  if (isDrawerClosed(drawer)) {
    return;
  }

  drawer.classList.add(closedClass);
  drawer.setAttribute('inert', '');
  backdrop.classList.add('hidden');
  unlockBodyScroll('mobile-nav');

  toggles.forEach((toggle) => toggle.setAttribute('aria-expanded', 'false'));

  removeFocusTrap?.();
  removeFocusTrap = null;

  document.removeEventListener('keydown', handleDrawerKeydown);

  if (options.restoreFocus !== false) {
    restoreFocusToTrigger(lastTrigger);
  }
}

export function toggleMobileDrawer(triggerElement?: HTMLElement | null): void {
  if (isMobileDrawerOpen()) {
    closeMobileDrawer();
  } else {
    openMobileDrawer(triggerElement);
  }
}

function handleDrawerKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    closeMobileDrawer();
  }
}

function handleBackdropClick(): void {
  closeMobileDrawer();
}

function handleOutsideClick(event: MouseEvent): void {
  if (!isMobileDrawerOpen()) return;

  const drawer = document.getElementById('mobile-sidebar');
  const toggles = document.querySelectorAll<HTMLElement>('#mobile-menu-toggle');
  const target = event.target as Node;

  const clickedInsideDrawer = !!drawer && drawer.contains(target);
  const clickedToggle = Array.from(toggles).some((toggle) => toggle.contains(target));

  if (!clickedInsideDrawer && !clickedToggle) {
    closeMobileDrawer();
  }
}

/**
 * Close the drawer when the layout switches to desktop (768 px and above).
 * The trigger is hidden at that width, so focus is not returned to it.
 */
function watchViewport(): void {
  if (typeof window.matchMedia !== 'function') return;

  if (viewportQuery && viewportListener) {
    viewportQuery.removeEventListener('change', viewportListener);
  }
  viewportQuery = window.matchMedia(DESKTOP_MEDIA_QUERY);
  viewportListener = (event: MediaQueryListEvent): void => {
    if (event.matches) {
      closeMobileDrawer({ restoreFocus: false });
    }
  };
  viewportQuery.addEventListener('change', viewportListener);
}

/**
 * Wires up the drawer's triggers, close button, backdrop, outside-tap close
 * handler and the breakpoint watcher. Call once at app startup (mirrors the
 * other `initialize*` setup functions in app.ts, none of which guard against
 * re-invocation). Also makes sure a drawer that starts closed is `inert`.
 */
export function initMobileNav(): void {
  const els = getDrawerElements();
  if (!els) return;
  const { drawer, backdrop, toggles } = els;

  rememberClosedClass(drawer);
  if (isDrawerClosed(drawer)) {
    drawer.setAttribute('inert', '');
  }

  toggles.forEach((toggle) => {
    toggle.setAttribute('aria-expanded', 'false');
    toggle.addEventListener('click', () => toggleMobileDrawer(toggle));
  });

  const closeBtn = document.getElementById('sidebar-close');
  closeBtn?.addEventListener('click', () => closeMobileDrawer());

  backdrop.addEventListener('click', handleBackdropClick);

  document.addEventListener('click', handleOutsideClick);

  watchViewport();
}

/**
 * Keeps a focused text input/textarea visible above the on-screen virtual
 * keyboard on mobile (FR-005). `interactive-widget=resizes-content` in the
 * viewport meta tag handles this natively in modern browsers; this is a
 * `scrollIntoView` fallback for browsers/OS versions that don't yet honor it.
 */
export function initKeyboardSafeScroll(selectors: string[]): void {
  selectors.forEach((selector) => {
    const el = document.querySelector<HTMLElement>(selector);
    el?.addEventListener('focus', () => {
      window.setTimeout(() => {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, 300);
    });
  });
}
