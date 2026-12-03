# B027 — Shared bounded run queue and known resource locks

## Outcome

**PASS for B027 / QA-27 and QA-28 on the supported local execution paths.** The dependency-ready increment uses the existing B013 run/cancellation path, B017 Terminal and B018 bounded MCP client. It implements `docs/07_JOBS_AND_SCHEDULES.md` §§1–4 and the M4 queue requirements, without implementing scheduling, expanding provider catalogues or closing other M4/M0 gates.

The main window, quick panel, model result/proposal, Files, Terminal/manual skill scripts, Text, module UI calls, MCP operations, artifacts and memory operations now share one trusted Core queue. Project selection no longer acts as a global single-run lock. The Run retains its enqueue project, input/model, epochs, cancellation controller and callback identity. A UI project switch cannot retarget it. Existing brokers still validate exact arguments, current policy, resource identity, revisions and one-time approvals immediately before effects.

No commits were made. Existing uncommitted work, including `IDEA.md`, was retained. **Neither backlog file nor M0 was edited by this increment.** Earlier milestone evidence was not overwritten; regression harness reports were redirected to a separate scratch workspace.

## Implementation and limits

| Boundary | Implemented behavior |
|---|---|
| Global execution budget | Persistent `parallelLimit`, default **2**, integer **1–16**. One queue for both windows and all listed adapters. No additional within-Run tool parallelism. |
| Admission | At most **128 registered unfinished queue jobs**, including approval/resource waiters. Overflow returns `QUEUE_FULL`; it does not dispatch. Durable failed request rows can still exist in history. This is not a bound on all incoming Electron IPC messages. |
| Queue/resource wait | **30,000 ms per admission/resumption wait**, then `QUEUE_TIMEOUT`. It is not a total Run lifetime limit. |
| Native action consent | **30,000 ms per queued Run's native-dialog wait**, then `APPROVAL_TIMEOUT`; its dialog AbortController is closed. Existing broker grant expiry can reject continuation sooner or after time spent resuming. Installation/policy configuration dialogs outside Runs are not made queue jobs by this change. |
| Waiting approvals | Yield the execution slot; retain the bounded resource lease so a pending MCP/session invocation cannot race a second call. Independent resources continue. The existing lease owner may resume ahead of its own resource waiters, avoiding a self-deadlock. Resume checks the original project/epochs/cancellation again. |
| Ordering | FIFO among eligible new acquisitions; a resource-blocked request does not head-of-line block independent work. All keys are acquired atomically in deterministic sorted order. Shared readers coexist; an earlier waiting writer prevents later readers starving it. No partial key acquisition. |
| Resource declarations | Core/host adapter declarations only, never provider/renderer authority. At most **64 keys/job**, keys at most **8192 characters**, duplicate keys coalesced with exclusive dominance. Locks are process-local and are not OS filesystem locks. |
| Files | Explicit read/extraction paths use shared keys; writes use exclusive target keys; move acquires source and destination together. Parent paths are resolved, Unicode normalized and conservatively case-folded. Granted roots are checked before Files lock-key filesystem lookup. Existing descriptor/revision/no-clobber checks remain authoritative. |
| Other known conflicts | Terminal/manual scripts serialize by project. MCP calls serialize by project/connection; module UI calls conservatively serialize by module/project; memory operations serialize by project. These keys do not infer arbitrary cross-server/shared-global effects. |
| Cancel/revoke/deny | Queued cancellation removes the waiter. Enqueue epochs are checked before admission/resume; policy/source/root revocation cannot be adopted as a fresh grant. Existing broker checks remain before every actual provider/tool effect. Global policy changes also invalidate affected project epochs. |
| Limit reduction | Already executing work drains without forced rollback. No new admission while the active count is at/above the reduced limit. Thus a temporary old active count above a newly lowered setting is intentional, not new overbooking. |
| Running cancellation | Do not free its slot merely because AbortSignal fired: retain it until the awaited adapter/process cleanup returns. Preserve `EFFECT_UNKNOWN` for already-dispatched commands rather than asserting rollback. |
| Recovery | Persist Run rows, enqueue bindings and queue transitions, not executable closures. Initially queued/resource-waiting rows become interrupted (`Прервано`) on reopen. Potentially dispatched active states retain the existing reconciliation behavior. No queue entry is automatically replayed after restart. |

A lock is not permission. Terminal still always needs exact native consent and retains its prior environment, argv/cwd, timeout and output limits. The provider's first round still has only the exact selected `files_read`; the final round has no tools. No Codex/provider/worker capability was added. The queue is not an OS sandbox, cannot enumerate arbitrary shell side effects, and cannot coordinate external writers, other app instances or unrelated processes. File list/search and derived artifact orchestration are not new general multi-resource transactions; their existing validation remains necessary. Dynamically installed module/MCP self-descriptions do not acquire trusted resource policies automatically.

## Measured packaged evidence

Final acceptance: **December 2, 2026, 15:58:33 UTC**, macOS **27.2.1 / 26B131**, **arm64**, Node test runner **26.3.1**, packaged Electron **45.6.0**. Build and strict deep ad-hoc signature verification passed.

- Package: `dist/VardoAI-darwin-arm64/VardoAI.app`.
- ASAR SHA-256: `d363f44d5013ac884c724fc2acc48069550ae97b8467fa3e755e563074e54b2f`.
- Evidence: [`B027_PACKAGED_EVIDENCE.json`](B027_PACKAGED_EVIDENCE.json), SHA-256 `a628d235a5e65eac6f7cc9cf77de22085381e7a6496b4eb6aaacda29edf231dd`.
- Isolated fixtures/profile: `/Users/apetrenko/.hermes/cache/scratch/b027-packaged-7iROWx`.

Four locally authored harmless commands, each with a 700 ms timer, ran in four isolated granted projects. Start/end timestamps came from the actual child processes, not synthetic queue counters. Main/panel requests used the real packaged preload/IPC, Core, utility worker and SQLite paths.

| Configured limit | Actual overlapping fixture processes | Observed Core peak | First child start → last child end |
|---:|---:|---:|---:|
| 1 | 1 | 1 | 3194 ms |
| 2 | 2 | 2 | 1547 ms |
| 4 (N) | 4 | 4 | 767 ms |

These are single-sample scheduling measurements, not an LM Studio performance benchmark or a claim that 16 simultaneous model generations fit this Mac. Native picker/consent answers were injected by the trusted harness. Processes/files were real, locally authored and confined by fixture ownership, not by a claimed sandbox.

**Contention:** two same-project Terminal commands did not overlap. The second started **98 ms after** the first ended; an independent project's command started **27 ms after** the first began and overlapped it. A held native answer used **zero execution slots**; a same-project waiter remained resource-blocked while independent work completed. Owner resumption then completed before that waiter. Concurrent Files creates to one canonical path produced one verified success and one `DESTINATION_EXISTS`, preserving the winning bytes. A real two-key move preserved bytes and confirmed source absence. Source tests additionally cover opposite key order, shared readers, writer fairness and atomic acquisition.

**Bounded waiting:** without shortening production defaults, a held action consent failed with `APPROVAL_TIMEOUT` after **30,027 ms**; a real conflicting-resource waiter failed with `QUEUE_TIMEOUT` after **30,025 ms**. Neither fixture dispatched. These elapsed values include harness polling; they are not sub-millisecond timer guarantees.

**Authorization/context:** queued Stop, durable policy deny and root revocation each produced **zero fixture process starts and zero SDK invocation records** for the blocked Run. Native denial also dispatched nothing. Terminal, Text and Files submitted from both windows were observed waiting behind the same occupied limit-1 slot, with zero premature SDK/Files invocations. Two overlapping completed model loops used separate `fixture-A`/`fixture-B` selections, project/task/source markers and result files, with no cross-project markers and unchanged exact tool catalogues. Those **four provider requests used injected deterministic replies at the original fetch boundary; live inference was NOT_RUN**. This does not requalify LM Studio or Codex integration.

**Cleanup/read-back:** all **24 unique fixture PIDs** independently returned ESRCH after completion/cancellation; queue jobs and resource leases were empty. UI Stop of an already-dispatched command retained `EFFECT_UNKNOWN`, plus a real SIGTERM/cancelled observation with `groupGone:true`; it did not claim side effects were undone. Independent read-only verification reopened the exact SQLite profile, matched **37 Runs / 263 queue records**, checked integrity/foreign keys, re-read surviving AI output bytes against successful durable write receipts, recomputed process overlaps, and checked final source/archive hashes. That verifier sends **zero new provider requests**. Restart retained limit 4 with no queued closures, locks or automatic dispatch.

## Executed verification

```sh
npm test
npm run package
node tests/queue-packaged.mjs
node tests/verify-queue-evidence.mjs
TMPDIR="$HOME/.hermes/cache/scratch" npm run smoke
codesign --verify --deep --strict dist/VardoAI-darwin-arm64/VardoAI.app
```

- **Full suite: 232 passed, 0 failed, 0 skipped/cancelled.** Nine queue/host tests are included, covering runtime lowering, capacity, timeout, cancellation, stale authority, opposing multi-key order, shared/exclusive writer fairness, observer cancellation, bounded pending-session leases and restart classification.
- **Fresh packaged B027 harness: 14 cases PASS**, including real 30-second defaults and actual UI Run-specific/global Stop.
- **Independent saved-evidence verifier: PASS**, final source/archive hashes match.
- **Packaged shell smoke and codesign: PASS.** Keychain opt-in was not requested; smoke did not upgrade that gate.
- Final-package regressions: memory modes **21 cases PASS**, Terminal **12 PASS**, MCP **12 PASS**, module UI **14 PASS**, artifacts **20 PASS**. Reports were written under `/Users/apetrenko/.hermes/cache/scratch/b027-regressions-khbxoo75/docs/reports`, leaving historical repository reports intact.

## Files and remaining scope

Created `core/queue.mjs`, `desktop/run-queue.mjs`, `tests/queue.test.mjs`, `tests/queue-host.test.mjs`, `tests/queue-packaged.mjs`, `tests/verify-queue-evidence.mjs`, this report and its evidence JSON. Updated only queue integration in existing `core/run.mjs`, `core/proposal.mjs`, `desktop/main.cjs`, `desktop/store.cjs`, `desktop/preload.cjs`, `desktop/ui.js`, `desktop/index.html`, the packaging allowlist and README; prior changes in those files were preserved.

No external service/install/network blocker occurred. Initial red tests established the missing queue/preference behavior; a later failing retained-consent test identified and corrected a possible same-session admission race. Final verification has no unresolved failures. B028+ scheduling/deadline policies, future general resource adapters, cross-process locks, live model stress tests, detached-descendant containment and unrelated M0/provider gates remain outside this increment. **Stop here at B027.**
