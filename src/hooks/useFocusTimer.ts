import { useCallback, useEffect, useState } from 'react';
import { audioEngine } from '../lib/audio';
import { showTimerAlert } from '../lib/notifications';
import { useWakeLock } from './useWakeLock';
import { uid } from '../lib/dates';
import { clockDisplay, deadline, elapsed, type TimerAction, type TimerMode } from '../lib/timer';
import type { WorkspaceStore } from '../lib/workspaceStore';

export function useFocusTimer(store: WorkspaceStore, toast: (message: string) => void) {
  const { timer, generation, replacing, stale, state } = store.read();
  const wakeStatus = useWakeLock(state.settings.keepScreenAwake && timer.startedAtMs !== null && !stale && !replacing);
  const [now, setNow] = useState(Date.now);
  const [interruptedRun, setInterruptedRun] = useState<string | null>(null);

  const dispatch = useCallback((action: TimerAction, at = Date.now()) => {
    if (store.read().generation !== generation) return;
    setNow(at);
    store.dispatchTimer(action, at, ({ message, chime, alert }) => {
      toast(message);
      const { timerNotifications, soundEnabled } = store.read().state.settings;
      if (alert && timerNotifications && document.hidden) {
        void showTimerAlert(alert, soundEnabled).then(sent => {
          if (!sent && soundEnabled) audioEngine.chime();
        }).catch(() => {});
      } else if (chime && soundEnabled) audioEngine.chime();
    });
  }, [generation, store, toast]);

  useEffect(() => {
    const { startedAtMs } = timer;
    if (startedAtMs === null || replacing || stale) return;
    let timeout: number;
    let last: { wall: number; monotonic: number } | undefined;
    const end = deadline(timer);
    const refresh = () => {
      clearTimeout(timeout);
      if (store.read().timer !== timer) return;
      const wall = Date.now();
      const monotonic = performance.now();
      // Monotonic clocks can stop during sleep. Compare only consecutive
      // visible samples, never across a page suspension or reload.
      if (wall < startedAtMs || (last && !document.hidden &&
          Math.abs((wall - last.wall) - (monotonic - last.monotonic)) > 60_000)) {
        setInterruptedRun(timer.runId);
        dispatch({ type: 'recover', elapsedMs: last ? elapsed(timer, last.wall) : timer.elapsedMs }, wall);
        toast('Clock changed. Timer paused. Resume or reset in Focus.');
        return;
      }
      if (end !== null && wall >= end) {
        // A fresh visible observation is required. A reload, resume event or
        // hidden callback must never launch another block of unattended work.
        const live = last && !document.hidden && wall - last.wall <= 5000;
        dispatch({ type: 'expire', autoFocusId: live ? uid('run') : undefined }, wall);
        return;
      }
      last = document.hidden ? undefined : { wall, monotonic };
      setNow(wall);
      // Schedule the next display boundary. A late callback simply skips missed frames.
      const delay = end === null ? 1000 - elapsed(timer, wall) % 1000 : (end - wall) % 1000 || 1000;
      timeout = window.setTimeout(refresh, delay);
    };
    const restore = () => {
      last = undefined;
      refresh();
    };
    refresh();
    document.addEventListener('visibilitychange', restore);
    window.addEventListener('pageshow', restore);
    window.addEventListener('focus', refresh);
    return () => {
      clearTimeout(timeout);
      document.removeEventListener('visibilitychange', restore);
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('focus', refresh);
    };
  }, [timer, replacing, stale, dispatch, store, toast]);

  const toggle = useCallback(() => {
    const current = store.read();
    if (current.timer.startedAtMs === null && current.state.settings.soundEnabled) audioEngine.prepareChime();
    setInterruptedRun(null);
    dispatch({ type: 'toggle', id: uid('run') });
  }, [dispatch, store]);

  const select = (mode: TimerMode, minutes?: number) => {
    if (mode === timer.mode && (minutes === undefined || minutes * 60_000 === timer.durationMs)) return;
    if (timer.runId && !window.confirm('Discard the current timer and switch?')) return;
    dispatch({ type: 'select', mode, minutes });
  };

  const link = (taskId: string | null) => {
    if (timer.runId) {
      if (timer.taskId !== taskId) toast('Finish or reset the timer before changing tasks.');
      return;
    }
    dispatch({ type: 'link', taskId });
  };

  return {
    wakeStatus, completedFocus: timer.completedFocus,
    ...clockDisplay(timer, now), mode: timer.mode, linkedTaskId: timer.taskId,
    active: !!timer.runId, label: timer.label, interrupted: !!timer.runId && timer.startedAtMs === null && interruptedRun === timer.runId,
    toggle, select, link,
    reset: () => dispatch({ type: 'reset' }),
    finish: () => dispatch({ type: 'finish' }),
  };
}
