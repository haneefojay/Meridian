# Meridian — Personal OS (PWA)

A calm, offline-first Progressive Web App for daily planning, tasks, habits, deep focus, Markdown notes, personal finance, and goals. Built with React, TypeScript, Vite, and Vanilla CSS — zero heavy backend required.

## Highlights

- **Warm Paper (Light) & Quiet Graphite (Dark)** editorial themes with automatic system sync
- **Installable PWA**: custom app icons, manifest with OS shortcuts, offline service worker (`public/sw.js`), and native mobile frosted bottom tab bar
- **Local-first & Zero-Infra Sync**: transactional IndexedDB persistence, JSON export/import, and compact `MRD1:` **Sync Code** copy/paste to move data between devices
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
npm ci
npm run dev
npm run build
```

## Local data and recovery

The first launch copies a valid v1 workspace from `meridian_pwa_state_v1` to IndexedDB (`meridian`, workspace schema v2). The original localStorage value stays intact. An independent copy is kept in the database. Existing empty workspaces stay empty. Only a genuinely new installation starts with demo data. The theme also uses `meridian_theme` for the initial paint.

- Export JSON periodically and before changing deployments. Browser storage is specific to the device, profile and origin, and can be cleared or evicted.
- Settings accepts v1 and v2 JSON and MRD1 codes. Codes are encoded, not encrypted. Keep exports private.
- Import, Load Demo and Start Blank require confirmation and keep one pre-replacement copy. Use **Export previous workspace** before another replacement. Start Blank keeps preferences and clears budgets and all records, including archived tasks.
- **Clear done** archives tasks in the backup. Use Undo to bring them back immediately.
- If a save fails, export the draft before leaving the page. Retry after freeing space. If another tab changed the workspace, export conflicting edits before reloading. Meridian does not merge whole-workspace backups.
- If startup fails, export the available recovery copies and check storage access. Preserve those files before clearing any site data. Older builds read the original v1 copy and cannot see edits in IndexedDB. Avoid editing in an older build after migration.

## Tests

Use Node 22.12+ or a recent Node 24 release. Run the browser suite against a fresh production build. Playwright starts the preview server on port 4173.

```bash
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Set `CHROMIUM_PATH` to use an existing Chromium executable instead of installing Playwright’s browser.

## Deploy to Vercel

1. Push this repository to GitHub.
2. Import it in [Vercel](https://vercel.com/new) — Vite is auto-detected, and `vercel.json` handles SPA routing and PWA service worker caching headers automatically.
3. No environment variables or database required.
