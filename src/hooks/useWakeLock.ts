import { useEffect, useState } from 'react';

export type WakeStatus = 'off' | 'requesting' | 'active' | 'released' | 'unavailable';

export function supportsWakeLock() {
  return window.isSecureContext && typeof navigator.wakeLock?.request === 'function';
}

export function useWakeLock(enabled: boolean): WakeStatus {
  const [status, setStatus] = useState<WakeStatus>('off');
  useEffect(() => {
    if (!enabled || !supportsWakeLock()) return;
    let current: WakeLockSentinel | undefined;
    let pending = false;
    let generation = 0;

    const release = () => {
      generation++;
      pending = false;
      const lock = current;
      current = undefined;
      if (lock) void lock.release().catch(() => {});
    };

    const acquire = async () => {
      if (document.visibilityState !== 'visible' || pending || current) return;
      const request = generation;
      pending = true;
      setStatus('requesting');
      try {
        const lock = await navigator.wakeLock.request('screen');
        // The timer can stop, or the page can hide, before the request resolves.
        if (request !== generation || document.hidden) {
          await lock.release();
          return;
        }
        current = lock;
        setStatus('active');
        lock.addEventListener('release', () => {
          if (current !== lock) return;
          current = undefined;
          setStatus('released');
        }, { once: true });
      } catch {
        if (request === generation) setStatus('unavailable');
      } finally {
        if (request === generation) pending = false;
      }
    };
    const hide = () => {
      release();
      setStatus('released');
    };
    const refresh = () => document.hidden ? hide() : void acquire();
    refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', refresh);
      window.removeEventListener('focus', refresh);
      release();
    };
  }, [enabled]);
  return !enabled ? 'off' : supportsWakeLock() ? status : 'unavailable';
}
