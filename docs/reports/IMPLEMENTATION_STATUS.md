# Состояние на 2 декабря 2026

Текущий статус: B012/B013 PASS по ADR 005, B014 PARTIAL. B003 BLOCKED (не OAuth), M0 открыт. Актуальная сводка и источники — в начале [M0_REPORT](M0_REPORT.md).

## История

**Первый сквозной сценарий проверен; M1 целиком не принят.** `VARDO_LIVE_UI=1 npm run smoke` на упакованном VardoAI: окно → выбор папки → панель → поручение по brief.txt → завершённая inference локальной модели → однократное одобрение → новый Markdown с источником и SHA-256. После перезапуска основное окно восстановило тот же проект и журнал `tool_succeeded`, `approved_once`, `write_succeeded`. В smoke ответы native picker и confirmation инъецированы; HTTP, dispatcher, проверка аргументов, чтение/запись, SQLite и перезапуск реальные. Отказ и отмена отдельно подтверждены live Core. Синтетический результат сохранён рядом в `example-result.md`.

`npm test`: 20 passed, 0 failed/skipped. [M0_REPORT](M0_REPORT.md) и [backlog](../11_BACKLOG.md). B001/B002/B004 PASS на уровне прототипов. B003 BLOCKED, B005 PARTIAL. B006 принят: wire v1 и отрицательные dispatch-тесты, новый packaged live-прогон и восстановление SQLite после restart. Подробности в M0_REPORT. Не считать текущий узкий Core реализацией всего SDK, Files или управления постоянными правами. Публикации нет.
Текущий регрессионный набор: 34/34. Исторический результат 20/20 выше относится к сборке до B006.
Последний срез: B007 PASS по ADR 004, B005 PARTIAL, B003 BLOCKED; M0 открыт. Финальный прогон 42/42 и packaged live — [M0_REPORT](M0_REPORT.md), секция «Актуальный итог».