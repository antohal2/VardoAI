# B040 / B049 — bounded OAuth + HTTPS (новые кандидаты)

5 декабря 2026, macOS, UTC+07. **PASS ограниченного OAuth/HTTPS synthetic-среза на новом packaged candidate; B049 в целом остаётся PARTIAL. Это НЕ OAuth PASS неизменной final-120/cbea и НЕ итоговая приёмка B040/MVP.**

Пользователь явно разрешил локальную реализацию OAuth/HTTPS. Выполнены реальный код, официальный SDK 1.32.1, настоящий TLS и OS-backed async crypto, host IPC/Core, положительные/отрицательные сценарии, закрытая SQLite и реальные скриншоты. Нового model inference, реальной почты, внешнего аккаунта/issuer, stage3, commit/push и изменений пользовательских permissions/settings/secrets не было. Acceptance matrix/backlog/ADR не редактировались: ими владеет parent.

## 1. Реализованный контракт

- `desktop/mcp-oauth.mjs`: main-only public-client flow через **реальные OAuth primitives официального SDK**: protected-resource discovery, authorization-server metadata, `startAuthorization`, S256 PKCE, `exchangeAuthorization`, `refreshAuthorization`. Использованы lower-level API, а не SDK `auth()` с неявным recovery/retry. Сам MCP RPC transport остаётся существующим bounded клиентом VardoAI; **полный SDK Client/StreamableHTTPClientTransport не внедрён**. Сервер fixture — настоящий `McpServer` + `StreamableHTTPServerTransport` из того же SDK.
- OAuth connection: `transport:http`, **HTTPS только numeric loopback**, pinned revision 2025-11-25 либо 2025-06-18; `auth:{type:"oauth",credentialRef,issuer,clientId,scope}`. Issuer обязан буквально совпадать с origin endpoint. Extra authority/TLS/redirect/secret fields отклоняются. Старые stdio и вручную импортируемый loopback static Bearer сохранены.
- Bounded discovery: точный resource, один заранее выбранный issuer, same-origin HTTPS authorization/token/revocation endpoints; никаких DCR, OIDC fallback-переходов на другой issuer, proxy discovery либо cross-origin redirects. HTTP 3xx в host OAuth fetch отклоняется. Body/network/callback/credential counts ограничены.
- Public client заранее зарегистрирован; одноразовые state и verifier принадлежат конкретному authorisation attempt. Host сам резервирует случайный IPv4 loopback callback port и случайный path, сохраняет точный redirect; renderer не назначает redirect. Проверяются path/Host/method/state/issuer (`iss` обязателен в данном bounded профиле), отсутствие дубликатов callback-параметров и отмена. PKCE S256 действительно проверяет issuer, а не mock.
- Токены хранятся **только OS-backed ciphertext в памяти host до выхода**, не в renderer/SQLite/репозитории/env. credentialRef привязан к project, endpoint, protocol revision, issuer, clientId и scope. Токены/SDK error bodies не возвращаются UI. Проверяются token syntax/type/expiry/scope. Refresh выполняется до защищённой отправки по сроку токена, без replay MCP action после HTTP 401 либо unknown.
- Ciphertext предыдущих поколений сохраняется ограниченно для подавления отражённых access/refresh tokens, включая Base64/hex; максимум 16 ротаций на ref, затем fail closed/re-authorize. PKCE verifier не сохраняется durable. JS strings в памяти не объявляются гарантированно zeroized.
- TLS использует `https.request`, обычную chain/hostname validation и явное `rejectUnauthorized:true`. В QA **CA передаётся только как host constructor dependency конкретного instance**, не через renderer config и не глобально. Нет `NODE_TLS_REJECT_UNAUTHORIZED=0`, certificate-error bypass, изменения Keychain trust, системного CA store или browser settings.
- `mcp-auth.mjs`/preload/UI/main: отдельная sender-gated OAuth операция, native default-deny review и cancellable scheduler Run; импорт/авторизация не дают connection trust либо tool permission. После каждого await проверяются scope/epoch/cancel. Существующие Core точные action digests, allow/ask/deny, receipts и пред-dispatch guard не заменены. Отзыв credential сначала запрещает локальный доступ/соединение и обрывает pending request; сетевой revoke — отдельный наблюдаемый исход.
- Исправлена найденная parent гонка: `authorization()` освобождает busy-lock **только если данный вызов его приобрёл**. Отказавшие foreign/stale/busy callers не снимают lock другого вызова.
- Remote revoke: `acknowledged` означает лишь успешный ответ RFC7009 endpoint, **не гарантию отзыва всей сессии/family**. При in-flight refresh возвращается **`local:revoked, remote:unknown`**, даже если старые токены были отозваны. 204/205 конструируются как Fetch `Response` с `null` body.

## 2. Идентичность и границы кандидатов

`E = ~/VardoAI-QA-evidence/b040-ui09/oauth/`.

| Runtime | ASAR SHA-256 | Что проверено |
|---|---|---|
| Неизменная `ui09-stage2/final-120/.../VardoAI.app` | `cbea2799457172ff0c91806fa313781a657aae907f4c19d3f38af73adc0e86c1` | Hash и strict/deep codesign повторно подтверждены. Не перепаковывалась, OAuth-результат ей не приписан. Предыдущий static-Bearer/live-LM результат — отдельный `B040_MCP.md`. |
| Обычный новый `E/candidate-01/.../VardoAI.app` | `001b3993a79a0ea85a6c53042c9618aa7c6890c3d3bf15e9ff5a65be06df50da` | Стандартная package command, bundled dependencies, ad-hoc codesign, реальный shell/main/panel/restart smoke. Никаких QA CA/browser globals в этом package. |
| Отдельный synthetic QA `E/candidate-qa-03/.../VardoAI.app` | `48fabdb039d1dfbd03dd08ee7ed38ec182cc3d1b0441c8b6d07fc475a26054d8` | Реальный packaged OAuth/HTTPS + native secrets + Core/IPC; exact archive до/после неизменен, strict/deep codesign прошёл. |

QA-кандидат явно инструментирован **только для dependency injection**: pre-ready случайное app name, fixture issuer/CA/browser, управляемое время expiry, ожидание готовности fixture внутри `whenReady`, запрет provider fetch. Native решения/picker автоматизированы harness, но каждый disclosure → настоящий packaged details window → Back → отдельное decision проходит заново. Политика, sender checks, Core, точные grants и secrets implementation не изменялись. Физические клавиши, VoiceOver и настоящий browser consent здесь не проверялись.

`31-source-parity.json` подтвердил 8 runtime/UI source files обычного кандидата против checkout; у QA те же bytes, кроме явно переписанного bootstrap `main.cjs`. Сопоставлены SDK `package.json`, `client/auth.js`, `server/mcp.js` между root install, исходным `../mail-mcp`, ordinary package и QA package: byte-identical. SDK **1.32.1** закреплён в package/lock. Offline npm cache оказался пуст; выполнен обычный exact-version install с `--ignore-scripts` из registry. Добавлены 87 packages; прежние package versions не обновлены, ничего из прежнего lock не удалено; audit на момент установки — 0 vulnerabilities. Никаких аккаунтов/платных ресурсов это не создавало.

`package-mcp-dependencies.mjs` копирует установленное lock-selected production dependency tree, сверяет package versions, не запускает install/lifecycle hooks при packaging. Подпись только ad-hoc, не Developer ID/notarization. Test CA/private key создаются в private scratch и удаляются при закрытии fixture, системного доверия не получают.

## 3. Реальный packaged прогон

Основной полный capture: **`E/attempt-04/`**, `21-packaged-attempt-04.log`.

| Сценарий | Наблюдаемый исход |
|---|---|
| Отказ native OAuth | `APPROVAL_DENIED`; 0 issuer/resource requests, ref не выдан |
| OAuth через настоящий Settings button | Реальные discovery → authorization redirect → state/iss callback → S256 exchange → async native encryption; только opaque scoped config возвращён renderer |
| Отказ connection trust | `HOST_TRUST_DENIED`; 0 новых `/mcp` requests |
| Connection allow | Аутентифицированные initialize/initialized/tools/list, negotiated 2025-11-25; 0 tool deliveries |
| Core ask deny | 0 handler deliveries; `prepared → cancelled_before_dispatch` |
| Core ask allow | 1 echo delivery, точный `B040_OAUTH_ALLOW`, `prepared → dispatched → succeeded` |
| Refresh + следующий разрешённый вызов | Реальный SDK refresh с подтверждённой rotation/resource binding; 1 echo delivery `B040_OAUTH_REFRESH`, успешная receipt |
| Reflected refresh token | 1 намеренная handler delivery; **0 успешных receipt/results**, UI получил `EFFECT_UNKNOWN`, outcome `unknown`; секретный ответ не сохранён |
| Revoke при удержанном exact ask | До/после отзыва 0 deliveries, cancelled-before-dispatch; попытка позднего affirmative не выдала grant |
| Reconnect revoked ref | `MCP_CREDENTIAL_DENIED`; не восстановил доступ |
| Cancel нового OAuth во время удержанного token response | Реальный scheduler cancel, `CANCELLED`, ref не опубликован |

Итог capture: **9 именованных cases, 11 Runs, 83 events, 5 MCP invocations; 3 handler deliveries ≠ 3 success**: два обычных успешных инструмента и одна намеренная delivery с подавленным отражённым ответом. Новый LM/Codex/provider inference — **0**. Callback issuer подтвердил два PKCE exchanges (завершённый импорт и удержанный затем отменённый exchange); это не два опубликованных credentialRefs.

OS-backed native encrypt/decrypt были настоящими; in-memory AES используется только отдельно помеченными Node unit tests. В основном UI-прогоне зафиксировано 16 metadata-only async crypto observations. До операций имя установлено до app readiness; отдельная точная synthetic Keychain запись действительно создана. После каждого lane удалена **только она**, readback `security` вернул 44 / `ABSENT_VERIFIED`.

## 4. Проверки именно packaged concurrency/revoke/TLS

**`E/packaged-controls-02/controls.json`**, `30-packaged-controls.log`: ещё **10 PASS controls** на том же exact QA ASAR. Production `MCPOAuth` загружен из **app.asar**, не из checkout; реальный native SecretService, реальный SDK issuer, 5 native encrypt и 12 decrypt. Это main-component lane, **не дополнительные sender-gated IPC/model циклы**; 0 MCP handler deliveries.

- Три отдельных three-caller race: owner held decrypt → rejected foreign / stale / busy caller → третий legitimate caller отклонён **до освобождения owner**; затем owner успешно завершился.
- HTTP 204 revoke → local revoked / remote acknowledged.
- Revoke во время настоящего SDK refresh → local revoked / remote unknown; ref не воскрес, поздний результат не создал authorization.
- Неправильные access token, refresh token, token_type, expires_in отклонены без canary в ошибках.
- Без injected CA default TLS отклонил self-signed issuer **до HTTP request**, 0 server rows.

Отдельные Node tests также проверяют resource/issuer/token-origin/state/callback issuer/scope mismatch, cancel и epoch change в token exchange, отражение прежнего access token, current refresh token и границы JSON. Они не выдаются за OS-backed или packaged UI тесты.

## 5. Readback, секреты и скриншоты

`tests/b040-oauth-readback.mjs` независимо открыл закрытую сохранённую SQLite read-only, потребовал `quick_check=ok`, сравнил полные Runs/events с capture, заново вычислил action/configuration digests, проверил project/run/connection/catalogue/protocol/operation bindings и точные receipt sequences. Проверены реальные file hashes скриншотов, native backend/isolation/cleanup и отсутствие ModelToolResult/inference. Два запуска дали byte-identical `readback.json` / `readback-repeat.json`, **0 новых provider requests**. Mutation tests отклоняют denied delivery, ложное remote confirmed, удалённую receipt даже при согласованном e.readback, повреждённый screenshot и failed secret scan.

- `attempt-04/evidence.json` SHA-256: `1ecbebe6fad2abfc72b8ad30ae88c569dcedb414bf30ee94f18507cee4908569`.
- `attempt-04/vardo.sqlite` SHA-256: `3e167ef6a71f8a363e55f107e66fa1066490388be20aac4bc610048f14eb9320`.
- Пока canaries существовали, scanner проверил 59 regular profile files (до 8 MiB каждый), capture/UI/review data и process output: **0 совпадений UTF-8/UTF-16LE/Base64/hex**. Symlinks/socket files и >8 MiB excluded; OCR screenshots NOT_RUN. Это bounded surface scan, не доказательство отсутствия секрета в памяти/OS либо всех возможных encoding.
- **9 настоящих Playwright screenshots** в `attempt-04/`: native review details и 8 состояний client UI. Не mockups и не картинки с синтезированными данными. Native выбор автоматизирован; details window настоящий.
- Дополнительно **6 реальных journal/output screenshots** в `journal-replay-01/`: reopened byte-preserving isolated profile copy того же packaged slot, точные allow/refresh/reflection Runs, раскрытые настоящие technical details и output. Исторический журнал подписан как журнал, модель не подключена. `journal-replay.json` подтвердил **0 новых issuer requests и 0 deliveries**; успешные инструменты ради улучшения изображения не повторялись. Конечный runner больше не зависит от expiring scratch profile: отдельный `journal-replay-03-database-only/` успешно восстановил только durable `attempt-04/vardo.sqlite` в свежий профиль, проверил actual ASAR hash до/после и сохранил ещё шесть скриншотов тех же трёх исторических Runs, снова с нулём запросов/доставок.
- Executed harness copies и packaging helpers сохранены в `attempt-04/executed-harness/`; build snapshot root указан в каждом `qa-build.json`.

## 6. Первые отказы сохранены, не переписаны

1. `01-config-red.log`, `02-sdk-red.log`, `08-host-red.log` — реальные failing feature tests до реализации. Последующие green фиксируют появившееся поведение.
2. `04-core-red.log` — test-only whole-file read/write roundtrip захватил отредактированное инструментом отображение authorization expressions и сломал test syntax; test восстановлен, production source не заменялся redacted текстом. Далее использованы точные patches.
3. `05`–`07` — сначала отсутствовал HTTPS transport, затем harness ошибся названием mode (`balanced` вместо действительного `confirm`) и поздним attachment rejection assertions. Все логи сохранены; исправлены test synchronization/fixtures, policy не ослаблялась.
4. `10`/`11` — two FAIL regression для owner-lock и 204. После owner-only finally / null-body / remote-outcome fix — PASS. `12` — reflected refresh/retired access tests сначала показали actual missing rejection; затем добавлено подавление на host-response boundary и bounded encrypted history.
5. `candidate-qa-01` / `attempt-01`, `candidate-qa-02` / `attempt-02` — QA bootstrap отложил `protocol.registerSchemesAsPrivileged` за readiness. Первый diagnostic был слишком общий; второй сохранил точную причину. Исправлен **только QA bootstrap**, ранняя synchronous загрузка host + ожидание issuer внутри whenReady.
6. `attempt-03` прошёл все сценарии, но regular-file scan попытался stat dangling `SingletonCookie` symlink; сохранён **BLOCKED_OR_FAILED**, а не PASS. Исправлен scanner на regular files; `attempt-04` выполнил свежий полный capture/scan. Старые положительные эффекты не объявлены неслучившимися.
7. `packaged-controls-01` — Playwright evaluate не предоставил callback для dynamic import. Повторный **controls-only** runner загрузил actual packaged ESM через поддержанный Node `createRequire`; `packaged-controls-02` прошёл. Это не подмена checkout-модулем.
8. Обычный smoke первоначально унаследовал системный TMPDIR; конечные smoke/full suite выполнены с явно установленным разрешённым scratch TMPDIR. Старые logs сохранены.
9. Первый database-only screenshot replay (`34-database-only-journal-replay.log`) остановился на существующем hidden article; runner допускал скрытую panel через fallback `firstWindow` (точный выбранный URL в failed capture не сохранён). Исправлен только runner на проверенный `shellWindow(app,false)` с exact main URL/handler readiness; `journal-replay-03-database-only` / `35` прошёл без новых issuer/tool requests. Failed replay не переписан.

## 7. Конечные регрессии и воспроизведение

- OAuth-specific source/evidence tests: **29 passed, 0 failed, 0 skipped**, `25-final-oauth-tests.log`.
- Конечный полный suite с явным scratch TMPDIR: **789 discovered, 766 passed, 0 failed, 23 skipped**, `33-scratch-full-suite.log`. Skips не объявлены PASS.
- Обычный неинструментированный candidate shell/main/panel/restart smoke: **PASS**, `32-scratch-smoke.log`; Keychain opt-in не включён, inference не было.
- Packaged synthetic UI lane: **PASS_BOUNDED_PACKAGED_OAUTH**; отдельные packaged component controls: **PASS_PACKAGED_NATIVE_OAUTH_CONTROLS**.
- `git diff --check`: чисто. Все owned app processes завершены. Backlog, acceptance matrix, installed final app и чужие рабочие файлы не изменены.

```sh
cd /Users/apetrenko/dev/VardoAI
export TMPDIR="$HOME/.hermes/cache/scratch"
E="$HOME/VardoAI-QA-evidence/b040-ui09/oauth"
# Offline: не открывает приложение и не делает network/provider requests.
node tests/b040-oauth-readback.mjs "$E/attempt-04/evidence.json" "$TMPDIR/oauth-new-readback.json"
B040_OAUTH_EVIDENCE="$E/attempt-04/evidence.json" npm test
VARDO_APP_PATH="$E/candidate-01/VardoAI-darwin-arm64/VardoAI.app/Contents/MacOS/VardoAI" npm run smoke
# При свободном GUI. Все outputs должны быть NEW; старые evidence не удалять.
node scripts/package-oauth-qa.mjs "$E/fresh-qa-candidate"
node tests/b040-oauth-packaged.mjs "$E/fresh-qa-candidate/qa-build.json" "$E/fresh-ui-attempt"
node tests/b040-oauth-packaged-controls.mjs "$E/fresh-qa-candidate/qa-build.json" "$E/fresh-controls"
node tests/b040-oauth-journal-packaged.mjs "$E/attempt-04/evidence.json" "$E/fresh-journal-replay"
```

Для ordinary production build: `npm run package -- --out /absolute/NEW/output`; SDK берётся из lock-selected production install. Существующие app/evidence не перезаписывать. Для повторного offline output используйте новое имя — verifier пишет с `wx`.

## 8. Файлы и оставшиеся gates

**Runtime изменены:** `core/mcp.mjs`, `core/mcp-client.mjs`, `desktop/main.cjs`, `desktop/mcp-auth.mjs`, `desktop/preload.cjs`, `desktop/ui.js`, `desktop/index.html`; новый `desktop/mcp-oauth.mjs`. **Dependencies/packaging:** `package.json`, `package-lock.json`, `scripts/package.mjs`, новые `scripts/package-mcp-dependencies.mjs`, `scripts/package-oauth-qa.mjs`. **Tests/harness:** новые `tests/mcp-oauth*.test.mjs`, `tests/b040-oauth-{crypto,fixture,packaged,packaged-controls,journal-packaged,readback}.mjs`. Данный report — новый. Первоначальные `B040_MCP.md`, чужой Codex lane и backlog не редактировались.

**Не закрыто:**

1. Настоящий OS browser + пользовательский OAuth consent и remote HTTPS/provider/account. Здесь test browser честно совершает TLS/HTTP redirect/callback, но не является Safari/Chrome/WebKit пользовательским сеансом.
2. Обычный candidate не получает test CA через UI. Успешный local self-signed fixture требует явно инструментированного QA host constructor; normal app оставлен на стандартной TLS trust validation. UI import host-confirmed per-connection CA либо расширение remote endpoint policy — отдельная следующая реализация/проверка, не скрытая настройка доверия в текущем прогоне.
3. DCR/client metadata documents, несколько authorization servers, cross-origin issuer, optional/missing `iss`, persistent login/credential restart, SDK full-client transport, OAuth server-driven 401 reauthorization, broader protocol/schema/lifecycle matrix. Реализованный профиль ограничен preregistered public-client same-origin loopback и явным finite refresh lifetime.
4. Новый OAuth → live LM → Core tool → финальная inference/Markdown не выполнялся. Предыдущий cbea static-Bearer/live-LM не переносится на новые кандидаты. Нет Mail/Codex compatibility результата.
5. Remote unknown после отмены/потери refresh не разрешён автоматически: без token-family/server-side evidence нельзя доказать уничтожение токена, который issuer мог выпустить после abort. Локальный доступ уже отозван, replay запрещён.
6. Physical keyboard/VoiceOver/browser UX, полная OS sandbox isolation, notarization/distribution и весь B040/MVP acceptance принадлежат отдельным gates.

**Следующий проверяемый шаг:** parent выбирает следующий уже предусмотренный gate — ordinary-candidate host-confirmed scoped TLS provisioning/реальный browser flow либо live-LM поверх нового OAuth candidate. Перед расширением remote-сферы не менять молча bounded endpoint policy или OS trust. Настоящие аккаунты/письма без отдельного разрешения не подключать.

Первичные API/spec: установленный и побайтово сверенный `@modelcontextprotocol/sdk@1.32.1` (`dist/esm/client/auth.js`, соответствующий `.d.ts`, server transport); официальная MCP Authorization revision 2025-11-25. Попытка получить `typescript-sdk/main/docs/client.md` вернула 404, её содержимое не выдумывалось. Proven OAuth/TLS/concurrency/204/bootstrap/journal recipe также добавлен в reference локального skill `electron-policy-acceptance`.
