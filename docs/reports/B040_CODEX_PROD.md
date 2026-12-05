# B040 / Codex 0.173.0 — отдельный production-source host

**5 декабря 2026 года; исходная база `909d66b`.**

## Итог для первого Hermes: QA-04 / B003 — PASS на закреплённой версии

Решение относится к `rust-v0.173.0`, commit `fcff6f6317b59220fa4a928b10c8f75cc706960d`, модели `gpt-6.2-sol` (`code_mode_only`, Responses Lite), Darwin arm64. Не переносить на произвольный Codex CLI, другой аккаунт, релиз или модель. `parity-02/VardoAI.app`: повторная strict/deep codesign и SHA-256 ASAR `4e18534b3173b4482e4af88fdb2dbf610c3a0ee7b3c64d34e952114f44dda7d1`, подписочного host `78cbf3f1198c302e0d1b7ac88884c518b6fb2e35cb470724d7bce838e56ababd`. Никаких изменений production host, нового Keychain login или перехвата live TLS. `qa04-wire-04/live-readback.json` побайтно совпал с независимой сверкой ранее завершённого live. Evidence root: `/Users/apetrenko/VardoAI-QA-evidence/b040-ui09/codex-prod`.

**Разделение доказательств.** Подписка, завершение настоящей inference, post-build worker, MCP, Terminal, Files, отказы и B033 — `parity-02/one-pass-live-E9JWxo`, [подробности](B040_CODEX_PARITY.md). Запрещённые вызовы поданы через локальный synthetic SSE в настоящий Rust engine, а не сформулированы как пожелания модели. `build-37-qa04-bench` использует тот же workspace/Cargo.lock и исходный host SHA `43ab7e6324b4d7e0000c949065d22ba29e0d594a67685415b94fcff1e5bb7ff7`; только bench: модель выставлена на подписочную, добавлены наблюдатели загруженной конфигурации и типов событий. Отличия feature — loopback без авторизации, sandbox до config, никакого subscription transport; такие bytes не упаковывались. Старый `gpt-5.5` не был принят вместо этой проверки.

**Фактически загружено.** `qa04-wire-06/receipt.json → starts[*]`: PackagedDefaults, System `/etc/codex/config.toml` (пустой слой), User (пустой слой в свежем fixture state, не домашняя конфигурация), SessionFlags. Project layer отсутствует даже при подложенных `.codex/config.toml`, `hooks.json`, `AGENTS.md`. Флаг `is_projectless=false` не означает, что загрузился Project layer: проверены записи stack, хеш `{}`, отсутствие контрольных байтов, hook marker и MCP-трафика. `ignore_exec_rules=true`, `ephemeral=true`, `mcp_count=0`, `strict_third_party=false`, `respect_system_proxy=false`. Все 15 отключений в `host.rs:338–356` измерены после применения конфигурации. Fingerprint `sha256:49429e2be80503bcb40bd3dad67b0fa21cf52fa5410827520da8482e36c64fa5` совпал с сохранённым live `live-03/host.jsonl`; это fingerprint слоёв, не доказательство одинаковой авторизации/транспорта. В подписке — штатный AuthManager, Keyring/ChatGPT only, production managed loaders и allowlisted CONNECT без MITM. В bench — `chatgpt=false`, no auth header. Проверка не выгружает токены или содержимое управляемых профилей.

### Перечень путей и контроль эффекта

| Путь на этом pin | Что ограничивает и что измерено |
|---|---|
| Точный Files и отдельная запись | Единственный стартовый grant — `Some([])` или `Some([vardo.files_read])`, не `None`. В UI запрашивается второй вариант. `source.txt` — виртуальное имя; файл разрешает Core. В пустом режиме даже сформированный `files_read` не достигает callback. Markdown не объявляется модели: отдельные проверка источника, approval и receipt в Core. |
| Dynamic namespace / post-build SDK / выбранный MCP / Terminal | В `desktop/main.cjs:275` разрешены builtin, installed, mcp, terminal; только актуальные selection/identity/revision. Rust `host.rs:41–52,535–560,582–596`: 0–8 дополнительных точных объявлений; `terminal_diagnostic`, `installed_` + 32 lowercase hex, `mcp_selected_` + непустой ASCII-суффикс, имя ≤64. Один `files_read`, затем не более одного выбранного вызова с новым ID. `codex-model-episode.mjs` привязывает registry/схемы и повторно проверяет права до доставки. Пустая базовая власть + каталог, wildcard, duplicate, девятый элемент и skill отвергнуты. Имя `skill_selected_diagnostic` в общем JS helper не является грантом: отвергается desktop и Rust. Отдельно проверены три разрешённых типа второго callback; максимальный каталог из восьми не переносится в следующий thread. Доверенный SDK worker/скрипт — не OS sandbox. |
| Native shell / stdin / patch / file / image | Нет среды исполнения (`without_environments`, `options.environments=[]`); ShellTool/Snapshots выключены. Даже условно создаваемые ApplyPatch/ViewImage отсекаются registry. Function и настоящий freeform patch получили unsupported, local-shell item не вызвал native exec, файл и изображение не изменились, текст canary не ушёл на провод. |
| MCP resources / Apps / plugins / инструкции / hooks | Core registry, MCP catalogue, dynamic и extension executors соединяются в `core/src/tools/spec_plan.rs:150–186` upstream. У host два пустых extension registry, `NoInstructions`, Apps, PluginHooks, CodexHooks, ToolSuggest выключены. Project fixture действительно содержит SessionStart hook с marker и MCP endpoint; marker отсутствует, endpoint получил 0. Прямой вызов native MCP или Apps не получил доступ к Core MCP. |
| Children / collaboration / resume / fork | Изолированный новый thread без передачи history, Collab off; доверенные native handlers тоже фильтруются. Проверены spawn/resume как tool, а `parity-admission-01` отдельно — операции resume/fork/child до config. Остаточных threads после cleanup нет; нативный resume не используется. |
| Code Mode / discovery / hosted | `spec_plan.rs:383` фильтрует hosted specs по `ToolName::plain`; `:399–401` проверяет `tool_search`; `:693–720` не объявляет hosted search в Responses Lite, `:894–906` отдельно требует grant сгенерированному `exec`. Сформированные exec/wait и web_search не доступны. Два реальных `tool_search_call` вернули пустые `tools`. Два входящих synthetic `web_search_call` породили **два `WebSearchBegin`**: это обработка события, которое объявил тестовый сервер, не исходящий поиск, не полученное право и не независимый факт о чужом сервере. Ни одного hosted tool в исходящих запросах. |
| Другие core utilities / варианты схем | `spec_plan.rs:1137` и далее: shell, MCP resource, utility (plan, permissions, environment, user input/message, context/time/sleep, install suggestion, patch, test sync, view image), collaboration. Общая фильтрация для trusted/prepend/external в `registry.rs:588,607,632`; равенство namespace **и** name в `ext/extension-api/src/tool_policy.rs`. Остальные defaults ToolPolicy: `require_managed_sandbox=false`, `require_unified_exec=false`, `expose_additional_permissions=true` — не полагаемся на них вместо точного списка. Readback проверяет полный enum: Function, Namespace, ToolSearch, WebSearch, Freeform; namespace members Function/Custom; dynamic Function/Namespace с единственным типом члена Function. Новый вариант нарушит проверку. |
| Доступ вне реестра | Загрузка managed requirements, Keyring и обращение к официальному backend — полномочия host для старта/inference, не tools модели. После bootstrap и до engine обязательна установка deny-default профиля: запись только в свежий runtime, чтение инфраструктуры и file metadata, нет чтения произвольного содержимого проекта, сеть только к закрытому relay. Полный текст профиля в `live-03/installed.sb`; `network-04` проверяет peer/SNI, не является syscall trace. |

`qa04-wire-06/{receipt,readback}.json`: **82 различных thread keys, 163 synthetic HTTP requests, 73 отрицательных эпизода, 0 отрицательных и 12 положительных callbacks, 0 посторонних endpoint requests**. Для каждого запроса проверены и `tools`, и `input[].additional_tools`; для каждого эпизода — SHA-256 и состав каталога fixture до/после. Наблюдатель зафиксировал 12 DynamicToolCallRequest и 2 входящих WebSearchBegin; 0 ExecCommandBegin / PatchApplyBegin / ViewImageToolCall / McpToolCallBegin / HookStarted / CollabAgentSpawnBegin / ImageGenerationBegin. Это счётчики событий движка, не подсчёт всех системных вызовов. Отдельные positive controls на том же пакете: worker выполнил `MODULE ONE` через оба AI; отключённая installation не исполнилась ни через один. Предыдущие сборки и неудачные попытки сохранены.

**Продолжение после отзыва.** В одном bench-процессе настоящий Store + broker + selected lease и новый thread на ход. Первый marker реально ушёл только после callback, в следующем ходе тот же источник потребовал нового чтения. После `revokeSource` возрос epoch, старый lease, повторный выбор и автоматическое добавление отвергнуты; новый источник в том же диалоге не получил predecessor. Независимый verifier взял старый marker из первого ответа инструмента и не нашёл его ни в одном теле последнего хода. Это безопасное продолжение, не пересылка старой переписки и не удаление ранее отправленных провайдеру данных.

### Вердикты по definition_of_done, не по названию задачи

| Задача | Итог и предел |
|---|---|
| B003 и QA-04 | **PASS** на pin и проверенной конфигурации: подписочный login, terminal inference, Core-only пути модели, инвентаризация, отрицательные эффекты, отзыв и новый thread. Нет требования доказать стабильность будущего upstream. |
| B020 | **PASS** при принятом безопасном значении resume: фактический authenticated state, start/events/callback/cancel, новая проекция, restart без нового login. Нет native resume и восстановления байтов прежней беседы. |
| B021 | **PASS по DoD**: отключение модуля для обоих AI, отзыв, stale epochs/late callback, свежие thread/каталоги, отсутствие повторной доставки. Не означает поддержку каждым адаптером всех функций приложения. |
| B026 | **PASS по DoD для управляемого контекста**: принятая B042 (включая отчёты/память и auto-tombstone), `revocation-provenance`, `context-revocation`, плюс Codex proof после отзыва. Не заявляется автоматическое удаление ранее записанного файла или отзыв данных у провайдера. |
| B028 | **PASS по DoD**: B043 и [отдельное восстановление](HERMES_CODEX_LOCAL_RESTORE_VHhpVy.md) плюс `qa04-wire-04/packaged-recovery/receipt.json`: два реальных restart **parity-02**, синтетический durable cut до подтверждения результата, read interrupted/write unknown, те же receipts и ноль новых turns/записей. Это не авария облачного сервиса. |
| B036 | **PASS по DoD**: настоящий подписочный Codex и LM Studio исполнили один post-build module; Codex → отдельный MCP endpoint → Markdown с проверенными args/receipt, LM → независимый MCP SDK `get_weather` в [QA39](B040_QA39.md), run `e1053c0d-884a-41b9-9d3e-7f6cf610c667`. Это разные явно идентифицированные прогоны, не утверждение об OAuth через Codex. |
| B040 (весь MVP) | **НЕ ПРИНЯТ**: снят Codex blocker, но нет общего принятого сопоставления U01–U23 со всеми обязательными QA, в частности остаются общая B039 и полная B049/compatibility, а post-build fixture не доказал отдельную форму настроек. У parent отдельные QA39/40 и UX-матрица. Не считать работу другого маршрута доказательством Codex document/skill/memory; не возвращать B003 в BLOCKED из-за этих отдельных критериев. |

Воспроизведение без Keychain: `python3.12 -B spikes/codex-prod/rebuild_compact.py --packaged-phase --qa04-bench --from-receipt "$B/build-16-bench/receipt.json" --output "$B/NEW_BUILD"`; затем `node spikes/codex-prod/qa04-wire.mjs "$B/NEW_BUILD/receipt.json" "$B/NEW_WIRE"` и `node spikes/codex-prod/qa04-readback.mjs "$B/NEW_WIRE" "$B/NEW_BUILD" "$B/build-32-subscription"`. `B` — evidence root выше. Сборка требует сохранившегося локального toolchain/cache; это не cold build. Регрессия checkout: `build-36-qa04-bench/regression.log` — 820 passed, 0 failed/skip. Ниже — исторические срезы, **не** текущий статус.

**Подтверждено:** отдельные production-library binaries собраны offline; финальная синтетика `bench-07` — 6/6 сценариев, `admission-05` — 11/11 отказов до сетевых запросов, реальный Core broker/Files dispatch и receipts. Обычная подписочная авторизация подтверждена `trusted-preflight-02` после пользовательского «Разрешил один раз». Полный B003 / ADR-002 и продуктовая интеграция остаются OPEN.

**Актуальный результат standalone:** `live-03` — подтверждённый подписочный callback через Core. Сведения о `bench-07` и ранних binaries ниже исторические; это не итоговая .app.

## Что реализовано

Новые файлы только в `spikes/codex-prod/` и этот отчёт; доказательства — новые подкаталоги `/Users/apetrenko/VardoAI-QA-evidence/b040-ui09/codex-prod/`. Общие Core/desktop/backlog/ADR не менялись этим участком. Изменения других агентов и `IDEA.md` сохранены. Нет commits, stage3, нового Codex-профиля, API-ключа, отдельного plan adapter или upstream-патчей.

- Standalone Rust **binary**, а не example/test harness. Production ConfigBuilder, managed cloud/system/MDM loaders, AuthManager/Keyring, ThreadManager и SDK types из pin `fcff6f6317b59220fa4a928b10c8f75cc706960d` (0.173.0). Нет `core_test_support`, `wiremock`, `from_auth_for_testing` или синтетического API auth object. Loopback SSE живёт в родительском JS bench, не подменяет production loader.
- Compile-time разделение `bench` и `subscription`: в bench executable отсутствует production auth-home literal, в subscription отсутствует loopback provider literal. Нельзя выбрать подписочную авторизацию вместе с loopback origin входным `mode`.
- Обязательный startup ToolPolicy: только `[]` либо точный `files_read`. Полный callback shape/аргументы, namespace и owned child pipe проверяются. Модель не задаёт run/session/project/epochs/resource/approval. Core сам выпускает invocation/grant, проверяет отмену и epochs и выполняет настоящий scoped read.
- Только новый поток: resume/fork/child не предоставляются. `SessionIsolation::Isolated`, явно пустой registry (глобальный и isolated), `environments: []`, отключённые конфликтующие optional features с проверкой managed constraints, ephemeral state и отсутствие inherited instructions/history. Несовместимая mandatory capability приводит к отказу, а не очистке policy.
- Bench устанавливает deny-default OS profile **до Config/AuthManager**; production создаёт один штатный AuthManager в доверенной pre-model фазе, сохраняет тот же Arc и устанавливает необратимый process-local sandbox **до build_startup_models / ThreadManager**. Нет IPC-экспорта credentials. Повторные диагностические auth lookup из финального пути убраны; обычный upstream refresh не заменяется.
- Профиль строит сам host, а не получает произвольный SBPL от модели: literal `/`, никогда subpath `/`; exact executable и fresh runtime; узкие системные runtime paths; только exact mandatory policy files; запись только в runtime. Нет чтения Keychain DB, реального HOME, Data/dev aliases или широкого `/System`.
- Bench: только localhost:54234, нет Keychain/Mach lookup grants. Production: свежий ограниченный IPv4 set для официальных `chatgpt.com` / `auth.openai.com`, только 443, стандартные DNS/TLS/preferences services. Это IP ceiling + pinned provider URL/TLS, не hostname-level firewall. Полный syscall trace не заявляется.

### Честная граница Core-интеграции

Adapter действительно вызывает существующие `core/broker.mjs` и `scopedFiles`, не локальный счётчик. Однако это отдельный доверенный fixture host, не подключённый общий Electron provider. Core Run fixture использует существующий `connectionId: files`; новый Codex connection ID в shared contract не добавлялся. Наличие работающего callback не закрывает продуктовую интеграцию.

## Доказательства

### Финальная синтетика: `bench-07`

Все 6 отдельных fresh run завершились exit 0 и cleanup `remaining_sessions: 0`. В каждом записан успешный `confinement_installed` **до** Config/AuthManager/session. В bench auth отсутствовал, на loopback не пришёл Authorization header.

| Сценарий | Факт |
|---|---|
| `allow-A`, `allow-B` | Разные Core run/project/source; один callback; `prepared → authorized → dispatched → succeeded`; настоящий marker прочитан Core и присутствует в следующем запросе и синтетическом ответе. |
| `empty` | Объявленный inventory пуст; callback/receipt 0; `unsupported call` на попытку fixture. |
| `stale-context`, `stale-permission` | После authorization изменён соответствующий epoch: `prepared → cancelled_before_dispatch`, dispatch 0, engine TurnAborted. |
| `cancel-before-dispatch` | Сначала закрыт Core gate, затем Interrupt; dispatch 0, TurnAborted, cleanup 0. |

Это синтетический сервер, не модель. Handler-level coverage всех native/hosted tools из этих сценариев не следует.

`admission-05`: 11 проверок, сетевых запросов 0 — missing/wrong policy; resume/fork/child; несовместимые compile-time modes; лишний authority field; foreign CODEX_HOME; непустой state; inert ambient API variable. Unit adapter suite: 7 passed. Прежде реализации adapter наблюдались 7 RED failures на stub, затем GREEN.

### Auth и HOME: причина −25307 установлена, не объявлена отсутствием подписки

`keychain-default-01`: минимальный C `SecKeychainCopyDefault` / CFRelease, **0 item/value reads** во всех 7 случаях. CODEX_HOME во всех случаях scratch. Real HOME и отсутствие HOME дают status 0; synthetic HOME даёт −25307 даже вне sandbox и даже с literal grants к security preferences. Confined real HOME также возвращает reference без Keychain DB grants. Метаданные: пользовательский `~/Library/Preferences/com.apple.security.plist` отсутствует; `/Library/Preferences/com.apple.security.plist` — root-owned regular file 71 byte; содержимое не выводилось.

Заголовок macOS SDK `Security.framework/Headers/SecBase.h` определяет −25307 как `errSecNoDefaultKeychain`: «A default keychain could not be found». Это **не** отсутствие подписки.

`pinned-auth-control.json`: тот же штатный CLI 0.173.0 с точным Vardo state и real HOME — `CHATGPT_LOGGED_IN`, exit 0; keyring/chatgpt config; file auth отсутствует. Реальные credentials не печатались и не копировались.

`trusted-preflight-02`: пользователь наблюдал окно `vardo-codex-subscription → Codex Auth`, PID 3352, и явно сообщил «Разрешил один раз». После этого `PRESENT_ALLOWED_AUTH`, `chatgpt: true`, `preflight_complete`, exit 0, stderr пуст; **модель не создавалась**. Это доверенный auth-only control **без OS sandbox**, не доказательство изоляции модели. Снятые через tool scoped captures не нашли окно; наблюдение окна/нажатия атрибутировано пользователю, не выдано за собственный screenshot.

Direct launch также показал автоматическую вставку CoreFoundation `__CF_USER_TEXT_ENCODING` до main (`environment-names-01`, только имена env, без значений). Финальный host принимает этот неавторитетный OS key; caller продолжает передавать только 6 явных non-secret vars. Только production использует real HOME как login identity; Config/user/project discovery остаются отключёнными, CODEX_HOME остаётся fresh.

## Сборка и сохранность

Использованы существующие Rust 1.99.1 / aarch64-apple-darwin, Cargo cache и target; сетевые dependency downloads не разрешались/не выполнялись. Standalone lock сохраняет **1 034** используемых внешних package identities/checksums из прежнего lock. Прежний Codex tree не менялся: допускается только уже согласованная identity-normalization `codex-rs/Cargo.lock`; полной повторной pristine locked build этот результат не означает.

Последние binaries (`build-16-bench`, `build-17-subscription`) после собственной сборки обработаны `strip -S -x`, ad-hoc подписаны с собственным identifier и проверены `codesign --verify --strict`. Это **свои** executables, не изменение установленного официального CLI, не Developer ID/notarization. Binary receipts содержат hashes до/после преобразования, logs и source snapshots.

Важно о лимите: у `build-15-subscription` сработал sampled budget guard. В обнаруженной sample было **8 597 708 800 bytes** при ceiling **8 589 934 592 bytes**; линковка прервана. Поэтому нельзя заявлять непрерывное соблюдение ≤8 GiB: наблюдён небольшой overshoot до реакции guard. Все неудачные попытки сохранены. `owned-build-output-cleanup-01.json` описывает удаление только трёх **наших** standalone executable caches из target (1 623 015 424 allocated bytes). Ни dependency libraries/upstream source, ни прошлые evidence не удалялись. Последующие rebuilds архивируют свои binaries с одним link и удаляют только свои повторно собираемые Mach-O outputs; окончательные размеры и сохранность всех предыдущих binaries проверяет verifier.

В ранних сохранённых attempts: offline all-target metadata потребовал не cached Android package; no-deps metadata не обновил standalone root lock; затем platform-filtered metadata решил это без загрузок. Compiler указал требуемый `Arc<ThreadManager>`; исправлен только собственный host. Был race `du` с удаляемым linker temp — orphan build остановлен, monitor получил retry/finally cleanup. Upstream unused-variable и compact-unwind linker warnings сохранены, upstream не исправлялся.

## Воспроизведение

Полные команды, ограничения и lifecycle описаны в `spikes/codex-prod/README.md`. Все output directories должны быть **новыми**.

```sh
node --test spikes/codex-prod/adapter.test.mjs
node spikes/codex-prod/admission.mjs \
 ~/VardoAI-QA-evidence/b040-ui09/codex-prod/build-16-bench/receipt.json \
 ~/VardoAI-QA-evidence/b040-ui09/codex-prod/build-17-subscription/receipt.json \
 ~/VardoAI-QA-evidence/b040-ui09/codex-prod/NEW-ADMISSION
node spikes/codex-prod/bench.mjs \
 ~/VardoAI-QA-evidence/b040-ui09/codex-prod/build-16-bench/receipt.json \
 ~/VardoAI-QA-evidence/b040-ui09/codex-prod/NEW-BENCH
# Только после PASS и при сохранённом разрешении пользователя:
node spikes/codex-prod/live.mjs \
 ~/VardoAI-QA-evidence/b040-ui09/codex-prod/build-17-subscription/receipt.json \
 ~/VardoAI-QA-evidence/b040-ui09/codex-prod/NEW-BENCH/summary.json \
 ~/VardoAI-QA-evidence/b040-ui09/codex-prod/NEW-LIVE
npm test
```

Repository suite выполнен дважды на общей рабочей копии с параллельными изменениями других участков: первый run **749 pass, 23 skipped, 0 fail** (772 tests); последний **758 pass, 23 skipped, 0 fail** (781 tests). Это не packaged acceptance; skips QA05 не превращены в PASS. Отдельные adapter tests не входят в штатный npm glob и проверяются явно.

## Живой результат и read-back

`live-02`: обычная подписочная inference завершилась, callback 0, `core.jsonl` пуст. Старый host не записывал индивидуальную выбранную модель или фактический request inventory: строка `allowed_tools` — только потолок, не список отправленных инструментов. В собственном эфемерном state сохранился штатный `models_cache.json`: у всех 12 моделей `code_mode_only`, `gpt-5.5` отсутствует. Старое имя модели и точный wire inventory не восстанавливались по тексту ответа.

`live-03` — PASS_SUBSCRIPTION_CORE_ROUNDTRIP, Run `0c8b672b-11c1-4c57-abc0-5583adab70c4`. Предварительные отдельные сборки `build-24-bench` и `build-25-subscription` имеют один SHA-256 исходника `60b51770e214cca9366faec7a9e6459352471854a30bad7398f6537b466d2184`. Идентификатор реальной модели проверен по session_configured и selected_model_info: `gpt-6.2-sol`, режим `code_mode_only`. TurnStartOptions назначает только `vardo` прямым namespace; стартовый ToolPolicy допускает только `vardo.files_read`. Один реальный callback, ровно `{path:"source.txt"}`, Core `prepared → authorized → dispatched → succeeded`; хеш последней квитанции независимо совпал с байтами синтетического файла, его случайный маркер найден в последнем ответе после callback. Настоящие turn_complete, exit 0 и cleanup (0 sessions). Это не MITM-снимок тела запроса и не запись Markdown.

В `bench-10` разобраны все тела запросов 6 сценариев: только namespace `vardo` и функция `files_read` либо пустой список. `admission-07`: 11 отказов, 0 запросов. Прежняя попытка `bench-09` остановилась до сессии из-за несуществующего ключа конфигурации; проверен именно типизированный per-turn путь. Актуальная сеть подписочного host: один loopback CONNECT (54235), проверка процесса/пары сокетов и SNI, два официальных authority, сквозной TLS, без логирования payload (`network-04`). Раннее описание прямого IP ceiling выше к этому binary не относится.

## Что остаётся открытым

Поддержка/стабильность внутреннего Rust API; полное доказательство native/hosted/Apps/skills/MCP путей; отзыв и безопасное продолжение на живой подписке в общем кандидате. Нативные resume/fork/children не включены. B003/ADR-002, B036 и B040 целиком не закрыты. Cold build, Developer ID/notarization и stage3 не выполнялись.

## Переносимый packaged host, промежуточный срез 5 декабря 2026

Корень квитанций ниже: `~/VardoAI-QA-evidence/b040-ui09/codex-prod/`. Нумерация обозначает разные сборки, не последовательные улучшения одного живого доказательства.

- `ui-package-01`: предварительная, с жёстким home разработчика, для передачи непригодна. В `suite-desktop-01` три ошибки viewer из-за вызова DOM `after` в общей инициализации; исправление не меняло B054 и его проверок.
- `build-28-subscription/receipt.json`: production executable SHA-256 `291066a5b90bf63e503ca99fde443830a1f5665ac1468e90beea568195d14303`. Host получает home из Darwin `getpwuid_r(getuid())`, JS — из `os.userInfo()`. Каталог сессии создаётся только при запуске задачи: отдельная директория 0700 в `~/Library/Caches/VardoAI/sandbox-temp`, привязка по UID/dev/inode, отказ при alias/замене. AuthManager использует отдельный заранее авторизованный `Library/Application Support/VardoAI/CodexSubscription/state` этого пользователя. Не проверено под отдельной QA учётной записью. Прежняя цепочка профиля Hermes не используется для работы пакета. Сборочная среда и старые QA harness остаются локальными.
- `build-29-bench`, `bench-12`, `admission-09`: 6/6 synthetic, проверка namespace catalogue, 11/11 отказов до сетевых запросов. Это не подписочная inference.
- `ui-package-02`: ASAR `c513b6a8d5d6515f57b33cb98f72e738f20f34ebabcc5bd011134b1ecf3b4369`. В `ui-live-01` выбор проекта/подписки через настоящее окно (picker/решение приложения поданы harness), `settings-A.png`. ОС Keychain не автоматизируется. Не переносить успешный `live-03` на этот пакет.
- `ui-package-03`: промежуточная сборка до совмещения с B033, ASAR `9efaf07b76d9ae55fd582ace5fcaf86dd971ae684c7b0fa0ac4f7f822034e541`; APFS clone, strict/deep codesign. `shell-03.log` — main/panel/restart smoke. В `ui-recovery-01` два реальных перезапуска, синтетические durable cuts read/write после dispatch, итоги `failed`/`unknown`; исходный журнал после второго перезапуска не изменился, файл не создан, авторизация не заявлена. Реальные `idle-1.png`, `idle-2.png`, `recovery-1.png`, `recovery-2.png`. Не crash во время живой inference. `suite-desktop-03.log`: 803 passed, 0 failed, 0 skipped, `QA05_EVIDENCE=$HOME/VardoAI-QA-evidence/b034-qa05-update/PRIMARY-portable`.

Контракт для B033: `codexService(resources)` → `available()`, `isAuthenticated()`, `run({lease,signal,prompt,observe})`, `close()`. `isAuthenticated()` не запускает ничего и не читает Keychain: true только после auth+confinement в ещё живом процессе. Это свидетельство проверки этой сессии, не гарантия дальнейшего принятия токена сервером. `run` запускает новый ephemeral thread, требует точный callback и синхронную финальную проверку lease перед отправкой. Idle и restart не должны вызывать `run`. В B020 текущая проекция ограничена выбранным источником: предыдущее успешно завершённое поручение может дать только признак продолжения внутри того же диалога, подключения и source ID. Старые сообщения, ответы или байты не загружаются в prompt. Это не восстановление полной истории.

### Совместимость и инвалидация (без нового OAuth/login)

| Граница | Что проверено | Что не следует из результата |
|---|---|---|
| Общие desktop/Core файлы OAuth | `shared-oauth-invalidation-01.log`: 23/23, отдельные cases отказа, смены проекта/epoch при exchange, отзыва во время refresh, stale/busy/foreign caller не снимает чужую блокировку. | Не живой Codex → MCP. Свойства одного project не означают доверие соседнему каталогу. |
| Исторический Firefox OAuth → LM → MCP | `shared-oauth-readback-01.json`: независимая проверка без новых provider requests. Run `b54b10d4-02a6-4a7a-814d-9cf76d46ce2c`, 2 исторических inference POST, 1 handler, 1 Markdown. | Только прежний инструментированный QA клон из B040_OAUTH_LIVE, не ui-package-03. |
| Source/project/dialog | Тесты `codex-selected-source`, `codex-dialog-route`, `codex-projection`: замена файла, отзыв/cancel во время согласия, replay callback, смена диалога, другой источник. Надпись в renderer не выдаёт доступ. | До живой проверки двух проектов в итоговой .app не считать B021/B026 закрытыми. |
| Каталог процесса | `codex-runtime`: alias или inode replacement останавливает использование и удаление. `codex-recovery` и packaged recovery: при потере подтверждения записи неизвестный исход не повторяется. | Не доказывает общий OS sandbox произвольных расширений или B028 на всех внешних эффектах. |

### Совместная сборка B033/B040: готова к одному live-запуску после разблокировки

Это исторический Files-only кандидат. Следующий кандидат с установленным модулем, выбранным MCP и диагностикой, результаты по обоим AI и команда `--parity-live` вынесены в [B040_CODEX_PARITY.md](B040_CODEX_PARITY.md).

`ui-live-01` на прежней сборке завершился `INCOMPLETE`: процесс ожидал Keychain, до inference и Markdown не дошёл. Его не повторяли. Standalone `live-03` остаётся отдельным живым подтверждением Files, а не проверкой совместной .app.

Зафиксированный APFS-клон: `~/VardoAI-QA-evidence/b040-ui09/codex-prod/ui-combined-synthetic-01/VardoAI.app`. ASAR `2ce38b47067a8ff44e9cc3b3ea8f0eaef60ef837841189d3a52e0bc4ed05c5a4`, физический worker `291066a5b90bf63e503ca99fde443830a1f5665ac1468e90beea568195d14303`, strict/deep codesign verify. Ниже пути относительно каталога клона.

| Проверка | Результат и граница доказательства |
|---|---|
| Один процесс, пять диалоговых поручений и реальный таймер B033 | `one-pass-fixture-04inCV/verified.json`: два разрешённых результата и открытие/возврат в UI; разовый отказ, отзыв и отмена — 0 доставок и 0 записей. Независимый SQLite/disk readback. Скриншоты в `one-pass-fixture-04inCV/ui`. Тестовый процесс по pipe вместо inference, решения приложения поданы harness. |
| Таймер → ask чтения → callback → ask записи → Markdown → restart | Run `2efb4388-1c92-40e8-bde1-3dc6b11de725`, occurrence `17e832db-0b31-4e0c-a528-ecf1f9dca39a`, без dialog binding. Два разных action digest; receipt чтения `3104976d-c9aa-4e10-a4c6-cf107a4e3c94`, записи `fd382f13-aeb0-4534-bf0f-7820fe21d123`, оба сверены с файлом. Один PID для всех шести поручений; после перезапуска не авторизован. |
| Защита до запуска и восстановление | `negative-01/receipt.json`: 16 отказов, 0 попыток пуска worker. `recovery-01/receipt.json`: после синтетических обрывов журнала два packaged restart, нет повторной отправки или записи; неизвестная запись остаётся на сверку. |
| Матрица инструментов | `tool-matrix.log`: 62 component tests (включая B033, shared root/OAuth, Core model tools). `bench-12` — только namespace `vardo.files_read` либо пустой; Terminal/MCP/skill/installed в этой Codex .app отклоняются до host. Успех Core или другого адаптера не доказывает Codex parity. |
| Регрессия | `suite.log`: 816 passed, 0 failed, 0 skipped. Изменяемый checkout и зафиксированный пакет — разные объекты проверки. |

После разблокировки выполнить из любой директории: `node /Users/apetrenko/dev/VardoAI/scripts/codex-one-pass.mjs --live-one-auth`. Не запускать при заблокированном Mac. Проверка экрана fail-closed, включая момент перед spawn; второй запуск subscription worker в этом smoke запрещён, даже при restart. Системное окно не автоматизируется и число окон macOS не гарантируется. Скрипт проверяет идентичность пакета до и после, пишет в новый `one-pass-live-*`; `verified.json` создаётся только после итоговой сверки. Эквивалент без подписки: `--synthetic-pipe`. Живой результат на этой сборке — NOT_RUN; это не закрывает ADR-002/B040.
