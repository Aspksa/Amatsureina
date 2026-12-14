"""Local VK community registry. No external API or credentials."""
import re
from urllib.parse import urlsplit
from . import core

def normalize_url(value):
    if not isinstance(value, str) or not value.strip() or len(value) > 512:
        raise ValueError("Укажи ссылку на сообщество ВК")
    value = value.strip()
    if "://" not in value:
        value = "https://" + value
    parsed = urlsplit(value)
    if parsed.scheme not in ("https", "http") or parsed.netloc.lower() not in ("vk.ru", "vk.com", "www.vk.ru", "www.vk.com"):
        raise ValueError("Разрешены только ссылки vk.ru и vk.com")
    slug = parsed.path.strip("/").lower()
    if not re.fullmatch(r"[a-z0-9_.-]{1,100}", slug) or slug in (".", ".."):
        raise ValueError("Нужна прямая ссылка на страницу сообщества")
    return slug

def groups(path=core.DB):
    with core.connect(path) as conn:
        return [dict(row) for row in conn.execute(
            "SELECT id,title,'https://vk.ru/' || slug AS url,'not_connected' AS status FROM vk_groups ORDER BY id DESC")]

def add_group(url, title="", path=core.DB):
    slug = normalize_url(url)
    if not isinstance(title, str) or len(title) > 160:
        raise ValueError("Название должно содержать не более 160 символов")
    title = title.strip() or slug
    with core.connect(path) as conn:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT id FROM vk_groups WHERE slug=?", (slug,)).fetchone()
        if row:
            raise ValueError("Эта ссылка уже добавлена")
        cursor = conn.execute("INSERT INTO vk_groups(title,slug) VALUES(?,?)", (title,slug))
        return {"id": cursor.lastrowid, "title": title, "url": "https://vk.ru/" + slug, "status": "not_connected"}

def remove_group(group_id, path=core.DB):
    if type(group_id) is not int or group_id < 1:
        raise ValueError("Неверный ID")
    with core.connect(path) as conn:
        cursor = conn.execute("DELETE FROM vk_groups WHERE id=?", (group_id,))
        if not cursor.rowcount:
            raise ValueError("Группа не найдена")
    return {"removed": True}
