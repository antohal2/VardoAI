# B044 — Core/LM durable background approval

> Исторический отчёт исходного output-checkpoint slice. Реализация durable `files_read=ask` добавлена позднее; актуальные runtime-границы и проверки описаны в `B044_INPUT_CONTINUATION.md`. Ограничение «input ask не реализован» ниже относится только к зафиксированному здесь старому срезу, не к текущему runtime.

## Статус и граница

**PASS_BOUNDED:** реализован и проверен долговечный exact-action checkpoint для нового Markdown-результата Core/LM по конкретному scheduled occurrence. Это не полный B033, не приёмка Codex и не проверка всей фоновой/OS lifecycle-функциональности. Backlog, M0 и ADR не изменялись.

Входные текстовые источники этого адаптера должны уже иметь `files_read=allow`. `ask` на входном чтении отклоняется явно (`BACKGROUND_READ_APPROVAL_REQUIRED`), а не выдаётся за реализованное долговечное продолжение. PDF/DOCX/XLSX, Terminal, Skills, MCP и Memory не получили фоновых continuations этим изменением. Общий B044 нельзя интерпретировать как приёмку всех этих матриц.

## Реализовано

- `core/background-approval.mjs`: один доверенный владелец Store, versioned SQLite checkpoint с точными Markdown-байтами, именем, canonical resource, SHA-256, digest всего payload, Run, occurrence, scheduled UTC slot, definition revision, model, deadline, epochs и привязками/хэшами/identity источников. В БД **нет approval token, сохранённого allow или provider continuation**.
- `waiting_approval` живёт вне интерактивного `RunQueue.pause`: после подготовки checkpoint исполняющий слот и resource lease закрываются. Тест использует `approvalMs=5` и ожидание 25 ms; состояние сохраняется, очередь пуста, эффекта нет. Это проверка независимости механизма от timeout, не заявление об испытании многосуточного ожидания.
- B030 принимает результат `waiting_approval` только при существующем exact checkpoint. Legacy `recheck` не может заново запустить provider для такого checkpoint. Отмена известного ожидающего checkpoint до эффекта остаётся cancellation, а не утверждением о неизвестной записи.
- После ответа очередь захватывается заново; duplicate responses не исполняют действие повторно. Проверки проходят перед queue entry, после acquisition, перед broker grant/dispatch, при валидации источника и непосредственно перед созданием файла.
- Перепроверяются проект/run/occurrence, включённость и revision определения, модель, оба epoch, доступ/identity/hash каждого источника, текущее deny, отмена/coalescing, deadline и неизвестные receipts. Digest и закрытая схема checkpoint проверяются до исполнения.
- Одноразовый broker grant создаётся **после** ответа, не на весь период ожидания. Создание идёт через существующие `createToolBroker` и `scopedFiles`, без overwrite; реальные сохранённые байты проверяются и связываются с `background-v1:Receipt`.
- До эффекта сохраняется durable dispatch marker. Незавершённый `responding` после restart возвращается в ask без сохранения ответа. `dispatched`/`unknown` возвращается только в `needs_reconciliation`, не исполняется повторно. Уже неизвестный исход не понижается до обычного stale/cancelled.
- `core/background-lm.mjs`: явный Core adapter для enabled UTF-8 project sources → штатный LM wire/tool loop → новый Markdown. `allow` выполняет разрешённую запись без повторного согласия; `deny` не вызывает согласие и не создаёт файл; `ask` сохраняет результат уже завершённой inference и освобождает очередь. При ответе после restart provider заново не вызывается.
- Desktop получает только sender-bound `backgroundApprovals`/`backgroundReview`. Renderer передаёт id/digest, не текст результата, grant или `accept`. Native dialog показывает сохранённые bytes/digest/occurrence; реальный native answer даёт решение. Список и preview показаны инертным текстом в обоих окнах.
- Уведомление содержит только краткое сообщение; click открывает основное окно и сам по себе ничего не разрешает. Поддержка `Notification` проверена в packaged runtime; системная доставка/клик **не подтверждены**. Права уведомлений и системные настройки не менялись.

### Deadline

Сохранённый deadline не продлевается ответом или restart. Для этого checkpoint действует консервативная граница: позднее deadline запись не отправляется даже после уже завершённой provider-фазы. Это более строгая граница возобновления конкретного изменяющего действия, а не изменение проверенного B030 правила для обычного уже начатого исполнения. Точное включение границы B030 сохранено; реальная OS wake/reboot-интерпретация этим испытанием не принималась.

## Выполненные проверки

### Targeted source/integration — 86/86 PASS

```sh
TMPDIR=/Users/apetrenko/.hermes/cache/scratch node --test \
 tests/background-approval.test.mjs tests/background-lm.test.mjs \
 tests/occurrences.test.mjs tests/occurrences-restart.test.mjs \
 tests/recovery.test.mjs tests/queue.test.mjs tests/queue-host.test.mjs \
 tests/schedule-ui.test.mjs tests/schedules.test.mjs tests/migrations.test.mjs
```

Проверены сохранение exact preview, пустая очередь при ask, reopen, duplicate response, поздний deadline, epochs/revision/отмена/изменение источника/deny, reacquisition race, decline, corrupt preview, запрет legacy provider replay. Реальные harness-owned Node процессы остановлены `SIGKILL` после durable dispatch receipt и после реальной записи/успешной квитанции до terminal checkpoint; restart не повторяет ни один вариант. SQLite trigger потерял success receipt после настоящей безвредной записи: файл существует, результат unknown, повтор не выполняется.

LM integration использует реальный loopback HTTP transport и завершённый tool loop с **детерминированным fixture-сервером, не живой моделью LM Studio**. Отдельно проверены ask/allow/deny. Ask: две provider requests до checkpoint, ноль дополнительных requests после Store reopen и исполнения точного сохранённого результата. Allow: реальный новый файл, ноль action prompts. Deny: ноль action prompts, файла нет; известный запрет не обозначается неизвестным внешним эффектом.

На первом этапе запускались только перечисленные targeted suites. После запроса дополнительной полной проверки выполнены также все source suites; результаты и ограничения параллельного запуска приведены ниже. Общий desktop smoke не запускался. В процессе обнаружен устаревший synthetic v7 downgrade fixture: после добавления migration он оставлял новую таблицу и падал `table background_approvals already exists`. Fixture исправлен удалением новой таблицы до старых FK targets; повторный targeted прогон зелёный. Начальные B044 тесты падали до появления реализации, затем прошли.

### Дополнительный полный прогон

```sh
TMPDIR=/Users/apetrenko/.hermes/cache/scratch npm run test
TMPDIR=/Users/apetrenko/.hermes/cache/scratch node --test tests/sdk-negative.test.mjs
TMPDIR=/Users/apetrenko/.hermes/cache/scratch node --test --test-concurrency=1 tests/*.test.mjs core/*.test.mjs
```

- Обычный параллельный `npm run test`: 360 PASS / 3 FAIL из 363. Все три сбоя — `HANDSHAKE_TIMEOUT` до проверяемого действия в существующем `tests/sdk-negative.test.mjs`: `output schema refusal never returns invalid output as success`; `malformed worker IPC is rejected and worker is failed, not host`; `uncooperative invoke is killed by bounded timeout and outstanding health settles`.
- Изолированный повтор `sdk-negative.test.mjs`: 13/13 PASS без изменения SDK или assertions.
- Дополнительный `npm run test -- --test-concurrency=4` всё ещё завершился одним `HANDSHAKE_TIMEOUT` в uncooperative-тесте: 363 PASS / 1 FAIL из 364. Этот запуск не засчитывается как успешная полная проверка.
- Полный запуск с `--test-concurrency=1`, помещённым перед file arguments: **364/364 PASS**, exit 0. Между полными запусками другой рабочий поток добавил тест memory-derived rule, поэтому перечисленные итоги отражают фактические разные снимки общего дерева, а не арифметическое восстановление одного набора.

Причина timing-зависимости локализована: SDK negative fixture задавал 150/500 ms для boot handshake и RPC одним `timeoutMs`; под общей нагрузкой worker не успевал завершить handshake. После первоначального последовательного PASS исправлен именно test harness: обычный fixture использует production-default 5000 ms, а uncooperative invocation сохраняет прежнюю 150 ms границу через явный operation deadline **после** успешного старта. Специальный тест hung initialize по-прежнему использует 150 ms; ожидаемые ошибки и проверки worker state не удалены и не ослаблены. Production SDK-код и его timeout-границы не менялись. Повтор обычной canonical команды `npm run test` после исправления fixture: **364/364 PASS**, exit 0; runtime зарегистрировал свежую full-test verification evidence. Ранние параллельные сбои выше сохранены как история диагностики, не как актуальный итог.

### Private packaged app — 6 scenarios PASS_BOUNDED

```sh
node scripts/package-background-approval.mjs
B044_EXECUTABLE=/Users/apetrenko/.hermes/cache/scratch/b044-build-LRtIRn/dist/VardoAI-darwin-arm64/VardoAI.app/Contents/MacOS/VardoAI \
 node tests/background-approval-packaged.mjs
node tests/verify-background-approval-evidence.mjs
```

Последний проверенный пакет: `/Users/apetrenko/.hermes/cache/scratch/b044-build-LRtIRn`.
Synthetic profile: `/Users/apetrenko/.hermes/cache/scratch/b044-packaged-cDURam/profile`.

Пакет построен из private snapshot, native helpers и .app ad-hoc подписаны; `codesign --verify --deep --strict` завершился успешно. Общий `dist/.../app.asar` не перезаписывался; его hash до/после совпал.

Результат packaged UI:

1. Только уже сохранённые synthetic checkpoints, без autostart; expired invalidated, dispatched unknown не replay; forged `approved` отклонён без native prompt.
2. Реальный packaged renderer → native preview (ответ synthetic) → Core broker → локальный файл; independent readback и hash receipt совпали с точными preview bytes.
3. Native decline сохраняется без эффекта.
4. Пока native consent удерживается harness, отзыв synthetic источника выигрывает у позднего согласия: файла нет.
5. Другой проект и неподтверждённое WebContents не могут читать/решать чужой checkpoint.
6. Реальный quit/relaunch isolated package сохраняет terminal states и не повторяет запись; SQLite `quick_check=ok`, renderer errors отсутствуют.

Фикстуры packaged теста подготовлены явным prelaunch tick и Core-only clock. LM inference в этом UI-тесте не выполнялась; она отдельно покрыта fixture HTTP integration. Native ответы и hold/release — harness injection, не ручная приёмка человеком.

Сохранённые доказательства:

- `docs/reports/B044_PACKAGED_EVIDENCE.json`: runtime/source hashes, private build, случаи, preview, реальный receipt, durable rows и список NOT_RUN.
- `docs/reports/B044_PACKAGED_VERIFICATION.json`: отдельная read-only проверка evidence, актуальных исходников/private snapshot/архива, SQLite и реальных файлов; 5 actions, 1 подтверждённая запись, 0 новых provider requests.
- Проверенный archive SHA-256: `68c7e3841b2ed176ceb0d328ff6210add6cad7cd5476f9b0c10864cb4dd614f2`.

## Lifecycle и оставшиеся границы

**Не испытывались и не включались:** login items, launch-at-login, sleep/wake, reboot/logout, выключенный Mac, закрытие последнего окна/работа из tray под реальной нагрузкой, доставка и click системного уведомления, production timer/startup scheduler, реальные пользовательские расписания, live LM Studio inference, Codex. Сам факт реального packaged quit/relaunch не закрывает эти OS-сценарии.

Создание сервиса и открытие UI не запускают расписания. В production host подключён только review уже существующих checkpoints; вызов executor/tick остаётся явным доверенным Core entry point. Production автоматический запуск требует отдельного lifecycle wiring/испытания. Полный B033/B032/B040 не повышались до PASS.

Нет OS sandbox для произвольного кода; этот checkpoint ограничен встроенным новым Markdown и текущими файловыми границами. Долговечное ask перед input read, произвольные workers/tools и безопасное общее продолжение оборванной inference остаются не реализованными, а не неявно разрешёнными. Открытие нового фонового результата через Artifact viewer этим набором не проверено.

## Файлы

Новые: `core/background-approval.mjs`, `core/background-lm.mjs`, `desktop/background-approval-schema.cjs`, `desktop/background-approval.mjs`, `desktop/background-approval-ui.js`, `scripts/package-background-approval.mjs`, `tests/background-approval.test.mjs`, `tests/background-lm.test.mjs`, `tests/background-approval-process.mjs`, `tests/background-approval-packaged.mjs`, `tests/verify-background-approval-evidence.mjs` и три B044 report/evidence файла.

Точечные изменения существующего общего дерева: B030 `core/occurrences.mjs`; additive migration registration в `desktop/storage-schema.cjs`; регистрация review/stop в `desktop/main.cjs`, две narrow preload APIs, одна script-ссылка в `desktop/index.html`; runtime allowlist в `scripts/package.mjs`; очистка новой post-v7 таблицы в synthetic migration fixture `tests/schedules.test.mjs`; отделение startup budget от 150 ms operation deadline в `tests/sdk-negative.test.mjs`. Чужие изменения не очищались; commits, global backlog и M0 edits не выполнялись.
