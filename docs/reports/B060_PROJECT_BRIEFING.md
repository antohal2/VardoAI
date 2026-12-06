# B060 — S01: проектный AI-брифинг на Главной

Статус этапа: **PASS_LOCAL**, операторская приёмка на Mac `B060-ACCEPTED.txt`, **2026-12-07T00:14:39+07:00**. База: `development@fd3201765fd7418edb332d9d4fb1c2103debda8d`. Требование: v0.9 §S01/AC01. Приёмка относится к пакету ниже и ограниченному проектному AI-брифингу из метаданных. B055 **BLOCKED**, без изменений. Принятые границы B040/B041/B058/B059 не расширены.

`E` — `/Users/apetrenko/VardoAI-QA-evidence/b060-LywR2U`. Первичные JSON, SQLite, профили, PNG и сырые логи остаются там, вне GitHub. В этот отчёт не включены исходные тестовые записи, ответы модели или учётные данные. Основание операторской приёмки: `B060-ACCEPTED.txt`, `wire-verified.json`, `briefing-verified.json`, `native-briefing-final/report.json`, `b041-appkit-final/report.json`, `b041-independent.json`, `regressions-verified.json`. B040/B041 и QA40 подтверждены на том же SHA; QA39 — только VERIFIED_CAPTURE_NOT_FULL_QA39. Посткоммитный полный suite с QA05 выполняет оператор отдельно. Commit/tree/remote SHA публикации фиксируются в `E/PUBLISHED.txt`.

## Пользовательский результат

Главная → виджет «AI-брифинг»: сначала честное пустое состояние, затем только явное «Сформировать»/«Обновить». Пользователь видит текущего получателя, включённые записи, исключённые данные и точную проекцию; перед передачей требуется отдельное согласие. Можно отменить запрос. Навигация, чтение состояния и перезапуск не генерируют новый брифинг.

Выбранный AI выбирает и упорядочивает важные факты текущего проекта; Core показывает проверенные сведения со ссылками на настоящие Task/Run, временем снимка и формирования. Названия добавляются локально. Завершение Run не выдаётся за пользовательскую приёмку результата. Это ограниченный обзор метаданных, не анализ файлов, истории переписки или памяти.

При отсутствии AI/фактов, local-only для Codex, pause, отказе, отмене, ошибке, неполном или недопустимом ответе показана причина; другого провайдера и автоматического повтора нет. Последний подходящий успех сохраняется со своим временем. Изменение фактов либо возраст снимка 15 минут делает его устаревшим; изменение прав скрывает неподходящие производные данные. Старый вход `{projectId,text,updatedAt,stale}` остался инертным: чужой текст скрыт, свой устаревший сохраняет исходную метку времени, новых действий нет.

## Решения реализации и границы

1. `core/project-briefing.mjs` строит allowlist-проекцию: не более 12 последних задач и 12 последних обычных поручений проекта, с числом пропущенных записей. Только ID, перечислимые состояния/приоритеты, срок, revision и timestamps. Ни названия/промпты, ни пути/содержимое файлов/чат/память/секреты/чужие проекты в запрос не входят. Служебные briefing Runs исключены из входа: генерация не устаревает сама от себя.
2. Ответ — строгий JSON с 1–5 уникальными разрешёнными `factId`. Core отвергает лишние поля/чужие ID и составляет фактические фразы из исходной проекции. Произвольная проза AI не становится утверждением о проекте. Выбор порядка реален и сверяется с сырым ответом и DOM; содержательные решения проекта модели не приписываются.
3. `desktop/project-briefing-host.mjs` использует immutable connection активного диалога, иначе project default при отсутствии активного диалога. Legacy/inert диалог не получает скрытый fallback. Существующие privacy local-only, admission pause, sender/main-frame gate и очередь сохраняются. Подписочный Codex занимает существующий общий exclusive resource.
4. LM Studio получает один tool-free запрос, бюджет 4096 только в S01; incomplete не считается успехом. Codex использует штатный защищённый подписочный адаптер. Его `files_read/source.txt` в этом сценарии — виртуальный selector согласованной in-memory проекции, не физический файл и не файловое разрешение. Callback разрешён ровно один раз с точной схемой. Физических чтений/Files helper dispatch в проверенной серии нет.
5. Отдельный Run и события `briefing:Snapshot`, `Consent`, `Dispatch`, `ProjectionDelivered`, `Receipt`, `Success` связывают проект, получателя, точные факты, ответ и итог. Dispatch — намерение отправки, не самостоятельное доказательство доставки; её подтверждают wire/callback evidence. Длительность согласия ограничена двумя минутами. До отправки и публикации повторно проверяются context/scope/epochs/route/facts, отмена и shutdown.
6. Синхронный захват попытки до первого await и ключ снимка предотвращают повторный клик и replay старого IPC. Поздний результат после перехода A→B→A не публикуется. SQLite хранит последний успех, а restart не повторяет незавершённое действие. Сортировка последних событий идёт по Run, а не только по seq внутри Run.
7. UI использует существующие темы/раскладки, кнопки и details, сохраняет keyboard focus и scope. Проверены light/dark, native minimum и увеличение 150%; запрошенная ширина 640 не выдаётся за фактическую ширину окна, если native minimum её ограничил. Фактические bounds/viewport записаны в evidence. Полная матрица VoiceOver не заявлена.
8. `appearance-health.cjs` меняет только формулировку существующего статуса Codex. SQL по `privacy_facts.provider_completed` с `run_dialog_bindings` ищет обычный диалог данного проекта/подключения, не служебный S01 и не сохранение результата. Подпись подтверждает вход и поясняет, что AI-брифинги учитываются отдельно. Метрика финального обмена S10/B059 не расширяется и новых запросов ради статуса нет.

## Проверенный пакет

- App: `E/package-05/VardoAI-darwin-arm64/VardoAI.app`.
- ASAR SHA-256: `4d5f5110fdf37eb092dce0b4ae8a461dcefebe91128dd9551b07660a9d2e3925`.
- Build input: `/Users/apetrenko/VardoAI-QA-evidence/ui09-stage4/candidate-05/build-inputs/receipt.json` — прежний подписочный input.
- `build-05.log`: штатная упаковка, packaged import check, `codesign --verify --deep --strict`; локальная ad-hoc подпись, не notarization.
- `identity.json`: операторская сверка архивного SHA, подписи и source hashes. Runtime после package-05 не менялся; оформление отчёта/backlog не требует новой сборки.
- `NEXT-APP.txt`, `NEXT-ASAR.txt`, `NEXT-GUI-FREE.txt`: передача кандидата оператору. Hermes не подменяет канонические маркеры после передачи. Установленное приложение и обычный пользовательский профиль не заменены. GUI-прогоны Hermes завершены.

## Результаты: живые AI отдельно от стенда

| Проверка | Статус и основание |
|---|---|
| Source suite с QA05 до коммита | 1465/1465 PASS, 0 fail/skipped/cancelled; `suite-05.log`, повторы `suite-06.log` и `suite-07.log` |
| Packaged fixture | `fixture-06/report.json`: 14 checks, 8 попыток, 6 scripted POST, 2 успеха; 23 PNG + 8 review PNG. Не живой AI |
| Live LM Studio | `live-lm-03/report.json`: 8 checks, 2 завершённых POST для A/B, `finish_reason=stop`, 18 PNG + 3 review PNG; qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive |
| Live subscription Codex | `live-codex-02/report.json`: 8 checks, 2 завершённых ответа A/B, `turn_complete`, один подписочный процесс, 20 PNG + 3 review PNG; gpt-6.2-sol |
| Независимый S01 wire/DOM/SQLite | Операторские `wire-verified.json` и `briefing-verified.json`: ответ → порядок factId → DOM → receipt → SQLite; по два живых успеха и один отказ на провайдера |
| Offline verifier Hermes | `fixture-06-readback.json`, `live-lm-03-readback.json`, `live-codex-02-readback.json`: PASS; по 8 отвергнутых мутаций доказательств, без новых запросов AI |
| Настоящий S01 AppKit | `native-briefing-final/report.json`: PASS, раскрыты «Все параметры…», Return=deny, providerPOSTs=0, dispatchIntent=false, physicalReads=0 |
| B041 оператор | `b041-final/report.json`: 10/10 сценариев PASS; `b041-independent.json`: integrity ok, 4 версии. `b041-appkit-final/report.json`: настоящий AppKit, successful managed receipt, providerPOST=0 |
| B040 повтор на package-05 | PASS: два реальных AI, 6 сравнительных условий, 12 физических файлов/квитанций; `regressions-verified.json` и указанный в нём `operator-parity/.../verified.json`. Прежние границы, не новое расширение B040 |
| B059 regression | PASS: `b059-regression.json`, live Codex A/B, независимые интервалы, counterDelta=0 при просмотре, restart с двумя пустыми карточками. Не новая LM-проверка S10 и не включение S01 в метрику |
| QA39 на package-05 | VERIFIED_CAPTURE_NOT_FULL_QA39, 9 интерактивных; не полный QA39 |
| QA40 на package-05 | PASS по финальной операторской сводке: 2 Run, 4 POST |
| Финальная приёмка B060 | PASS_LOCAL, `B060-ACCEPTED.txt`, 2026-12-07T00:14:39+07:00; SHA совпадает с `regressions-verified.json` |
| Посткоммитный full suite с QA05 | PENDING_OPERATOR; не считается выполненным предкоммитными тестами |

Отрицательные packaged fixture сценарии: transport/invalid/length, отмена до dispatch, повторный клик/IPC, запоздалый результат, смена privacy epoch. Оба живых AI также прошли пустое/устаревшее состояние, отказ обновления без отправки, изоляцию A/B и restart без replay. Unit/DOM tests отдельно проверяют отсутствие AI/фактов, local-only, schema/epochs/route, срок согласия, недопустимый callback и совместимость прежнего входа виджета. Это не заявление о надёжности всех моделей.

Picker и индексы native decisions в harness Hermes синтетические; настоящее окно полного disclosure и упакованный renderer/host реальны. Настоящее системное решение подтверждено отдельными операторскими AppKit-файлами, не переименованием автоматизации. Содержимое исходных записей синтетическое во всех AI-прогонах.

Поправка статуса визуально проверена рядом с успехом: `live-codex-02/codex-A-success-connection-status.png`, `codex-A-success-readable-items.png`; LM — `live-lm-03/lm-A-success-readable-items.png`. Остальные состояния и layout — в списках screenshots первичных report.json. SHA проверен до/после каждого прогона и после закрытия приложений.

## Независимая проверка и запуск

`tests/b060-readback.mjs` не импортирует реализацию брифинга. Проверяет ASAR/runtime hashes, screenshot/HTTP/frame hashes, точные source records, scope, projection/consent, ответ и детерминированный текст, порядок DOM, receipt/events/SQLite, отсутствие физических чтений и restart без replay. `--self-test` повреждает отдельные копии доказательств: порядок, чужой факт, receipt, source record, restart, физическое чтение, raw response и source hash — все должны быть отвергнуты. Сохранённые первичные материалы не меняются.

Из корня репозитория, без GUI и новых запросов AI:

```sh
E=/Users/apetrenko/VardoAI-QA-evidence/b060-LywR2U
SHA=4d5f5110fdf37eb092dce0b4ae8a461dcefebe91128dd9551b07660a9d2e3925
node tests/b060-readback.mjs "$E/fixture-06" "$SHA" --self-test
node tests/b060-readback.mjs "$E/live-lm-03" "$SHA" --self-test
node tests/b060-readback.mjs "$E/live-codex-02" "$SHA" --self-test
```

Повтор GUI — только по согласованию слота, в новом несуществующем output-каталоге. Поддержанные режимы `tests/b060-packaged.mjs`: `fixture`, `live-lm`, `live-codex`; аргументы — абсолютные пути к принятой .app и новому output, затем режим. Не запускать поверх операторского профиля. Полный source suite: `QA05_EVIDENCE=/Users/apetrenko/VardoAI-QA-evidence/b034-qa05-update/PRIMARY-portable npm test`.

## История и оставшиеся действия

Предкоммитная проверка `E/verify-draft.mjs` → `E/precommit-draft.json`: сверка SHA пакета и всех source hashes из операторского identity, синтаксис явного списка исходников/тестов, согласованность документации/backlog, отсутствие изменений прежних записей backlog и AGENTS.md, cross-check операторских summary с первичными report.json, `git diff --check`. Эвристический поиск явных credential-паттернов не нашёл совпадений; это не полный аудит секретов. В явный список этапа не входят IDEA.md, __pycache__, профили, PNG и логи. Проверка не создаёт commit и не запускает GUI.

Предыдущие неуспешные попытки сохранены локально: мастер пустого профиля мешал harness, неверный taskCreate payload в harness, null-prototype SQLite epochs и сортировка latest исправлены с регрессионными тестами. Live LM с прежним бюджетом дал HTTP 200/length/пустой content — это не успех. После сокращения инструкции и бюджета 4096 выполнены новые живые серии. Замечание по противоречивой подписи подключения потребовало package-05 и свежих трёх полос. Старые package-04 evidence не выдаются за новый SHA.

После зарегистрированной приёмки перечитаны `E/B060-ACCEPTED.txt` и `E/regressions-verified.json`, сверены SHA пакета и точные ограничения QA; оба backlog/отчёт/инструкция запуска завершены в PASS_LOCAL. Публикация — отдельный коммит и обычный push в существующий private origin/development, с проверкой полного local/remote/GitHub SHA в `E/PUBLISHED.txt`. Правило уже закреплено в HERMES_START.md и docs/14_DEVELOPMENT_AND_RELEASE.md; AGENTS.md неизменён. Профили, PNG/логи, IDEA.md, __pycache__ и данные аккаунта в коммит не включаются. Посткоммитный полный suite с QA05 остаётся отдельной проверкой оператора.
