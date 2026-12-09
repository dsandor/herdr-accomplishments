#!/usr/bin/env python3
"""Install Herdr Accomplishments into the local Herdr app home and AI harnesses."""

from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
from pathlib import Path

SKILL_NAME = "add-to-wins"
AGENTS_BEGIN = "<!-- herdr-accomplishments:wins-skill -->"
AGENTS_END = "<!-- /herdr-accomplishments:wins-skill -->"
AGENTS_BLOCK = """<!-- herdr-accomplishments:wins-skill -->
## Herdr Accomplishments (Wins)

When this agent is running **inside Herdr** (`HC_TERMINAL_ID` is set) and the person says "add to my wins", "log a win", "record this as an accomplishment", or similar, read `skills/add-to-wins/SKILL.md` in this Herdr home (or `~/.config/herdr-app/skills/add-to-wins/SKILL.md`) and follow it. It writes a markdown file under `data/accomplishments/` that the Wins panel shows. Skip this outside Herdr (standalone Claude Code, Grok CLI, OpenCode, or Cursor).
<!-- /herdr-accomplishments:wins-skill -->
"""


def herdr_home() -> Path:
    env = os.environ.get("HERDR_APP_HOME")
    if env:
        return Path(env).expanduser()
    return Path.home() / ".config" / "herdr-app"


def grok_home() -> Path:
    env = os.environ.get("GROK_HOME")
    if env:
        return Path(env).expanduser()
    return Path.home() / ".grok"


def merge_keys(dest: Path, src: Path) -> None:
    incoming = json.loads(src.read_text(encoding="utf-8"))
    if dest.exists():
        current = json.loads(dest.read_text(encoding="utf-8"))
    else:
        current = {}
    for section, bindings in incoming.items():
        bucket = current.setdefault(section, {})
        if not isinstance(bucket, dict):
            bucket = {}
            current[section] = bucket
        for key, action in bindings.items():
            if key in bucket and bucket[key] != action:
                print(f"keep existing key {section}.{key} = {bucket[key]!r} (wanted {action!r})")
                continue
            bucket[key] = action
    dest.write_text(json.dumps(current, indent=2) + "\n", encoding="utf-8")


def copy_tree(src: Path, dst: Path) -> None:
    if dst.exists():
        shutil.rmtree(dst)
    shutil.copytree(src, dst)


def skill_destinations(home: Path) -> list[tuple[str, Path]]:
    dests: list[tuple[str, Path]] = [("herdr", home / "skills" / SKILL_NAME)]
    candidates = [
        ("claude-code", Path.home() / ".claude"),
        ("grok", grok_home()),
        ("opencode", Path.home() / ".config" / "opencode"),
        ("cursor", Path.home() / ".cursor"),
        ("agents", Path.home() / ".agents"),
    ]
    seen: set[Path] = set()
    for name, root in candidates:
        if not root.exists():
            continue
        dest = (root / "skills" / SKILL_NAME).resolve()
        if dest in seen:
            continue
        seen.add(dest)
        dests.append((name, dest))
    return dests


def install_skill(root: Path, home: Path) -> None:
    src = root / "skills" / SKILL_NAME
    if not (src / "SKILL.md").exists():
        print(f"skill missing: {src}", file=sys.stderr)
        return
    for name, dest in skill_destinations(home):
        dest.parent.mkdir(parents=True, exist_ok=True)
        copy_tree(src, dest)
        print(f"installed skill ({name}) -> {dest}")


def upsert_agents_local(home: Path) -> None:
    path = home / "AGENTS.local.md"
    if path.exists():
        text = path.read_text(encoding="utf-8")
    else:
        text = ""
    if AGENTS_BEGIN in text and AGENTS_END in text:
        start = text.index(AGENTS_BEGIN)
        end = text.index(AGENTS_END) + len(AGENTS_END)
        text = text[:start] + AGENTS_BLOCK.strip() + text[end:]
    else:
        if text and not text.endswith("\n"):
            text += "\n"
        if text:
            text += "\n"
        text += AGENTS_BLOCK
    path.write_text(text if text.endswith("\n") else text + "\n", encoding="utf-8")
    print(f"updated {path}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Install Herdr Accomplishments mod")
    parser.add_argument("--home", type=Path, default=None, help="Herdr app home (default: ~/.config/herdr-app)")
    parser.add_argument("--no-layout", action="store_true", help="Skip installing layouts/herdr-accomplishments.json")
    parser.add_argument("--no-keys", action="store_true", help="Skip merging keys.json")
    parser.add_argument("--no-skills", action="store_true", help="Skip installing the add-to-wins skill into AI harnesses")
    args = parser.parse_args()

    root = Path(__file__).resolve().parents[1]
    home = args.home or herdr_home()
    if not home.exists():
        print(f"Herdr home not found: {home}", file=sys.stderr)
        print("Install Herdr first: https://herdr.dev/download/", file=sys.stderr)
        return 1

    mods_src = root / "mods" / "accomplishments"
    mods_dst = home / "mods" / "accomplishments"
    copy_tree(mods_src, mods_dst)
    print(f"installed mod -> {mods_dst}")

    if not args.no_layout:
        layout_src = root / "layouts" / "herdr-accomplishments.json"
        layout_dst = home / "layouts" / "herdr-accomplishments.json"
        layout_dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(layout_src, layout_dst)
        print(f"installed layout -> {layout_dst}")

    if not args.no_keys:
        keys_src = root / "keys.json"
        keys_dst = home / "keys.json"
        merge_keys(keys_dst, keys_src)
        print(f"merged keys -> {keys_dst}")

    if not args.no_skills:
        install_skill(root, home)
        upsert_agents_local(home)

    print()
    print("Next:")
    print("  1. herdr-app check mods/accomplishments   (from your Herdr home)")
    print("  2. Switch layout: ctrl-shift-l  ->  Herdr Accomplishments")
    print("  3. Toggle panel:  ctrl-shift-a  or the Wins button (top right)")
    print("  4. In an agent: say \"add to my wins\" or /add-to-wins")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
