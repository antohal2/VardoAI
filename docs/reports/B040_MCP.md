# B040 / B049 — защищённый MCP на неизменной final-120

5 декабря 2026, macOS, UTC+07. **PASS ограниченного static-Bearer loopback-сценария; полный B049 — PARTIAL, итоговый B040/MVP не принят.** Реальные LM Studio → packaged Core → официальный SDK server → результат → Markdown/receipt проверены. Отказ ask и отзыв credential при удержанном согласии дали ноль доставок инструмента. OAuth не реализован и этим прогоном не заменён.

## 1. Требования: нужен ли OAuth

Проверены не только последние отчёты, но и исходная документация из `d3d79b3`, первое появление B049 в `3a939c6`, текущие U20/DoD и ADR 006. Машиночитаемая сверка: `~/VardoAI-QA-evidence/b040-ui09/mcp/contract-reconciliation.json`.

| Источник | Что действительно требует / разрешает |
|---|---|
| `docs/00_DECISIONS.md`, U20 | MCP входит в MVP, инструменты проходят общие выполнение/права; Mail MCP — кандидат совместимости. OAuth и обязательная работа с настоящей почтой отдельно пользователем здесь не выбраны. Технологические предложения не являются отдельным выбором пользователя. |
| Исходный `docs/04_EXTENSIONS.md` §7 (`d3d79b3`), сохранённый и в текущем документе | stdio и Streamable HTTP, проверенный SDK/revisions, host secret service; **«Поддержка OAuth проверяется на официальном SDK»** уже присутствует до bounded-реализации. Это не новое требование, добавленное данным отчётом. |
| B049 DoD, первое появление и текущая версия | «Подтвердить предусмотренную документацией матрицу подключений, авторизацию защищённого HTTP, отзыв и реальный вызов; не логировать секреты». DoD не изменился. Он отсылает к матрице документации, а не только к одному локальному echo. |
| ADR 006, B049 amendment | Допускает ограниченный manually provisioned Bearer, но прямо оставляет OAuth/discovery/refresh, remote HTTPS и более широкую совместимость открытыми. Не является пользовательским одобрением удаления этих целей. |
| Официальная спецификация выбранной revision `2025-11-25`, Authorization | Авторизация не обязательна для любого MCP; при HTTP-авторизации спецификация описывает OAuth-механизм и рекомендует соответствие ему. Статический Bearer сам по себе не доказывает соответствие этому механизму. |

**Вывод:** OAuth не является обязательным условием каждого подключения и не нужен для честного PASS этого отдельно названного static-Bearer теста. Но **для закрытия всего действующего B049 нельзя вычеркнуть документированную проверку OAuth/SDK без явного изменения принятой базовой линии**. Нынешний положительный результат не закрывает этот пробел. Официальный SDK в этом прогоне работает **на стороне сервера**; клиент приложения остаётся собственным bounded-клиентом, не новым SDK OAuth client.

Историческая фраза ADR 006 о безусловном подтверждении каждого вызова также не описывает всю нынешнюю B051-политику: текущий Core учитывает allow/ask/deny. Здесь `mcp_call=ask` задан явно; результат не распространяется на непроверенные комбинации правил. ADR, критерии, backlog и `FINAL.txt` не редактировались.

## 2. Проверенная идентичность

- HEAD при начале: `909d66b`; runtime не изменён и не пересобирался. Никаких commit/push, Rust, установки пакетов или изменений OS/account settings.
- Приложение: `~/VardoAI-QA-evidence/ui09-stage2/final-120/VardoAI-darwin-arm64/VardoAI.app`.
- `app.asar` до/после: **`cbea2799457172ff0c91806fa313781a657aae907f4c19d3f38af73adc0e86c1`**. Бинарник также совпал; точный hash и ASAR-модули записаны в evidence. `codesign --verify --deep --strict` прошёл до и после. Подпись ad-hoc, не Developer ID/notarization.
- Electron `45.6.0`; установленный `@modelcontextprotocol/sdk` **1.32.1** из `../mail-mcp/node_modules`, без изменения его файлов. Версия/хеши transport/server/package записаны. Метаданные официального npm registry совпали с version/integrity исходного `mail-mcp/package-lock.json`.
- Сервер: собственный безвредный `b040-protected-official-sdk-synthetic/1.0.0`, настоящий `McpServer` + `StreamableHTTPServerTransport`, JSON/HTTP на случайном numeric IPv4 loopback, negotiated `2025-11-25`.
- LM: настоящий `http://127.0.0.1:1234`, `qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive`, `temperature=0`. В основном прогоне три видимых Send, четыре completion POST, один полный положительный цикл с финальным `stop`. Отдельный отрицательный timing-прогон добавил один Send/POST и ноль доставок. Ответы inference/transport не подставлялись.
- Только синтетический проект/профиль, публичный `source.txt`, случайная ephemeral credential. Ни Mail.app, ни FakeMail, ни пользовательские письма/токены/обычные профили не открывались. Ответы native picker/consent и faults синтетические, реальная криптография — нет.

## 3. Изоляция secret service

Перед секретными операциями unchanged executable остановлен через loopback Node inspector на entry; случайное имя `VardoAI Protected Diagnostic Synthetic …` задано **до app readiness**, затем проверено после запуска. Простое post-ready `setName` не используется как доказательство изоляции.

`00-secret-readiness.json` отдельно подтвердил настоящий async encrypt/decrypt roundtrip на final-120. В основном прогоне реальный host import через приватный файл `0600` создал запись только своего синтетического namespace; metadata-only lookup подтвердил её существование. Реальные `encryptStringAsync`/`decryptStringAsync` наблюдались без записи аргументов и plaintext. Sync fallback: **0**. После закрытия удалена только точная синтетическая Keychain-запись; lookup вернул **44 / ABSENT_VERIFIED**. Временный plaintext input удалён. Изоляция была доступна, поэтому не подменялась in-memory crypto.

## 4. Свежая матрица

`E = ~/VardoAI-QA-evidence/b040-ui09/mcp/attempt-02/`. Основные доказательства: `evidence.json`, `vardo.sqlite`, `allow-artifact.md`, шесть screenshot состояний, `executed-harness/`, `readback-final.json`. Сохранены **шесть разных сценариев**, не шесть успешных действий.

| Проверка | Реальный итог | Run / receipt |
|---|---|---|
| Импорт → отдельный отказ доверия → authenticated discovery | Импорт не отправил HTTP. Trust denied — 0 HTTP. Затем `initialize`, `notifications/initialized`, `tools/list` аутентифицированы, 0 вызовов инструмента. | `imported`, `trustDenied`, `discoveryRequests` в evidence |
| LM, ask отказ | Во время удержания 0 HTTP/доставок; после ответа — 0 `tools/call`, `Отклонено`, без ModelToolResult/Markdown. | `17e183b7-b201-467c-a3bd-158fb4e00abc`; `prepared → cancelled_before_dispatch` |
| LM, ask разрешение | Во время удержания 0 HTTP/доставок; после ответа ровно 1 действительный echo. Structured/text output совпал с ModelToolResult, provider tool-result и receipt-backed UI. Следующая inference завершилась `stop`, файл прочитан независимо. | `f36d1054-99e9-4b72-bf63-3c9c4ce8f741`; operation `9baa20c6-caa0-454e-89b6-42eae9738f32`; `prepared → dispatched → succeeded` |
| Отказ async decrypt | Синтетический `isTemporarilyUnavailable` прошёл через реальный host broker. **0 HTTP/доставок**, `MCP_SECRET_BACKEND_UNAVAILABLE`. Это не физическое отключение Keychain. | `49b756be-cb8a-4307-8d50-af501e0c482f`; dispatch intent, затем `cancelled_before_dispatch` |
| Неверный Bearer | Сервер изменил ожидаемую credential: 1 реальный RPC request с HTTP 401, **0 доставок в handler**, 0 успеха/артефактов. | `0715b6d7-bf45-4284-83df-b6cef8b74c36`; `unknown / EFFECT_UNKNOWN`, не повторялся |
| Отражённая credential в ответе | Handler единожды вернул синтетическую credential; Core-клиент отклонил ответ. Нет ModelToolResult, успешной MCP receipt, файла или секрета в проверенных UI/journal surfaces. Секретный ответ сознательно не записан в evidence. | `d9d25f37-f5e9-42e8-a9b4-06d8f0ca5026`; `unknown / EFFECT_UNKNOWN`, не повторялся |
| LM, credential revoke при удержанном ask | До и после отзыва **0 HTTP/доставок**, Run остановлен, каталог пуст; повторное соединение с тем же ref даёт `MCP_CREDENTIAL_DENIED`. См. ограничение observer ниже для временного порядка позднего ответа. | `c6ca48af-3b6f-4d0e-a832-8cdc97a3c12f`; `prepared → cancelled_before_dispatch` |

Последние три fault-сценария до revoke выполнены через настоящий host/Core IPC **без inference**, не выдаются за три дополнительных модельных цикла. Всего 3 `tools/call` request: 1 обычный успешный, 1 HTTP 401 без handler delivery, 1 handler delivery с запрещённым отражённым ответом. Таким образом **2 handler deliveries ≠ 2 успешных действия**. У двух post-dispatch отказов приложение сохранило unknown; повторов не было. `dispatched` в SQLite сам по себе не засчитан доставкой.

Нативный review прошёл 13 отдельных first-disclosure → полные параметры в packaged details UI → видимая кнопка «Вернуться к решению» → second-decision циклов. У каждой новой заявки собственная идентичность, включая одинаковый текст; индекс 1 первого sheet не засчитан согласием. Native answers автоматизированы, физическая клавиатура/VoiceOver этим не проверялись. На время отдельной пользовательской VoiceOver-проверки GUI-пуски были остановлены и возобновлены только после сообщения об освобождении GUI.

## 5. Независимый readback и отсутствие утечек

`tests/b040-protected-mcp-readback.mjs` provider-free открыл сохранённую закрытую SQLite, проверил `quick_check=ok`, полные runs/events, action digest, project/run/operation/catalogue/configuration bindings, точные model arguments/call ID, raw body SHA/Base64, response SHA/finish reason, MCP receipts, ModelToolResult и файл. Два запуска конечного verifier дали byte-identical JSON, **0 новых provider requests**. Проверены и сохранённая копия файла, и оригинальные байты/identity на диске.

- Write receipt: `66206be8-a9ec-40f1-83c0-fdcdb1beb0cb`.
- Markdown SHA-256: **`c3c8aef698baabdbd5403fe133bea3394e2363db0041510917613c7369c273e2`**.
- `evidence.json` SHA-256: `9f6c7ef9cebe408ea71ab4b155aa1b545e4ad4d19caaae3ad67b30aee9af9138`.
- `readback-final.json` SHA-256: `fc101c94ab95691d01fad61c41c49e8a1c14dbb9b1de5fc80e2ec537bb308efe`.

До уничтожения canary scanner проверил 62 поверхности/файла: сериализованные UI/state/details, реальные provider requests **и responses**, durable runs/events, raw SQLite/profile/project bytes и process output. В UTF-8/UTF-16LE/Base64/hex найдено **0** совпадений; значение и Authorization header не выводились и не сохранялись. Scanner attestation сохранена; повторить сравнение с уже уничтоженным canary offline невозможно. Это bounded surface scan, не доказательство отсутствия секрета в памяти процесса, screenshots после OCR или OS sandbox. Для отражённого ответа отдельно доказано подавление host-result/journal; поскольку этот fault шёл без inference, он не объявляется самостоятельным live model-continuation тестом.

Выбранный публичный synthetic source был разрешён независимо: preflight/freshness-чтения действительно происходили. Нулевые MCP доставки при deny/revoke не означают нулевые source reads или нулевой исходный provider POST.

## 6. Первые отказы и локальные исправления harness

Все первые результаты сохранены; inference/успешный инструмент не переигрывались ради чистого лога. Старые `protected-mcp-packaged.mjs` / `protected-mcp-model-packaged.mjs` проверены по исходникам, но не запущены вслепую: первый пишет исторический report path, второй использует прежний setup без обязательной явной dialog binding и не различает disclosure/decision sheets. Их положительные старые результаты не отвергнуты, но старые scripts не выданы за пригодную final-120 приёмку. Новый runner использует настоящий Settings flow, выбранный host dialog и свежую inspection каждой заявки; исходные harness-файлы не изменены.

1. `attempt-01/` / `attempt-01.log`: старое предположение о видимости `#choose` остановило harness до проекта/credential/inference. В final UI кнопка внутри Settings. Исправлен путь harness через реальную кнопку Settings; первый профиль и evidence сохранены.
2. Offline `readback-01.log`: verifier предполагал `runs.project`, фактическая схема имеет `runs.folder`. Исправлен reader на тех же байтах, без inference.
3. `readback-02.log`: observer перезаписывал уже разрешённый `answer` при позднем cleanup abort. Поэтому **поле native answer в исходной capture ненадёжно**. Решения deny/allow/revoke подтверждаются реальными Core outcomes и серверными доставками, а не этим полем. Точный временной порядок позднего affirmative после revoke не принят как доказанный **этой исходной capture**; его отдельно закрывает новый отрицательный прогон ниже. Исполненный до правки harness сохранён в `executed-harness/`.
4. Для observer добавлен отдельный `heldNativeAnswer`: первое settlement неизменно, поздние ответы записываются отдельно, cleanup abort не превращает позволение в отказ. Две регрессии сначала дали **2 FAIL** (`04-observer-red.log`), после исправления **2 PASS** (`05-observer-green.log`); те же тесты прошли в Node mode точного packaged Electron (`07-packaged-observer-control.log`). Полный live workflow после этой logging-only правки намеренно не повторялся; она не задним числом чинит исходную capture.
5. `06-final-full-tests.log`: mutation-тест обнаружил недостаточную проверку явного delivery-count в verifier (изменённые согласованные счётчики могли скрыть denied delivery). Добавлены независимые ожидаемые per-case и aggregate counts. Сохранён красный полный прогон; конечные mutation-тесты отклоняют corruption, denied delivery, missing receipt/isolation, invalid finish и reuse review ID.

Product/runtime fixes не понадобились по наблюдаемому protected пути; изменены только новые test/evidence utilities и данный отчёт. Совместимость OAuth/remote не имитировалась.

**Свежая проверка исправленного observer, без повтора успешного инструмента:** `attempt-03-revoke-only/` запущен с явным `--revoke-only`, на новом профиле/namespace той же final-120. Run **`a185e1aa-f5f3-484d-9faa-2fb1bd017d36`** дошёл через реальную LM до удержанного exact ask. По одному main-process monotonic clock отзыв завершён на `14253.041958 ms`, положительный ответ попытались дать на `14254.122625 ms`, его первое settlement — `14254.155583 ms`; `answer=1` сохранился после cleanup abort. Несмотря на этот действительный поздний affirmative, Core сохранил `Остановлено / prepared → cancelled_before_dispatch`, **0 tools/call, 0 handler deliveries, 0 ModelToolResult/артефактов**; ref не переподключается. Это подтверждает именно revoke-before-late-affirmative, не только таймаут/отказ native answer. Crypto/Keychain опять настоящие, отдельная запись удалена с absent readback, 61 scanned surface, 0 canary matches. Два offline verifier запуска дали byte-identical `readback.json` / `readback-repeat.json`, `PASS_REVOKE_BEFORE_LATE_AFFIRMATIVE`, 0 новых provider requests. Дополнительные mutation-тесты отклоняют инвертированный временной порядок, скрытую доставку и перезаписанный ответ. Старый неполный native log не переписан и не объявлен исправленным задним числом.

## 7. Выполненные регрессии и воспроизведение

- Фокус MCP/auth/credentials/runtime: **29 passed, 0 failed, 0 skipped**, `01-focused-tests.log`.
- Первый полный source suite: 747 discovered, 724 passed, 0 failed, 23 skipped (`02-full-tests.log`).
- Полный suite после первого исправления verifier: 756 discovered, 733 passed, 0 failed, 23 skipped (`08-final-full-tests-green.log`). **Конечный полный suite, включая отдельный late-revoke readback: 760 discovered, 737 passed, 0 failed, 23 skipped**, `09-final-with-revoke-tests.log`. Skips не объявляются PASS.
- `npm run smoke` на явно указанной final-120: PASS; окно/панель/повторный запуск, без Keychain opt-in и без model inference, `03-packaged-smoke.log`.
- Подпись/ASAR/executable invariance подтверждены после прогона; owned app PID завершился. Окна этого lane закрыты.

```sh
cd /Users/apetrenko/dev/VardoAI
export TMPDIR="$HOME/.hermes/cache/scratch"
a="$HOME/VardoAI-QA-evidence/ui09-stage2/final-120/VardoAI-darwin-arm64/VardoAI.app"
# Создаёт NEW, ранее не существующий каталог. Только при свободном GUI.
node tests/b040-protected-mcp-packaged.mjs "$a" "$HOME/VardoAI-QA-evidence/b040-ui09/mcp/fresh-run"
# Только новый отрицательный timing-тест; не повторяет успешный echo.
node tests/b040-protected-mcp-packaged.mjs "$a" "$HOME/VardoAI-QA-evidence/b040-ui09/mcp/fresh-revoke" --revoke-only
# Offline: не запускает приложение и не отправляет provider requests.
node tests/b040-protected-mcp-readback.mjs \
  "$HOME/VardoAI-QA-evidence/b040-ui09/mcp/attempt-02/evidence.json" \
  "$TMPDIR/b040-mcp-new-readback.json"
B040_MCP_EVIDENCE="$HOME/VardoAI-QA-evidence/b040-ui09/mcp/attempt-02/evidence.json" npm test
VARDO_APP_PATH="$a/Contents/MacOS/VardoAI" npm run smoke
```

LM endpoint/указанная модель должны быть доступны; SDK/zod берутся из уже существующего `mail-mcp/node_modules`, ничего не устанавливается. Новый runner включает исправление observer; сохранённая `executed-harness/` — точная версия настоящего прогона до logging-only правки.

## 8. Остаток полного gate и первоисточники

**B049 остаётся PARTIAL:** OAuth client/discovery/refresh и предназначенные ему SDK/security boundaries не реализованы/не приняты; remote HTTPS и прочая заявленная матрица не закрыты. Этот прогон не проверял Mail, Codex, современные revisions, новую MCP restart/crash lane или физический отказ Keychain. Исторические `B049_PROTECTED_MCP.md` и `UI09_STAGE2*` не переписаны: их authored fixture/component/stdio PASS относятся к своим пакетам и не были автоматически перенесены на final-120. Здесь впервые отдельно дан свежий final-120 native-secret + protected official-SDK-server + live-LM срез; это не полный B049 и не B040 acceptance.

Следующий проверяемый функциональный шаг полного B049 — отдельная реализация/проверка документированного OAuth/SDK client пути на согласованном synthetic authorization server, с discovery/resource/issuer/redirect/refresh и отзывом. Изменять критерии для закрытия задачи вместо этого нельзя. Более узкий late-answer timing gate закрыт отдельным `attempt-03-revoke-only`; успешный echo ради исправления observer не повторяли.

Официальные источники, полученные в этом заходе; локальные bytes/SHA и metadata в `mcp/sources/`:

```text
https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization
https://www.electronjs.org/docs/latest/api/safe-storage
https://raw.githubusercontent.com/electron/electron/v45.6.0/patches/chromium/feat_ensure_mas_builds_of_the_same_application_can_use_safestorage.patch
https://registry.npmjs.org/@modelcontextprotocol/sdk/1.32.1
```

Неправильно угаданный путь Electron patch и GitHub tag README SDK вернули 404; вместо выдуманного содержимого использованы настоящий pinned Electron patch и официальный registry metadata, плюс реально установленные SDK bytes. Реальных учётных записей, secrets или OS-настроек для обхода блокеров не использовали.
