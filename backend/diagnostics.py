"""Local diagnostics; the score is a transparent checklist, not a probability."""
import faulthandler
import logging
import os
import platform
import shutil
import threading
import time
from urllib.request import build_opener, ProxyHandler
import json

from . import core

class Diagnostics:
    def __init__(self):
        self.started = time.monotonic()
        self.startup_ms = None
        self.stage = "initializing"
        self.checks = dict.fromkeys(("environment", "source", "frontend", "sqlite", "backup", "api"))
        self.details = {}
        self.lock = threading.Lock()
        self.recovered = False

    def begin(self, name):
        with self.lock:
            self.stage = name
        logging.info("Startup stage: %s", name)

    def set(self, name, ok, detail):
        with self.lock:
            self.checks[name] = bool(ok)
            self.details[name] = str(detail)
        if not ok:
            logging.warning("Diagnostic %s: %s", name, detail)

    def ready(self):
        with self.lock:
            self.startup_ms = round((time.monotonic() - self.started) * 1000)
            self.stage = "running"

    def snapshot(self):
        with self.lock:
            total = len(self.checks)
            known = sum(v is not None for v in self.checks.values())
            passed = sum(v is True for v in self.checks.values())
            return {"score": round(100 * passed / total) if known == total else None,
                    "passed": passed, "total": total, "checks": dict(self.checks),
                    "details": dict(self.details), "stage": self.stage,
                    "startup_ms": self.startup_ms, "uptime_seconds": int(time.monotonic() - self.started),
                    "recovered": self.recovered}

def environment():
    free = shutil.disk_usage(core.DATA).free
    if free < 16 * 1024 * 1024:
        raise RuntimeError("Less than 16 MiB free in data directory")
    probe = core.DATA / (".write-test-" + str(os.getpid()))
    try:
        with probe.open("xb") as file:
            file.write(b"ok")
    finally:
        probe.unlink(missing_ok=True)
    return f"{platform.system()} {platform.release()}; Python {platform.python_version()}; free {free // (1024*1024)} MiB"

def watch(stop, diagnostics, url, stack_file, interval=10):
    opener = build_opener(ProxyHandler({}))
    failures = 0
    while not stop.is_set():
        try:
            start = time.monotonic()
            with opener.open(url + "api/health", timeout=3) as response:
                value = json.load(response)
            if value.get("database") != "online":
                raise RuntimeError("Unexpected health response")
            diagnostics.set("api", True, f"{round((time.monotonic()-start)*1000)} ms")
            failures = 0
        except Exception as exc:
            failures += 1
            diagnostics.set("api", False, str(exc))
            if failures == 3:
                logging.error("API unresponsive for three probes; recording thread stacks")
                try:
                    faulthandler.dump_traceback(file=stack_file, all_threads=True)
                except (OSError, RuntimeError, ValueError):
                    logging.exception("Could not write hang report")
        if stop.wait(interval):
            break
