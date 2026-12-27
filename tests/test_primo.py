"""Unit tests for Primo's body, memory, file sandbox, webpage extractor, and web routes."""

import base64
from pathlib import Path
import tempfile
import unittest

from fastapi import HTTPException

from primo.agent import _build_showcase_payload, _describe_tool_start
from primo.body import RobotBody
from primo.memory import ChatHistoryStore, PrimoMemory
from primo.routes import (
    MoveRequest,
    RuntimeConfigUpdate,
    _decode_image_data_url,
    get_config,
    manual_move,
    parse_wake_transcript,
    recharge_body,
    update_config,
)
from primo.tools import (
    ResearchTools,
    ShowcaseTools,
    SystemPulseTools,
    WorkspaceTools,
    extract_readable_text,
    is_safe_public_url,
    is_sensitive_file,
)
from primo.web import serve_app


class TestPrimoBody(unittest.TestCase):
    def test_drive_and_boundary_reflex(self) -> None:
        body = RobotBody()
        res = body.drive("forward", duration_sec=2.0, speed=50)
        self.assertTrue(res["ok"])
        self.assertFalse(res["obstacle_detected"])
        self.assertGreater(body.y_cm, 0)

        res2 = body.drive("forward", duration_sec=5.0, speed=100)
        self.assertTrue(res2["ok"])
        self.assertTrue(res2["obstacle_detected"])
        self.assertEqual(body.y_cm, 200.0)

    def test_expression_and_head(self) -> None:
        body = RobotBody()
        self.assertTrue(body.set_expression("curious")["ok"])
        self.assertEqual(body.ascii_face(), "[ (o)   (O) ]")
        res = body.move_head(pan=120, tilt=-90)
        self.assertEqual(res["head_pan"], 90)
        self.assertEqual(res["head_tilt"], -45)

    def test_recharge(self) -> None:
        body = RobotBody(battery_pct=20.0, eye_mood="sleepy")
        res = body.recharge()
        self.assertTrue(res["ok"])
        self.assertEqual(body.battery_pct, 100.0)
        self.assertEqual(body.eye_mood, "happy")


class TestPrimoMemory(unittest.TestCase):
    def test_remember_recall_forget(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            mem = PrimoMemory(Path(tmp) / "mem.json")
            mem.remember("User is building a Companion AI Agent named Primo")
            self.assertEqual(len(mem.recall_all()), 1)

            mem2 = PrimoMemory(Path(tmp) / "mem.json")
            self.assertEqual(
                mem2.recall_all(),
                ["User is building a Companion AI Agent named Primo"],
            )

            removed = mem2.forget("companion")
            self.assertEqual(removed["removed"], 1)
            self.assertEqual(mem2.recall_all(), [])

            mem2.remember("Fact A", category="projects")
            mem2.remember("Fact B", category="study")
            # Near-duplicate fact should update in place instead of duplicating
            dup = mem2.remember("Fact A", category="projects")
            self.assertTrue(dup["deduplicated"])
            self.assertEqual(len(mem2.recall_items()), 2)
            self.assertEqual(mem2.recall_items()[0]["category"], "projects")

            deleted = mem2.delete_at(0)
            self.assertTrue(deleted["ok"])
            self.assertEqual(mem2.recall_all(), ["[study] Fact B"])

    def test_chat_history_persistence(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "history.json"
            store = ChatHistoryStore(p)
            store.append("user", "Hello Primo")
            store.append("primo", "Hi there!", ["Expression set to [happy]"])

            reloaded = ChatHistoryStore(p)
            self.assertEqual(len(reloaded.list_all()), 2)
            self.assertEqual(reloaded.list_all()[1]["text"], "Hi there!")
            reloaded.clear()
            self.assertEqual(reloaded.list_all(), [])


class TestWorkspaceAndWeb(unittest.TestCase):
    def test_file_sandbox_list_read_search(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "notes.txt").write_text(
                "Hello Primo!\nCompanion AI Agent ready.\n", encoding="utf-8"
            )
            ws = WorkspaceTools(allowed_dirs=[root])

            listed = ws.list_files()
            self.assertTrue(listed["ok"])
            self.assertIn("notes.txt", listed["entries"])

            read = ws.read_file("notes.txt")
            self.assertTrue(read["ok"])
            self.assertIn("Companion AI Agent ready.", read["content"])

            found = ws.search_files("companion")
            self.assertTrue(found["ok"])
            self.assertEqual(len(found["matches"]), 1)

            blocked = ws.read_file("../../../Windows/win.ini")
            self.assertFalse(blocked["ok"])
            self.assertIn("Access denied", blocked["error"])

    def test_extract_readable_text(self) -> None:
        html = (
            "<html><head><script>evil()</script><style>body{}</style></head>"
            "<body><nav>Menu</nav><main><h1>Primo</h1><p>Hello world!</p></main></body></html>"
        )
        text = extract_readable_text(html)
        self.assertIn("Primo", text)
        self.assertIn("Hello world!", text)
        self.assertNotIn("evil()", text)
        self.assertNotIn("Menu", text)

    def test_web_pages_exist(self) -> None:
        self.assertTrue(Path(serve_app().path).exists())
        cfg = get_config()
        self.assertIn("thinking_level", cfg)
        self.assertNotIn("gemini_api_key", cfg)
        updated = update_config(RuntimeConfigUpdate(thinking_level="LOW", temperature=0.8, max_steps=8))
        self.assertTrue(updated["ok"])
        self.assertEqual(updated["config"]["temperature"], 0.8)
        self.assertEqual(updated["config"]["max_steps"], 8)

    def test_showcase_payload_and_tool_labels(self) -> None:
        self.assertIn("SCANNING WEB", _describe_tool_start("search_web", {"query": "robotics"}))
        payload = _build_showcase_payload(
            "read_file",
            {"path": "README.md"},
            {"ok": True, "path": "README.md", "content": "1: # Primo", "total_lines": 1},
        )
        self.assertIsNotNone(payload)
        self.assertEqual(payload["kind"], "file")
        self.assertIsNone(_build_showcase_payload("read_file", {}, {"ok": False}))

        widgets = ShowcaseTools()
        t_res = widgets.show_timer("Focus", 90)
        self.assertTrue(t_res["ok"])
        self.assertEqual(_build_showcase_payload("show_timer", {}, t_res)["kind"], "timer")

        c_res = widgets.show_checklist("Parts", ["Raspberry Pi", "Motors"])
        self.assertTrue(c_res["ok"])
        self.assertEqual(_build_showcase_payload("show_checklist", {}, c_res)["kind"], "checklist")

        n_res = widgets.show_note("Reminder", "Check battery level")
        self.assertTrue(n_res["ok"])
        self.assertEqual(_build_showcase_payload("show_note", {}, n_res)["kind"], "note")

    def test_wake_word_parser(self) -> None:
        hit, cmd = parse_wake_transcript("Hey Primo, set a 5 minute timer")
        self.assertTrue(hit)
        self.assertEqual(cmd, "set a 5 minute timer")

        hit2, cmd2 = parse_wake_transcript("Primo")
        self.assertTrue(hit2)
        self.assertEqual(cmd2, "")

        hit3, _ = parse_wake_transcript("just talking about something else")
        self.assertFalse(hit3)

    def test_system_pulse_and_git_sandbox(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            ws = WorkspaceTools(allowed_dirs=[Path(tmp)])
            pulse_tools = SystemPulseTools(workspace=ws)

            snap = pulse_tools.get_system_pulse()
            self.assertTrue(snap["ok"])
            self.assertIn(snap["status"], ("CALM", "BUSY", "STRESSED"))
            self.assertGreaterEqual(snap["ram_pct"], 0)
            self.assertIn("top_processes", snap)

            # Git check outside allowed dirs must be denied
            denied = pulse_tools.check_git_status("C:/Windows")
            self.assertFalse(denied["ok"])
            self.assertIn("Access denied", denied["error"])

    def test_sensitive_files_blocked(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / ".env").write_text("GEMINI_API_KEY=super_secret", encoding="utf-8")
            (root / ".env.example").write_text("GEMINI_API_KEY=your_key", encoding="utf-8")
            (root / "private.pem").write_text("PRIVATE KEY", encoding="utf-8")
            ws = WorkspaceTools(allowed_dirs=[root])

            self.assertFalse(ws.read_file(".env")["ok"])
            self.assertFalse(ws.read_file("private.pem")["ok"])
            self.assertTrue(ws.read_file(".env.example")["ok"])

            # Search must also skip sensitive files
            found = ws.search_files("super_secret")
            self.assertTrue(found["ok"])
            self.assertEqual(found["matches"], [])

    def test_ssrf_blocks_local_and_private_urls(self) -> None:
        rt = ResearchTools()
        for bad_url in (
            "http://127.0.0.1:8000/api/state",
            "http://localhost:8000/",
            "http://192.168.1.1/",
            "http://169.254.169.254/latest/meta-data/",
            "file:///C:/Windows/win.ini",
        ):
            ok, _reason = is_safe_public_url(bad_url)
            self.assertFalse(ok, f"Expected SSRF block for {bad_url}")
            self.assertFalse(rt.read_webpage(bad_url)["ok"])

    def test_camera_image_decode_and_body_routes(self) -> None:
        sample = base64.b64encode(b"fake-jpeg-bytes").decode("ascii")
        raw, mime = _decode_image_data_url(f"data:image/jpeg;base64,{sample}")
        self.assertEqual(raw, b"fake-jpeg-bytes")
        self.assertEqual(mime, "image/jpeg")

        with self.assertRaises(HTTPException):
            _decode_image_data_url("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=")

        moved = manual_move(MoveRequest(direction="forward", duration_sec=0.5, speed=50))
        self.assertTrue(moved["ok"])
        recharged = recharge_body()
        self.assertTrue(recharged["ok"])
        self.assertEqual(recharged["state"]["body"]["battery_pct"], 100.0)


if __name__ == "__main__":
    unittest.main()
