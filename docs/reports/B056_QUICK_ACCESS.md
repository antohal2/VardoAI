# B056 — S08/S18: системное сочетание Быстрого доступа

Дата: 6 декабря 2026 года. Статус: PASS_LOCAL. Оператор Codex завершил приёмку и записал `B056-ACCEPTED.txt` (2026-12-06T18:38+07:00) для candidate-05. Передача GUI без полного OS06 согласована оператором в `operator-after-os05.md` в рамках поручения пользователя. B040 не переоткрывается; B040/B041 сохранены в прежней области, B055 остаётся BLOCKED. Обычный файл — отдельная редакция; managed-документы — B041.

## Контракт и реализация

Основание — исходная v0.9 S08/S18/AC08 и корректировка `revision.md`, закреплённая в [ADR 008](../adr/008_QUICK_ACCESS_VERIFICATION.md). Уточнения рабочего решения, ревью, передачи GUI и реализации приёмки исходили от оператора Codex по поручению пользователя; они не приписываются пользователю как отдельные решения. Исходная спецификация не изменена. Перед добавлением B056 точный поиск ID дал 0 совпадений; база — `development@28a0a76f89a7851c21fb915f2b055c59c55aa059`.

- Default ⌘⇧Space; четыре стабильных ID в существующем SQLite preference `quickAccess.shortcut`. Нет миграции или записи default при чтении старого профиля.
- Клавиатурный inline-список, установленное/сохранённое значение, проверка, отмена и возврат default. Стандартные File/Edit/View/Window menus сохранены; tray открывает панель и настройки.
- Обычная неэксклюзивная регистрация кандидата не заменяет прежнюю. Только полученный main-процессом callback разрешает явное сохранение с точным token попытки. Проверочный callback не открывает панель.
- SQLite transaction/readback предшествует освобождению прежней собственной регистрации. Отмена/закрытие настроек/тайм-аут 45 секунд/ошибка сохранения сохраняют прежнее. Поздние callbacks старой регистрации инертны; quit освобождает только owned-регистрации.
- IPC проверяет точный sender/main frame, полный набор аргументов и токен. Renderer не может сообщить о доставке. Проверка/открытие не создают разрешение на AI, Run или чтение файла.
- Эксклюзивный Carbon исключён из продукта. Он используется только отдельным тестовым процессом для воспроизводимого подавления доставки кандидату. QA helpers и Node headers не нужны обычному запуску приложения.

Регистрация не доказывает отсутствие другого наблюдателя и не гарантирует доставку после restart. UI честно показывает «Установлено», предлагает проверку и предупреждает: если отреагировало другое приложение — отказаться. Это принятая граница AC08, не открытый blocker автоматического обнаружения всех конфликтов.

## Пакет и доказательства

Корень: `$HOME/VardoAI-QA-evidence/b056-avVD0I` (далее E). Пути в отчётах относительно E; профили, сырые трассы, файлы и скриншоты остаются вне репозитория.

Пакет: `E/package/candidate-05/VardoAI-darwin-arm64/VardoAI.app`.
ASAR SHA256: `13c2147b33ecd916babca281f12a26ca5207767a6683e251bd8d6e9ae81cbd0b`.

Принятый build input подписочного адаптера: `$HOME/VardoAI-QA-evidence/ui09-stage4/candidate-05/build-inputs/receipt.json`. `build-05.log` — сборка, codesign и packaged import closure PASS. `identity-final.json` — независимая сверка всех 297 файлов/симлинков candidate-04 и candidate-05: различий нет; codesign повторно PASS, все семь затронутых runtime source hashes совпадают с ASAR. `identity.json` и `operator-native-identity.json` дополнительно связывают проверенные исходники B041/Core и native helpers с пакетом. Идентичность пакетов не переименовывает прежний незавершённый harness в PASS. Исполняемые bytes заморожены; их изменение требует согласованного нового полного прогона.

| Проверка | Результат / источник |
|---|---|
| Полный QA05-enabled suite после переработки | `full-test-05.log`: свежий foreground npm test, 1394 PASS, 0 FAIL, 0 skipped; инструмент подтвердил canonical full verification |
| Controller, keyboard UI, строгий restart audit verifier | `quick-access-07.log`: 24 PASS, 0 FAIL/skipped |
| Packaged OS04 | `os-04/report.json`: FAIL на финальном сравнении журнала; 16 OS-шагов выполнены, включая tray/menu/default; непустое выделение не проверено |
| Packaged OS05 | `os-05/report.json`: FAIL / TIMEOUT tray-settings; положительные клавиши/conflict/rollback/restart и непустое выделение подтверждены, выбор пункта tray не доставлен |
| Свежие smoke и B052–054 на candidate-05 | `regressions-05.json`: все шесть PASS; smoke, B052 route/appearance/states, B053, B054; SHA до/после одинаков |
| Передача пакета и GUI | `APP.txt`, `ASAR.txt`, `GUI-FREE.txt` опубликованы по `operator-after-os05.md`; собственных процессов пакета больше нет |
| Независимая сверка сохранённых OS04/OS05 | `b056-independent.json`: VERIFIED_ACROSS_IDENTICAL_PACKAGES; `hermes-saved-trace-review.json`: STRICT_SAVED_TRACE_REVALIDATION_PASS, без нового OS-ввода/inference |
| Прямой правый клик | OS04: фактические tray.right-click, точный пункт и фокус настроек — PASS. OS05 и отдельный `tray-targeted/report.json`: правый клик не доставлен, исходные FAIL сохранены |
| Финальный физический выбор пункта | `B056-MANUAL-FINAL.txt`, `menu-manual/report.json`: пользователь физически выбрал «Настройки Быстрого доступа…»; observer подтвердил right-click, точный пункт, открытие/фокус настройки и POST/opens/native/helpers = 0, PASS на том же SHA |
| Обход через левый значок | `menu-fallback/report.json`: PASS на candidate-05; AXPress → tray.click → панель → «Основное окно» → «Настройки» → Tab до quickAccessChoice; четыре варианта, POST/opens/native/helpers = 0 |
| Операторские B040/B041/QA39/QA40 | Приняты на том же SHA в областях, указанных ниже; не расширяют функциональность B056 |
| Окончательная приёмка | `B056-ACCEPTED.txt`: PASS_LOCAL; разрешена фиксация принятого этапа в development и обычная публикация в существующий PRIVATE origin |

## Операторские регрессии на финальном SHA

- B040: реальные LM Studio и подписочный Codex, завершённые Runs/readbacks, 12 физических файлов с SHA-256 и квитанциями (`b040-disk.json`, `operator-parity/`); шесть сценариев parity, включая ожидаемые запреты. Подписочный адаптер не заменялся API. Исторический B040 остаётся PASS_LOCAL без переоткрытия.
- QA39: LM-срез — девять интерактивных поручений и одно плановое, 17 POST; `qa39-readback.json` имеет точный статус `VERIFIED_CAPTURE_NOT_FULL_QA39`, исходный capture — `PARTIAL_QA39_LM_SLICE_CAPTURED`. Offline readback и controls не выполняли новых запросов. Это не отдельный полный QA39 и не прогон Codex в этом capture: подписочная parity проверена отдельно в B040. Реальная почта и физический ввод человеком этим срезом не подтверждаются.
- QA40: `qa40-readback.json` — PASS, live, два модельных поручения, четыре POST, два вызова модуля; чистый профиль, сохранность строк при idle restart, сброс сеансовой активации модуля и новое явное одобрение. `qa40-controls.json` — отдельные проверки верификатора, не дополнительные inference.
- B041: `b041-readback.json` — PASS, десять случаев и четыре managed-версии; исходный обычный файл неизменен, `b041-independent.json` — SQLite integrity `ok`, связи версий/parent/receipt/Run проверены. `b041-verifier-controls.json` содержит шесть контрольных запусков: четыре отрицательные мутации отклонены и два положительных контроля прошли (не шесть отрицательных тестов). Синтетические ответы native в основном harness отделены от настоящих AppKit-решений в `b041-appkit/report.json`; там 0 POST. B041 принят только в согласованной managed-области, B055 остаётся BLOCKED.

Скриншоты `menu-fallback/panel.png`, `menu-fallback/settings.png` и `menu-manual/settings.png` просмотрены: видны соответствующие маршруту элементы, четыре сочетания и фокус списка. Их подтверждает фактический callback/readback, а не только изображение. OS04 доказал прямой пункт меню; OS05 и отдельный программный повтор его не доставили, первопричина недоставки не установлена. Последующее `B056-MANUAL-FINAL.txt` подтверждает физический выбор пункта пользователем («Выбрал пункт, открылись настройки»), независимый observer — PASS. Оговорка об отсутствии физического ввода для этого финального пункта устарела и снята; автоматические FAIL остаются историческими. Это дополнительное доказательство на неизменном пакете, не исправление кода.

## Что именно измеряет OS-harness

`tests/b056-verification-packaged.mjs` запускает отдельные synthetic profile/projects и настоящий конкурирующий Electron-процесс. До entry продукта устанавливаются пассивные наблюдатели регистрации/callback, IPC, native prompts, protected opens и helper/provider calls. SQLite открывается независимо read-only. Source hashes сравниваются с ASAR, подпись проверяется; hash пакета должен совпасть до/после.

Шаги: клавиша эксклюзивному конкуренту до запуска продукта; старый профиль без записи; клавиатурный выбор → положительная доставка → явное Save; реальный hotkey из другого активного окна с одним callback; освобождение старого; подавленный кандидат → настоящий тайм-аут; release/retry/cancel; совместная доставка двум процессам → отказ; ошибка SQLite после полученного ввода; schema/sender probes; restart; конфликт на сохранённой клавише; OS tray/menu fallback; проверка и сохранение default; повторный restart и quit.

Текст черновика: `Черновик 🧭 café é 漢字 — не отправлять`, без Unicode-нормализации. OS-05 уже подтвердил сохранение непустого диапазона `start=0, end=2, direction=forward` и фокус prompt после одного hotkey; скриншот `os-05/05-os-panel.png`. Настройки после доставки — `03-received-not-saved.png`, тайм-аут — `08-timeout.png`; эти реальные изображения просмотрены.

При каждом контролируемом restart допускаются только точные штатные `background:waiting_approval` / `RESTART_REVALIDATED_NO_GRANT`: тот же checkpoint/digest/Run и следующий seq, ровно одна запись для каждого существующего ожидающего checkpoint. Старые события и остальные бизнес-таблицы должны оставаться неизменными. Верификатор отдельно отклоняет новые Runs/policies, изменённый checkpoint, пропущенные/дублированные/чужие события. Это не фильтр всех событий данного типа и не бесконтрольный сброс baseline.

После передачи GUI выполнена отдельная read-only перепроверка сохранённых снимков OS04: default → первый restart → конфликт на старте → финальный default. Каждый из трёх переходов имеет ровно два допустимых события, прочие бизнес-таблицы и вся предыдущая история неизменны. По четырём сессиям OS04 opens/helpers/native/posts/dispatch равны нулю, все owned shortcuts освобождены. Непустое выделение подтверждено дополнительным OS05 на тождественных исполняемых bytes. Файл `hermes-saved-trace-review.json` фиксирует этот узкий offline PASS, не стирая причины исходных FAIL и не заменяя B056-ACCEPTED.

## Реальные и управляемые события

- Реальные OS registrations, отдельный процесс-конкурент, callbacks, SQLite transaction/readback, restart/quit и focus/visibility наблюдаются в настоящей `.app`.
- Операторские CGEvent и AX — системно доставленный синтетический ввод, не физическая клавиатура. `posted:true`/AXPress сами по себе не считаются результатом; нужен callback и фактический фокус. Tray overflow на этом Mac потребовал поиска AXMenuBarItem конкретного PID; одних Electron bounds недостаточно.
- Playwright выбирает сочетание, вводит synthetic draft, нажимает Save/Cancel и проверяет UI/IPC. Эти действия не названы физическими.
- Только финальный выбор пункта меню в `B056-MANUAL-FINAL.txt` атрибутируется физическому действию пользователя с независимым observer/readback. Это не превращает предыдущие CGEvent/AX, Playwright или AppKit-автоматизацию в ручной ввод.
- Seeded pending checkpoints, SQLite failure trigger и explicit register=false — управляемые fixtures. Native unexpected dialogs отклоняются harness; нулевой счётчик показывает, что в проверенном интервале их не было, а не что тест нажимал настоящий диалог согласия.
- B056 OS-прогон и menu fallback не выполняют live inference. Завершённые B040/QA39/QA40 и B041 GUI/SQLite/AppKit — отдельные операторские проверки того же SHA, а не эффекты открытия панели или смены сочетания.

## История неуспешных попыток

`managed-01/02`, `live-conflict-03` исходили из неверного критерия «register=true означает отсутствие конкурента» и сохранены как FAIL. Эксклюзивный product backend отвергнут и сохранён в `rejected-native/`. Старые harness attempts — `pre-revision-harness/`, не текущая команда приёмки.

`os-04` выполнил OS-шаги, включая прямой правый клик и пункт настроек, но завершился FAIL на сравнении всего журнала без учёта штатной restart revalidation; также не доказывал непустое выделение (`38..38`). Оба недостатка исправлены в новом harness, старый отчёт не переписан. OS05 подтвердил диапазон 0..2 и точную revalidation первых restart, но завершился TIMEOUT tray-settings: нужный callback правого клика не наблюдался. Отправка клика не считается доставкой. Оператор Codex согласовал передачу без полного OS06 и независимо сверил сохранённые таблицы/события. Отдельный `tray-targeted` также FAIL / TIMEOUT actual menu selection, без right-click callback; `menu-fallback` и финальный физический `menu-manual` отдельно PASS. Окончательная приёмка учитывает эти отдельные доказательства, а не заменяет исходные FAIL новым общим OS PASS.

`full-test-02`, `regressions-04` — исторические результаты, не замена свежим финальным проверкам. Прежние B052–054 locator failures сохранены; тестовые маршруты обновлены к видимой оболочке без изменения требований effect/readback.

## Воспроизведение

Из корня репозитория на целевом Mac, последовательно и без чужого GUI-слота:

```sh
QA05_EVIDENCE="$HOME/VardoAI-QA-evidence/b034-qa05-update/PRIMARY-portable" TMPDIR="$HOME/.hermes/cache/scratch" npm run test
node --test tests/quick-access.test.mjs tests/quick-access-ui.test.mjs tests/b056-audit.test.mjs
VARDO_CODEX_BUILD="$HOME/VardoAI-QA-evidence/ui09-stage4/candidate-05/build-inputs/receipt.json" npm run package -- --out /absolute/fresh-package-output
node tests/b056-verification-packaged.mjs /absolute/VardoAI.app /absolute/fresh-evidence-dir --os
```

Последняя команда требует оператора OS-input по `E/OS-PROTOCOL.md`. Она не вызывает callbacks вместо OS-ввода. Native competitor собирается только тестом; при отсутствии CLT/Node headers этот тест явно не выполнен, обычный продукт не меняется. Регрессионный driver — `E/regressions-05.py`, все GUI-проверки последовательны.

Обычная установленная VardoAI не завершалась для теста; личный профиль, системные настройки, исходная v0.9, IDEA.md и __pycache__ сохранены. APP/ASAR/GUI-FREE переданы после шести успешных регрессий на candidate-05 по согласованию с оператором Codex. Финальная приёмка получена до commit/push. Фиксируются только относящиеся к этапу исходники, тесты и обезличенные документы; сырые скриншоты, профили, БД и evidence не публикуются.

Подтверждение публикации — внешний `E/PUBLISHED.txt`, создаваемый только после обычного push и равенства local HEAD / origin development / GitHub API SHA. `E/verify-publication.py` проверяет private visibility, происхождение от базового commit, запрет посторонних файлов, неизменность B040/B041/B055 и исходной v0.9, соответствие исходников принятому пакету. Проверка публикации не запускает GUI и не пересобирает замороженный пакет.
