import shutil
import tempfile
import unittest
from pathlib import Path
from backend import bootstrap

class BootstrapTests(unittest.TestCase):
    def test_source_manifest(self):
        bootstrap.verify_sources()

    def test_build_recovery(self):
        with tempfile.TemporaryDirectory(prefix="Amatsureina тест ") as tmp:
            root = Path(tmp)
            for name in bootstrap.BUILD_INPUTS:
                dst = root / name
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(bootstrap.ROOT / name, dst)
            self.assertFalse(bootstrap.build_valid(root))
            self.assertTrue(bootstrap.prepare_frontend(root))
            self.assertTrue(bootstrap.build_valid(root))
            self.assertFalse(bootstrap.prepare_frontend(root))
            (root / "dist/app.js").write_text("corrupted", encoding="utf-8")
            self.assertFalse(bootstrap.build_valid(root))
            self.assertTrue(bootstrap.prepare_frontend(root))
            self.assertTrue(bootstrap.build_valid(root))
