# B014 — Module SDK: isolated implementation and evidence

**Status: PARTIAL / production packaged integration NOT_RUN.** No backlog or M0 gate is marked complete by this report.

## Outcome

Implemented an executable SDK under `sdk/`, a benign builtin under `modules/text/`, and isolated `tests/sdk*.test.mjs`. No existing runtime, packaging, backlog, M0 or proposal file was edited by this task; no packaged Electron app was launched and no commit was made. Other agents' simultaneous working-tree changes were preserved.

The actual backlog DoD is: initialize/invoke/cancel/health/shutdown; worker crash isolation; a builtin using the same SDK. All three are demonstrated at the **standalone Node SDK layer**, not at the production packaged desktop boundary. The broader extension independence criterion in `docs/04_EXTENSIONS.md` remains open.

## Implementation

| Area | Implemented evidence / boundary |
|---|---|
| Versioned wire | Strict protocol v1 envelope with message/correlation UUIDs, direction/type-specific payload checks, bounded JSON, response/request correlation and replay refusal. Untrusted origin/project/approval extras do not become authority. |
| Schemas | Explicit closed-object draft 2020-12 subset, inline input/output schemas, refusal of unsupported keywords/dialects/references. Complete argument checks before dispatch and output validation in bootstrap and host. Not a complete general schema loader. |
| Package inspection | Branded descriptors, compatible API check, safe relative entry, recursive symlink refusal, bounded local package fingerprint including manifest, immutable manifest snapshot and fingerprint recheck before activation. Inspection does not install or activate. |
| Real lifecycle | Host-owned trusted bootstrap in a separate Node subprocess; hello → initialize → ready, describe/invoke/progress/health, correlated cooperative cancel via AbortSignal, graceful shutdown, bounded kill on uncooperative request/startup. Failed health disables new dispatch. |
| Crash isolation | A fixture actually exits its process during invoke. Its call rejects and state becomes failed; a second concurrently active worker remains responsive and returns a real tool result. The test host survives. |
| Builtin | `modules/text` counts supplied characters/lines through exactly the same descriptor, bootstrap and wire as test external modules. No requested capabilities or filesystem/network/process operations in that builtin. No parallel Files/Terminal implementation was touched. |
| Broker contract | A separate async integration adapter binds a trusted run/project/installation UUID, package/schema revisions and epochs; freezes exact arguments/settings/handles; digests exact action; requires Core authorization/recheck and journal callbacks; checks revocation around awaited callbacks and immediately before IPC. No worker-controlled grant API. |
| Outcomes | Read failure is failed. Changing-tool failure after dispatch, including worker loss, is unknown / `EFFECT_UNKNOWN`; not falsely cancelled or succeeded. Success journal failure does not return success. Durable dispatch intent is recorded before final guard, so cancelled-before-dispatch may legitimately follow it. |
| Environment | Child launches with empty explicit environment, no inherited Node exec arguments, ignored stdio. Synthetic secret absence is checked in the actual worker. This is environment hygiene, **not an execution sandbox**. |

## Executed verification

Environment observed by command: `node --version` → **v26.3.1** on the provided local workspace.

Final verification commands executed from `/Users/apetrenko/dev/VardoAI`:

```sh
node --test tests/sdk*.test.mjs
npm test
```

- SDK: **19 tests, 19 PASS, 0 FAIL, 0 skipped/cancelled**.
- Full current repository suite: **113 tests, 113 PASS, 0 FAIL, 0 skipped/cancelled**.
- These commands do not execute the `*-packaged.mjs` programs or launch Electron. Full-suite numbers describe the concurrent working tree at execution, including the other agents' changes; they are not a claim that those changes belong to this task.

Tests exercise real subprocesses rather than fabricated module responses. Negative controls include incompatible protocol/API, extra authority fields, wrong context/revision, path escape/symlink, changed package bytes, invalid input/output, malformed worker IPC, hung initialization, crashed worker, uncooperative invoke timeout, expired/pre-aborted dispatch, degraded health, policy denial, epoch change, revocation from the final callback/journal, cancellation while authorization is unresolved, late approval, exact immutable arguments, failed success journaling, post-dispatch external-effect unknown, and non-inheritance of a synthetic host secret.

The first SDK run failed because the new SDK modules did not exist. Follow-up regression tests also demonstrated two real bugs before correction: unresolved authorization did not abort promptly, and a recheck callback could change epochs between the previous check and dispatch. Both controls pass after introducing bounded authorization waits and a final freshness check. Schema dialect/required/enum controls were similarly exercised red then green. The final commands above are green.

## Deliberate partials / remaining acceptance

1. **Production transport NOT_RUN:** this implementation uses real Node `child_process.fork` private JSON IPC, not Electron utilityProcess/MessagePort transport. No packaged integration or packaged crash test was attempted during B012/B013 work. Preserve the wire/host identity rules when adding that transport; do not treat this as proof of packaged support.
2. **Existing Broker integration NOT_DONE:** `core/broker.mjs` explicitly rejects asynchronous effects and registers Files-only contracts. Passing a worker Promise to that dispatch would be incorrect. `sdk/broker.mjs` is an executable integration contract, not an installed production policy engine. Core must supply real resource resolution, exact policy/approval rechecks, conflict locking, durable receipts/recovery, trusted run binding and cancellation/revocation signals. Callback tests validate sequencing, not a live production Broker hookup.
3. **No OS sandbox:** trusted installed executable code still runs with current-user OS privileges. It can import arbitrary Node APIs, read accessible files, spawn commands or access the network. Capability declarations and resource handles do not deny those ambient OS privileges. The SDK offers no arbitrary installer/network API, but does not claim to prohibit an executable's direct network access. Application JSON bounds also do not prevent resource exhaustion by a malicious process before deserialization.
4. **No installer/update manager:** no download, npm install, install hooks, GitHub fetch, managed immutable revision copy, update activation/refcounts or live UI registration. Fingerprint checking does not prove authorship or eliminate modification between recheck and import. Arbitrary imports are not confined to the package. Local installation/update gates belong to subsequent integration work.
5. **No UI proof:** optional UI/settings-schema manifest fields and schema file references are currently rejected as unsupported. No module renderer/preload/CSP/resource protocol or foreign-project UI attempt was exercised. The after-build independent tool+screen installation criterion remains NOT_RUN.
6. **No Files/Terminal migration:** benign text builtin proves shared SDK operation only; existing production Files/Terminal paths were intentionally not modified. Their transition to this SDK remains required before declaring the architectural invariant complete.
7. **Async storage/revocation limits:** journal callbacks must settle; hung durable storage is not yet cancellable. `current()` must already refer to the exact trusted bound run/project. Epoch changes are checked at boundaries, not polled continuously during execution; Core must connect its run/revocation AbortSignal for prompt cancellation. No automatic operation-key deduplication/retry is implemented. Module artifact/source strings are not verified handles until Core resolves them. Diagnostic references are currently null; no persisted diagnostic service is claimed.

## Files owned by this task

- `sdk/protocol.mjs`, `sdk/bootstrap.mjs`, `sdk/host.mjs`, `sdk/broker.mjs`, `sdk/README.md`
- `modules/text/index.mjs`, `modules/text/worker.mjs`
- `tests/sdk.test.mjs`, `tests/sdk-negative.test.mjs`
- `docs/reports/B014_SDK.md`

The API, minimal supported schemas, reproduction commands and detailed integration obligations are documented in `sdk/README.md`. **B014 should remain partial until the production transport/Broker and packaged acceptance evidence are completed.**
