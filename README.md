# Amatsureina — Core 0.1.0

Локальное ядро: Python 3.11+, SQLite, TypeScript, Node.js 24+.
Запуск Windows: двойной щелчок по Amatsureina.bat.
Python и Node.js должны быть установлены и доступны в PATH (для Python также поддерживается py -3).
Никаких npm/pip установок, прав администратора или облачных запросов.

- backend/core.py — база данных, миграции, журнал событий.
- backend/server.py — HTTP API на 127.0.0.1, случайный свободный порт, блокировка второго экземпляра.
- frontend/ — TypeScript и интерфейс.
- data/amatsureina.sqlite3 — создаётся при запуске, не включается в Git.
- /api/health — состояние ядра и базы.
- /api/events — последние 20 событий запуска.
- Ctrl+C в окне консоли — остановка сервера.

Сборка: node scripts/build.mjs (удаление типов TypeScript средствами Node, без полной статической проверки типов).
Тесты: python -m unittest discover -s tests -v
Запуск вручную: python -m backend.server

ИИ, память диалогов, агенты и внешние API пока не подключены.
