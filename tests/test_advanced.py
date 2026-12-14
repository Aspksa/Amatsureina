import tempfile
import unittest
from pathlib import Path
from backend import core, backups, diagnostics

class AdvancedTests(unittest.TestCase):
    def test_backup_keeps_wal_data_and_retention(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            db = root / "source.sqlite3"
            directory = root / "backups"
            core.initialize(db)
            core.record_event("test", "first", db)
            first = backups.create_backup(db, directory, keep=2)
            self.assertEqual(backups.create_backup(db, directory, keep=2), first)
            core.record_event("test", "second", db)
            second = backups.create_backup(db, directory, keep=2, interval=0)
            self.assertEqual(core.events(second)[0]["message"], "second")
            third = backups.create_backup(db, directory, keep=2, interval=0)
            self.assertEqual(len(backups.snapshots(directory)), 2)
            self.assertFalse(first.exists())
            self.assertEqual(core.check_integrity(third), "ok")

    def test_score_is_not_invented_for_unknown_checks(self):
        d = diagnostics.Diagnostics()
        self.assertIsNone(d.snapshot()["score"])
        for name in d.checks:
            d.set(name, name != "backup", "test")
        d.ready()
        self.assertEqual(d.snapshot()["score"], 83)
        self.assertGreaterEqual(d.snapshot()["startup_ms"], 0)
