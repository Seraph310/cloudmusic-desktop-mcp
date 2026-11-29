"""Behavioral tests execute the actual browser bridge using synthetic clients."""

import json
from pathlib import Path
import shutil
import subprocess
import unittest


ROOT = Path(__file__).resolve().parents[1]
NODE = shutil.which("node")


@unittest.skipUnless(NODE, "Node.js is needed to execute the JavaScript runtime fixtures")
class RuntimeDiscoveryTests(unittest.TestCase):
    def run_fixture(self, scenario):
        completed = subprocess.run(
            [NODE, str(ROOT / "tests" / "runtime_fixture.js"),
             str(ROOT / "cloudmusic_runtime" / "client_runtime.js"), scenario],
            capture_output=True, text=True, encoding="utf-8", timeout=10,
        )
        self.assertEqual(completed.returncode, 0, completed.stdout + completed.stderr)
        result = json.loads(completed.stdout)
        self.assertEqual(result["first"]["metrics"], {
            "unknownFactories": 0, "requests": 0, "writes": 0,
        }, "Discovery must not execute unknown factories, issue requests, or dispatch actions")
        return result

    def assert_ready(self, first, store_module, search_module):
        self.assertTrue(first["info"]["store_ready"])
        self.assertTrue(first["info"]["search_ready"])
        self.assertEqual(str(first["info"]["store_module"]), str(store_module))
        self.assertEqual(str(first["info"]["search_module"]), str(search_module))
        self.assertTrue(first["storeIsOriginal"])
        self.assertTrue(first["searchIsExpected"])

    def test_original_client_modules(self):
        result = self.run_fixture("webpack4_original")
        self.assert_ready(result["first"], 12, 14)
        self.assertEqual(result["first"]["info"]["search_export"], "V")

    def test_renumbered_modules_and_exports(self):
        result = self.run_fixture("webpack4_moved")
        self.assert_ready(result["first"], 8, 15)
        self.assertEqual(result["first"]["info"]["search_export"], "renamed")

    def test_webpack_five_runtime_and_export_getters(self):
        result = self.run_fixture("webpack5_moved")
        self.assert_ready(result["first"], 8, 15)

    def test_missing_store_does_not_report_ready(self):
        result = self.run_fixture("missing_store")
        self.assertFalse(result["first"]["info"]["store_ready"])
        self.assertFalse(result["first"]["storePresent"])

    def test_similarly_named_store_with_wrong_shape_is_rejected(self):
        result = self.run_fixture("wrong_store_shape")
        self.assertFalse(result["first"]["info"]["store_ready"])

    def test_unknown_runtime_returns_unavailable(self):
        result = self.run_fixture("unknown_runtime")
        self.assertFalse(result["first"]["info"]["store_ready"])
        self.assertFalse(result["first"]["info"]["search_ready"])

    def test_missing_search_does_not_bind_an_unrelated_export(self):
        result = self.run_fixture("missing_search")
        self.assertTrue(result["first"]["info"]["store_ready"])
        self.assertFalse(result["first"]["info"]["search_ready"])
        self.assertFalse(result["first"]["searchPresent"])

    def test_unrelated_object_getter_cannot_authorize_an_api_export(self):
        result = self.run_fixture("misleading_object")
        self.assertTrue(result["first"]["info"]["store_ready"])
        self.assertFalse(result["first"]["info"]["search_ready"])
        self.assertFalse(result["first"]["searchPresent"])

    def test_search_endpoint_mention_cannot_authorize_another_returned_request(self):
        result = self.run_fixture("misleading_initializer")
        self.assertTrue(result["first"]["info"]["store_ready"])
        self.assertFalse(result["first"]["info"]["search_ready"])
        self.assertFalse(result["first"]["searchPresent"])

    def test_ambiguous_state_modules_are_rejected(self):
        result = self.run_fixture("ambiguous_stores")
        self.assertFalse(result["first"]["info"]["store_ready"])
        self.assertFalse(result["first"]["storePresent"])

    def test_ambiguous_search_functions_are_rejected(self):
        result = self.run_fixture("ambiguous_searches")
        self.assertFalse(result["first"]["info"]["search_ready"])
        self.assertFalse(result["first"]["searchPresent"])

    def test_removed_cached_store_invalidates_bridge(self):
        result = self.run_fixture("cache_removed")
        self.assert_ready(result["first"], 8, 15)
        self.assertFalse(result["second"]["info"]["store_ready"])
        self.assertFalse(result["second"]["storePresent"])
        self.assertEqual(result["second"]["metrics"]["unknownFactories"], 0)

    def test_replaced_cached_store_refreshes_bridge(self):
        result = self.run_fixture("cache_replaced")
        self.assert_ready(result["first"], 8, 15)
        self.assertTrue(result["second"]["info"]["store_ready"])
        self.assertTrue(result["second"]["storeIsReplacement"])

    def test_replaced_chunk_push_recaptures_the_new_runtime(self):
        result = self.run_fixture("runtime_replaced")
        self.assert_ready(result["first"], 8, 15)
        second = result["second"]
        self.assertTrue(second["info"]["store_ready"])
        self.assertTrue(second["info"]["search_ready"])
        self.assertEqual(str(second["info"]["store_module"]), "108")
        self.assertEqual(str(second["info"]["search_module"]), "115")
        self.assertTrue(second["storeIsReplacement"])
        self.assertEqual(second["metrics"], {
            "unknownFactories": 0, "requests": 0, "writes": 0,
        })

    def test_resolved_search_calls_only_the_exact_endpoint_export(self):
        result = self.run_fixture("search_call")
        self.assert_ready(result["first"], 8, 15)
        self.assertEqual(result["second"]["result"]["result"]["songs"][0]["name"], "Synthetic query")
        self.assertEqual(result["second"]["metrics"]["requests"], 1)
        self.assertEqual(result["second"]["metrics"]["writes"], 0)


if __name__ == "__main__":
    unittest.main()
