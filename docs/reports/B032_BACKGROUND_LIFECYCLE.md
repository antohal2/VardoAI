# B032 — bounded macOS background lifecycle

## Статус

**PASS_BOUNDED**, не полная OS-приёмка B032/QA-40. Реализован явный opt-in конкретного расписания → общий Core occurrence scheduler и очередь → существующий ограниченный LM/Files/B044 путь. Реально проверены private packaged приложение, закрытие/скрытие окон, настоящий 30-секундный runtime timer, локальный файловый результат, Quit и повторный запуск. Реальный sleep/wake, login launch, logout/reboot и регистрация Login Item остаются **NOT_RUN**.

Backlog, M0, реальные пользовательские профили/проекты, существующие настройки и общий `dist` этим заданием не изменялись. Коммитов нет. Первоначально выполнялись только перечисленные targeted suites; после дополнительного запроса verification выполнен и canonical `npm run test`: **384/384 PASS**. Общий smoke отдельно не запускался.

## Реализовано

- `desktop/background-lifecycle.mjs`: один host-owned `createOccurrenceScheduler`, использующий **тот же `scheduler.queue`**, что и ручные поручения. Нормальный tick каждые 30 s; `powerMonitor.resume` вызывает тот же scheduler; suspend запрещает следующие dispatch guards. Нет IPC для tick, clock, executor, произвольного endpoint или команд.
- По умолчанию ни одно расписание не получает lifecycle binding. Сохранение enabled definition не включает фон. Новый фильтр `eligibleSchedule` в B030 не материализует и не отправляет unbound/stale расписания; прежние explicit Core callers сохраняют старое поведение по умолчанию.
- Sender/main-frame/URL validation наследуется от `main.bind`. Renderer передаёт только закрытый запрос schedule id/revision, source id и literal boolean. Host выбирает проект из trusted context. Native preview показывает точную привязку; только numeric native response `1` разрешает сохранение. Forged `approved`, поздний ответ после disable, stale revision/model/source/policy не дают binding.
- Additive SQLite migration `background_lifecycle_bindings`: project, schedule revision, выбранный primary-root source, модель, оба epoch, все включённые context sources и разрешённые roots. Migration добавлена **после уже существующей concurrent B042 revocation migration**; её checksum/номер не переписываются.
- Binding переживает Quit/reopen, но не является tool grant. `tool_policies`, autonomy, root/source grants не меняются. Context/capability epoch или состав источников/roots/модель/revision изменились — binding становится неeligible, требуется явное повторное включение. Текст источников может обновляться: каждый запуск читает текущие разрешённые snapshots через Core; opt-in не закрепляет старые bytes как результат будущих запусков.
- Поддержан только существующий bounded `lmstudio` на фиксированном loopback connection, enabled UTF-8 project sources → `files_read` → новый Markdown. Все enabled sources проекта участвуют в контексте и явно перечислены в preview. Входные чтения должны уже иметь durable `allow`; input-read `ask` не получает неявное согласие. Terminal/Skills scripts/MCP/Codex/document/memory continuations не добавлены.
- На каждом dispatch повторяются binding/epoch/source/model проверки и обычная action policy. Output `allow` работает без дополнительного вопроса; `ask` использует B044 durable exact-byte checkpoint без удержания queue slot; `deny` остаётся запретом. Opt-in и Login Item не расширяют tools/capabilities.
- Нет синхронного startup tick, восстановления provider continuation, сохранённого approval или повторного исполнения unknown effects. После reopen первый обычный timer может обработать только допустимые known-never-started пропуски по B030. Recovery/unknown блокирует как прежний occurrence, так и эквивалентные будущие исполнения; доказательства B030/B044 подтверждены targeted regression.
- Закрытие обоих окон вызывает настоящие Electron close events и скрывает окна, не завершает host. IPC открытия снова показывает то же окно. Quit сначала прекращает lifecycle timer/listeners и aborts Core occurrences, затем ждёт settling и shutdown workers. Отмена не объявляется откатом уже совершённого эффекта.

## Login Item: отдельно от фона

`lifecycleStatus` возвращает **фактический** `app.getLoginItemSettings()`, не сохранённый локальный checkbox. Отдельная sender-bound `loginItemConfigure({openAtLogin:boolean})` требует packaged macOS и отдельного native confirmation с executable path. Не принимает path/argv/serviceName. В accepted ветке вызывается только `app.setLoginItemSettings({openAtLogin:desired})`, затем немедленный readback. Возвращаются requested/actual/attempted/verified; `requires-approval` или несовпадение не объявляются успехом. Включение подтверждается только `openAtLogin=true` вместе с `status=enabled`.

**Реальная регистрация/удаление не выполнялась.** Private .app прочитал:

```json
{"status":"not-found","executableWillLaunchAtLogin":false,"openAtLogin":false,"wasOpenedAtLogin":false}
```

Состояние до и после Quit/reopen совпало. Packaged test проверил decline и ноль обращений к OS mutator; mutator был заменён harness-сторожем, который падает при попытке записи. Accepted/mismatch/`requires-approval` ветки проверены только unit adapter injection, **не OS registration**. Системные разрешения не запрашивались; настройки Login Items реальной учётной записи не менялись.

Для закреплённого Electron 45.6.0 официальная документация `docs/api/app.md` предупреждает: для надёжной работы macOS login-item API нужны packaged, signed и notarized app; без этого setting может не примениться. Проверенный пакет только ad-hoc подписан, не Developer ID/notarized. Нельзя считать наличие API или readback `not-found` доказательством working launch-at-login. `openAsHidden` в этой версии удалён; такой option не отправляется. Документация `power-monitor` определяет события suspend/resume, но не обещает запуск на выключенном Mac или пробуждение ради таймера. Источники: официальный репозиторий Electron, tag `v45.6.0`, `docs/api/app.md`; официальный Electron `api/power-monitor` (прочитаны при реализации).

## Проверки

### Targeted source/integration — 64/64 PASS

```sh
TMPDIR=/Users/apetrenko/.hermes/cache/scratch node --test \
 tests/background-lifecycle.test.mjs tests/background-lm.test.mjs \
 tests/background-approval.test.mjs tests/occurrences.test.mjs \
 tests/occurrences-restart.test.mjs tests/schedules.test.mjs \
 tests/schedule-ui.test.mjs tests/migrations.test.mjs tests/queue-host.test.mjs
```

Новые 10 lifecycle tests: default off; отсутствие policy grant; shared queue; source/model/definition/policy invalidation; suspend/resume/stop; строгая схема; unknown блокирует следующий срок; native consent/readback mismatch; disable выигрывает у позднего opt-in. Unit timer/clock/OS adapter/executor — **injected synthetic**, не реальные wake/Login Item и не LM inference. B030/B044 regression дополнительно использует реальные harness-owned process crash cuts и harmless filesystem effects; это не принудительный системный sleep/reboot.

Тесты сначала падали из-за отсутствующего lifecycle module. Дополнительные regression tests реально показали ошибочные `verified=true` для `requires-approval` и re-enable поздним ответом после disable; исправления проверены повторным зелёным запуском.

### Дополнительный canonical full-test прогон

После отдельного запроса verification выполнен `TMPDIR=/Users/apetrenko/.hermes/cache/scratch npm run test`. Первый запуск: 383 PASS / 1 FAIL из 384 — `pre-B042 deleted rows acquire tombstones on migration and fresh OS process replay is suppressed`. Synthetic downgrade в `tests/revocation-memory.test.mjs` предполагал, что B042 всегда последняя migration: удалял tombstone table, но откатывал только последнюю (теперь B032) ledger row; неудачный reopen маскировался вторичным `database is not open` в cleanup. Исправлен только fixture: версия B042 определяется по checksum её SQL, удаляются также последующие lifecycle table/ledger entries. Реальная migration и production semantics не изменены.

Изолированный `node --test tests/revocation-memory.test.mjs`: **8/8 PASS**. Повтор canonical `npm run test`: **384/384 PASS**, exit 0; runtime сохранил fresh full-test verification evidence. Эта дополнительная проверка не заменяет NOT_RUN OS cases и не меняет synthetic/live классификацию.

### Private packaged — 7 сценариев PASS_BOUNDED

```sh
node scripts/package-background-lifecycle.mjs
B032_EXECUTABLE=/Users/apetrenko/.hermes/cache/scratch/b032-build-o1QE3Z/dist/VardoAI-darwin-arm64/VardoAI.app/Contents/MacOS/VardoAI \
 node tests/background-lifecycle-packaged.mjs
node tests/verify-background-lifecycle-evidence.mjs
```

Пакет: `/Users/apetrenko/.hermes/cache/scratch/b032-build-o1QE3Z`.
Synthetic profile: `/Users/apetrenko/.hermes/cache/scratch/b032-packaged-Zb5L28/profile`.

1. Default-off + injected resume: ноль provider requests/occurrences.
2. Native preview decline/accept (**answers synthetic**), durable binding, ноль немедленных dispatch; extra authority отвергнута.
3. Реальный OS Login Item readback, native decline, ноль OS writes.
4. Реальные close events обоих окон → ноль видимых окон; настоящий неизменённый production 30 s timer → завершённый Core LM/Files loop → реальный новый Markdown. Второе, unbound, расписание не материализовалось. Независимые disk hash и durable receipt совпали.
5. Открытие основного окна в том же процессе.
6. Чужой WebContents отвергнут.
7. Настоящий Quit/relaunch isolated .app: binding и durable permissions сохранились; повторного effect/provider запроса нет; injected resume не повторяет завершённый slot. Explicit disable сохранён в SQLite.

Итого: **2 реальных HTTP requests к deterministic loopback fixture**, **1 подтверждённая Markdown-запись**, **0 renderer errors**, `SQLite quick_check=ok`. Fetch forwarding был внедрён trusted harness и направлял фиксированный LM URL только к harness-owned HTTP server; это **не live LM Studio inference**. Native ответы и `powerMonitor.emit('resume')` — injected; BrowserWindow close, timer, Core/File dispatch, Quit и relaunch — реальные packaged действия. Notification delivery в harness запрещена; OS permissions не запрашивались.

`docs/reports/B032_PACKAGED_EVIDENCE.json` содержит запросы, bindings, OS readback, cases, receipts, hashes и NOT_RUN. `B032_PACKAGED_VERIFICATION.json` — отдельная read-only проверка source/snapshot/actual ASAR, SQLite run/occurrence/invocation/receipt и текущих bytes; она сделала **0 новых provider requests**. Проверенный ASAR SHA-256: `04ee0577cd828f169b3149a668430efefbfa046d16a8e37de7efe20ed6057ae2`.

Общий archive до/после private build и после исполнения неизменён: `1fe3408de90bb9579323a8b488087d88428327a79cbebea17f66c6e1597f4d5c`. Build выполнил ad-hoc codesign и `codesign --verify --deep --strict`; native helpers построены только в private staging.

## Ограничения / NOT_RUN

- **NOT_RUN:** реальный OS sleep/wake, Dock activation, login/logout/reboot/shutdown, actual Login Item enable/disable/launch, notification delivery/click, live LM Studio/Codex, работа на пользовательских проектах. Никакой принудительной смены системного времени, сна или reboot.
- Timer — best effort при работающем host; нет daemon/LaunchAgent, power assertion или гарантии realtime interval/фонового CPU. При Quit процесс не работает. При выключенном Mac исполнения нет. После reopen действует обычная catch-up/deadline логика, не replay незавершённых эффектов.
- Suspend приостанавливает следующие guards/новые ticks, но не гарантирует остановку remote inference, откат эффектов или graceful завершение при принудительном OS kill. Неясные уже начатые операции остаются reconciliation. Recovery не возобновляет оборванную inference автоматически.
- Disable снимает разрешение **будущего автоматического scheduling**, а не стирает историю, не отменяет уже совершённый эффект и не является отзывом всех tool permissions. Уже существующий B044 checkpoint остаётся отдельным exact-action review, с актуальными policy/source/deadline проверками.
- Общая OS sandbox не добавлена. Возможность readback Login Item не означает полномочий менять чужие service/path/argv.

## Найденные проблемы и файлы

Первый packaged прогон встретил краткий `database is locked` при независимом SQLite read одновременно с настоящим timer write; read-only harness получил `busy_timeout=2000`, product semantics не ослаблялись. Первый targeted regression выявил устаревший synthetic v7 downgrade fixture: он оставлял новые таблицы B032 и concurrent B042. Fixture теперь удаляет обе FK-safe до старых таблиц; повтор 64/64 PASS. Ранние private snapshots заменены свежим final build/evidence после последних изменений; старые scratch fixtures не являются текущей приёмкой.

Новые файлы: `desktop/background-lifecycle.mjs`, `desktop/background-lifecycle-schema.cjs`, `desktop/background-lifecycle-ui.js`, `scripts/package-background-lifecycle.mjs`, `tests/background-lifecycle.test.mjs`, `tests/background-lifecycle-packaged.mjs`, `tests/verify-background-lifecycle-evidence.mjs`, этот отчёт и два B032 JSON evidence файла.

Точечные изменения общего дерева: `core/occurrences.mjs` (trusted eligibility filter), `desktop/main.cjs` (shared queue/lifecycle shutdown wiring), `desktop/preload.cjs` (три narrow sender-bound API), `desktop/storage-schema.cjs` (additive migration), `desktop/index.html` / `desktop/background-approval-ui.js` (UI и устранение устаревшей фразы о неподключённых таймерах), `tests/schedules.test.mjs` (synthetic downgrade cleanup). Иные предварительные/concurrent изменения сохранены.
