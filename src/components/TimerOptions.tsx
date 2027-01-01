import { useEffect, useState } from 'react';
import type { TimerPreferences } from '../types';
import { supportsWakeLock } from '../hooks/useWakeLock';
import { notificationPermission, requestTimerAlerts } from '../lib/notifications';

interface Props {
  value: TimerPreferences;
  onChange: (patch: Partial<TimerPreferences>) => void;
}

export function TimerOptions({ value, onChange }: Props) {
  const [permission, setPermission] = useState(notificationPermission);
  const [requesting, setRequesting] = useState(false);
  const supported = supportsWakeLock();
  useEffect(() => {
    const refresh = () => setPermission(notificationPermission());
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  const changeAlerts = async (enabled: boolean) => {
    if (!enabled) {
      onChange({ timerNotifications: false });
      return;
    }
    setRequesting(true);
    const result = await requestTimerAlerts();
    setPermission(result);
    setRequesting(false);
    if (result === 'granted') onChange({ timerNotifications: true });
  };

  const option = (key: keyof TimerPreferences, title: string, disabled = false) => (
    <label className="timer-option">
      {title}
      <input type="checkbox" checked={value[key]} disabled={disabled}
        onChange={event => onChange({ [key]: event.target.checked })} />
    </label>
  );

  return (
    <details className="timer-options">
      <summary>Timer preferences</summary>
      {option('pomodoroEnabled', 'Pomodoro cycles')}
      {value.pomodoroEnabled && <>
        <p>Take a long break after four full Focus intervals.</p>
        {option('autoStartBreaks', 'Start breaks automatically')}
        {option('autoStartFocus', 'Start next Focus automatically')}
        {value.autoStartFocus && <p>Only while Meridian is visible and active.</p>}
      </>}
      {option('keepScreenAwake', 'Keep screen awake', !supported && !value.keepScreenAwake)}
      <p>{supported ? 'Applies while a timer is running and Meridian is visible.' : 'Screen Wake Lock is unavailable in this browser.'}</p>
      <label className="timer-option">
        Background alerts
        <input type="checkbox" checked={value.timerNotifications && permission === 'granted'}
          disabled={requesting || permission === 'unsupported' || permission === 'denied'}
          onChange={event => void changeAlerts(event.target.checked)} />
      </label>
      <p role="status">
        {permission === 'unsupported' ? 'Notifications are unavailable here. On iPhone or iPad, try the Home Screen app.'
          : permission === 'denied' ? 'Notifications are blocked. Allow them in browser settings to enable alerts.'
          : 'Alerts may be delayed or missed if your browser suspends or closes Meridian.'}
      </p>
    </details>
  );
}
