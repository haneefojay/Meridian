import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';

it.each(['existing', 'closed', 'none'])('routes a worker alert to Focus with %s client', async scenario => {
  const origin = 'https://meridian.example';
  const focus = vi.fn().mockResolvedValue(undefined);
  if (scenario === 'closed') focus.mockRejectedValue(new Error('Window closed'));
  const postMessage = vi.fn();
  const openWindow = vi.fn();
  const windows = scenario === 'none' ? [] : [{ url: origin + '/?view=notes', focus, postMessage }];
  const listeners = new Map();
  const self = {
    location: { origin },
    clients: { matchAll: async () => windows, openWindow },
    addEventListener: (name: string, listener: EventListener) => listeners.set(name, listener),
  };
  runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, URL });
  const notification = { tag: 'meridian-timer-test', close: vi.fn() };
  const waitUntil = vi.fn();
  listeners.get('notificationclick')({ notification, waitUntil });
  await waitUntil.mock.calls[0][0];
  expect(notification.close).toHaveBeenCalledOnce();
  if (scenario === 'existing') {
    expect(focus).toHaveBeenCalledOnce();
    expect(postMessage).toHaveBeenCalledWith({ type: 'meridian:open-focus' });
    expect(openWindow).not.toHaveBeenCalled();
  } else {
    expect(openWindow).toHaveBeenCalledWith('/?view=focus');
  }
});
