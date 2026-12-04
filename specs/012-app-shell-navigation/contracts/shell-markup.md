# Contract: Shell markup and behaviour

**Feature**: 012-app-shell-navigation | **Visual reference**: [`../mockup/index.html`](../mockup/index.html) (approved 2026-12-04)

The visual design is fixed by the mockup. This contract fixes the semantics and behaviour a test can check. Where the mockup's `role` attributes differ, this document wins (see research R5).

## Landmarks and structure

```text
<a class="skip-link" href="#main-content">Skip to main content</a>      first tab stop
<header role="banner">
  <a href="/" aria-label="PromptVault home">logo, name</a>
  <nav aria-label="Primary">                      Library, Favorites, Shared with me, Skills
  <a|button>New</a>                               single blue primary action (existing New menu)
  <div> <button aria-expanded aria-controls>Settings</button> <ul id aria-label="Settings"> links </ul> </div>
  <div> <button aria-expanded aria-controls>Account</button>  <div id aria-label="Account"> links + language group + Log out </div> </div>
  <nav aria-label="Admin sections">               only on /admin/* pages
</header>
<main id="main-content" role="main" data-library-view="…">
<footer role="contentinfo">
```

- Exactly one `header[role=banner]`; one `main#main-content`; every `nav` has a non-empty, distinct `aria-label` (existing `landmarks.spec.ts` rules). The Primary and Admin sections navs are `nav` landmarks; the Settings and Account menus are labelled disclosure groups of links (spec FR-028).
- Below 768 px the desktop `nav`s and menus are `hidden` and the drawer is the only navigation exposed; at 768 px and above the drawer is `hidden` and its links are out of the tab order (FR-028).

## Navigation items

| Rule | Check |
|---|---|
| Every item that leads to a page is an `<a href>` | No `<button onclick="location…">` remains in the shell (FR-018). |
| Current location | `aria-current="page"` on the matching link; on a settings or admin page the Settings trigger carries `data-section="current"`; in menus and the drawer the current entry also shows a check icon (FR-019). |
| Visual cue | Bold plus a 2 px underline on bar items; bold plus tint plus check in the drawer; `Highlight` in forced-colors mode. Never colour alone. |
| Online-only pages | Links carry `data-requires-online`; offline, a click shows the existing "unavailable offline" notice and does not navigate. Online, the browser handles the link natively, including new tab and middle click. |
| Admin entry | In the DOM as `hidden`; shown when the role check returns `admin` (or on admin pages). Not an access control. |
| Auth disabled | No Shared with me, Profile, Log out or user name; the Account trigger becomes a Language trigger. |

## Menus (Settings, Account)

| Interaction | Result |
|---|---|
| Enter / Space on the trigger | Opens, `aria-expanded="true"`, focus stays on the trigger. Arrow Down moves to the first item. |
| Arrow Up / Down, Home, End | Moves focus between items; wraps. |
| Escape | Closes and returns focus to the trigger. |
| Tab | Leaves the menu and closes it; no focus trap. |
| Click or tap outside | Closes. |
| Key events from inputs | Ignored (matches `isTypingTarget` in `global-shortcuts.ts`). |

Language: `role="group"` named Language; each option is a `button` with `aria-pressed`; choosing one calls the existing language switch, then the page sets `document.documentElement.lang` (FR-034).

## Drawer (below 768 px)

Reuses `mobile-nav.ts`: trigger `#mobile-menu-toggle` (`aria-expanded`, `aria-controls="mobile-sidebar"`), `role="dialog"` `aria-modal="true"`, focus trap, Escape, outside tap, scroll lock, focus returns to the trigger on close. Rows are at least 44 px high; reduced motion removes the slide transition. Content mirrors the desktop items in the same groups and order. Opening a link navigates; the new page loads with the drawer closed.

## Library page controls affected

- Removed: `#favorites-filter`, `#shared-with-me-filter` (+ `-label`) and their `-mobile` twins; the related handlers in `app/search.ts` and `app/index.ts`.
- Kept: search, case sensitive, categories, tags, clear filters, Type select (hidden on Skills).
- Moved: on narrow screens the search/filter controls leave the drawer for a collapsible **Filters** panel at the top of the library body (research R7).
- Empty states: one per view (`views.<view>.empty`), each with a next step.

## Accessibility acceptance (maps to spec)

| Spec | Verified by |
|---|---|
| FR-020 | Playwright keyboard audit: tab order starts at skip link, every control shows the 3 px focus ring. |
| FR-021, FR-028 | Axe run on each page type; landmark spec extended with Primary/Settings/Account/Admin sections labels. |
| FR-023, SC-007 | Playwright at 390 px: `document.scrollingElement.scrollWidth <= clientWidth` on every page type; drawer lists the same destinations as the desktop bar. |
| FR-031, FR-032 | Existing `mobile-touch-targets.spec.ts` extended to the shell; reflow check at 320 px and 400 % zoom. |
| SC-010 | Manual VoiceOver pass (macOS, iOS), recorded in the PR. |
