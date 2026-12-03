# B043 — Core/LM crash recovery

## Outcome and acceptance boundary

**Implemented; targeted component and synthetic HTTP integration checks PASS.** This is the Core/LM portion of B028 under ADR 007, not acceptance of Codex/B021 or full B028. No backlog or M0 status was changed.

The previous `Store` constructor inferred uncertainty from run status alone. It neither reconciled individual invocations nor persisted restart receipts. Startup now reconciles the existing trusted Core `v1:*` journal transactionally before returning a Store. No tools, provider requests, result-path reads, process launches, grants, or retries are invoked by recovery.

## Durable behavior

| Durable evidence at process loss | Restart action |
|---|---|
| Bound Run; no ToolInvocation | Active run becomes `Прервано`; no tool receipt invented. |
| ToolInvocation only, prepared, or authorized; no dispatched marker | Append bound `cancelled_before_dispatch`, code `CORE_RESTART_BEFORE_DISPATCH`; active run becomes `Прервано`. Approval is not restored. |
| Dispatched registered read with no terminal receipt | Append `failed`, code `CORE_RESTART_READ_INTERRUPTED`; active run becomes `Прервано`. No automatic reread/provider retry. |
| Dispatched changing call with no terminal receipt | Append `unknown`, code `CORE_RESTART_EFFECT_UNKNOWN`; run becomes `Нужна проверка результата`. |
| Crash after dispatched marker but before the effect callback | Also `unknown` for a changing call, even when the fixture proves no file was created: the durable marker cannot distinguish this cut from a lost reply. |
| Persisted succeeded / failed / unknown / cancelled_before_dispatch | Preserve the exact receipt and binding. A successful tool receipt alone does not establish completion of the whole run. |
| Cancellation before dispatch | Preserve the broker's definite non-dispatch receipt. No disk effect. |
| Cancellation after a verified effect | Preserve succeeded receipt and actual effect; cancellation is not rollback. |
| Cancellation requested after effect, reply lost | `unknown`, not a claim that the change was cancelled. |
| Unknown receipt beside a terminal run label | Unknown wins; a misleading cancelled/completed label cannot hide an unresolved effect. |
| Malformed, unsupported, orphaned, contradictory or cross-bound Core journal | Fail closed to `Нужна проверка результата`; do not manufacture non-dispatch proof. |
| Legacy/other adapter active run without sufficient Core proof | Retain conservative previous behavior; queued/resource waiting runs are interrupted. Other adapter receipts are not rewritten. |

Reconciliation appends v1-compatible receipts and a separate `recovery:Run` diagnostic event; it preserves original events, partial text, result string, invocation IDs, run/session/project binding, and epochs. Receipt writes and run status updates share one `BEGIN IMMEDIATE` transaction. A second restart produces no additional changes. A real SIGKILL inside that transaction demonstrated rollback and one subsequent reconciliation.

The persisted-v1 reader intentionally understands only the present Files contract shapes, with a closed read-only registry. New/unsupported schemas require review rather than being inferred safe. This reader is not a permission or dispatch API. It validates binding and persisted shape; it does not authenticate a tampered database as a trusted new source of authority.

## Executed verification

Environment observed through tools: macOS **27.2.1 / 26B131**, arm64, Node **v26.3.1**, SQLite **3.54.1**.

```sh
TMPDIR="$HOME/.hermes/cache/scratch" node --test tests/recovery.test.mjs tests/store.test.mjs tests/migrations.test.mjs
```

**30 targeted tests PASS, 0 failures**: 25 dedicated recovery tests plus 5 existing storage/migration checks.

Following the explicit verification follow-up, the full suite was also executed:

```sh
TMPDIR="$HOME/.hermes/cache/scratch" npm run test
```

**289 tests PASS, 0 failures; exit 0.** The workspace tool recorded fresh full-scope passing verification evidence for canonical command `npm run test`. The first full run exposed two failures, both repaired before this passing run:

- `tests/queue-host.test.mjs` expected the legacy fallback to remain event-free. Recovery now preserves that compatibility when there is no bound Core journal; receipt-aware Core recovery still appends its diagnostics. No queue source/test was changed.
- The v7 fixture in `tests/schedules.test.mjs` removed only migration 8 while the shared workspace had acquired migration 9. Its synthetic downgrade now removes all post-v7 ledger rows and the current post-v7 fixture tables; the upgrade assertion uses the actual current schema version. Migration validation was not weakened, and no production schedule/policy/schema code was changed.

No shared dist rebuild, packaging, or runtime boot was performed.

```sh
node --check core/recovery.cjs
node --check desktop/store.cjs
node --check tests/recovery-process.mjs
node --check tests/recovery.test.mjs
git diff --check -- core/recovery.cjs desktop/store.cjs tests/recovery-process.mjs tests/recovery.test.mjs
```

All exited 0. TDD evidence: the initial dedicated matrix failed nine cases against the old status-only recovery; the later invalid-arguments case failed before persisted-shape validation was tightened. Final checks are green.

### Actual process/effect coverage

- Dedicated subprocesses are killed with real `SIGKILL` at invocation-only, prepared, waiting-for-approval, authorized, dispatched-before-callback, after fsynced disk effect, before durable success receipt, and after durable success receipt cuts. Cancellation is tested before authorization/dispatch and after effect, including cancellation plus lost reply.
- The synthetic changing callback appends exactly `effect\n` to its own fixture file and fsyncs it. Independent restart processes read the SQLite state; the parent verifies file bytes and successful receipt SHA-256. Two restarts leave exactly one effect and identical receipts. Unknown remains unknown even when the test can independently see the file.
- Five additional scenarios run the **actual `core/run.mjs`, actual Files read/create path, broker, LM Studio protocol adapter, SQLite Store, and loopback HTTP transport**. The server supplies explicitly synthetic completions; it is **not live LM Studio inference**. Cuts cover provider request loss, write dispatch before actual creation, actual Markdown creation with lost durable receipt, durable success before run completion, and normally completed run.
- The parent checks actual generated Markdown bytes, source provenance section, digest against the exact invocation, unchanged synthetic source, request log (one or two requests as appropriate), and no further provider requests/results on two restarts.
- Recovery itself is killed after a receipt insert but before transaction commit. Raw SQLite inspection confirms no partial recovery receipt/status commit, integrity check is OK, then a fresh process reconciles exactly once.
- Additional checks cover run/session/project binding, malformed JSON, orphan receipts, invalid arguments, known terminal receipts across cancellation and separate project history, every present canonical Files invocation shape, and conservative mixed-adapter handling.
- Dedicated fixtures now use explicit fresh directories under `~/.hermes/cache/scratch` and are removed after the checks. The host's actual initial `TMPDIR` unexpectedly resolved to the macOS system temporary directory; the final reproduction command explicitly sets `TMPDIR` for the pre-existing regression tests too. No personal project files, provider histories, credentials, or private documents were read. No native build or shared `dist` write was needed.

## Owned file changes

- `core/recovery.cjs` — new startup reconciliation module.
- `desktop/store.cjs` — **constructor only**: replace the old two status UPDATE statements with synchronous transactional reconciliation after schema migration. All pre-existing edits in the rest of this shared dirty file are preserved.
- `tests/recovery-process.mjs` — dedicated synthetic crash/restart/HTTP fixture process. Recovery-crash injection is confined to this test process; production has no fault-injection hook.
- `tests/recovery.test.mjs` — process-fault, disk-effect, receipt, isolation, corruption and idempotent-restart tests.
- `tests/schedules.test.mjs` — storage migration fixture only: reconstruct a consistent v7 database and assert migration to the actual latest version; added during full-suite verification repair.
- `docs/reports/B043_CORE_RECOVERY.md` — this report and reproduction commands.

No edits to contracts, broker, Terminal/Skills/Memory policy, queue implementation, production schemas/migration ledger, packaging, shared dist, backlog, M0, or other reports. Unrelated pre-existing changes are preserved. No commits.

## Explicit remaining boundaries

1. **NOT_RUN:** live LM Studio model inference, packaged UI/host process death, Codex integration, full B028 and B040 acceptance. Synthetic protocol results are not promoted to those gates.
2. **Not power-loss testing:** SIGKILL and SQLite transaction recovery are proven, not hardware/filesystem durability under power failure, full disk or arbitrary I/O corruption. Recovery errors propagate out of Store construction; there is no fallback dispatch path.
3. **No replay/reconciliation permission API:** startup does not automatically retry, requeue, restore one-shot approval, inspect external effects, infer success from file existence, or resolve unknown. No manual-resolution UI, idempotency backend or durable equivalent-resource quarantine was added. A deliberately new user invocation still goes through existing current authorization; this task does not promise deduplication across intentionally new run IDs.
4. **Other adapters unchanged:** Terminal, Skills, Memory, MCP, SDK/model-tool worker journals and cleanup are outside this reader's acceptance scope. Opaque mixed-adapter active runs remain conservative. No process is killed by recovery, so PID reuse cannot cause an arbitrary cleanup kill.
5. **Existing single Store owner requirement remains.** This is startup recovery after the previous owner died, not multi-host leader election or recovery while another host still executes.
6. **Receipt truth remains the broker's contract:** known terminal receipts are preserved, not re-audited against external systems. Changes to tool definitions or future effect classifications must extend the closed persisted reader and its parity checks explicitly.

No remaining failure in the targeted verification. Independent review by the coordinating agent is still appropriate before accepting the shared workspace changes.
