# Источники, основания решений и открытые вопросы

Дата проверки публичных материалов: 2 декабря 2026 года. Первичные источники перечислены ниже. Они подтверждают возможности и ограничения технологий; конкретная интеграция VardoAI ещё требует испытаний на целевом Mac.

## 1. Источники

| ID | Источник | Для какого решения использован |
|---|---|---|
| S01 | [Electron WebContentsView](https://www.electronjs.org/docs/latest/api/web-contents-view) | Встраиваемое web-содержимое и будущий browser module |
| S02 | [Electron Debugger](https://www.electronjs.org/docs/latest/api/debugger/) | Доступ host к CDP; кандидат для узкого browser-service |
| S03 | [Electron Security](https://www.electronjs.org/docs/latest/tutorial/security) | IPC sender checks, ограниченный bridge, настройка renderer |
| S04 | [Electron Sandbox](https://www.electronjs.org/docs/latest/tutorial/sandbox) | Различие renderer sandbox и привилегированного исполнения |
| S05 | [Electron utilityProcess](https://www.electronjs.org/docs/latest/api/utility-process) | Node worker, MessagePorts и ограничение stdin |
| S06 | [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage) | Async secret storage и стабильная подпись на macOS |
| S07 | [Electron app / login items](https://www.electronjs.org/docs/latest/api/app#appsetloginitemsettingssettings-macos-windows) | Фактический статус автозапуска; проверка packaged app |
| S08 | [Electron powerMonitor](https://www.electronjs.org/docs/latest/api/power-monitor) | События suspend/resume для пересчёта расписаний |
| S09 | [Electron Code Signing](https://www.electronjs.org/docs/latest/tutorial/code-signing) | Упаковка, подпись, notarization как отдельные проверяемые состояния |
| S10 | [Tauri WebView versions](https://v2.tauri.app/reference/webview-versions/) | Сравнение основы приложения с WKWebView на macOS |
| S11 | [Playwright connectOverCDP](https://playwright.dev/docs/api/class-browsertype#browser-type-connect-over-cdp) | Ограничения CDP и отсутствие автоматической совместимости WKWebView |
| S12 | [Codex App Server](https://developers.openai.com/codex/app-server/) | Агентный движок, события, lifecycle, experimental dynamic tools |
| S13 | [Codex Authentication](https://developers.openai.com/codex/auth/) | Штатный вход и различие подписочной/API-авторизации |
| S14 | [Codex Config Reference](https://developers.openai.com/codex/config-reference/) | Эффективная конфигурация и отдельные capabilities |
| S15 | [Codex tool registry source](https://github.com/openai/codex/blob/main/codex-rs/core/src/tools/spec_plan.rs) | Исследование путей регистрации инструментов; mutable main не доказывает поведение release |
| S16 | [Codex thread protocol source](https://github.com/openai/codex/blob/main/codex-rs/app-server-protocol/src/protocol/v2/thread.rs) | Кандидаты настройки environments и динамические tools; проверять на версии CLI |
| S17 | [ChatGPT plan usage](https://developers.openai.com/siwc/token-sharing-open-source) | Отдельный официальный маршрут использования плана локальным приложением |
| S18 | [Plan models and inference](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference) | Account-specific каталог и подтверждение законченной inference |
| S19 | [Plan preview limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations) | Ограничения прямого Responses-маршрута; не эквивалент всех возможностей Codex |
| S20 | [LM Studio API](https://lmstudio.ai/docs/developer/rest) | Выбор endpoint с custom tools |
| S21 | [LM Studio Tool Use](https://lmstudio.ai/docs/developer/openai-compat/tools) | Цикл model request → host tool → result и проверка модели |
| S22 | [MCP Transports](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports) | stdio и Streamable HTTP |
| S23 | [MCP Versioning](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning) | Modern/legacy revisions, отсутствие универсального initialize для всех версий |
| S24 | [MCP Tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools) | Схемы, результаты, пагинация и доверие к аннотациям |
| S25 | [Agent Skills specification](https://agentskills.io/specification) | SKILL.md, metadata и ресурсы |
| S26 | [Agent Skills integration](https://agentskills.io/client-implementation/adding-skills-support) | Выборочная загрузка инструкции/ресурсов и явная активация |
| S27 | [SQLite WAL](https://www.sqlite.org/wal.html) | Локальное хранение, single writer и исправление WAL-reset bug |
| S28 | [SQLite foreign keys](https://www.sqlite.org/foreignkeys.html) | Включение ссылочной целостности |
| S29 | [SQLite FTS5](https://www.sqlite.org/fts5.html) | Начальный механизм поиска без отдельной vector DB |
| S30 | [Node Child Process](https://nodejs.org/api/child_process.html) | Spawn, вывод, сигналы; отправленный kill не подтверждает завершение |
| S31 | [PDF.js examples](https://mozilla.github.io/pdf.js/examples/) | Кандидат для чтения PDF по страницам |
| S32 | [Mammoth.js](https://github.com/mwilliamson/mammoth.js) | Raw text DOCX и ограничения преобразования/HTML |
| S33 | [ExcelJS](https://github.com/exceljs/exceljs) | Кандидат для XLSX; API выбранной версии и coverage подтвердить fixtures |

Описание продукта, правила памяти, контракты расширений, states, catch-up и backlog являются проектными решениями этой документации. Они не выдаются за требования внешних спецификаций.

## 2. Что подтверждено и что остаётся проверкой

| Вопрос | Статус |
|---|---|
| Electron имеет WebContentsView/CDP и процессы для выбранной схемы | Подтверждено документацией; реализация VardoAI не проверена |
| LM Studio предлагает endpoint с custom tools | Подтверждено документацией; конкретная модель пользователя не проверена |
| App-server предоставляет интеграционный протокол Codex | Подтверждено документацией |
| Все действия выбранного Codex проходят политику VardoAI | Не доказано; обязательный gate M0 |
| Подписка пользователя даёт доступ выбранной модели | Не проверено; нужен реальный штатный вход и законченный запрос |
| Direct ChatGPT plan Responses может стать отдельным вариантом | Официальный маршрут существует; entitlement, client registration и место в продукте не подтверждены |
| Все MCP-серверы совместимы с одним latest SDK | Не утверждается; нужна матрица реальных revisions |
| Подключение существующего Mail MCP | Кандидат; текущая совместимость не проверена |
| Рабочая папка Terminal изолирует весь Mac | Такой гарантии нет; отдельно выбранная OS-изоляция не реализована |
| Упаковка/Keychain/autostart/отмена на Mac пользователя | Не выполнялись |
| Производительность и фактическое потребление ресурсов | Не измерялись; M0/M6 фиксируют реальные значения |

## 3. Реестр рисков и действий

| ID | Риск | Действие / критерий |
|---|---|---|
| R01 | Codex имеет дополнительные пути исполнения | Инвентаризация effective tools и отрицательные тесты в M0; отдельная развилка при незакрытом gate |
| R02 | Модуль или скрипт принимается за полностью изолированный | Явная модель доверенного кода; отдельный OS sandbox только с доказательствами |
| R03 | Модель LM Studio неправильно вызывает инструменты | Реальный round-trip, ошибочные args, cancellation и выбранная подтверждённая модель |
| R04 | Повтор изменяющего действия после потерянного ответа | Receipts, unknown, reconciliation, idempotency только после проверки |
| R05 | Удалённая память возвращается через старую историю | Source graph, tombstones, epochs и новая provider session |
| R06 | Обновление модуля меняет права активного поручения | Pin revision, повторная policy-check, controlled activation новой версии |
| R07 | Документ перегружает parser либо даёт неполный текст | Worker limits, fixtures, completeness и предупреждения |
| R08 | Ложная готовность автозапуска в dev-режиме | Проверка на packaged app и реальное состояние ОС |
| R09 | Слишком большой MVP задерживает первый рабочий результат | Вертикальный M1, независимые ветви backlog, весь scope сохраняется к M6 |
| R10 | Clock/restart создаёт повторный запуск | Durable occurrence key, coalesce и проверка deadline при старте |
| R11 | Старая runtime dependency попадает в сборку | Lockfile, dependency inventory, фактические версии runtime/SQLite и испытание обновления |

## 4. Правило актуализации

Перед M0 Hermes проверяет официальные документы, реально установленную версию и её схемы. Изменяемая ветка main и пример из документации не подменяют поведение закреплённого binary. В отчёт записываются URL, дата, release/commit, наблюдаемые события и результат.

Новые факты изменяют технические ADR. Пользовательские требования из U01–U25 сохраняются до явного изменения, если найденная несовместимость затрагивает продуктовый результат.
