# B031 — UI расписаний, история и явный Run Now

## Результат

Повторная проверка после изменений B047: прежняя сборка не совпадала с текущим `core/files.mjs`. Новая отдельная упаковка (`b031-build-0L4Sik`), повтор UI и независимая сверка прошли: 13 сценариев, 8 ручных запусков, 6 тестовых запросов. Обновлённый evidence SHA-256 `a8811a24465fc95d3cf46678759decce45c42eb9f1791bbe932b8b1b9674fd21`; archive SHA-256 `d905157cd075d5eab112a16eac3c516f8524aaecd6b0139847f398a1ce3554c0`. Пути ниже описывают предыдущий прогон.

**PASS для проверенного ограниченного сценария B031:** редактор B029, включение/отключение, проектная история B030, ручной запуск существующего LM Studio → Files → Markdown workflow. Автоматический scheduler **не подключён**: сохранение, включение, открытие истории и перезапуск не вызывают tick, AI или исполнение occurrence.

Проверено на настоящем отдельно упакованном macOS arm64 приложении. Native-ответы и provider replies в приёмке синтетические; это **не live inference**. Наблюдение: `2026-12-02T19:10:18.425Z` (3 декабря в UTC+07).

## Реализация и границы

- `desktop/schedule-actions.mjs` — отдельный host-модуль, подключённый небольшим патчем `desktop/main.cjs`. IPC использует существующую проверку sender/main frame и host-owned project/run context.
- Run Now принимает только `{id, definitionRevision, sourceId}` и выбранный проект. Core закрепляет текущую ревизию, включённое определение, существующее подключение модели и явно выбранный активный источник основной папки. Подмена origin/approved, чужой проект/источник и устаревшая ревизия отклоняются.
- Ограниченный runner использует **существующий** `core/run.mjs`, exact-action broker, текущую policy, native Files и общую очередь. Включённые источники контекста проекта читаются тем же broker. Нет произвольных package/script/Terminal/MCP вызовов. Пустой `tools` выбирает этот явно подписанный встроенный workflow; непустой набор должен содержать ровно `files_read` и `files_create_markdown`. Прочие наборы и подключения отклоняются, а не заменяются молча.
- Проверяются epochs, проект, источник и ревизия после очереди, после ожидания согласия и через broker непосредственно перед действиями. Отмена, отзыв источника, переключение проекта или правка определения во время native consent не дают позднему ответу запустить действие.
- Ручной origin сохраняется отдельным событием `schedule:manual_origin`; Run Now **не потребляет, не создаёт и не переписывает scheduled slot/cursor**. Неизвестный результат блокирует последующие ручные старты того же расписания, включая уже подготовленный ожидающий запуск.
- История показывает manual/scheduled origin, UTC и местный slot/zone/offset, revision, run, состояние, причину пропуска, missedCount и фактический результат. Подтверждённый Markdown открывается существующим защищённым artifact viewer как инертный текст. Источник/lineage и успешная запись связаны с durable receipt.
- Следующий срок читается из B030 cursor текущей ревизии, если он существует; иначе из определения B029. Просмотр ничего не материализует. При конфликте с Core recovery неизвестный исход не маскируется успехом. Узкий B030 never-dispatched ask остаётся waiting; отдельная консервативная recovered Run-метка также видна. История не ремонтирует БД и не восстанавливает approval.

## Проверки

### Targeted tests: 41/41 PASS

```sh
node --test tests/schedule-ui.test.mjs tests/schedules.test.mjs \
  tests/occurrences.test.mjs tests/occurrences-restart.test.mjs \
  tests/queue-host.test.mjs
```

Полная suite не запускалась согласно заданию «targeted tests only».

### Packaged UI: 13/13 сценариев PASS

```sh
node scripts/package-schedule-ui.mjs
B031_EXECUTABLE=/Users/apetrenko/.hermes/cache/scratch/b031-build-QjgCsz/dist/VardoAI-darwin-arm64/VardoAI.app/Contents/MacOS/VardoAI \
  node tests/schedule-ui-packaged.mjs
node tests/verify-schedule-ui-evidence.mjs
```

Проверены реальные UI toggle/edit/Run Now/Stop, защищённое открытие результата, current deny с нулём provider requests, отказ точной записи, позднее согласие после отмены/отзыва/смены проекта/ревизии, foreign sender и forged payload, сохранение истории и нулевой replay после restart. Отдельный synthetic SQLite trigger отклонил только успешный receipt **после фактической записи**: файл существует, результат остаётся unknown, повтор Run Now заблокирован.

Фактические итоги:

- 16 подготовленных B030 occurrences: 12 coalesced, 1 succeeded, 1 skipped_expired, 1 waiting_approval, 1 needs_reconciliation. Все строки остались неизменными во время packaged UI-сценариев и restart.
- 8 ручных запусков: 1 подтверждённый успех, 2 отказа, 4 остановленных, 1 unknown.
- 6 synthetic provider requests; 2 реально созданных Markdown-файла — один с подтверждённым receipt, второй с честно неизвестным исходом. Независимо проверены оба SHA-256; существование второго файла не повышает outcome до succeeded.
- Renderer errors: 0. SQLite `quick_check`: `ok`. Проверены 14 runtime source/archive hashes, физические native helpers, build manifest и codesign. Saved-evidence verifier сделал **0 новых provider requests**.

## Изоляция сборки и обнаруженная ошибка

`package-schedule-ui.mjs` создаёт собственный snapshot/staging/dist в Hermes scratch. Общий `dist` и evidence соседней live-линии не перезаписывались. SHA-256 общего `app.asar` до/после сборки и приёмки одинаков:

`1fe3408de90bb9579323a8b488087d88428327a79cbebea17f66c6e1597f4d5c`.

Настоящее открытие результата выявило ранее скрытый packaging-дефект: `**/{files-helper,documents-helper}` не распаковывал helpers под скрытым абсолютным предком `.hermes`, поэтому Files возвращал `FILE_IO`. Минимальный патч `scripts/package.mjs` заменяет его на basename match `{files-helper,documents-helper}`; изменения соседней линии (`--out`, runtime allowlist) сохранены. Повторная сборка доказала ASAR `unpacked:true`, наличие физических executable, hashes и рабочее открытие через Core. Синтетическая приёмка также выявила и покрыла read-only projection конфликта generic recovery/B030 never-dispatched ask.

## Артефакты и ограничения

- `docs/reports/B031_PACKAGED_EVIDENCE.json`
- `docs/reports/B031_PACKAGED_VERIFICATION.json`
- Scratch evidence/profile/screenshot: `/Users/apetrenko/.hermes/cache/scratch/b031-packaged-wH0wZb`
- Проверенный отдельный archive SHA-256: `4cb0b11f1bdd8c006a05b4ab8f399b4a9fc54b8bfe32ea006a4436837168eaaf`.

Новые файлы реализации/проверок: `desktop/schedule-actions.mjs`, `scripts/package-schedule-ui.mjs`, `tests/schedule-ui.test.mjs`, `tests/schedule-ui-packaged.mjs`, `tests/verify-schedule-ui-evidence.mjs`. Точечно изменены `desktop/main.cjs`, `desktop/preload.cjs`, `desktop/schedule-ui.js`, `desktop/index.html`, `scripts/package.mjs`.

Не проверялись live LM Studio/Codex schedules, произвольные инструменты расписаний, фоновые таймеры, login items и уведомления. UI не предоставляет reconciliation/автоматический resume. Реальные пользовательские расписания, OS clock/timezone и настройки автозапуска не менялись. Backlog, M0 и чужие evidence не редактировались; commits не создавались.
