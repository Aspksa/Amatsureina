import tempfile
import unittest
from pathlib import Path
from backend import core, atlas, universe, vk_groups

class VkGroupsTests(unittest.TestCase):
    def test_registry_and_atlas(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = Path(tmp) / "test.sqlite3"
            core.initialize(db)
            cursor = atlas.activity(path=db)["cursor"]
            g = vk_groups.add_group("https://vk.com/club123", "Test", db)
            self.assertEqual(g["url"], "https://vk.ru/club123")
            self.assertEqual(g["status"], "not_connected")
            self.assertEqual(universe.overview(db)["counts"]["vk"], 1)
            with self.assertRaises(ValueError):
                vk_groups.add_group("https://vk.ru/CLUB123", "", db)
            with self.assertRaises(ValueError):
                vk_groups.add_group("https://vk.ru.evil.example/club123", "", db)
            self.assertEqual(vk_groups.groups(db)[0]["id"], g["id"])
            self.assertEqual(atlas.activity(cursor, db)["events"][0]["target"], "vk")
            vk_groups.remove_group(g["id"], db)
            self.assertEqual(universe.overview(db)["counts"]["vk"], 0)

    def test_fifty_groups(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = Path(tmp) / "test.sqlite3"
            core.initialize(db)
            for i in range(50):
                vk_groups.add_group("vk.ru/club" + str(i+1), path=db)
            self.assertEqual(len(vk_groups.groups(db)), 50)
