from contextlib import contextmanager
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
DB = DATA / "amatsureina.sqlite3"
VERSION = "0.2.0"
SCHEMA_VERSION = 1

@contextmanager
def connect(path=DB):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, timeout=10)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA foreign_keys=ON")
        with conn:
            yield conn
    finally:
        conn.close()

def initialize(path=DB):
    with connect(path) as conn:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("BEGIN IMMEDIATE")
        version = conn.execute("PRAGMA user_version").fetchone()[0]
        if version > SCHEMA_VERSION:
            raise RuntimeError("Database schema is newer than this application")
        if version == 0:
            conn.execute("CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
            conn.execute("""CREATE TABLE IF NOT EXISTS events (
                id INTEGER PRIMARY KEY,
                kind TEXT NOT NULL,
                message TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
            )""")
            conn.execute("PRAGMA user_version=1")

def record_event(kind, message, path=DB):
    with connect(path) as conn:
        conn.execute("INSERT INTO events(kind,message) VALUES(?,?)", (kind, message))

def health(path=DB):
    with connect(path) as conn:
        version = conn.execute("PRAGMA user_version").fetchone()[0]
        return {"app": "Amatsureina", "version": VERSION, "database": "online",
                "schema": version, "sqlite": sqlite3.sqlite_version}

def events(path=DB):
    with connect(path) as conn:
        return [dict(row) for row in conn.execute(
            "SELECT id,kind,message,created_at FROM events ORDER BY id DESC LIMIT 20")]


def check_integrity(path=DB, full=True):
    with connect(path) as conn:
        pragma = "PRAGMA integrity_check" if full else "PRAGMA quick_check"
        rows = [row[0] for row in conn.execute(pragma)]
        if rows != ["ok"]:
            raise RuntimeError("SQLite integrity check failed: " + "; ".join(rows[:5]))
        if conn.execute("PRAGMA foreign_key_check").fetchone() is not None:
            raise RuntimeError("SQLite foreign key check failed")
    return "ok"


def maintain(path=DB, full=False):
    check_integrity(path, full=full)
    with connect(path) as conn:
        conn.execute("PRAGMA optimize")
        conn.execute("PRAGMA wal_checkpoint(PASSIVE)").fetchone()
        conn.execute("INSERT INTO settings(key,value) VALUES('last_maintenance',strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    return "ok"
