#!/usr/bin/env python3
"""Write one Herdr accomplishment markdown file under the app home."""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path


def herdr_home(explicit: Path | None = None) -> Path:
    if explicit:
        return explicit.expanduser()
    env = os.environ.get("HERDR_APP_HOME")
    if env:
        return Path(env).expanduser()
    return Path.home() / ".config" / "herdr-app"


def accomplishments_dir(home: Path) -> Path:
    return home / "data" / "accomplishments"


def safe_id(value: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_-]", "_", value or "")[:80]
    return cleaned or "win"


def new_id(now: datetime | None = None) -> str:
    stamp = now or datetime.now(timezone.utc)
    t = format(int(stamp.timestamp() * 1000), "x")
    r = f"{os.urandom(3).hex()}"
    return f"a_{t}_{r}"


def format_meta(value) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"
    text = "" if value is None else str(value)
    if text == "" or re.search(r"[:#\n\r]", text) or text != text.strip():
        return json.dumps(text)
    return text


def serialize_item(item: dict) -> str:
    meta = [
        ("id", item["id"]),
        ("space_id", item.get("spaceId", "")),
        ("space_name", item.get("spaceName", "")),
        ("created_at", item.get("createdAt", "")),
        ("updated_at", item.get("updatedAt", "")),
        ("occurred_at", item.get("occurredAt") or item.get("createdAt", "")),
        ("source", item.get("source", "manual")),
        ("agent_app", item.get("agentApp", "")),
        ("hidden", bool(item.get("hidden"))),
    ]
    body = item.get("body") or ""
    if body and not body.endswith("\n"):
        body += "\n"
    lines = [f"{k}: {format_meta(v)}" for k, v in meta]
    return "---\n" + "\n".join(lines) + "\n---\n" + body


def infer_space_name(cwd: Path | None = None) -> str:
    here = cwd or Path.cwd()
    try:
        result = subprocess.run(
            ["git", "rev-parse", "--show-toplevel"],
            cwd=here,
            capture_output=True,
            text=True,
            timeout=5,
        )
        if result.returncode == 0:
            top = result.stdout.strip()
            if top:
                return Path(top).name
    except (OSError, subprocess.SubprocessError):
        pass
    return here.name or "space"


def inside_herdr(env: dict | None = None) -> bool:
    """True when this process is a Herdr-core terminal, not a standalone harness."""
    e = env if env is not None else os.environ
    return bool(e.get("HC_TERMINAL_ID") or e.get("HC_TERMINAL_SOCKET"))


def infer_agent_app() -> str:
    if os.environ.get("CLAUDECODE") or os.environ.get("CLAUDE_CODE") or os.environ.get("CLAUDE_PLUGIN_ROOT"):
        return "claude-code"
    if os.environ.get("GROK_HOME") or os.environ.get("GROK_SESSION_ID"):
        return "grok"
    if os.environ.get("OPENCODE") or os.environ.get("OPENCODE_DIR"):
        return "opencode"
    if os.environ.get("CURSOR_PLUGIN_ROOT") or os.environ.get("CURSOR_TRACE_ID"):
        return "cursor"
    return "agent"


def write_win(
    body: str,
    *,
    home: Path | None = None,
    space_name: str = "",
    space_id: str = "",
    source: str = "agent",
    agent_app: str = "",
    now: datetime | None = None,
) -> Path:
    text = (body or "").strip()
    if not text:
        raise ValueError("body is empty")
    stamp = now or datetime.now(timezone.utc)
    iso = stamp.strftime("%Y-%m-%dT%H:%M:%S.000Z")
    item_id = new_id(stamp)
    item = {
        "id": item_id,
        "spaceId": space_id,
        "spaceName": space_name or infer_space_name(),
        "createdAt": iso,
        "updatedAt": iso,
        "occurredAt": iso,
        "source": source or "agent",
        "agentApp": agent_app,
        "hidden": False,
        "body": text,
    }
    dest_home = herdr_home(home)
    folder = accomplishments_dir(dest_home)
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{safe_id(item_id)}.md"
    path.write_text(serialize_item(item), encoding="utf-8")
    return path


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Log a Herdr accomplishment (win)")
    parser.add_argument("--body", default="", help="Markdown body of the win")
    parser.add_argument("--body-file", type=Path, default=None, help="Read body from a file")
    parser.add_argument("--space-name", default="", help="Space / repo name")
    parser.add_argument("--space-id", default="", help="Herdr space id if known")
    parser.add_argument("--source", default="agent", help="manual or agent")
    parser.add_argument("--agent-app", default="", help="claude-code, grok, opencode, herdr, …")
    parser.add_argument("--home", type=Path, default=None, help="Herdr app home")
    parser.add_argument(
        "--allow-standalone",
        action="store_true",
        help=argparse.SUPPRESS,
    )
    args = parser.parse_args(argv)

    if not args.allow_standalone and not inside_herdr():
        print(
            "add-to-wins only runs inside Herdr (this session has no HC_TERMINAL_ID).",
            file=sys.stderr,
        )
        return 2

    body = args.body
    if args.body_file:
        body = args.body_file.read_text(encoding="utf-8")
    elif not body and not sys.stdin.isatty():
        body = sys.stdin.read()

    try:
        path = write_win(
            body,
            home=args.home,
            space_name=args.space_name,
            space_id=args.space_id,
            source=args.source,
            agent_app=args.agent_app or infer_agent_app(),
        )
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    print(path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
