# B024 — Core memory, local index and source-visible editor

## Result and boundary

**PASS for B024's implemented local memory increment, verified on December 2, 2026.** The actual backlog DoD was read: “Запись имеет scope/evidence/revision; edit/delete обновляют индекс и производные данные; пользователь видит источник.” Dependencies B007, B008 and B011 are recorded PASS. The implementation follows `06_DATA_AND_MEMORY.md` and the existing Core project/policy/SQLite boundaries.

This is not acceptance of all M4 or all QA-22/24/25 scenarios. **Live inference: NOT_RUN; model requests in packaged acceptance: 0.** No memory is automatically included in provider requests. B025's suggestions/automatic modes and B026's general source graph, anti-recreation tombstones and provider-session invalidation remain separate work. Neither backlog format, M0, previous milestone reports/evidence nor `IDEA.md` was edited by this increment. Existing unrelated uncommitted changes were retained; no commits were made.

## What works

- Core owns the SQLite writer and generates record IDs. A checksummed, appended schema migration adds `memory_records`, Unicode FTS5 `memory_index`, revision-bound `memory_edges` and a durable `memory_changes` operation ledger without changing earlier migration checksums.
- Records carry explicit project/global scope, text, evidence, positive revision, manual/derived mode, active/deleted/invalidated status and creation/update timestamps. Manual claims are identified as user statements, not independently established facts. Explicit file-linked claims carry the selected project source ID, root, relative path and actual source snapshot SHA-256/revision; source linkage does not claim machine-verified entailment. User edits retain provenance and add an edited-text hash.
- Search uses literal Unicode word tokens with AND semantics, not raw user FTS syntax. SQL restricts candidates to the selected project and explicitly global preferences. Results have deterministic updated-time/ID ordering rather than cross-project corpus ranking. Up to 50 candidates are considered; current policy and source checks may reduce the returned set. This is a bounded local index, not semantic/embedding search or Russian morphological search.
- Global scope is an explicit user choice confirmed natively. File-linked data cannot be saved globally; project records cannot be promoted through edit or derivation. Cross-project global reads redact the owning project's locator, and foreign-project edits are rejected. Only the owning project edits its global records.
- The window and quick panel have a local memory section: manual creation, optional explicit active text source, search, a source/revision-visible list and editor, delete, clear-view, and a deterministic exact-text derived view. Content is rendered with `textContent`/form values, never HTML. A derived view is not an AI summary. Multi-level derived views preserve exact parent revision edges.
- Edit increments the revision and replaces its FTS entry. Edit/delete recursively invalidate all descendant views and remove their FTS entries in the same `BEGIN IMMEDIATE` transaction as the record mutation, operation ledger and context-epoch changes. Global mutations bump every existing project's context epoch. Delete blanks the record text, retains its deleted identity/revision and removes searchability; it does not delete the original source or prior external files/history. Invalidation retains historical bytes locally; this is logical exclusion, not secure erasure.

## Authority and current-source checks

The existing trusted-window/main-frame IPC guard protects the narrow `memory` API; renderer-supplied project/approval/origin fields are not accepted. The selected project comes from Core state. Requests are cloned and exact-field/schema validated; edit/delete/derive require the current record revision.

`memory_read`/`memory_write` use current durable policy, including deny precedence. Every operation requires a new native consent even when policy says allow; a renderer flag cannot satisfy it. The selected project, cancellation and both epochs are rechecked after awaited consent and before the synchronous SQLite transaction. Existing records also require read authority before their provenance can appear in mutation consent.

File evidence is captured/revalidated through the real Core Files broker and native authorized snapshot path, never a renderer-supplied hash. Active project source/root bindings and both original `files_read` and `files_read_text` denies are checked. Search and editing/derivation revalidate linked source revisions and recursive lineage. Revoked, denied or changed evidence is excluded from returned search results. The memory payload is not included in the ordinary `state` response. Project/epoch changes clear the editor/list in both surfaces; a new disclosure requires a fresh explicit search. Physical source changes are checked on the next operation, not by a filesystem watcher.

This does not implement a general history/MCP/artifact provenance rewrite, a provider context adapter, or erasure of already-sent provider data. No provider memory sessions were created. Revoked/stale source-backed entries are hidden from this current-authority editor; inspecting/editing them requires explicit source restoration/current evidence rather than silently bypassing revocation.

## Executed evidence

Final commands, executed sequentially against the final implementation:

```sh
npm run test
npm run package
node tests/memory-packaged.mjs
codesign --verify --deep --strict dist/VardoAI-darwin-arm64/VardoAI.app
git diff --check
```

- **Full suite: 216 passed, 0 failed, 0 skipped.** Four focused memory tests cover transactional FTS/derived invalidation, stale revisions, project isolation/current consent/policy, owner-locator redaction for global preferences, and rollback after descendants have already been changed inside the failed transaction. The new tests were observed failing before the corresponding implementation/fix.
- **Packaging and strict ad-hoc signature verification: PASS.** Packaging explicitly includes `core/memory.mjs`; the copied desktop runtime includes the appended migration. Acceptance compares eight packaged runtime-source hashes against the current source files, and asserts the ASAR hash is unchanged throughout the scenario.
- **Packaged memory acceptance: 17 cases, PASS.** Actual Electron UI/IPC, Core SQLite, native Files source snapshots and restart were exercised. Locally authored synthetic text, two isolated projects and an isolated user-data profile were used. Native picker/consent responses, held approvals, source modifications and SQLite-fault triggers are synthetic harness actions, not production bypass flags.
- **Independent durable read-back:** 8 records, 4 indexed active entries, 4 lineage edges, 10 committed memory changes; `quick_check=ok`. Deleted/invalidated records have no index entries. Failed edit/delete and revoked-policy/source/cancelled operations did not alter the original records. An active but source-revoked row can remain indexed internally, but is excluded by current-authority disclosure checks; physical source-graph invalidation belongs to B026.
- The packaged cases cover real UI create/edit/delete and visible source revision, safe text rendering, multi-level derived invalidation, stale edit refusal, zero native source reads under an original `files_read` deny, source revision change, source revocation during held consent, explicit global sharing without owner-project leakage, forged authority/global-source refusal, cross-project access refusal, declined/denied/allow-but-new-consent behavior, policy revocation and cancellation while consent is held, real SQLite edit/delete rollback, foreign-renderer rejection, actual quick-panel search/clear, and persisted restart state with fresh consent.
- **Existing packaged shell smoke: PASS** on the final package, using an unchanged copy in `/Users/apetrenko/.hermes/cache/scratch/b024-smoke-atNRLJ` with runtime/dependency symlinks used read-only and explicit scratch `TMPDIR`. It verified shared window/panel selection, SQLite 3.54.1 and restored selection after restart. Keychain probe remained opted out (`secret:null`). Historical reports were not overwritten.

Evidence: `docs/reports/B024_PACKAGED_EVIDENCE.json`.

- Evidence SHA-256: `66f2dd00f602798739ca1744858c0720f871b062014f2b67b5f69e3544d82ec2`
- Final ASAR SHA-256: `dfbc486925d0fd89357f8b338ebeff5bccc2785937cb14a8c886eb7af76a9748`
- Final isolated acceptance root: `/Users/apetrenko/.hermes/cache/scratch/b024-packaged-7mLOmN`
- No real user memory/profile contents or credentials were used, and no model inference request was sent. The existing startup model-catalog GET is not an inference/content send; the harness supplies an empty catalog.

### Issues observed, not hidden

An intermediate full-suite run concurrent with packaging had one existing test failure: `proposal uses one immutable actual snapshot; external same-inode edit survives and provenance refers to old bytes` (`WRITE_UNKNOWN`, helper did not finish). Its cause was not established and no unrelated proposal/native code was changed. A subsequent standalone full run passed 215/215, and the final full run after the additional memory-redaction test passed 216/216. This report does not claim to have fixed that intermittent failure.

An initial packaged harness run selected `firstWindow()` without distinguishing the main window from the panel; the panel exercise consequently closed the same section and timed out. The harness now explicitly identifies the non-panel main window and distinct panel. Final packaged acceptance completed successfully.

## Reproduction and use

Run `npm run package`, then `node tests/memory-packaged.mjs` from the repository. The harness creates only its own scratch projects/profile and writes the B024 evidence file. `npm run test` includes the memory unit tests. Do not launch acceptance against a normal user profile.

In the packaged app choose a project, open **Память · локальный индекс и редактор**, enter a fact, choose project scope (or explicitly global preference), optionally choose an active text source, and save with native consent. Search to disclose current entries; select a row to edit, or use its delete/derived-view action. Each operation asks again; source reads may ask separately under Files policy. Nothing in this increment sends saved memory to an AI.

## Changed files

New: `core/memory.mjs`, `desktop/memory-schema.cjs`, `tests/memory.test.mjs`, `tests/memory-packaged.mjs`, `docs/reports/B024_PACKAGED_EVIDENCE.json`, this report.

Incremental edits preserving existing work: `core/policy.cjs`, `desktop/storage-schema.cjs`, `desktop/main.cjs`, `desktop/preload.cjs`, `desktop/ui.js`, `desktop/index.html`, `scripts/package.mjs`. Build output refreshed under ignored `dist/`. Stop at B024; no backlog/M0 updates or later increment implementation.
