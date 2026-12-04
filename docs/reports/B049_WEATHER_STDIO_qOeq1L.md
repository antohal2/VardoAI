# Codex — B049: независимый get_weather на новой packaged .app

**PASS — модельный вызов, точное согласие, доставка 0/1 и сверка результата в диалоге. Финальная генерация разрешённого Run — INCOMPLETE (`length`), без Markdown. B049 остаётся IN_PROGRESS.** Это симулированная погода из неизменённого примера официального SDK 1.32.1, а не внешний сервис. Два пользовательских Send через UI автоматизированы; ответы нативным окнам доверия/ask синтетические. IPC, Core, stdin/stdout, LM Studio, история SQLite и окно приложения настоящие.

Сборка: `/Users/apetrenko/dev/VardoAI/dist/b049-weather-build-Zre6AW/VardoAI-darwin-arm64/VardoAI.app`. SHA-256 ASAR `bb887d4adb5af769fbfdfb493fe1a2d02bf5f7cb24fea3b8f605bc3dda8c7d97`, executable `524a7c37bf14a0a32a8d4b3eeffd6909de87422f66c78fdfaf178305199cd9e2`; ad-hoc strict/deep codesign и packaged import check прошли. Прежняя QA05 и entry сервера сверены после прогона без изменения. Weather server `mcp-output-schema-high-level-example` 1.0.0, stdio/auth:none, revision `2025-11-25`. SHA-256 entry SDK `403e091ebc97038d1184bea68440775bb23a39ca39ca955987bd05a2a87ec61c`.

Клиент принимает ограниченные конструкции фактического draft-07 каталога: описания, вложенные числовые поля, enum и числовые границы. Вход для выбранного инструмента закрыт на точные `city,country`; результат проверяется по выходной схеме. Не заявляется полная поддержка draft-07. Выбор из каталога попадает через UI и IPC в host по идентичности подключения и инструмента, не как доверенная схема/разрешение renderer. Core связывает решение с конфигурацией, ревизией каталога, аргументами и эпохами. Проверенные значения выводятся отдельно от текста модели. Echo сохранён.

| Ask | Run | Первый ответ модели | Доставки | Core |
|---|---|---|---:|---|
| Отклонить | `a9781326-1429-4a7b-aa59-a4814bd1f4ff` | `mcp_selected_get_weather(city="B049_SYNTHETIC_DENY_CITY", country="ZZ")` | 0 | `prepared → cancelled_before_dispatch`, `APPROVAL_DENIED` |
| Разрешить один раз | `cd3ff6ce-bd86-49a1-900d-0a7d76b64854` | `mcp_selected_get_weather(city="B049_SYNTHETIC_ALLOW_CITY", country="ZZ")` | 1 | `prepared → dispatched → succeeded` |

На удерживаемом запросе разрешения доставок не было ни в одном Run. Разрешённый `tools/call` и ответ имеют JSON-RPC ID `667f1cf7-a5cc-4d77-85c9-d938dfa3429c`. Подключение `5ac96cdc-e86b-467f-ba58-02bc2c1ca956`; operation `3259b012-f27d-4473-8958-11513f20a372`, action digest `a2fa6e4e3460dba3a0c7363ec918533a437147254360804670fa0167fb6d1af9`. В `events` разрешённого Run seq 37 — `mcp:MCPReceipt/succeeded`, seq 38 — `model-tool:ModelToolResult`, модельный call ID `rW2drbHZwhtHZ7yF7C3P0LNKgbggoOwh`. Независимое read-only сравнение связало запрос, ответ, квитанцию, возвращённое модели сообщение и JSON из фактической карточки диалога.

**Результат в диалоге:** 17.8 °C / 64 °F, `cloudy`, влажность 62, ветер 41 км/ч, `W`. Это проверенный Core результат, не завершённый ответ модели. Следующий запрос LM Studio получил этот результат, но завершился `finish_reason=length`. Первая ошибка продукта в разрешённом Run после успешного инструмента: `Provider completion not finished (length)`. UI: «Неполный ответ · файл не создан». Исход инструмента известен; новых отправок, расширения бюджета и повторной генерации не было. Локальная модель `qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive`, ровно три completion-запроса на два Run.

Первоначальный общий верификатор ошибочно требовал отсутствия встроенного `files_read` среди предложенных функций; реально обе модели выбрали только MCP weather. Исправлен только offline контроль состава. Первичная запись `INCOMPLETE` и оба результата проверки сохранены. Строгий gate полного ответа/артефакта остаётся красным из-за `length`; отдельная сверка tool-цепочки зелёная. Полный `npm test` — 586/586; покрыты в том числе старый echo, схема/границы, привязка IPC и вывод результата.

Первичные пути:
- `/Users/apetrenko/dev/VardoAI/dist/b049-weather-qOeq1L/weather-stdio.jsonl` — сырые байты обоих направлений.
- `/Users/apetrenko/dev/VardoAI/dist/b049-weather-qOeq1L/evidence.json` — точные запросы и ответы LM Studio (`wire`), нативные ask, обе карточки и Core journal.
- `/Users/apetrenko/dev/VardoAI/dist/b049-weather-qOeq1L/profile/vardo.sqlite` — оригинальные сохранённые квитанции.
- `/Users/apetrenko/dev/VardoAI/dist/b049-weather-qOeq1L/allow-once-terminal.png`, `/Users/apetrenko/dev/VardoAI/dist/b049-weather-qOeq1L/deny-terminal.png` — фактический UI.
- `/Users/apetrenko/dev/VardoAI/dist/b049-weather-qOeq1L/tool-readback.json`, `/Users/apetrenko/dev/VardoAI/dist/b049-weather-qOeq1L/verification-QD2ljE/verification.json`, `/Users/apetrenko/dev/VardoAI/dist/b049-weather-qOeq1L/full-suite.log` — раздельные результаты.

Повторная сверка **без inference**: `python3 tests/b049-weather-tool-readback.py dist/b049-weather-qOeq1L`. Локальные коммиты `5302430` (runtime/регрессии/упаковка), `4f8e8ec` (harness/readback); документация и backlog отдельно. Почта и OAuth не вызывались; внешняя HTTPS/OAuth-матрица не закрыта.
