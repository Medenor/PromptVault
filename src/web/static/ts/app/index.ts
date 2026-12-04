/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

/**
 * PromptVault main app logic (TypeScript).
 */

import '../../css/tailwind-globals.css';
import '@/form-validation';
import { initI18n, t, updateStaticTranslations } from '@/utils/i18n';
import { initializeDocsPortalLinks } from '@/utils/docs-portal';
import { setupScrollIndicators } from '@/utils/dom';
import { html, raw } from '@/utils/safe-html';
import { showNotification } from '@/utils/notifications';
import { createModal } from '@components';
import { closeMobileDrawer, initKeyboardSafeScroll, initMobileNav } from '@/mobile-nav';
import { initSearchOverlay, openSearchOverlay } from '@/search-overlay';
import { initShellMenu } from '@/shell-menu';
import { initOfflineIndicator, registerServiceWorker } from '@/sw-register';
import { attachPullToRefresh } from '@/gestures';
import { logout, hideAuthOnlyElements, fetchRoleAndRevealAdmin } from '@/utils/auth-nav';
import { APP_COMPONENT, guardOnlineOnly, reportAppIssue } from './shared';
import { addTooltips, initializeFilterListKeyboardNavigation } from './keyboard-nav';
import {
  handlePromptEditorPopState,
  initLoadErrorRetry,
  lastSelectedPromptId,
  loadMorePrompts,
  loadPrompts,
  promptCache,
  requestPromptEditorClose,
  setPaginationControlsVisible,
  setPaginationPageSize,
} from './prompt-list';
import { isConfirmingPromptDiscard } from './prompt-editor-guard';
import { createShareModal } from '@/components/share-modal';
import { openSkillDetail } from '@/skills/skill-detail';
import { openSkillImportDialog } from '@/skills/skill-import';
import { initFiltersPanel } from './filters-panel';
import { initNewMenu } from './new-menu';
import { loadCategories, loadTags } from './prompt-filters';
import { setPromptElementHandlers } from './prompt-card';
import {
  clearAllFilters,
  handleCategoryFilter,
  handleFavoritesFilter,
  handleItemTypeFilter,
  handleSharedWithMeFilter,
  handleTagFilter,
  setupSearchEventListeners,
} from './search';
import {
  clearPromptFieldError,
  showPromptFieldError,
  getPromptLiveValidationState,
} from './prompt-form';
import {
  copyPrompt,
  copyPromptWithVersion,
  deletePrompt,
  editPrompt,
  handlePromptSubmit,
  setPromptEditorRefreshCallbacks,
  showNewPromptForm,
  toggleFavorite,
} from './prompt-crud';
import { handleSuggestTags, loadAvailableTags, setupTagAutocomplete } from './tag-autocomplete';
import {
  hideDiffModal,
  hideRevertConfirmationModal,
  hideVersionHistoryModal,
  initializeLazyLoading,
  selectVersionForComparison,
  setVersionRefreshCallbacks,
  showDiffModal,
  showRevertConfirmation,
  showVersionHistoryModal,
} from './versions';
import { hideBulkDeleteModal, initializeBulkActions } from './bulk-actions';
import type { PromptId } from './types';
import type { PageSize } from '@/utils/pagination';

function removePromptsSkeleton(): void {
  document.getElementById('prompts-skeleton')?.remove();
}

async function checkAdminAccess(): Promise<void> {
  // Anonymous mode (AUTH_ENABLED=false): the shell and real prompts are
  // already rendered server-side; just hide auth-only UI elements.
  if (window.__AUTH_ENABLED__ === false) {
    hideAuthOnlyElements();
    return;
  }

  try {
    await fetchRoleAndRevealAdmin();
    // Authentication successful. The skeleton is left in place here;
    // the subsequent loadPrompts() call replaces #prompts-list's
    // innerHTML with real data, which removes it.
  } catch (error) {
    reportAppIssue('checkAdminAccess', error);

    // Offline or request timeout (network failure, not a real auth
    // rejection): the app shell is already visible, so just stop showing
    // the skeleton and let the cached-shell/offline indicator behavior
    // stand, so previously-viewed content remains accessible per FR-009.
    // apiFetch already handles a genuine 401 (server reachable, session
    // invalid) with its own redirect. Any other error (including a genuine
    // APIRequestError or an unexpected bug) is treated as a real failure
    // and redirects to login for security.
    const isNetworkFailure =
      !navigator.onLine || (error instanceof Error && error.message === 'Request timeout');
    if (isNetworkFailure) {
      removePromptsSkeleton();
      return;
    }

    // On a genuine auth error while online, redirect to login for security.
    // The skeleton (not real data) is what's on screen, so no private
    // content leaks during this redirect.
    window.location.href = '/auth/login';
  }
}

/** Reload the list and the sidebar counts after a skill changed. */
function refreshAfterSkillChange(): void {
  void loadPrompts();
  void loadTags();
  void loadCategories();
}

/** Open a skill's detail view (never the prompt editor). */
function openSkill(id: number): void {
  openSkillDetail(id, { onChanged: refreshAfterSkillChange });
}

/** Import dialog, then straight into the new skill. */
function importSkill(): void {
  if (!guardOnlineOnly()) return;
  openSkillImportDialog((skill) => {
    refreshAfterSkillChange();
    openSkillDetail(skill.id, { initial: skill, onChanged: refreshAfterSkillChange });
  });
}

function hideModal(): void {
  const modal = document.getElementById('prompt-modal');
  if (modal) {
    modal.classList.add('hidden');
  }
}

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return (
    !!el &&
    (el.tagName === 'INPUT' ||
      el.tagName === 'TEXTAREA' ||
      el.tagName === 'SELECT' ||
      el.isContentEditable)
  );
}

/** Focus the desktop search box, or open the mobile search overlay when it is hidden. */
function focusSearch(): void {
  const input = document.getElementById('search-input') as HTMLInputElement | null;
  if (input && input.offsetParent !== null) {
    input.focus();
    input.select();
    return;
  }
  openSearchOverlay();
}

// Keyboard Shortcuts (Phase 6)
function handleKeyboardShortcuts(event: KeyboardEvent): void {
  if (event.defaultPrevented || isConfirmingPromptDiscard()) return;
  // `/` and Ctrl/Cmd + K: focus search (not while typing in a field).
  const isSlash = event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey;
  const isCmdK =
    (event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k';
  if ((isSlash || isCmdK) && !isTypingTarget(event.target)) {
    event.preventDefault();
    focusSearch();
    return;
  }

  // Alt+Shift shortcuts use `event.code` because Option/Alt changes `event.key` on macOS.
  // They are not reserved by Chrome, Firefox or Safari (unlike Cmd/Ctrl + N / H).
  const isAltShift = event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey;

  // Alt+Shift+H: Open version history for last selected prompt
  if (isAltShift && event.code === 'KeyH') {
    event.preventDefault();
    if (lastSelectedPromptId) {
      showVersionHistoryModal(lastSelectedPromptId, promptCache[lastSelectedPromptId]?.title);
    } else {
      showNotification(t('messages.selectPromptFirst'), 'info');
    }
  }

  // Alt+Shift+N: New prompt
  if (isAltShift && event.code === 'KeyN') {
    event.preventDefault();
    showNewPromptForm();
  }

  // Escape: Close modals.
  if (event.key === 'Escape') {
    const versionHistoryModal = document.getElementById('version-history-modal');
    const promptEditor = document.getElementById('prompt-editor');
    if (versionHistoryModal && !versionHistoryModal.classList.contains('hidden')) {
      history.back();
    } else if (promptEditor && !promptEditor.classList.contains('hidden')) {
      requestPromptEditorClose();
    }
    hideDiffModal();
    hideRevertConfirmationModal();
  }
}

let keyboardHelpModal: {
  element: HTMLDivElement;
  open: () => void;
  close: () => void;
} | null = null;

function showKeyboardShortcutsHelpModal(): void {
  const buildLandmarksHelpList = (): string => {
    const landmarks = Array.from(
      document.querySelectorAll<HTMLElement>(
        'header[role="banner"], nav[role="navigation"], main[role="main"], aside[role="complementary"], footer[role="contentinfo"]'
      )
    );

    if (landmarks.length === 0) {
      return html`<li>${t('accessibility.keyboardHelp.noLandmarks')}</li>`;
    }

    return landmarks
      .map((landmark, index) => {
        const role = landmark.getAttribute('role') ?? landmark.tagName.toLowerCase();
        const ariaLabel = landmark.getAttribute('aria-label')?.trim();
        const ariaLabelledBy = landmark.getAttribute('aria-labelledby');
        const labelledByText = ariaLabelledBy
          ? document.getElementById(ariaLabelledBy)?.textContent?.trim()
          : '';
        const label = ariaLabel || labelledByText;
        const description = label ? `${role} (${label})` : role;
        return html`<li><strong>${index + 1}.</strong> ${description}</li>`;
      })
      .join('');
  };

  if (!keyboardHelpModal) {
    const content = document.createElement('div');
    content.className = 'space-y-3 text-sm text-gray-700';
    // eslint-disable-next-line no-restricted-properties -- structurally escaped via html`` tagged template (utils/safe-html.ts)
    content.innerHTML = html`
      <p class="text-gray-600">${t('accessibility.keyboardHelp.shortcutsHeading')}</p>
      <ul class="list-disc list-inside space-y-1">
        <li>
          <strong>/</strong>, <strong>Ctrl/Cmd + K</strong>:
          ${t('accessibility.keyboardHelp.shortcutSearch')}
        </li>
        <li>
          <strong>Alt + Shift + H</strong>: ${t('accessibility.keyboardHelp.shortcutHistory')}
        </li>
        <li>
          <strong>Alt + Shift + N</strong>: ${t('accessibility.keyboardHelp.shortcutNewPrompt')}
        </li>
        <li><strong>Escape</strong>: ${t('accessibility.keyboardHelp.shortcutEscape')}</li>
        <li><strong>?</strong>: ${t('accessibility.keyboardHelp.shortcutQuestion')}</li>
        <li><strong>Arrow keys</strong>: ${t('accessibility.keyboardHelp.shortcutArrows')}</li>
        <li><strong>Enter / Space</strong>: ${t('accessibility.keyboardHelp.shortcutActivate')}</li>
        <li><strong>Home / End</strong>: ${t('accessibility.keyboardHelp.shortcutHomeEnd')}</li>
        <li>
          <strong>${t('accessibility.keyboardHelp.shortcutCharacterKey')}</strong>:
          ${t('accessibility.keyboardHelp.shortcutCharacter')}
        </li>
      </ul>
      <div class="pt-2 border-t border-gray-200">
        <p class="text-gray-600">${t('accessibility.keyboardHelp.landmarksHeading')}</p>
        <ul id="keyboard-help-landmarks-list" class="list-disc list-inside space-y-1">
          ${raw(buildLandmarksHelpList())}
        </ul>
      </div>
    `;

    keyboardHelpModal = createModal({
      id: 'keyboard-shortcuts-help-modal',
      title: t('accessibility.keyboardHelp.title'),
      content,
      ariaLabel: t('accessibility.keyboardHelp.ariaLabel'),
      size: 'md',
      actions: [
        {
          label: t('actions.close'),
          variant: 'primary',
          onClick: () => {
            keyboardHelpModal?.close();
          },
        },
      ],
      closeOnEscape: true,
      closeOnBackdrop: true,
      showClose: true,
    });

    document.body.appendChild(keyboardHelpModal.element);
  }

  const landmarksList = keyboardHelpModal.element.querySelector<HTMLElement>(
    '#keyboard-help-landmarks-list'
  );
  if (landmarksList) {
    // eslint-disable-next-line no-restricted-properties -- static markup, no interpolation
    landmarksList.innerHTML = buildLandmarksHelpList();
  }

  keyboardHelpModal.open();
}

// API Response Time Profiling (Phase 9)
const apiMetrics: Record<
  string,
  { calls: number; totalTime: number; avgTime: number; minTime: number; maxTime: number }
> = {};

function recordApiCall(endpoint: string, duration: number): void {
  if (!apiMetrics[endpoint]) {
    apiMetrics[endpoint] = {
      calls: 0,
      totalTime: 0,
      avgTime: 0,
      minTime: Infinity,
      maxTime: 0,
    };
  }

  const metric = apiMetrics[endpoint];
  metric.calls++;
  metric.totalTime += duration;
  metric.avgTime = metric.totalTime / metric.calls;
  metric.minTime = Math.min(metric.minTime, duration);
  metric.maxTime = Math.max(metric.maxTime, duration);
}

// Wrap fetch to track API performance
const originalFetch = window.fetch;
window.fetch = async function (...args: Parameters<typeof fetch>) {
  const startTime = performance.now();
  const response = await originalFetch.apply(this, args);
  const duration = performance.now() - startTime;
  const endpoint = typeof args[0] === 'string' ? args[0] : String(args[0]);
  recordApiCall(endpoint, duration);
  return response;
};

function setupEventListeners(): void {
  initializeDocsPortalLinks();

  // Unified mobile navigation drawer (hamburger triggers, close button,
  // backdrop, outside-tap/Escape close, focus trap) — see mobile-nav.ts
  initMobileNav();

  // Full-screen mobile search overlay (FR-016) — see search-overlay.ts
  initSearchOverlay();

  // Collapsible Filters panel for narrow screens (spec 012) — see filters-panel.ts
  initFiltersPanel();

  // Keep the prompt editor's fields visible above the on-screen keyboard (FR-005)
  initKeyboardSafeScroll(['#prompt-title', '#prompt-content']);

  // Offline resilience: Service Worker caching + persistent offline indicator.
  // Offline mode is read/copy-only (FR-009, FR-010) — editing is gated behind
  // connectivity rather than queued, so there's no write-sync step here.
  registerServiceWorker();
  initOfflineIndicator();

  // Secondary pages (Import/Export, Manage Categories/Tags, Backup) require
  // connectivity and aren't reachable offline (FR-012) — their nav buttons
  // call this instead of navigating directly when offline.
  window.__requireOnlineNav = (path: string): void => {
    if (navigator.onLine) {
      window.location.href = path;
      return;
    }
    showNotification(t('offline.editUnavailable'), 'error');
  };

  // Pull-to-refresh on the prompt list (FR-008), with an accessible refresh
  // button as the always-visible equivalent control.
  const promptsList = document.getElementById('prompts-list');
  const pullRefreshIndicator = document.getElementById('pull-refresh-indicator');
  const refreshPromptsBtn = document.getElementById('refresh-prompts-btn');

  const showRefreshLoading = (): void => {
    pullRefreshIndicator?.classList.remove('hidden');
    pullRefreshIndicator?.classList.add('flex');
  };
  const hideRefreshLoading = (): void => {
    pullRefreshIndicator?.classList.add('hidden');
    pullRefreshIndicator?.classList.remove('flex');
  };
  const refreshPrompts = async (): Promise<void> => {
    await loadPrompts();
  };

  if (promptsList) {
    attachPullToRefresh(promptsList, {
      onRefresh: refreshPrompts,
      showLoading: showRefreshLoading,
      hideLoading: hideRefreshLoading,
    });
  }

  refreshPromptsBtn?.addEventListener('click', () => {
    showRefreshLoading();
    void refreshPrompts().finally(hideRefreshLoading);
  });

  // Desktop "New" dropdown (New prompt / Import skill)
  initNewMenu();
  // App shell Settings and Account menus, plus the offline guard for online-only links
  initShellMenu();
  initLoadErrorRetry();

  // New prompt button
  const newPromptBtn = document.getElementById('new-prompt-btn');
  newPromptBtn?.addEventListener('click', showNewPromptForm);

  // New prompt button (mobile)
  const newPromptBtnMobile = document.getElementById('new-prompt-btn-mobile');
  newPromptBtnMobile?.addEventListener('click', () => {
    closeMobileDrawer();
    showNewPromptForm();
  });

  // Import skill buttons (011-skill-packages)
  const importSkillBtn = document.getElementById('import-skill-btn');
  importSkillBtn?.addEventListener('click', importSkill);
  const importSkillBtnMobile = document.getElementById('import-skill-btn-mobile');
  importSkillBtnMobile?.addEventListener('click', () => {
    importSkill();
    closeMobileDrawer();
  });

  // Type filter (Prompts / Skills)
  document.querySelectorAll<HTMLSelectElement>('.item-type-filter').forEach((select) => {
    select.addEventListener('change', handleItemTypeFilter);
  });

  // New prompt floating action button (mobile, FR-006)
  const newPromptFab = document.getElementById('new-prompt-fab');
  newPromptFab?.addEventListener('click', showNewPromptForm);

  // Logout button
  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
      void logout(APP_COMPONENT);
    });
  }

  // Logout button (mobile)
  const logoutBtnMobile = document.getElementById('logout-btn-mobile');
  if (logoutBtnMobile) {
    logoutBtnMobile.addEventListener('click', () => {
      void logout(APP_COMPONENT);
    });
  }

  // Form handling
  const promptForm = document.getElementById('prompt-form');
  promptForm?.addEventListener('submit', (event) => {
    void handlePromptSubmit(event as SubmitEvent);
  });
  const cancelBtn = document.getElementById('cancel-btn-edit-modal');
  cancelBtn?.addEventListener('click', () => requestPromptEditorClose());
  const suggestTagsBtn = document.getElementById('suggest-tags-btn');
  suggestTagsBtn?.addEventListener('click', () => {
    void handleSuggestTags();
  });

  // Live validation (T-ACC025) for the prompt editor required fields.
  const titleInput = document.getElementById('prompt-title') as HTMLInputElement | null;
  if (titleInput) {
    const validate = () => {
      if (!titleInput.value.trim()) {
        showPromptFieldError(
          'prompt-title',
          'prompt-title-error',
          'validation.titleRequired',
          false,
          true
        );
      } else {
        clearPromptFieldError('prompt-title', 'prompt-title-error', true);
      }
    };
    titleInput.addEventListener('blur', validate);
    titleInput.addEventListener('input', () => {
      if (getPromptLiveValidationState('prompt-title')) {
        validate();
      }
    });
  }

  const contentInput = document.getElementById('prompt-content') as HTMLTextAreaElement | null;
  if (contentInput) {
    const validate = () => {
      if (!contentInput.value.trim()) {
        showPromptFieldError(
          'prompt-content',
          'prompt-content-error',
          'validation.contentRequired',
          false,
          true
        );
      } else {
        clearPromptFieldError('prompt-content', 'prompt-content-error', true);
      }
    };
    contentInput.addEventListener('blur', validate);
    contentInput.addEventListener('input', () => {
      if (getPromptLiveValidationState('prompt-content')) {
        validate();
      }
    });
  }

  // Category and tag filtering (desktop and mobile)
  const categoriesList = document.getElementById('categories-list');
  categoriesList?.addEventListener('click', handleCategoryFilter);
  const categoriesListMobile = document.getElementById('categories-list-mobile');
  categoriesListMobile?.addEventListener('click', (event) => {
    closeMobileDrawer();
    handleCategoryFilter(event);
  });

  const tagsList = document.getElementById('tags-list');
  tagsList?.addEventListener('click', handleTagFilter);
  const tagsListMobile = document.getElementById('tags-list-mobile');
  tagsListMobile?.addEventListener('click', (event) => {
    closeMobileDrawer();
    handleTagFilter(event);
  });
  initializeFilterListKeyboardNavigation();

  const favoritesFilter = document.getElementById('favorites-filter');
  favoritesFilter?.addEventListener('change', handleFavoritesFilter);
  const favoritesFilterMobile = document.getElementById('favorites-filter-mobile');
  favoritesFilterMobile?.addEventListener('change', handleFavoritesFilter);

  // "Shared with me" filter chip (007-prompt-sharing, US2). Inert in
  // anonymous mode (AUTH_ENABLED=false) — hideAuthOnlyElements() hides the
  // chip itself, so no listener guard is needed here.
  const sharedWithMeFilter = document.getElementById('shared-with-me-filter');
  sharedWithMeFilter?.addEventListener('change', handleSharedWithMeFilter);
  const sharedWithMeFilterMobile = document.getElementById('shared-with-me-filter-mobile');
  sharedWithMeFilterMobile?.addEventListener('change', handleSharedWithMeFilter);

  // Modal close
  const closeBtn = document.querySelector('.close');
  closeBtn?.addEventListener('click', hideModal);
  window.addEventListener('click', function (event) {
    const modal = document.getElementById('prompt-modal');
    if (event.target === modal) {
      hideModal();
    }
  });

  // Version history modal close buttons
  const closeVersionHistoryBtns = document.querySelectorAll('#close-version-history-btn');
  closeVersionHistoryBtns.forEach((btn) => {
    btn.addEventListener('click', hideVersionHistoryModal);
  });

  // Browser Back closes the topmost app view.
  window.addEventListener('popstate', () => {
    const versionHistoryModal = document.getElementById('version-history-modal');
    if (versionHistoryModal && !versionHistoryModal.classList.contains('hidden')) {
      hideVersionHistoryModal();
    } else {
      handlePromptEditorPopState();
    }
  });

  // Diff modal close
  const closeDiffBtn = document.getElementById('close-diff-btn');
  if (closeDiffBtn) {
    closeDiffBtn.addEventListener('click', hideDiffModal);
  }

  // Revert confirmation modal close
  const cancelRevertBtn = document.getElementById('cancel-revert-btn');
  if (cancelRevertBtn) {
    cancelRevertBtn.addEventListener('click', hideRevertConfirmationModal);
  }

  // Compare versions button
  const compareVersionsBtn = document.getElementById('compare-versions-btn');
  if (compareVersionsBtn) {
    compareVersionsBtn.addEventListener('click', () => {
      void showDiffModal();
    });
  }

  // Keyboard shortcuts
  document.addEventListener('keydown', handleKeyboardShortcuts);
  document.addEventListener('promptvault:open-keyboard-help', (event) => {
    const customEvent = event as CustomEvent<{ markHandled?: () => void }>;
    customEvent.detail?.markHandled?.();
    showKeyboardShortcutsHelpModal();
  });

  // Button keyboard activation (Enter and Space keys)
  // Enables keyboard accessibility for all buttons across the application
  document.addEventListener('keydown', (e) => {
    if (document.activeElement instanceof HTMLButtonElement) {
      const button = document.activeElement;
      // Enter and Space keys should activate buttons (standard keyboard behavior)
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        button.click();
      }
    }
  });

  // Add tooltips
  addTooltips();

  // Search functionality
  setupSearchEventListeners(clearAllFilters);

  // Tag autocomplete
  setupTagAutocomplete();

  // Empty state buttons
  const emptyStateNewPromptBtn = document.getElementById('empty-state-new-prompt-btn');
  emptyStateNewPromptBtn?.addEventListener('click', showNewPromptForm);
  document
    .getElementById('search-empty-new-prompt-btn')
    ?.addEventListener('click', showNewPromptForm);

  const emptyStateClearFiltersBtn = document.getElementById('empty-state-clear-filters-btn');
  emptyStateClearFiltersBtn?.addEventListener('click', clearAllFilters);

  // Load More button (pagination)
  const loadMoreBtn = document.getElementById('load-more-btn');
  loadMoreBtn?.addEventListener('click', () => {
    void loadMorePrompts();
  });

  // Page size selector (pagination)
  const pageSizeSelect = document.getElementById('page-size-select') as HTMLSelectElement | null;
  pageSizeSelect?.addEventListener('change', (event) => {
    const target = event.target as HTMLSelectElement | null;
    const value = Number(target?.value) as PageSize;
    setPaginationPageSize(value);
    void loadPrompts();
  });

  // Setup scroll indicators for scrollable containers
  setupScrollIndicators(document.getElementById('categories-list'));
  setupScrollIndicators(document.getElementById('tags-list'));
  setupScrollIndicators(document.getElementById('categories-list-mobile'));
  setupScrollIndicators(document.getElementById('tags-list-mobile'));
  // NOTE: tag autocomplete is absolutely positioned; wrapping it for scroll fades
  // would clip the dropdown. Keep it unwrapped so suggestions remain visible.
}

async function initializeApp(): Promise<void> {
  // Event listeners (safe to setup before auth)
  setupEventListeners();
  initializeBulkActions({
    loadPrompts,
    loadAvailableTags,
    loadTags,
  });

  // CRITICAL: Check authentication BEFORE loading any data
  // This prevents content flash before redirect
  await checkAdminAccess();

  // Only load data if authentication succeeded
  // (if auth failed, checkAdminAccess redirects to login)
  void loadPrompts();
  void loadCategories();
  void loadTags();
}

// Share modal targets a single prompt, so a fresh instance is built per
// open (and the previous one detached) rather than reused as a singleton —
// unlike the version-history modal, its content is keyed to `prompt.id`.
let shareModal: ReturnType<typeof createShareModal> | null = null;

function openShareModal(id: PromptId): void {
  const prompt = promptCache[id];
  if (!prompt) {
    reportAppIssue('openShareModal', new Error(`Prompt ${id} not found in cache`));
    return;
  }
  if (shareModal) {
    shareModal.element.remove();
  }
  shareModal = createShareModal(prompt);
  document.body.appendChild(shareModal.element);
  shareModal.open();
}

// Wire cross-module callbacks before anything runs.
setPromptElementHandlers({
  onCopy: (id: PromptId) => {
    void copyPrompt(id);
  },
  onEdit: (id: PromptId) => {
    void editPrompt(id);
  },
  onDelete: (id: PromptId) => {
    void deletePrompt(id);
  },
  onToggleFavorite: (id: PromptId) => {
    void toggleFavorite(id);
  },
  onShowHistory: (id: number) => {
    showVersionHistoryModal(id, promptCache[id]?.title);
  },
  onCopyWithVersion: (id: PromptId) => {
    void copyPromptWithVersion(id);
  },
  onShare: (id: PromptId) => {
    openShareModal(id);
  },
  onOpenSkill: (id: number) => {
    openSkill(id);
  },
});

setPromptEditorRefreshCallbacks({
  loadPrompts,
  loadTags,
  setPaginationControlsVisible,
});

setVersionRefreshCallbacks({
  loadPrompts,
  loadAvailableTags,
  loadTags,
});

// Mobile navigation drawer (hamburger, close, backdrop, focus trap) lives in
// mobile-nav.ts — see initMobileNav() wired in setupEventListeners() above.

initI18n(() => {
  try {
    updateStaticTranslations();
    void initializeApp();
  } catch (error) {
    reportAppIssue('initialize', error);
  }
});

// Initialize lazy loading on app start
initializeLazyLoading();

const appWindow = window as unknown as Window & {
  selectVersionForComparison: (versionId: string) => void;
  showRevertConfirmation: (versionId: string) => void;
  hideVersionHistoryModal: () => void;
  hideDiffModal: () => void;
  hideRevertConfirmationModal: () => void;
  hideBulkDeleteModal: () => void;
};

appWindow.selectVersionForComparison = selectVersionForComparison;
appWindow.showRevertConfirmation = showRevertConfirmation;
appWindow.hideVersionHistoryModal = hideVersionHistoryModal;
appWindow.hideDiffModal = hideDiffModal;
appWindow.hideRevertConfirmationModal = hideRevertConfirmationModal;
appWindow.hideBulkDeleteModal = hideBulkDeleteModal;
