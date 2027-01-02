# Meridian — Personal OS (PWA)

A calm, offline-first Progressive Web App for daily planning, tasks, habits, deep focus, Markdown notes, personal finance, and goals. Built with React, TypeScript, Vite, and Vanilla CSS — zero heavy backend required.

## Highlights

- **Warm Paper (Light) & Quiet Graphite (Dark)** editorial themes with automatic system sync
- **Installable PWA**: custom app icons, manifest with OS shortcuts, offline service worker (`public/sw.js`), and native mobile frosted bottom tab bar
- **Local-first & Zero-Infra Sync**: transactional IndexedDB persistence, JSON export/import, and compact `MRD1:` **Sync Code** copy/paste to move data between devices
- **7 focused modules**:
  1. **Today** — Editorial greeting, daily momentum ring, NLP quick capture (`#tag`, `!high`, `tomorrow`), mood/intention, top priorities, daily rituals, and 7-day focus rhythm
  2. **Tasks** — List and Kanban board, recurring schedules, searchable archive, subtasks, filters, sorting and undo on delete
  3. **Habits** — 7-day tactile check-off matrix, streaks, best streaks, 30-day rate, and 12-week consistency heatmap
  4. **Focus Studio** — Breathing SVG timer, Zen fullscreen mode, Flow stopwatch, offline Web Audio ambient soundscapes (`Soft Rain`, `Brown Noise`, `Warm Hum`), and task linkage
  5. **Notes** — Markdown studio (`Edit` / `Preview` / `Split`), formatting bar, clickable checklists in preview, daily journal shortcut, and `.md` export
  6. **Finance** — Interactive HiDPI `<canvas>` 6-month cashflow & spending donut charts, inline-editable category budgets, recurring bills and income, a searchable ledger, and CSV export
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

## Focus timing

Focus, Short Break, Long Break and Flow use timestamps. Closing the page or suspending the browser does not pause a running timer. On return, a completed countdown is recorded once at its scheduled end time. Flow continues until paused or finished. A paused timer stays paused after a reload.

- Choose the linked task and duration before starting. They stay fixed during the run. Reset discards the run, while Done logs elapsed work rounded to whole minutes after at least one minute. Breaks never count as work.
- Manual entries leave the active timer alone. Edits to duration preferences apply to future runs.
- The active timer belongs to the local browser. Backups include completed sessions only. Replacing the workspace clears the active timer.
- Visible clock jumps can pause the timer for review. A system clock change while the page is closed cannot always be distinguished from elapsed time. A suspended page can deliver its completion chime only when execution resumes and browser audio is allowed.

### Pomodoro cycles and alerts

Open **Timer preferences** in Focus Studio or Settings. Focus Studio saves switches immediately. In Settings, select **Save Preferences** after editing the switches or interval lengths.

- Meridian starts a five-minute break after each full Focus interval and a 15-minute break after the fourth. Skipping a break returns to an idle Focus timer. Early finishes, resets, manual logs and Flow do not advance the cycle. Turning cycles off clears the cycle count.
- Automatic next Focus is optional and off by default. It requires a visible page with a recent timer tick. After a long suspension, Meridian credits only the completed interval, accounts for any elapsed automatic break and waits for you to start more work.
- **Keep screen awake** requests a screen Wake Lock while the timer runs in a visible page. The OS may release or deny it. Returning to the page requests it again when appropriate.
- **Background alerts** requires notification permission. Enable it on HTTPS or localhost. On supported iPhones and iPads, use the installed Home Screen app. Notifications omit task names. Selecting one opens Focus Studio.
- A service worker can display alerts when Meridian is executing. It cannot guarantee a scheduled alarm if the operating system suspends or closes the app. Timer state and cycle progress stay on this browser and are excluded from backups.

## Recurring tasks

- In **Quick Capture → Task**, select **Repeat**, choose a start date and optionally set an inclusive end date. Review the scheduled dates before saving. A past start prompts for confirmation before adding missed tasks. New occurrences appear in **To Do** on their scheduled dates.
- Open an existing unfinished task and choose **Make recurring** to use it as the first occurrence. It keeps its ID, focused minutes, status and checklist progress. Subsequent tasks start with unchecked subtasks and zero focused minutes.
- Editing in the task inspector changes only that occurrence. **Manage series → Edit this and future tasks** starts from the selected open task and changes it and the template for new occurrences. The selected task keeps its due date. **Edit future tasks** changes only the template and schedule. Other existing tasks keep their history.
- **Tasks → Recurring** lists schedules even before their first due date. Select one to skip the next date, pause, resume, edit or permanently end the series. **Skip this task** in the inspector removes just that occurrence and offers Undo.
- **Clear done** moves completed tasks to **Tasks → Archive**. Search or filter the archive and use **Restore** to return a task to the list with its completion date intact.

## Recurring bills and income

- Use **Quick Capture → Money** or **Finance → Add Entry** and choose an expense or income. Leave **Repeat** off for a single entry. **Finance → Recurring → New schedule** starts with a monthly rule.
- Review the scheduled dates and the total due through today. A past start date can add several entries. Meridian asks before adding missed dates or automatically posting an amount due now.
- By default, each due entry waits in **Finance → Recurring**. Choose **Confirm payment** or **Confirm receipt** and enter the actual amount and date. The transaction counts toward that month's totals, budgets and CSV. **Post automatically when due** uses the scheduled amount and date instead. Meridian only records ledger entries and never transfers money.
- **Recurring** also shows projected entries for the next 30 days. Open a schedule to skip the next date, pause, resume, change future entries or permanently end it. Existing transactions and pending entries keep their original details.
- Use **Transactions** to edit or delete a single posting. Skipping a pending entry or deleting a transaction offers **Undo**. Skipped and deleted dates stay excluded after a reload or backup restore.
- Enter positive amounts with up to two decimal places. Existing amounts retain their precision. The workspace currency controls the display label for all entries and schedules. Changing it leaves the amounts unchanged.

## Shared recurrence engine

Schema v5 adds recurring series, skipped dates and pending payments to JSON and MRD1 backups. Older workspaces start with empty collections. Existing tasks and transactions stay independent.

- Daily, Monday–Friday, weekly and monthly rules follow local calendar dates. Weekly rules use the starting weekday. Monthly rules use the original day, clamped to the end of shorter months. The end date is inclusive.
- Opening Meridian, restoring a backup, returning to the app or crossing local midnight catches up missed entries through today. Each batch saves up to 128 scheduled dates with the next due dates in one IndexedDB transaction. Interrupted catch-up resumes from the last saved batch. While the app is closed, no background service posts transactions.
- Each entry keeps its series ID and original scheduled date, even after editing its due date or confirming a different payment date. Archiving, deleting and undoing a deletion preserve that identity. Resuming a paused series skips the pause period. Changing or ending a schedule preserves earlier entries.
- Recurring income and expenses default to confirmation. Pending payments stay outside the ledger, totals and CSV. Only explicit automatic schedules post on their due dates, including during catch-up. Review recurring schedules before importing a backup.

## Local data and recovery

The first launch copies a valid v1 workspace from `meridian_pwa_state_v1` to IndexedDB (`meridian`, workspace schema v5). Existing v2 through v4 workspaces upgrade in place, retaining running or paused timers and Pomodoro progress. Historical sessions keep their original dates and display times. New sessions also record a precise completion timestamp. The original localStorage value stays intact. An independent copy is kept in the database. Existing empty workspaces stay empty. Only a genuinely new installation starts with demo data. The theme also uses `meridian_theme` for the initial paint.

- Export JSON periodically and before changing deployments. Browser storage is specific to the device, profile and origin, and can be cleared or evicted.
- Settings accepts v1 through v5 JSON and MRD1 codes. Codes are encoded, not encrypted. Keep exports private.
- Import, Load Demo and Start Blank require confirmation and keep one pre-replacement copy. Use **Export previous workspace** before another replacement. Start Blank keeps preferences and clears budgets and all records, including archived tasks.
- **Clear done** archives tasks in the backup. Use Undo to bring them back immediately or restore them later from the archive.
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
