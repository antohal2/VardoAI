# B042 — Core/LM revocation and durable memory tombstones

## Scope and status

Memory/storage/provenance slice implemented and targeted checks PASS. This report does **not** close B026, B021, Codex provider-session invalidation, or the overall QA matrix. Source/context lifecycle lane and any packaged acceptance are reported separately below when available. No global backlog/M0 updates or commits were made.

## Observed gaps fixed

- B024 deleted rows retained status but B025 could immediately auto-publish a new ID from the same source revision, including after reopening SQLite. New additive migration `desktop/revocation-schema.cjs` creates durable `memory_tombstones` and backfills previously deleted rows without rewriting earlier migration checksums.
- Tombstones bind record/revision and Core-owned processing basis: source ID/revision, explicit manual-portion digest (original and edited), and transitive parent IDs/revisions/bases. Provider run IDs and candidate wording are not identity. A conservative whole-source-revision match blocks paraphrases from that same processed revision; a genuinely changed source revision is a new basis. No claim is made to recognize arbitrary semantic equivalents across unrelated sources.
- Deletion, tombstone, descendant invalidation, FTS removal, change log and context epoch commit/roll back together. Deletion remains possible after source revocation without re-reading revoked bytes, while exact revision, current project and memory read/write policy/consent remain required.
- Automated candidate submission returns `{status:'skipped',reason:'MEMORY_TOMBSTONED'}` before publication/candidate storage and does not change epochs. This also suppresses automatic re-suggestions. Manual creation or explicit acceptance of an already stored, still-authorized candidate is a deliberate user re-save as a separate record; it does not remove a tombstone or reopen automatic recreation. Restoring a source is explicit and independently does not clear tombstones.
- Pending agent candidates whose parent memory was deleted are excluded from listing instead of raising `MEMORY_SCOPE` for the whole candidate list.
- B048 memory-derived reports had file/source lineage but no memory dependency enforcement on later opening. Artifacts now capture memory references from trusted Core `LiveMemoryReceipt`s. Historical artifacts recover those references from their creator run's receipts, without rewriting receipts or trusting citation text. Opening requires a fresh revision-pinned memory lease and checks again after asynchronous target/source reads. Missing trusted memory validator fails closed. The desktop artifact-open path supplies the existing live-memory authority/consent mechanism; source-free reports are unchanged.

## Verification

Reproduced RED before implementation: same-source and manual replay resurrected deleted data; delete after revocation failed with `SOURCE_REVOKED`; candidate listing failed with `MEMORY_SCOPE`; memory report had no memory lineage. Additional RED proved deleting derived memory failed to suppress its source basis and edited manual portions were not suppressed. All fixed by the subsequent implementation.

Executed on the local repository:

```sh
node --test tests/revocation-memory.test.mjs tests/revocation-provenance.test.mjs tests/memory.test.mjs tests/memory-modes.test.mjs tests/live-memory.test.mjs tests/artifacts.test.mjs
node --check desktop/main.cjs
node --check desktop/storage-schema.cjs
```

Observed **42 tests PASS, 0 failures**; both syntax checks exit 0. Coverage includes migration of legacy deleted records, a fresh OS process replay against the same SQLite database, real native Files operations and synthetic HTTP memory inference, rollback fault injection, explicit restoration, changed revisions, transitive derived bases, original/edited manual digests, historical report receipt recovery, report refusal after source revocation and memory deletion, a deletion raced inside the final target read, and preservation of historical report bytes/receipts. A dedicated native memory-report integration made exactly one synthetic HTTP provider request, successfully reopened the result, refused it after source revocation, allowed it only after explicit source restoration, and refused it after parent memory deletion; creator-run receipts and disk bytes remained identical. The initial scoped verification omitted unrelated tests as requested. A subsequent explicit verification request ran `npm run test`: **378 tests PASS, 0 failures, 0 skipped**, exit 0. This is full test-suite evidence, not packaged/live-provider acceptance.

## Evidence boundaries and coordination

- Synthetic fixture data only; deterministic HTTP responses are **not live LM Studio inference**.
- Packaged B042 UI/provider acceptance in this slice: **NOT_RUN**. No external provider erasure or Codex session behavior is claimed.
- Owned files: `core/memory.mjs`, `core/memory-modes.mjs`, new `core/memory-tombstones.mjs`, `core/artifacts.mjs`, new `desktop/revocation-schema.cjs`, additive registration in `desktop/storage-schema.cjs`, new `tests/revocation-memory.test.mjs`, new `tests/revocation-provenance.test.mjs`, this report.
- Small shared-host patch: `desktop/main.cjs` only `artifactsFor(projectId, prepareMemory)` and the artifact-open lease/consent callback. Concurrent lifecycle edits in that file were preserved and re-read. Lifecycle lane owns source revocation, queued/running contexts and scheduled provider sends; do not overwrite those changes.
- Historical receipts and external files remain audit/user data; deletion does not erase already sent provider data. QA-24 memory deletion is separate from QA-25 source/provider history revocation; ADR007 permits this Core/LM work without silently accepting Codex.
