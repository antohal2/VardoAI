# B018 — bounded MCP client

## Outcome and acceptance boundary

Implemented and exercised a **Core-owned, user-controlled legacy MCP tools path** in the real packaged macOS application: main/panel → actual IPC sender/main-frame gate → native connection trust → project-scoped discovery → shared Core policy + exact native call approval → real stdio or numeric loopback Streamable HTTP → durable action/receipt and bounded result.

**PASS for this bounded local-fixture slice, not full MCP/MVP acceptance.** No authenticated/remote server, Mail MCP, official SDK, modern-era protocol, general resource/conflict resolver or provider-driven MCP execution was validated or enabled. The broader targets in `04_EXTENSIONS.md` remain targets; [ADR 006](../adr/006_BOUNDED_MCP.md) records the deliberately small implementation choice. Backlog and M0 are unchanged; no commit was made. Existing untracked `IDEA.md` was left alone.

## Official revision verification

Official documents were retrieved on **2026-12-02**, not inferred from memory or a package's “latest” label:

| Revision | Actual transport verification | Result |
|---|---|---|
| `2025-11-25` | Real subprocess stdin/stdout; loopback HTTP JSON discovery + JSON and POST-SSE results | PASS in transport tests; HTTP also exercised through packaged form |
| `2025-06-18` | Real subprocess stdin/stdout; loopback HTTP discovery/call/session headers | PASS in transport tests; stdio also exercised in packaged app |
| `2026-07-28` | Official versioning page checked: modern per-request metadata, not legacy initialize | Deliberately UNSUPPORTED; rejected before transport startup |
| Other revisions, old HTTP+SSE | No auto-detection/downgrade/fallback | UNSUPPORTED |

Primary references:

1. [2025-11-25 lifecycle](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle) and [2025-06-18 lifecycle](https://modelcontextprotocol.io/specification/2025-06-18/basic/lifecycle): initialize, negotiated revision/capabilities, initialized notification, timeouts and transport shutdown.
2. [2025-11-25 transports](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) and [2025-06-18 transports](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports): newline stdio, single-message POSTs, JSON/SSE responses, session/protocol headers and DELETE.
3. [2025-11-25 tools](https://modelcontextprotocol.io/specification/2025-11-25/server/tools): catalogue/input/output schemas, text/structured content, distinct protocol errors and `isError` tool results; annotations are not grants.
4. [Pagination](https://modelcontextprotocol.io/specification/2025-11-25/server/utilities/pagination): opaque cursor continuation, missing cursor ends enumeration.
5. [Authorization](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization): HTTP authorization is an optional additional mechanism, not proved by an unauthenticated transport connection.
6. [2026-07-28 versioning](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning): modern/legacy are different eras. This client is explicitly **legacy-only**, not dual-era or “latest”.

No third-party server or fetched executable was run. The two legacy revisions are pinned per connection; a different initialize response fails closed, even if it is another implemented revision. Reconnect with an explicit new configuration instead of silently changing approved semantics.

## Implementation and authority

- `core/mcp-client.mjs`: bounded wire client, real `spawn` pipes (not utilityProcess stdin), JSON-RPC correlation, legacy handshake, JSON and POST-SSE, session/version headers, cancellation notifications, timeouts and shutdown.
- `core/mcp.mjs`: private connection map; host-created IDs; selected-project catalogue, config fingerprint and observed server info; strict schema/argument/result validation; immutable exact actions; current epochs/cancellation/revocation; Core authorization and receipts.
- `core/policy.cjs`: `mcp_call` shares existing policy evaluation, including global-deny precedence. Consent resource is the selected project, not an asserted server resource. Project/global rules are the useful scopes here; server effect/resource declarations do not create filesystem capabilities.
- `desktop/main.cjs`, preload/form/UI and package allowlist integrate the actual application. Only the existing trusted main/panel main frame can request connect/call/revoke. Project and run identities come from Core, not a payload. Extra authority/auth fields are rejected. Raw clients, grants, server callbacks and model APIs are not exposed.
- Connection trust and call consent are separate native default-deny reviews. Trust shows exact configuration + digest and permits **server startup and discovery**, which itself runs trusted executable code. Every tool call needs a new exact native approval, including allow/autonomous mode. Declared `readOnlyHint` is intentionally ignored for authority/effect classification.
- Call digest binds connection/config digest, protocol revision, observed server version, full bounded catalogue revision, project/run/operation, exact cloned arguments and context/capability epochs. Mutable request data cannot replace approved arguments. There is no await/callback between the final authorization guard and the request write initiation.
- Policy/epochs, cancellation, connection revocation and catalogue invalidation are checked after awaited approval/journaling and before dispatch; results are rechecked before success. A dispatch receipt is **durable dispatch intent**, not proof of delivery. If its callback revokes access, the terminal receipt is `cancelled_before_dispatch` and no request is sent.
- Unknown server requests receive JSON-RPC `-32601`; ping is answered. Sampling, elicitation, roots, task execution and model-direct execution are not offered. Instructions, descriptions, icons, tool annotations and results cannot issue permissions or trigger fetching/commands. Only text/structured data reaches the display through `textContent`.

## Exact support and bounds

| Area | Implemented behavior / restriction |
|---|---|
| Connection configuration | Exact stdio `{transport,command,args,cwd,protocolVersion}` or HTTP `{transport,url,protocolVersion}`. No shell command string, supplied approvals/origin/project/run, environment/auth/header fields. |
| stdio startup | Absolute canonical regular executable, explicit ≤64 string args (≤4096 code units each, no NUL), canonical directory cwd, `shell:false`, detached managed group, real stdin/stdout pipes. Cwd need not be a project root; neither cwd nor project binding confines ambient process access. |
| Environment | Host supplies only `PATH=/usr/bin:/bin`, `LANG=C`; no inherited HOME, NODE_OPTIONS, provider credentials or secret refs. Packaged macOS additionally injected `__CF_USER_TEXT_ENCODING`, recorded honestly in evidence. The fixed env is not credential isolation from the filesystem/OS. |
| stdio framing | Newline-delimited JSON-RPC; bounded pending buffer, strict JSON/envelope/correlation, stderr drained/discarded rather than logged or treated as protocol. Excessively coalesced stdout exceeding the buffer cap is rejected even if individual frames might have fit. |
| HTTP endpoint | Only parsed numeric loopback `127.0.0.1` / `[::1]`, plain `http:`, non-default explicit port, no URL userinfo/query/fragment. Exact endpoint is shown in native trust and catalogue. No hostnames/DNS lookup, remote endpoints, HTTPS, redirects, cookies/proxies/custom headers or endpoint fallback. Local plaintext is an explicit per-connection trust choice, not global TLS disabling. |
| HTTP wire | One message per POST; both Accept content types; JSON responses or POST SSE; initialized/response notifications expect 202. Session ID retained privately, validated printable ASCII ≤256, sent on subsequent requests with pinned protocol header; bounded best-effort DELETE on close. No session ID exposed in production renderer state/logs. |
| HTTP gaps | No idle GET SSE, reconnection/polling, Last-Event-ID resumption, stream retry handling or automatic session restart. A 404 is `MCP_SESSION_LOST`, requiring explicit new connection, not silent action replay. Servers requiring those facilities are outside this compatibility slice. |
| Discovery | All pages must succeed before publishing a catalogue; opaque cursors ≤4096 chars, ≤16 pages, ≤100 tools, duplicate names/cursor cycles refused. Catalogue ≤1 MiB aggregate JSON, no partial-success catalogue. Server name/version and schema catalogue hash observed, not server-code authenticity. |
| Schema | Existing explicit SDK JSON Schema 2020-12 subset: `type`, `properties`, `required`, `additionalProperties:false`, `items`, `enum`, `maxLength`, `maxItems`, optional exact `$schema` dialect. Object schemas require explicit properties/required, even empty. No `$ref`, other dialects/combinators/ranges/patterns/descriptions/defaults; unsupported schema rejects the connection, never becomes unconstrained. This deliberately excludes many valid general MCP schemas. |
| Results | ≤100 text content blocks, optional object structuredContent and boolean isError. Validate structuredContent against advertised outputSchema for non-error success. Binary/audio/images/resource links/embedded resources/task handles are not supported or fetched. Unsupported/malformed result after dispatch is unknown, not success. |
| Time/size/concurrency | 262144-byte serialized messages/HTTP response budget and stdio buffer; JSON nesting ≤32, schema nesting ≤16. Request wall deadline 5s, no progress extension. Trust/approval wait ≤30s; exact approval expires before dispatch. One pending request/call per connection, ≤8 live/pending connections; ≤4 concurrent HTTP POSTs per connection (including server-request refusals), ≤4096 incoming protocol events per client lifetime. Startup is a finite sequence of bounded requests/pages, not one overall 5s connect deadline. |
| Catalogue changes | Observed tools/list_changed on stdout or POST-SSE marks the catalogue stale; old grants/results cannot become success and future calls are blocked. Explicit revoke/new connect performs rediscovery and new review. No idle HTTP notification channel: out-of-band catalogue changes are not observed until reconnect. Never assume a fingerprint pins a remote implementation. |
| Shutdown | Close stdio input; bounded wait, TERM then KILL of its managed group if leader remains. HTTP requests destroyed and DELETE has a hard 500ms bound, including endless-response fixtures. Cooperative fixture leader exit/PID disappearance was observed. No promise that detached descendants, abruptly orphaned processes, or remote effects stop. |
| Persistence | Live connection/config/catalogue registries and trust are ephemeral for this application session. The connect run's result **does persist the displayed nonsecret configuration and observed catalogue metadata in history**; it is not an active connection or reusable grant. Actions/receipts and user-visible outcomes go to the existing SQLite journal. Restart starts with an empty live catalogue and cannot replay an interrupted call. Never enter credentials into configuration/argv/arguments; history is not secret storage. |

## Authentication: precisely none

**Supported authentication mode is `none` only**, shown explicitly with the selected endpoint/command. This is separate from application authorization: the shared Core policy and native approvals are implemented; server credential authentication is not.

- HTTP 401/403 returns `MCP_AUTH_UNSUPPORTED`. `WWW-Authenticate` metadata URLs are not followed. No OAuth/OIDC/PKCE, authorization-server discovery, dynamic registration, browser login, bearer/API-key/basic auth, token refresh, mTLS, cookies or secret-service credential resolution is implemented/tested.
- Config fields for headers/credentials/environment are rejected rather than ignored. There is no protected-server success claim or hidden bearer passthrough. Do not put credentials into URL, argv, config JSON or tool arguments. Session IDs are transport correlation, not an authentication implementation.
- No stdio credential environment support. A trusted executable could independently use ambient user credentials or make network requests; that is an OS trust boundary limitation, **not an approved/tested authentication adapter**. This task exercised neither that behavior nor real user secrets.
- Remote HTTPS/authenticated Mail MCP compatibility is **NOT_RUN / unsupported by this slice**, not PASS. A future adapter must resolve OS-backed credential refs in trusted host code, bind credentials to intended endpoints/resources and exercise the real auth lifecycle separately.

## Errors, cancellation and effects

`isError:true` is a valid returned **tool error** (`tool_error` receipt and UI “Ошибка инструмента”), not a successful external action. IPC `ok:true` means the protocol returned a valid result, not that the tool succeeded. JSON-RPC errors remain distinct (`MCP_RPC_ERROR`, `protocol_error` receipt; numeric code retained inside Core client); raw remote error messages/data are not surfaced as authority or logged automatically. An error response does not prove rollback.

Cancellation before dispatch, rejected trust/consent, policy denial, stale epochs and revoked pending grants cannot send a tool request. A late dialog resolution cannot resume abandoned authorization. After dispatch, cancellation, timeout, lost/malformed results, invalid output, stale scope or failed durable success journaling yields `EFFECT_UNKNOWN` / `unknown`. A best-effort MCP cancellation notification is not an acknowledgement of effect cancellation. No automatic retries, reconnection or replay. Already-made effects remain the operator's reconciliation responsibility.

## Executed evidence (2026-12-02)

Environment observed: macOS **27.2.1 / 26B131**, Node **26.3.1**; real packaged arm64 Electron **45.6.0**. Package build ad-hoc signs and verifies `.app`; Developer ID/notarization is not claimed.

- `npm test`: **175/175 PASS**, no skips; includes **21 new MCP tests** and all pre-existing Terminal/proposal/Core/SDK tests.
- `npm run package`: PASS. Explicit allowlist contains both new Core MCP imports.
- `node tests/mcp-packaged.mjs`: **12 scenarios PASS**. Actual HTTP connect/call form and Stop button; real stdio process + on-disk fixture PID/env observation; exact native trust/consent; policy deny; project isolation; revoked held approval/late answer; tool error; authority/auth-config rejection; foreign WebContents refusal; SQLite action-digest verification; runtime/source SHA-256 comparisons; owned fixture PID ESRCH and HTTP DELETE after quit; empty connection catalogue + durable unknown after restart.
- Transport tests additionally exercise **both revisions on both transports**, JSON and SSE call results, server sampling refusal, catalogue-change invalidation, journal/policy callback revocation before wire send, success-journal failure, real five-second timeout/no replay, auth challenge, redirect, repeated cursor, unsupported schema, oversize message, mismatched response ID, late trust after service close, bounded request flood and endless DELETE teardown.
- Unmodified `tests/terminal-packaged.mjs`, executed from an isolated scratch runner with new report destination: **12 scenarios PASS**. Actual Terminal form/stop, managed group observations, timeout, worker crash, explicit detached-survivor limit and recovery retained. The historical B017 evidence was not overwritten.
- `node tests/b018-proposal-packaged.mjs`: **3 packaged synthetic-provider regressions PASS**: separate proposal preserves original, external source edit survives with old snapshot provenance, denied proposal creates nothing. Six authored synthetic provider responses; **not live LM Studio inference**. Original proposal tests/evidence were not modified.
- `TMPDIR="$HOME/.hermes/cache/scratch" VARDO_KEY_PROBE=0 VARDO_LIVE_UI=0 npm run smoke`: PASS, existing packaged main/panel/project restart, SQLite and local synthetic CDP smoke; no Keychain operation or live inference enabled.
- `git diff --check`: PASS. M0/backlog and unrelated `IDEA.md` unchanged; no commit.

Artifacts: [MCP packaged evidence](B018_PACKAGED_EVIDENCE.json), [Terminal regression evidence](B018_TERMINAL_REGRESSION.json), [proposal regression evidence](B018_PROPOSAL_REGRESSION.json), [full-suite log](B018_TEST_LOG.txt), [package/MCP/proposal/smoke log](B018_PACKAGED_LOG.txt), [final programmatic verification](B018_VERIFICATION.json). The final verifier rechecked all reported case counts, every recorded source hash across the three evidence files, MCP action digests, test totals and unchanged protected M0/backlog files. MCP evidence contains exact synthetic wire requests/session headers, injected native reviews, results, independent SQLite records and hashes of the packaged runtime sources compared with the tree. Test fixture servers and native answers are explicitly synthetic; transports/app/processes/filesystem/journal are real. No real Mail, secret, downloaded MCP server, arbitrary offensive tool or model-direct execution was used.

Initial red tests exposed the missing client, wrong-ID rejection propagation, late-trust service-close race, a packaged invocation-journal run-ID omission, a final guard callback race, unbounded concurrent server-request responses and endless DELETE socket retention; these were corrected and rerun. Packaged env observation also showed macOS's extra CF encoding variable, so evidence/test assertions distinguish host-supplied env from OS-added state rather than claiming a nonexistent exact two-key observed environment.

## Reproduction / user path

From `/Users/apetrenko/dev/VardoAI`:

```sh
npm test
npm run package
node tests/mcp-packaged.mjs
node tests/b018-proposal-packaged.mjs
TMPDIR="$HOME/.hermes/cache/scratch" VARDO_KEY_PROBE=0 VARDO_LIVE_UI=0 npm run smoke
```

Open the packaged app (or existing `npm start` for development), choose a synthetic project and expand **MCP · bounded legacy client**. For an already-running authored loopback fixture, enter JSON with exactly `transport:"http"`, its actual `url`, and `protocolVersion:"2025-11-25"`. For stdio, use exactly `transport:"stdio"`, a canonical absolute `command`, explicit string-array `args`, canonical `cwd` and one supported `protocolVersion`. Do not enter credentials. Review the native trust dialog before startup/discovery. Select the connection, tool and schema-conforming JSON arguments; a separate native exact-call review precedes dispatch. Revoke the connection to remove its catalogue and stop managed use; changed/disconnected connections require explicit new trust and rediscovery. Investigate unknown effects independently before any deliberate new action.

This completes the requested bounded implementation/evidence work. Broader SDK, auth, persistence, full-schema/modern-era compatibility and other M2/MVP gates remain explicit follow-up work; no backlog promotion is performed here.
