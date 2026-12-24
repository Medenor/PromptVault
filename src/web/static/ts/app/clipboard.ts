/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

/**
 * Copying text that is still being fetched. Safari only lets a page write to
 * the clipboard during the click itself, so the write starts at once with a
 * ClipboardItem holding a promise of the text.
 */

/** Whether a copy can start before its text is here. */
export function canDeferCopy(): boolean {
  return typeof ClipboardItem === 'function' && typeof navigator.clipboard?.write === 'function';
}

/** Call synchronously from a click. Rejects if the fetch or the write fails. */
export async function writePendingText(pending: Promise<string>): Promise<void> {
  const blob = pending.then((text) => new Blob([text], { type: 'text/plain' }));
  // The clipboard reads the same promise; this only covers it not doing so.
  blob.catch(() => undefined);
  await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
}
