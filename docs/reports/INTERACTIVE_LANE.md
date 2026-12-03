# Coordinated interactive review lane — items 1 + 2 + 3

**Historical evidence correction:** [immutable pair inventory](INTERACTIVE_LANE_HISTORY.json). The original verification file's expected digest does not match the later file at its input path. Neither was edited. Do not treat them as a passing pair. For a separately preserved compound-call run use [FINAL_INTERACTIVE.json](FINAL_INTERACTIVE.json) with [its own verification](FINAL_INTERACTIVE_CHECK.json), not with the orphaned verifier.

> **Historical compound-call acceptance, superseded.** The review correctly found that its diagnostic was ONE model call, not the required two sequential calls. Current implementation/evidence is described in `INTERACTIVE_LANE_SEQUENTIAL.md`; the sequential live lane passes, while a fresh protected packaged regression is currently blocked by `MCP_SECRET_BACKEND_UNAVAILABLE`. Do not reuse the historical PASS/counts below as current two-call acceptance. The old canonical evidence path now contains a preserved failed follow-up attempt; use the explicitly named sequential evidence/verification files.

## Outcome

**PASS on real packaged macOS application and live LM Studio inference.** No production credentials/user documents, commits, global backlog changes, background implementation files or ADR005/007 changes.

- One bounded Run: explicitly selected synthetic UTF-8 file → installed/activated trusted Skill revision → pinned benign `scripts/count.sh` → Core Terminal Broker → actual `wc -w` stdout `4`, exit code `0`, managed group gone → live model receives that actual result → separately approved Markdown and durable artifact.
- Model catalogue for this lane contains only `skill_selected_diagnostic` with an empty-object schema. The model cannot select commands, paths, scripts, argv, environment or limits. Core supplies the approved selected bytes as `$1`, not a file path; currently limited to 1024 characters, no NUL. The script text is executed from the immutable installed snapshot. State transitions are selected → prepared → dispatched → completed; a repeated invocation is rejected. Final inference is offered no tools; extra tool calls cannot create a Markdown artifact.
- UI **«Сохранить точное правило Terminal»** resolves the selected source and installed script through Core, shows canonical command/full ordered argv/cwd/env/limits and Skill handle/revision/hash in native review, and persists the exact allow/ask/deny scope. Rules are visible with their full action scope in the policy list. Installation/activation trust remains independent.
- Specific explicit tool allow in project/root/resource overrides the confirm **default**, while applicable deny always wins. Broad Terminal allow still cannot delegate arbitrary executable code. Narrow ask and current epochs/revocation remain enforced. `docs/05_PERMISSIONS.md` states these semantics explicitly.
- Independent live model → Core → protected numeric-loopback HTTP Bearer MCP echo → actual result → approved Markdown also passes. The bearer is randomly generated, imported from a private temporary file through the existing host-only credential path, encrypted by the actual packaged secret service, then revoked. No plaintext credential is accepted through renderer JSON or supplied to the model. The fixture retains authentication booleans, not Authorization headers.

## Executed evidence

Final app used:

```text
/Users/apetrenko/.hermes/cache/scratch/interactive-final-package/VardoAI-darwin-arm64/VardoAI.app
```

ASAR SHA-256:

```text
0ca29f7fdd78ee970a81a98db813a9e1466328212516624dae1e1c564099d52e
```

Evidence files:

- `INTERACTIVE_LANE_EVIDENCE.json`: **13 cases, 4 completed artifacts, 14 real provider requests, 2 real Terminal executions, 2 authenticated MCP tools/call effects**.
- `INTERACTIVE_LANE_VERIFICATION.json`: independent SQLite readback, artifact bytes/hash/inode identity, exact request SHA-256/Base64, provider call IDs/finish reasons, actual tool content and successful receipts, packaged-source/physical-worker hashes. Saved-evidence verification sends **zero new provider requests**.

Negative/authority cases include: declined independent Skill trust; protected connection trust denial with zero HTTP; Terminal exact allow with **zero Terminal action prompts** in confirm mode; ask acceptance and refusal; broad deny over exact allow; Skill revoke during held action consent and late acceptance; protected MCP allow with **zero MCP action prompts**; ask acceptance/refusal; policy deny; credential revoke during held action consent. Negative scenarios create neither tool effects nor Markdown artifacts.

Plaintext secret scans passed for renderer/state/dialogs, provider wire, worker records, journal/runs, process output and top-level isolated profile files. The temporary bearer file is removed. The harness changes the in-process app display name, but **does not claim that a post-ready name change establishes an isolated Keychain namespace**; the actual final app secret backend encrypts only the synthetic session credential. It never imports or reads production MCP/provider credentials. The ephemeral bearer is not saved in evidence.

Native picker/consent answers and held dialogs are **synthetic**. Provider completions are **live**, not substituted. Core IPC, real worker subprocesses, native file reads/writes, HTTP authentication, secret-service operations and SQLite are real. This is bounded protocol/authorization acceptance, not arbitrary-server/remote OAuth acceptance or an OS sandbox proof.

## Verification commands and results

Initial red tests reproduced the confirm-mode override, unconditional MCP ask, and absent Skill diagnostic registry before production changes. Additional deterministic provider tests exercise schema/path injection, wrong tools, forbidden second call, source changes, installed script tampering and revocation during consent; these unit provider responses are synthetic, not live inference evidence.

```sh
node --test tests/interactive-lane.test.mjs tests/policy-alignment.test.mjs tests/scoped-model-tools.test.mjs tests/protected-mcp.test.mjs tests/terminal.test.mjs tests/skills.test.mjs core/run.test.mjs
# 80/80 PASS
npm test
# 428/428 PASS, no failures/cancellations/skips
TMPDIR=/Users/apetrenko/.hermes/cache/scratch \
VARDO_APP_PATH=/Users/apetrenko/.hermes/cache/scratch/interactive-final-package/VardoAI-darwin-arm64/VardoAI.app/Contents/MacOS/VardoAI npm run smoke
# PASS: packaged shell, shared panel and restart; Keychain opt-in probe not requested
git diff --check
# PASS
```

A previous targeted run found the historical policy-alignment expectation that confirm overrides exact allow; that expectation was updated to the newly requested contract. The parent lane owns the analogous `tests/broker.test.mjs` update; this lane did not edit that file. A temporary unit-test harness issue (missing assistant role/empty tools assertion) and a tool-redacted source fragment were corrected; they were not product failures or live inference failures.

## Reproduction against a specified final app — no production rebuild

Prerequisites: the existing Node dependencies; Node with `node:sqlite`; a running compatible local LM Studio model at `http://127.0.0.1:1234/v1`; an already packaged app containing these changes. The harness requires an explicit app/executable path, isolates all profile/files in Hermes scratch, and never invokes packaging, rewrites ASAR, or changes the app signature.

```sh
node tests/interactive-lane-packaged.mjs "/absolute/path/to/final/VardoAI.app" "/absolute/path/to/evidence.json"
node tests/verify-interactive-lane-evidence.mjs "/absolute/path/to/evidence.json" "/absolute/path/to/verification.json"
```

The first command performs fresh live inference and real benign effects. The second independently validates retained evidence/SQLite/files and current source hashes without starting a provider or rebuilding the app. A later source/runtime mismatch is a blocker requiring a fresh compatible package/run, not edited expected hashes. The harness preserves failed attempts with a blocker rather than synthesizing provider success. Archive and physical runtime hashes must remain unchanged throughout the run.

## Files changed by this lane

- Runtime: `core/model-tools.mjs`, `core/run.mjs`, `core/policy.cjs`, `core/mcp.mjs`.
- Host/UI: `desktop/main.cjs`, `desktop/preload.cjs`, `desktop/ui.js`, `desktop/index.html`.
- Documentation: `docs/05_PERMISSIONS.md`, this report and the two evidence JSON files.
- Tests/harness: `tests/interactive-lane.test.mjs`, `tests/interactive-lane-packaged.mjs`, `tests/verify-interactive-lane-evidence.mjs`, updated exact-confirm expectation in `tests/policy-alignment.test.mjs`.

## Limits / blockers

No blocker remains for the bounded reviewed lane. General arbitrary-command model authority, general multi-tool agent loops, untrusted executable containment, production/external MCP services and remote OAuth remain outside this acceptance. Trusted shell/worker code retains ambient OS rights; content hashes/cwd/argv are not an OS sandbox. Existing ADR005 proposed-edition and ADR007 provider acceptance gates are retained unchanged. Other unrelated dirty working-tree files were preserved.
