/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { confirmAsync } from '@/utils/dialogs';
import {
  confirmPromptEditorDiscard,
  endPromptEditorSession,
  hasUnsavedPromptChanges,
  startPromptEditorSession,
} from '../prompt-editor-guard';

vi.mock('@/utils/i18n', () => ({ t: (key: string) => key }));
vi.mock('@/utils/dialogs', () => ({ confirmAsync: vi.fn() }));

describe('prompt editor discard guard', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    document.body.innerHTML = `
      <form id="prompt-form">
        <input id="prompt-title" name="title" value="Loaded title">
        <textarea id="prompt-content" name="prompt">Loaded body</textarea>
        <select id="prompt-category" name="category"><option value="">None</option><option>Writing</option></select>
        <input id="prompt-tags" type="hidden" name="tags" value="loaded">
        <input id="prompt-tags-input">
        <input id="semantic-version" name="semantic_version" value="1.0.0">
        <input id="commit-message" name="commit_message">
      </form>`;
    startPromptEditorSession();
  });

  afterEach(() => {
    endPromptEditorSession();
  });

  it.each([
    ['prompt-title', 'New title'],
    ['prompt-content', 'New body'],
    ['prompt-category', 'Writing'],
    ['prompt-tags', 'loaded, added'],
    ['prompt-tags-input', 'uncommitted'],
    ['semantic-version', '1.1.0'],
    ['commit-message', 'Version notes'],
  ])('tracks %s and clears its dirty state when reverted', (id, value) => {
    const field = document.getElementById(id) as HTMLInputElement;
    const original = field.value;
    expect(hasUnsavedPromptChanges()).toBe(false);
    field.value = value;
    expect(hasUnsavedPromptChanges()).toBe(true);
    field.value = original;
    expect(hasUnsavedPromptChanges()).toBe(false);
  });

  it('only cancels beforeunload for an active draft', () => {
    const beforeUnload = (): boolean =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
    expect(beforeUnload()).toBe(true);
    (document.getElementById('prompt-title') as HTMLInputElement).value = 'New title';
    expect(beforeUnload()).toBe(false);
    endPromptEditorSession();
    expect(beforeUnload()).toBe(true);
  });

  it('keeps the first exit action while the dialog is open', async () => {
    (document.getElementById('prompt-title') as HTMLInputElement).value = 'New title';
    const confirm = vi.mocked(confirmAsync);
    confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const firstExit = vi.fn();
    const secondExit = vi.fn();

    const pending = confirmPromptEditorDiscard(firstExit);
    await confirmPromptEditorDiscard(secondExit);
    await pending;
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(firstExit).not.toHaveBeenCalled();
    expect(secondExit).not.toHaveBeenCalled();

    await confirmPromptEditorDiscard(firstExit);
    expect(firstExit).toHaveBeenCalledTimes(1);
  });

  it('allows an unchanged editor to leave immediately', async () => {
    const leave = vi.fn();
    await confirmPromptEditorDiscard(leave);
    expect(leave).toHaveBeenCalledTimes(1);
    expect(confirmAsync).not.toHaveBeenCalled();
  });
});
