"""Consistent, validated, rolling SQLite snapshots."""
from contextlib import closing
from datetime import datetime, timezone
import os
from pathlib import Path
import shutil
import sqlite3
import tempfile
import time

from . import core

KEEP = 7
INTERVAL = 86400
DIRECTORY = core.DATA / "backups"


def snapshots(directory=DIRECTORY):
    return sorted(Path(directory).glob("amatsureina-*.sqlite3"), key=lambda p: p.name, reverse=True)


def create_backup(path=core.DB, directory=DIRECTORY, keep=KEEP, interval=INTERVAL):
    if keep < 1:
        raise ValueError("At least one backup must be retained")
    path, directory = Path(path).resolve(), Path(directory)
    if not path.is_file():
        raise FileNotFoundError(path)
    directory.mkdir(parents=True, exist_ok=True)
    for existing in snapshots(directory):
        if time.time() - existing.stat().st_mtime < interval:
            try:
                core.check_integrity(existing)
                return existing
            except (OSError, sqlite3.DatabaseError, RuntimeError):
                continue
    size = path.stat().st_size
    wal = Path(str(path) + "-wal")
    if wal.exists():
        size += wal.stat().st_size
    if shutil.disk_usage(directory).free < size * 2 + 16 * 1024 * 1024:
        raise RuntimeError("Not enough free space for SQLite backup")
    fd, name = tempfile.mkstemp(prefix=".snapshot-", suffix=".tmp", dir=directory)
    os.close(fd)
    temp = Path(name)
    deadline = time.monotonic() + 120
    def progress(status, remaining, total):
        if time.monotonic() > deadline:
            raise TimeoutError("SQLite backup exceeded 120 seconds")
    try:
        with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True, timeout=10)) as source:
            with closing(sqlite3.connect(temp, timeout=10)) as target:
                source.backup(target, pages=128, progress=progress, sleep=0.1)
                target.execute("PRAGMA journal_mode=DELETE")
        core.check_integrity(temp)
        with temp.open("rb+") as file:
            os.fsync(file.fileno())
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
        final = directory / ("amatsureina-" + stamp + ".sqlite3")
        os.replace(temp, final)
        for previous in snapshots(directory)[keep:]:
            previous.unlink()
        return final
    finally:
        temp.unlink(missing_ok=True)
