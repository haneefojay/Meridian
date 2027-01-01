import { expect, test, type Page } from '@playwright/test';
import type { Snapshot } from '../src/lib/workspaceDb';

const minute = 60_000;
const start = new Date('2026-06-01T12:00:00Z');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function snapshot(page: Page): Promise<Snapshot> {
  return page.evaluate(() => new Promise<Snapshot>((resolve, reject) => {
    const request = indexedDB.open('meridian');
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction('workspace').objectStore('workspace').get('current');
      read.onsuccess = () => resolve(read.result);
      read.onerror = () => reject(read.error);
      db.close();
    };
    request.onerror = () => reject(request.error);
  }));
}

async function openFocus(page: Page) {
  await page.clock.install({ time: new Date(start.getTime() - minute) });
  await page.clock.pauseAt(start);
  await page.goto('/?view=focus');
  await expect(page.getByRole('timer')).toHaveText('25:00');
}

test('paused countdown survives reload, delayed ticks and duplicate lifecycle events', async ({ page }) => {
  await openFocus(page);
  const before = await snapshot(page);
  await button(page, '15m').click();
  await button(page, 'Start').click();
  await expect(page.getByText('Saved locally')).toBeVisible();
  const running = await snapshot(page);
  await page.clock.fastForward(5 * minute + 123);
  await expect(page.getByRole('timer')).toHaveText('10:00');
  expect((await snapshot(page)).revision).toBe(running.revision);
  await button(page, 'Pause').click();
  await expect(page.getByText('Saved locally')).toBeVisible();
  await page.clock.fastForward(3 * minute);
  await page.reload();
  await expect(page.getByRole('timer')).toHaveText('10:00');
  await button(page, 'Resume').click();
  await expect(page.getByText('Saved locally')).toBeVisible();
  await page.clock.fastForward(40 * minute);
  await page.evaluate(() => {
    window.dispatchEvent(new Event('pageshow'));
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
  });
  await expect(button(page, 'Start')).toBeVisible();
  await expect(page.getByText('Saved locally')).toBeVisible();
  await page.reload();
  await expect(button(page, 'Start')).toBeVisible();
  const after = await snapshot(page);
  expect(after.state.focusSessions).toHaveLength(before.state.focusSessions.length + 1);
  expect(after.state.focusSessions.at(-1)).toMatchObject({
    minutes: 15, taskId: 't1', completedAtMs: start.getTime() + 18 * minute,
  });
  expect(after.state.tasks[0].focusedMin).toBe(before.state.tasks[0].focusedMin + 15);
});

test('restores running Flow on mobile, preserves it across a manual log and Zen mode', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await openFocus(page);
  const before = await snapshot(page);
  await button(page, 'Flow').click();
  await button(page, 'Start').click();
  await expect.poll(async () => (await snapshot(page)).timer?.startedAtMs).toBe(start.getTime());
  await page.clock.fastForward(65 * minute + 7000);
  await page.reload();
  await expect(page.getByRole('timer')).toHaveText('01:05:07');
  await button(page, 'Log Session').click();
  await button(page, 'Save Session').click();
  await button(page, 'Zen Mode').click();
  await page.clock.fastForward(2000);
  await expect(page.getByRole('timer')).toHaveText('01:05:09');
  await button(page, 'Pause').click();
  await page.clock.fastForward(2 * minute);
  await button(page, 'Done').click();
  await expect.poll(async () => (await snapshot(page)).state.focusSessions.length).toBe(before.state.focusSessions.length + 2);
  const after = await snapshot(page);
  expect(after.state.focusSessions.slice(-2).map(s => [s.minutes, s.taskId])).toEqual([[30, null], [65, 't1']]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('a closed countdown is reconciled once on startup even on another route', async ({ page, context }) => {
  await openFocus(page);
  const before = await snapshot(page);
  await page.keyboard.press('Space');
  await expect(button(page, 'Pause')).toBeVisible();
  await expect(page.getByText('Saved locally')).toBeVisible();
  const other = await context.newPage();
  await page.close();
  await other.clock.setFixedTime(new Date(start.getTime() + 4 * 60 * minute));
  await other.goto('/?view=today');
  await expect(other.getByText('Logged 25m focus session')).toBeVisible();
  await other.reload();
  await expect(other.locator('h1').first()).toBeVisible();
  const after = await snapshot(other);
  expect(after.state.focusSessions).toHaveLength(before.state.focusSessions.length + 1);
  expect(after.state.focusSessions.at(-1)?.completedAtMs).toBe(start.getTime() + 25 * minute);
  expect(after.timer?.runId).toBeNull();
});

test('two open tabs share pause and reset without creating a session', async ({ page, context }) => {
  await openFocus(page);
  const other = await context.newPage();
  await openFocus(other);
  const before = await snapshot(page);
  await button(page, 'Start').click();
  await expect(button(other, 'Pause')).toBeVisible();
  await other.clock.fastForward(3 * minute);
  await button(other, 'Pause').click();
  await expect(page.getByRole('timer')).toHaveText('22:00');
  await button(page, 'Reset').click();
  await expect(other.getByRole('timer')).toHaveText('25:00');
  expect((await snapshot(other)).state.focusSessions).toEqual(before.state.focusSessions);
});

test('a large visible clock adjustment pauses for review without logging invented work', async ({ page }) => {
  await openFocus(page);
  const before = await snapshot(page);
  await button(page, 'Start').click();
  await page.clock.fastForward(2 * minute);
  await expect(page.getByRole('timer')).toHaveText('23:00');
  await page.clock.setSystemTime(new Date(start.getTime() + 60 * minute));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('alert')).toContainText('Clock changed');
  await expect(button(page, 'Resume')).toBeVisible();
  await expect(page.getByRole('timer')).toHaveText('23:00');
  expect((await snapshot(page)).state.focusSessions).toEqual(before.state.focusSessions);
});

test('restores an unexpired countdown and reconciles a break without work credit', async ({ page }) => {
  await openFocus(page);
  const before = await snapshot(page);
  await button(page, 'Short Break').click();
  await button(page, 'Start').click();
  await expect(page.getByText('Saved locally')).toBeVisible();
  await page.clock.fastForward(2 * minute);
  await page.reload();
  await expect(page.getByRole('timer')).toHaveText('03:00');
  await page.clock.fastForward(3 * minute);
  await expect(page.getByText('Break complete')).toBeVisible();
  expect((await snapshot(page)).state.focusSessions).toEqual(before.state.focusSessions);
});
