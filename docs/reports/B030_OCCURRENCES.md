# B030 — durable Core schedule occurrences

**Status:** PASS — Core component / real SQLite + queue + local synthetic-effect integration. **Not a packaged/live-provider/background-scheduler acceptance claim.**

Verified on December 3, 2026, local macOS 27.2.1 (26B131), arm64, Node v26.3.1, SQLite 3.54.1. Requirements: ADR 007; `docs/07_JOBS_AND_SCHEDULES.md` §§7–10; B030. No Codex prerequisite was silently imposed or bypassed.

## Delivered

- Append-only, checksummed storage migration adds `schedule_cursors` and `schedule_occurrences`. SQLite enforces **UNIQUE(scheduleId, scheduledForUTC)** independently of definition revision and **UNIQUE(runId)**. UTC instant, civil slot, offset, revision, project, missed count, deadline, epochs, actual start, outcome and diagnostic reason are durable.
- `core/occurrences.mjs` provides explicit Core ticks and dispatch orchestration over the existing `RunQueue`. It does not create an alternate executor, call a provider implicitly, or use the selected UI project as authority.
- A transaction advances the revision-specific cursor and materializes due slots. Earlier unprocessed slots become `coalesced` / `skipped`; only the latest can run. A newer due replaces an older unstarted queued/waiting candidate. A started Run is never converted into catch-up. Same-schedule work is serialized; later due slots retain one latest pending candidate while the prior execution finishes.
- Default definitions from B029 retain `maxLateness=14400000`. The stored deadline is tested at tick, queue acquisition, and **immediately before actual first dispatch**, including after asynchronous preparation. Exactly four hours is allowed; one millisecond later is `skipped_expired`. Custom lateness and explicit null are supported. `skip` uses the independently configurable technical `dispatchGrace` (default 60000 ms), not four hours. A started Run is not cut off by maxLateness.
- Run creation, occurrence linkage, captured epochs and origin journal are atomic. Queue timeout/capacity does not discard durable unstarted work or busy-loop; a later tick can reattempt with the same Run. Definition edits invalidate obsolete pending candidates and start their new cursor from B029's saved future slot. Backwards clocks and repeated ticks/startups do not duplicate a slot.
- Before start, recheck the project, enabled definition/revision, pinned epochs, cancellation, deadline, current policy and trusted source/package validator. Recheck after synchronous validator/authorization callbacks as well. Async validators/authorizers and malformed/boolean/`approved` authorization values fail closed.
- `ask` persists `waiting_approval` without an execution slot, timer-bound ephemeral grant or stored approval. Restart preserves this known-never-dispatched wait. `recheck(project,id)` is **not approval**: it only reruns current authorization and all freshness/deadline guards. Denial, expiry, cancellation and revocation win over a late response.
- Startup runs after existing B043 Store recovery. A provably unstarted queued occurrence can requeue with its existing Run; a started/interrupted occurrence is never replayed. Unknown receipts or a reconciliation-required Run dominate stale occurrence success. Unknown effects also block subsequent pending occurrences of the **same schedule**. No API in this task clears unknown state or claims external exactly-once execution.

## Trusted adapter boundary / integration instructions

Import `createOccurrenceScheduler` from `core/occurrences.mjs`, supply the Core Store and the **existing shared queue**, a trusted synchronous `authorize(context)` returning exactly `allow` / `ask` / `deny`, a synchronous `validate(context)` returning undefined or throwing, and a trusted `execute(context)` adapter. The clock dependency is application-local; production defaults to `Date.now`.

`execute` receives the pinned schedule/occurrence/epochs, current policy, AbortSignal and `beforeDispatch()`. Call that guard immediately before every actual AI/tool dispatch, with no intervening await, and retain the normal **exact-action Core broker**. Return an explicit verified `{outcome:'succeeded'|'failed'|'unknown', result?:string}`. Missing dispatch guard or outcome is not success. Eligibility to start a schedule is never blanket approval of its tools, scripts, sources or packages. Default eligibility is `ask`; nothing auto-allows on restart.

`tick()` advances/materializes and starts eligible work; `settled()` waits for currently launched work; `stop()` aborts that work and waits for it to settle. `occurrences(project,scheduleId?)` is project scoped. The host must bind any future IPC to its trusted sender/project, not forward caller-provided identity as authority.

**Intentionally not wired into `desktop/main.cjs`:** no user schedules were enabled or executed. B031/B032/B044 must connect trusted provider/source/package adapters, UI consent/notifications, host lifecycle ticks/resume and the shared queue. Durable action-level background approval across provider/tool waits is not supplied by an occurrence eligibility callback. B029's definition `nextDue` remains its saved snapshot; progression is in `schedule_cursors`, for the future history UI to consume.

## Verification

```sh
node --test tests/occurrences*.test.mjs
node --test tests/occurrences*.test.mjs tests/schedules.test.mjs tests/queue.test.mjs tests/queue-host.test.mjs tests/migrations.test.mjs tests/recovery.test.mjs
node --test --test-concurrency=1 tests/*.test.mjs core/*.test.mjs
```

- B030 tests: **25 passed, 0 failed**.
- Focused occurrence/schedule/queue/storage/recovery regression run: **68 passed, 0 failed**.
- Full suite with serial test-file execution: **321 passed, 0 failed**.
- Fresh canonical **`npm run test`: 321 passed, 0 failed**, exit 0; workspace verification evidence recorded as passed/full. Earlier parallel runs exposed an intermittent `tests/sdk-negative.test.mjs` initialization **HANDSHAKE_TIMEOUT** in “uncooperative invoke is killed by bounded timeout and outstanding health settles” (one recorded run: 319 passed / 320 tests). That test passed in the fresh canonical run, its isolated rerun, and the full serial run. SDK code/timeouts were not changed; the intermittent failure remains documented rather than hidden.
- `node --check` on the new implementation/schema/tests and `git diff --check`: PASS.

Tests use real disk SQLite databases, the production queue and Core broker, application-local clocks, isolated scratch profiles/projects, verified local file effects and actual child-process SIGKILL. Crash points: queued, persisted ask, asynchronous preparation before dispatch, durable dispatched receipt before effect, effect applied with lost reply, completed occurrence. The lost-reply counter is independently one before and after repeated restarts; its unfinished Core receipt becomes unknown. A future due does not bypass that reconciliation block. An actual Core policy deny prevents the local write even when schedule-start eligibility says allow.

Other tested boundaries: four-hour inclusion/exclusion, expired occupied queue, grace expiry, unlimited/custom lateness, no cutoff after start, multiple missed days, a still-running prior occurrence, superseded queue candidate, late ask response races, source/package invalidation, last synchronous validator revocation, project isolation, DST first-fold uniqueness, clock rollback, duplicate-key rejection, insertion-trigger rollback, old-schema migration and preserved revision history.

**QA evidence boundary:** QA-30–34 are exercised at Core/queue/storage/local-effect level; QA-36 has real local-effect lost-reply/restart evidence, not a new native-helper fault matrix. QA-35's schedule no-replay invariant is exercised with a real local counter and Core receipts, **not** a new MCP transport/idempotency test. Packaged UI, real LM/Codex inference, notifications, OS login/background/resume, full MCP QA-35 and final end-to-end acceptance remain NOT_RUN here.

## Files / scope preservation

Created:
- `core/occurrences.mjs`
- `desktop/occurrences-schema.cjs`
- `tests/occurrences.test.mjs`
- `tests/occurrences-restart.test.mjs`
- `tests/occurrences-process.mjs`
- `docs/reports/B030_OCCURRENCES.md`

Targeted edits only:
- `desktop/storage-schema.cjs`: append one migration import; preserve earlier migration SQL/checksums and concurrent changes.
- `tests/schedules.test.mjs`: the v7 fixture drops the new post-v7 tables before reconstructing v7; preserves the existing tests.

No edits to global backlog, M0, ADR, main/preload, skill-lane implementation or package scripts; no commits, shared dist rebuilds, login items, OS time/timezone changes or user schedule execution. The broader full-suite native tests use their existing isolated scratch builds, not shared dist.

## Remaining limits

Single trusted Core owner per Store, matching the current Store/recovery/queue contract; this is not multi-host scheduling or OS sandboxing. Catch-up materialization is capped at 10000 due slots per transaction; exceeding that fails explicitly with `SCHEDULE_CATCHUP_LIMIT` and rolls back, never dispatching a silently truncated older candidate. There is no automatic replay/reconciliation API for unknown effects. A trusted execution adapter must itself obey the guard and existing Core action brokers; arbitrary modules are not given this callback API as authority.
