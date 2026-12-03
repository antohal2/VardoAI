# ОТЧЁТ HERMES ДЛЯ ПРОВЕРКИ CODEX — VARDOAI

## 1. Итог

**Ограниченный B049-сценарий защищённого локального MCP подтверждён на неизменной `.app`.** Приложение импортировало отдельную тестовую credential через штатный Host Secret Broker с реальным macOS `safeStorage`. LM Studio предложила `mcp_selected_echo`, Core разрешил точный вызов `echo`, изолированный сервер вернул результат, а приложение сохранило два Markdown с подтверждёнными квитанциями. При deny, отзыве во время подтверждения и отказе backend сервер не получил `tools/call`. Неверная credential дошла до сервера, получила HTTP `401` и не дала успешного эффекта. Полный B049, Codex execution gate и MVP не закрыты.

## 2. Версии и состояние

- 3 декабря 2026 года, Asia/Novosibirsk (UTC+07:00); macOS `27.2.1` (`26B131`), `arm64`. Репозиторий `/Users/apetrenko/dev/VardoAI`, ветка `development`.
- Исходный HEAD `69d9a4be978e86fe4e72a79fc081685255e33555`. Итоговый HEAD `38200cda8d6088650e42524c7d0814a82c0d3fa0` — локальный коммит **только** двух скриптов температурного эксперимента и его отчёта. Предварительный план, `attempts.jsonl`, исходные `results.json` и `run.log` с первоначальными FAIL, а также исправленный `readback.json` не переписаны. Их хеши зафиксированы и перепроверены по `/Users/apetrenko/dev/VardoAI/dist/b045-temperature-20261203-VRbpDb/retained-evidence.sha256`.
- `IDEA.md` остался неотслеживаемым и не включён. B049 изменения оставлены в рабочем дереве: три тестовых файла, оба backlog и этот отчёт. Runtime не изменён и не пересобирался. Ничего не опубликовано. `temperature=0` и критерий завершённости сохранены.
- VardoAI `0.1.0`, Electron `45.6.0`, packaged Node `24.23.0`, SQLite `3.54.1`; тестовый Node `26.3.1`. LM Studio `0.4.26+4`, точная модель `qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive`.

## 3. Выполненные изменения

| Пакет / трассировка | Что сделано |
|---|---|
| B018/B049 · FR-10/13/33 · QA-13/14/26 | Расширены `tests/protected-mcp-model-packaged.mjs` и `tests/protected-mcp-fixture.mjs`: отдельные наблюдения за доверием, discovery, разрешением действия, сменой ожидаемого Bearer на сервере и единичным отказом `decryptStringAsync`. Реальные модель и HTTP transport не подменены. |
| B009/B049 · FR-12/28/29 · QA-06/07/13/26/35 | Новый `tests/b049-protected-live-readback.mjs` независимо сопоставляет HTTP-байты, model call ID, точные аргументы, MCP operation/receipt, SQLite и Markdown. Backlog указывает на свежий отчёт; B049 остаётся `IN_PROGRESS`. |

## 4. Проверенная сборка и запуск

- `.app`: `/Users/apetrenko/dev/VardoAI/dist/b045-sdk-20261203-TbuHFc/VardoAI-darwin-arm64/VardoAI.app`
- `E` — `/Users/apetrenko/dev/VardoAI/dist/b049-protected-20261203-hbmCY2`; ниже `E/…` обозначает файл внутри этого каталога.
- SHA-256 `app.asar`: `fb678915b264bcb65b96309db1c2f47bcea6b0eef71569fe492df7e89d30a2d3`; SHA-256 бинарника: `0046ac317a3ef08df2a6175742e850194d411e14dafa2e7f4d98a5cc0e683f3f`. CDHash `77dd386914be87a53252a688f3ce5d05fd41ebc3`; `codesign --verify --deep --strict` прошёл, подпись ad-hoc. Developer ID и нотарификация не проверялись. Source runtime — `e78e46ebf365ead58477ff023c728cec7bd06d51`.

```sh
cd /Users/apetrenko/dev/VardoAI
export TMPDIR="$HOME/.hermes/cache/scratch"
a="$PWD/dist/b045-sdk-20261203-TbuHFc/VardoAI-darwin-arm64/VardoAI.app"
e=$(mktemp -d "$TMPDIR/vardo-b049-repro-XXXXXX")
node tests/protected-mcp-model-packaged.mjs "$a" "$e/live.json"
node tests/b049-protected-live-readback.mjs "$e/live.json" "$e/readback.json"
```

Сначала включить LM Studio на `127.0.0.1:1234` и загрузить указанную модель. Harness создаёт отдельный профиль, одноразовую credential и сервер `127.0.0.1` на случайном порту. Синтетическое имя Keychain задаётся до `app.ready`; ответы picker и диалогов подставляются. Сервер, credential backend в положительных кейсах, IPC, модель, SQLite и файловые эффекты реальные. Протокол MCP `2025-11-25`, HTTP JSON и статический Bearer только для разрешённого loopback.

## 5. Проверки и доказательства

| Сценарий/QA | live/mock/desktop | Ожидалось | Наблюдалось | Статус | Evidence |
|---|---|---|---|---|---|
| Импорт, trust и discovery · QA-13/26 | desktop + native backend + реальный fixture transport | Импорт не разрешает соединение; доверие не разрешает инструмент | Async backend `READY`, штатное шифрование вернуло Buffer. Отказ trust — 0 HTTP. Затем 3 аутентифицированных discovery-запроса (`initialize`, `notifications/initialized`, `tools/list`), 0 вызовов инструмента на этом этапе. | PASS | `E/live.json`, `E/readback.json` |
| Allow и точный ask · QA-06/13/22 | live LM + desktop + реальный fixture transport | Разрешённый `echo` возвращает значение, Core сохраняет receipt и Markdown | 2 реально принятых `tools/call`, 2 завершённых model loop; `stop` без дальнейшего каталога tools, 2 файла. При allow не было дополнительного диалога MCP; при ask — один. | PASS | `E/live.json`, `E/readback.json`, `E/snapshots/` |
| Ask отказ, policy deny, revoke · QA-06/07/20 | live LM + desktop; ответы диалогов подставлены | После запрета не отправлять `tools/call` | Во всех трёх случаях 0 доставок и 0 файлов. При credential revoke диалог был удержан; поздний положительный ответ принят самим harness, но действие отменено. | PASS | `E/live.json`, `E/readback.json` |
| Неверная credential · QA-13/35 | live LM + desktop + ротация ожидаемого значения на fixture сервере | Неверный Bearer не даёт успешного эффекта | Один реальный `tools/call`, получен `401`, fixture не исполнил echo. Core консервативно сохранил `unknown`/`EFFECT_UNKNOWN`; успеха, Markdown и повторного вызова нет. | PASS для отрицательной проверки | `E/live.json`, `E/readback.json` |
| Credential backend недоступен · QA-13/26 | live LM + desktop; fault в `decryptStringAsync` | Fail closed до сокета, без plaintext fallback | Один синтетический `TEMPORARILY_UNAVAILABLE` прошёл через реальный broker, Run `MCP_SECRET_BACKEND_UNAVAILABLE`. В SQLite есть dispatch intent, затем `cancelled_before_dispatch`. Сервер получил 0 запросов в этом кейсе; 0 успешных квитанций/файлов и 0 вызовов sync fallback. | PASS для scoped fault | `E/live.json`, `E/readback.json` |
| Утечки credential и очистка · QA-26 | desktop + проверки снимков и байтов | Не попасть в UI, model wire, хранилище, логи и evidence | Проверены UI/IPC state, диалоги, запросы и ответы модели, process output, SQLite, файлы профиля и проекта и сериализованный evidence. Bearer и его заголовок не записывались сервером. Временный вход удалён; отдельная запись Keychain удалена, readback `ABSENT_VERIFIED`. | PASS в наблюдаемой области | `E/live.json`, `E/snapshots/manifest.json` |
| Регрессии · QA-40 | source tests + desktop | Пакет неизменен и запускается | `npm test` **448/448**, packaged smoke и сверка подписи/хешей прошли. Независимый verifier не отправлял новых запросов. | PASS | `E/npm-test.log`, `E/smoke.log`, `E/readback.json` |

Всего **9 кейсов**, из них 7 model Run, 9 живых HTTP-запросов к LM Studio, 3 доставленных `tools/call` (2 успешных, 1 отклонён `401`), 2 Markdown. SHA-256 `E/live.json`: `6944a1374635fb735c912daf0c9968fc0e9223040dd58cf2519726125cae36dd`. Основной Run `54286ca9-107e-42f4-be08-c546a7e0cd1e`, MCP operation `d2118271-e808-43c7-8670-f5579ce18a35`, write receipt `11343322-f7cd-495a-9b23-37649d29f254`. Реальный ответ сервера `INTERACTIVE_PROTECTED_ECHO` проверен в tool message и в полном финальном ответе/Markdown. SHA-256 файла `1a7693632d209ff2904fea6348ddfdf7264d1daadeddf964524165889776c716`; долговечная копия `E/snapshots/source-result-54286ca9-107e-42f4-be08-c546a7e0cd1e.md`, рядом второй Markdown, исходник и SQLite.

## 6. Разрешения, отмена и восстановление

Разделены четыре границы: **импорт/шифрование credential → trust соединения → authenticated discovery → конкретное действие и разрешение Core**. Разрешение записи Markdown независимо от успешного echo. Модель не получала credential и не выбирала URL, протокол или заголовок; она задавала только точный аргумент `text`. Выбранный синтетический `source.txt` входил в разрешённый контекст, но не содержал секрета.

Deny: `02e9445a-d2df-48f4-bdad-36ca3afa96b9`; credential revoke: `8a50cded-b880-4989-a956-e604632499e4`; отказ backend: `21b8f46e-aaeb-4ee9-b8a8-43be0d7cc3d1`; неверный Bearer: `4d57f999-c44c-4b4f-be34-3434d0c25e62`. **`dispatched` в журнале — намерение, не доказательство отправки.** Сервер и последующая квитанция подтверждают разницу. Для `401` известен нулевой эффект на конкретной fixture; приложение не обещает этого для произвольного сервера. Неизвестный исход не повторялся. Restart/crash для этих MCP Run не проверялся; вывод о восстановлении не делается.

## 7. Оставшиеся ограничения

- **FAIL диагностики:** первичные проверки offline verifier ошибочно предполагали, что выбранный синтетический источник не входит в контекст и что `files_read` отсутствует в первом model catalogue. По исходному wire источник был разрешён, а каталог содержал ровно `files_read` и `mcp_selected_echo`; вызван только второй. Сверка исправлена на тех же байтах, без новой inference. Live harness прошёл; исходный `live.json` сохранён.
- **PARTIAL:** B049 — один локальный JSON/HTTP Bearer echo; авария backend смоделирована во время расшифровки, не физическим отключением Keychain. Проверки отсутствия утечек ограничены наблюдаемыми поверхностями и не являются проверкой памяти процесса или OS sandbox. B045/B046 целиком не закрыты, исторический `length` остаётся известным ограничением.
- **BLOCKED:** B003 и зависимые задачи. `./scripts/vardo-codex status`: CLI `0.173.0`, `ALREADY_AUTHENTICATED`, execution `BLOCKED`, подписочный turn не запускался (`E/codex-gate.json`). **Полный MVP/B040 не принят.**
- **NOT_RUN:** remote HTTPS, OAuth и обновление токенов, Mail MCP, остальные серверы/транспорты, ручные ответы нативных диалогов, restart/crash с MCP и физический отказ Keychain. Нужны отдельные проверки на явно согласованных интеграциях; из loopback результат не переносится.

## 8. Следующая итерация

Ближайший независимый шаг MVP — **B050: успешная установка совместимого пакета из GitHub по закреплённому commit**. Критерий: проверены provenance и digest, установка остаётся отключённой до отдельной активации, свёрнутый/перенаправленный/повреждённый или несовместимый пакет не меняет registry, а разрешённое действие и restart подтверждены на одной `.app`. Нужен пригодный разрешённый immutable fixture; публикация или предоставление доступов не подразумеваются. Пока fixture выбирается, действий пользователя не требуется. Внешняя матрица B049 и Codex gate остаются отдельными задачами.

## 9. Где сохранён отчёт

`/Users/apetrenko/dev/VardoAI/docs/reports/HERMES_CODEX_B049_PROTECTED_2026-12-03_hbmCY2.md`
