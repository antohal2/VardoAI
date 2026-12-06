# B058 — S09: два локальных события управляемых документов

Дата: 6 декабря 2026. Статус: **PASS_LOCAL** по операторскому `B058-ACCEPTED.txt` от 21:15:20 +07. SHA-256 маркера: `d2093b3eff4571f6ab6c089e8ff8a84f6e873ded31be8f883d4c189a7e8db086`. База: `development@40dbc6e28b4649cb76ef56dde3bf3715a4e3b49d`. Приёмка относится к финальному ASAR ниже. GUI был передан оператору; после передачи Hermes новых packaged GUI не запускал. Commit и remote SHA записываются отдельно в `E/PUBLISHED.txt`, посткоммитный suite оператора на HEAD — отдельное подтверждение.

В этом отчёте `E` = `/Users/apetrenko/VardoAI-QA-evidence/b058-PHHxW7`. [Машинная сводка](B058_MANAGED_EVENTS.json), [решение об архитектуре и границах](../adr/009_MANAGED_RECEIPT_EVENTS.md).

## Реализованный пользовательский срез

Первая реализация событийного S09 после MVP по `/Users/apetrenko/Documents/ChatGPT/VardoAI/VardoAI-UI-UX-Specification-v0.9-RU.md`, §1, S09/AC09, T09. Типы выбраны оператором по поручению пользователя:

- «Создан управляемый документ» — первая подтверждённая версия.
- «Опубликована следующая версия управляемого документа» — успешная следующая версия.

В выбранном проекте открыть «Автоматизация» → «Новое событийное правило», выбрать тип, доступный источник сценария, подключение и подходящую существующую задачу S05. До включения видны условия, поручение, получатель и последствия. «Сохранить и включить…» проходит отдельный точный native review; «Отменить редактирование» не сохраняет. Правило можно отключить без нового разрешения на действие. Для изменения закреплённых настроек требуется пересохранение. История содержит состояние, причину пропуска и «Открыть точный Run»; технические ID/коды свёрнуты в подробности.

Новые состояния оформлены по-русски: «Правило выключено», «Срок истёк», «Сценарий уже выполняется», «Доступ к источнику отозван», «Настройки изменились — сохраните правило заново». Основной текст описывает создание/публикацию пользователем, а не внутренний номер B041. Изменения wording ограничены новым экраном событий.

### Конкретная область подключений и данных

Завершённый сценарий: существующий одноисточниковый Task S05 → разрешённое чтение UTF-8 файла первичного корня выбранного проекта → закреплённый LM Studio (`http://127.0.0.1:порт`, выбранная модель) или прежний подписочный Codex/B040 → отдельный Markdown. Не универсальный редактор сценариев, не произвольный скрипт. connectionId, origin/model, Task revision, prompt, source и epochs закреплены правилом. Недоступный маршрут приводит к ошибке/пропуску без fallback.

Событие не передаёт документ, его заголовок, текст, черновик, историю или ID модели и не предоставляет прав на документ. Контекст/чтение/передача выбранного отдельного источника и запись результата проходят обычные независимые политики и согласия Core. Локальная event history хранит только необходимые идентификаторы/состояние; чужой проект не получает историю, метаданные или Run.

B040/B041/B056/B057 сохраняют прежнюю область. B055 **BLOCKED**, не зависимость B058. Обычные файлы по-прежнему получают отдельную редакцию; сохранение такого файла не является событием. Нет обещания работы при закрытом приложении.

## Исполнение и корреляция

`desktop/managed-events.mjs` устанавливает durable log/rules/deliveries и SQLite trigger от успешной `managed:Receipt`, сверенной с фактическим managed text/version/creator Run. Событие и доставки входят в транзакцию публикации. Renderer не имеет API эмиссии.

Host уведомляет service только после commit. Уникальность receipt и `(receiptId, ruleId)` исключает повторную доставку; exact claim создаёт Task Run/attempt/dispatch и связывает delivery атомарно. Успешный claim даёт один Run на правило; занятый Task, выключенное правило, устаревшая конфигурация или иная реальная причина сохраняются как skip. Два разных Task/rules могут независимо получить один Run каждый.

Активация записывает watermark `afterSeq`; просмотр, редактирование и старые receipts не запускают работу. Срок четыре часа считается от события, включая отложенный claim/approval. Отключение, изменение ревизии, отзыв доступа, отмена и истечение проверяются до дальнейших действий. Пауза новых работ не отменяет уже существующее согласование.

При перезапуске не начатые доставки явно пропускаются с `CORE_RESTART_NO_REPLAY`. Уже созданный Run/checkpoint восстанавливается обычным B040 без повторной inference. Сценарий не пишет managed-версии; SQL дополнительно исключает event-origin Runs. `resume`/`timer_resume` и прежние AC09 остаются расписаниями; событийные правила не исполняются их таймером.

## Точная сборка

- `.app`: `E/package-final/VardoAI-darwin-arm64/VardoAI.app`
- `app.asar` SHA-256: `be3dd2b6a4ada2f344feb38351bee13f555944e2849c03a5153dacbe799f4181`
- Executable SHA-256: `9ba7cadb2d93ddf390f8fa67d28dbb938d73200584e0a0e74c2fa8e13c1f8db6`
- Подписочный build input: `/Users/apetrenko/VardoAI-QA-evidence/ui09-stage4/candidate-05/build-inputs/receipt.json` — прежний принятый input, не замена API.
- `build-03.log`: штатный `npm run package`, проверка archive import closure, ad-hoc deep/strict codesign.
- `runtime-source-readback.json`: SHA каждого изменённого runtime-файла совпадает с финальным ASAR. Последующие изменения касаются только тестов и документации.
- Обычная установка/профиль не использовались. Все документы, проекты и профили B058 тестовые, внутри E.

## Проверки и первичные доказательства

| Полоса | Результат | Первичный материал и граница |
|---|---|---|
| Core/source | 19 PASS | `focused-final.log`, `tests/b058-managed-events.test.mjs`; не GUI |
| Full suite | 1429 PASS, 0 FAIL, 0 skipped | `full-suite-final-02.log`, QA05_EVIDENCE явно задан |
| Packaged fixture | 15 PASS | `fixture-final/report.json`; реальный renderer/Core/SQLite/файлы, AI — локальная HTTP-заглушка |
| Packaged live LM | 6 PASS | `live-final/report.json`; реальный LM Studio, 2 POST, tool loop/stop/Markdown завершены |
| Layout | 8 сочетаний PASS | `layout-final-02/report.json`: light/dark × 960×640/640×520 × 100%/150% |
| Shell smoke | PASS | `smoke-final.log`, тот же executable, изолированный профиль; Keychain opt-in NOT_RUN |
| Независимый saved readback | PASS | `readback-final.json`: SQLite, write receipts, модельный callId/result, исходники/файлы/PNG/SHA |
| Контроли readback | 8 отрицательных + 1 положительный PASS | `readback-controls-final.json`; мутированы только копии, нет нового GUI/AI |
| Свежие операторские B040/B041/S09 | PASS_LOCAL | Оба реальных AI B040, 12 файлов; B041 10 сценариев/4 версии; настоящий AppKit B041/S09, тот же ASAR |
| Операторский QA39 | VERIFIED_CAPTURE_NOT_FULL_QA39 | Только LM-срез: 9 интерактивных + 1 плановый, 17 POST; подписочный Codex отдельно в B040 |
| Операторский QA40 | PASS | Live: 2 Run, 4 POST, 2 вызова модуля; restart/повторная активация проверены |

### Packaged ввод — что именно проверялось

Создание managed-документа: настоящая импортная операция «Файлы» → «Импортировать как управляемый документ» в собранном renderer. Последующая версия: выбрать документ/версию, открыть редактор, ввести тестовый текст, сравнить, «Сохранить версию». Это настоящие B041 disk/SQLite effects, не записи event log из renderer.

S09 и документы: Playwright DOM click/selectOption/fill. Подготовка проекта/источника/подключения/Task: аутентифицированный main IPC. Picker/native ответы согласий синтетические; действительный disclosure window пройден через «Вернуться к решению». Approval: authenticated `taskReview` IPC → обычный host review → Core. Tab: `webContents.sendInputEvent`, не физическая клавиатура и не AppKit. Перезапуск — SIGKILL только своего процесса. Просрочка — явно синтетический clock fault до загрузки сервисов. Производственного test bypass нет.

Live LM-полоса доказывает создание; следующая версия положительно проверена в packaged fixture. Подписочный B058 путь проверен Core fixture, не объявлен новым live GUI Codex. Оператор отдельно подтвердил свежие B040 обоих AI и B041/реальный AppKit на этом пакете; это не переименование Core-only B058 проверки.

### Положительная цепочка и счётчики

В `fixture-final`: 8 успешных managed receipts, 7 доставок, 5 event attempts, два успешных Markdown. 4 успешных POST локальной заглушке плюс 1 неуспешная попытка к уже закрытому этому же получателю. Два остальных claimed attempts остановлены из-за просрочки/отзыва, два skipped delivery имеют RULE_DISABLED/STALE_EVENT_CONFIGURATION. Квитанция до активации не имеет delivery.

В `live-final`: 2 managed receipts (одна до правил), 1 delivery/attempt, 2 реальных POST модели `qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive` по `http://127.0.0.1:1234`, один завершённый Markdown. Первый ответ имеет `tool_calls`, второй — `stop`. Передан только явно выбранный source, точный callId привязан к Core invocation и succeeded receipt. Для каждого успешного Run — 5 успешных read receipts (сборка/повторная проверка контекста и модельный инструмент), одна запись результата; это не утверждение о единственном системном `open`.

До input consent: 0 защищённых JS `fs.openSync` и 0 POST в наблюдаемой полосе. В успешной полосе зарегистрированы 19 opens выбранного источника; эти hook-счётчики не равны числу логических чтений и не являются полным OS I/O audit. Весь wire и process-local probes сохранены, включая обе сессии после SIGKILL.

В интервалах navigation, expiry и revocation массивы защищённых opens/fetch/helpers до/после совпали, независимо перечитаны. После restart — 0 новых POST/opens, те же Run и checkpoint. Для проверки отсутствия replay сравниваются durable попытки, а process-local счётчики не вычитаются между разными процессами.

| Тип / полоса | Run | SHA-256 результата |
|---|---|---|
| Создание / fixture | `811d6a3c-8dd8-4cb2-a8a1-36cdaf9ddbf2` | `73ed7c555860964fde8341c5eec6637483a44f34bc74d225b28a8277c876ab13` |
| Следующая версия / fixture | `edb5fcf6-ad46-41e0-8aac-ffc058b6f7fe` | `73ed7c555860964fde8341c5eec6637483a44f34bc74d225b28a8277c876ab13` |
| Создание / live LM | `8b965376-1920-4f02-b947-3664a8283f04` | `7f88bab3b35c3b12c40a5914dd46e35b7b801a9cd0e15e86e27523fc0f3324b1` |

Точные rule/receipt/document/version/delivery IDs, deadlines и write receipts — `handoff-readback.json`, `readback-final.json`, `fixture-final/vardo.sqlite`, `live-final/vardo.sqlite`. У каждого успешного Run реально существует файл `Project-A/source-result-<Run>.md`, hash соответствует succeeded write receipt и Artifact. Оригинальные `trigger.md`/`source.txt` не изменены. Результат-заглушка явно не называется выводом живой модели.

### Отрицательные случаи

Packaged: B041 без правила; включение/просмотр/реальный 30s lifecycle tick; сохранение черновика; отказ при публикации с последующим успешным повтором; exact duplicate save; выключенное правило; SIGKILL на input checkpoint; чужой проект и отвергнутый compact sender; просрочка согласия; отзыв source; stale context после восстановления source; недоступный маршрут без fallback; точная навигация Run без эффекта.

Core-only дополнительно: повторная delivery настоящего receipt, rollback receipt/claim, forged unrelated signal, конкурентные receipts одного busy Task, одно событие для двух разных правил/Tasks, два drain consumer, глобальная пауза новых работ, deadline после задержки claim на час, конфигурация меняется во время B041 review, stale Task revision/policy/epochs, lost Codex auth, event-origin recursion provenance. Эти проверки не выдаются за новый GUI.

### Читаемость S09 и история дефектов проверки

Добавлены перенос pre/строк/кнопок и ограничения intrinsic width только для нового event UI; общий narrow shell `min-width:280px` снят только на automation route. Кнопки сохраняют доступную вертикальную компоновку в узкой форме. Новые runtime изменения после этой сборки не делались.

`getMinimumSize()` фактически возвращает `[0,0]`. Первоначальная попытка использовать это как размер и Playwright screenshot при zoom не являлась доказательством native-минимума. Она сохранена как историческая ошибка harness. Финальная матрица явно задаёт outer bounds 960×640 и дополнительное более узкое окно 640×520; проверяет фактические bounds, zoom, viewport и native PNG dimensions. Снимки получены `BrowserWindow.capturePage`, без viewport/CSS injection. Каждый control прокручен в видимую область и hit-tested; проверена геометрия всей формы/элементов и Range каждого непробельного глифа параметров с учётом clipping предков. Висячие завершающие пробелы pre-wrap не считаются потерей текста.

Сохранённые `layout-red`/`layout-final` первоначально падали на геометрии висячего пробела. После исправления измерителя `layout-red-02` на предыдущем пакете тоже PASS: это **не** доказательство воспроизведения runtime-дефекта старого пакета. Приёмочное доказательство — новая сборка, фактические native PNG и строгие замеры; старый обрезанный PNG не переименован в PASS.

Визуально просмотрены новые PNG: обе кнопки целиком видимы, строки получателя и последствий переносятся; вертикальная прокрутка допустима. История показывает понятные русские состояния/причины.

Полезные PNG:
- `fixture-final/01-rule-configuration.png` — настройки и последствия;
- `fixture-final/02-created-history.png` / `05-version-history.png` — оба события;
- `fixture-final/03-exact-run.png` — точный Run;
- `fixture-final/04-document-denied.png` — отказ публикации;
- `fixture-final/06-disabled-skip.png` / `07-expired-skip.png` — причины пропуска;
- `fixture-final/08-large-text-form.png` / `09-final-history.png` — финальная форма/история;
- `layout-final-02/dark-640x520-1.5-save.png` и `dark-640x520-1.5-parameters.png` — узкое окно, 150%.

Исторические fixture-01 (shell allowlist), fixture-02 (поздняя clock injection), первый full suite (устаревшая read-only IPC fixture) сохранены как FAIL. Исправленная `eventStatus/eventHistory` fixture не включает mutation API в пассивный allowlist. `fixture-03`/`live-01` прошли на предыдущем пакете, но финальную сборку подтверждают только `fixture-final`/`live-final`.

## Воспроизведение

GUI-команды выполнять только после явной передачи слота, с новым каталогом результата и без обычного профиля:

```sh
E=/Users/apetrenko/VardoAI-QA-evidence/b058-PHHxW7
APP="$E/package-final/VardoAI-darwin-arm64/VardoAI.app"
node tests/b058-events-packaged.mjs "$APP" "$E/NEW-fixture" fixture
node tests/b058-events-packaged.mjs "$APP" "$E/NEW-live" live
node tests/b058-layout-packaged.mjs "$APP" "$E/fixture-final" "$E/NEW-layout"
VARDO_APP_PATH="$APP/Contents/MacOS/VardoAI" TMPDIR="$E" npm run smoke
```

Offline, без GUI и новых provider requests:

```sh
PYTHONDONTWRITEBYTECODE=1 python3 tests/b058-readback.py /Users/apetrenko/VardoAI-QA-evidence/b058-PHHxW7
PYTHONDONTWRITEBYTECODE=1 python3 tests/b058-readback-controls.py /Users/apetrenko/VardoAI-QA-evidence/b058-PHHxW7
node --test tests/b058-managed-events.test.mjs
QA05_EVIDENCE=/Users/apetrenko/VardoAI-QA-evidence/b034-qa05-update/PRIMARY-portable npm test
```

## Операторская приёмка и публикация

`APP.txt`, `ASAR.txt`, `GUI-FREE.txt`, `STATUS.md` находятся в E. Оператор привёл APP/ASAR к однострочному формату своего комплекта; первоначальные описательные версии сохранены как `hermes-APP-descriptive.txt` / `hermes-ASAR-descriptive.txt`. Их формат не заменять.

Оператор завершил приёмку на Mac и сохранил `B058-ACCEPTED.txt` на том же ASAR. Прочитаны `b058-events-verified.json`, `native-rule-review/report.json`, `b040-disk.json`, `b041-readback.json`, `b041-appkit/report.json`, `qa39-readback.json`, `qa40-readback.json`. Дополнительная сверка Hermes без нового GUI/AI — `hermes-operator-readback.json`: проверены SHA всех 12 файлов B040, 9 интерактивных и одного планового результата QA39, обоих результатов QA40, исходных capture reports и маркера приёмки.

B040: реальные подписочный Codex и LM Studio, 6 сравнительных условий, отказ/отзыв/отмена, два проекта; 12 файлов совпали с хешами/квитанциями. B041: 10 сценариев, 4 managed-версии; обычный оригинал не изменён; новый provider POST не возник. AppKit B041 дал успешную квитанцию `77825d23-7767-474c-a162-37ad9f22088f` для Run `b5039d09-060c-47c5-b832-b549053e8221`.

S09/AppKit: настоящие системные summary/decision sheets, «Все параметры…» и отдельное disclosure. Ввод Escape отправлен внутри процесса в наблюдаемое AppKit-окно; это **не физическое нажатие пользователя**. После отмены полные хеши правил/deliveries/attempts/Runs совпали, POST до/после — ноль. Положительное включение правила остаётся явно размеченным synthetic-consent B058 fixture/live доказательством.

QA39 сохраняет статус **VERIFIED_CAPTURE_NOT_FULL_QA39**, а не общий PASS: LM-срез содержит 9 интерактивных и отдельный плановый Run, 17 POST; подписочная parity проверена отдельно в B040. QA40 — live PASS: 2 Run, 4 POST, 2 вызова модуля; idle restart не изменил строки, активация модуля после перезапуска потребовала нового явного решения. Initial/final ASAR installed-copy совпали с кандидатом.

Обычная публикация разрешена только после этой приёмки: проверенный staged diff, commit/push в существующий private `origin/development`, затем точная сверка локального/remote SHA и `PUBLISHED.txt`. Полный precommit suite — 1429 PASS; оператор выполняет отдельный повтор на HEAD после коммита. IDEA.md, __pycache__, приватные профили, сырые журналы и PNG в репозиторий не включаются. B055 и исходная v0.9 не изменены.
