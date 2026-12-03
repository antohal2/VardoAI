# B045 — scoped model-tool families

## Outcome

**PASS for the exercised bounded slice; broad/general B045 matrix remains OPEN.**

The packaged task runner now supports two additional explicit, per-run model-tool selections:

- **Selected MCP echo**: the user selects a trusted, current-project MCP connection and the read-only echo family. Core exposes only `mcp_selected_echo({text})`, not the connection, endpoint, process, arbitrary tool names or discovery catalog. The connection's configuration/catalog revisions and the run epochs are pinned and rechecked independently of the outer runner. The demonstrated service is the **pinned authored mock MCP fixture**, not a third-party production integration. Its real initialize/list/call protocol runs over an actual local HTTP socket; LM Studio inference is real and is not mocked.
- **Sealed Terminal diagnostic**: Core exposes `terminal_diagnostic({})` only. It binds `/usr/bin/printf`, `['%s\\n','B045_SYNTHETIC_DIAGNOSTIC']`, the active project cwd, `{LANG:'C',LC_ALL:'C'}`, 1000 ms, and a 1024-byte output cap. There is no model-selected executable, shell, script, stdin, argument, path, environment or endpoint. This deliberately uses inert synthetic printf output rather than introducing a file or arbitrary program selection for a count command.

The existing Files and inert text families were also exercised as live regressions. Every successful family completed model selection → actual tool output → second inference → separately approved Markdown → artifact registration → disk readback → artifact reopen after restart.

## Authority and integration

- `core/model-tools.mjs` retains its private WeakMap-branded registries and run/project/epoch binding. Renderer/provider definitions cannot create a registry.
- Existing `MCPService` owns independent native connection trust and separate exact call approval. Tool annotations do not confer permission. Only the selected echo alias is admitted, with bounded `text` and `additionalProperties:false`, followed by the discovered exact schema check. Configuration/catalog revision changes, revocation and connection readiness invalidate the registry. A receipt must join the exact MCP invocation's run, selected connection, tool, arguments, action digest and operation ID before any result is accepted.
- Terminal uses the existing Terminal SDK broker, installation/module revision, exact command/skill policy and deadline guards. Core checks successful actual diagnostic output before creating model-result lineage. The model's empty schema rejects every command/argument/file/endpoint override.
- `core/run.mjs` rechecks the selected registry together with existing context/skill/epoch guards at provider-send and write boundaries. Rejected, cancelled, stale or unknown results cannot become tool-result requests or artifacts. Historical successful receipts are not retrospectively erased when later authorization expires.
- The UI selection is per-run and resets after submission/project change. MCP catalogs remain project-scoped; restarting does not silently reconnect or regrant the selection.
- These are trusted executable/service boundaries, **not an OS sandbox**. Calling a tool named echo on an arbitrary server is not proof of read-only behavior. The harmless claim here is established by the pinned synthetic service exercised below. General arbitrary-server read-only attestation/verification remains open. Terminal workers retain their documented host trust boundary; the added model surface supplies no ambient resource selection.
- No MCP transport implementation was edited by this task. Concurrent work changed shared MCP/host sources during earlier captures; the final private build had no recorded source/package drift. Evidence identifies the exact exercised ASAR and physical worker revisions, not a generic mutable dist build.

## Verification

### Targeted deterministic checks

```sh
node --test tests/scoped-model-tools.test.mjs tests/lm-broker.test.mjs
node --check desktop/main.cjs
node --check desktop/ui.js
```

**36 tests passed, zero failed.** New scoped tests exercise real SDK Terminal subprocess execution and real MCP protocol against the authored fixture; they do not represent live model inference. They cover deny, declined exact approval, epoch revocation, cancellation, module/connection revision invalidation, grant expiry (explicit synthetic clock stimulus), post-result invalidation, catalog-change notification without replay, cross-project registry/connection rejection, unsupported MCP tools, extra authority fields, wrong aliases, and command/file/endpoint argument injection. Existing targeted LM broker tests retain branded-registry rejection, exact full-schema checking and receipt/context guards.

### Isolated packaged live acceptance

```sh
node scripts/package.mjs --out /Users/apetrenko/.hermes/cache/scratch/b045-package
node tests/scoped-model-tools-packaged.mjs
node tests/verify-scoped-model-tools-evidence.mjs
```

- Private package: `/Users/apetrenko/.hermes/cache/scratch/b045-package/VardoAI-darwin-arm64/VardoAI.app`
- Synthetic isolated profile/project root: `/Users/apetrenko/.hermes/cache/scratch/b045-live-endwIt`
- Live model: `qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive`, existing local LM Studio connection.
- **13 cases, 4 completed artifact-producing runs, 14 actual inference HTTP requests, 3 observed SDK worker dispatches, 2 actual MCP tools/call requests.** The extra Terminal/MCP dispatches are the post-success-revocation negatives; they do not produce second inference requests or artifacts.
- For each added family: actual selection/result/artifact; declined exact consent (one provider request, zero tool dispatch); held approval then connection revocation / run cancellation (one provider request, zero tool dispatch); epoch changed immediately after durable actual tool-result lineage (one provider request, one tool dispatch, no tool-result send or artifact).
- Independent connection-trust decline produced no protocol traffic. Another project saw no MCP connections or sticky selection. Restart preserved and reopened all four exact artifacts but did not restore MCP connections or opt-in.
- Native picker and approval answers, held-dialog timing and synthetic post-result epoch changes are **explicit trusted-harness injections**. Model inference and tool results are never substituted. Wire capture is forwarding main-process fetch capture of exact request/response UTF-8 bytes with Base64/SHA-256, **not packet capture**.
- The separate verifier reads the full saved JSON, independently decodes/hashes every request/response, compares actual SQLite rows, recomputes exact action digests, joins prepared/dispatched/succeeded receipts and returned output to provider messages/Markdown, verifies artifact receipts/file identity/disk hashes, reconstructs physical text/Terminal module revisions, and checks the private ASAR. It also checks no other-project marker or MCP endpoint/configuration enters provider requests. **`PASS_INDEPENDENT_BYTES_SQLITE_DISK_PACKAGE`**; zero new inference requests during verification.
- Exercised ASAR SHA-256: `c2a788f92cb9149cbb70ca6d2ae56c2200c674bff074bd7557ce9faf135a804a`.
- Saved evidence SHA-256: `fa0060a1a848c8752030a7380b96eb974e0c22abcc5a15b969f6df7c2dbf3fec`.

Evidence: `B045_SCOPED_MODEL_TOOLS_EVIDENCE.json`; independent results: `B045_SCOPED_MODEL_TOOLS_VERIFICATION.json`. `B045_SCOPED_MODEL_TOOLS_ATTEMPT.json` retains a superseded failed capture (shared source/package drift during concurrent development). An earlier assertion incorrectly expected generic Error instead of the observed correct CANCELLED/Остановлено on connection revocation; the expectation was corrected without weakening dispatch/no-artifact checks. Final capture and independent verification both pass.

## Files changed by this task

- `core/model-tools.mjs`: additional branded, pinned scoped families and verified result lineage.
- `core/run.mjs`: family-aware model guidance and selected-registry freshness checks.
- `desktop/main.cjs`, `desktop/ui.js`, `desktop/index.html`: explicit per-run selection and trusted host construction; no renderer-supplied program/endpoint execution surface.
- `tests/scoped-model-tools.test.mjs`, `tests/scoped-model-tools-packaged.mjs`, `tests/verify-scoped-model-tools-evidence.mjs`.
- This report and its three JSON evidence/verification/attempt files.

## Remaining bounds

No claim for arbitrary commands/scripts, arbitrary MCP catalogs/servers, offensive tools, network probing, remote endpoints/authentication, other providers/models, concurrency-wide policy combinations, or OS sandbox isolation. Broader B045 acceptance remains OPEN. Initial implementation verification used targeted tests as requested. On the subsequent explicit verification request, `npm run test` completed with **417 passed, zero failed/cancelled/skipped** (full workspace suite; runtime recorded fresh passing verification evidence). This full-suite run is separate from the packaged live-inference acceptance above. No commits, backlog edits, or M0 report edits were made by this task. No private source documents or existing user profile were used.
