import { expect, test, type Page } from '@playwright/test';
import { createBlankState } from '../src/lib/seed';

test.use({ timezoneId: 'UTC', viewport: { width: 320, height: 740 } });

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const saved = (page: Page) => expect(page.getByText('Saved locally')).toBeAttached();
const at = (day: string) => new Date(day + 'T12:00:00Z');

async function advance(page: Page, day: string) {
  await saved(page);
  await page.clock.setFixedTime(at(day));
  await page.reload();
  await saved(page);
}

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth &&
    [...document.querySelectorAll<HTMLElement>('[role="dialog"], dialog, .task-modes, .schedule-row')]
      .every(el => el.scrollWidth <= el.clientWidth))).toBe(true);
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(at('2026-01-30'));
  await page.addInitScript(raw => {
    if (!localStorage.getItem('meridian_pwa_state_v1')) localStorage.setItem('meridian_pwa_state_v1', raw);
  }, JSON.stringify(createBlankState()));
  await page.goto('/?view=tasks');
  await saved(page);
});

test('mobile monthly series survives skipped dates, pause, resume and end', async ({ page }) => {
  await button(page, 'Recurring').click();
  await button(page, 'New series').click();
  await page.getByLabel('Task', { exact: true }).fill('Monthly close');
  await page.getByLabel('Repeat').selectOption('monthly');
  await page.getByLabel('Start date').fill('2026-01-31');
  expect(await page.locator('.schedule-dates time').evaluateAll(dates => dates.map(el => el.getAttribute('datetime'))))
    .toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
  await fits(page);
  await button(page, 'Save recurring task').click();
  const series = page.getByRole('button', { name: /Monthly close/ });
  await expect(series).toContainText('Next due 2026-01-31');
  await fits(page);
  await series.click();
  await fits(page);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await series.click();
  page.once('dialog', d => d.accept());
  await button(page, 'Skip next').click();
  await expect(series).toContainText('Next due 2026-02-28');
  await advance(page, '2026-02-28');
  await expect(page.getByText('Monthly close', { exact: true })).toHaveCount(1);
  await button(page, 'Recurring').click();
  await series.click();
  await button(page, 'Pause series').click();
  await expect(series).toContainText('Paused');
  await advance(page, '2026-04-01');
  await expect(page.getByText('Monthly close', { exact: true })).toHaveCount(1);
  await button(page, 'Recurring').click();
  await series.click();
  await button(page, 'Resume series').click();
  await expect(series).toContainText('Next due 2026-04-30');
  await series.click();
  page.once('dialog', d => d.accept());
  await button(page, 'End series').click();
  await expect(series).toContainText('Ended');
  await advance(page, '2026-06-30');
  await expect(page.getByText('Monthly close', { exact: true })).toHaveCount(1);
});

test('convert an open task, edit one or future occurrences, archive and restore offline', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await saved(page);
  await page.waitForFunction(async () => {
    const script = document.querySelector<HTMLScriptElement>('script[src]');
    return script && !!await caches.match(script.src);
  });
  await context.setOffline(true);
  await button(page, 'New Task').click();
  await page.getByLabel('Task', { exact: true }).fill('Morning walk');
  await button(page, 'Save Task').click();
  await page.getByText('Morning walk', { exact: true }).click();
  await page.getByPlaceholder('Add a subtask…').fill('Bring water');
  await button(page, 'Add subtask').click();
  await button(page, 'Toggle Bring water').click();
  await button(page, 'Make recurring').click();
  await button(page, 'Start series').click();
  await page.getByLabel('Task title').fill('Walk today');
  await button(page, 'Manage series').click();
  await button(page, 'Edit future tasks').click();
  await page.getByRole('dialog', { name: 'Recurring task' }).getByLabel('Task title').fill('Daily walk');
  await fits(page);
  await button(page, 'Save changes').click();
  await button(page, 'Close').click();
  await expect(page.getByText('Walk today')).toBeVisible();
  await expect(page.getByText(/1\/1 subtasks/)).toBeVisible();
  await button(page, 'Toggle complete').click();
  await button(page, 'Clear done').click();
  await advance(page, '2026-01-31');
  await expect(page.getByText('Daily walk')).toBeVisible();
  await expect(page.getByText(/0\/1 subtasks/)).toBeVisible();
  await button(page, 'Archive').click();
  await page.getByLabel('Filter tasks').fill('walk');
  await expect(page.getByText(/Scheduled 2026-01-30/)).toBeVisible();
  await button(page, 'Restore Walk today').click();
  await button(page, 'List').click();
  await expect(page.getByText('Walk today')).toBeVisible();
  await page.getByText('Daily walk').click();
  await button(page, 'Manage series').click();
  await button(page, 'Edit this and future tasks').click();
  await page.getByRole('dialog', { name: 'Recurring task' }).getByLabel('Task title').fill('Park walk');
  await button(page, 'Save changes').click();
  await button(page, 'Close').click();
  await advance(page, '2026-02-01');
  await expect(page.getByText('Park walk')).toHaveCount(2);
  await expect(page.getByText('Walk today')).toHaveCount(1);
  await button(page, 'Board').click();
  await expect(page.getByRole('button', { name: /Park walk.*Recurring/ })).toHaveCount(2);
  await fits(page);
});

test('past dates require confirmation and a skipped task stays gone unless undone', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 820 });
  await button(page, 'New Task').click();
  await page.getByLabel('Task', { exact: true }).fill('Read');
  await page.getByLabel('Repeat').selectOption('weekdays');
  await page.getByLabel('Start date').fill('2026-01-24');
  await page.getByLabel(/End date/).fill('2026-01-25');
  await expect(button(page, 'Save recurring task')).toBeDisabled();
  await page.getByLabel(/End date/).fill('2026-01-30');
  await expect(page.getByText('5 scheduled tasks through today.')).toBeVisible();
  page.once('dialog', d => d.dismiss());
  await button(page, 'Save recurring task').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  page.once('dialog', d => d.accept());
  await button(page, 'Save recurring task').click();
  const tasks = page.getByText('Read', { exact: true });
  await expect(tasks).toHaveCount(5);
  await tasks.first().click();
  await button(page, 'Skip this task').click();
  await expect(tasks).toHaveCount(4);
  await button(page, 'Undo').click();
  await expect(tasks).toHaveCount(5);
  await tasks.first().click();
  await button(page, 'Skip this task').click();
  await advance(page, '2026-02-02');
  await expect(tasks).toHaveCount(4);
  await page.goto('/');
  await expect(page.getByRole('button', { name: /Read.*Recurring/ })).toHaveCount(4);
});
