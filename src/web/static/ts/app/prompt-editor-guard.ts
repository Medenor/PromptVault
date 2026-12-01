/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { confirmAsync } from '@/utils/dialogs';
import { t } from '@/utils/i18n';

interface EditorSession {
  baseline: string;
  saving: boolean;
}

let session: EditorSession | null = null;
let confirmingDiscard = false;

export function readPromptEditorFields(): string {
  const form = document.querySelector<HTMLFormElement>('#prompt-form');
  const pendingTags = document.querySelector<HTMLInputElement>('#prompt-tags-input');
  return JSON.stringify([form ? Array.from(new FormData(form).entries()) : [], pendingTags?.value]);
}

export function startPromptEditorSession(): void {
  session = { baseline: readPromptEditorFields(), saving: false };
  window.addEventListener('beforeunload', warnBeforeUnload);
}

export function endPromptEditorSession(): void {
  session = null;
  window.removeEventListener('beforeunload', warnBeforeUnload);
}

export function getPromptEditorSession(): EditorSession | null {
  return session;
}

export function hasUnsavedPromptChanges(): boolean {
  return session !== null && session.baseline !== readPromptEditorFields();
}

function warnBeforeUnload(event: BeforeUnloadEvent): void {
  if (hasUnsavedPromptChanges()) {
    event.preventDefault();
    event.returnValue = true;
  }
}

export function isConfirmingPromptDiscard(): boolean {
  return confirmingDiscard;
}

export async function confirmPromptEditorDiscard(action: () => void): Promise<void> {
  if (confirmingDiscard) return;
  if (!hasUnsavedPromptChanges()) {
    action();
    return;
  }

  const currentSession = session;
  confirmingDiscard = true;
  let discard: boolean;
  try {
    discard = await confirmAsync({
      title: t('prompt.unsavedChangesTitle'),
      message: t('prompt.unsavedChangesMessage'),
      cancelLabel: t('prompt.keepEditing'),
      showClose: false,
      confirmLabel: t('prompt.discardChanges'),
    });
  } finally {
    confirmingDiscard = false;
  }
  if (discard && session === currentSession) action();
}
