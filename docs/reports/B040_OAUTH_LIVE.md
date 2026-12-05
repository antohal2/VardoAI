# B040 / B049 — Firefox OAuth + live LM → Core → verified Markdown

5 декабря 2026, macOS. **PASS ограниченного совмещённого сценария на отдельно обозначенном QA-клоне production candidate `001b3993`. Не PASS неизменённого production package с тестовым CA; полный B049 и B040/MVP остаются PARTIAL. Stage3 не запускался.**

Основной capture: `~/VardoAI-QA-evidence/b040-ui09/oauth-live/attempt-02/`. Один настоящий Send, две реальные inference POST, один разрешённый MCP echo, законченная финальная inference `stop`, отдельное согласие точного Markdown и успешная write receipt. Успешный инструмент/inference ради исправления verifier или скриншотов не повторялись.

## 1. Идентичность и честная граница QA

`E = ~/VardoAI-QA-evidence/b040-ui09/oauth-live/`.

| Пакет | SHA-256 app.asar | Роль |
|---|---|---|
| `../oauth/candidate-01/VardoAI-darwin-arm64/VardoAI.app` | `001b3993a79a0ea85a6c53042c9618aa7c6890c3d3bf15e9ff5a65be06df50da` | Неизменённый исходный production candidate. До/после hash совпал; тестовый CA в него не добавлен. |
| `E/candidate-qa/VardoAI.app` | `c2940759e7bc7174b6b57c7451c2700214f784cbf0d44dd229040e148b0dd43e` | Первая явно инструментированная копия; browser TLS остановился **до** обмена токена/inference. |
| `E/candidate-qa-tls02/VardoAI.app` | `a91229382289302ed009eeead8d2e2804c516e1991a835633b1249527bb4ec35` | Успешный actual runtime `attempt-02`; ASAR hash до/после неизменен, strict/deep codesign подтверждён. |

Клоны созданы **из exact candidate archive**, не из изменяющегося checkout. Независимый verifier сопоставил 3729 исходных archive entries: изменён только `desktop/main.cjs`, добавлен только `desktop/qa-oauth-live-fixture.mjs`. Побайтово совпадают production `desktop/mcp-oauth.mjs`, Core, SDK, UI, native-review, secrets и bundled dependencies. Сверены также 14 физических файлов SDK/modules/native helpers. Подпись ad-hoc, не notarization/Developer ID.

QA seam в main:

- CA передан только двум конкретным constructor instances: `MCPOAuth` и `MCPService`. Renderer config не принимает CA и не получает новых полномочий.
- Browser URL передан только собственному временно скопированному Firefox через content-only WebDriver BiDi, вместо открытия обычного пользовательского browser/profile.
- Случайное synthetic app name установлено **до readiness**, сохранив реальный OS-backed secret service.
- Для фоновой совместимости с параллельной QA40 подавлены `show`/`focus` только окон собственного QA-процесса. Реальные renderer controls, IPC и packaged review-details → Back исполнялись; физический GUI/клавиатура не заявлены.
- Native picker/ответы synthetic. Каждая новая длинная заявка заново проходит disclosure → полный настоящий packaged details renderer → Back → отдельное decision. Изменений Core policy, sender checks, аргументов действий, grants или результатов инструмента нет.
- Provider fetch только наблюдался и пересылался **без замены** URL/options/ответа. Захват на fetch boundary, не packet capture.

Текущий signed executable TLS02: `cd23c312d513f272eee59fa5a2caf1e3bcba6711f63e04411760755135b10fec`. В исходном TLS02 build manifest остался stale hash executable первой QA-копии: `4969e79fe7755356d03e0debcab51f90c5b475cec01fbd0a6ef56f26c1e4013d`. Его не переписывали. Поэтому **не заявлена raw executable before/after invariance**. Offline проверка временных копий после удаления только code signature дала одинаковые production/QA executable bytes: `61219516351c67a895183c816ca04188a8bd9b40c15a8367d69476d8133ed89a`. Exact exercised ASAR до/после проверен отдельно. Будущий TLS setup recomputes executable hash после signing.

## 2. Настоящий Firefox, NSS и TLS без bypass

Использована временная копия уже установленного подписанного **Firefox 161.0**; executable SHA-256 `5558b88e326be4e5a0106f204fc143fb4a32fd0a8f0c66925d788adc687a1c66`. Обычный Firefox и его профиль не открывались инструментами и не изменялись. Копия запускалась `--headless --no-remote --profile <fresh> --remote-debugging-port=0`; BiDi capability **`acceptInsecureCerts:false`**. System-access/browser chrome privileges не включались.

NSS **3.135** и NSPR **4.41** взяты из проверяемых Homebrew bottles, извлечены только в private scratch, **не установлены в Homebrew prefix**. Их URL/хеши записаны в build manifests. `certutil -N --empty-password -d sql:<fresh-profile>` создал исключительно новый synthetic DB; `certutil -A ... -t C,,` добавил только временный root CA. Это не user password и не импорт из пользовательского secret store.

Проверено в этом же заходе:

| Проверка | Реальный результат |
|---|---|
| Production packaged `oauthFetch` без injected CA | `MCP_OAUTH_TLS_OR_NETWORK`, **0 issuer HTTP rows**. |
| Firefox в отдельном свежем профиле без CA | `SEC_ERROR_UNKNOWN_ISSUER`, `acceptInsecureCerts:false`, **0 issuer HTTP rows**. |
| Firefox с CA только своего NSS profile | Настоящая цепочка root → отдельный `CA:FALSE` leaf, SAN `IP:127.0.0.1`; consent HTML получен по TLS. |
| Consent | Настоящая browser-кнопка `Approve synthetic echo` нажата через BiDi. До нажатия **0 token requests**. Это automated synthetic consent, не человеческий выбор. |
| OAuth SDK | Discovery → `S256` challenge → browser redirect → host state/iss callback → **один PKCE-validated authorization-code exchange** с точным resource. Официальный SDK **1.32.1** в packaged client primitives и fixture server. |

Нет `NODE_TLS_REJECT_UNAUTHORIZED=0`, certificate-error handler/ignore, insecure browser capability, Keychain trust changes, global CA либо разрешений на user profiles. CA private keys создавались только fixture и удалялись при её закрытии. Public CA PEM сохранён как evidence. Browser profiles целиком удалены после закрытия процессов: authorization code может штатно попадать в browser history/session, поэтому такие файлы **не экспортировались** в evidence.

Пять настоящих screenshots: Firefox consent/callback и три packaged app состояния. Скриншот completed подтверждает terminal task card; отдельное открытие artifact viewer не выполнялось и не засчитано. Markdown проверен независимо на диске.

## 3. Одна совмещённая цепочка

- LM: `http://127.0.0.1:1234`, `qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive`, temperature `0`.
- Run: **`b54b10d4-02a6-4a7a-814d-9cf76d46ce2c`**.
- Dialog: `fdbfd1f8-3866-453b-af0f-c4451a5c94e8`; local-model connection `f3cf0fd7-0bba-4ff2-a8c6-3df9ece6794a`. Durable binding отдельно сверена с точными model/origin/project.
- OAuth MCP connection: `579f10a0-2db2-4a8a-9ee1-b91b19852095`; это **другая** идентичность, не model connection.
- Provider call ID: `LkzRLivZIfOZQBVMq8VmormNxodesC4M`.
- MCP operation: **`1a4634ce-603c-497d-815e-e2a2dc031228`**.
- Action digest: `45a50fd7205ac5528d3c30babe82dc15cdcfda26fd2cb820bad6eafa6aacac83`.
- Write invocation: `1a7fc81d-8957-4f6f-b8f4-d4ed22db7d46`; successful write receipt: **`9ff87787-187e-4295-95a6-6b6f8fb7eb71`**.

| Этап | Наблюдение |
|---|---|
| Project/dialog/source | Созданы через реальные controls в новом synthetic profile; `source.txt` содержит только публичный synthetic marker. |
| Политика | `files_read=allow`, `mcp_call=ask`, `files_create_markdown=ask` заданы отдельно через host-confirmed flow. OAuth/connection trust не создают tool permission. |
| Protected discovery | Аутентифицированные initialize → initialized → tools/list; negotiated **2025-11-25**. До model action handler не вызывался. |
| Model proposal | Первая реальная POST получила `finish_reason=tool_calls`, ровно один `mcp_selected_echo({text:"B040_OAUTH_LIVE_001B_PUBLIC"})`. |
| Удержанный exact ask | **0 tools/call requests, 0 handler deliveries** до synthetic affirmative. |
| Core execution | Один аутентифицированный tools/call и одна фактическая SDK echo delivery; receipts **prepared → dispatched → succeeded**. |
| Tool result / final inference | ModelToolResult совпадает по call/operation/action digest и точным structured/text bytes с provider tool-result. Вторая реальная POST имеет `tools=[]`, `tool_choice=none`, ответ **stop**, непустой и содержит фактически возвращённый marker. |
| Markdown | Отдельный native review содержит точные path и **полный Markdown**; write receipts prepared → authorized → dispatched → succeeded. Run **Завершено**. |

Финальный model text: `The mcp_selected_echo tool returned {"text":"B040_OAUTH_LIVE_001B_PUBLIC"}.` В исходном ответе JSON заключён в Markdown backticks. Сохранённый файл также содержит source hash/lineage и точный Verified tool result.

**Итого fresh lane:** 1 Send; 2 completion POST/HTTP 200; 1 PKCE exchange; 1 handler delivery; 1 подтверждённый Markdown; 3 durable Runs (OAuth setup, connect, model) / 82 events. **Refresh в этом live capture: 0** — не приписан из других тестов.

## 4. Независимый readback

`tests/b040-oauth-live-readback.mjs` provider-free открыл закрытую SQLite read-only и независимо проверил:

- `quick_check=ok`, полные rows Runs/events/dialog bindings против capture;
- action/configuration digests, project/Run/connection/catalogue/revision bindings и receipt sequences;
- исходные fetch body Base64/SHA, точные response SHA, выбранную модель, tool calls/results, terminal finish reason;
- auth/PKCE/consent server observations, фактическую handler delivery, receipt-backed structured result;
- write invocation/receipt → creator/project/artifact lineage → сохранённые bytes → **оригинальные disk bytes и device/inode identity**;
- exact production/QA archive identities, runtime/physical parity и screenshot/CA hashes.

Два последовательных offline запуска дали **byte-identical `readback.json` и `readback-repeat.json`**, 0 новых provider requests. Дополнительный Python/sqlite3 readback независимо подтвердил все Runs/events, database hash и оригинальный artifact hash (`python-readback.json`).

`tests/b040-oauth-live-verifier-controls.mjs`: **10 checks** — один неизменённый capture принят, 9 corrupted variants отклонены (TLS bypass, held delivery, missing receipt, foreign project, final length с согласованным hash, незакрытый Keychain item, отсутствие consent, неполный native write review, испорченные artifact bytes). Это **offline mutations**, не дополнительные реальные failed model Runs.

| Evidence | SHA-256 |
|---|---|
| `attempt-02/evidence.json` | `38c6b4ddeff523f6b54c9434bae1af6d3d51d412f81138a1b2f29f96c44ab582` |
| `attempt-02/vardo.sqlite` | `9133cb8e7e777f0d7b882974f2a815734416179ef00d6558044aa4d7f4dfd5a9` |
| `attempt-02/readback.json` | `fb38a5b8140c47be6b8bea7005a61cf7291aaca038dce509ba5e19ef2df89654` |
| `attempt-02/artifact.md` и оригинал | **`2a3de9accae049ccb703ce0f809413ce6eb817d727ba850ff61be640ba759607`** |

Настоящие native operations: 1 availability, 1 encrypt, 7 decrypt observations; sync fallback запрещён. Secret scanner до уничтожения canaries проверил capture, provider requests/responses, process output и 61 regular profile/project file до 8 MiB: **0 совпадений UTF-8/UTF-16LE/Base64/hex**. Symlinks/socket files и >8 MiB исключены; screenshots OCR NOT_RUN. Это bounded scan, не гарантия zeroization/OS-memory secrecy.

`cleanup.json`: временные Firefox.app/NSS tools и тестовые browser profiles удалены с absent readback; owned app и оба Firefox main PID — **ESRCH**. Исходный установленный Firefox executable hash совпал. Удалён только точный synthetic Keychain item; find → delete → find статусы **0 → 0 → 44 / ABSENT_VERIFIED**. Никаких Mail/FakeMail/accounts/user tokens, global trust, commit/push либо изменения старого evidence.

## 5. Сохранённые неуспехи и исправления

1. Setup сначала ошибочно передавал directory/leading-slash entry `/core` в ASAR `extractFile`; затем NSS help exit `1` ошибочно счёл runtime failure. Diagnostic continuation через platform `/bin/sh` потерял `DYLD_LIBRARY_PATH` и получил dyld symbol failure. Исправлен только test setup: file-only relative ASAR paths, прямой spawn certutil и ожидаемый help exit. Это было **до app/browser/OAuth/model запуска**; `setup-01-failure.json`, `setup-02-preflight-failures.json`.
2. **Actual `attempt-01`** на `c294…`: native review/discovery состоялись, Firefox не смог открыть authorization endpoint. Сохранены SQLite/evidence/process/browser logs; **0 PKCE/token exchanges, 0 completion POST, 0 handler delivery, 0 artifacts**. Независимый `attempt-01/readback.json` подтвердил один остановленный OAuth Run / 6 events. `evidence.json` SHA `d2aeb362bc931471e220a30377ca9ac5f7aba351405c8e3056adfa71012fd285`.
3. Не повторяя inference, browser-only metadata diagnostic локализовал **`MOZILLA_PKIX_ERROR_CA_CERT_USED_AS_END_ENTITY`**: прежняя synthetic fixture использовала один `CA:TRUE` certificate и как root, и как server leaf. Добавлен отдельный `CA:FALSE` leaf **только в новом QA fixture**. Browser-only `browser-diagnostic-02.json` подтвердил TLS PASS, после чего выполнен новый `attempt-02`. Исходные fixture/evidence из предыдущего OAuth lane не изменены; production bug не обнаружен.
4. Первый offline verifier остановился на stale signed-executable hash TLS02 manifest; второй — на своём ошибочном требовании literal tool name в native write text. Сохранены `readback-01-failure.json` и `readback-02-failure.json`. Исправлены **только verifier/setup**: отдельная текущая Mach-O observation/unsigned comparison и точные path/full-Markdown assertions. Старые manifests/capture не редактировались, успешный model/tool Run не переигрывался.

Дополнительно выполнены существующие OAuth source/evidence tests: **29 passed, 0 failed, 0 skipped** (`node --test tests/mcp-oauth*.test.mjs`). Это отдельные local fixture/component checks, не новые browser/model цепочки. Полный suite/QA40 matrix принадлежит parent и данным отчётом не объявлен выполненным.

## 6. Файлы, повторение и оставшиеся gates

Production sources не менялись этим lane. Новые test utilities: `tests/b040-firefox-nss.mjs`, `b040-oauth-browser-diagnostic.mjs`, `b040-oauth-live-{setup,tls-setup,packaged,readback,verifier-controls}.mjs`; данный report. Одноразовый setup continuation сохранён только в `E/executed-harness/`. Там же — точные runner/helper успешного capture и конечные setup/verifier files с явно описанными post-capture metadata/verifier corrections; это не утверждение, что исправленный setup был исполнен при старом capture. В current setup перенесён проверенный separate-leaf recipe; новая сборка после этой consolidation не заявлена как ещё один acceptance run.

```sh
cd /Users/apetrenko/dev/VardoAI
export TMPDIR="$HOME/.hermes/cache/scratch"
E="$HOME/VardoAI-QA-evidence/b040-ui09/oauth-live"
# Offline: не открывает приложение/browser и не делает provider requests.
node tests/b040-oauth-live-readback.mjs "$E/attempt-02/evidence.json" "$TMPDIR/oauth-live-new-readback.json"
node tests/b040-oauth-live-verifier-controls.mjs "$E/attempt-02" "$TMPDIR/oauth-live-new-controls.json"
# Новый actual attempt — только при необходимости, никогда не в старый каталог:
# node tests/b040-oauth-live-packaged.mjs /absolute/fresh-build.json /absolute/NEW-attempt
```

Сохранённые ephemeral browser/NSS пути уже удалены, поэтому прежний build manifest — identity evidence, **не обещание повторного live запуска без нового setup**. Для нового setup нужны разрешённая временная Firefox copy, NSS tools, новый output и synthetic namespace; старый production candidate по-прежнему не принимает self-signed CA через UI.

**Не закрыто:** uninstrumented ordinary-candidate scoped CA provisioning; remote HTTPS/real issuer/accounts; full SDK Client transport (использованы официальные OAuth primitives, MCP RPC client остаётся bounded); DCR/multiple issuers/optional `iss`; persistent credentials/restart; server-driven 401 reauthorization; полный lifecycle/pagination/schema matrix; modern `2026-07-28` и отдельный OAuth live на legacy `2025-06-18`; Mail/Codex interoperability; physical browser/native keyboard/VoiceOver; OS sandbox/distribution/notarization. Эти границы не расширены и DoD B049 §7 не сужен ради PASS. Следующий шаг — отдельный согласованный compatibility slice, а не новый повтор уже успешного echo.
