// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { test } from '../e2e/fixtures/auth';
import { buildZip } from '../e2e/helpers/zip';

// A large skill (#360): the instructions come first; the file list and the raw
// SKILL.md follow, and Copy works on a click made before the text has arrived.
const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
};

for (const [device, viewport] of Object.entries(VIEWPORTS)) {
  test.describe(`large skill, ${device} width`, () => {
    test.use({ viewport, serviceWorkers: 'block' });

    test('reads, copies, browses by keyboard and opens an attachment', async ({
      page,
      context,
    }) => {
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      const name = `large-${randomUUID().slice(0, 8)}`;
      // Over the size that travels with the instructions, with non-ASCII text.
      const skillMd = `---\nname: ${name}\ndescription: Large.\n---\n# Large skill\n\n${'Une étape détaillée. '.repeat(5000)}\n`;
      const files: Record<string, string> = { [`${name}/SKILL.md`]: skillMd };
      for (let i = 0; i < 60; i += 1) {
        files[`${name}/references/note-${String(i).padStart(2, '0')}.md`] = `Note number ${i}\n`;
      }
      const imported = await page.request.post('/api/skills/import', {
        multipart: {
          archive: { name: `${name}.zip`, mimeType: 'application/zip', buffer: buildZip(files) },
        },
      });
      expect(imported.ok()).toBe(true);
      const skillId = ((await imported.json()) as { skill: { id: number } }).skill.id;

      let release = (): void => undefined;
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route(new RegExp(`/api/skills/${skillId}/(files|skill-md)$`), async (route) => {
        await held;
        await route.continue();
      });

      try {
        await page.goto(`/skills/${skillId}`);
        const detail = page.locator('#reading-pane .pane-skill');
        const instructions = detail.locator('.skill-instructions');
        await expect(instructions.locator('h1')).toHaveText('Large skill');
        await expect(detail.locator('.pane-facts')).toContainText('61');
        await expect(detail.locator('.skill-files-loading')).toBeVisible();
        const top = await instructions.evaluate((el) => el.getBoundingClientRect().top);

        // One click, before the text is here.
        await detail.locator('.skill-copy-btn').click();
        release();
        await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(skillMd);

        const tree = detail.locator('[role="tree"]');
        await expect(tree).toBeAttached();
        expect(await instructions.evaluate((el) => el.getBoundingClientRect().top)).toBe(top);
        await expect(detail.locator('.viewer-name')).toHaveText('SKILL.md');
        await expect(detail.locator('.viewer-text')).toContainText('Une étape détaillée.');

        await tree.locator('[role="treeitem"][tabindex="0"]').focus();
        await page.keyboard.press('Home');
        await expect(tree.locator('[data-path="references"]')).toBeFocused();
        await page.keyboard.press('ArrowRight'); // expand
        await page.keyboard.press('ArrowRight'); // into the folder
        await page.keyboard.press('ArrowDown');
        const second = tree.locator('[data-path="references/note-01.md"]');
        await expect(second).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(detail.locator('.viewer-name')).toHaveText('references/note-01.md');
        await expect(detail.locator('.viewer-text')).toHaveText('Note number 1\n');
      } finally {
        await page.request.delete(`/api/skills/${skillId}`);
      }
    });
  });
}
