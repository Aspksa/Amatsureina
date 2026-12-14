"""Persistent atlas geometry and activity events for local modules."""
import json
import math
from . import core

MODULES = frozenset(("soul", "agents", "skills", "memory", "history", "chat", "vk"))
KINDS = frozenset(("task_started", "task_completed", "skill_learned", "memory_created",
                   "personality_changed", "module_exchange", "error", "recovered"))

def get_layout(path=core.DB):
    with core.connect(path) as conn:
        row = conn.execute("SELECT value FROM settings WHERE key='atlas_layout_v1'").fetchone()
        return json.loads(row[0]) if row else {}

def save_layout(positions, path=core.DB):
    if not isinstance(positions, dict) or set(positions) != MODULES:
        raise ValueError("Seven module positions required")
    clean = {}
    for key, pair in positions.items():
        if not isinstance(pair, list) or len(pair) != 2 or any(
            type(n) not in (int, float) or not math.isfinite(n) or not 30 <= n <= 610 for n in pair
        ):
            raise ValueError("Invalid coordinates")
        clean[key] = [round(n, 2) for n in pair]
    with core.connect(path) as conn:
        conn.execute("INSERT INTO settings(key,value) VALUES('atlas_layout_v1',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                     (json.dumps(clean),))
    return clean

def publish(source, target, kind, message, path=core.DB):
    """Call from trusted local modules after a real operation, not from demo animation."""
    if source not in MODULES | {"core"} or target not in MODULES | {"core"} or kind not in KINDS:
        raise ValueError("Invalid activity")
    if not isinstance(message, str) or not message.strip() or len(message) > 500:
        raise ValueError("Invalid message")
    with core.connect(path) as conn:
        cursor = conn.execute("INSERT INTO atlas_events(source,target,kind,message) VALUES(?,?,?,?)",
                              (source,target,kind,message))
        return cursor.lastrowid

def activity(after=None, path=core.DB):
    with core.connect(path) as conn:
        if after is None:
            latest = conn.execute("SELECT COALESCE(MAX(id),0) FROM atlas_events").fetchone()[0]
            return {"cursor": latest, "events": []}
        if after < 0:
            raise ValueError("Invalid cursor")
        rows = [dict(r) for r in conn.execute(
            "SELECT id,source,target,kind,message,created_at FROM atlas_events WHERE id>? ORDER BY id LIMIT 100", (after,))]
        return {"cursor": rows[-1]["id"] if rows else after, "events": rows}
