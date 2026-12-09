# Herdr Accomplishments — STATE

Date: 2026-12-09

## Integration surface

Modeled on [herdr-notes](https://github.com/dsandor/herdr-notes). Herdr desktop app (not TUI) is customized via files under `~/.config/herdr-app`. Same APIs as notes, plus `hc read` for agent capture.

## Spec status

| Feature | Status | Notes |
| --- | --- | --- |
| Top-right toggle button | **done** | `accomplishments` mod `props.role=toggle` in layout `tabs-row` |
| Right-side panel | **done** | `accomplishments-panel` on `herdr-accomplishments` layout; window overlay fallback |
| Cross-space, grouped by space | **done** | Color-coded group headers with space name + count |
| Day / Week / Month | **done** | Local calendar; default week (Monday) |
| Space / All toggle | **done** | Default All |
| Markdown compose | **done** | Dashed “+ Log a win” strip → in-place editor |
| Cards with markdown | **done** | `TextView.markdown`; pastel left accent |
| Ask agent to summarize | **done** | Paste-only distill prompt |
| Capture agent output | **done** | `hc read --lines 80`, ANSI stripped, draft |
| Period status report | **done** | Grouped markdown; paste or export |
| Hide from reports | **done** | `hidden` frontmatter; Hidden on filter |
| Delete | **done** | removes `.md` file |
| Local markdown storage | **done** | `appHome()/data/accomplishments/*.md` |
| Split Export all / report / selected | **done** | |
| README install instructions | **done** | `README.md`, `scripts/install.py`, `RECIPE.md` |
| Add-to-wins skill across harnesses | **done** | Installed into Claude/Grok/OpenCode/Cursor/agents/Herdr; invokes only when `HC_TERMINAL_ID` is set |
| No secrets / personal paths in repo | **done** | `.gitignore`; keys.json is shortcuts only |

## What was implemented

```
mods/accomplishments/main.js
mods/accomplishments/storage.js
mods/accomplishments/mod.json
mods/accomplishments/trophy.svg
mods/accomplishments/trash.svg
mods/accomplishments/preview.svg
layouts/herdr-accomplishments.json
keys.json
skills/add-to-wins/SKILL.md
skills/add-to-wins/scripts/add_win.py
scripts/install.py
scripts/test_storage.py
scripts/test_add_win.py
README.md
RECIPE.md
LICENSE
.gitignore
STATE.md
CLAUDE.md
```

## Integration assumptions

1. Users install into Herdr app home and switch to layout **Herdr Accomplishments** (`ctrl-shift-l`), or use overlay mode without the layout.
2. Ask / Prompt / Report target the space’s best agent (focused → blocked → working → idle → done), else a terminal pane in the space.
3. Paste uses the system clipboard briefly; does not auto-submit.
4. Items are local-only under the Herdr home; not synced across machines.
5. Capture is a first-pass distill of the agent screen. The person edits before saving.

## Build / test results

| Check | Result |
| --- | --- |
| `python3 scripts/test_storage.py` | **OK** (7 tests) |
| `herdr-app check mods/accomplishments` (project path) | **check passed** |
| Secret/path leak scan on repo files | **clean** |

## Next steps

1. Optional gallery `preview.png` screenshot for the Herdr mod gallery.
2. Optional: auto-offer capture when an agent flips to `done`.
3. Optional: dock/panels.json integration for users on Dock layouts.
