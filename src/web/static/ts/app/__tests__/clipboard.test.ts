/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { canDeferCopy, writePendingText } from '../clipboard';

class FakeClipboardItem {
  constructor(readonly items: Record<string, Promise<Blob>>) {}
}

afterEach(() => vi.unstubAllGlobals());

function stubClipboard(write: unknown): void {
  vi.stubGlobal('ClipboardItem', FakeClipboardItem);
  Object.assign(navigator, { clipboard: { write } });
}

describe('canDeferCopy', () => {
  it('needs both ClipboardItem and clipboard.write', () => {
    stubClipboard(vi.fn());
    expect(canDeferCopy()).toBe(true);
    Object.assign(navigator, { clipboard: undefined });
    expect(canDeferCopy()).toBe(false);
    stubClipboard(vi.fn());
    vi.stubGlobal('ClipboardItem', undefined);
    expect(canDeferCopy()).toBe(false);
  });
});

describe('writePendingText', () => {
  it('writes before the text is here, as plain text', async () => {
    let item: FakeClipboardItem | undefined;
    const write = vi.fn((items: FakeClipboardItem[]) => {
      item = items[0];
      return Promise.resolve();
    });
    stubClipboard(write);
    let resolve: (text: string) => void = () => undefined;
    const done = writePendingText(new Promise<string>((r) => (resolve = r)));
    expect(write).toHaveBeenCalledTimes(1);
    resolve('héllo');
    const blob = await item!.items['text/plain']!;
    expect(blob.type).toBe('text/plain');
    expect(blob.size).toBe(6);
    await done;
  });

  it('rejects when the text cannot be fetched', async () => {
    stubClipboard(async (items: FakeClipboardItem[]) => {
      await items[0]!.items['text/plain'];
    });
    await expect(writePendingText(Promise.reject(new Error('offline')))).rejects.toThrow('offline');
  });
});
