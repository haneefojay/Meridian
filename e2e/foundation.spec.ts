import { expect, test } from '@playwright/test';
import { legacyFixture } from '../tests/fixtures';

const key = 'meridian_pwa_state_v1';

test('migrates a v1 workspace, persists edits and opens all seven mobile views', async ({ page }) => {
  const raw = JSON.stringify(legacyFixture());
  await page.addInitScript(({ key, raw }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, raw);
  }, { key, raw });
  const errors: Error[] = [];
  page.on('pageerror', error => errors.push(error));
  await page.goto('/');
  await expect(page.locator('h1').first()).toContainText('Ada');
  const intention = page.getByPlaceholder('What single outcome makes today a win?');
  await intention.fill('Backup tested');
  await expect(page.getByText('Saved locally')).toBeVisible();
  await page.reload();
  await expect(intention).toHaveValue('Backup tested');
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe(raw);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    for (const view of ['today', 'tasks', 'habits', 'focus', 'notes', 'finance', 'goals']) {
      await page.goto('/?view=' + view);
      await expect(page.locator('h1').first()).toContainText(view === 'today' ? 'Ada' : new RegExp(view, 'i'));
      expect(await page.evaluate(() => document.documentElement.scrollWidth), view).toBeLessThanOrEqual(width);
    }
  }
  expect(errors).toEqual([]);
});

test('corruption opens recovery and leaves the original bytes available', async ({ page }) => {
  await page.addInitScript(key => localStorage.setItem(key, '{broken'), key);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Workspace recovery' })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByText('Export legacy data').click();
  expect((await download).suggestedFilename()).toBe('meridian-legacy.json');
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe('{broken');
});

test('reports stale tabs and detects subsequent writes by legacy clients', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByText('Saved locally')).toBeVisible();
  const other = await context.newPage();
  await other.goto('/');
  await expect(other.getByText('Saved locally')).toBeVisible();
  await page.getByPlaceholder('What single outcome makes today a win?').fill('Keep this one');
  await expect(other.getByRole('alert')).toContainText('Another tab');
  await other.getByPlaceholder('What single outcome makes today a win?').fill('Conflicting change');
  await expect(other.getByRole('alert')).toContainText('Changes not saved');
  await other.evaluate(key => localStorage.setItem(key, '{}'), key);
  await expect(page.getByText('Export old copy')).toBeVisible();
  await page.reload();
  await expect(page.getByPlaceholder('What single outcome makes today a win?')).toHaveValue('Keep this one');
});

test('mobile replacement keeps a recovery copy and supports a validated JSON restore', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/');
  const settings = async () => {
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByText('Settings, Backup & Sync').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  };
  await settings();
  page.on('dialog', dialog => dialog.accept());
  await page.getByText('Start Blank').click();
  await expect(page.getByText(/0\/0 habits/)).toBeVisible();
  await settings();
  const download = page.waitForEvent('download');
  await page.getByText('Export previous workspace').click();
  expect((await download).suggestedFilename()).toBe('meridian-previous.json');
  await page.locator('input[type=file]').setInputFiles({
    name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(legacyFixture())),
  });
  await expect(page.locator('h1').first()).toContainText('Ada');
  await page.reload();
  await expect(page.locator('h1').first()).toContainText('Ada');
});

test('offers a legacy export when IndexedDB is unavailable', async ({ page }) => {
  await page.addInitScript(({ key, raw }) => {
    localStorage.setItem(key, raw);
    Object.defineProperty(window, 'indexedDB', { value: undefined });
  }, { key, raw: JSON.stringify(legacyFixture()) });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Workspace recovery' })).toBeVisible();
  await expect(page.getByText('Export legacy data')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('meridian_indexeddb_initialized'))).toBeNull();
});

test('a warmed offline shell reads and commits local edits', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect(page.getByText('Saved locally')).toBeVisible();
  await page.waitForFunction(async () => {
    const script = document.querySelector<HTMLScriptElement>('script[src]');
    return script && !!await caches.match(script.src);
  });
  await context.setOffline(true);
  await page.reload();
  const intention = page.getByPlaceholder('What single outcome makes today a win?');
  await intention.fill('Offline edit');
  await expect(page.getByText('Saved locally')).toBeVisible();
  await page.reload();
  await expect(intention).toHaveValue('Offline edit');
});
