# LM Studio → Core Broker → builtin worker → attributed Markdown

## Result

**PASS for this narrow packaged vertical slice.** Observed at `2026-12-02T17:57:24.934Z` (December 3 in the host's +07 local zone). This does not close M0, the general provider/integration matrix, or other backlog gates.

The packaged macOS application offered `files_read` and `text_summarize`; the live local model actually chose `text_summarize`. Core authorized the exact supplied-text action through the existing module broker/SDK, awaited the real trusted builtin worker, returned its actual output in the next provider request, then separately authorized and saved Markdown through the existing `files_create_markdown` action. Artifact buttons read the saved file back through authorized Files. No inference response was substituted.

- Live model: `qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive`.
- Endpoint: `http://127.0.0.1:1234/v1/chat/completions`.
- Package: `dist/VardoAI-darwin-arm64/VardoAI.app` (Electron 45.6.0; local ad-hoc signature, not notarization).
- Final retained isolated resources: `/Users/apetrenko/.hermes/cache/scratch/lm-broker-packaged-GEgtHs`.
- Final evidence: **9 cases, 4 completed saved runs, 11 actual inference requests, 4 worker dispatches**. The final evidence is one complete successful acceptance execution, not a combination of partial runs.
- Actual outputs: project A text returned `{characters:24,lines:2}`; project B returned `{characters:23,lines:2}`. These are independently recomputed from the arguments observed at worker dispatch.

## Implementation and boundary

`core/model-tools.mjs` owns a branded, private model-tool catalogue. The trusted host constructs it from the existing build-owned `dev.vardo.text` service; model/renderer/module data cannot construct a registry or name an installation. The existing fixed builtin eligibility checks remain. The catalogue exposes the validated input schema under the provider name `text_summarize`, mapping it to the SDK tool `summarize_text`. Full SDK argument validation happens before execution; unknown names, added authority fields and malformed arguments fail closed. No general executable/MCP/Terminal/file-path discovery was added.

`core/run.mjs` accepts only this host-bound registry, verifies its run/project/context/capability binding, advertises its definitions alongside selected-file `files_read`, and accepts exactly one offered model call. The legacy no-registry Core path still requires `files_read`; proposal mode is unchanged. The packaged result path enables the inert builtin, without renderer-supplied tool configuration. This is a bounded catalogue/dispatch seam, not an unrestricted agent loop or automatic enrollment of arbitrary installed modules.

Execution still uses `createCoreModuleBroker` → `createModuleBrokerAdapter` → `ModuleWorker.invoke`. Installation/revision/schema/action digest, project/run, epochs, cancellation, deadline and current allow/ask/deny checks are retained, including the final guard after journaling and the post-worker result guard. Ask requires exact one-time approval; allow does not silently become ask; deny blocks dispatch. Source/root authorization and fresh context/skill checks remain around both provider requests and the write.

A Core `ModelToolResult` record joins provider call ID, run/project/epochs, installation, module revision, SDK operation ID/action digest, exact returned JSON and SHA-256. Core appends this record in a **Verified tool result** Markdown section. SQLite retains the underlying immutable module action and prepared/dispatched/succeeded receipts. The existing Artifact record joins its creator run, source bindings/revisions, file identity, write receipt and actual disk hash; its source lineage is not replaced with model claims. Worker lineage is in the Core result record and Markdown, linked through the same creator run, not disguised as a Files source row.

The trusted builtin counts only supplied Unicode characters and lines. It requests zero capabilities and receives empty resource handles/settings. Model tools do not expose unrestricted shell, ambient resources/credentials, arbitrary scripts, external targets or Terminal/MCP. **This is not an OS sandbox**: the existing trusted utility worker architecture still has ambient user OS privileges; the safety claim is the fixed reviewed inert implementation and inaccessible general execution paths, not process isolation alone. SDK trust checks were not bypassed or relaxed for testing.

## Evidence and verification

| Evidence | What it establishes |
| --- | --- |
| `LM_BROKER_EVIDENCE.json` | Completed live packaged execution; exact fetch request/response UTF-8 bytes encoded as Base64 with SHA-256, actual forwarded worker inputs/results/PIDs, dialogs, UI run/artifact state, package hashes and complete durable SQLite events |
| `LM_BROKER_VERIFICATION.json` | Output of a separate-process verifier reading saved wire, current package, retained actual SQLite and artifact disk bytes; no new model requests |
| `LM_BROKER_REGRESSIONS.json` | Exact targeted regression command/output: **106 passed, 0 failed**; fixture HTTP inference is explicitly not live |
| `LM_BROKER_ATTEMPT.json` | Last earlier harness failure, retained separately; not acceptance evidence |

The final ASAR SHA-256 is `8c76b0a5f72cce296a850d4ae617fcad001cd2933e86f0e7f6497cea2abc568a`; the independently reconstructed builtin revision is `346d7729b53a1218da4943cd5829497b18b475666902f5aa1b6368995af240d2`. Source/runtime hashes and each output path/hash are in the machine evidence. The verifier parses the entire file rather than a truncated tool excerpt, recomputes Base64/hashes/action digests/module fingerprint, compares the complete SQLite journal, joins module success to exact tool-result wire bytes, and verifies the authorized write receipt, file inode/hash and source lineage. It also checks that the actual final model Markdown includes the returned counts, not merely that the second request started.

**Live packaged cases:**

1. Project A: live tool choice, actual worker result, exact Markdown save and authorized artifact readback.
2. Project B: task submitted through actual panel controls; distinct source/arguments/result, no project-A marker, same artifact visible from the main window.
3. Restart: selected project/model, history and artifact retained; fresh authorized readback matches disk.
4. Source revocation through UI persists a second restart and folder reselection; it does not silently regrant the source.
5. Project A after revocation: removed extra-source marker absent from both actual requests, including the tool-result round.
6. Live tool choice declined: no worker send, result-round request, artifact or created output.
7. Live choice held at exact consent, then cancelled through the product API: no worker or file; late positive resolution cannot resume it.
8. Live choice under durable tool deny: no worker/result round/file.
9. Durable tool allow: real worker and result round proceed without a module ask; separate Files write approval remains required.

**Fixture/targeted coverage:** actual Node SDK child workers and synthetic HTTP replies verify full-argument rejection, unregistered tools, forged registry assertions, cross-run registry reuse, allow/ask/deny, declined approval, both epochs/cancel at dispatch intent, and revocation after actual worker completion/result journaling before the second provider request. Existing touched-path broker, grants/contracts, run, proposal and SDK tests cover exact grants, expiry/replay, stale scopes, untrusted worker activation, revision changes, malformed IPC, worker failure/cancellation, no inherited host environment, source isolation and truthful unknown write outcomes. These are not counted as live inference.

### Reproduce

From `/Users/apetrenko/dev/VardoAI`, with the existing local LM Studio server/model available:

```sh
npm run package
node tests/lm-broker-packaged.mjs
node tests/verify-lm-broker-evidence.mjs
node --test tests/broker.test.mjs tests/broker-context.test.mjs tests/broker-final-guard.test.mjs tests/contracts.test.mjs tests/module-core.test.mjs tests/sdk*.test.mjs tests/proposal.test.mjs core/run.test.mjs tests/lm-broker.test.mjs
codesign --verify --deep --strict dist/VardoAI-darwin-arm64/VardoAI.app
```

The live harness creates a fresh synthetic profile/projects and writes only this report lane's evidence. It does not import user credentials, real documents, arbitrary modules or private provider histories. Machine verification of the retained evidence depends on the scratch profile/artifacts still existing; rebuilding the package changes its archive hash, and a fresh live acceptance execution should regenerate the evidence.

## Test interventions, issues and limits

- Synthetic interventions: authored source text, isolated projects/profile, native picker responses and exact consent responses (including held/declined answers). Consent automation is not evidence that a human physically pressed a native sheet. Actual task submission and artifact opening use renderer controls; cancellation and policy changes use the existing sender-checked product API with native policy consent.
- Fetch capture forwards unchanged URL/options to the original fetch and returns the original response; it only observes a clone. Worker observation forwards the original invoke unchanged and records its actual result. This is capture **at fetch**, not packet capture or independent LM Studio server attestation.
- The independent verifier is a separately executed local program, not an independent human/security audit. It makes no new model calls and does not synthesize missing evidence.
- Earlier harness iterations failed because Playwright-evaluated dynamic import lacks an import callback (fixed using the Electron main process's `createRequire`), a count-only model answer correctly omitted the source marker (assertion corrected to exact dispatched source bytes/source hash), and the observer was queried after its buffer had been drained. Independent verification also distinguished UI-only `eventType` decoration from SQLite and allowed already-authorized source-read receipts in denied module runs. These were harness/verification assumptions, not fabricated inference or relaxed application trust. The final complete rerun and verifier pass independently of those failed attempts.
- Only this inert builtin, one tool call plus final response, loopback local model and synthetic UTF-8 sources are accepted here. No claims for external modules, MCP/Codex/Terminal integration, unrestricted multistep execution, simultaneous live-project concurrency or OS sandboxing.
- Initial regression execution was limited to touched paths: 106 passed. A subsequent explicit verification request ran the canonical `npm run test`: **257 passed, 0 failed, 0 skipped**, exit code 0; the workspace verification hook recorded `status:passed`, `kind:test`, `scope:full`, `canonical_command:npm run test`. Unrelated packaged integration lanes were not rerun or marked PASS. Packaging, syntax checks, `git diff --check` and local signature verification passed.
- Existing unrelated worktree changes were preserved. No global backlog/ADR edits and no commits were made.
