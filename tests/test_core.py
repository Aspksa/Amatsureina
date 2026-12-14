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

    def test_integrity_and_maintenance(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "test.sqlite3"
            core.initialize(path)
            self.assertEqual(core.check_integrity(path), "ok")
            self.assertEqual(core.maintain(path, full=True), "ok")
            with core.connect(path) as conn:
                self.assertIsNotNone(conn.execute("SELECT value FROM settings WHERE key='last_maintenance'").fetchone())

    def test_corruption_detected(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "test.sqlite3"
            path.write_bytes(b"not a sqlite database" * 100)
            with self.assertRaises((RuntimeError, __import__("sqlite3").DatabaseError)):
                core.check_integrity(path)

if __name__ == "__main__":
    unittest.main()
