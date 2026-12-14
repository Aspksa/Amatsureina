import tempfile
import unittest
from pathlib import Path
from backend import core

class CoreTests(unittest.TestCase):
    def test_initialization_and_persistence(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "test.sqlite3"
            core.initialize(path)
            core.record_event("test", "persistent", path)
            core.initialize(path)
            self.assertEqual(core.health(path)["schema"], 1)
            self.assertEqual(core.events(path)[0]["message"], "persistent")

    def test_newer_schema_is_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "test.sqlite3"
            with core.connect(path) as conn:
                conn.execute("PRAGMA user_version=99")
            with self.assertRaises(RuntimeError):
                core.initialize(path)

if __name__ == "__main__":
    unittest.main()
