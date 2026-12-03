# B025 — memory modes and project/source rules

## Outcome

**PASS for the bounded B025 increment** defined by `docs/06_DATA_AND_MEMORY.md` §5 and B025's definition of done: manual saving remains available in all modes; candidates follow persistent default/project/source rules; automatic processing cannot overwrite a manual edit. This does **not** close B026, B027, all M4 or general provider/context acceptance. Backlog, M0, previous milestone evidence and `IDEA.md` were deliberately not edited; no commits were made.

This increment is a **local candidate-processing pipeline**, not ambient harvesting or an AI candidate generator. Candidate text is explicitly submitted through the memory editor/Core IPC. There are no filesystem watchers, conversation scanning, background collection, provider calls or additions of memory to provider context. Auto means a permitted submitted candidate can become active without proposal review—not permission to discover or read arbitrary data.

## Behavior and authority

- Fresh profiles default to **suggestions**. Rules resolve **source → project → common default → suggestions**. `inherit` removes that level's override. Source rules require a currently enabled source/root in the selected project. Common-default changes are native-reviewed and check memory-write authorization in every existing affected project.
- **Manual:** existing explicit create/edit/search/delete remains available in every mode, subject to Core policy and native consent. Manual mode skips candidate storage and source snapshots; it does not erase existing history or disable explicit saves.
- **Suggestions:** pending candidates live in a separate project-scoped SQLite table, outside active memory and FTS. Users can inspect, edit and accept, or reject. Accepted candidates become separate records marked `suggestion`; rejection does not activate or index them.
- **Auto:** only an explicitly native-confirmed persistent `auto` rule enables this path. It skips proposal review only when Core's effective `memory_write` permission is `allow`; `ask` still requires exact consent and `deny` blocks it. Source-backed processing still traverses Files authorization. Switching off auto retains earlier records and manual editing.
- **Conflicts:** a candidate can reference an exact existing project record/revision. Core validates that target and preserves it; such a candidate remains a separate `conflict`, including in auto mode. Explicit acceptance creates another version/record instead of overwriting the target. Manual editing resets effective acquisition to `manual`. Stale target revisions are refused.
- **Provenance:** Core creates IDs, timestamps and evidence; candidate assertions are marked `inference` or unverified `statement`. Source evidence includes the granted source ID, root/path and actual read revision/hash. Source linkage is not proof that the supplied fact follows from that source. Editing/acceptance is visibly user-attributed, not silently promoted to verified truth.
- **Boundaries:** same trusted sender/main-frame gate and Core-owned selected-project/run/AbortController as B024. Strict operation schemas reject extra authority/scope fields. Native approval receives a copy, so preview mutation cannot change the approved request. Only literal boolean `true` grants consent.
- **Freshness:** permissions, selected project, cancellation and epochs are checked after awaited approval/source reads and immediately before transaction effects. Pending acceptance and candidate listing revalidate source revision and enabled source/root. Revoked, denied or changed sources cannot activate/disclose candidates; active source-backed memory is excluded by B024's current-source search checks. UI views clear when their project/epoch binding changes.
- **Durability:** additive migration 7 leaves the B024 migration checksum unchanged. `memory_rules` and `memory_candidates` persist separately. An additive `acquisition` field stores `auto`/`suggestion`; Core exposes it as effective `mode`, falling back to the original manual/derived column. Manual edits clear `acquisition`. Record/index/change/epoch and candidate-resolution writes share a transaction.

## Executed verification

Environment observed on this Mac: **macOS 27.2.1 (26B131), arm64; Node v26.3.1; npm 11.16.0**. Packaged Electron is pinned to **45.6.0**. Existing shell smoke observed SQLite **3.54.1**. The build is locally **ad-hoc signed**, not Developer ID/notarized distribution.

| Check | Actual result |
|---|---|
| `npm test` | **223 passed, 0 failed**, full parallel project suite, including 7 new B025 unit tests and existing memory/storage/permissions suites |
| `npm run package` | Built the actual `dist/VardoAI-darwin-arm64/VardoAI.app`; build's deep/strict codesign verification succeeded |
| `node tests/memory-modes-packaged.mjs` | **21 cases PASS**, real packaged window/panel, IPC, Core, SQLite and native Files source snapshots; isolated synthetic profile |
| `node tests/verify-memory-modes-evidence.mjs` | Independent saved-evidence check PASS: current sources and archive match, durable SQLite equals captured records/index/candidates/rules, FK/quick checks clean, manually edited record retained, source remains revoked |
| Unchanged B024 packaged harness, copied/run from scratch | **17 cases PASS**; report output kept outside repository to preserve historical B024 evidence |
| Unchanged packaged shell smoke, copied/run from scratch | Main/panel selection, runtime probes and restart PASS; secret probe not requested (`secret: null`) |
| `codesign --verify --deep --strict dist/VardoAI-darwin-arm64/VardoAI.app` | Exit 0 after final build |
| `git diff --check` | Exit 0 |
| Baseline SHA-256 comparison | Every pre-existing file except the six intentional integration files below unchanged, including backlog/M0/IDEA and all historical reports |

New unit tests were first observed failing on missing operations. Two additional red/green checks exposed and fixed non-boolean consent and mutable native previews. The initial packaged fault-injection attempt used an unsupported SQLite virtual-table trigger; the harness was corrected to inject failure in the ordinary `memory_changes` table after record/FTS insertion, then rerun successfully. This was a test-harness issue, not a bypass added to production.

### Packaged case coverage

The 21 cases independently cover:

1. Actual UI default suggestions, inert text rendering, separate pending storage, edit-and-accept.
2. Actual UI rejection without indexing.
3. UI mode change and explicit manual saves in all three modes.
4. Declined native auto opt-in and auto saving without record review under Core allow.
5. Core ask still requiring consent in auto mode.
6. Manual-edit priority and conflict acceptance as a separate version.
7. Idle auto opt-in causing no source opens (bounded observed interval).
8. Source/project/default precedence, inheritance, no reads under manual source mode, pinned source hash.
9. Source-policy deny causing zero additional native reads and no candidate disclosure.
10. Source-hash change refusing candidate acceptance.
11. Source revocation during held acceptance preventing commit and excluding source-backed memory.
12. Actual UI Stop during held acceptance preventing record/index writes.
13. Policy revocation during held rule change, plus blocked auto under deny.
14. Strict schema, forged authority/global promotion and unknown-source rejection.
15. Cross-project isolation of rules, candidate lists, sources, targets and active search.
16. Foreign renderer refusal for persistent-rule mutation.
17. Real SQLite fault rolling back automatic record, index and epoch.
18. Actual quick-panel candidate view cleared by source revocation.
19. Auto opt-out retaining history and manual writes.
20. Independent database readback, provenance/statuses, FTS, FK and quick integrity checks.
21. Restart preserving rules, pending candidates, manual priority, opt-out and source revocation.

Native pickers/approval responses, held approvals, source modifications and the storage fault are **synthetic harness inputs**. They exercise the real application's paths, not a live user's approval decisions. Only locally authored benign text and harness-owned projects/profiles under Hermes scratch were used. No real user documents were read. **Observed model requests: 0. Live inference: NOT_RUN.** The harness blocks unexpected model fetches; model catalogue probing is not inference. The independent evidence verifier sends no new requests.

## Evidence and reproduction

- `docs/reports/B025_PACKAGED_EVIDENCE.json`
- Final profile/fixtures: `/Users/apetrenko/.hermes/cache/scratch/b025-packaged-6LdqZb`
- Regression copies/output: `/Users/apetrenko/.hermes/cache/scratch/b025-regression-RnhMor`
- Final evidence SHA-256: `8425385c8789fe2b8fad8bcb3c3e6c2fc66f98824b610f178a30cda67011f343`
- Tested `app.asar` SHA-256: `0d1728bf5ced155a9c0960ba3ab3f1378835ee75d17fd43f3c263d113605f38d`
- Evidence includes **16 matched packaged/source hashes**, actual native-source operations and native-preview data.
- Durable fixture totals: **9 records, 9 FTS entries, 5 candidates, 3 rules**. Revoked-source records intentionally remain stored but are excluded from future permitted reads; storage retention is not context authority.

From the repository root:

```sh
npm test
npm run package
node tests/memory-modes-packaged.mjs
node tests/verify-memory-modes-evidence.mjs
```

The packaged harness writes **only B025 evidence**, never prior milestone reports. Rebuilding/rerunning produces new scratch paths and hashes; use the newly generated evidence rather than treating this report's historical hashes as current. To recheck preservation against this execution's initial snapshot:

```sh
B025_BASELINE=/Users/apetrenko/.hermes/cache/scratch/b025-baseline.json node tests/verify-memory-modes-evidence.mjs
```

For interactive use, open the packaged app, explicitly choose a synthetic project, expand **Память**, confirm a rule and submit candidate text. Choose a source only if it has already been explicitly granted. Inspect/edit/accept/reject pending candidates with the dedicated controls. Selecting an existing record before processing a candidate identifies an explicit conflict target. Auto candidates remain project-only; only explicit manual preferences can use global scope.

## Changed files

Existing integration files extended without discarding earlier changes:

- `core/memory.mjs`
- `desktop/storage-schema.cjs`
- `desktop/main.cjs`
- `desktop/ui.js`
- `desktop/index.html`
- `scripts/package.mjs`

New files:

- `core/memory-modes.mjs`
- `desktop/memory-modes-schema.cjs`
- `tests/memory-modes.test.mjs`
- `tests/memory-modes-packaged.mjs`
- `tests/verify-memory-modes-evidence.mjs`
- `docs/reports/B025_MEMORY_MODES.md`
- `docs/reports/B025_PACKAGED_EVIDENCE.json`

## Bounds / remaining work

- No ambient acquisition or provider-generated candidate extraction was implemented or claimed. This is intentionally the explicit local submission/rules/publication boundary. No memory is transmitted to any provider.
- Conflict identity is explicit target ID/revision; there is no semantic contradiction detector or paraphrase deduplication. No automatic path edits an existing record, so unlinked contradictory submissions also cannot overwrite a manual edit.
- Source rules are the implemented specific rule level; there is no separate conversation-rule UI/API in this increment. Lists are bounded to the newest 50 pending/conflict candidates; no pagination was added.
- Rejection retains a status record but does not implement B026's anti-recreation tombstones. Restoring a source is explicit and may make its still-current pending candidates visible again. General source graphs, history/summary invalidation and provider-session reset remain B026; provider/context assembly remains outside this increment.
- Source-backed memory continues to require current source authorization and revision. This is not semantic entailment validation. Local changes do not erase data from any historical provider request; none were made by B025 acceptance.
- The 150 ms idle check is a bounded negative observation, not an OS-wide surveillance proof. The code adds no scanner/watcher. Executable helper/worker separation and an isolated profile are not an OS sandbox.
- No real-service interoperability, live inference, Keychain test or performance/quality benchmark was run for B025. No unresolved blocker remains for the exercised local B025 contract; no later backlog increment was started.
