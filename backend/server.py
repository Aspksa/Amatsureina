import json
import logging
from logging.handlers import RotatingFileHandler
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import os
import sys
import webbrowser
import secrets
import threading
import time
from urllib.request import build_opener, ProxyHandler
from . import core, bootstrap

DIST = core.ROOT / "dist"

class Handler(BaseHTTPRequestHandler):
    def send_data(self, status, content_type, data):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(data)

    def json(self, status, value):
        self.send_data(status, "application/json; charset=utf-8",
                       json.dumps(value, ensure_ascii=False).encode("utf-8"))

    def do_GET(self):
        if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}":
            self.json(403, {"error": "Invalid host"})
            return
        try:
            if self.path == "/api/instance":
                self.json(200, {"token": self.server.instance_token})
            elif self.path == "/api/health":
                self.json(200, core.health())
            elif self.path == "/api/events":
                self.json(200, core.events())
            else:
                static = {"/": ("index.html", "text/html"), "/app.js": ("app.js", "text/javascript"),
                          "/style.css": ("style.css", "text/css")}
                entry = static.get(self.path)
                if entry is None:
                    self.json(404, {"error": "Not found"})
                    return
                self.send_data(200, entry[1] + "; charset=utf-8", (DIST / entry[0]).read_bytes())
        except (BrokenPipeError, ConnectionResetError):
            return
        except Exception:
            logging.exception("Request failed")
            self.json(500, {"error": "Internal error"})

    def log_message(self, fmt, *args):
        logging.info(fmt, *args)

def acquire_lock():
    lock = (core.DATA / "instance.lock").open("a+b")
    if os.name == "nt":
        import msvcrt
        lock.seek(0, os.SEEK_END)
        if lock.tell() == 0:
            lock.write(b"0")
            lock.flush()
        lock.seek(0)
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            lock.close()
            return None
    else:
        import fcntl
        try:
            fcntl.flock(lock.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            lock.close()
            return None
    return lock

STATE = core.DATA / "instance.json"


def open_existing():
    opener = build_opener(ProxyHandler({}))
    for _ in range(120):
        try:
            state = json.loads(STATE.read_text(encoding="utf-8"))
            port = int(state["port"])
            if not 1 <= port <= 65535:
                raise ValueError("Invalid port")
            url = f"http://127.0.0.1:{port}/"
            with opener.open(url + "api/instance", timeout=0.5) as response:
                actual = json.load(response)["token"]
            if secrets.compare_digest(actual, state["token"]):
                print("Amatsureina is already running:", url, flush=True)
                webbrowser.open(url)
                return True
        except (OSError, ValueError, KeyError, TypeError):
            pass
        time.sleep(0.25)
    return False


def maintenance_loop(stop):
    while not stop.wait(24 * 60 * 60):
        try:
            core.maintain()
            core.record_event("maintenance", "SQLite maintenance completed")
        except Exception:
            logging.exception("SQLite periodic maintenance failed")


def main():
    if sys.version_info < (3, 11):
        raise RuntimeError("Python 3.11+ required")
    core.DATA.mkdir(parents=True, exist_ok=True)
    lock = acquire_lock()
    if lock is None:
        if not open_existing():
            raise RuntimeError("Another instance holds the lock but is not responding. Check its console and data/core.log.")
        return
    try:
        STATE.unlink(missing_ok=True)
        logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s",
                            handlers=[RotatingFileHandler(core.DATA / "core.log", maxBytes=1_000_000,
                                                          backupCount=3, encoding="utf-8")])
        print("Checking source SHA-256 and frontend...", flush=True)
        bootstrap.verify_sources()
        bootstrap.prepare_frontend()
        print("Checking SQLite integrity...", flush=True)
        if core.DB.exists():
            core.check_integrity(full=True)
        core.initialize()
        core.maintain(full=True)
        core.record_event("maintenance", "SQLite integrity and maintenance OK")
        with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
            server.instance_token = secrets.token_hex(32)
            url = f"http://127.0.0.1:{server.server_port}/"
            bootstrap.atomic_json(STATE, {"port": server.server_port, "token": server.instance_token})
            core.record_event("startup", "Core started")
            stop = threading.Event()
            worker = threading.Thread(target=maintenance_loop, args=(stop,), daemon=True)
            worker.start()
            print(f"Amatsureina {core.VERSION}: {url}", flush=True)
            print("Ctrl+C to stop.", flush=True)
            try:
                # The server must serve requests even if the browser launcher blocks.
                threading.Thread(target=webbrowser.open, args=(url,), daemon=True).start()
                server.serve_forever()
            except KeyboardInterrupt:
                pass
            finally:
                stop.set()
                worker.join(timeout=3)
                core.record_event("shutdown", "Core stopped")
    except Exception:
        logging.exception("Core startup/runtime failure")
        raise
    finally:
        STATE.unlink(missing_ok=True)
        lock.close()


if __name__ == "__main__":
    main()
