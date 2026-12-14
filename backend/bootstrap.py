import hashlib
import json
import logging
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
SOURCE_FILES = (
    "Amatsureina.bat", "scripts/launch.ps1", "scripts/build.mjs",
    "scripts/update_manifest.py", "backend/__init__.py", "backend/bootstrap.py",
    "backend/core.py", "backend/server.py", "backend/backups.py",
    "backend/diagnostics.py", "backend/universe.py", "backend/atlas.py", "backend/vk_groups.py", "backend/cloud.py", "backend/supervisor.py", "frontend/app.ts",
    "frontend/index.html", "frontend/style.css",
)
BUILD_INPUTS = ("frontend/app.ts", "frontend/index.html", "frontend/style.css", "scripts/build.mjs")
OUTPUTS = ("app.js", "index.html", "style.css")


def digest(path, text=False):
    data = Path(path).read_bytes()
    if text:
        data = data.replace(b"\r\n", b"\n")
    return hashlib.sha256(data).hexdigest()


def hashes(root, names, text=False):
    return {name: digest(root / name, text=text) for name in names}


def verify_sources(root=ROOT):
    try:
        expected = json.loads((root / "source-manifest.json").read_text(encoding="utf-8"))
        actual = hashes(root, SOURCE_FILES, text=True)
    except (OSError, ValueError) as exc:
        raise RuntimeError("Cannot verify source files. Re-download the project.") from exc
    if expected != actual:
        bad = sorted(k for k in set(expected) | set(actual) if expected.get(k) != actual.get(k))
        raise RuntimeError("Source SHA-256 mismatch: " + ", ".join(bad) + ". Re-download or regenerate the manifest after intentional edits.")


def atomic_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, name = tempfile.mkstemp(prefix=".tmp-", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as file:
            json.dump(value, file, ensure_ascii=False, indent=2, sort_keys=True)
            file.write("\n")
        os.replace(name, path)
    finally:
        Path(name).unlink(missing_ok=True)


def find_node(root=ROOT):
    binary = "node.exe" if os.name == "nt" else "node"
    candidates = [root / folder / binary for folder in ("runtime/node", "runtime", ".runtime/node", "node")]
    candidates.append(shutil.which(binary))
    for var, relative in (("ProgramFiles", "nodejs"), ("ProgramW6432", "nodejs"),
                          ("ProgramFiles(x86)", "nodejs"), ("LOCALAPPDATA", "Programs/nodejs"),
                          ("NVM_SYMLINK", ""), ("VOLTA_HOME", "bin")):
        if os.environ.get(var):
            candidates.append(Path(os.environ[var]) / relative / binary)
    for candidate in candidates:
        if not candidate or not Path(candidate).is_file():
            continue
        try:
            result = subprocess.run([str(candidate), "--version"], capture_output=True,
                                    text=True, timeout=10, check=True)
            if int(result.stdout.strip().lstrip("v").split(".")[0]) >= 24:
                return str(Path(candidate).resolve())
        except (OSError, ValueError, subprocess.SubprocessError):
            continue
    raise RuntimeError("Node.js 24+ not found. Install it or place it in runtime/node.")


def build_valid(root=ROOT):
    dist = root / "dist"
    try:
        recorded = json.loads((dist / "manifest.json").read_text(encoding="utf-8"))
        return recorded == {"inputs": hashes(root, BUILD_INPUTS, text=True),
                            "outputs": hashes(dist, OUTPUTS)}
    except (OSError, ValueError, TypeError):
        return False


def prepare_frontend(root=ROOT):
    if build_valid(root):
        logging.info("Frontend SHA-256 verified")
        return False
    node = find_node(root)
    dist = root / "dist"
    dist.mkdir(parents=True, exist_ok=True)
    logging.info("Building or recovering frontend with %s", node)
    inputs = hashes(root, BUILD_INPUTS, text=True)
    with tempfile.TemporaryDirectory(prefix=".build-", dir=dist) as temp:
        stage = Path(temp)
        result = subprocess.run([node, str(root / "scripts/build.mjs"), str(stage)],
                                cwd=root, capture_output=True, text=True, encoding="utf-8",
                                errors="replace", timeout=120)
        if result.returncode:
            raise RuntimeError("Frontend build failed: " + result.stderr[-4000:])
        subprocess.run([node, "--check", str(stage / "app.js")], check=True, timeout=30)
        if inputs != hashes(root, BUILD_INPUTS, text=True):
            raise RuntimeError("Source changed during build; restart.")
        outputs = hashes(stage, OUTPUTS)
        for name in OUTPUTS:
            os.replace(stage / name, dist / name)
        atomic_json(dist / "manifest.json", {"inputs": inputs, "outputs": outputs})
    if not build_valid(root):
        raise RuntimeError("Frontend verification failed after rebuild.")
    return True
