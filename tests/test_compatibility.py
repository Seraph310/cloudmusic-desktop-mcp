import io
import json
import unittest
from pathlib import Path
from unittest.mock import patch

import server


class CompatibilityTests(unittest.TestCase):
    @patch.object(server, "_is_cloudmusic_running", return_value=True)
    @patch.object(server, "_cloudmusic_exe", return_value=Path("missing.exe"))
    @patch.object(server, "_cdp_target", return_value={"id": "main"})
    @patch.object(server, "_cdp_send")
    def test_open_channel_without_store_is_not_queue_ready(self, send, *_):
        send.return_value = {"store_ready": False, "search_ready": True,
                             "error": "Compatible player module not found"}
        result = server.get_netease_status()
        self.assertTrue(result["control_channel_ready"])
        self.assertFalse(result["queue_control_ready"])
        self.assertTrue(result["client_search_ready"])
        self.assertIn("not found", result["diagnostic"])

    @patch.object(server, "_cdp_send")
    @patch.object(server.urllib.request, "urlopen")
    def test_selects_main_page_after_incompatible_lyrics_page(self, urlopen, send):
        urlopen.return_value = io.BytesIO(json.dumps([
            {"id": "lyrics", "type": "page", "url": "orpheus://lyrics"},
            {"id": "main", "type": "page", "url": "orpheus://orpheus"},
        ]).encode())
        send.side_effect = [{"store_ready": False}, {"store_ready": True}]
        self.assertEqual(server._cdp_target()["id"], "main")

    @patch.object(server, "_cdp_evaluate", return_value={"store_ready": False})
    def test_incompatible_runtime_stops_before_dispatch(self, evaluate):
        with self.assertRaisesRegex(RuntimeError, "unavailable"):
            server.set_netease_volume(30)
        self.assertEqual(evaluate.call_count, 1)
        self.assertNotIn("playing/setVolume", evaluate.call_args.args[0])

    @patch.object(server, "_ensure_client_runtime", return_value={"search_ready": True})
    @patch.object(server, "_cdp_evaluate", return_value={"code": 500, "message": "failure"})
    def test_bad_search_payload_does_not_look_like_zero_results(self, *_):
        with self.assertRaisesRegex(RuntimeError, "invalid search response"):
            server._search_via_client("sample", "song", 5)

    @patch.object(server, "_ensure_client_runtime", return_value={"search_ready": False})
    @patch.object(server, "_cdp_evaluate")
    def test_missing_search_never_calls_any_export(self, evaluate, _):
        with self.assertRaises(RuntimeError):
            server._search_via_client("sample", "song", 5)
        evaluate.assert_not_called()

    def test_nonlocal_debugger_address_is_rejected(self):
        with patch.object(server.websocket, "create_connection") as connect:
            with self.assertRaisesRegex(RuntimeError, "non-local"):
                server._cdp_send({"webSocketDebuggerUrl": "ws://example.com:9223/devtools/page/a"}, "true")
            connect.assert_not_called()


if __name__ == "__main__":
    unittest.main()
