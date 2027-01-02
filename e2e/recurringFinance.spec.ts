import { expect, test, type Page } from '@playwright/test';
import { createBlankState } from '../src/lib/seed';

test.use({ timezoneId: 'UTC', viewport: { width: 320, height: 740 } });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const saved = (page: Page) => expect(page.getByText('Saved locally')).toBeAttached();
const section = (page: Page, name: string) => page.getByRole('region', { name });
const at = (day: string) => new Date(day + 'T12:00:00Z');

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth &&
    [...document.querySelectorAll<HTMLElement>('[role="dialog"], dialog, .finance-tabs, .schedule-row, .payment-row')]
      .every(el => el.scrollWidth <= el.clientWidth))).toBe(true);
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(at('2026-02-28'));
  await page.addInitScript(raw => {
    if (!localStorage.getItem('meridian_pwa_state_v1')) localStorage.setItem('meridian_pwa_state_v1', raw);
  }, JSON.stringify(createBlankState()));
  await page.goto('/?view=finance');
  await saved(page);
});

test('confirm a monthly expense offline on the actual payment date and keep history after schedule edits', async ({ page, context }) => {
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await saved(page);
  await page.waitForFunction(async () => {
    const assets = performance.getEntriesByType('resource').map(entry => entry.name).filter(url => url.includes('/assets/'));
    return assets.length > 0 && (await Promise.all(assets.map(url => caches.match(url)))).every(Boolean);
  });
  await context.setOffline(true);
  await fits(page);
  await button(page, 'Add Entry').click();
  await page.getByLabel('Amount (NGN)').fill('19.95');
  await page.getByLabel('Note (optional)').fill('Phone bill');
  await page.getByLabel('Repeat').selectOption('monthly');
  await expect(page.getByLabel('Post automatically when due')).not.toBeChecked();
  await fits(page);
  await button(page, 'Save schedule').click();
  await expect(button(page, 'Transactions (0)')).toBeVisible();
  await page.getByText(/1 awaiting confirmation/).click();
  await expect(section(page, 'Pending entries')).toContainText('Phone bill');
  await expect(section(page, 'Upcoming entries')).toContainText('2026-03-28');
  await fits(page);
  await button(page, 'Confirm payment').click();
  await page.getByLabel('Actual amount (NGN)').fill('17.45');
  await page.getByLabel('Date paid').fill('2026-03-01');
  await button(page, 'Mark paid').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByLabel('Date paid').fill('2026-01-31');
  await button(page, 'Mark paid').click();
  await expect(section(page, 'Pending entries')).toContainText('No entries');
  await section(page, 'Payment schedules').getByRole('button', { name: /Phone bill/ }).click();
  await button(page, 'Edit future entries').click();
  await page.getByLabel('Amount (NGN)').fill('21.75');
  await button(page, 'Save changes').click();
  await expect(section(page, 'Upcoming entries')).toContainText('21.75');
  await saved(page);
  await page.reload();
  await saved(page);
  await button(page, 'Previous month').click();
  await button(page, 'Transactions (1)').click();
  await expect(page.locator('.payment-row')).toContainText('17.45');
  await expect(page.locator('.payment-row')).toContainText('Scheduled 2026-02-28');
  await fits(page);
});

test('automatic income backfill requires approval, allows single edits and does not repost deleted entries', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await button(page, 'Recurring').click();
  await button(page, 'New schedule').click();
  await button(page, 'Income').click();
  await page.getByLabel('Amount (NGN)').fill('0.105');
  await expect(button(page, 'Save schedule')).toBeDisabled();
  await page.getByLabel('Amount (NGN)').fill('0.10');
  await page.getByLabel('Note (optional)').fill('Royalties');
  await page.getByLabel('Repeat').selectOption('weekly');
  await page.getByLabel('Start date').fill('2026-02-14');
  await page.getByLabel('Post automatically when due').check();
  await expect(page.getByRole('status').filter({ hasText: '3 entries' })).toContainText('₦0.30');
  page.once('dialog', d => d.dismiss());
  await button(page, 'Save schedule').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  page.once('dialog', d => d.accept());
  await button(page, 'Save schedule').click();
  await expect(section(page, 'Payment schedules')).toContainText('Automatic');
  await button(page, 'Transactions (3)').click();
  await button(page, 'Edit Royalties').first().click();
  await page.getByLabel('Amount (NGN)').fill('2.15');
  await button(page, 'Save changes').click();
  await expect(page.locator('.kpi-value').first()).toHaveText('₦2.35');
  await button(page, 'Delete Royalties').first().click();
  await button(page, 'Undo').click();
  await expect(page.locator('.payment-row')).toHaveCount(3);
  await button(page, 'Delete Royalties').first().click();
  await saved(page);
  await page.reload();
  await button(page, 'Transactions (2)').click();
  await expect(page.locator('.kpi-value').first()).toHaveText('₦0.20');
  await fits(page);
});

test('skip, resume and end income while preserving pending receipts and one-off entries', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 850 });
  await button(page, 'Add Entry').click();
  await page.getByLabel('Amount (NGN)').fill('250');
  await button(page, 'Record Expense').click();
  await button(page, 'Recurring').click();
  await button(page, 'New schedule').click();
  await button(page, 'Income').click();
  await page.getByLabel('Amount (NGN)').fill('500');
  await page.getByLabel('Repeat').selectOption('daily');
  await button(page, 'Save schedule').click();
  const schedule = section(page, 'Payment schedules').getByRole('button', { name: /Salary/ });
  await button(page, 'Skip').click();
  await button(page, 'Undo').click();
  await schedule.click();
  page.once('dialog', d => d.accept());
  await button(page, 'Skip next').click();
  await expect(schedule).toContainText('Next due 2026-03-02');
  await schedule.click();
  await button(page, 'Pause schedule').click();
  await expect(schedule).toContainText('Paused');
  await saved(page);
  await page.clock.setFixedTime(at('2026-03-04'));
  await page.reload();
  await button(page, 'Recurring').click();
  await schedule.click();
  await button(page, 'Resume schedule').click();
  await expect(section(page, 'Pending entries')).toContainText('Awaiting confirmation (2)');
  await schedule.click();
  page.once('dialog', d => d.accept());
  await button(page, 'End schedule').click();
  await expect(schedule).toContainText('Ended');
  await button(page, 'Confirm receipt').first().click();
  await button(page, 'Mark received').click();
  await button(page, 'Transactions (1)').click();
  await expect(page.locator('.payment-row')).toContainText('Salary');
  await button(page, 'Previous month').click();
  await expect(page.locator('.payment-row')).toContainText('Food');
});
