import json
import faulthandler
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
from . import core, bootstrap, backups, diagnostics, universe, atlas, vk_groups, cloud
from urllib.parse import urlsplit, parse_qs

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
            elif self.path == "/api/diagnostics":
                self.json(200, self.server.diagnostics.snapshot())
            elif self.path == "/api/atlas/layout":
                self.json(200, atlas.get_layout())
            elif self.path.startswith("/api/atlas/activity"):
                params = parse_qs(urlsplit(self.path).query)
                after = int(params["after"][0]) if "after" in params else None
                self.json(200, atlas.activity(after))
            elif self.path == "/api/vk/groups":
                self.json(200, vk_groups.groups())
            elif self.path == "/api/cloud/settings":
                self.json(200, cloud.status())
            elif self.path == "/api/universe":
                self.json(200, universe.overview())
            elif self.path == "/api/conversations":
                self.json(200, universe.conversations())
            elif self.path.startswith("/api/messages?"):
                params = parse_qs(urlsplit(self.path).query)
                self.json(200, universe.messages(int(params.get("id", ["0"])[0])))
            elif self.path.startswith("/api/entries?"):
                params = parse_qs(urlsplit(self.path).query)
                self.json(200, universe.entries(params.get("category", [""])[0]))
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
        except ValueError as exc:
            self.json(400, {"error": str(exc)})
        except (BrokenPipeError, ConnectionResetError):
            return
        except Exception:
            logging.exception("Request failed")
            self.json(500, {"error": "Internal error"})

    def stream_cloud(self, body):
        # NDJSON framing over HTTP/1.0, flushed immediately for the local browser.
        self.send_response(200)
        self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Connection", "close")
        self.end_headers()
        self.close_connection = True
        def emit(event):
            self.wfile.write((json.dumps(event, ensure_ascii=False) + "\n").encode("utf-8"))
            self.wfile.flush()
        try:
            cloud.stream(body.get("role"), body.get("text"), body.get("approved"), emit, body.get("id"))
        except (BrokenPipeError, ConnectionResetError):
            return
        except ValueError as exc:
            try:
                emit({"type":"error","message":str(exc)})
            except (BrokenPipeError, ConnectionResetError):
                pass
        except Exception:
            logging.exception("Streaming generation failed")
            try:
                emit({"type":"error","message":"Ошибка генерации"})
            except (BrokenPipeError, ConnectionResetError):
                pass

    def do_POST(self):
        host = f"127.0.0.1:{self.server.server_port}"
        if self.headers.get("Host") != host or self.headers.get("Origin") != "http://" + host:
            self.json(403, {"error": "Invalid origin"})
            return
        if self.headers.get_content_type() != "application/json":
            self.json(415, {"error": "JSON required"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 100000:
                self.json(413, {"error": "Invalid body size"})
                return
            body = json.loads(self.rfile.read(length))
            if not isinstance(body, dict):
                raise ValueError("Object required")
            if self.path == "/api/cloud/stream":
                self.stream_cloud(body)
            elif self.path == "/api/cloud/key":
                self.json(200, cloud.save_key(body["key"]))
            elif self.path == "/api/cloud/key/remove":
                self.json(200, cloud.delete_key())
            elif self.path == "/api/cloud/models":
                self.json(200, cloud.catalog())
            elif self.path == "/api/cloud/settings":
                self.json(200, cloud.save_models(body["models"]))
            elif self.path == "/api/cloud/chat":
                self.json(201, cloud.chat(body["id"], body["text"], body.get("approved")))
            elif self.path == "/api/cloud/module":
                self.json(201, cloud.run_module(body["role"], body["text"], body.get("approved")))
            elif self.path == "/api/atlas/layout":
                self.json(200, atlas.save_layout(body["positions"]))
            elif self.path == "/api/vk/groups":
                self.json(201, vk_groups.add_group(body["url"], body.get("title", "")))
            elif self.path == "/api/vk/groups/remove":
                self.json(200, vk_groups.remove_group(body["id"]))
            elif self.path == "/api/conversations":
                self.json(201, universe.new_conversation())
            elif self.path == "/api/messages":
                self.json(201, universe.save_message(int(body["id"]), body["content"]))
            else:
                self.json(404, {"error": "Not found"})
        except (ValueError, KeyError, TypeError) as exc:
            self.json(400, {"error": str(exc)})
        except (BrokenPipeError, ConnectionResetError):
            return
        except Exception:
            logging.exception("Write request failed")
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


CRASH = core.DATA / "running.json"

def backup_check(status):
    try:
        path = backups.create_backup()
        status.set("backup", True, path.name)
    except Exception as exc:
        status.set("backup", False, str(exc))
        logging.exception("Backup failed; original database left untouched")


def maintenance_loop(stop, status):
    while not stop.wait(24 * 60 * 60):
        try:
            core.maintain()
            status.set("sqlite", True, "Integrity and maintenance OK")
            core.record_event("maintenance", "SQLite maintenance completed")
        except Exception as exc:
            status.set("sqlite", False, str(exc))
            logging.exception("SQLite periodic maintenance failed")
        backup_check(status)


def main():
    status = diagnostics.Diagnostics()
    if sys.version_info < (3, 11):
        raise RuntimeError("Python 3.11+ required")
    core.DATA.mkdir(parents=True, exist_ok=True)
    lock = acquire_lock()
    if lock is None:
        if not open_existing():
            raise RuntimeError("Another instance holds the lock but is not responding. Check data/core.log.")
        return
    stack_file = None
    watchdog_armed = False
    try:
        STATE.unlink(missing_ok=True)
        logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s",
                            handlers=[RotatingFileHandler(core.DATA / "core.log", maxBytes=1_000_000,
                                                          backupCount=3, encoding="utf-8")])
        stack_path = core.DATA / "hang.log"
        if stack_path.exists() and stack_path.stat().st_size > 2_000_000:
            os.replace(stack_path, core.DATA / "hang.previous.log")
        stack_file = stack_path.open("ab", buffering=0)
        faulthandler.dump_traceback_later(120, repeat=True, file=stack_file)
        watchdog_armed = True
        status.recovered = CRASH.exists()
        if status.recovered:
            logging.warning("Previous run did not exit cleanly; checking database and build")
        bootstrap.atomic_json(CRASH, {"pid": os.getpid(), "ready": False})
        status.begin("environment")
        status.set("environment", True, diagnostics.environment())
        status.begin("source")
        bootstrap.verify_sources()
        status.set("source", True, "SHA-256 OK")
        status.begin("frontend")
        bootstrap.prepare_frontend()
        status.set("frontend", True, "Build verified")
        status.begin("sqlite")
        if core.DB.exists():
            core.check_integrity(full=True)
        core.initialize()
        core.maintain(full=True)
        status.set("sqlite", True, "Integrity and maintenance OK")
        core.record_event("maintenance", "SQLite integrity and maintenance OK")
        if status.recovered:
            core.record_event("recovery", "Unclean shutdown detected; database and build checked")
        status.begin("backup")
        backup_check(status)
        status.begin("http")
        with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
            server.instance_token = secrets.token_hex(32)
            server.diagnostics = status
            url = f"http://127.0.0.1:{server.server_port}/"
            bootstrap.atomic_json(STATE, {"port": server.server_port, "token": server.instance_token})
            core.record_event("startup", "Core started")
            status.ready()
            bootstrap.atomic_json(CRASH, {"pid": os.getpid(), "ready": True})
            faulthandler.cancel_dump_traceback_later()
            watchdog_armed = False
            stop = threading.Event()
            worker = threading.Thread(target=maintenance_loop, args=(stop, status), daemon=True)
            watcher = threading.Thread(target=diagnostics.watch, args=(stop, status, url, stack_file), daemon=True)
            worker.start()
            watcher.start()
            print(f"Amatsureina {core.VERSION}: {url} ({status.startup_ms} ms)", flush=True)
            print("Ctrl+C to stop.", flush=True)
            try:
                threading.Thread(target=webbrowser.open, args=(url,), daemon=True).start()
                server.serve_forever()
            except KeyboardInterrupt:
                pass
            finally:
                stop.set()
                watcher.join(timeout=5)
                worker.join(timeout=5)
            core.record_event("shutdown", "Core stopped")
        CRASH.unlink(missing_ok=True)
    except Exception:
        logging.exception("Core failure during %s", status.stage)
        raise
    finally:
        if watchdog_armed:
            faulthandler.cancel_dump_traceback_later()
        if stack_file is not None:
            stack_file.close()
        STATE.unlink(missing_ok=True)
        lock.close()


if __name__ == "__main__":
    main()
