# Herdr Accomplishments

![Herdr Accomplishments](mods/accomplishments/preview.svg)

A right-side Wins panel for the Herdr desktop app. The person logs markdown accomplishments for the selected space, sees them grouped by space with a color-coded header (space name + count), filters by day/week/month, captures agent session output, asks the agent to summarize, pastes a period status report, hides items from reports, exports, and can list every space or only the current one.

## What you see

- Top-right **Wins** control on the **Herdr Accomplishments** layout (beside the tab bar).
- Right **accomplishments panel** (about 380px, hidden until toggled): header with Day/Week/Month pills, scope row, action row, scrollable space groups, footer status.
- Each **group header**: full-width bar tinted from `shared("space.colors")`, left color strip, space name, item count.
- Each **card**: rendered markdown body, optional agent-source chip, pastel left accent from the space color, subtle neutral shell, dimmed when hidden, buttons Prompt / Hide / Delete.
- Without the layout, the same panel can open as a frameless window overlay.

## How it behaves

- Default list: **All spaces**, **this week** (Monday local start). Grouped by `space_id`, active space first.
- **Space**: only the active space’s items (still with a group header).
- **Day / Week / Month**: `occurred_at` (fallback `created_at`) must be on or after that period’s local start.
- **Hidden** items stay on disk; they leave the list unless **Hidden on** is set, and they are omitted from reports.
- **Ask**: focuses the space’s preferred agent/terminal, copies a summarize-session prompt, runs `terminal.paste` (does not press Enter).
- **Capture**: `hc read <terminal> --lines 80`, strips ANSI, opens an in-place draft (`source: agent`).
- **Report**: builds grouped markdown for the visible non-hidden period and pastes it (does not press Enter).
- **Prompt** on a card: pastes that item’s body into the item’s space agent.
- **Split Export**: primary segment exports the current mode; chevron menu switches **Export all**, **Export report**, **Export selection**.
- **ctrl-shift-a**: `accomplishments.toggle`. **ctrl-r** while the mod has focus: refresh.
- Storage: `appHome()/data/accomplishments/<id>.md` with YAML-like frontmatter + markdown body.

## Built from

- `mods/accomplishments/main.js` — gpui-kit View; roles `toggle` and default panel.
- `mods/accomplishments/storage.js` — serialize/parse/filter/group/report/pastel/capture helpers.
- `mods/accomplishments/mod.json` — place none, commands toggle/refresh/capture/ask/report, window overlay defaults.
- `layouts/herdr-accomplishments.json` — clone of Herdr `main` with `tabs-row` (sheet-tabs + accomplishments toggle) and `accomplishments-panel` block.
- `keys.json` — global `ctrl-shift-a` → `accomplishments.toggle`.
- Herdr APIs: `spaces`, `agents`, `panes`, `focused`, `theme`, `shared`/`setShared`, `layout` show/hide, `openOverlay`/`closeOverlay`, `writeTextFile`/`readTextFile`, `pickFolder`, `exec`, `hc`, `run`, `notify`, `nextCommand`, `appHome`, `checking`, `cx.write_to_clipboard`.
- UI: `Textarea` / `TextareaState`, `TextView.markdown`, `Scrollbar`.

## Watch out

- Shipped `main` is read-only; install the personal **Herdr Accomplishments** layout (or open the mod as a window).
- Do not use `hc send` for Ask/Prompt/Report — it submits Enter; the product requirement is paste-only.
- `writeTextFile` only writes on this machine; items are local to the app home.
- Space is no DOM/CSS; style with gpui-kit only.
- `herdr-app check` does not exercise async reload or later interactions — still try the panel in a live window.
- Capture stores whatever is on the agent screen. Trim drafts before Done; do not log secrets.

## Done when

1. `python3 scripts/test_storage.py` passes.
2. `herdr-app check mods/accomplishments` passes after install into the Herdr home.
3. Layout switch shows **Herdr Accomplishments**; top-right Wins toggles the right panel.
4. Adding an item creates a file under `data/accomplishments/` and a card under a space-colored group header.
5. Day/Week/Month and Space/All change the list. Ask pastes without submitting. Capture opens a draft. Report pastes grouped markdown. Split Export writes a markdown file.
