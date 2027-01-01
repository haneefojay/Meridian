import type { TimerAlert } from './timer';

export const OPEN_FOCUS = 'meridian:open-focus';

export function notificationPermission(): NotificationPermission | 'unsupported' {
  if (!window.isSecureContext || typeof Notification === 'undefined' ||
      typeof Notification.requestPermission !== 'function') return 'unsupported';
  return Notification.permission;
}

// Called only from the alert preference's user gesture.
export async function requestTimerAlerts() {
  const current = notificationPermission();
  if (current !== 'default') return current;
  try {
    return await Notification.requestPermission();
  } catch {
    return 'unsupported' as const;
  }
}

// A service worker displays a notification, but cannot schedule the deadline.
// Only the tab that committed the transition calls this function.
export async function showTimerAlert(alert: TimerAlert, sound: boolean): Promise<boolean> {
  if (!document.hidden || notificationPermission() !== 'granted') return false;
  const options: NotificationOptions = {
    tag: `meridian-timer-${alert.runId}`,
    body: alert.body, icon: '/icons/icon-192.png', silent: !sound,
  };
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration?.active && registration.showNotification) {
      if (!document.hidden) return false;
      await registration.showNotification(alert.title, options);
      return true;
    }
  } catch { /* Desktop browsers may still allow a page notification. */ }
  if (!document.hidden) return false;
  try {
    const notification = new Notification(alert.title, options);
    notification.onclick = () => {
      notification.close();
      window.focus();
      window.dispatchEvent(new Event(OPEN_FOCUS));
    };
    return true;
  } catch {
    return false;
  }
}
