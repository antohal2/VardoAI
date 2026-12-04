# Codex — B049, независимый MCP по stdio на QA05

**stdio: соединение и обмен каталогом подтверждены; сквозной вызов инструмента BLOCKED. B049 целиком: IN_PROGRESS.** Два настоящих процесса ответили на `initialize`, `notifications/initialized` отправлена, на `tools/list` получены полные ответы. Клиент отклонил оба каталога до публикации. Это не отказ пользователя на конкретный вызов и не успех политики deny.

## Сборка и безопасная конфигурация

`development`, исходный checkout `fecd230c4cba1d92cac0a32816abb6494b4e5081`. Принятая `.app`: `/Users/apetrenko/dev/VardoAI/dist/qa05-dialogs-9LxMja/VardoAI-darwin-arm64/VardoAI.app`. Подпись ad hoc, strict/deep verify прошёл. ASAR `2eb4e6edb214d981678fd99769adfe97d4675a577193919c7dd7cbc364aa3b09`, executable `2f39449e62295efd1f5307975fb64a0344029be59c0af44fe584789010c7a728`. Runtime не менялся. Реальные UI, project-scoped IPC, Core, дочерние процессы, pipes и SQLite; ответы системного picker и доверия **синтетические**. Интерактивный диалог модели, tool-specific consent и inference в этих попытках **не достигнуты**.

Mail MCP: `/Users/apetrenko/dev/mail-mcp`, Git `779396122e89cd95df2b2d44bcca3c6e95ff7ac0`. Несмотря на «1.0.0» в теме коммита, пакет и wire `serverInfo` показывают **2.0.0**. Команда самого сервера: `/opt/homebrew/Cellar/node/26.3.1/bin/node /Users/apetrenko/dev/mail-mcp/dist/index.js`; Node ≥22, MCP SDK 1.32.1, Zod 3.25.76. В форме QA05 executable и args разделены: Node запускает `tests/b049-independent-stdio-observer.mjs` с режимом, изолированным каталогом и точным серверным entry; наблюдатель запускает указанный Node/entry и протоколирует обе стороны pipe. В Mail-режиме разрешены только discovery-сообщения. Новые профиль, HOME, TMPDIR и config; `write_enabled:false`, `require_allowlist:true`, оба allowlist пусты. На старте `MailApp.prepare()` компилирует словарь; первый доступ к почтовым данным требует выполнения операции через `MailApp.run`/`osascript`, не `initialize` или `tools/list`. Клиент получил имена `list_mailboxes`, `get_unread_count`, `search_messages`, `get_message`, `get_attachments`, `download_attachment`. Ни один из них для живой Mail.app не вызывался; права ОС не менялись.

## Нынешние попытки — без подмены сервера или схемы

| Backend, stdio / auth:none | Run подключения | Достигнутый этап |
|---|---|---|
| `mail-mcp` 2.0.0, установленный `dist/index.js` | `14144c6a-7f3d-462b-ae29-53fc0bdfac2f` | Согласована `2025-11-25`; шесть инструментов на pipe. При проверке каталога `UNSUPPORTED_SCHEMA`. 0 `tools/call`. |
| `mail-mcp` 2.0.0, штатный тестовый `tests/stdio-fixture.ts` → `MailService(new FakeMail())` | `ecb3a2b5-0a22-40fe-8a1a-0f66a4018bf9` | Отдельный профиль и обычная форма подключения QA05, запрошена `2025-11-25`, без `FIXTURE_WRITE`. Тот же отказ каталога, прикладного вызова нет. Отдельный wire trace в этой дополнительной проверке не снимался. |
| `mcp-output-schema-high-level-example` 1.0.0, неизменённый stdio-пример из локального официального SDK 1.32.1 | `0398178e-02a0-4ed3-8565-f58fed107aeb` | Согласована `2025-11-25`; в ответе `get_weather(city,country)` (внутренне симулированная погода, без внешнего API). Та же ошибка валидации. 0 `tools/call`. |

Первая граница — оба wire-каталога используют JSON Schema draft-07. Клиент принимает свой ограниченный диалект 2020-12; у Mail дополнительно `$ref`, `minLength` и другие неподдерживаемые ключи; у примера — описания/диапазоны и отсутствие обязательного для данного клиента `additionalProperties:false` во входной схеме. Исправление одной метки диалекта проблему не решает. Вторая, независимая граница установлена **чтением принятого ASAR**, а не вторым отказом на wire: модельный адаптер допускает только явно выбранный `echo`. Ни `get_weather`, ни инструменты Mail под этот контракт не подпадают. Переименований и упрощений схем не делали. Это ограничения заявленного bounded-клиента, не поломка запуска stdio.

**Решения и квитанции:** доверие точному процессу было дано. Отказ и разрешение **точного `tools/call` не проверены**: запросу не из чего было выбрать инструмент. 0 доставок в обоих захваченных traces, 0 запросов completion. Квитанции инструментального вызова, результата в LM-диалоге, `length` и `unknown` нет. Это `MCP · connect` Runs со статусом ошибки, не tool Runs. Отсутствие результата не лечили повторным dispatch.

## Матрица остатка по docs/04_EXTENSIONS.md и QA-13/QA-14

| Строка | Доказано | Что открыто |
|---|---|---|
| B018, собственные fixtures, stdio / numeric loopback Streamable HTTP, auth:none | Legacy `2025-06-18` и `2025-11-25`; реальные pipes/HTTP, привязка проекта, отдельный trust и exact approval; [исторический B018](B018_MCP.md). | Не доказывает интеграцию независимого сервера с LM. |
| B049, собственный protected loopback, статический Bearer (`2025-11-25`) | Исторически: нативный credential backend, настоящий LM Studio, allow/deny/revoke/401 и успешный echo; [отчёт](HERMES_CODEX_B049_PROTECTED_2026-12-03_hbmCY2.md). Отдельно — [unknown после dispatch](HERMES_CODEX_B049_RECONCILIATION_2026-12-03_FwX6u0.md), `needs_reconciliation`, без повтора при двух рестартах. | Не переносится на stdio, OAuth или внешний HTTPS. Исторический прогон не повторялся. |
| Каталог и результат | Реализованы полный проход ограниченной пагинации, отказ от частичного каталога, invalidation при наблюдаемом `list_changed`, bounded text/structured и `isError`. На независимых серверах здесь подтверждён только fail-closed при discovery. | Успех каталога, обработка недоверенного результата и soft-error у независимого сервера не проверены. Полный JSON Schema, произвольные ресурсы/бинарные результаты, idle HTTP SSE не реализованы. |
| Отмена/потеря ответа | Ограниченный клиент поддерживает отмену/таймаут; исторически проверена классификация неизвестного эффекта. | Отмена у независимого сервера не проверена; факт запроса отмены не гарантирует отмену эффекта. |
| Внешний HTTPS / OAuth / обновление токенов | Не реализованы в принятой QA05. Локальный ручной Bearer не является OAuth. | Нужны реализация и отдельная приёмка, не обращения к внешнему провайдеру в этой итерации. Modern revision по контракту проекта также не реализована. |

**Минимальный путь вперёд без изменения QA05:** предоставить независимый stdio-сервер с настоящим инструментом `echo` и *всем* каталогом в принятом подмножестве схем. Тогда проверить deny/allow реальной LM на новом профиле и сверить доставки 0/1 с квитанцией. **Для Mail MCP** потребуется отдельно согласованное расширение валидатора и модельного адаптера для узкого безопасного инструмента, после чего сначала проверить на `FakeMail`. Нельзя выдавать добавление этой поддержки за исправление уже доказанного транспортного дефекта.

## Доказательства и проверки

Основной каталог: `/Users/apetrenko/dev/VardoAI/dist/b049-independent/`: `mail-stdio.jsonl`, `weather-stdio.jsonl`, `evidence.json`, `verification.json`, `synthetic-evidence.sqlite`, `mail-discovery.png`, `final-ui.png`, `fakemail-YZ6isK/result.json`. SQLite сохранена вне временного профиля; в `runs` и `events` привязка по двум Run ID выше. Хеш исходного `evidence.json`: `04a4b1e65951b999c64723a06a9a068b56e4cc387b15dddf45e7a91930bf313c`. Повторный offline verifier: `PASS_BLOCKER_EVIDENCE`, не PASS интеграции. Ранняя неудачная попытка тестового прогона сохранена в `npm-test-timeout.log`. Свежие целевые **63/63**, полный `npm test` **549/549**: `/Users/apetrenko/dev/VardoAI/dist/b049-stdio-triage-PQUvLp/{targeted.log,full-review.log}`. Отдельный packaged FakeMail-прогон подтвердил ошибку discovery.

Harness-коммиты: `8be07a5`, `22b3291`. Документация и оба backlog сохранены отдельно. Публикаций, запросов к внешнему провайдеру, операций с почтой и изменений runtime нет.
