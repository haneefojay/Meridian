import React, { useEffect, useRef, useState } from 'react';
import type { AppState, CurrencyCode } from '../types';
import { EXPENSE_CATEGORIES, formatMoney, formatMonthLabel, shiftMonthKey } from '../lib/dates';
import { getMonthFinance } from '../lib/metrics';

function getVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888';
}

interface CashflowChartProps {
  state: AppState;
  monthKey: string;
}

export const CashflowChart: React.FC<CashflowChartProps> = ({ state, monthKey }) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tick, setTick] = useState(0);
  const [hover, setHover] = useState<{ x: number; y: number; text: string } | null>(null);
  const hitBoxesRef = useRef<Array<{ x: number; w: number; label: string; income: number; expense: number }>>([]);

  useEffect(() => {
    const onTheme = () => setTick((n) => n + 1);
    const onResize = () => setTick((n) => n + 1);
    window.addEventListener('meridian:themechange', onTheme);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('meridian:themechange', onTheme);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(240, wrap.clientWidth);
    const h = 228;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const months = [];
    for (let i = 5; i >= 0; i--) {
      const mk = shiftMonthKey(monthKey, -i);
      const s = getMonthFinance(state, mk);
      months.push({ mk, label: formatMonthLabel(mk, true), income: s.income, expense: s.expense });
    }

    const maxVal = Math.max(1, ...months.flatMap((m) => [m.income, m.expense]));
    const padL = 48;
    const padR = 10;
    const padT = 14;
    const padB = 30;
    const cw = w - padL - padR;
    const ch = h - padT - padB;

    const fgMuted = getVar('--fg-muted');
    const fg = getVar('--fg');
    const border = getVar('--border');
    const incCol = getVar('--success');
    const expCol = getVar('--chart-3');

    ctx.font = '11.5px Inter, system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (let i = 0; i <= 3; i++) {
      const y = padT + (ch / 3) * i;
      const val = maxVal * (1 - i / 3);
      ctx.strokeStyle = border;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();

      ctx.fillStyle = fgMuted;
      const compact =
        val >= 1_000_000 ? `${(val / 1_000_000).toFixed(1)}M` : val >= 1000 ? `${Math.round(val / 1000)}k` : `${Math.round(val)}`;
      ctx.fillText(compact, padL - 8, y);
    }

    const groupW = cw / months.length;
    const barW = Math.min(22, groupW * 0.28);
    const gap = 5;
    hitBoxesRef.current = [];

    const drawBar = (x: number, y: number, bw: number, bh: number, color: string) => {
      const r = Math.min(5, bw / 2, bh / 2);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x, y + bh);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.lineTo(x + bw - r, y);
      ctx.quadraticCurveTo(x + bw, y, x + bw, y + r);
      ctx.lineTo(x + bw, y + bh);
      ctx.closePath();
      ctx.fill();
    };

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    months.forEach((m, idx) => {
      const cx = padL + idx * groupW + groupW / 2;
      const incH = Math.max(3, (m.income / maxVal) * ch);
      const expH = Math.max(3, (m.expense / maxVal) * ch);
      drawBar(cx - barW - gap / 2, padT + ch - incH, barW, incH, incCol);
      drawBar(cx + gap / 2, padT + ch - expH, barW, expH, expCol);

      ctx.fillStyle = m.mk === monthKey ? fg : fgMuted;
      ctx.font = m.mk === monthKey ? '600 12px Inter, system-ui, sans-serif' : '500 12px Inter, system-ui, sans-serif';
      ctx.fillText(m.label, cx, padT + ch + 10);

      hitBoxesRef.current.push({
        x: padL + idx * groupW,
        w: groupW,
        label: formatMonthLabel(m.mk),
        income: m.income,
        expense: m.expense,
      });
    });
  }, [state, monthKey, tick]);

  const handleMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const hit = hitBoxesRef.current.find((b) => mx >= b.x && mx <= b.x + b.w);
    if (!hit) {
      setHover(null);
      return;
    }
    setHover({
      x: e.clientX + 12,
      y: e.clientY - 40,
      text: `${hit.label} · In ${formatMoney(hit.income, state.settings.currency)} · Out ${formatMoney(hit.expense, state.settings.currency)}`,
    });
  };

  return (
    <div ref={wrapRef} style={{ width: '100%', position: 'relative' }}>
      <canvas
        ref={canvasRef}
        onMouseMove={handleMove}
        onMouseLeave={() => setHover(null)}
        style={{ display: 'block', width: '100%', cursor: 'crosshair' }}
      />
      {hover && (
        <div className="chart-tooltip tabular" style={{ left: hover.x, top: hover.y }}>
          {hover.text}
        </div>
      )}
    </div>
  );
};

interface DonutChartProps {
  byCategory: Record<string, number>;
  totalExpense: number;
  currency: CurrencyCode;
}

export const DonutChart: React.FC<DonutChartProps> = ({ byCategory, totalExpense, currency }) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const onTheme = () => setTick((n) => n + 1);
    const onResize = () => setTick((n) => n + 1);
    window.addEventListener('meridian:themechange', onTheme);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('meridian:themechange', onTheme);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  const entries = EXPENSE_CATEGORIES
    .map((c) => ({ ...c, value: byCategory[c.id] || 0 }))
    .filter((e) => e.value > 0)
    .sort((a, b) => b.value - a.value);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const dpr = window.devicePixelRatio || 1;
    const size = Math.min(200, Math.max(156, wrap.clientWidth));
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const cx = size / 2;
    const cy = size / 2;
    const r = size / 2 - 14;
    const thickness = 18;

    if (entries.length === 0 || totalExpense <= 0) {
      ctx.strokeStyle = getVar('--surface-muted');
      ctx.lineWidth = thickness;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = getVar('--fg-muted');
      ctx.font = '500 12.5px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('No spend', cx, cy);
      return;
    }

    let angle = -Math.PI / 2;
    entries.forEach((e) => {
      const slice = (e.value / totalExpense) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, angle, angle + slice - (entries.length > 1 ? 0.04 : 0));
      ctx.strokeStyle = getVar(e.colorVar);
      ctx.lineWidth = thickness;
      ctx.lineCap = 'butt';
      ctx.stroke();
      angle += slice;
    });

    ctx.fillStyle = getVar('--fg');
    ctx.font = '600 15px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(formatMoney(totalExpense, currency), cx, cy - 6);
    ctx.fillStyle = getVar('--fg-muted');
    ctx.font = '500 11.5px Inter, system-ui, sans-serif';
    ctx.fillText('Total spend', cx, cy + 13);
  }, [entries, totalExpense, currency, tick]);

  return (
    <div className="stack-md" style={{ alignItems: 'center' }}>
      <div ref={wrapRef} style={{ width: '100%', display: 'flex', justifyContent: 'center' }}>
        <canvas ref={canvasRef} />
      </div>
      {entries.length > 0 && (
        <div className="grid-2" style={{ width: '100%', gap: '8px 16px' }}>
          {entries.slice(0, 6).map((e) => (
            <div key={e.id} className="row-between" style={{ fontSize: 12.5 }}>
              <span className="row min-w-0" style={{ gap: 7 }}>
                <span style={{ width: 9, height: 9, borderRadius: 3, background: `var(${e.colorVar})`, flexShrink: 0 }} />
                <span className="truncate" style={{ color: 'var(--fg-secondary)' }}>{e.id}</span>
              </span>
              <span className="tabular" style={{ fontWeight: 500 }}>
                {Math.round((e.value / totalExpense) * 100)}%
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
