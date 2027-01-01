// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TimerOptions } from '../src/components/TimerOptions';
import { useWakeLock } from '../src/hooks/useWakeLock';
import { notificationPermission, OPEN_FOCUS, showTimerAlert } from '../src/lib/notifications';
import { DEFAULT_TIMER_PREFERENCES } from '../src/lib/seed';

const alert = { runId: 'example', title: 'Focus complete', body: 'Short break started.' };

let hidden = false;
beforeEach(() => {
  hidden = false;
  vi.stubGlobal('isSecureContext', true);
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => hidden ? 'hidden' : 'visible');
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'wakeLock');
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

function mockLock(request: () => Promise<unknown>) {
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
}

function sentinel() {
  return Object.assign(new EventTarget(), { release: vi.fn().mockResolvedValue(undefined) });
}

it('releases on hide or stop and reacquires after visibility or OS release', async () => {
  const a = sentinel();
  const b = sentinel();
  const c = sentinel();
  const request = vi.fn().mockResolvedValueOnce(a).mockResolvedValueOnce(b).mockResolvedValueOnce(c);
  mockLock(request);
  const hook = renderHook((enabled: boolean) => useWakeLock(enabled), { initialProps: false });
  expect(request).not.toHaveBeenCalled();
  hook.rerender(true);
  await waitFor(() => expect(hook.result.current).toBe('active'));
  expect(request).toHaveBeenCalledWith('screen');
  hidden = true;
  fireEvent(document, new Event('visibilitychange'));
  expect(a.release).toHaveBeenCalledOnce();
  expect(hook.result.current).toBe('released');
  hidden = false;
  fireEvent(document, new Event('visibilitychange'));
  await waitFor(() => expect(hook.result.current).toBe('active'));
  act(() => { b.dispatchEvent(new Event('release')); });
  expect(hook.result.current).toBe('released');
  fireEvent(window, new Event('focus'));
  await waitFor(() => expect(hook.result.current).toBe('active'));
  hook.rerender(false);
  expect(c.release).toHaveBeenCalledOnce();
  expect(hook.result.current).toBe('off');
});

it('releases a late grant after the timer unmounts', async () => {
  const lock = sentinel();
  let grant!: (value: typeof lock) => void;
  mockLock(() => new Promise(resolve => { grant = resolve; }));
  const hook = renderHook(() => useWakeLock(true));
  hook.unmount();
  grant(lock);
  await waitFor(() => expect(lock.release).toHaveBeenCalledOnce());
});

it('handles permission denial and unsupported contexts without throwing', async () => {
  mockLock(vi.fn().mockRejectedValue(new Error('Denied')));
  const hook = renderHook(() => useWakeLock(true));
  await waitFor(() => expect(hook.result.current).toBe('unavailable'));
  vi.stubGlobal('isSecureContext', false);
  expect(notificationPermission()).toBe('unsupported');
  const change = vi.fn();
  render(<TimerOptions value={DEFAULT_TIMER_PREFERENCES} onChange={change} />);
  fireEvent.click(screen.getByText('Timer preferences'));
  for (const label of ['Keep screen awake', 'Background alerts']) {
    expect((screen.getByLabelText(label) as HTMLInputElement).disabled).toBe(true);
  }
  expect(change).not.toHaveBeenCalled();
});

it.each(['granted', 'denied', 'default'])('requests alerts only on a gesture and respects %s', async permission => {
  const requestPermission = vi.fn().mockResolvedValue(permission);
  vi.stubGlobal('Notification', { permission: 'default', requestPermission });
  const change = vi.fn();
  render(<TimerOptions value={DEFAULT_TIMER_PREFERENCES} onChange={change} />);
  fireEvent.click(screen.getByText('Timer preferences'));
  expect(requestPermission).not.toHaveBeenCalled();
  await act(async () => { fireEvent.click(screen.getByLabelText('Background alerts')); });
  expect(requestPermission).toHaveBeenCalledOnce();
  if (permission === 'granted') expect(change).toHaveBeenCalledWith({ timerNotifications: true });
  else expect(change).not.toHaveBeenCalled();
  if (permission === 'denied') expect(screen.getByRole('status').textContent).toContain('blocked');
});

it('sends only hidden, permitted alerts through the worker, with a stable run tag', async () => {
  const showNotification = vi.fn().mockResolvedValue(undefined);
  const getRegistration = vi.fn().mockResolvedValue({ active: {}, showNotification });
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration } });
  const requestPermission = vi.fn();
  vi.stubGlobal('Notification', { permission: 'granted', requestPermission });
  expect(await showTimerAlert(alert, true)).toBe(false);
  hidden = true;
  expect(await showTimerAlert(alert, false)).toBe(true);
  expect(showNotification).toHaveBeenCalledWith('Focus complete', expect.objectContaining({
    tag: 'meridian-timer-example', silent: true, body: alert.body,
  }));
  vi.stubGlobal('Notification', { permission: 'denied', requestPermission });
  expect(await showTimerAlert(alert, true)).toBe(false);
  expect(showNotification).toHaveBeenCalledOnce();
  expect(requestPermission).not.toHaveBeenCalled();
});

it('opens Focus from a desktop notification and tolerates a blocked notification constructor', async () => {
  hidden = true;
  const focus = vi.spyOn(window, 'focus').mockImplementation(() => {});
  const open = vi.fn();
  window.addEventListener(OPEN_FOCUS, open, { once: true });
  let notification!: Notification;
  vi.stubGlobal('Notification', class {
    static permission = 'granted';
    static requestPermission = vi.fn();
    close = vi.fn();
    constructor() { notification = this as unknown as Notification; }
  });
  expect(await showTimerAlert(alert, true)).toBe(true);
  notification.onclick?.(new Event('click'));
  expect(open).toHaveBeenCalledOnce();
  expect(focus).toHaveBeenCalledOnce();
  vi.stubGlobal('Notification', { permission: 'granted', requestPermission: vi.fn() });
  expect(await showTimerAlert(alert, true)).toBe(false);
});
