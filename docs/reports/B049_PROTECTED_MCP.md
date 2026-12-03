# B049 — protected HTTP MCP: bounded Bearer lane

Date: 2026-12-03, host UTC+07. **Bounded local lane PASS; full B049 connection/authentication matrix remains PARTIAL.** No backlog/M0 status changes or commits.

## Result

A real private packaged desktop host imported an ephemeral synthetic Bearer credential through the native-picker path, encrypted/decrypted it with the unchanged native async macOS secret service, discovered tools on an authored protected `127.0.0.1` server, and completed an exact-approved Core call. This is **manual/static Bearer authentication**, not an OAuth client implementation or general protected-server interoperability.

- Report evidence: `B049_PROTECTED_MCP_EVIDENCE.json`; independent read-only verification: `B049_PROTECTED_MCP_VERIFICATION.json`.
- Private final package: `/Users/apetrenko/.hermes/cache/scratch/b049-build-SfN6cO/dist/VardoAI-darwin-arm64/VardoAI.app`.
- Package uses Electron **45.6.0**, an ad-hoc signature, a unique **synthetic** app/Keychain namespace, and a staging-only wrapper disabling provider `fetch` **before** the host starts. It does not replace shared `dist` or change production provider code. Production-identity Keychain/update/signing gates are not upgraded.
- Native picker and consent **answers are synthetic**. The UI, IPC sender checks, Core, HTTP socket, protected server, async OS encryption/decryption, SQLite history and restart are real. No real service account or mailbox was used; no external service was mutated.

## Requirements read

`HERMES_START.md`, `AGENTS.md`, `docs/00_DECISIONS.md` (U20 and trust boundaries), `docs/01_PRODUCT_AND_MVP.md`, B049/B018 acceptance, `docs/04_EXTENSIONS.md` §7, ADR 006, existing MCP/secret service/host and packaged tests. The requested lane does not alter the parallel B045 provider run/catalog implementation.

## Implemented contract

Unauthenticated configurations remain unchanged: omit `auth`. Protected configuration is exact-schema, for example (the reference is **not** a credential value):

```json
{
  "transport": "http",
  "url": "http://127.0.0.1:1234/mcp",
  "protocolVersion": "2025-11-25",
  "allowInsecureLoopback": true,
  "auth": {"type": "bearer", "credentialRef": "pending"}
}
```

1. Select the intended project and enter nonsecret endpoint/revision configuration. Click **Импортировать Bearer из приватного файла…**. `pending` is replaced with a host-generated opaque reference after import.
2. A native review displays project, exact endpoint, revision, auth type and plaintext-loopback exception. A native picker selects one owner-only regular credential file (no symlink, group/other access or unbounded read; 16–4096 bytes, Bearer token alphabet, no newline). No renderer-supplied filename or plaintext credential API exists. The chosen file is not automatically deleted in production; the review explicitly says to remove it separately. The acceptance harness creates a synthetic 0600 file and removes it immediately after import.
3. Main-only `MCPCredentials` binds ciphertext/reference to project, **exact URL**, protocol revision and Bearer type. Storage is encrypted **in host memory for this application session**, using the existing OS-backed async secret service; no plaintext fallback or persistent credential database is introduced. Decryption reads Electron's native-shaped `{result, shouldReEncrypt}` object. Import buffer/ciphertext buffers are cleared where owned; this is not a guarantee of V8 string-memory erasure.
4. Connecting still requires separate native trust of exact connection/configuration digest. Importing a credential does not connect, discover or grant tools. Every invocation retains schema validation, Core policy, fresh exact native approval, epochs, project/run binding, receipts and final pre-wire checks.
5. Every HTTP POST (including notifications and unsupported capability replies) resolves the scoped credential in main. DELETE teardown is best-effort, bounded and authenticated while the credential remains valid; revoked credentials cannot authorize teardown. Redirects, challenge metadata fetches, token refresh, DNS/proxies and authorization fallbacks are not followed.
6. Credential resolution introduces an await; authority/cancellation/approval lifetime is checked again after it. The actual wire-dispatch marker distinguishes pre-wire refusal from an unknown effect after dispatch. Async authorization slots count toward the existing four-request transport bound, including hostile SSE server-request floods.
7. Credential revoke removes the reference, clears owned ciphertext, aborts/removes **all** its project-bound connections, and rejects late decrypt results. Connection-only revoke remains distinct. Closing during encryption cannot resurrect a credential. Restart does not restore credentials, trust, live catalogues or replay effects.
8. Server errors/challenges do not become diagnostic strings. Exact full-token reflections in JSON/SSE payloads or session headers are rejected before metadata/results can reach the renderer/journal. This is not a general-purpose DLP or malicious-encoding guarantee; the exact endpoint remains an explicitly trusted credential recipient.

## Connection/authentication matrix

| Connection / auth | Revision | Observed result and limit |
|---|---|---|
| Authored stdio / none | 2025-11-25, 2025-06-18 | PASS in focused current wire/Core regression tests; fixed child environment retained; no authenticated stdio added |
| Authored IPv4 loopback HTTP / none | both legacy revisions | PASS in focused current regression tests, including JSON/SSE, pagination, errors, cancellation and revocation |
| Authored IPv4 loopback HTTP / manually provisioned Bearer | 2025-11-25 | PASS: real packaged host, real async OS secret service, UI import/connect/call/revoke/restart |
| Authored IPv4 loopback HTTP / manually provisioned Bearer | 2025-06-18 | PASS: real wire/Core with injected ephemeral host resolver; joined OS-backed packaged test for this revision **NOT_RUN** |
| Protected JSON and SSE success / full-token reflection / flood | legacy bounded client | PASS in focused tests; no secret values retained in fixture request records |
| IPv6 numeric loopback | accepted legacy configuration | **NOT_RUN** on IPv6 sockets; IPv4 evidence is not IPv6 acceptance |
| Actual existing Mail MCP | intended candidate | **NOT_RUN**; no mailbox/account/real server invoked; authored fixture is not Mail interoperability |
| Remote HTTP or HTTPS, including provider-specific MCP URLs | planned remote configurations | **NOT_RUN** against a service; rejected by current endpoint validator. No silent broadening of endpoint/TLS policy |
| OAuth 2.x/OIDC/PKCE, discovery, refresh, browser login | planned auth | **NOT_RUN / unsupported**; no official SDK integration. Static Bearer success is not OAuth acceptance |
| HTTP Basic, arbitrary API-key/custom headers, cookies, mTLS | other auth types | **NOT_RUN / unsupported**; no generic headers/auth escape hatch |
| stdio credentials via env | future configuration | **NOT_RUN / unsupported**; no secrets injected into child environment |
| Modern MCP 2026-07-28 | future revision | **NOT_RUN / unsupported**; existing explicit revision rejection preserved |
| Provider-driven MCP via LM Studio/Codex | parallel B045 lane | **NOT_RUN here**; no provider inference/catalog/run work changed by this lane |
| Production-identity Keychain, Developer ID/notarization/update continuity; real locked/denied OS backend | deployment prerequisites | **NOT_RUN here**. Synthetic-namespace OS success does not close earlier B005/deployment gates |

## Verification

Only changed-path/focused MCP checks were run; **no full suites**.

```sh
node --test tests/protected-mcp.test.mjs tests/mcp-credentials.test.mjs tests/mcp-auth.test.mjs tests/mcp.test.mjs
node scripts/package-protected-mcp.mjs
node tests/protected-mcp-packaged.mjs /Users/apetrenko/.hermes/cache/scratch/b049-build-SfN6cO/B049-build.json
node tests/verify-protected-mcp-evidence.mjs
```

- Focused tests: **36 PASS, 0 FAIL**. Cases cover existing none/stdin transports plus protected revisions, authenticated teardown, invalid config/auth/URL, absent backend, host trust, errors/redirect refusal, JSON/SSE reflection, async authorization flood bounds, post-dispatch cancellation/no replay, epoch change during credential resolution, scoped/revoked/late decryption, shutdown during encryption, private-file/symlink/permission checks and stale native picker context.
- Packaged checks: **12 PASS**. Foreign WebContents cannot import; forged authority fields fail; native import uses real async OS crypto; trust denial sends nothing; actual UI discovery/call succeeds; policy/exact approval denials send no tool call; foreign-project references fail; a fresh call works after policy epochs change; credential revoke during pending approval prevents dispatch and reconnect; restart rejects old reference without wire traffic.
- Packaged fixture saw **5 authenticated POSTs**: initialize, initialized, list, and two allowed calls. No raw Authorization/session/request headers or credential values are saved as evidence. Revocation invalidated the credential before teardown, so this packaged trace correctly contains no authenticated DELETE; separate focused protected teardown tests exercise that path.
- Secret-value scans passed for renderer text/input values, UI state, native dialog details, request metadata, durable events/runs and captured process output. The private import file is absent. Exact synthetic Keychain wrapping-key cleanup was followed by a metadata-only lookup proving that exact test item absent; no production Keychain item or ACL was changed. Prior exploratory B049 synthetic namespace was also cleaned.
- Independent verifier checked **10 exact staged/archive hashes**, current source parity (the wrapper delegates to a byte-identical copied main), ad-hoc deep/strict signature, fixture counts, unique case count, scan assertions, absent credential file and absent exact synthetic Keychain item. Shared packaged archive remained unchanged during private packaging.
- Real OS readiness was **READY** in the final evidence. No genuine OS/auth prerequisite was hidden or replaced with a synthetic success. Backend-unavailable behavior is a separate synthetic unit test, not a real locked-Keychain claim.

During implementation, expected red tests exposed missing protected configuration support, shutdown-during-encryption resurrection and async-auth flood accounting; each was fixed and rerun. An initial packaged harness failed when its main-process evaluation used an unavailable global `require`; it was corrected to `createRequire` and the final private package/harness/independent verifier passed. These were not external authentication failures.

## Files and remaining work

Modified: `core/mcp.mjs`, `core/mcp-client.mjs`; small MCP-only integration hunks in `desktop/main.cjs`, `desktop/preload.cjs`, `desktop/index.html`, `desktop/ui.js`; MCP documentation/ADR. Added: `desktop/mcp-credentials.cjs`, `desktop/mcp-auth.mjs`, private package script, authored protected fixture, focused credential/import/transport tests, packaged harness/verifier and this report/evidence.

Full B049 acceptance still requires deliberately scoped real intended-server compatibility and a separate remote/OAuth/SDK design/verification. No raw token, account login, external mutation, provider substitution, dependency installation, commit, backlog or M0 edit was performed by this lane.

## Primary technical references consulted

- MCP 2025-11-25 authorization specification: `https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization`. Its OAuth discovery/token requirements are **not implemented** by this static Bearer lane; no OAuth compliance is claimed.
- Electron safeStorage API: `https://www.electronjs.org/docs/latest/api/safe-storage`. Async macOS OS-backed encryption and the native decrypt result object were checked against this reference and exercised in the private package. No synchronous/plaintext fallback was introduced.
