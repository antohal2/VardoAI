# B040 — совместная проверка каналов инструментов

Неизменяемый кандидат: `~/VardoAI-QA-evidence/b040-ui09/codex-prod/parity-02/VardoAI.app`. ASAR SHA-256 `4e18534b3173b4482e4af88fdb2dbf610c3a0ee7b3c64d34e952114f44dda7d1`, physical subscription host `78cbf3f1198c302e0d1b7ac88884c518b6fb2e35cb470724d7bce838e56ababd`. Предыдущие сборки и `live-02` не заменены. Корень evidence ниже — `~/VardoAI-QA-evidence/b040-ui09/codex-prod`.

## Что исполняет кандидат

Core фиксирует проект, диалог, конкретный источник, эпохи и активную ревизию. Приватный pipe передаёт описание текущего tool-каталога до создания изолированного thread. Rust строит для этого эпизода точный `ToolPolicy` с именами `vardo.*` (буквального wildcard нет). Сначала доступно исполнение точного чтения; второй вызов — только из выбранного registry, один раз, с другим call ID. Новая задача не наследует каталог предыдущей. Установленный модуль исполняет существующий SDK worker под точным разрешением. Для MCP только host выбирает соединение и каталог и выполняет проверенный read-инструмент. У Codex нет прямого MCP-транспорта, токенов MCP или пути к исполняемому модулю. Разрешение на инструмент не заменяет разрешение на сохранение Markdown. Доверенный модуль не является OS sandbox.

`docs/01_PRODUCT_AND_MVP.md:43`: fixture создан после сборки вне исходников Core; локальная установка, отдельное открытие собственного экрана, активация в проекте и вызовы одной установленной ревизии в двух маршрутах. Отдельной формы пользовательских настроек fixture не заявляет; тест проверяет управление активацией, но не полноценный редактор настроек. `terminal_diagnostic` — только фиксированный printf, не произвольный shell; пользовательские skill scripts в Codex запрещены. Не проверены произвольные модули, OAuth через Codex, отдельный аккаунт macOS, notarization, полный native/hosted каталог.

## Приёмка до подписочного прогона

- `parity-bench-02/wire.json`: настоящий Rust bench с синтетическим HTTP; установочный, MCP, диагностический и Files-only эпизоды на одном процессе. Для каждого проверены точные имена и схемы в наблюдаемых запросах; заявка wildcard остановила host. `parity-admission-01`: 11 отказов, 0 запросов.
- `parity-02/negative-01/receipt.json`: 16 packaged-отказов до запуска host. `parity-02/suite.log`: 818 passed, 0 failed, 0 skipped.
- `parity-02/one-pass-fixture-M16LRc`: Codex pipe синтетический; SDK worker, локальный MCP и LM Studio реальные. LM Run `b819935c-4273-44f9-b2d8-587618bbe141`. Установленный модуль выдал `MODULE ONE` на каждом маршруте. Отключение сделало инструмент недоступным в обоих; для отозванного MCP последующий запрос отклонён. `verified.json` и `independent-readback.json`: независимая сверка operationId/actionDigest, receipts и файлов. В этой же сессии проверены таймер с двумя решениями, проекты A/B, отказ, отзыв и отмена. Native app-level решения синтетические.
- Первая репетиция `parity-01/one-pass-fixture-cqzC5I` не принята: `kind` полного Run затёр `ModelToolResult` в записи. Исправлен состав передаваемого снимка. Неверный журнал не редактировался: новый пакет и новые данные — `parity-02`.

## Запуск и проверка

**Свежий совместный live: PASS для проверенных маршрутов.** `parity-02/one-pass-live-E9JWxo`, exit 0. Все Codex threads, включая фоновый, работали с `gpt-6.2-sol` в одном процессе PID 26926. После restart `authenticated:false`. Ни успешный запуск, ни число PID не измеряют число показанных macOS окон. `verified.json` сохраняет старую метку Files-подпроверки `PASS_SUBSCRIPTION_SELECTED_FILES_ONLY`; результат parity зафиксирован отдельно в `parity.runs` и `independent-readback.json`, без изменения исходных квитанций.

| Live маршрут | Run / доказательство |
|---|---|
| Post-build модуль через подписочный Codex | `9b3a0dbe-0de6-49a0-84bd-c9f66c5cbeda`; SDK operation `3abffee9-2530-4686-82eb-4fccf7b0ebaf`, фактический вывод `MODULE ONE`. |
| Тот же installed module через LM Studio | `cb36e335-19ca-45fa-9f4a-25cb100eaca3`; SDK operation `3d86dbac-c284-45b0-a5ca-a46ab4e66310`, та же installation/revision, тот же вывод. После отключения оба маршрута: `MODULE_NOT_ACTIVE`, 0 успешных receipts. |
| Выбранный MCP через Codex | `a6b3a3f1-8c68-4ac4-95a5-8275bd2087c5`; ровно 1 фактическая доставка `echo` на fixture-сервер через Core. Сверены args, catalogue revision, action digest, tool call, receipt и Markdown. Повторный выбор после отзыва отклонён. |
| Фиксированный Terminal diagnostic | `ec45fd9e-e73e-4ca7-8c8d-595810024732`, operation `aa33ae64-1c30-40ea-904a-23949f4f8935`. Не пользовательский скрипт. |
| B033 timer + input ask + output ask | Run `d2e9ccc6-face-45f5-85f6-abcfca47619b`; read receipt `0d6b8f7b-59bc-456d-b5a6-08781e726c99`, write receipt `e136868f-73d1-4b11-a28f-2364dbba1f08`. Два разных digest, SHA-256 файла `a80b3b580d1c240f39e6cf2802ce45a204eb84e57527898f5fa7de11eb210572`. |
| Интерактивные Files | `interactive-readback.json`: успех в A/B, по одной доставке и записи; отказ, отзыв B и отмена A — ноль доставок результата чтения и ноль записей. |

Независимый readback после завершения — `independent-readback.json`, 0 новых запросов. 16 скриншотов в `ui/`. Последняя полная регрессия в `parity-02/suite-final.log`: 818 passed, 0 failed, 0 skipped.

В текущем checkout: `VARDO_QA_LM_MODEL=qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive node scripts/codex-one-pass.mjs --parity-live`. Новый приватный evidence-каталог каждый раз. Только явный live mode, проверка экрана перед открытием сессии, не более одного запуска реального Codex worker. `--parity-synthetic` использует fixture вместо Codex, но также выполняет настоящую локальную LM inference. Старый `--live-one-auth` остаётся Files-only пакетом с B033 и не является проверкой parity. Не повторять авторизацию ради исправления verifier.

После завершения: `node tests/codex-parity-readback.mjs ABSOLUTE_ONE_PASS_DIR ABSOLUTE_VardoAI.app` — только чтение SQLite и файлов, ни одного нового запроса.
