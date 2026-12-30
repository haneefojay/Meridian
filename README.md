# Meridian — Personal OS (PWA)

A calm, offline-first Progressive Web App for daily planning, tasks, habits, deep focus, Markdown notes, personal finance, and goals. Built with React, TypeScript, Vite, and Vanilla CSS — zero heavy backend required.

## Highlights

- **Warm Paper (Light) & Quiet Graphite (Dark)** editorial themes with automatic system sync
- **Installable PWA**: custom app icons, manifest with OS shortcuts, offline service worker (`public/sw.js`), and native mobile frosted bottom tab bar
- **Local-first & Zero-Infra Sync**: instant `localStorage` persistence, JSON export/import, and compact `MRD1:` **Sync Code** copy/paste to move data between devices
- **7 focused modules**:
  1. **Today** — Editorial greeting, daily momentum ring, NLP quick capture (`#tag`, `!high`, `tomorrow`), mood/intention, top priorities, daily rituals, and 7-day focus rhythm
  2. **Tasks** — List & drag-and-drop Kanban board, filters, sorting, subtasks drawer, and undo on delete
  3. **Habits** — 7-day tactile check-off matrix, streaks, best streaks, 30-day rate, and 12-week consistency heatmap
  4. **Focus Studio** — Breathing SVG timer, Zen fullscreen mode, Flow stopwatch, offline Web Audio ambient soundscapes (`Soft Rain`, `Brown Noise`, `Warm Hum`), and task linkage
  5. **Notes** — Markdown studio (`Edit` / `Preview` / `Split`), formatting bar, clickable checklists in preview, daily journal shortcut, and `.md` export
  6. **Finance** — Interactive HiDPI `<canvas>` 6-month cashflow & spending donut charts, inline-editable category budgets, searchable ledger, and CSV export
  7. **Goals** — Life Area Balance strip, milestone checklists, and quick progress steppers

## Keyboard Shortcuts

- `⌘K` / `Ctrl+K` — Command Palette
- `N` — Quick Capture (Task / Note / Money)
- `Space` — Start / Pause timer (on Focus Studio)
- `Esc` — Close modals & drawers

## Development

```bash
npm install
npm run dev
npm run build
```

## Deploy to Vercel

1. Push this repository to GitHub.
2. Import it in [Vercel](https://vercel.com/new) — Vite is auto-detected, and `vercel.json` handles SPA routing and PWA service worker caching headers automatically.
3. No environment variables or database required.
