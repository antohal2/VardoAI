# S06 → S02: выбранный источник второго корня

Дата проверки: 6 декабря 2026 года. Отдельное улучшение v0.9 после принятого личного MVP.

## Вердикт и границы

Сквозной сценарий выбранного источника **PASS с двумя реальными исполнителями**: LM Studio и подписочным Codex. Подтверждены отдельные выборы второго и основного корня, восстановление черновика, изоляция проекта, отказ, отмена, отзыв и устаревшая ревизия. Данные сверены повторным offline-verifier с SQLite, фактическими входами адаптеров, квитанциями и файлами; это не только утверждения исходного harness.

Регрессии B052–B054, сквозная B040 parity обоих AI и финальный shell smoke прошли на том же пакете. QA39 повторён двумя отдельными первичными прогонами: LM-срез и подписочная parity, аналогично структуре J/C исходной приёмки. QA40 — live installed-copy сценарий. Статус этого улучшения **PASS_LOCAL**; это не новая полная приёмка всех системных и внешних интеграционных условий MVP.

## Идентичность

- Ветка `development`, базовый HEAD `02b4f2dff1f7edd32cc4445f17702bee263d0948`; изменения не закоммичены, commit/push не выполнялись.
- Пакет: `/Users/apetrenko/VardoAI-QA-evidence/s06-s02-PdMdt3/candidate-03/VardoAI-darwin-arm64/VardoAI.app`.
- `app.asar` SHA-256: `9205b9876f2946361c2b67d7b8f46e98cce23320b504062dc29e07daeeb31369`.
- Каталог доказательств, далее **E**: `/Users/apetrenko/VardoAI-QA-evidence/s06-s02-PdMdt3`.
- Пофайловые SHA изменённых исходников и harness: `E/SOURCE-MANIFEST.json`, SHA-256 самого manifest `867ba2971ee2b157b4d0cde186aee7577f75280b1d3c16c684078077c5ff6e11`. Runtime SHA дополнительно записаны в обоих `report.json`; `E/final-source-readback.json` подтверждает совпадение всех изменённых core/desktop runtime-файлов с ASAR и текущим checkout. Это SHA изменённого дерева по файлам, а не несуществующего нового commit.
- `E/CANDIDATE.txt` содержит команду сборки и путь. Проверка ad-hoc подписи — `E/package-03.log`; это не нотариализация.
- Обычный профиль и установленная программа не заменялись. Исходные чужие untracked файлы сохранены. Старые приёмочные матрицы не редактировались.

## Реализованный контракт

1. `desktop/stage4-doc-ui.js` и `desktop/stage4-shell.js` передают выбранный источник S06, а не только имя файла. `desktop/stage3-shell.js` направляет его в черновик нужного проекта/диалога.
2. `desktop/draft-session.cjs` сохраняет черновики в SQLite `chat_drafts_v1`. Привязка содержит `version, projectId, rootId, sourceId, path, revision, identity`. Старый черновик с относительным `file` без selector остаётся черновиком основного корня.
3. `desktop/main.cjs` проверяет доверенного IPC sender и проект/диалог. Payload не выдаёт право доступа. `core/source-selection.cjs` проверяет точную зарегистрированную привязку, разрешённый корень, безопасный относительный путь и метаданные; `core/selected-source.mjs` удерживает проверяемую привязку на время выполнения.
4. LM в `core/run.mjs` при явном selector получает только выбранный источник, не всех одноимённых соседей. Подписочный путь `core/codex-selected-source.mjs` разрешает виртуальный callback в тот же физический источник. Перед чтением, доставкой и сохранением результата повторяются проверки разрешения/отмены/актуальности.
5. Контракт передан также в proposal/document пути. `core/files.mjs` и `desktop/codex-derived.mjs` сохраняют происхождение и ссылку на настоящий корень. Markdown второго корня не ссылается на одноимённый основной файл.
6. В черновике видна привязка. При изменении/отзыве отображается требование выбрать файл заново; отправка блокируется. Совпадение имени или байтов не разрешает fallback. Переход «В чат» не читает содержимое и не создаёт Run.

## Матрица двух исполнителей

LM: `qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive`, `http://127.0.0.1:1234`. Codex: `gpt-6.2-sol`, `codex:subscription`; обычный продуктовый подписочный адаптер, не платный API.

| Критерий | LM Studio | Подписочный Codex | Доказательство относительно E |
|---|---|---|---|
| Второй корень → S02 → завершённый результат | PASS, 2 POST | PASS, 1 callback_result с содержимым | `lm-reviewed/report.json`; `operator-9205b987/codex-live/report.json` |
| Контрольный основной корень | PASS, 2 POST | PASS, 1 callback_result с содержимым | те же capture, `primary-allow` |
| Выбранная метка присутствует, соседняя отсутствует | PASS | PASS | `final-observation.json`, сохранённые фактические тела LM / кадры подписочного адаптера |
| Источник → Run → квитанция чтения → SHA → записанный результат | PASS | PASS | `SOURCE-RUN-RECEIPTS.json`, оба SQLite и offline readback |
| «В чат», возврат, смена проекта | PASS, нулевые дельты | PASS, нулевые дельты | `secondary-attach`, `roundtrip-and-project-isolation` |
| Перезапуск, старый формат черновика | PASS | PASS | `restart`, `legacy-restored-idle`; новые process-local счётчики равны нулю, число Runs не меняется |
| Отказ чтения | Отклонено; нет чтения/доставки | Отклонено; нет чтения/доставки | `read-denied` |
| Отмена во время согласия, поздний ответ | Остановлено; нет чтения/доставки | Остановлено; нет чтения/доставки | `read-cancelled` |
| Отзыв при удержанном согласии | Остановлено; нет чтения/доставки | Остановлено; нет чтения/доставки | `read-revoked-held` |
| Навигация после отзыва | PASS, без новых эффектов | PASS, без новых эффектов | `revoked-navigation`, `revoked.png` |
| Изменение ревизии до отправки | PASS, отклонено до Run | PASS, отклонено до Run | `revision-rejected-before-run`, `revision-changed.png` |
| Оригинал и одноимённый сосед сохранены | PASS | PASS | SHA оригиналов, `portable/*-notes.md`, независимый readback |

Отказ/отмена/отзыв проверены после явного Send: отрицательный Run и запрос согласия ожидаемы; нулевые дельты относятся к защищённым чтениям, POST LM и доставке содержимого Codex. Нельзя называть эти интервалы «без Runs».

Codex `posts=0` в capture не означает отсутствие его сетевого трафика: здесь наблюдается передача `callback_result` реальному подписочному host и терминальное событие адаптера. HTTPS внутри host отдельно не перехватывался.

Явное открытие исходника и результата учитывается отдельно от навигации. Например, открытие результата каждого разрешённого Run добавляет один read-only Run и четыре native `read_document`; это не эффекты действия «В чат». После перезапуска process-local счётчики сбрасываются: сравнивается сохранённое число Runs и нулевые новые открытия/запросы, а не арифметическая разность старого и нового процесса.

### Конкретные успешные Runs

| AI | Выбор | Run | Одна из подтверждённых квитанций чтения |
|---|---|---|---|
| LM Studio | Второй | `8824b4ac-24ac-4ad7-87c3-705a3f00f3ff` | `0470db61-9f4e-4e47-85a6-56f70b484f86` |
| LM Studio | Основной | `614227ae-01d2-4346-89ff-8159cb7c35c2` | `69ade15b-a04e-4a63-8244-a44926191730` |
| Codex | Второй | `89bc6c49-4ab2-4ef3-a59f-7be1957646d8` | `c344b60e-ea28-49ca-a55d-97744e5aa568` |
| Codex | Основной | `3f50852b-af67-4c25-adf3-488e539a3a30` | `bf7f9085-e1a8-47f8-a99f-9fe42a3cee7a` |

Полный набор root/source/revision, всех read receipt ID и SHA результата находится в `E/SOURCE-RUN-RECEIPTS.json`. Для вызова модели verifier отдельно связывает AdapterEvent.callId → invocationId → Receipt; перечень выше не заменяет эту корреляцию.

## Проверки и сохранность прежних сценариев

| Проверка | Результат и область | Доказательство относительно E |
|---|---|---|
| Полный набор с QA05 | 1349/1349 PASS, 0 FAIL/SKIP/CANCELLED; повтор перед передачей | `full-handoff.log` (предыдущий успешный: `full-final-02.log`) |
| B052 route/focus/возврат | PASS на разблокированной консоли; нулевые эффекты навигации | `operator-9205b987/b052-unlocked/report.json` |
| B052 appearance и states | PASS_BOUNDED_SYNTHETIC | `ui-c03/b052-appearance/report.json`, `ui-c03/b052-states/report.json` |
| B053 Inspector/result | PASS | `ui-c03/b053-result-inspector/report.json` |
| B054 selection/return | PASS | `ui-c03/b054-selection/report.json` |
| QA39 | VERIFIED_CAPTURE_NOT_FULL_QA39: LM text, module, MCP, skill, proposal, memory, PDF/DOCX/XLSX и schedule | `regression-kit/qa39-3e7m5ezj/readback.json`, `negative.json` |
| QA40 | PASS live installed-copy: 2 модельных Run, 4 POST, 2 module dispatch; idle restart без изменения строк | `regression-kit/qa40-5719rzpy/verified-install.json` |
| B040 parity обоих AI | PASS live, REAL_SUBSCRIPTION; independent readback и 12/12 физических Markdown с квитанциями | `operator-parity/live-_4lymwy_/one-pass-live-BvEQzc/verified.json`, `b040-hermes-readback.json`, `b040-hermes-physical-files.json` |
| Shell smoke конечного пакета | PASS: видимое добавление проекта, общая панель, SQLite/CDP, восстановление после restart | `operator-9205b987/shell-smoke-final.log` |

QA39 LM capture содержит 9 завершённых интерактивных Runs и 17 POST; отдельно проверен плановый Run. Сам его readback по-прежнему `VERIFIED_CAPTURE_NOT_FULL_QA39`: второй AI не приписан этому LM capture. Как в актуальных строках QA39/QA40 `B040_FINAL_RU.md`, второй исполнитель подтверждён отдельным live parity на том же ASAR, а установка — отдельным QA40. QA40 заново проверяет установочную копию/чистый профиль, но не повторяет исторический `locked-populated-02` (миграция/snapshot), нотариализацию, перезагрузку или весь набор системных lifecycle сценариев. Исходные QA39/40 матрицы сохранены; повторение затронутых сценариев не меняет исторический B040/M0 gate.

Свежая B040 parity: Codex allow-A/allow-B дали по одной доставке и записи; deny-A/revoke-B/cancel-A — ноль доставок и записей. Дополнительно выполнены настоящий подписочный schedule, модуль из Codex и LM, MCP, Terminal, disable обоих маршрутов, отдельное действие экрана модуля и отказ, отзыв MCP, параллельные поручения двух AI, продолжение диалога после отказа и переход из панели к точному плановому результату. `verified.json` связывает scheduled read/write receipts с одним настоящим host PID; restart оставил подписочную авторизацию false, это не обещание автоматического входа. `b040-hermes-readback.json` заново проверен без модели (newRequests=0). `b040-hermes-physical-files.json` независимо перечитывает 12 Markdown и связывает каждый SHA с его Run и успешной write receipt. Локальный MCP и модуль — синтетические ресурсы, inference обоих AI настоящая.

Автоматические source tests включают неверные/чужие selector, отключённый корень/источник, смену identity, в том числе замену теми же байтами, изменение ревизии, запрет/отмену и exact second-root proposal allow/deny. Они не выдаются за live inference.

Сохранённые неуспешные попытки: `full-01.log` (DOM fixtures/старое ожидание), `full-02.log` (QA05 не задан, 23 SKIP), ранние B052 route (неверный cwd, затем заблокированный focus), `codex-01.log` (locked console), `codex-c03.log` (EADDRINUSE: GUI уже занят оператором), `smoke-c03.log` (устаревший `#setupNext`), `smoke-handoff.log` (неверная кнопка маршрута Projects). Smoke исправлен на фактическую кнопку «Добавить проект…» только в тесте; финальный прогон оператора прошёл. После обнаружения занятости слот передан оператору в `HERMES-GUI-ACK.txt`; чужие процессы не завершались. Ранняя попытка до обнаружения операторского процесса не соответствует требованию единственного GUI-слота и не засчитана. Новые успешные результаты не стирают эти журналы.

## Скриншоты реального пакета

Для каждого AI в каталоге `E/lm-reviewed/` и `E/operator-9205b987/codex-live/`:

- `secondary-file.png`, `secondary-file-provenance.png` — выбранный notes.md, второй корень и происхождение;
- `secondary-draft.png`, `restart-draft.png` — привязка в черновике и после перезапуска;
- `secondary-allow-result.png`, `secondary-allow-viewer.png` — успешный Run и фактический Markdown;
- `revoked.png` — состояние после отзыва;
- `revision-changed.png` — повторный выбор после изменения ревизии;
- `primary-control-file-provenance.png`, `primary-allow-viewer.png` — независимый основной источник.

Нативный picker, ответы consent и удержание ответов — явно синтетическая автоматизация. UI — настоящий packaged Electron; ответы моделей и подписочный transport не подменены. Физические нажатия пользователя, tray/shortcut и OS notification click этим сценарием не принимаются.

## Независимое воспроизведение

Рабочий каталог `/Users/apetrenko/dev/VardoAI`. Команды выполняются последовательно; новый evidence-каталог для каждого live запуска. До GUI запуска требуется свободный согласованный слот, а для Codex — разблокированная консоль и штатный продуктовый вход. Оператор завершил свою линию; освобождение записано в `E/GUI-FREE.txt`.

```sh
E=/Users/apetrenko/VardoAI-QA-evidence/s06-s02-PdMdt3
APP="$E/candidate-03/VardoAI-darwin-arm64/VardoAI.app"
SHA=9205b9876f2946361c2b67d7b8f46e98cce23320b504062dc29e07daeeb31369
export TMPDIR=/Users/apetrenko/.hermes/cache/scratch
export VARDO_QA_LM_MODEL=qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive

# Без GUI, без новых запросов моделей; сохранённые portable-файлы уже подготовлены.
node tests/s06-source-verify.mjs "$E/lm-reviewed" "$SHA"
node tests/s06-source-verify.mjs "$E/operator-9205b987/codex-live" "$SHA"

# Каждый следующий live вызов — только после завершения предыдущего.
node tests/s06-source-packaged.mjs "$APP" "$E/replay-lm-NEW" "$SHA" lm
node tests/s06-source-verify.mjs "$E/replay-lm-NEW" "$SHA" --capture
node tests/s06-source-packaged.mjs "$APP" "$E/replay-codex-NEW" "$SHA" codex
node tests/s06-source-verify.mjs "$E/replay-codex-NEW" "$SHA" --capture

QA05_EVIDENCE=/Users/apetrenko/VardoAI-QA-evidence/b034-qa05-update/PRIMARY-portable npm test
VARDO_APP_PATH="$APP/Contents/MacOS/VardoAI" npm run smoke

# Регрессионный runner — последовательные GUI, собственные журналы каждого шага.
python3 "$E/run-ui-regressions.py" "$SHA" ui-replay-NEW
QA_GUI="$SHA" QA_MCP_SDK="$PWD/node_modules/@modelcontextprotocol/sdk" python3 "$E/regression-kit/qa.py" qa39 "$E/APP.txt" "$APP" "$SHA"
QA_GUI="$SHA" python3 "$E/regression-kit/qa.py" qa40 "$E/APP.txt" "$APP" "$SHA"
```

Offline readback: `E/lm-reviewed/readback.json`, `E/operator-9205b987/codex-live/hermes-readback.json`; оба PASS_OFFLINE_READBACK, `newProviderRequests=0`. Portable-копии содержат только синтетические исходники/результаты. Каждый verifier также требует совпадения ASAR и runtime исходников; последующие изменения кода требуют нового пакета/доказательств, а не правки ожидаемых SHA.

Подписочная B040 parity повторяется оператором в foreground TTY по команде `QA_OPERATOR_LIVE="$SHA" python3 "$E/operator-parity/parity.py" live "$E/APP.txt" "$SHA"` с указанной выше `VARDO_QA_LM_MODEL`. Harness дополнительно проверяет возвращённый GUI-слот; его guards не отключать. Только offline-сверка этой выполненной попытки:

```sh
P="$E/operator-parity/live-_4lymwy_/one-pass-live-BvEQzc"
node "$E/operator-parity/tests/codex-parity-readback.mjs" "$P" "$APP" "$P/verified.json"
python3 "$E/operator-artifacts.py" "$P"
```
