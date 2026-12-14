import json
import logging
from logging.handlers import RotatingFileHandler
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import os
import sys
import webbrowser
from . import core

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
            if self.path == "/api/health":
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

def main():
    if sys.version_info < (3, 11):
        raise RuntimeError("Python 3.11+ required")
    core.DATA.mkdir(parents=True, exist_ok=True)
    lock = acquire_lock()
    if lock is None:
        print("Amatsureina is already running.")
        return
    try:
        logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s",
                            handlers=[RotatingFileHandler(core.DATA / "core.log", maxBytes=1_000_000,
                                                          backupCount=3, encoding="utf-8")])
        if not (DIST / "app.js").is_file():
            raise RuntimeError("Run node scripts/build.mjs first")
        core.initialize()
        with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
            url = f"http://127.0.0.1:{server.server_port}/"
            core.record_event("startup", "Core started")
            print(f"Amatsureina {core.VERSION}: {url}", flush=True)
            print("Ctrl+C to stop.", flush=True)
            try:
                webbrowser.open(url)
            except Exception:
                logging.exception("Could not open browser")
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass
            finally:
                core.record_event("shutdown", "Core stopped")
    finally:
        lock.close()

if __name__ == "__main__":
    main()
