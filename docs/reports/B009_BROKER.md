# B009 — Shared Tool Broker, durable policy and truthful receipts

## Result

**PASS for B009's currently executable product surface.** Context extraction, selected-file reads (including validation reads), the model's `files_read` call and Markdown creation use `core/broker.mjs`. There is no separate permission shortcut for context or for the renderer. Existing model-call validation, explicit project bindings, filesystem scope checks, source attribution and exclusive-create semantics remain in place.

This is not a claim that the complete MVP, Codex execution, Terminal, external modules, MCP or skills are implemented. Their future adapters must use the broker; their separate backlog items are not conditions deferred from this B009 implementation.

## Policy and authority

- SQLite migration **4** adds durable `tool_policies` and per-project `autonomy`. Earlier migration checksums are unchanged; existing backup/restore and migration validation remain active.
- Rules select a tool (`files_read`, `files_create_markdown` or `*`) and a global, project, root-path (folder subtree) or exact-resource scope. Root matching uses path boundaries, not a naive prefix. Project rules do not spill into another project.
- **Any matching deny wins**, including over a narrower allow. Otherwise the most specific resource/root/project/global rule wins, with a tool-specific rule breaking an otherwise equal tie; ask wins equal-specificity conflicts. Therefore a root ask overrides a project allow. Malformed policy snapshots fail closed.
- The initial **rules** mode allows reads only inside the already explicit Core source/root grants and asks before Markdown creation. **confirm** changes effective allows into asks. **autonomous** allows otherwise-unconfigured actions inside those same existing grants. Explicit ask and deny are never bypassed by autonomous mode.
- Policy rules do **not** create source bindings or filesystem grants. A legacy project selection does not grant filesystem access. A denied bound context source fails the run closed before extracting that source or issuing an AI request, rather than silently dropping the policy failure.
- The packaged UI exposes modes, scope, tool, allow/ask/deny and rule removal. Every durable policy/mode change additionally requires a default-deny **native main-process confirmation** showing the exact change. Renderer payloads cannot declare themselves approved. IPC still checks the authorized product webContents, main frame and exact product page.
- Policy changes bump capability **and** context epochs transactionally; global changes bump all existing projects. The host aborts an active run after a confirmed policy change. Source/root revocation retains its existing epoch and abort behavior.

## Broker and receipts

`prepare → authorize → dispatch` binds the immutable versioned invocation, Core project/run/session/epochs, exact arguments and canonical absolute resource. Authorization tokens are private object identities, not serializable credentials. The SHA-256 action digest includes the absolute resource and exact arguments (including Markdown byte hash). Grants use a monotonic **five-minute TTL** and can dispatch only once; cancelled/settled actions cannot dispatch later.

Immediately before effects the broker rechecks current policy, both epochs, cancellation, grant identity, expiry and replay protection. It repeats policy/epoch/abort checks after journal callbacks. Markdown creation receives a final guard immediately before its exclusive filesystem open, including after its separately brokered source-validation read. No await separates that final guard from the open.

All reads needed to build project context are authorized **before content extraction**. Context is revalidated through brokered reads before each provider request and before saving. No read-preview dialog extracts the protected file just to display a preview. The selected model, explicit source/root bindings, content hashes and context lineage remain checked.

Receipts contain the canonical absolute resource, including for sources bound from another folder. They retain the v1 outcomes: `prepared`, `authorized`, `dispatched`, `succeeded`, `failed`, `cancelled_before_dispatch`, `unknown`. A `dispatched` receipt is durable dispatch intent written before entering the effect; if a final guard then fails, a terminal cancellation/failure records that fact. Prepared actions abandoned by a failed run receive terminal cancellation receipts. A dispatch-intent record without a terminal receipt after a crash is not a success or permission to replay.

Markdown uses no-overwrite creation, source identity/hash validation, file fsync, exact byte read-back, destination identity checks and directory fsync. A post-create persistence/read-back failure is `WRITE_UNKNOWN`; a verified write whose success receipt cannot be durably recorded is also unknown. The UI shows **«Нужна проверка результата»**, keeps the candidate path and does not retry automatically. Read failures and pre-dispatch denials do not become successful writes. Already verified success is not retroactively called cancelled.

## Executed verification

Commands, from `/Users/apetrenko/dev/VardoAI`:

```sh
npm test
npm run package
node tests/broker-packaged.mjs
npm run smoke
git diff --check
```

- **64/64** Node tests passed, including all pre-existing tests. New coverage proves precedence, project isolation, stored policy/mode restoration, malformed requests, exact/private/one-use/expired grants, dispatch-time revocation and ask escalation, abort/late approval, zero extraction and zero transport on read denial, final pre-open revocation, terminal cancellation, result receipts and journal-failure unknown handling. RED runs were observed for the missing broker and persistence, denied context extraction, final pre-open guard, terminal pending-action cancellation and absolute-resource receipts.
- `npm run package` produced and codesign-verified the real ad-hoc-signed macOS arm64 `.app`, Electron **45.6.0**. Runtime packaging explicitly includes `broker.mjs` and `policy.cjs`.
- **14 packaged acceptance cases passed**, with **5 completed real LM Studio tool loops** and **14 actual `/chat/completions` requests**. Two further real model loops end in intentionally held-approval revocation and a synthetic fsync fault, not success. The model was `qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive`.
- Packaged cases verify default exact-preview confirmation, repeated durable project allow without repeated dialogs, rejected native policy changes, rejection of a separate untrusted BrowserWindow, root ask over project allow, global deny over exact-resource allow, denied reads surviving restart without source opens or HTTP calls, read ask denied before extraction, exact-resource deny over project allow, project-B isolation, policy revocation while write approval is pending, truthful unknown after fsync failure, and persisted autonomy with explicit ask retained.
- Completed Markdown files were read back independently by the acceptance harness and their SHA-256 values compared with the durable succeeded receipts. The unknown run has an unknown receipt and no successful Markdown receipt. Source/package hashes were compared and matched.
- The pre-existing packaged smoke passed: shared window/panel project state, real SQLite **3.54.1**, local synthetic CDP boundary and project restoration after restart. Keychain remains opt-in in that smoke and was not claimed as retested.

### Evidence

- `B009_VERIFICATION.json`: final executed full-suite/package/packaged-acceptance/smoke/diff-check command transcript with exit code **0**.
- `B009_BROKER_EVIDENCE.json`: full packaged case results, actual request/response bodies (plus request Base64/SHA-256), source-open observations, exact native confirmation details, persisted v1 receipts and package source hashes. Test resources and profile are synthetic and live under the Hermes scratch directory.
- `B009_POLICY_UI.png`: inspected full-page screenshot of the real packaged policy UI, stored autonomy/rules and unknown outcome after restart.
- `tests/broker-packaged.mjs`: repeatable real packaged acceptance; native folder-picker/dialog answers, the held approval and one fsync fault are explicitly synthetic. Provider responses, filesystem results, SQLite state and package execution are real.

## Implementation files

New: `core/broker.mjs`, `core/policy.cjs`, `tests/broker.test.mjs`, `tests/broker-context.test.mjs`, `tests/broker-final-guard.test.mjs`, `tests/policy-store.test.mjs`, `tests/broker-packaged.mjs`.

Updated: `core/action-grant.mjs`, `core/context.mjs`, `core/files.mjs`, `core/run.mjs`, `desktop/store.cjs`, `desktop/storage-schema.cjs`, `desktop/main.cjs`, `desktop/preload.cjs`, `desktop/index.html`, `desktop/ui.js`, `scripts/package.mjs`.

## Issues found and resolved / boundaries

- Initial package acceptance caught the packaging script's explicit runtime allowlist omitting the new broker modules. The allowlist was fixed, the app rebuilt, and the complete acceptance rerun successfully.
- Early async renderer-state wait predicates returned before a terminal run state in this environment. This harness now polls awaited IPC state from Node and checks actual terminal status; early starts are not counted as completed inference. Existing fixtures were not rewritten.
- Native UI answers and injected faults are automation fixtures, not a claim of manual clicking or a real hardware failure. Production paths contain no test-only approval or fault switches.
- This is application-level policy around trusted Core filesystem effects, **not an OS sandbox** for arbitrary executable workers/scripts. No new provider or executable-module bypass is introduced or claimed tested here.
- M0 reports, ADR/backlog state and B010/B011 verification belong to the parent task and were deliberately left untouched. No commits were created.
