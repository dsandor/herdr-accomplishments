# Herdr Accomplishments

A [Herdr](https://herdr.dev/) UI mod that adds a **Wins panel** on the right side of the app. Log what shipped this day, week, or month, grouped by space with color-coded headers. Capture summaries from Claude Code, Grok, OpenCode, and other agents. Export a living status report.

![Herdr Accomplishments](mods/accomplishments/preview.svg)

## Features

- **Top-right Wins button** toggles a right-side accomplishments panel (layout mode)
- **Cross-space log, grouped by space** — each group header uses that space’s color and name
- **Day / Week / Month** period filter (default: this week, Monday start)
- **Space / All toggle** — default is all spaces so grouping is visible
- **Ask the agent** pastes a “what did you ship?” prompt into the space’s agent (Enter still needed)
- **Capture** reads the agent’s last screen and opens an editable draft
- **Report** pastes a markdown status report for the current period into the agent
- **Hide** items from reports without deleting them
- **Split Export** for all items, this period’s report, or a selected subset
- **Local storage** as markdown files under the Herdr app home (`data/accomplishments/*.md`)
- **Add to my wins skill** — say “add to my wins” in an agent **running inside Herdr**; install copies the skill into Claude Code, Grok, OpenCode, and Cursor so they see it there, but it only runs when `HC_TERMINAL_ID` is set

## Requirements

- [Herdr desktop app](https://herdr.dev/download/) (not Herdr TUI)
- macOS, Linux, or Windows

## Install (recommended)

### One-line agent install

Paste this into an agent running in Herdr (or any coding agent with access to this repo):

```text
Read ~/.config/herdr-app/AGENTS.md, then add this mod from the herdr-accomplishments repo:
run python3 scripts/install.py from the clone,
run herdr-app check mods/accomplishments, then switch to the Herdr Accomplishments layout.
```

### Install script

From a clone of this repository:

```sh
python3 scripts/install.py
```

Options:

```sh
python3 scripts/install.py --no-layout   # mod only (window overlay via shortcut)
python3 scripts/install.py --no-keys     # do not touch keys.json
python3 scripts/install.py --no-skills   # skip copying the add-to-wins skill into AI harnesses
python3 scripts/install.py --home /path  # custom HERDR_APP_HOME
```

### Manual install

1. Copy `mods/accomplishments/` → `~/.config/herdr-app/mods/accomplishments/`
2. Copy `layouts/herdr-accomplishments.json` → `~/.config/herdr-app/layouts/herdr-accomplishments.json`
3. Merge `keys.json` into `~/.config/herdr-app/keys.json` (default: `ctrl-shift-a` → `accomplishments.toggle`)
4. Validate:

```sh
cd ~/.config/herdr-app && herdr-app check mods/accomplishments
```

5. Copy `skills/add-to-wins/` into each harness that exists on this machine (`~/.claude/skills/`, `~/.grok/skills/`, `~/.config/opencode/skills/`, `~/.cursor/skills/`, `~/.agents/skills/`, and `~/.config/herdr-app/skills/`)
6. In Herdr, switch layout with **ctrl-shift-l** → **Herdr Accomplishments**

## Usage

| Action | How |
| --- | --- |
| Open / close panel | Top-right **Wins** button, or `ctrl-shift-a` |
| Period | **Day** / **Week** / **Month** pills |
| Scope | **Space** (current) or **All** (grouped by space) |
| Add | Type markdown → **Done** (bound to the active space) |
| Ask agent | **Ask** — pastes a summarize-this-session prompt; press Enter |
| Capture | **Capture** — last agent output becomes an editable draft |
| Status report | **Report** — pastes this period’s grouped markdown into the agent |
| Hide | Card **Hide** — stays on disk, drops out of reports until **Show** |
| Delete | Card **Delete** |
| Export all | Primary **Export all** segment |
| Export report | Chevron → **Export report** |
| Export selection | Chevron → **Export selection**; card checkboxes appear |
| Add from an agent | In a **Herdr** agent pane, say **add to my wins** or `/add-to-wins` (skipped in standalone Claude / Grok / OpenCode / Cursor) |

Without the layout, `ctrl-shift-a` / `mod.open {name: accomplishments}` opens the panel as a floating window.

## Storage

Accomplishments are plain markdown files with a short frontmatter block:

```text
~/.config/herdr-app/data/accomplishments/
  a_<id>.md
```

Example file:

```md
---
id: a_example
space_id: abc123
space_name: my-repo
created_at: 2026-12-09T12:00:00.000Z
updated_at: 2026-12-09T12:00:00.000Z
occurred_at: 2026-12-09T12:00:00.000Z
source: manual
agent_app:
hidden: false
---
Shipped the Wins panel with space-colored group headers.
```

No accounts, no network calls, no telemetry from this mod. Do not commit your `data/accomplishments` folder.

## Development

```sh
python3 scripts/test_storage.py
python3 scripts/test_add_win.py
# after copying into the Herdr home:
herdr-app check ~/.config/herdr-app/mods/accomplishments
```

## Security

- This mod is **trusted Herdr code** (as all mods are): it can read/write under the Herdr home, run `hc read` on terminals you choose, and paste into those terminals.
- It does **not** ship secrets, tokens, or personal paths.
- Review `mods/accomplishments/main.js` before installing someone else’s fork.

## License

Apache-2.0 — see [LICENSE](LICENSE).
