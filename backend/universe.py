from . import core
CATEGORIES = ("agents", "skills", "soul", "memory")

def conversations(path=core.DB):
    with core.connect(path) as conn:
        return [dict(row) for row in conn.execute("SELECT id,title,created_at FROM conversations ORDER BY id DESC LIMIT 200")]

def new_conversation(path=core.DB):
    with core.connect(path) as conn:
        cursor = conn.execute("INSERT INTO conversations(title) VALUES(?)", ("Новый чат",))
        return {"id": cursor.lastrowid, "title": "Новый чат"}

def messages(conversation_id, path=core.DB):
    with core.connect(path) as conn:
        if not conn.execute("SELECT id FROM conversations WHERE id=?", (conversation_id,)).fetchone():
            raise ValueError("Conversation not found")
        return [dict(row) for row in conn.execute("SELECT * FROM (SELECT id,role,content,created_at FROM messages WHERE conversation_id=? ORDER BY id DESC LIMIT 500) ORDER BY id", (conversation_id,))]

def save_message(conversation_id, content, path=core.DB):
    if not isinstance(content, str) or not content.strip() or len(content) > 16000:
        raise ValueError("Message must contain 1–16000 characters")
    content = content.strip()
    with core.connect(path) as conn:
        conn.execute("BEGIN IMMEDIATE")
        if not conn.execute("SELECT id FROM conversations WHERE id=?", (conversation_id,)).fetchone():
            raise ValueError("Conversation not found")
        if not conn.execute("SELECT id FROM messages WHERE conversation_id=? LIMIT 1", (conversation_id,)).fetchone():
            conn.execute("UPDATE conversations SET title=? WHERE id=?", (content[:64], conversation_id))
        cursor = conn.execute("INSERT INTO messages(conversation_id,role,content) VALUES(?,'user',?)", (conversation_id, content))
        return {"id": cursor.lastrowid, "saved": True, "model_connected": False}

def overview(path=core.DB):
    with core.connect(path) as conn:
        counts = {key: 0 for key in CATEGORIES}
        for row in conn.execute("SELECT category,COUNT(*) AS n FROM universe_entries GROUP BY category"):
            counts[row["category"]] = row["n"]
        counts["history"] = conn.execute("SELECT COUNT(*) FROM conversations").fetchone()[0]
        counts["chat"] = conn.execute("SELECT COUNT(*) FROM messages").fetchone()[0]
        counts["vk"] = conn.execute("SELECT COUNT(*) FROM vk_groups").fetchone()[0]
        return {"counts": counts, "model_connected": False}

def entries(category, path=core.DB):
    if category not in CATEGORIES:
        raise ValueError("Unknown category")
    with core.connect(path) as conn:
        return [dict(row) for row in conn.execute("SELECT id,title,content FROM universe_entries WHERE category=? ORDER BY id DESC LIMIT 100", (category,))]
