"""One bounded restart after an unexpected exit of a previously ready child."""
import json
import subprocess
import sys
import time
from . import core, bootstrap

def was_ready(pid):
    try:
        value = json.loads((core.DATA / "running.json").read_text(encoding="utf-8"))
        return value.get("pid") == pid and value.get("ready") is True
    except (OSError, ValueError, TypeError):
        return False

def main():
    bootstrap.verify_sources()
    for attempt in range(2):
        child = subprocess.Popen([sys.executable, "-m", "backend.server"], cwd=core.ROOT)
        try:
            code = child.wait()
        except KeyboardInterrupt:
            # The shared console also delivers Ctrl+C to the child.
            try:
                child.wait(timeout=15)
            except (subprocess.TimeoutExpired, KeyboardInterrupt):
                print("Server is still stopping; check its console.", flush=True)
            return 0
        if code == 0:
            return 0
        if attempt == 0 and was_ready(child.pid):
            print("Unexpected server exit; attempting one checked restart.", flush=True)
            time.sleep(2)
            continue
        return 1
    return 1

if __name__ == "__main__":
    sys.exit(main())
