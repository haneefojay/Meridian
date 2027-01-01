import { expect, test } from '@playwright/test';
import { createSeries } from '../src/lib/recurrenceActions';
import { createBlankState } from '../src/lib/seed';
import { taskSource } from '../tests/fixtures';

test.use({ timezoneId: 'America/New_York', viewport: { width: 320, height: 740 } });

test('offline recurrence follows local midnight and catches up across DST once after suspension', async ({ page, context }) => {
  const start = new Date('2026-03-08T04:59:59Z'); // Mar 7 at 23:59:59 local
  const task = createSeries('work', { frequency: 'daily', startDate: '2026-03-07' }, taskSource, start.getTime());
  await page.clock.install({ time: new Date(start.getTime() - 60000) });
  await page.clock.pauseAt(start);
  await page.addInitScript(raw => {
    if (!localStorage.getItem('meridian_pwa_state_v1')) localStorage.setItem('meridian_pwa_state_v1', raw);
  }, JSON.stringify({ ...createBlankState(), recurrenceSeries: [task] }));
  await page.goto('/?view=tasks');
  const entries = page.getByText(taskSource.template.title, { exact: true });
  await expect(entries).toHaveCount(1);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect(page.getByText('Saved locally')).toBeAttached();
  await page.waitForFunction(async () => {
    const script = document.querySelector<HTMLScriptElement>('script[src]');
    return script && !!await caches.match(script.src);
  });
  await context.setOffline(true);
  await page.clock.fastForward(1000);
  await expect(entries).toHaveCount(2);
  await expect(page.getByText('Saved locally')).toBeAttached();
  await page.clock.setSystemTime(new Date('2026-03-10T04:00:01Z'));
  await page.evaluate(() => {
    window.dispatchEvent(new Event('pageshow'));
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
  });
  await expect(entries).toHaveCount(4);
  await expect(page.getByText('Saved locally')).toBeAttached();
  await page.reload();
  await expect(entries).toHaveCount(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
