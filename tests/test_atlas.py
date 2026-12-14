import tempfile
import unittest
from pathlib import Path
from backend import core, atlas, universe

class AtlasTests(unittest.TestCase):
    def test_persistence_and_real_events(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = Path(tmp) / "atlas.sqlite3"
            core.initialize(db)
            positions = {key: [120, 240] for key in atlas.MODULES}
            self.assertEqual(atlas.save_layout(positions, db), atlas.get_layout(db))
            with self.assertRaises(ValueError):
                atlas.save_layout({}, db)
            cursor = atlas.activity(path=db)["cursor"]
            chat = universe.new_conversation(db)
            universe.save_message(chat["id"], "Привет", db)
            with core.connect(db) as conn:
                conn.execute("INSERT INTO universe_entries(category,title) VALUES('memory','Test')")
            atlas.publish("agents", "skills", "task_completed", "Real module hook", db)
            events = atlas.activity(cursor, db)["events"]
            self.assertEqual([e["kind"] for e in events], ["conversation_created","message_saved","record_created","task_completed"])
            self.assertEqual(events[2]["target"], "memory")
