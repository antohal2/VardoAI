# B041 — управляемые документы Stage 4

Дата: 6 декабря 2026 года. Статус: PASS в согласованном внутреннем managed-режиме; независимая приёмка получена в `E/B041-ACCEPTED.txt`. Это не PASS замены общего файла и не повторное объявление всего MVP принятым.

## Согласованный результат

Решение владельца: «Согласовать отдельный режим для документов под исключительным управлением VardoAI. Обычные файлы должны по-прежнему получать отдельную редакцию».

Эталон управляемого Markdown — SQLite, идентичность project/document сохраняется между версиями. Пользователь явно создаёт пустой документ либо импортирует показанный снимок Markdown. Исходный файл не изменяется и не становится управляемым путём. Для обычных документов остаётся маршрут «Отдельные файлы версий».

Черновик сохраняется отдельно. Применение доступно после сравнения с указанной базой; редактирование сбрасывает сравнение. Нативный review содержит project/document, ID и SHA базы, ревизию черновика, SHA нового текста, action digest, тексты до/после и границу операции. Даже allow не отменяет отдельного согласия. Перед commit повторяются проверки разрешений, корней, контекста, head и ревизии черновика. Одна транзакция фиксирует версию, текст, условный head, квитанцию, команду идемпотентности и завершение черновика/Run.

Устаревшая база не заменяется; пользователь видит конфликт и сохранённый текст. История открывается явно, повтор завершённой команды возвращает прежнюю версию. Чтение управляемого текста учитывает allow/ask/deny; metadata не раскрывает тексты черновиков. Это host-only функция, не новые AI-инструменты, автоматическая миграция обычных файлов или OS sandbox. Прежний строгий DoD замены общего файла без потери конкурирующей записи сохранён в B055.

## Окончательный кандидат

- APP: `/Users/apetrenko/VardoAI-QA-evidence/b041-es0U5A/managed/candidate-02/VardoAI-darwin-arm64/VardoAI.app`
- ASAR SHA-256: `bfe4a1a5b8dcb70f5ab1c1502a40de3905430941654c355296d4bb8a0096b8e0`.
- Ветка разработки: `development`, база `5f7dd2a4b06bc0bb358be368a2006c44fec73da1`. Этот отчёт входит в отдельный коммит принятого B041; результат публикации и полный SHA фиксируются после remote readback во внешнем `E/PUBLISHED.txt`.
- Evidence root: `/Users/apetrenko/VardoAI-QA-evidence/b041-es0U5A/managed` (далее E).
- Сборка: `E/package-02.log`, штатный `npm run package`, проверка codesign/import closure. Подпись ad-hoc не является нотарификацией.
- Пользовательская установка не менялась. Все тестовые профили и источники созданы отдельно; native-ответы/выбор папок/тайминг и второй логический редактор — явно synthetic.

Candidate-01 (`d1c3c0e0…`) и `gui-03` сохранены без переименования: оператор подтвердил их 10 сценариев/SQLite/исходник, но нашёл английские коды в сообщениях. Это предыдущие доказательства, не финальная приёмка candidate-02. Незаконченный старый regression-runner остановлен при получении замечания; новые прогоны — в `final-02`.

## Выполненные проверки candidate-02

| Проверка | Фактическое доказательство | Результат |
|---|---|---|
| B041 apply, receipt, повтор | `gui-04/report.json`, `vardo.sqlite`, `04-applied-receipt.png` | PASS, реальный packaged runtime; ответы native synthetic |
| Конкурирующая база/два текста | `05-real-conflict.png`, `06-conflict-comparison.png` | PASS; второй логический редактор через разрешённый main IPC, не второй поддержанный UI; panel IPC отклонён |
| Отказ и отмена после просмотра | `07-denied.png`, `08-cancelled.png` | PASS; русский статус, версия не добавлена, черновик сохранён |
| Отзыв и чужой проект | `09-revoked-hidden.png`, cases в report | PASS; позднее согласие не записывает версию, чужой project/document отвергнут |
| Обычный файл/отдельная версия | `01-original-two-routes.png`, `10-legacy-separate-edition.png`, original/legacy MD | PASS; SHA оригинала и ранней отдельной версии неизменны |
| Restart/history/retry | `11-restart-restored-draft.png`, `12-history-original-version.png` | PASS после реального SIGKILL; сохранённый черновик/история, без повторного apply |
| Явное создание | `13-explicit-empty-create.png` | PASS, отдельный review |
| Независимый readback | `gui-04/readback.json`, `negative.json` | PASS: 10 сценариев, 4 внутренние версии, 20 снимков; версии/байты/parent/command/action/Run/event сверены; отрицательные контроли отвергаются |
| S06 → S02, LM Studio | `final-02/s06-lm`, `s06-lm-verify.log` | PASS, свежая реальная inference и readback на этом SHA |
| S06 → S02, подписочный Codex | `final-02/s06-codex`, `s06-codex-verify.log` | PASS, штатный subscription host, без API-подмены |
| B052 route/appearance/states, B053, B054 | `final-02/b052-*`, `b053-result-inspector`, `b054-selection` | PASS, свежие packaged-прогоны |
| Shell smoke | `final-02/smoke.log` | PASS, explicit final executable |
| Полный npm test с QA05 | `npm-test-02.log` | 1370 PASS, 0 FAIL, 0 SKIP, 0 CANCELLED |
| QA39, LM-срез | `final-02/qa39/evidence.json`, `qa39-readback.log`, `qa39-negative.log` | 15 шагов PASS; 9 interactive Runs и 17 POST; VERIFIED_CAPTURE_NOT_FULL_QA39, не общий межадаптерный вердикт |
| QA40, новая установленная тестовая копия | `final-02/qa40/report.json`, `qa40-verify.log`, `qa40-negative.log` | PASS live: 2 завершённых model Runs, 4 POST, 2 module dispatch; restart без replay; 10 отрицательных контролей |
| Настоящий AppKit B041 | `native-01/report.json`, `01-compare.png`, `03-native-details.png`, `05-confirmed-version.png` | PASS: настоящие AppKit sheet/кнопки, просмотр точных параметров, разовое согласие; квитанция `622d7fda-e996-4d95-b8a6-09a726081ca0`, 0 обращений к модели |
| B040 parity LM/Codex, оператор | `../operator-parity/live-8zi0smyk/one-pass-live-gYtwev/verified.json`, `independent-readback.json`, `operator-b040-physical.json` | Реальные оба AI, allow/deny/отзыв/изоляция/расписание/parallel/continuation, 4 real LM POST; 12 файлов с квитанциями; файлы повторно сверены разработчиком без новых model requests |
| Независимое решение | `B041-ACCEPTED.txt` | Оператор принял точный ASAR candidate-02; gate закрыт |

Компонентные проверки дополнительно используют реальный SIGKILL до записи квитанции и после commit: до commit остаётся прежняя версия, после commit повтор не дублирует её. Ошибка записи receipt откатывает текст/head/черновик/команду вместе. Проверены изменение прав/проекта/черновика во время review, strict schema, tamper, read ask/deny и русский feedback создания/импорта/сохранения. Это не отключение питания и не доказательство защиты от произвольной модификации БД чужим процессом того же пользователя.

Ограничение визуальных доказательств: `native-01/02-native-summary.png` и `04-native-confirm.png` полностью прозрачны (RGBA, все каналы 0); они сохранены, но не считаются скриншотами видимого sheet. Настоящие кнопки/default-deny зафиксированы AppKit readback в report.json, а видимые параметры и итог — непустыми `03-native-details.png` и `05-confirmed-version.png`. Квитанция и SHA текста дополнительно сверены разработчиком в живой тестовой SQLite, без повторного запуска GUI. Прозрачные PNG не заменяются рисованными макетами.

## Исправление замечания оператора

Сообщения: «Вы отклонили изменение. Черновик сохранён», «Изменение отменено. Черновик сохранён» — только для подтверждённо сохранённого черновика. Для создания/импорта: документ не создан, исходные файлы не изменены. «Legacy» убрано из названия типа документа. Только managed write использует заголовки «Применить редакцию» / «Создать управляемый документ»; другие Core reviews не изменены. Снимки сравнения прокручены к самому блоку, отказа/отмены/конфликта — к фактическому сообщению.

## Воспроизведение

Из корня репозитория (GUI-прогоны только при свободном единственном слоте):

```sh
APP=/Users/apetrenko/VardoAI-QA-evidence/b041-es0U5A/managed/candidate-02/VardoAI-darwin-arm64/VardoAI.app
SHA=bfe4a1a5b8dcb70f5ab1c1502a40de3905430941654c355296d4bb8a0096b8e0
E=/Users/apetrenko/VardoAI-QA-evidence/b041-es0U5A/managed
# Новый уникальный каталог; не перезаписывать gui-04.
TMPDIR=/Users/apetrenko/.hermes/cache/scratch node tests/b041-managed-packaged.mjs "$APP" "$E/gui-rerun-unique" "$SHA"
python3 tests/b041-managed-verify.py "$E/gui-04" "$SHA"
python3 tests/b041-managed-negative.py "$E/gui-04" "$SHA"
QA05_EVIDENCE=/Users/apetrenko/VardoAI-QA-evidence/b034-qa05-update/PRIMARY-portable npm test
VARDO_APP_PATH="$APP/Contents/MacOS/VardoAI" TMPDIR=/Users/apetrenko/.hermes/cache/scratch npm run smoke
```

S06: `node tests/s06-source-packaged.mjs APP NEW_OUT SHA lm` или `codex`; затем `node tests/s06-source-verify.mjs OUT SHA --capture`. Точный LM model — `qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive`. Последовательный регрессионный runner и перечень реальных команд находятся в `E/run-final-regressions.py` и `E/final-02/regressions.json`. Повтор требует нового out, свободного GUI и не переписывает подписанный пакет.

## Приёмка и публикация

1. Финальные QA39/40 и сверка завершены. `E/GUI-FREE.txt` содержит окончательный SHA; собственные GUI-прогоны завершены. Операторские AppKit B041 и B040 parity приняты в `E/B041-ACCEPTED.txt`; исходный LM-срез QA39 не переименован в полный межадаптерный прогон.
2. Приёмка разрешает отдельный локальный коммит проверенного allowlist, обычный push в private origin и независимую сверку удалённого SHA/PRIVATE/default development. S06 опубликован как `5f7dd2a4b06bc0bb358be368a2006c44fec73da1`; история не переписывается. Факт новой публикации подтверждается только `E/PUBLISHED.txt` после readback, не намерением выполнить push.
3. Порядок будущих принятых этапов закреплён в существующем [документе разработки и выпуска](../14_DEVELOPMENT_AND_RELEASE.md). Защищённый AGENTS.md не изменён: прежний timeout approval не обойдён, приёмочное решение указало обычный релизный документ как место процедуры.
4. `IDEA.md`, локальные профили, сырые логи, исходные пользовательские материалы, секреты и случайные untracked-файлы не входят в будущий коммит. Доказательства в E остаются отдельно.
