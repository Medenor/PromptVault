/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { execFile } from 'node:child_process';
import { appendFile, cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';

const run = promisify(execFile);
const localePath = 'src/web/static/locales/en.json';
const shell = `<!doctype html>
<h1>Library</h1>
<p id="translation"></p>
<script>
  fetch('/static/locales/en.json')
    .then((response) => response.json())
    .then((locale) => {
      document.querySelector('#translation').textContent =
        locale.serviceWorkerTest?.updated ?? 'serviceWorkerTest.updated';
    });
</script>`;

test('a locale deployment updates the worker and keeps the library shell usable offline', async ({
  page,
  context,
}) => {
  const workspace = await mkdtemp(join(tmpdir(), 'promptvault-worker-'));
  let worker = '';
  let locale = '';
  const server = createServer((request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    switch (request.url) {
      case '/sw.js':
        response.setHeader('Content-Type', 'text/javascript');
        response.end(worker);
        break;
      case '/static/locales/en.json':
        response.setHeader('Content-Type', 'application/json');
        response.end(locale);
        break;
      case '/':
        response.setHeader('Content-Type', 'text/html');
        response.end(shell);
        break;
      default:
        response.writeHead(404).end();
    }
  });

  async function buildWorker(): Promise<string> {
    await run(process.execPath, [resolve('node_modules/vite/bin/vite.js'), 'build'], {
      cwd: workspace,
    });
    return readFile(join(workspace, 'dist/static/sw.js'), 'utf8');
  }

  try {
    // Match the frontend-builder inputs and build in a directory with no Git metadata.
    for (const path of [
      'package.json',
      'vite.config.ts',
      'postcss.config.js',
      'tailwind.config.ts',
      'src/web/static',
      'src/web/templates',
    ]) {
      await cp(path, join(workspace, path), { recursive: true });
    }
    await symlink(resolve('node_modules'), join(workspace, 'node_modules'), 'junction');
    locale = await readFile(join(workspace, localePath), 'utf8');
    worker = await buildWorker();
    expect(worker).toMatch(/\b[a-f0-9]{64}\b/);
    expect(await buildWorker()).toBe(worker);

    await appendFile(join(workspace, 'src/web/static/ts/app.ts'), '\nvoid Date.now();\n');
    expect(await buildWorker()).toBe(worker);

    for (const asset of ['theme.js', 'manifest.json', 'favicon.png', 'ts/sw.ts']) {
      const path = join(workspace, 'src/web/static', asset);
      const original = await readFile(path);
      await appendFile(path, '\n');
      expect(await buildWorker(), asset).not.toBe(worker);
      await writeFile(path, original);
    }
    const image = join(workspace, 'src/web/static/images/test.png');
    await cp(join(workspace, 'src/web/static/favicon.png'), image);
    expect(await buildWorker(), 'new image').not.toBe(worker);
    await rm(image);

    await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening));
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Test server has no TCP address');
    }
    await page.goto(`http://127.0.0.1:${address.port}/`);
    await page.evaluate(() => navigator.serviceWorker.register('/sw.js').then(() => undefined));
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await expect(page.locator('#translation')).toHaveText('serviceWorkerTest.updated');
    const oldCaches = await page.evaluate(() => caches.keys());
    expect(oldCaches).toHaveLength(1);

    const translated = 'Updated translation';
    locale = JSON.stringify({ ...JSON.parse(locale), serviceWorkerTest: { updated: translated } });
    await writeFile(join(workspace, localePath), locale);
    const updatedWorker = await buildWorker();
    expect(updatedWorker).not.toBe(worker);
    worker = updatedWorker;

    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      const changed = new Promise<void>((resolve) => {
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), {
          once: true,
        });
      });
      await Promise.all([changed, registration.update()]);
    });
    await expect
      .poll(() => page.evaluate(() => caches.keys()), { message: 'Old worker cache evicted' })
      .not.toContain(oldCaches[0]);

    await page.reload();
    await expect(page.locator('#translation')).toHaveText(translated);

    // Revalidation also updates the cache if the asset changes before the worker.
    const revalidated = 'Refreshed translation';
    locale = JSON.stringify({ ...JSON.parse(locale), serviceWorkerTest: { updated: revalidated } });
    await expect
      .poll(() => page.evaluate(() => fetch('/static/locales/en.json').then((r) => r.json())))
      .toMatchObject({ serviceWorkerTest: { updated: revalidated } });

    await context.setOffline(true);
    const offline = await page.reload();
    expect(offline?.fromServiceWorker()).toBe(true);
    await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible();
    await expect(page.locator('#translation')).toHaveText(revalidated);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((closed) => server.close(() => closed()));
    await rm(workspace, { recursive: true, force: true });
  }
});
