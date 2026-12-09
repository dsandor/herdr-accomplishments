---
name: add-to-wins
description: Log a completed accomplishment into the Herdr Wins panel as a local markdown file. Use ONLY when this conversation is running inside the Herdr desktop app (an agent pane / Herdr-core terminal with HC_TERMINAL_ID). Use when the user says "add to my wins", "log a win", "record this as an accomplishment", "save this to wins", "put that in accomplishments", or runs /add-to-wins. Do not use in standalone Claude Code, Grok CLI, OpenCode, or Cursor sessions outside Herdr.
---

# Add to Wins

Write one accomplishment into Herdr Accomplishments. The Wins panel watches `~/.config/herdr-app/data/accomplishments/` and picks up new files immediately.

## Herdr only

This skill is for agents **inside Herdr**. A Herdr terminal sets `HC_TERMINAL_ID` (and usually `HC_TERMINAL_SOCKET`).

Before doing anything else:

1. If `HC_TERMINAL_ID` is unset, **stop**. Do not write a file. Say Wins lives in Herdr, and they can log it from the Wins panel there.
2. If it is set, continue.

Standalone Claude Code, Grok CLI, OpenCode, and Cursor (no Herdr terminal) never invoke this skill.

## When this fires

The person is in Herdr and wants a **done** piece of work stored as a win. Typical phrasing: "add to my wins", "log that as a win", "record this accomplishment".

## Steps

1. Confirm Herdr (`HC_TERMINAL_ID`). Otherwise stop.
2. Distill **one** short markdown body from the conversation (or `$ARGUMENTS` if they named the win). Done work only. No plans, no next steps, no secrets, tokens, or file paths that look private.
3. Infer the space name: git repo folder (`git rev-parse --show-toplevel`), else the current directory name.
4. Run the bundled writer. Prefer the copy next to this skill; fall back to the Herdr home copy.

```sh
python3 "${SKILL_DIR}/scripts/add_win.py" \
  --body "<markdown body>" \
  --space-name "<space or repo name>" \
  --source agent \
  --agent-app "<claude-code | grok | opencode | cursor | herdr>"
```

If `${SKILL_DIR}` is empty, use:

```sh
python3 ~/.config/herdr-app/skills/add-to-wins/scripts/add_win.py --body "..." --space-name "..." --source agent --agent-app "..."
```

Pass `--home` only when `HERDR_APP_HOME` is set to a non-default Herdr folder.

5. Tell the person the file path the script printed. The Wins panel shows it under that space. They do not need to restart Herdr. If the script exits 2, this session is not inside Herdr; do not retry with flags.

## Body shape

```md
Shipped the Wins panel with space-colored group headers.
```

A heading plus a short bullet list is fine. Keep it to what actually shipped.

## Do not

- Invent work that did not happen in this session.
- Overwrite other `.md` files.
- Commit `data/accomplishments` to git.
- Run the writer from a standalone harness to “just log it anyway.”
