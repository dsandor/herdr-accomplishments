#!/usr/bin/env python3
"""Tests for skills/add-to-wins/scripts/add_win.py."""

from __future__ import annotations

import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "skills" / "add-to-wins" / "scripts"))
sys.path.insert(0, str(ROOT / "scripts"))

import add_win  # noqa: E402
import install  # noqa: E402


class AddWinTests(unittest.TestCase):
    def test_serialize_quotes_colon_in_space_name(self):
        text = add_win.serialize_item({
            "id": "a_1",
            "spaceId": "s",
            "spaceName": "host:path",
            "createdAt": "2026-12-09T00:00:00.000Z",
            "updatedAt": "2026-12-09T00:00:00.000Z",
            "occurredAt": "2026-12-09T00:00:00.000Z",
            "source": "agent",
            "agentApp": "grok",
            "hidden": False,
            "body": "Shipped search",
        })
        self.assertIn('space_name: "host:path"', text)
        self.assertIn("Shipped search\n", text)
        self.assertTrue(text.startswith("---\n"))

    def test_write_win_creates_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            path = add_win.write_win(
                "Fixed the Space / All overflow",
                home=home,
                space_name="herdr-accomplishments",
                source="agent",
                agent_app="grok",
                now=datetime(2026, 12, 9, 15, 0, tzinfo=timezone.utc),
            )
            self.assertTrue(path.exists())
            self.assertEqual(path.parent, home / "data" / "accomplishments")
            body = path.read_text(encoding="utf-8")
            self.assertIn("space_name: herdr-accomplishments", body)
            self.assertIn("agent_app: grok", body)
            self.assertIn("source: agent", body)
            self.assertIn("Fixed the Space / All overflow", body)

    def test_empty_body_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(ValueError):
                add_win.write_win("   ", home=Path(tmp))

    def test_inside_herdr_detects_hc_terminal(self):
        self.assertTrue(add_win.inside_herdr({"HC_TERMINAL_ID": "t1d"}))
        self.assertTrue(add_win.inside_herdr({"HC_TERMINAL_SOCKET": "/tmp/herdr.sock"}))
        self.assertFalse(add_win.inside_herdr({}))
        self.assertFalse(add_win.inside_herdr({"GROK_SESSION_ID": "abc", "CURSOR_AGENT": "1"}))

    def test_cli_refuses_standalone_harness(self):
        with tempfile.TemporaryDirectory() as tmp:
            with patch.dict(add_win.os.environ, {"GROK_SESSION_ID": "x"}, clear=True):
                code = add_win.main([
                    "--home", tmp,
                    "--body", "should not write",
                    "--space-name", "demo",
                ])
            self.assertEqual(code, 2)
            self.assertEqual(list((Path(tmp) / "data" / "accomplishments").glob("*.md")), [])

    def test_cli_writes_from_body(self):
        with tempfile.TemporaryDirectory() as tmp:
            code = add_win.main([
                "--home", tmp,
                "--body", "Logged a win from CLI",
                "--space-name", "demo",
                "--agent-app", "claude-code",
                "--allow-standalone",
            ])
            self.assertEqual(code, 0)
            files = list((Path(tmp) / "data" / "accomplishments").glob("*.md"))
            self.assertEqual(len(files), 1)
            self.assertIn("Logged a win from CLI", files[0].read_text(encoding="utf-8"))

    def test_agents_local_upsert_is_idempotent(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            install.upsert_agents_local(home)
            install.upsert_agents_local(home)
            text = (home / "AGENTS.local.md").read_text(encoding="utf-8")
            self.assertEqual(text.count(install.AGENTS_BEGIN), 1)
            self.assertIn("add to my wins", text)


if __name__ == "__main__":
    unittest.main()
