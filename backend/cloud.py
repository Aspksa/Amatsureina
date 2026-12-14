"""Cloud.ru adapter; no generation without explicit consent."""
import base64
import ctypes
from ctypes import wintypes
import json
import os
import threading
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError, URLError
from . import core, universe

BASE = "https://foundation-models.api.cloud.ru/v1"
ROLES = ("chat", "agents", "skills", "soul")
MAX_TOKENS = 1800
LOCK = threading.Lock()
PROMPTS = {
    "chat": "Ты Amatsureina, полезный ассистент. Отвечай на языке пользователя. Не выдумывай выполненные действия.",
    "agents": "Подготовь анализ задачи и проверяемый план агента. Не утверждай, что внешние действия выполнены.",
    "skills": "Подготовь черновик навыка: назначение, шаги, ограничения, проверка. Не утверждай, что навык установлен.",
    "soul": "Предложи развитие модели личности Amatsureina: характер, ценности, стиль. Не утверждай наличие сознания и не меняй настройки самостоятельно."
}

class Blob(ctypes.Structure):
    _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_ubyte))]

def _dpapi(data, decrypt=False):
    if os.name != "nt":
        raise ValueError("Шифрованное хранение ключа доступно в Windows")
    crypt = ctypes.WinDLL("crypt32", use_last_error=True)
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    buffer = (ctypes.c_ubyte * len(data)).from_buffer_copy(data)
    source = Blob(len(data), ctypes.cast(buffer, ctypes.POINTER(ctypes.c_ubyte)))
    target = Blob()
    func = crypt.CryptUnprotectData if decrypt else crypt.CryptProtectData
    func.argtypes = [ctypes.POINTER(Blob), ctypes.c_void_p, ctypes.c_void_p,
                     ctypes.c_void_p, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(Blob)]
    func.restype = wintypes.BOOL
    kernel.LocalFree.argtypes = [ctypes.c_void_p]
    kernel.LocalFree.restype = ctypes.c_void_p
    if not func(ctypes.byref(source), None, None, None, None, 1, ctypes.byref(target)):
        raise ValueError("Windows не смогла обработать ключ. Введи его заново.")
    try:
        return ctypes.string_at(target.pbData, target.cbData)
    finally:
        kernel.LocalFree(ctypes.cast(target.pbData, ctypes.c_void_p))

def _read(conn, name, default=None):
    row = conn.execute("SELECT value FROM settings WHERE key=?", (name,)).fetchone()
    return row[0] if row else default

def _write(conn, name, value):
    conn.execute("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                 (name, value))

def status(path=core.DB):
    with core.connect(path) as conn:
        return {"has_key": bool(_read(conn, "cloud_dpapi")),
                "models": json.loads(_read(conn, "cloud_models", "{}")),
                "catalog": json.loads(_read(conn, "cloud_catalog", "[]")),
                "max_tokens": MAX_TOKENS, "secure_storage": os.name == "nt"}

def save_key(key, path=core.DB):
    if not isinstance(key, str) or not 1 <= len(key.strip()) <= 8192 or any(ord(c) < 33 or ord(c) > 126 for c in key.strip()):
        raise ValueError("Введите API-ключ без пробелов")
    encrypted = base64.b64encode(_dpapi(key.strip().encode("ascii"))).decode("ascii")
    with core.connect(path) as conn:
        _write(conn, "cloud_dpapi", encrypted)
        _write(conn, "cloud_catalog", "[]")
        _write(conn, "cloud_models", "{}")
    return status(path)

def delete_key(path=core.DB):
    with core.connect(path) as conn:
        conn.execute("DELETE FROM settings WHERE key IN ('cloud_dpapi','cloud_catalog','cloud_models')")
    return status(path)

def _key(path):
    with core.connect(path) as conn:
        value = _read(conn, "cloud_dpapi")
    if not value:
        raise ValueError("Сначала сохрани API-ключ Cloud.ru")
    try:
        return _dpapi(base64.b64decode(value, validate=True), True).decode("ascii")
    except (ValueError, UnicodeError):
        raise ValueError("Ключ недоступен. Сохрани его заново.") from None

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def _remote(endpoint, key, payload=None):
    if endpoint not in ("/models", "/chat/completions"):
        raise ValueError("Invalid endpoint")
    req = Request(BASE + endpoint,
                  data=None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8"),
                  headers={"Authorization": "Bearer " + key, "Content-Type": "application/json", "Accept": "application/json"})
    try:
        with build_opener(NoRedirect()).open(req, timeout=90) as response:
            data = response.read(4_000_001)
            if len(data) > 4_000_000:
                raise ValueError("Ответ Cloud.ru слишком большой")
            return json.loads(data)
    except HTTPError as exc:
        raise ValueError(f"Cloud.ru HTTP {exc.code}. Проверь ключ, доступ к модели и баланс.") from None
    except (URLError, TimeoutError, OSError):
        raise ValueError("Cloud.ru недоступен или превышено время ожидания. Автоповтора нет.") from None
    except (json.JSONDecodeError, UnicodeError):
        raise ValueError("Некорректный ответ Cloud.ru") from None

def catalog(path=core.DB):
    data = _remote("/models", _key(path))
    if not isinstance(data, dict) or not isinstance(data.get("data"), list):
        raise ValueError("Cloud.ru не вернул список моделей")
    ids = sorted({m["id"] for m in data["data"] if isinstance(m, dict) and isinstance(m.get("id"), str) and 0 < len(m["id"]) <= 300})
    with core.connect(path) as conn:
        _write(conn, "cloud_catalog", json.dumps(ids))
    return status(path)

def save_models(models, path=core.DB):
    if not isinstance(models, dict) or set(models) != set(ROLES):
        raise ValueError("Выбери модели для четырёх модулей")
    with core.connect(path) as conn:
        allowed = set(json.loads(_read(conn, "cloud_catalog", "[]")))
        if any(not isinstance(m, str) or (m and m not in allowed) for m in models.values()):
            raise ValueError("Выбери модель из полученного списка Cloud.ru")
        _write(conn, "cloud_models", json.dumps(models))
    return status(path)

def _generate(role, messages, path):
    config = status(path)
    model = config["models"].get(role)
    if not model or model not in config["catalog"]:
        raise ValueError("Выбери доступную модель для этого модуля в настройках")
    response = _remote("/chat/completions", _key(path), {
        "model": model, "messages": [{"role": "system", "content": PROMPTS[role]}] + messages,
        "max_tokens": MAX_TOKENS, "stream": False})
    try:
        answer = response["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError):
        raise ValueError("Cloud.ru не вернул текст ответа") from None
    if not isinstance(answer, str) or not answer.strip() or len(answer) > 100000:
        raise ValueError("Cloud.ru не вернул допустимый текст")
    return {"text": answer, "model": model}

def _validate(role, text, approved):
    if approved is not True:
        raise ValueError("Необходимо подтверждение облачного запроса")
    if role not in ROLES or not isinstance(text, str) or not text.strip() or len(text) > 16000:
        raise ValueError("Недопустимый модуль или запрос (1–16000 символов)")
    return text.strip()

def chat(conversation_id, text, approved, path=core.DB):
    text = _validate("chat", text, approved)
    if type(conversation_id) is not int or conversation_id < 1:
        raise ValueError("Неверный диалог")
    if not LOCK.acquire(blocking=False):
        raise ValueError("Другой запрос к модели уже выполняется")
    try:
        history = universe.messages(conversation_id, path)[-20:]
        context = [{"role": m["role"], "content": m["content"][:4000]} for m in history]
        result = _generate("chat", context + [{"role": "user", "content": text}], path)
        with core.connect(path) as conn:
            conn.execute("BEGIN IMMEDIATE")
            if not history:
                conn.execute("UPDATE conversations SET title=? WHERE id=?", (text[:64], conversation_id))
            conn.execute("INSERT INTO messages(conversation_id,role,content) VALUES(?,'user',?)", (conversation_id,text))
            conn.execute("INSERT INTO messages(conversation_id,role,content) VALUES(?,'assistant',?)", (conversation_id,result["text"]))
            conn.execute("INSERT INTO atlas_events(source,target,kind,message) VALUES('chat','history','module_exchange','Ответ Cloud.ru сохранён')")
        return result
    finally:
        LOCK.release()

def run_module(role, text, approved, path=core.DB):
    text = _validate(role, text, approved)
    if role == "chat":
        raise ValueError("Используй чат")
    if not LOCK.acquire(blocking=False):
        raise ValueError("Другой запрос к модели уже выполняется")
    try:
        result = _generate(role, [{"role": "user", "content": text}], path)
        with core.connect(path) as conn:
            conn.execute("INSERT INTO universe_entries(category,title,content) VALUES(?,?,?)",
                         (role, "Черновик ИИ: " + text[:80], result["text"]))
            conn.execute("INSERT INTO atlas_events(source,target,kind,message) VALUES(?,?,?,?)",
                         ("core",role,"module_exchange","Черновик Cloud.ru сохранён"))
        return result
    finally:
        LOCK.release()
