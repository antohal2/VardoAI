# B029 — правила расписаний и IANA timezone

**Результат: PASS в границах B029 (определения, календарный расчёт, UI, SQLite).** Проверено 2026-12-02; packaged evidence зафиксировано `2026-12-02T16:13:32.217Z`. Это не приёмка scheduler, всего M5 или полного QA-29/QA-33.

## Объём и зависимости

B029 зависит только от B007/B008, а не от заблокированной ветки B028. Реализованы существующие правила из `docs/07_JOBS_AND_SCHEDULES.md`, §§7,9. B030–B033 не реализовывались. Backlog, M0 и `IDEA.md` не изменены этим заданием; ранее существовавшие незакоммиченные изменения сохранены. Коммитов нет.

Нет scheduler tick, создания occurrence/Run, исполнения поручений, ручного «Запустить сейчас», регистрации login/background tasks, изменения системного времени или timezone. Все тестовые определения — инертные синтетические данные в отдельных проектах и профиле. `enabled` пока означает состояние определения, а не наличие подключённого исполнения.

## Контракт

- `once`: явная локальная дата `YYYY-MM-DD` и время `HH:mm` в сохранённой зоне. Прошедший срок или отсутствующий DST-слот даёт `null`.
- `daily`: каждый локальный календарный день; `weekdays`: Пн–Пт; `selected_weekdays`: непустой уникальный набор ISO-дней 1=Пн … 7=Вс.
- Явная IANA zone обязательна; UI начинает с `Asia/Novosibirsk`. Поддерживается `UTC`; числовые смещения и невалидные зоны отклоняются. Значение не выводится из timezone машины и не нормализуется молча.
- `nextDue(definition, after)` — чистая функция с явными часами: возвращает **строго первый срок после `after`**, не включая равенство. Результат содержит `scheduledForUTC`, `localDate`, `localTime`, `timezone`, `offsetMinutes`.
- DST gap: несуществующий локальный слот пропускается, без переноса на другое время. DST fold: только первый UTC instant. Если часы расчёта уже между двумя одинаковыми локальными слотами, второй не выбирается.
- Календарное продвижение — по локальным датам, не прибавлением 24 часов к последнему UTC-сроку. Offset-кандидаты по обе стороны перехода проверяются обратным преобразованием через explicit-zone Intl/ICU; search ограничен 370 локальными днями и при исчерпании выдаёт ошибку, а не выдуманный срок. Диапазон входных часов: 1970 … 9998; точность определения — минута.
- Выключение сохраняет `nextDue=null`. Включение и любое сохранение создают следующую `definitionRevision` и пересчитывают будущий срок от **host-времени сохранения**. Прошлые сроки не воспроизводятся. Сохраняются исходная зона и фактический offset выбранного срока.
- Детерминизм задан относительно bundled ICU/tzdata. Будущие законодательные изменения зон требуют обновления runtime; собственной замороженной базы tzdata нет.

## Хранение и границы

Добавлена восьмая нумерованная migration, без изменения checksums прежних migrations: `schedules` и append-only через Store `schedule_revisions`. Сохранение актуального определения и журнала revision атомарно. `project` — FK на существующий проект. Edit использует optimistic revision check; чужой id, устаревшая revision и неизвестные поля отклоняются без записи. Проверена полная rollback при ошибке вставки revision и переход с populated v7 с сохранением настроек/модели и pre-migration snapshot.

Вызов renderer — `schedule(project, {id, definitionRevision, definition})`; project проверяется против выбранного host-контекста. Применяется существующая проверка actual sender/main frame. Renderer не может передать `now`, `approved`, `nextDue` или собственную revision результата. Расписание не выдаёт grants и не меняет политику Core.

Сохраняются prompt, connection/model, явные идентификаторы tools/packages и параметры будущей missed-policy (`coalesce_latest`, по умолчанию 4 часа; `skip`; nullable maxLateness). Они сейчас **данные определения**, не проверка доступности подключения, не activation/pinning конкретных установок и не права исполнения. Проверка актуальных пакетов/прав и dispatch остаются за последующей веткой. Не добавлен полный skill picker.

`nextDue` в SQLite — снимок расчёта на момент сохранения, а не работающий фоновый указатель. Restart восстанавливает этот снимок без автоматического изменения revision или replay; продвижение по мере наступления сроков относится к B030.

## Реальный UI

В основном окне и панели есть **«Расписания · правила и часовые пояса»**: создать/редактировать определение, выбрать четыре recurrence, дату/время/зону, ISO-дни, проект через существующий project selector, prompt, connection/model, tools, enabled и будущую missed-policy. При `skip` поле lateness выключено с явным пояснением. Карточка показывает локальные дату/время с IANA zone, UTC instant/offset и revision. Смена проекта очищает editor и список от данных старого проекта. Значения выводятся через `textContent`, без интерпретации текста как HTML/команд.

UI использует настоящий preload → host → Store → SQLite. Сохранение, редактирование, выключение/включение, ошибки и restart проверены действиями Playwright в настоящем `.app`, а не HTML mock. Полная история исполнений и Run-now относятся не к B029.

## Выполненные проверки

Окружение: macOS **27.2.1 / 26B131**, arm64; Node **v26.3.1**, ICU **78.3**, tzdata **2026a** для unit tests; Electron **45.6.0** для packaged app. В самом пакете отдельно проверен расчёт его bundled Intl/ICU. Developer ID/notarization не заявляются; подпись локальная ad-hoc.

| Проверка | Реальный результат |
|---|---|
| `npm test` | **238 PASS, 0 FAIL, 0 skipped**, 26.35 s; вся suite, включая шесть B029 tests |
| `npm run package` | exit 0; собраны native helpers и darwin-arm64 `.app`, ad-hoc подпись |
| `node tests/schedules-packaged.mjs` | **8 acceptance cases PASS**, 8 определений, 12 revisions, **0 Runs** |
| `node tests/verify-schedules-evidence.mjs` | PASS: независимое read-only чтение SQLite, непрерывные revisions, 9 source hashes, archive/screenshot hash |
| `codesign --verify --deep --strict dist/VardoAI-darwin-arm64/VardoAI.app` | exit 0 |
| `git diff --check` | exit 0 |

Unit coverage: все recurrence, строгое равенство границы, выходные/selected days; New York spring gap и fall fold, в том числе расчёт между двумя instant; Lord Howe 30-минутный gap; Apia пропущенная дата; Kathmandu fractional offset; смена года, високосная дата; malformed definitions/authority; project isolation, optimistic edits, restart, v7 migration и transactional rollback.

Packaged cases из `B029_PACKAGED_EVIDENCE.json`:
1. Создание всех четырёх правил настоящими controls и проверка отображения timezone.
2. Edit через несколько дней: revision 1→2, nextDue только в будущем, stale edit отклонён.
3. Invalid zone не изменяет DB; исправление сохраняется; disable/re-enable дают новые revisions.
4. Реальные UI-save расчёты gap/fold; edit между fold instants выбирает следующий день.
5. Два synthetic проекта; editor очищен; forged project/id/clock/authority отклонены; CDP renderer timezone overrides не меняют определения.
6. Окно с тем же preload, но не зарегистрированным sender, не может записать определение.
7. Пересчёт тем же packaged Core с process-local `TZ=UTC`, `Pacific/Honolulu`, `Europe/Berlin` даёт один и тот же UTC-срок. OS timezone не менялся.
8. Независимое чтение SQLite после закрытия, restart с точным readback обоих проектов, zero Runs, byte identity packaged sources.

## Сырые доказательства

- `docs/reports/B029_PACKAGED_EVIDENCE.json`: assertions/cases, реальные строки SQLite и revisions, source hashes, synthetic/NOT_RUN границы.
- App: `dist/VardoAI-darwin-arm64/VardoAI.app`.
- SHA-256 `app.asar`: `e6268ef0fb36ae8b23ab54624582c89831cebd78786ae298b68cccbf03f3062a`.
- Изолированный профиль/проекты: `/Users/apetrenko/.hermes/cache/scratch/b029-packaged-biWtp6`.
- Реальный screenshot: `B029-schedule-editor.png` в этом каталоге; просмотрен, поля/карточки/zone labels видны. Hash находится в JSON evidence.
- Full suite log: `/Users/apetrenko/.hermes/cache/scratch/B029_FULL_TESTS.log`; SHA-256 `84ddf95be9281528530ab816a9bb5cea46b382b76f604469aed2a94e370436c0`.
- Исходный dirty diff сохранён вне репозитория: `/Users/apetrenko/.hermes/cache/scratch/B029-before.patch`. `IDEA.md`, оба backlog и M0 повторно проверены SHA-1, значения совпали с началом работы.

Scratch evidence может быть очищено политикой 24 часов; JSON с наблюдёнными результатами остаётся в репозитории. Для повторной независимой readback-проверки после очистки сначала пересоздайте synthetic harness.

## Обнаруженные и исправленные проблемы

Первый packaged test действительно отказал в save: новый Core rules file отсутствовал в build allowlist. Добавлен в `scripts/package.mjs`, пакет пересобран, весь packaged harness повторён успешно. Harness также исправлен для Electron evaluate без global `require` и для сравнения null-prototype SQLite rows с JSON. Никакие ошибки не заменялись synthetic успешными ответами.

При дополнительном прямом запуске `npm run test` (без shell-wrapper) одна полная suite дала **237 PASS / 1 FAIL**: `tests/proposal.test.mjs`, «proposal uses one immutable actual snapshot; external same-inode edit survives and provenance refers to old bytes», с `WRITE_UNKNOWN` / `Helper did not finish`. Все шесть B029 tests прошли. Изолированная proposal suite затем дала **17/17 PASS**, повторная прямая полная suite — **238/238 PASS**, 26.57 s, exit 0 с зарегистрированным verification evidence. Найден возможный источник недетерминизма: documents tests пересобирают общий `core/files-helper`, одновременно используемый proposal suite; причинная связь не доказана. Несвязанный native/test код не менялся в рамках B029; эта наблюдённая нестабильность не объявляется исправленной.

## Повторение и запуск

```sh
npm test
npm run package
node tests/schedules-packaged.mjs
node tests/verify-schedules-evidence.mjs
codesign --verify --deep --strict dist/VardoAI-darwin-arm64/VardoAI.app
```

Для ручного просмотра запустите собранный `.app`, выберите отдельную тестовую папку через существующий picker и откройте раздел расписаний. Сохраняется только определение; действия не выполняются. `npm start` также остаётся действующей development-командой.

**Оставлено NOT_RUN / вне объёма:** live inference, scheduled/manual schedule dispatch, occurrence uniqueness/coalesce/deadlines, resume/sleep/reconciliation, login/background integration, уведомления, полный execution-history UI, системная смена timezone. На B029 работа остановлена.
