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

test('mobile Pomodoro completes four intervals, restores a break, and starts a fresh cycle', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await openFocus(page);
  const before = await snapshot(page);
  await page.getByText('Timer preferences').click();
  await page.getByLabel('Start next Focus automatically').check();
  await expect.poll(async () => (await snapshot(page)).state.settings.autoStartFocus).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await button(page, 'Start').click();
  for (let i = 1; i <= 4; i++) {
    await expect(page.getByText(`Focus ${i} of 4`)).toBeVisible();
    await expect(button(page, 'Pause')).toBeVisible();
    await page.clock.fastForward(25 * minute);
    const label = i === 4 ? 'Long' : 'Short';
    await expect(page.getByText(`${label} break · ${i} of 4 complete`)).toBeVisible();
    await expect.poll(async () => (await snapshot(page)).timer?.completedFocus).toBe(i);
    if (i === 2) {
      await page.reload();
      await expect(page.getByText('Short break · 2 of 4 complete')).toBeVisible();
    }
    await expect(page.getByRole('timer')).toHaveText(i === 4 ? '15:00' : '05:00');
    await page.clock.fastForward((i === 4 ? 15 : 5) * minute - 1000);
    await expect(page.getByRole('timer')).toHaveText('00:01');
    await page.clock.runFor(1000);
  }
  await expect(page.getByText('Focus 1 of 4')).toBeVisible();
  await expect(button(page, 'Pause')).toBeVisible();
  await expect.poll(async () => (await snapshot(page)).timer?.completedFocus).toBe(0);
  const after = await snapshot(page);
  expect(after.state.focusSessions).toHaveLength(before.state.focusSessions.length + 4);
  expect(after.state.tasks[0].focusedMin).toBe(before.state.tasks[0].focusedMin + 100);
});

test('settings support manual breaks and Skip returns to the next idle Focus', async ({ page }) => {
  await openFocus(page);
  await button(page, 'Settings and sync').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Timer preferences').click();
  await dialog.getByLabel('Start breaks automatically').uncheck();
  await dialog.getByLabel('Short break (min)').fill('7');
  await dialog.getByText('Save Preferences').click();
  await button(page, 'Start').click();
  await page.clock.fastForward(25 * minute);
  await expect(page.getByRole('timer')).toHaveText('07:00');
  await expect(button(page, 'Start')).toBeVisible();
  await button(page, 'Skip').click();
  await expect(page.getByText('Focus 2 of 4')).toBeVisible();
  await expect(page.getByRole('timer')).toHaveText('25:00');
  await expect(button(page, 'Start')).toBeVisible();
});

test('hidden deadlines notify once each, release the screen and wait for a fresh Focus', async ({ page, context }) => {
  await context.grantPermissions(['notifications']);
  await page.addInitScript(() => {
    const events: string[] = [];
    const record = (name: string) => {
      events.push(name);
      document.documentElement.dataset.timerEvents = events.join(',');
    };
    Object.defineProperty(navigator, 'wakeLock', { value: {
      request: async () => {
        record('wake');
        return Object.assign(new EventTarget(), { release: async () => record('release') });
      },
    } });
    // Exercise the installed service worker path without displaying an OS notification.
    ServiceWorkerRegistration.prototype.showNotification = async title => record(title);
    Object.defineProperty(document, 'hidden', { get: () => document.documentElement.dataset.hide === 'yes' });
    Object.defineProperty(document, 'visibilityState', { get: () => document.hidden ? 'hidden' : 'visible' });
  });
  await openFocus(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  const events = () => page.evaluate(() => document.documentElement.dataset.timerEvents);
  await page.getByText('Timer preferences').click();
  await page.getByLabel('Keep screen awake').check();
  await page.getByLabel('Start next Focus automatically').check();
  await page.getByLabel('Background alerts').check();
  await button(page, 'Start').click();
  await expect(page.getByText('Keeping screen awake')).toBeVisible();
  await page.evaluate(() => {
    document.documentElement.dataset.hide = 'yes';
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(events).toBe('wake,release');
  await page.clock.fastForward(25 * minute);
  await expect.poll(events).toBe('wake,release,Focus complete');
  await page.clock.fastForward(5 * minute);
  await expect.poll(events).toBe('wake,release,Focus complete,Break complete');
  await page.evaluate(() => {
    document.documentElement.dataset.hide = 'no';
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pageshow'));
  });
  await expect(page.getByText('Focus 2 of 4')).toBeVisible();
  await expect(button(page, 'Start')).toBeVisible();
  expect(await events()).toBe('wake,release,Focus complete,Break complete');
});
