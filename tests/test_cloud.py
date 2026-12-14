import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from backend import core, cloud, universe

class CloudTests(unittest.TestCase):
    def test_config_and_generation(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = Path(tmp) / "cloud.sqlite3"
            core.initialize(db)
            def dpapi(data, decrypt=False):
                return b"secret" if decrypt else b"encrypted"
            def remote(endpoint, key, payload=None):
                self.assertEqual(key, "secret")
                if endpoint == "/models":
                    return {"data":[{"id":"test/model"}]}
                self.assertEqual(payload["max_tokens"], 1800)
                return {"choices":[{"message":{"content":"Test answer"}}]}
            with patch.object(cloud, "_dpapi", side_effect=dpapi), patch.object(cloud, "_remote", side_effect=remote):
                cloud.save_key("secret", db)
                self.assertNotIn("secret", str(cloud.status(db)))
                cloud.catalog(db)
                cloud.save_models({r:"test/model" for r in cloud.ROLES}, db)
                chat = universe.new_conversation(db)
                with self.assertRaises(ValueError):
                    cloud.chat(chat["id"], "hello", False, db)
                self.assertEqual(universe.messages(chat["id"], db), [])
                cloud.chat(chat["id"], "hello", True, db)
                self.assertEqual([m["role"] for m in universe.messages(chat["id"], db)], ["user","assistant"])
                cloud.run_module("skills", "draft", True, db)
                self.assertEqual(len(universe.entries("skills", db)), 1)
                cloud.delete_key(db)
                self.assertFalse(cloud.status(db)["has_key"])

    def test_windows_dpapi_roundtrip(self):
        import os
        if os.name != "nt":
            self.skipTest("Windows DPAPI only")
        data = b"local-test-secret"
        sealed = cloud._dpapi(data)
        self.assertNotEqual(sealed, data)
        self.assertEqual(cloud._dpapi(sealed, True), data)
