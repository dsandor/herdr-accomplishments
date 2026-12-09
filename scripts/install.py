#!/usr/bin/env python3
"""Install Herdr Accomplishments into the local Herdr app home."""

from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
from pathlib import Path


def herdr_home() -> Path:
    env = os.environ.get("HERDR_APP_HOME")
    if env:
        return Path(env).expanduser()
    return Path.home() / ".config" / "herdr-app"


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


def main() -> int:
    parser = argparse.ArgumentParser(description="Install Herdr Accomplishments mod")
    parser.add_argument("--home", type=Path, default=None, help="Herdr app home (default: ~/.config/herdr-app)")
    parser.add_argument("--no-layout", action="store_true", help="Skip installing layouts/herdr-accomplishments.json")
    parser.add_argument("--no-keys", action="store_true", help="Skip merging keys.json")
    args = parser.parse_args()

    root = Path(__file__).resolve().parents[1]
    home = args.home or herdr_home()
    if not home.exists():
        print(f"Herdr home not found: {home}", file=sys.stderr)
        print("Install Herdr first: https://herdr.dev/download/", file=sys.stderr)
        return 1

    mods_src = root / "mods" / "accomplishments"
    mods_dst = home / "mods" / "accomplishments"
    if mods_dst.exists():
        shutil.rmtree(mods_dst)
    shutil.copytree(mods_src, mods_dst)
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

    print()
    print("Next:")
    print("  1. herdr-app check mods/accomplishments   (from your Herdr home)")
    print("  2. Switch layout: ctrl-shift-l  ->  Herdr Accomplishments")
    print("  3. Toggle panel:  ctrl-shift-a  or the Wins button (top right)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
