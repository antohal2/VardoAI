# B048 — narrow live LM Studio memory and agent-origin candidates

## Outcome

**PASS for this explicitly bounded B048 integration**, verified on **December 3, 2026** on this Mac, against ADR 007 and the existing B024/B025/B051 contracts. This does not close Codex acceptance, general B026 provenance/session invalidation, ambient memory collection or the overall MVP.

Final private packaged acceptance: **15 cases, 5 actual LM Studio completions, 4 receipt-backed Markdown artifacts**. One completed inference deliberately fails the subsequent source-revision/write guard and creates no artifact. The final focused regression run: **27 passed, 0 failed** (9 B048 tests plus directly related Memory/modes/policy alignment tests). The initial verification respected the requested focused scope. **On the user's subsequent explicit verification request, `npm run test` was executed: 364 passed, 0 failed/cancelled/skipped, exit 0** (29.3 seconds). The runtime recorded fresh full-workspace passing verification evidence. No additional shell smoke was run.

Only locally authored synthetic text/memory, two scratch projects and a new isolated profile were used. Native picker/consent answers and timing faults are synthetic; Electron IPC, Core policy, native Files snapshots, local model responses, SQLite and disk effects are real. Fetch observation forwards the original request to LM Studio; it is not a provider fixture or packet capture. No real user documents/memory/profile, credentials, external service, new model tool or executable authority were used. Existing dirty-tree work was preserved. No commits, backlog edits, M0 edits or ADR changes were made.

## Implemented boundary

- Opt-in is **per request**, not inferred from search history, a memory mode, model text or an `origin` field. The UI provides checkboxes for the currently selected record and separately for storing the response as a candidate. Selection clears with the existing project/epoch-bound memory view and after submission. Without opt-in, existing runs do not acquire memory implicitly.
- The narrow memory-only route sends only exact selected **active project-scoped** records. The Core API accepts up to eight distinct `{id, revision}` selectors, with a 64,000-byte aggregate context bound; the UI selects one. Global preferences, foreign-project records, stale revisions and unselected records are not automatically included. The host still requires an explicitly enabled anchor file/root and connected model, but **does not read or transmit that anchor or ambient project-source text** in this route.
- There is one bounded completion with `tools: []` and `tool_choice: 'none'`. Memory text/evidence are user-role untrusted data, never system instructions or permissions. No Skills, history, Terminal, MCP or module tools are added. Proposal/destination/Skill combinations are rejected for memory runs.
- Core pins selected record bytes/revisions, recursive parent revisions, exact file-source bindings/hashes, selected project, cancellation and both epochs. `memory_read` allow skips action consent; ask requires literal `true` for the exact selection and each later use; deny stops. Both original `files_read` and `files_read_text` denies remain effective for linked evidence, and source snapshots retain their own exact action consent.
- Every provider send and Markdown/candidate write uses a new private authorization continuation. Files authorizations are collected before the final synchronous snapshots; source revision/root/binding checks and memory/policy/project/epoch checks execute after awaited consent and journaling, immediately before the send/effect. The Markdown path rechecks **after target-write consent** and inside the native-write continuation, not merely before showing a preview. Final source rechecks also cover agent-candidate acceptance in the local editor.
- The optional candidate is the actual bounded final model response, not an invented parser result. Core supplies `origin: agent`, provider/run provenance, recursive parent IDs/revisions and `authority: untrusted-data-only`. The model supplies **text only**, not a target, scope, source, permission or rule. The target is the first exact selected record. This intentionally conservative slice stores it as a **separate conflict**, even under auto: it never overwrites a selected/manual record or directly activates FTS. Manual mode skips storage. Source/default/project rule precedence applies to all contributing lineage sources, including derived memory; any contributing effective manual rule suppresses the candidate.
- Candidate and its successful receipt share one SQLite transaction. Receipt failure rolls back the row and epoch. If candidate permission is denied after a successful Markdown write, the artifact remains real and the run explicitly reports `candidate: not_saved`; it does not pretend the candidate was saved or the file rolled back. User acceptance creates a separate record with revision-bound parent edges; later manual parent edits invalidate the accepted derived record/index. Existing manual text and revision remain authoritative.

## Executed packaged matrix

| Case | Provider requests | Observed effect |
|---|---:|---|
| Current selected memory, ask, actual UI opt-in | 1 | Model repeats selected marker; sourced Markdown; separate agent conflict |
| Current manually edited memory, allow | 1 | Model sees revision 2/new marker; no Memory action dialogs; separate conflict |
| Denied linked source | 0 | Zero opens of protected `denied.txt`; no artifact |
| Revoked linked source | 0 | Zero opens of `revoked.txt`; no artifact |
| Foreign-project record selector | 0 | No disclosure/artifact |
| Old memory revision | 0 | Revision conflict |
| Memory-read deny | 0 | No disclosure/artifact |
| Declined memory-read ask | 0 | No disclosure/artifact |
| Physical source revision changed at final provider authorization receipt | 0 | No stale send |
| Physical source revision changed during target-write consent | 1 | Actual model reply retained in trace; no file/artifact |
| Source revoked while provider-send consent is held | 0 | Cancelled/stale run; late answer cannot send |
| Cancelled while provider-send consent is held | 0 | No send/effect |
| Candidate-write deny | 1 | Verified Markdown; candidate explicitly not saved; manual memory unchanged |
| Source manual-mode rule | 1 | Verified Markdown; candidate explicitly skipped |
| Restart with old record revision | 0 | No implicit freshness/permission restoration |

Every captured inference body contains only the selected/current memory marker. Unselected, denied, revoked, foreign and raw-source marker strings are absent. The positive replies are actual model text containing the selected marker, not only an HTTP start or a harness-synthesized response. The final model was `qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive` on `http://127.0.0.1:1234/v1`; packaged Electron is 45.6.0, locally ad-hoc signed.

## Durable and independent verification

Evidence: `B048_LIVE_MEMORY_EVIDENCE.json`. A separate process, `tests/verify-live-memory-evidence.mjs`, reopens the exact SQLite profile read-only, compares all captured tables, checks `quick_check=ok`, recomputes exact request SHA-256/Base64 and response hashes, checks model/tool catalogue/terminal finish reason, associates authorization and candidate receipts with each actual request, and independently checks artifact bytes, inode identities and durable successful write invocations/receipts. It also checks denied/revoked zero-open cases, no files for failed runs, ask versus allow dialogs and absence of Terminal/MCP/module execution.

Final durable state: **6 memory records, 2 agent candidates, 1 parent edge, 5 indexed entries**. One accepted agent-derived record is invalidated and absent from FTS after the original is manually edited; the original survives at revision 2 with the new manual marker. The second candidate remains a separate conflict. Candidate IDs never occur in active FTS.

- Isolated final root: `/Users/apetrenko/.hermes/cache/scratch/b048-live-tKCrbd`
- Private build: `/Users/apetrenko/.hermes/cache/scratch/b048-private-package/VardoAI-darwin-arm64/VardoAI.app`
- Final ASAR SHA-256: `25a30467094556127bc4f375c1b66b98896f8734cf0346a244c1ea65668a9886`
- Evidence SHA-256: `a0b7d155a213ae445565e57f3806f9cc76fef75d716f7a8f9990842dd904b328`
- Independent result: `B048_LIVE_MEMORY_VERIFICATION.json`; **0 new provider requests**. The packaged harness compares eight actual archived runtime-source hashes against the final source tree; the verifier rechecks the archive hash and source hashes. Strict deep codesign verification passed.

## Reproduction / use

```sh
node --test tests/live-memory.test.mjs tests/memory.test.mjs tests/memory-modes.test.mjs tests/policy-alignment.test.mjs
node scripts/package.mjs --out /Users/apetrenko/.hermes/cache/scratch/b048-private-package
node tests/live-memory-packaged.mjs /Users/apetrenko/.hermes/cache/scratch/b048-private-package/VardoAI-darwin-arm64/VardoAI.app/Contents/MacOS/VardoAI
node tests/verify-live-memory-evidence.mjs
codesign --verify --deep --strict /Users/apetrenko/.hermes/cache/scratch/b048-private-package/VardoAI-darwin-arm64/VardoAI.app
git diff --check
```

The live harness requires the local LM Studio model catalogue/completion endpoint and creates its own scratch fixtures/profile. It never uses the ordinary profile. The saved-evidence verifier does not call a model. In the UI, search current memory, choose a project record, enable the Memory-panel opt-in (and optional candidate), then submit an ordinary result task with an enabled anchor source/model. Source and write approvals remain separate.

## Files and issues

New: `core/live-memory.mjs`, `core/live-memory-run.mjs`, `tests/live-memory.test.mjs`, `tests/live-memory-packaged.mjs`, `tests/verify-live-memory-evidence.mjs`, this report and the B048 evidence/verification/attempt JSON files. Incremental edits: `core/memory.mjs`, `core/memory-modes.mjs`, `core/files.mjs` (new private `prepareSources`, existing `verifySources` behavior retained), `desktop/main.cjs`, `desktop/ui.js`, `desktop/index.html`, `scripts/package.mjs`. No schema migration was needed.

The first packaged attempt completed inference but timed out waiting for a harness dialog label: the actual purpose is `write_text`, not `files_write_text`. The label was corrected and the complete matrix rerun on fresh profiles. `B048_LIVE_MEMORY_ATTEMPT.json` retains that failed attempt; it is not counted as final PASS. A later focused regression caught a derived-memory source rule being bypassed by project/default candidate mode; the real failing `conflict` versus `skipped` assertion was fixed by evaluating all contributing source rules, then the targeted tests, final private build and complete live matrix were rerun. No current blocker remains for the bounded path.

Limits remain explicit: no ambient retrieval/semantic search, automatic candidate replacement, global-memory provider disclosure, durable provider sessions, general history/artifact retraction or Codex memory integration. Previously transmitted bytes cannot be recalled. Existing local artifacts/history are not secure-erased by memory invalidation. The native/worker process boundary is not represented as a general OS sandbox. Broad memory/provider acceptance outside this slice remains unclaimed.
