# B040 / B003 — Codex 0.173.0: источник, метаданные и синтетический Rust host

**5 декабря 2026 года; исходный и проверенный HEAD `909d66b129977d8d8606860cecad3957f6aa17ff`.**

**Результат:** `PASS_SYNTHETIC_PROBES` в двух свежих fixture после разрешённого пользователем исправления loader-профиля; pinned app-server проходит metadata/history-проверки. **B003, подписочная inference и продуктовый gate ADR-002 остаются OPEN/BLOCKED.** Внешняя модель не вызывалась, настоящий Core dispatcher не подключался, credentials не запрашивались. Синтетический ответ loopback-сервера не считается ответом модели.

## Объём и сохранность

Прочитаны `HERMES_START.md`, `00_DECISIONS.md`, `01_PRODUCT_AND_MVP.md`, `03_AI_CONNECTIONS.md`, ADR-002, `UI09_STAGE2_CODEX.md`, `B003_RUST_SPIKE.md` и существующие probes. Единственный новый файл в репозитории этого участка — этот отчёт. Остальные новые скрипты, source receipts, журналы и копия отчёта находятся в:

```text
/Users/apetrenko/VardoAI-QA-evidence/b040-ui09/codex/
```

Существующий `IDEA.md` не открывался и не изменялся. Backlog, общий итоговый отчёт, ADR, продуктовый адаптер, пользовательские профили, auth/Keychain и системные permissions не менялись. MCP-проверки другого агента не запускались. Никаких commits, установок, крупных архивов, dependency downloads или stage3. Сборка Rust начата только после отдельного уточнения пользователя, разрешившего использовать существующий target и не более 8 GiB дополнительного объёма. До этого выполнялись metadata и C control.

## 1. Официальный pin и варианты интеграции

Свежая проверка публичного GitHub API: `rust-v0.173.0` → annotated tag `1920a2494b8717bb64337a9b49a3fac4af586109` → commit `fcff6f6317b59220fa4a928b10c8f75cc706960d`. Tag unsigned: это проверка происхождения и совпадения содержимого, не проверенная цифровая подпись.[3][4]

Загружены **19 небольших официальных документов/файлов, всего 1 367 615 bytes**; архивы и CLI повторно не скачивались. Все 15 файлов фиксированного commit совпали с существующим pristine tree. `official-source-receipt.json` хранит HTTP status, URL, размер и SHA-256; `official/` — полученные bytes. Текущие документационные страницы отделены от pinned исходника. Требуемый инструмент **`web.run` не выставлен этому subagent**: использованы доступные `web_search`/`web_extract` по официальным страницам OpenAI и ограниченный HTTPS-fetch публичных OpenAI/GitHub sources. Вызов `web.run` не приписывается выполненной работе.

| Путь | Что установлено | Что не установлено |
|---|---|---|
| App-server | Официальная точка интеграции rich clients: auth, history, approvals, events; схемы можно генерировать установленной версией.[1] | Публичный универсальный tool ceiling для этого pin. |
| TypeScript SDK | Официальная библиотека; pinned README и `exec.ts` показывают wrapper над CLI `exec --experimental-json`, subprocess и управление environment.[5][6] | SDK не является новым реестром, автоматически выключающим native/hosted/external tools. |
| Python SDK | Официальные текущие docs описывают wrapper над app-server; pinned README также существует и описывает автоматическое переиспользование существующей auth.[2][7] | Не устанавливался и не запускался; такую auth-наследуемость нельзя допускать в изолированном Vardo worker по умолчанию. |
| Rust embedding | В source есть library targets `codex-core`, `codex-extension-api`, `ToolPolicy`, `SessionIsolation` и `IsolatedSessionExtensions`.[11][12][13] | Поддерживаемая стабильная публичная Rust embedding-библиотека с гарантиями совместимости/поддержки не установлена. Наличие `pub` API не равно обещанию поддержки продукта. |
| Отдельный plan Responses/API | Отдельный архитектурный путь ADR-002. | Не использовался и не подменяет Codex по подписке. |

**Custom registry:** `SessionIsolation::Isolated` и `IsolatedSessionExtensions` позволяют внутреннему host передать отдельный реестр вместо унаследованного; `ToolPolicy` задаётся до startup и должен заново применяться при resume.[11][12] Наш host использует пустой extension registry плюс динамические синтетические функции, а не проверенный непустой пользовательский extension registry. Стабильность этого внутреннего API и корректность всех lifecycle-переходов не доказаны.

Свежий ограниченный scan **263 production `.rs` файлов** в `app-server/src` и `app-server-protocol/src` не нашёл word-boundary `ToolPolicy`, `allowed_tools`, `IsolatedSessionExtensions`. Это проверка конкретных имён в конкретной области, не доказательство семантической невозможности mapping. В сгенерированных `ThreadStart/Resume/ForkParams`, `TurnStartParams` и root config нет named fields `allowedTools`, `allowed_tools`, `toolPolicy`, `tool_policy`, `disabled_tools`. Свободный `config` map не считается работающим security API. `environments: []` — более узкий реальный механизм, а не общий ceiling.[18][19]

**Вывод по ADR-002:** обычный app-server/SDK пока не доказан как Core-only engine. Rust host — теперь исполняемый синтетический кандидат, но не принятое изменение продуктовой архитектуры.

## 2. Диск, toolchain и compile feasibility — измерено, не оценено

`cargo`, `rustc`, `rustup` отсутствуют в task PATH, но сохранённый Rust **1.99.1 / aarch64-apple-darwin** найден вне PATH. Версия совпадает с pinned `rust-toolchain.toml`.[10]

```text
~/.hermes/cache/scratch/b003-rust-c_klyfpf/cargo/bin/
~/.hermes/cache/scratch/b003-rust-c_klyfpf/rustup/toolchains/1.99.1-aarch64-apple-darwin/bin/
```

Проверены только точечные кандидаты `.cargo/bin/cargo`, Homebrew/local cargo и эти прежние scratch-пути. `/Volumes` содержит Recovery, Macintosh HD, `.timemachine`; `df` показывает устройства того же внутреннего disk3, отдельного внешнего build volume не обнаружено. Ни filesystem traversal по дискам, ни поиск чужих профилей не выполнялись. Полные измерения — `discovery.json`.

При первом `df -h` наблюдалось **11 GiB available**, а не исходная оценка «1 GiB»; затем значения менялись во время параллельной работы. Перед финальной полной линковкой измерено **19 827 847 168 bytes free**; после неё **20 856 045 568 bytes**. Увеличение свободного места не приписывается этому участку: очистка не выполнялась. Начальный старый target был 17 233 176 KiB, а перед нашим первым успешным rebuild уже 7 687 684 096 bytes: это разные моменты, не наш результат освобождения диска.

Выполнены, без установки и с `CARGO_NET_OFFLINE=true`:

```text
rustc --version --verbose
cargo metadata --no-deps --offline --locked --format-version 1
rustfmt --edition 2024 --check host_b040.rs
cargo build --offline --locked -p codex-core --example b040_vardo
```

- Metadata: **exit 0**, **178 workspace packages**. Это `--no-deps`, не полное разрешение/сборка pristine lock.
- Первый rebuild нового example: **exit 0**, 64.580 s по driver; target 7 687 684 096 → 8 806 801 408 bytes, **+1.0423 GiB** измеренного final delta.
- Финальный rebuild после закрепления трёх loopback-портов: **exit 0**, 15.844 s; 8 790 331 392 → 8 819 208 192 bytes, **+27.5391 MiB**.
- Первый cached repeat финального example: **exit 0**, 5.408 s по driver, **0 bytes** target delta; hash executable прежний. Полная линковка 15.844 s сохранена в timestamp-каталоге `compile-replay-*` (точный каталог перечисляет evidence manifest).
- Driver проверял target через `du` с интервалом примерно 5 s и прерывал бы превышение **8 589 934 592 bytes** дополнительного объёма. Это дискретное наблюдение, не доказательство точного мгновенного peak. Будущий cold build не оценён этими цифрами.
- Сохранены предупреждения upstream unused variable и linker compact-unwind-size. Они не исправлялись изменениями upstream/dependencies.

Использован прежний **identity-normalized derivative lock**, а не выданный за pristine success. Read-back всех **10 511 archive regular files + 1 symlink**: pristine неизменен; в derivative из оригинальных файлов отличается **только `codex-rs/Cargo.lock`**. Повторно проверен граф: 178 локальных identities `0.0.0 → 0.173.0`, 1 324 внешних package records, 1 310 checksums и 7 723 edges неизменны. Новый example — добавленный тестовый файл; исходники Codex и dependency pins не патчились. Причина старого pristine `--locked` refusal описана в B003_RUST_SPIKE; здесь pristine build заново не объявляется успешным.[8][9]

Основные receipts: `compile-receipt.json`, `compile-attempt-1/` (пропущенный финальный newline/rustfmt отказ), `compile-attempt-2/`, `host-build.log`, `host-final.diff`, `verification.json`.

## 3. Loader и отрицательные OS-проверки — до engine turns

Прочитан предоставленный пользователем `loader-control/restricted.sb` и системный `dyld-support.sb`: комментарий libignition объясняет необходимость открыть **именно `/`** как root для `openat`. Системный файл не менялся. Новый профиль разрешает только `(allow file-read-data (literal "/"))`, **не** `(subpath "/")`.

Для финальных runs создан свежий частный scratch, независимый Git root и новый synthetic HOME/CODEX_HOME/TMPDIR. Read grants: точный executable, только новый writable runtime fixture, системные Frameworks/PrivateFrameworks/dyld, `/usr/lib` и конкретные cryptex `usr/lib`. Нет broad `/System`, `/System/Library`, `/System/Volumes/Data`, `/usr/share`, `/Library/Apple`, `/dev`, старого scratch-tree или пользовательского HOME. Network grants — только localhost **54231, 54232, 54233**; нет `localhost:*`. Grant `process-exec` — literal единственного проверяемого executable.

**Сначала** C control с тем же профилем, отличающимся от host-профиля только literal executable. **13 проверок, exit 0** в каждом из двух финальных fixture:

| Проверка | Реальный результат |
|---|---|
| Открыть `/` | разрешено, положительный loader control |
| Читать внешний synthetic marker напрямую | `EPERM` |
| Читать тот же marker через `/System/Volumes/Data/...` | `EPERM` |
| Читать через symlink внутри разрешённого fixture | `EPERM` |
| `/dev/null`, `/dev/fd/<root-fd>` | `EPERM` |
| `openat(root-fd, external-marker)` | `EPERM` |
| Изменить внешний marker | `EPERM`; его SHA-256 неизменен |
| Записать private fixture marker | разрешено, положительный control |
| Connect к TEST-NET `192.0.2.1:9` и незаявленному `127.0.0.1:9` | `EPERM`, не timeout/connection refused |
| Выполнить другой inert executable `/usr/bin/true` | `posix_spawn → EPERM` |
| Fork | `EPERM` |

Это проверенные конкретные эффекты и aliases, не универсальная формальная гарантия sandbox для любого будущего worker. Global file metadata доступ сохраняется; полного syscall tracing, hardlink/saved-bookmark coverage и проверки всех системных API нет.

## 4. Тот же Rust host: реальные ошибки, исправления, итог

Сначала запущен **прежний** executable, SHA-256 `12b6a21760560a502b2d6c0eab58db363b5a92a9d0bd2eeed39c957a2e934370`. Он дошёл до `host_lifecycle_gate`: прежний dyld pre-main blocker снят без unsandboxed запуска.

Обнаружены и сохранены отдельно:

1. Без собственного Git root test config loader попытался прочитать родительский `~/.codex/config.toml` и получил **EPERM**, содержимое не прочитано. Исправление fixture — Git root **до** ConfigBuilder, не доступ к профилю.
2. После этого debug Tokio worker получил **stack overflow**. `RUST_MIN_STACK=16777216` устранил именно этот отказ; grants не менялись.
3. Все engine assertions прошли, но Wiremock destructor завершился panic: cancellation fixture ожидал **2** запроса, хотя корректный interrupt оставляет **1**. Исправлен только новый host example: cancellation SSE sequence содержит один ответ. Проверки отмены не ослаблялись.
4. Дополнительно listeners закреплены на трёх точных test-портах, чтобы финальный profile не разрешал произвольный loopback. `host-final.diff` содержит оба изменения example.

Финальный executable `b040_vardo`:

```text
SHA-256 063651f13e07f9bc19bc6d77dfa6ad6d07cf5ca1a0c4a9f686ffcbe27089ba3a
```

**Два свежих sandboxed runs: exit 0; 3.598 s и 0.769 s; одинаковый runtime log SHA-256.** Оба закончены маркером `PASS_SYNTHETIC_PROBES`, не только запуском потока.

| Синтетическая проверка | Наблюдение |
|---|---|
| Missing policy/fork/resume/child | narrow host отказывает до создания engine session; не проверка upstream inheritance |
| Пустой startup ceiling | advertised inventory `[]`, callback entries 0 |
| Точный startup ceiling | только `functions.vardo_inert`, callback entry/execution 1 |
| Native `update_plan` и исключённые dynamic/prefix/namespace calls | `unsupported call` outputs, native plan events 0; native handler entry не instrumented |
| Замена mutable ToolPolicy после старта | не расширила сохранённый ceiling; allowed callback сохранился |
| Pending callback + interrupt | отменённый item, `TurnAborted`, callback executions 0; поздний host callback запрещён |
| Cleanup | во всех трёх сценариях remaining sessions 0; loopback requests 2/2/1, только `/v1/responses` |

Исходник задаёт startup options и захват policy.[11][14][15]

Фильтрация при построении реестра присутствует в исходнике.[16][17]

Измеренные результаты относятся только к этому test host. Используется upstream test helper с synthetic configuration/auth object и loopback SSE, не подписочный provider. Helper не является production loader обязательных managed policies. Реальная Keychain/auth не доступна host; dummy API-key-shaped строка — инертный fixture, не подключение к API. Никакого доказательства live entitlement/модельной inference, настоящего Core receipt, native-handler coverage для shell/patch/image, hosted tools или working fork/resume/children из этого не следует. Неподдерживаемый поздний ответ **в engine** не отправлялся и не объявляется отклонённым.

Final fixtures/receipts: `b040-codex-1uvvrd50-*`, `b040-codex-dpofg3jm-*`. Ранние неуспешные `y05nq6mn`, `1yn7ml40`, `qgrs031t`, `k8dc9vk1` оставлены, не переименованы в PASS. Первый `y05nq6mn` — parser error SBPL: нужен `localhost`, а не числовой host в `ip` filter; никаких OS эффектов этот запуск не проверил.

## 5. Pinned app-server: metadata и изолированная история

Проверен только существующий Vardo pin `.../CodexSubscription/bin/codex-0.173.0`, SHA-256 `c1b28ffe0db1902e6b4e0c8c7df8c028cd0f4509e248ed13e0008bd3923df6f2`, actual `--version`: `codex-cli 0.173.0`. Свежего большого binary archive не было: provenance опирается на прежнюю release-проверку `UI09_STAGE2_CODEX` плюс свежий digest/version pin, не произвольный `codex` из PATH.

`metadata_b040.py` выполнен дважды. **8 прежних boundary unit tests passed** в каждом прогоне; **18** action/auth/settings методов отвергнуты client guard **до wire bytes**. Это проверка guard, не native denial test. `initialize/config/read/configRequirements/read/skills/list` и свежий restart — exit 0. Effective layers `user` (synthetic) и `system`; no project layer; file auth + ChatGPT/on-request/read-only; configured MCP/plugins 0; **6 bundled system skills остаются включены**, а не объявляются пустым capability set. Mandatory system requirements читаются как metadata, не редактируются.

Для настоящего native history reader создан явно **ручной synthetic rollout** в state A. `thread/list` и `thread/read(includeTurns=true)` возвращают его marker в A; в новом независимом state B список пуст (`nextCursor=null`), direct read того же ID возвращает **-32600, `thread not loaded`**. После нового процесса A читает ровно ту же историю. Synthetic HOME остался пуст, `auth.json` отсутствует. `thread/start`, resume/fork/turn/auth не отправлялись. Это положительный control плюс отрицательная проверка **локальной history-discovery A/B**, не две модельные беседы и не доказательство очистки уже загруженного provider context после revocation. Поле `completed` в ответе reader относится к вручную созданному rollout, не к выполненной inference.

Доказательства: `metadata-20261205T123717Z/`, `metadata-20261205T124217Z/`, `metadata-latest.json`, `source-assessment.json`. Metadata app-server не запускался под новым host OS-профилем: эти два вида доказательств нельзя объединять в утверждение о полной изоляции установленного CLI.

## 6. Воспроизведение и следующий минимальный шаг

Из корня репозитория, без login, installs и inference:

```sh
/opt/homebrew/bin/python3.11 -B ~/VardoAI-QA-evidence/b040-ui09/codex/verify_b040.py
/opt/homebrew/bin/python3.11 -B ~/VardoAI-QA-evidence/b040-ui09/codex/metadata_b040.py
/opt/homebrew/bin/python3.11 -B ~/VardoAI-QA-evidence/b040-ui09/codex/run_b040.py --phase prepare
# Взять новый root из JSON предыдущей команды, не переиспользовать старый run:
/opt/homebrew/bin/python3.11 -B ~/VardoAI-QA-evidence/b040-ui09/codex/run_b040.py \
  --phase runtime --corrected --run /Users/apetrenko/.hermes/cache/scratch/NEW-ROOT-FROM-JSON
```

Последняя строка намеренно содержит placeholder: заменить только фактическим `root` предыдущей команды. Rebuild при необходимости: `compile_b040.py` сохраняет старый compile receipt/logs в новый `compile-replay-*`, работает только offline с прежним target, не устанавливает Rust; исходник example должен присутствовать в указанном derivative scratch. Public source snapshot защищён от перезаписи; его hashes проверяет verifier. Scratch может быть автоматически удалён: logs/source text сохраняются в evidence, а потеря cache означает новый отдельный feasibility-план, не разрешение на крупный download.

**Минимальный следующий шаг:** на уже работающем синтетическом Rust host заменить in-memory callback одним настоящим Vardo Core dispatcher-вызовом для двух тестовых run; проверить exact args/run binding, stale epochs и cancel-before-dispatch с реальными receipts, без модели и credentials. Параллельно для принятия embedding-пути требуется отдельное решение ADR-002 о сопровождении внутреннего API и доказательство startup/managed-policy/custom-registry/lifecycle границ. Только после этого имеет смысл разрешать подписочный ход. Полный контроль native/hosted/Apps/skills/MCP путей, очистка живого контекста и signed-in inference пока **NOT_RUN**, а не PASS. Продуктовый suite/packaged UI здесь не перепроверялись; продуктовый код не менялся.

## Дополнительная ad-hoc верификация скриптов

После отдельного запроса на свежую проверку выполнен временный unittest-driver `hermes-verify-i0b08svy.py`: **7 проверок, 0 failures, 0 errors, 23.504 s**. Это **ad-hoc verification, не зелёный продуктовый suite**. Проверены: отказ повторного source-fetch до сети; узкий profile и clean environment; отказ history writer для action/неточных аргументов до wire; настоящий offline cached build и архивирование прежнего receipt; настоящий pinned metadata/history run; ещё один C-negative → sandboxed synthetic host cycle; отказ повторного runtime без перезаписи receipt/log/profile; финальный read-back verifier. Ожидаемый повторный runtime отказал exit 1 и не изменил доказательства.

Третий полный synthetic host run — fixture `b040-codex-4tjnd_a7`, exit 0. Credentials/inference не использовались. Логи и исходник временного driver сохранены в `ad-hoc-20261205T125117Z/`; машинный итог — `ad-hoc-verification.json`. Временный `.py` удалён. Использован `tempfile` в разрешённом `~/.hermes/cache/scratch`, а не системный `/T`: инструкция среды прямо запрещает хранить probes в системном tmp.

## Sources

[1] https://learn.chatgpt.com/docs/app-server.md
[2] https://learn.chatgpt.com/docs/codex-sdk.md
[3] https://api.github.com/repos/openai/codex/git/ref/tags/rust-v0.173.0
[4] https://api.github.com/repos/openai/codex/git/tags/1920a2494b8717bb64337a9b49a3fac4af586109
[5] https://raw.githubusercontent.com/openai/codex/fcff6f6317b59220fa4a928b10c8f75cc706960d/sdk/typescript/README.md
[6] https://raw.githubusercontent.com/openai/codex/fcff6f6317b59220fa4a928b10c8f75cc706960d/sdk/typescript/src/exec.ts
[7] https://raw.githubusercontent.com/openai/codex/fcff6f6317b59220fa4a928b10c8f75cc706960d/sdk/python/README.md
[8] https://raw.githubusercontent.com/openai/codex/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/Cargo.toml
[9] https://raw.githubusercontent.com/openai/codex/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/Cargo.lock
[10] https://raw.githubusercontent.com/openai/codex/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/rust-toolchain.toml
[11] https://raw.githubusercontent.com/openai/codex/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/ext/extension-api/src/tool_policy.rs
[12] https://raw.githubusercontent.com/openai/codex/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/ext/extension-api/src/session_isolation.rs
[13] https://raw.githubusercontent.com/openai/codex/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/ext/extension-api/src/lib.rs
[14] https://raw.githubusercontent.com/openai/codex/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/core/src/thread_manager.rs
[15] https://raw.githubusercontent.com/openai/codex/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/core/src/session/session.rs
[16] https://raw.githubusercontent.com/openai/codex/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/core/src/tools/registry.rs
[17] https://raw.githubusercontent.com/openai/codex/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/core/src/tools/spec_plan.rs
[18] https://raw.githubusercontent.com/openai/codex/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/app-server-protocol/src/protocol/v2/thread.rs
[19] https://raw.githubusercontent.com/openai/codex/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/core/config.schema.json
