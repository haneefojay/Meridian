import React from 'react';
import type { ToastItem } from '../types';

export const ToastStack: React.FC<{
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;
  return (
    <div className="toast-stack" aria-live="polite">
      {toasts.map((t) => {
        const dotColor =
          t.tone === 'danger' ? 'var(--danger)' : t.tone === 'warning' ? 'var(--warning)' : 'var(--success)';
        return (
          <div key={t.id} className="toast-item">
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: dotColor, flexShrink: 0 }} />
            <span className="truncate">{t.message}</span>
            {t.onUndo && (
              <button
                type="button"
                style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--accent)', flexShrink: 0 }}
                onClick={() => {
                  t.onUndo?.();
                  onDismiss(t.id);
                }}
              >
                Undo
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
};
