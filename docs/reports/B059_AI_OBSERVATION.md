# B059 — S10: последнее подтверждённое время финального обмена AI

Статус: **PASS_LOCAL**, операторская приёмка на Mac `B059-ACCEPTED.txt`, **2026-12-06T22:46:39+07:00**. База: `development@d480e5a25b95e8d955b30b8259d11270eb0bd4cb`. Приёмка относится только к пакету ниже и поддержанному срезу S10/AC10 спецификации v0.9. Исходная спецификация не изменена. B055 **BLOCKED**, исследование не открывалось.

`E` в этом отчёте — `/Users/apetrenko/VardoAI-QA-evidence/b059-EpmOxx`. Первичные материалы, профили, PNG и сырые логи остаются там, вне GitHub. Основание приёмки: `E/B059-ACCEPTED.txt`, `E/b059-lanes-verified.json`, `E/codex-s10-verified.json`, `E/regressions-verified.json`. Commit/tree/remote SHA фиксируются после обычного push в `E/PUBLISHED.txt`; посткоммитный полный suite с QA05 повторяет оператор и учитывает отдельно.

## Пользовательский результат и границы

В основном окне выбранного проекта → «Подключения AI» → существующая карточка конкретного подключения показано «Последнее подтверждённое обращение»: длительность с единицей мс, модель, время получения ответа. В раскрываемых подробностях доступны Run/connection, для Codex — последний callbackId. Каталог и подтверждение входа остаются отдельными проверками, с отдельным временем каталога. Подпись Codex unverified: «Вход подтверждён; проверка входа не отправляет поручение»; исторический обмен не повышает общую готовность и не доказывает текущую доступность.

Поддержан только обычный interactive `builtin result`: выбранный UTF-8 файл → встроенные инструменты → отдельный Markdown. Не memory/knowledge, document extraction, proposal, installed module/MCP/Terminal/skill, Task/schedule/event. Поддержанные B040 Codex allow-A/allow-B дают наблюдение; сравнительная installed-module ветка LM B040 не используется для его доказательства. Поэтому отдельно выполнен штатный live LM builtin диалог на финальной .app.

- LM Studio: локальные монотонные часы непосредственно перед фактическим `fetch` последнего POST без инструментов → полное чтение тела HTTP-ответа. Начало после authorization/catalogue/сборки JSON и чтения источника; конец до JSON validation и сохранения результата.
- Подписочный Codex: после отправки последнего `callback_result` и регистрации доставки, непосредственно перед следующим ожиданием кадра → прочитан `turn_complete`, до cleanup/сохранения. Это финальное ожидание ответа на канале штатного подписочного адаптера, не весь turn. Байты могли начать буферизоваться раньше начала этого ожидания.
- Очередь приложения, согласия, чтение/запись файлов, паузы инструментов и startup/cleanup не входят. Сеть и работа протокола входят; внутреннюю очередь провайдера отдельно не измеряем. Не точное время инференса/CPU модели, не TTFT/скорость/расходы/лимиты и не продолжительность всего Run. Значения двух адаптеров не объявляются сопоставимым benchmark производительности моделей.

Согласия, создание поручений, выбор маршрута/fallback, privacy и подписочный wire/auth не изменены. Ограничения прямо обозначены в UI, а не только в отчёте.

## Реализация

`core/ai-observation.mjs`: AsyncLocalStorage scope, монотонный интервал, ограниченные скалярные метаданные. Один последний подтверждённый объект на точную пару projectId + immutable connectionId в памяти процесса. Model/origin/kind дополнительно проверяются при выдаче. Название профиля/модель сами по себе не ключи. Более поздняя публикация старого завершённого обмена не вытесняет новый по wall-clock или времени сохранения файла.

`desktop/main.cjs` публикует кандидата только после успешного целого Run и повторной проверки epochs, immutable route, отмены и shutdown. Отказ записи после полученного ответа не создаёт подтверждённого наблюдения. Неуспех сохраняет прежний объект с прежним timestamp. Просмотр, GET каталога, переходы и probe не создают успех. Позднее завершение относится к исходному проекту/подключению.

`core/lmstudio.mjs` и `desktop/codex-host.mjs` ставят метки на перечисленных границах, не меняя body/options протокола или авторизацию. Connections host добавляет read-only observation к snapshot, не включая её в ключ полномочий/маршрута. UI проверяет identity, сохраняет details/focus для того же Run и не переносит их другой паре. `appearance-health.cjs` отдельно сохраняет ограниченную catalogueLatencyMs для redraw.

Перезапуск очищает наблюдения, но не обычную историю/квитанции. Нового постоянного журнала/таблицы измерений нет; содержимое запросов, ответов, файлов, секреты и токены не входят в наблюдение. Production mutation IPC для подстановки измерений отсутствует. `scripts/package.mjs` явно включает новый Core module.

## Проверенный пакет

- App: `E/package-final-04/VardoAI-darwin-arm64/VardoAI.app`.
- ASAR SHA-256: `871a5af184b4909c92376a7c482808fc12a3af4c60c6f42aa26350d4c72eac74`.
- Executable SHA-256: `ee3e2459942e3c5cf93d58c8083329bfcebecb1aecd1c05e547be96b37f8b06c`.
- Build input: `/Users/apetrenko/VardoAI-QA-evidence/ui09-stage4/candidate-05/build-inputs/receipt.json`, прежний проверенный подписочный input.
- `build-final-04.log`: штатная упаковка и транзитивная archive import closure; `seal-final-04.json`: hashes. `codesign --verify --deep --strict` PASS, локальная ad-hoc подпись, не нотарификация.
- Девять затронутых runtime-файлов побайтово совпадают с ASAR. После final-04 менялась только документация/проверки, не runtime. Пользовательская установка/профиль не заменялись.

## Реальные измерения — ровно из операторских файлов

| Получатель | Модель | S10, мс | Независимо, мс | Run |
|---|---|---:|---:|---|
| LM Studio | qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive | 4607.206 | 4606.884 | `5f326e5f-97d1-4a04-8938-4a64fd0759e5` |
| Codex, проект A | gpt-6.2-sol | 2654.538 | 2654.456 | `a1812e11-6702-47ef-9399-0c6664a949a1` |
| Codex, проект B | gpt-6.2-sol | 2693.148 | 2693.131 | `a6736ef7-27b3-4159-8081-58aa63b52f9b` |

LM: `b059-lanes-verified.json → live.readings[0]`, connection `7267a784-a3ce-4cde-a1f2-ebda59a621e1`. SHA физического Markdown `be6459425bb74aca9eca05e60f6569e4bfbcc832177328587dce607150ff9a37`; write receipt `85beceb6-70e6-4532-a311-49bd22ecafbd` отдельно проверена saved readback. Операторское независимое значение приведено с его точностью; исходный hrtime observer хранит более точные ns в локальном primary report.

Codex: `codex-s10-verified.json → phases.first-codex` и `phases.project-b`. Проект A: connection `38ef183a-07b6-40ef-bed5-6cd06e47e502`, callback `call_5fa98a8a24b94dd78d98d3614a15c9e2`; B: connection `6a3e9651-5da0-459f-8776-75fb91bc84cd`, callback `call_17ec38de996f45e19869d2d5aa4f70d3`. `two-providers` повторно наблюдает тот же Run A, не новый запрос. Оператор сверил Core bindings, протокольные метки, receipt/Markdown и UI. Чтение S10 не добавило Runs, LM/Codex calls или consent (все counterDelta=0). После restart — две пустые карточки, другой PID, без replay.

Подписочная фиксация сделана в процессе операторского B040, до его закрытия, без дополнительного запроса ради метрики. Физические пути PNG/профилей указаны в локальном операторском JSON и в GitHub не копируются.

## Проверки и регрессии

| Полоса | Результат и доказательство |
|---|---|
| Source full suite с QA05 до коммита | 1437/1437 PASS, 0 fail/skipped/cancelled; `suite-final-04.log`, затем прямой `npm run test` также PASS |
| Packaged fixture | 20 checks, 15 Runs; `fixture-final-04/report.json`, независимый `fixture-final-04-readback.json` |
| Layout и refresh | 16 сочетаний: два AI × light/dark × outer width 960/640 × zoom 100/150%; 37 PNG, glyph bounds, настоящий DOM open/focus после host refresh |
| Live LM builtin | 4 checks, 1 успешный Run, 4 PNG; `live-lm-final-04/report.json`, `live-lm-final-04-readback.json`, операторская сверка |
| Live Codex | Проекты A/B, независимые интервалы и restart; `codex-s10-verified.json` |
| Saved readback controls | По 8 мутаций отвергнуты для fixture и live LM: duration/connection/project/model/not_final/source/restart/output_hash; без новой inference |
| B040 оператор | Оба реальных AI, 6 сравнительных условий, 2 проекта, отказ/отзыв/отмена, 12 физических файлов/квитанций |
| B041 оператор | 10 сценариев/4 версии; исходник сверён по SHA, настоящий AppKit, новых model POST 0 |
| B058 regression | Свежий packaged fixture и readback PASS: 5 attempts/2 физических результата; не новый live B058 |
| QA39 | VERIFIED_CAPTURE_NOT_FULL_QA39: LM-срез, 9 интерактивных и плановое; подписочный Codex отдельно в B040 |
| QA40 | 2 поручения, 4 POST, 2 вызова модуля; операторское принятие |
| Shell smoke | `smoke-final.log`: packaged window/panel/restart PASS; picker synthetic, Keychain opt-in NOT_RUN |

Точные отрицательные условия: read/write denial, transport/invalid JSON/incomplete, cancel/revoke до consent, Codex pipe exit после delivery, поздний результат исходной пары, новое подключение с той же моделью, navigation/catalogue без POST/measurement, restart без replay. Неполный ответ терминален, без Artifact events/файла; последний подтверждённый результат не изменён. Unit tests отдельно проверяют wall-clock rollback и порядок завершений/публикаций.

Fixture 34 мс LM и 78 мс Codex — сценарные значения искусственного monotonic clock, НЕ live производительность. Harness использует синтетические native picker/approval; реальный AppKit подтверждён отдельным операторским B041, а не переименованием автоматизации.

Исторические сбои сохранены: `suite-01.log` — DOM fixture не поддерживала `details[attr]`, исправлен selector parser без ослабления open/focus; `fixture-01.log` — SQLITE_BUSY readback, добавлено ограниченное ожидание; `fixture-final.log` — waiter не узнавал «Неполный ответ · файл не создан», Core не изменялся. Поздняя корректировка Codex подписи потребовала final-04 и повторных положительных packaged/live LM проверок. Старые попытки не объявлены PASS.

## Независимое сопоставление и воспроизведение

LM observer (`tests/b059-observer.mjs`) forwards исходный fetch и async iterator ответа; отдельно ставит `process.hrtime.bigint()` до POST и после чтения body. Сохраняет только bounded model/callId/finish/hash/time metadata, не сырой текст. Offline verifier соединяет выбранный Run/immutable binding → model tool callId → успешное чтение sourceSHA → последний POST/stop → write receipt → Artifact → физический Markdown SHA. Это наблюдение границы приложения, не packet capture.

Codex observer сопоставляет последний отправленный callback_result с первым последующим ожиданием readline iterator и прочитанным turn_complete. UI callbackId связывается с delivered/Run/receipt/output. `tests/b059-operator-capture.mjs` только читает точный state/DOM и снимает PNG на переданном ASAR; самостоятельным измерителем протокола он не является. Оператор сохранил оба доказательства до закрытия, затем проверил пустую память после restart.

Команды saved readback из корня репозитория (без GUI/новых AI-запросов):

```sh
E=/Users/apetrenko/VardoAI-QA-evidence/b059-EpmOxx
SHA=871a5af184b4909c92376a7c482808fc12a3af4c60c6f42aa26350d4c72eac74
PYTHONDONTWRITEBYTECODE=1 python3 tests/b059-readback.py "$E/fixture-final-04" "$SHA"
PYTHONDONTWRITEBYTECODE=1 python3 tests/b059-readback.py "$E/live-lm-final-04" "$SHA"
QA05_EVIDENCE=/Users/apetrenko/VardoAI-QA-evidence/b034-qa05-update/PRIMARY-portable npm test
```

Повторный live/fixture GUI допускается только после согласования слота, в новом отдельном output/profile, не поверх сохранённой приёмки:

```sh
node tests/b059-packaged.mjs "$E/package-final-04/VardoAI-darwin-arm64/VardoAI.app" "$E/NEW-UNUSED-FIXTURE-DIRECTORY" fixture
node tests/b059-packaged.mjs "$E/package-final-04/VardoAI-darwin-arm64/VardoAI.app" "$E/NEW-UNUSED-LIVE-DIRECTORY" live
```

Постоянное правило accepted stage → отдельный commit → обычный push private origin/development → полный SHA readback закреплено в `HERMES_START.md` и существующем порядке `docs/14_DEVELOPMENT_AND_RELEASE.md`. AGENTS.md оставлен без изменений по указанию владельца. Публикуются только принятые исходники/тесты/документация, не IDEA.md, __pycache__, приватные профили или PNG/логи. B055 остаётся BLOCKED.
