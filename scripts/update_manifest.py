from backend.bootstrap import ROOT, SOURCE_FILES, atomic_json, hashes

if __name__ == "__main__":
    atomic_json(ROOT / "source-manifest.json", hashes(ROOT, SOURCE_FILES, text=True))
    print("Source manifest updated.")
