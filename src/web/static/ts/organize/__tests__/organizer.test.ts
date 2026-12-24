/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import i18next from 'i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '@/utils/api';
import { changeLanguage } from '@/utils/i18n';
import { showNotification } from '@/utils/notifications';
import en from '../../../locales/en.json';
import fr from '../../../locales/fr.json';
import { mergeSources, mountOrganizer, normalizeHex } from '../organizer';

vi.mock('@/utils/api', () => ({ apiFetch: vi.fn() }));
vi.mock('@/utils/notifications', () => ({ showNotification: vi.fn() }));

afterEach(() => {
  document.body.replaceChildren();
  vi.resetAllMocks();
});

describe('mergeSources', () => {
  it('keeps every selected id except the target', () => {
    expect(mergeSources([1, 2, 3], 2)).toEqual([1, 3]);
  });

  it('returns the selection unchanged when the target is outside it', () => {
    expect(mergeSources([4], 9)).toEqual([4]);
  });

  it('is empty when only the target is selected', () => {
    expect(mergeSources([5], 5)).toEqual([]);
  });
});

describe('normalizeHex', () => {
  it('upper-cases valid hex values and adds the hash', () => {
    expect(normalizeHex('3b82f6')).toBe('#3B82F6');
    expect(normalizeHex('#abcdef')).toBe('#ABCDEF');
  });

  it('falls back to grey for tokens and empty values', () => {
    expect(normalizeHex('blue-500')).toBe('#6B7280');
    expect(normalizeHex(null)).toBe('#6B7280');
  });
});

describe('removing a color', () => {
  it.each([
    ['category', 'categories'],
    ['tag', 'tags'],
  ] as const)('clears the stored color for a %s and restores focus', async (kind, path) => {
    await i18next.init({
      lng: 'en',
      fallbackLng: 'en',
      resources: { en: { translation: en }, fr: { translation: fr } },
    });
    const root = document.createElement('div');
    document.body.append(root);
    const items = [
      { id: 1, name: 'Release notes', color: '#22c55e', usage_count: 0 },
      { id: 2, name: 'Drafts', color: null, usage_count: 0 },
    ];
    vi.mocked(apiFetch)
      .mockResolvedValueOnce({ items })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ items: [{ ...items[0], color: null }, items[1]] });

    mountOrganizer(root, kind);
    const findRemoveButton = () => root.querySelector<HTMLButtonElement>('button[aria-labelledby]');
    await vi.waitFor(() => expect(findRemoveButton()).not.toBeNull());
    const button = findRemoveButton()!;
    const label = document.getElementById(button.getAttribute('aria-labelledby')!);
    expect(root.querySelectorAll('button[aria-labelledby]')).toHaveLength(1);
    expect(label?.textContent).toBe('Remove color from Release notes');
    await changeLanguage('fr');
    expect(button.firstElementChild?.textContent).toBe('Supprimer la couleur');
    expect(label?.textContent).toBe('Supprimer la couleur de Release notes');

    button.focus();
    button.click();
    expect(apiFetch).toHaveBeenCalledWith(`/api/${path}/1`, {
      method: 'PUT',
      body: '{"color":null}',
    });
    await vi.waitFor(() => expect(findRemoveButton()).toBeNull());
    const picker = root.querySelector<HTMLInputElement>('input[type="color"]');
    expect(picker?.value).toBe('#6b7280');
    expect(document.activeElement).toBe(picker);
    expect(showNotification).toHaveBeenCalledWith('Couleur de Release notes supprimée.', 'success');
  });
});
