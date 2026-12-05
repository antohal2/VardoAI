# UI09 Stage 2 · final packaged LM / MCP

5 December 2026. **PARTIAL — bounded B049 transports/auth and B044 negatives pass; both fresh final-package LM verticals are BLOCKED before inference. No overall B049/MVP/M6 PASS.** This report separates the unchanged final review app from earlier candidate evidence. No product edits, installation, real Mail/accounts, credentials, global keys or OS profile changes occurred in this lane.

## Identity and evidence

- Final: `~/VardoAI-QA-evidence/ui09-stage2/review/VardoAI-darwin-arm64/VardoAI.app`; ASAR SHA-256 `224ae910baa3c1ae49e3ae44a21b03f92542afd0d9ad525f04e93ea76d92a94e`. `codesign --verify --deep --strict` succeeded before execution; signature integrity is not notarization.
- Fresh isolated outputs: `~/VardoAI-QA-evidence/ui09-stage2/matrix/final-package-06/`. Harnesses copied from `final-package-05`, not obsolete checkout tests. Each large request is distinguished by its actual ordered button array: first disclosure-only sheet → trusted packaged details → Back → second decision sheet. No summary-keyed reuse.
- Earlier `final-package-01..05` results belong to candidate ASAR `833a00f652de2315ddeed7725feb7c0187d8e05860e575fa8e69353fcf46cc48`, not final `224a…`. Candidate 05 LM source/read/Markdown and auth-component PASS are historical only.

## Earlier zero-POST weather diagnosis

Read-only SQLite and saved fetch evidence from `final-package-05/harness/dist/b049-weather-1CfNWH`: Runs `5b9fcd96-8252-4bc4-8106-fd90dfac48b9` and `b570beca-2dde-423c-9830-7b0db55a3a26` both ended `Ошибка / LM Studio request timed out`. Both durable dialog bindings pin `http://127.0.0.1:1234`, model `qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive`, connection `27732ca1-5684-4143-bc06-e8b9aca3c1b4`. Captured catalogue GETs failed with error code 23 before completion POST; zero POST, MCP action review, delivery or Markdown is **not** an approval denial. The source-read receipts show preflight ran. Independent fresh `curl --max-time 8 http://127.0.0.1:1234/v1/models` also timed out despite a live listening LM Studio process. No service restart/configuration is performed here.

## Final execution matrix

All paths below are relative to `~/VardoAI-QA-evidence/ui09-stage2/matrix/final-package-06/`. GUI launches began at **18:34:17 (+07)**, after the requested exclusive keyboard-QA interval. Native answers/timing are synthetic; protocol pipes/HTTP, packaged Core and SQLite are real. No provider response was substituted.

| Criterion | Observed final result | Primary evidence |
|---|---|---|
| Official SDK stdio | **PASS bounded** — SDK **1.32.1**, unchanged `mcp-output-schema-high-level-example/1.0.0`, negotiated `2025-11-25`. Native deny 0 deliveries; allow exactly 1; malformed/unknown/oversize input rejected; policy deny and connection revoke add 0 deliveries. Child independently absent. | `sdk/{evidence.json,weather-stdio.jsonl,profile/vardo.sqlite}` |
| Independent FakeMail only | **PASS bounded** — unchanged `/Users/apetrenko/dev/mail-mcp/tests/stdio-fixture.ts`, explicit `new FakeMail()`, server `mail-mcp`, real stdio. `list_mailboxes {}` deny 0, allow 1 with matching text/structured INBOX output, revoke adds 0. Child independently absent. No actual Mail backend. | `sdk/{evidence.json,fake-mail-stdio.jsonl,profile/vardo.sqlite}` |
| Official SDK Streamable HTTP | **PASS bounded** — authored synthetic loopback server uses installed official SDK transport; JSON and POST-SSE independently at revisions `2025-11-25` and `2025-06-18`. Each: deny 0 / allow 1 / revoke 0 additional deliveries. Four successful durable actions. | `sdk/evidence.json` cases/servers + retained SQLite |
| Catalogue/output faults | **PASS negative** — catalogue-change and oversized-output cases each deliver once then report `EFFECT_UNKNOWN`; stale catalogue blocks the subsequent call. These are **2 deliberately unknown effects, not successful actions**. Protected unauthenticated challenge rejects; OAuth config unsupported and absent credential rejected without delivery. | Last three cases in `sdk/evidence.json` |
| Auth transport + revoke | **PASS packaged component only** — real protected SDK HTTP accepts 1 action using harmless in-memory Bearer fixture. Held resolver then revoke returns `CANCELLED`, no second delivery and empty catalogue. **Not host/OS credential provisioning.** | `auth-http/{evidence.json,component.sqlite}` |
| Credential scope | **6/6 PASS packaged component only** — exact ASAR modules in packaged Electron Node mode: same scope allowed; foreign project, endpoint, revision and auth type denied; revoke during decryption invalidates pending/future access and zeroes ciphertext. Synthetic in-memory crypto/random bytes, no real token/Keychain. | `auth-scope.json`, `harness/tests/ui09-auth-scope.cjs` |
| LM → files_read → Markdown | **BLOCKED** — selected/pinned final Run `0407a765-8205-45b0-b5d2-18fb8a683119`: `Ошибка / LM Studio request timed out`. **1 catalogue GET; 0 completion POSTs, completed inferences or artifacts.** Actual Core preflight/source-validation reads are not model tool execution. | `lm-live.json`, `lm-live.log`, `lm-profile/vardo.sqlite` |
| LM + independent SDK → receipt → Markdown | **BLOCKED** — corrected final pair `e7ec9e79-89e4-44b1-8e25-72e7aa2bb9c5` / `3ac2d375-13d5-4524-86e6-f0d75a6477b7`, both catalogue timeout. **2 GETs; 0 completion POSTs, action reviews, SDK deliveries, completed inferences or Markdown artifacts.** No denied/allowed model-action claim. | `harness/dist/b049-weather-MVDXye/{evidence.json,profile/vardo.sqlite,weather-stdio.jsonl}`, `weather-live-retry.log` |
| B044 negative refresh | **5/5 PASS** — explicit denial; revoke while held; aged expiry; cancellation + late accept; same-profile restart followed by fresh denial. All: **0 protected opens, helper dispatches or provider POSTs**, no Markdown or successful checkpoint. Exact final Store seeds each synthetic profile. | `b044-negatives/automated-b044-read-auto-QITbad.json`, `b044-negatives/profile-*` |

## Independent verification and exact receipts

`python3 verify.py` independently reopened retained closed SQLite, compared captured rows, recomputed MCP action digests, joined Run/project/operation/receipt identities, decoded and hashed raw stdio chunks, matched RPC results, checked child ESRCH, rehashed physical runtime files, checked B044 source bytes and absence of LM outputs. It sent **zero new requests**. Two runs produced byte-identical `independent-readback.json` / `independent-readback-repeat.json`; SHA-256 **`ad25a01feeb676f9472616f17fa914f8b2c3d48d383001a8868c6377479b8939`**. The sidecar includes exact successful receipt identities, per-profile DB hashes, source hashes and input manifest. There is **no final Markdown output and therefore no verified final output hash**.

Successful SDK receipt Run IDs (six; not inferred from HTTP status):
- Official stdio: `c8d3398a-8b5d-4f07-b92f-6a048b5af93a`.
- FakeMail: `08040d16-fe05-4da7-81df-735aff71ec3d`.
- HTTP 2025-11-25 JSON/SSE: `2107d00d-1bac-4a8b-b6f8-070b079176b1`, `35d24eca-a268-437a-8dca-a266286eab56`.
- HTTP 2025-06-18 JSON/SSE: `8207bf61-e709-42e1-971a-95b9c8d420c1`, `95f0ec64-cc2c-4caa-9db8-eff5d606fc6f`.
- Protected auth component (separate seventh success): `ae6b4a0a-de2a-42ec-822f-55ed0fdaa3d9`.

The SDK matrix executed **9/9 cases**, with **27 distinct first-sheet → trusted-details → Back → second-sheet cycles**, each independently identified, including repeated summary text; no review-observer error. The harness-only repeated-identical-request check also passed. All child result manifests record unchanged final ASAR; strict signature verification passed again after execution.

## Preserved failures and remaining gate

The first final weather attempt `harness/dist/b049-weather-ZWWwpT` failed after its already-failed catalogue Run because the old generic `[data-run-id]` locator matched active task, button and article. Its 0-POST evidence is retained. The existing corrected `ui09-weather-live-retry.mjs` narrows to `article[data-run-id]`; the separate retry then reached both terminal Runs and exposed the same actual LM discovery timeout. This is a harness locator failure **plus** an independent provider availability blocker, not proof of a permission defect. `*-result.json` carries each child exit code; the Python orchestration process itself initially exited zero even with failed children, so that wrapper exit is not an acceptance result.

**Next verifiable step:** restore a responsive authorized LM Studio `/v1/models` endpoint at the pinned origin, then run one new final-package source/Markdown vertical and the planned SDK deny/allow pair into new evidence paths. Do not replay the already successful SDK actions to clean logs. Remote HTTPS/OAuth, real Mail, full host secret lifecycle and broader integration/MVP gates remain open. No 40-row inventory was repeated; earlier `833a…` results were not promoted to `224a…`.
