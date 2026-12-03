# Interactive lane follow-up: two sequential model calls in ONE Run

## Current result

**The compound-call gap is closed.** The selected-file diagnostic now has exactly three bounded provider turns under one Run:

1. Offer **only `files_read`**, with `path` constrained to the selected file. No selected source bytes are transmitted in this initial request. Exactly one valid selected read call is accepted, bound by call ID to its actual Core invocation and successful read receipt.
2. Only after the actual authorized read and freshness verification, prepare the installed trusted pinned Skill script using those approved bytes, then offer **only `skill_selected_diagnostic`** with `{}`. Verify actual Terminal output and successful receipt. The model still cannot choose executable/script/path/argv/environment/limits.
3. Offer **no tools**, require a finished Markdown completion, and separately authorize/save/read back that exact Markdown. No automatic replay or further provider turn.

Core uses a fixed two-iteration tool phase plus one final completion, not a general model-driven agent loop. It rejects reordered tools, duplicate/replayed tool-call IDs, multiple calls in either turn, extra arguments, a second read instead of the diagnostic and tool calls in final completion. Source/Skill revisions, epochs, cancellation and authorization remain checked between rounds, at consent and immediately before dispatch.

## Executed acceptance

Private scratch app only (not shared/final dist):

```text
/Users/apetrenko/.hermes/cache/scratch/interactive-sequential-package/VardoAI-darwin-arm64/VardoAI.app
ASAR SHA-256: 908b8626066bcbe1940f348fabd0b441f548a64eb0a30e49e9b61edd3b74cde2
```

Fresh live LM Studio inference, real Core file reads, installed pinned script and Terminal worker effects, native synthetic consent responses and actual Markdown/SQLite persistence:

- `INTERACTIVE_LANE_SEQUENTIAL_EVIDENCE.json`: **PASS, explicitly sequential-only scope; 9 cases, 2 completed Runs/artifacts, 14 provider requests, 2 actual Terminal effects**.
- Both completed Runs show **two distinct provider tool-call IDs/results under the same Run**, followed by a third tool-free request. Actual diagnostic stdout is `       4\n`, exit `0`, managed group gone.
- Cases include exact Terminal allow without a Terminal action prompt, ask acceptance/refusal, deny over exact allow, Skill revoke during held diagnostic consent with late acceptance, selected-file read refusal and selected-source revoke during held read consent. Read denial/revocation stops after the first provider response: no diagnostic tool catalogue/result, no Terminal effect and no artifact.
- `INTERACTIVE_LANE_SEQUENTIAL_VERIFICATION.json`: **PASS**, independent SQLite readback, both provider call IDs/results and their Core receipt bindings, request SHA-256/Base64, source hash, Terminal output/receipt, third-turn final completion, artifact bytes/hash/inode, packaged-source and physical worker hashes. It performs **zero new provider requests**. `sequentialToolPairs` contains the exact IDs and Run bindings.
- Canonical `npm run test`: **436/436 PASS**, no failures/cancellations/skips. This includes **18 interactive-lane tests**, 15 sequential protocol/state variants, and retained protected MCP regressions. Targeted `interactive-lane + core/run + scoped-model-tools + protected-mcp` also passed **70/70**.

Unit provider responses are deterministic fixtures, not claimed as live model inference. Live evidence uses actual LM Studio completions; no response/model substitution or secret-backend fallback was introduced.

## Protected MCP regression: retained, packaged prerequisite blocked

The default packaged harness still executes the protected Bearer MCP live regression after the sequential lane. A fresh complete attempt, saved as `INTERACTIVE_LANE_SEQUENTIAL_PROTECTED_ATTEMPT.json`, completed all 9 sequential cases but failed before protected connection/call with **`MCP_SECRET_BACKEND_UNAVAILABLE`** from the actual packaged secret backend. It made **zero protected MCP requests/calls**. No plaintext fallback or fabricated success was used. This is **not** a fresh protected packaged PASS; the earlier compound-build protected PASS is historical only.

An earlier unavailable-secret attempt also exposed an unbounded graceful app close. Harness teardown now allows 10 seconds, then kills only its owned launched app if needed and saves the real blocker/evidence. The latest full attempt exits with failure and retained evidence instead of hanging. Secret content is never included in the report/evidence and the temporary credential file is removed.

The explicit `--sequential-only` harness option exists to exercise this independent requested gap while the unrelated OS-backed secret prerequisite is blocked. It labels `scope: sequential-only` and `protectedMCP: NOT_RUN_EXPLICIT_SCOPE`; the independent verifier preserves that distinction. The default has **not** silently dropped or mocked protected MCP coverage. Actual protected HTTP/schema/deny/revoke/credential tests remain green in the canonical suite.

Two initial live attempts with ambiguous formatting/count wording reached the real diagnostic but the selected reasoning model returned `finish_reason: length`; Core correctly created no artifact. They are retained as `INTERACTIVE_LANE_SEQUENTIAL_LENGTH_ATTEMPT.json`, `INTERACTIVE_LANE_SEQUENTIAL_FORMAT_ATTEMPT.json`, and the old canonical `INTERACTIVE_LANE_EVIDENCE.json` follow-up failure. A simple task prompt resolved the ambiguity without changing production token budgets or accepting truncated output. The old canonical verification file is historical and must not be used to verify that overwritten attempt; current verification uses the explicitly named sequential files.

## Reproduction against the parent's final app

The harness does not build, rewrite or re-sign its specified app. Parent should build the final app separately and run:

```sh
# Default: sequential diagnostic AND protected MCP regression.
node tests/interactive-lane-packaged.mjs "/absolute/final/VardoAI.app" "/absolute/full-evidence.json"
node tests/verify-interactive-lane-evidence.mjs "/absolute/full-evidence.json" "/absolute/full-verification.json"

# Explicit independent scope while real secret backend is blocked:
node tests/interactive-lane-packaged.mjs "/absolute/final/VardoAI.app" "/absolute/sequential-evidence.json" --sequential-only
node tests/verify-interactive-lane-evidence.mjs "/absolute/sequential-evidence.json" "/absolute/sequential-verification.json"
```

Prerequisites remain LM Studio at `127.0.0.1:1234`, a compatible model, existing Node/Playwright dependencies, and a final app containing this source. Full acceptance additionally needs the real secret backend to become available. Source/package hash mismatch requires a fresh compatible package/run, not edited expected hashes.

## Changes and handoff

- Production change limited to `core/run.mjs`: selected-read-first bounded state machine, delayed source/script preparation, per-turn catalogues, seen-call-ID rejection, final tool-free completion.
- Updated `tests/interactive-lane.test.mjs`, `tests/interactive-lane-packaged.mjs`, `tests/verify-interactive-lane-evidence.mjs` and interactive reports/evidence.
- No new ambient parameters/rights, no model-selected executable/path, no Core/MCP policy relaxation or production secret-backend changes.
- No shared backlog, shared/final dist, background implementation files, commits or ADR005/007 changes.
- Parent owns final rebuild/verification. **Remaining blocker for a fresh combined packaged PASS: actual secret backend returns `MCP_SECRET_BACKEND_UNAVAILABLE`.** The specific two-sequential-calls gap and its live denial/revoke acceptance are complete.
