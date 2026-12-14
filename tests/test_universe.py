import tempfile
import unittest
from pathlib import Path
from backend import core, universe

class UniverseTests(unittest.TestCase):
    def test_chat_persistence_and_counts(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = Path(tmp) / "test.sqlite3"
            core.initialize(db)
            chat = universe.new_conversation(db)
            universe.save_message(chat["id"], "Привет", db)
            self.assertEqual(universe.messages(chat["id"], db)[0]["content"], "Привет")
            self.assertEqual(universe.conversations(db)[0]["title"], "Привет")
            self.assertEqual(universe.overview(db)["counts"]["chat"], 1)
            self.assertEqual(universe.overview(db)["counts"]["history"], 1)
            self.assertEqual(universe.entries("memory", db), [])
            with self.assertRaises(ValueError):
                universe.save_message(chat["id"], "", db)
    def test_schema_upgrade(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = Path(tmp) / "test.sqlite3"
            core.initialize(db)
            core.record_event("test", "preserved", db)
            with core.connect(db) as conn:
                conn.execute("DROP TABLE messages")
                conn.execute("DROP TABLE conversations")
                conn.execute("DROP TABLE universe_entries")
                conn.execute("PRAGMA user_version=1")
            core.initialize(db)
            self.assertEqual(core.events(db)[0]["message"], "preserved")
            self.assertEqual(universe.overview(db)["counts"]["chat"], 0)
