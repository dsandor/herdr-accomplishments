#!/usr/bin/env python3
"""Unit tests for accomplishments storage format (mirrors mods/accomplishments/storage.js)."""

from __future__ import annotations

import json
import re
import unittest
from datetime import datetime, timedelta, timezone
from collections import OrderedDict


FRONT_RE = re.compile(r"^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$")


def serialize_item(item: dict) -> str:
    meta = OrderedDict([
        ("id", item["id"]),
        ("space_id", item.get("spaceId", "")),
        ("space_name", item.get("spaceName", "")),
        ("created_at", item.get("createdAt", "")),
        ("updated_at", item.get("updatedAt", "")),
        ("occurred_at", item.get("occurredAt") or item.get("createdAt", "")),
        ("source", item.get("source", "manual")),
        ("agent_app", item.get("agentApp", "")),
        ("hidden", bool(item.get("hidden"))),
    ])

    def fmt(v):
        if isinstance(v, bool):
            return "true" if v else "false"
        s = str(v)
        if s == "" or re.search(r"[:#\n\r]", s) or s != s.strip():
            return json.dumps(s)
        return s

    lines = [f"{k}: {fmt(v)}" for k, v in meta.items()]
    body = item.get("body") or ""
    if body and not body.endswith("\n"):
        body += "\n"
    return "---\n" + "\n".join(lines) + "\n---\n" + body


def parse_item(text: str, fallback_id: str = "") -> dict:
    raw = text.lstrip("\ufeff")
    m = FRONT_RE.match(raw)
    if not m:
        return {
            "id": fallback_id or "a_x",
            "spaceId": "",
            "spaceName": "",
            "createdAt": "1970-01-01T00:00:00.000Z",
            "updatedAt": "1970-01-01T00:00:00.000Z",
            "occurredAt": "1970-01-01T00:00:00.000Z",
            "source": "manual",
            "agentApp": "",
            "hidden": False,
            "body": raw,
        }
    meta = {}
    for line in m.group(1).splitlines():
        if ":" not in line:
            continue
        key, val = line.split(":", 1)
        key = key.strip()
        val = val.strip()
        if (val.startswith('"') and val.endswith('"')) or (val.startswith("'") and val.endswith("'")):
            try:
                val = json.loads(val if val.startswith('"') else '"' + val[1:-1] + '"')
            except json.JSONDecodeError:
                val = val[1:-1]
        elif val == "true":
            val = True
        elif val == "false":
            val = False
        meta[key] = val
    created = str(meta.get("created_at") or "1970-01-01T00:00:00.000Z")
    return {
        "id": str(meta.get("id") or fallback_id or "a_x"),
        "spaceId": str(meta.get("space_id") or ""),
        "spaceName": str(meta.get("space_name") or ""),
        "createdAt": created,
        "updatedAt": str(meta.get("updated_at") or created),
        "occurredAt": str(meta.get("occurred_at") or created),
        "source": str(meta.get("source") or "manual"),
        "agentApp": str(meta.get("agent_app") or ""),
        "hidden": bool(meta.get("hidden")),
        "body": m.group(2) or "",
    }


def period_start(period: str, now: datetime) -> datetime:
    d = now.replace(hour=0, minute=0, second=0, microsecond=0)
    if period == "day":
        return d
    if period == "week":
        # Monday = 0 in Python weekday()
        diff = d.weekday()
        return d - timedelta(days=diff)
    if period == "month":
        return d.replace(day=1)
    return datetime(1970, 1, 1, tzinfo=now.tzinfo)


def in_period(item: dict, period: str, now: datetime) -> bool:
    if not period or period == "all":
        return True
    start = period_start(period, now)
    stamp = item.get("occurredAt") or item.get("createdAt") or ""
    try:
        when = datetime.fromisoformat(str(stamp).replace("Z", "+00:00"))
    except ValueError:
        return True
    if when.tzinfo and start.tzinfo is None:
        start = start.replace(tzinfo=when.tzinfo)
    return when >= start


def filter_items(items, space_id=None, show_all=True, period="week", show_hidden=False, now=None):
    if now is None:
        now = datetime.now(timezone.utc)
    out = []
    for n in items:
        if not show_hidden and n.get("hidden"):
            continue
        if not show_all and space_id and n.get("spaceId") != space_id:
            continue
        if not in_period(n, period, now):
            continue
        out.append(n)
    out.sort(key=lambda n: n.get("occurredAt") or n.get("updatedAt") or n.get("createdAt") or "", reverse=True)
    return out


def group_by_space(items, active_space_id=None):
    groups = OrderedDict()
    for item in items:
        key = item.get("spaceId") or "_none"
        if key not in groups:
            groups[key] = {
                "spaceId": item.get("spaceId") or "",
                "spaceName": item.get("spaceName") or item.get("spaceId") or "space",
                "items": [],
            }
        groups[key]["items"].append(item)
    out = list(groups.values())

    def sort_key(g):
        recent = g["items"][0].get("occurredAt") or ""
        active = 0 if active_space_id and g["spaceId"] == active_space_id else 1
        return (active, recent)

    # active first, then recency of first item (already newest-first in items)
    out.sort(key=lambda g: (
        0 if active_space_id and g["spaceId"] == active_space_id else 1,
        g["items"][0].get("occurredAt") or "",
    ), reverse=False)
    # recency among non-active: reverse occurred
    active = [g for g in out if active_space_id and g["spaceId"] == active_space_id]
    rest = [g for g in out if not (active_space_id and g["spaceId"] == active_space_id)]
    rest.sort(key=lambda g: g["items"][0].get("occurredAt") or "", reverse=True)
    return active + rest


def first_line(body: str) -> str:
    for line in body.splitlines():
        s = line.strip()
        if s:
            return re.sub(r"^[-*]\s+", "", re.sub(r"^#+\s*", "", s))
    return "Untitled"


def report_markdown(items, period="week", now=None):
    if now is None:
        now = datetime.now()
    groups = group_by_space(items)
    parts = [f"# Accomplishments — {period}", "", f"{len(items)} items across {len(groups)} spaces.", ""]
    for g in groups:
        parts.append(f"## {g['spaceName']}")
        parts.append("")
        for n in g["items"]:
            parts.append(f"- {first_line(n.get('body') or '')}")
        parts.append("")
    return "\n".join(parts)


def pastel_border(hex_color: str, mix: float = 0.55) -> str:
    h = hex_color.lower()
    r, g, b = (int(h[i : i + 2], 16) for i in (1, 3, 5))
    blend = lambda c: round(c + (255 - c) * mix)
    return "#{:02x}{:02x}{:02x}".format(blend(r), blend(g), blend(b))


def strip_ansi(text: str) -> str:
    text = re.sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", text)
    text = re.sub(r"\x1b\][^\x07]*\x07", "", text)
    return text


def distill_capture(raw: str, app="", space_name="") -> str:
    lines = [l.rstrip() for l in strip_ansi(raw).splitlines() if l.strip()]
    tail = lines[-48:]
    header = f"From {app}" if app else "From agent"
    if space_name:
        header = f"{header} · {space_name}" if app else f"From {space_name}"
    return header + "\n\n" + ("\n".join(tail) + ("\n" if tail else ""))


class StorageTests(unittest.TestCase):
    def test_roundtrip(self):
        item = {
            "id": "a_abc",
            "spaceId": "space-1",
            "spaceName": "demo-repo",
            "createdAt": "2026-01-01T12:00:00.000Z",
            "updatedAt": "2026-01-01T12:00:00.000Z",
            "occurredAt": "2026-01-01T12:00:00.000Z",
            "source": "agent",
            "agentApp": "claude-code",
            "hidden": False,
            "body": "# Shipped auth\n\n- item\n",
        }
        parsed = parse_item(serialize_item(item))
        self.assertEqual(parsed["id"], "a_abc")
        self.assertEqual(parsed["spaceId"], "space-1")
        self.assertEqual(parsed["source"], "agent")
        self.assertEqual(parsed["agentApp"], "claude-code")
        self.assertFalse(parsed["hidden"])
        self.assertIn("Shipped auth", parsed["body"])

    def test_space_name_with_colon(self):
        item = {
            "id": "a_1",
            "spaceId": "s",
            "spaceName": "host:path",
            "createdAt": "2026-01-01T00:00:00.000Z",
            "updatedAt": "2026-01-01T00:00:00.000Z",
            "occurredAt": "2026-01-01T00:00:00.000Z",
            "source": "manual",
            "agentApp": "",
            "hidden": False,
            "body": "x",
        }
        parsed = parse_item(serialize_item(item))
        self.assertEqual(parsed["spaceName"], "host:path")

    def test_period_and_hidden_filters(self):
        now = datetime(2026, 12, 9, 15, 0, tzinfo=timezone.utc)
        today = {
            "id": "today",
            "spaceId": "s1",
            "spaceName": "alpha",
            "occurredAt": "2026-12-09T10:00:00.000Z",
            "createdAt": "2026-12-09T10:00:00.000Z",
            "hidden": False,
            "body": "today",
        }
        last_week = {
            "id": "old",
            "spaceId": "s1",
            "spaceName": "alpha",
            "occurredAt": "2026-12-01T10:00:00.000Z",
            "createdAt": "2026-12-01T10:00:00.000Z",
            "hidden": False,
            "body": "old",
        }
        hidden = {
            "id": "hid",
            "spaceId": "s2",
            "spaceName": "beta",
            "occurredAt": "2026-12-09T11:00:00.000Z",
            "createdAt": "2026-12-09T11:00:00.000Z",
            "hidden": True,
            "body": "hidden",
        }
        week = filter_items([today, last_week, hidden], period="week", show_all=True, now=now)
        self.assertEqual([n["id"] for n in week], ["today"])
        shown = filter_items([today, last_week, hidden], period="month", show_all=True, show_hidden=True, now=now)
        self.assertEqual({n["id"] for n in shown}, {"today", "old", "hid"})
        space = filter_items([today, hidden], period="day", show_all=False, space_id="s1", now=now)
        self.assertEqual([n["id"] for n in space], ["today"])

    def test_group_by_space_active_first(self):
        items = [
            {"id": "b", "spaceId": "s2", "spaceName": "beta", "occurredAt": "2026-12-09T12:00:00.000Z", "body": "b"},
            {"id": "a", "spaceId": "s1", "spaceName": "alpha", "occurredAt": "2026-12-09T10:00:00.000Z", "body": "a"},
            {"id": "c", "spaceId": "s2", "spaceName": "beta", "occurredAt": "2026-12-09T09:00:00.000Z", "body": "c"},
        ]
        groups = group_by_space(items, active_space_id="s1")
        self.assertEqual([g["spaceName"] for g in groups], ["alpha", "beta"])
        self.assertEqual(len(groups[1]["items"]), 2)

    def test_report_markdown_groups(self):
        items = [
            {"id": "a", "spaceId": "s1", "spaceName": "alpha", "occurredAt": "2026-12-09T10:00:00.000Z", "body": "Shipped search"},
            {"id": "b", "spaceId": "s2", "spaceName": "beta", "occurredAt": "2026-12-09T11:00:00.000Z", "body": "Fixed flaky test"},
        ]
        md = report_markdown(items, period="week")
        self.assertIn("## alpha", md)
        self.assertIn("## beta", md)
        self.assertIn("- Shipped search", md)

    def test_distill_strips_ansi(self):
        raw = "\x1b[32mShipped panel\x1b[0m\nnext"
        out = distill_capture(raw, app="claude-code", space_name="herdr")
        self.assertNotIn("\x1b", out)
        self.assertIn("Shipped panel", out)
        self.assertIn("claude-code", out)
        self.assertIn("herdr", out)

    def test_pastel_border_is_lighter(self):
        base = "#3f74d9"
        pastel = pastel_border(base, 0.5)
        br = int(base[1:3], 16)
        pr = int(pastel[1:3], 16)
        self.assertGreater(pr, br)
        self.assertTrue(pastel.startswith("#") and len(pastel) == 7)


if __name__ == "__main__":
    unittest.main()
