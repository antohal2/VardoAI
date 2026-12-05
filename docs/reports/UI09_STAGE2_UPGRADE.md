# UI09 Stage 2 — local installed upgrade, restore and recovery

**PASS_LOCAL_SCOPED on the unchanged current candidate.** Executed real isolated `.app` launches, same-path local bundle replacement, supported database snapshots/restores, old-runtime rollback, an actual **13 → 14** migration, four real SIGKILL local-write cuts, and real loopback MCP lost-reply effects. These results do not close whole-product QA-26/34/35/36/40, live-model/Codex, distribution or credential gates.

Date: 2026-12-05, local UTC+07. No product edits, commits, dependency installs, system configuration changes, Keychain writes or global keystrokes. UI actions used Playwright; native answers/process cuts and deterministic provider responses are explicitly synthetic. `IDEA.md`, normal profiles/settings, READY, historical evidence, Docs/12 and ADR002/005/007 were not modified. All new synthetic data and harnesses are under:

`E=/Users/apetrenko/VardoAI-QA-evidence/ui09-stage2/upgrade`

## Package identities

Current source: `/Users/apetrenko/VardoAI-QA-evidence/ui09-stage2/candidate/VardoAI-darwin-arm64/VardoAI.app`

| Runtime | app.asar SHA-256 | Executable SHA-256 | Actual schema |
|---|---|---|---|
| Current candidate | `833a00f652de2315ddeed7725feb7c0187d8e05860e575fa8e69353fcf46cc48` | `5cdace2081888501c0213d4968404bcd72b65c488dfb1424f4008eece27b60ec` | 14 |
| Old QA05 `dist/qa05-dialogs-9LxMja/.../VardoAI.app` | `2eb4e6edb214d981678fd99769adfe97d4675a577193919c7dd7cbc364aa3b09` | `2f39449e62295efd1f5307975fb64a0344029be59c0af44fe584789010c7a728` | 14 |
| Old `dist/b044-read-UmPd9z/integrated-EbUcTq/.../VardoAI.app` | `12593a1f5453358472fa84d91a103e40efa70709cfa8be64a1648451a732b68e` | `37fa169c695a9abca4bad86d37410e443bba24ba83a7e38d3a7a08572f873b7a` | 13 |

Each package passed `codesign --verify --deep --strict`; signatures are **ad-hoc**, not Developer ID/notarization. Each package's own bundled Electron executed its own schema module against in-memory SQLite to establish the numbers. ASAR entries and physical helper/worker hashes were inventoried. Old extracted modules were hash-verified before fixture seeding. Current source package was unchanged after execution and independent readback. No commit attribution is invented for the dirty current tree.

Every installation/replacement used `/bin/cp -cR SOURCE OWNED_INSTALL_PATH` (APFS clones), never the user's installed app. Each lane used its own `attempt-*/isolated/Applications/VardoAI.app`; old and updated launches in a lane used that identical path, with replacement only while closed.

## Acceptance and primary evidence

| Criterion | Local result and evidence |
|---|---|
| QA-26 database persistence, consistent backup/restore | **PASS scoped.** `attempt-eAnxHZ/evidence.json`: actual old `Store.snapshot`/`Store.restore`, hash/manifest and exact prelaunch database rows. Original 3 Runs / 78 events; updated 5 Runs; rollback 4 Runs. Rollback profile is separate; upgraded closed DB hash remains unchanged. External files retain bytes/device/inode/nanosecond times. Secret provisioning/canary is **NOT_RUN**, deliberately no Keychain writes. |
| QA-40 installed runtime update and rollback | **PASS scoped.** `attempt-eAnxHZ`: old installed task → current replacement → original viewer → one new same-dialog task → supported old snapshot in a fresh rollback profile → old installed viewer. Real four deterministic HTTP POSTs, two completed tasks, no live inference. Both builds actually schema 14, so this is not mislabeled a numbered migration. |
| Actual schema 13 → 14 → old 13 restore | **PASS.** `attempt-PKj5L7/migration13-evidence.json`, `schema13-original.json`, `schema14-migration-only.json`, `schema14-installed-idle.json`. Old app completed a real synthetic result and manual-memory creation; old services seeded pending/unknown actions. Current packaged migration preserves complete rows in all **32 original tables** (migration ledger keeps its original prefix and adds 14). Legacy Run bindings have NULL endpoint/model/connection, not invented provenance. Current installed launch upgrades the actual persistent profile. Separate old-supported restored profile launches at schema 13 with original history/manual memory. Upgraded profile and all external bytes remain unchanged by rollback. |
| QA-34 and QA-36 local crash matrix | **PASS scoped across preserved executions.** `attempt-CLGMPX/crash-evidence.json` contains three completed cuts; its full attempt remains FAIL because the fourth assertion used the wrong IPC envelope. `attempt-StcnA7/crash-evidence.json` supplies the corrected completed-result cut. Independent verifier combines exactly those four executed cases, not a fictional green full run. Each has real owned SIGKILL, two actual candidate restarts, exact checkpoint binding, zero replayed helper dispatches, provider POSTs or new Runs. |
| QA-35 external lost MCP reply | **PASS local slice.** `attempt-SaO6YT/mcp-loss-evidence.json`: actual HTTP server persists counter then destroys the response socket; both unkeyed and keyed calls return durable `EFFECT_UNKNOWN` / “Нужна проверка результата”. Restart reconnects nothing and replays neither. Counter remains `{unkeyed:1,keyed:1}`. Explicit manually requested keyed retry preserves `STAGE2_EXACT_OPERATION_KEY_001`, succeeds, and does not increment twice. Core creates a distinct new invocation for that explicit request; the necessary external idempotency identity is the unchanged key. **No automatic retry-service or arbitrary server idempotency claim.** |

Update task identities: old Run `4636bc09-3d0e-4c0e-a684-56edb2f3dc73`, current new Run `427f4c59-d472-4ce8-9270-65b187c812ac`, same dialog `c6a90253-b1f9-424c-8011-f9b9f4ee1c39`. Viewer Runs `73f18e17-4e5a-4837-8b07-cf50412c427a` and `2828dc22-0b17-4115-b7c2-4b4650259468` are separate audited reads, not replayed creation.

Startup idle intervals are bounded (1.8 seconds). Update and rollback each observed zero grants/prompts/helper dispatches/process spawns/context-bearing POSTs/new Runs; **one explicitly allowed checkpoint-source revalidation open** and two catalogue GETs were observed, independently matched against the old-runtime baseline. This is not a zero-filesystem-read or zero-network claim.

### Exact local crash outcomes

| Cut | Run | After two restarts | Target |
|---|---|---|---|
| Started occurrence, output checkpoint pending, before responding/dispatch | `28e789e8-3342-4973-a295-81f2a89484ae` | `waiting_approval`, no restored grant/invocation | absent |
| Durable dispatch marker, before effect | `8dc36828-16dc-423d-a893-05c01079e1b3` | `unknown`, exact `background:unknown` / `RESTART_NO_REPLAY` | absent |
| Actual exclusive create, before success receipt | `d0f12b86-ea98-43e6-8257-688769f97634` | `unknown`, exact bound unknown event | present, expected hash and unchanged identity/times |
| Completed state and successful receipt, then crash | `5d09480e-6f41-4283-8a23-0cd9e554cb6a` | `succeeded`, exactly one dispatch/success receipt | present, unchanged hash/identity/times |

MCP unknown Runs: `1b627747-0298-46ad-821d-4ca03a04cf46` and `f4cdeaef-686b-4f6a-98c1-6dc2c683ad11`. Actual requests, action digests, operation IDs, receipts and independent counter bytes are retained.

## Harness diagnoses, preserved failures

- Initial generated-copy syntax check failed because a displayed long source line had been truncated. Corrected by byte-copying the original harness and applying targeted patches; no app ran in that syntax failure.
- `attempt-F3Lqxn`: historical schema-13 Core/LM preview archive lacks `core/memory-tombstones.mjs`. Retained its failure. Used the independently probed, intact B044 integrated schema-13 package instead; never patched the old app or seeded with the current Store.
- `attempt-lmowc3` / `attempt-LTB22C`: “authorized” was incorrectly treated as before the background dispatch marker. Actual packaged broker emits authorized inside `dispatch`, **after** the durable checkpoint marker. Kept those conservative unknown results; the true pre-dispatch scenario now kills while the already-started occurrence is awaiting its exact response. Zero-effect/no-grant assertions remain exact.
- `attempt-Q7Zp4x`: checker expected a generic `background-v1:Receipt(outcome=unknown)`. That adapter's startup contract writes a checkpoint-bound `background:unknown` event instead. Corrected to require exact Run/checkpoint/occurrence/digest/reason and preserved original invocation/receipt checks.
- `attempt-CLGMPX`: completed `backgroundReview` returns the exact checkpoint directly, not `{ok:true}`. Corrected to assert its `state=succeeded`, ID and digest plus independent succeeded SQLite row; reran only this cut in `attempt-StcnA7` rather than replaying the three passing cuts.
- `attempt-4BfZMU` / `attempt-itk7Co`: old `#choose` control is hidden in the current initial screen; opening settings alone does not expand its section. The real visible `#setupNext` project-selection action fixes targeting. Final MCP attempt `attempt-SaO6YT` passed without force-click or product changes.

## Independent verification and reproduction

`E/independent-verify.mjs` directly reopens SQLite read-only (no Store constructor), verifies migration rows/legacy routes, exact immutable journal prefixes, current artifact bytes and filesystem identities, all four crash cuts and both MCP effects/operation-key reuse. It makes **zero new provider requests and zero app launches**. Result: `E/independent-verification.json` and `.log`, **PASS**. `E/verifier-tests.log`: **24 passed, 0 failed, 0 skipped**, including negative mutations for replay, suppressed/additional protected opens, modified journals/checkpoints, wrong routes, hashes, signatures and fabricated schema upgrade.

```sh
export TMPDIR=/Users/apetrenko/.hermes/cache/scratch
E=/Users/apetrenko/VardoAI-QA-evidence/ui09-stage2/upgrade
OLD=/Users/apetrenko/dev/VardoAI/dist/qa05-dialogs-9LxMja/VardoAI-darwin-arm64/VardoAI.app
OLD13=/Users/apetrenko/dev/VardoAI/dist/b044-read-UmPd9z/integrated-EbUcTq/VardoAI-darwin-arm64/VardoAI.app
CURRENT=/Users/apetrenko/VardoAI-QA-evidence/ui09-stage2/candidate/VardoAI-darwin-arm64/VardoAI.app
node "$E/qa05-update-packaged.mjs" "$OLD" "$CURRENT"
UI09_LIBRARY=1 node "$E/migration13-run.mjs" "$OLD13" "$CURRENT"
UI09_LIBRARY=1 node "$E/crash-run.mjs" "$OLD" "$CURRENT"
# Executed corrected fourth cut separately after preserving first three:
UI09_CUTS=completed UI09_LIBRARY=1 node "$E/crash-run.mjs" "$OLD" "$CURRENT"
UI09_LIBRARY=1 node "$E/mcp-loss-run.mjs" "$OLD" "$CURRENT"
# Read-only verification of the preserved executions; no rerun needed:
node "$E/independent-verify.mjs"
QA05_EVIDENCE="$E/attempt-eAnxHZ" node --test "$E/qa05-update-verifier.test.mjs"
```

Post-handoff focused **ad-hoc verification** also passed: a temporary `hermes-verify-*.mjs` script was created with OS-safe `tempfile` under the mandated Hermes scratch directory, executed, and removed. It checked syntax of all six changed harness modules, exact APFS-clone/current-candidate guards, fresh independent SQLite/disk readback, and 24 negative mutation tests (0 failed/skipped). It launched zero apps and made zero provider requests. Evidence: `E/adhoc-verification.json` and `E/adhoc-verification.log`. This is not canonical suite/build green; the system temporary directory was avoided to honor the workspace scratch constraint.

Logs and JSON record exact launch paths, actual SQLite paths, PID exit/ESRCH checks, schema commands/versions, signature output, all module/helper hashes and screenshots. Temporary owned app PIDs were closed or killed/reaped; no review session was left armed. Only this report was created in the repository. All other new files are under E; pre-existing dirty changes belong to other lanes and were preserved. Canonical full suite was not rerun by this lane.

**Remaining boundaries:** no secret canary/provisioning due the explicit no-Keychain-write restriction; no Developer ID/notarization/automatic updater/distributed artifact acceptance; no live LM/Codex inference; no arbitrary shell rollback, power-loss, sleep/login or automatic idempotent retry-service acceptance. Database-only restore does not undo external effects. Disk became critically low (328 MiB observed at final verification); all bundle copies in this lane already use APFS cloning, and no old evidence was deleted.

## Final review-app refresh — 2026-12-05

**PASS_LOCAL_SCOPED, freshly executed against FINAL, not relabeled candidate evidence.** Source: `~/VardoAI-QA-evidence/ui09-stage2/review/VardoAI-darwin-arm64/VardoAI.app`; ASAR `224ae910baa3c1ae49e3ae44a21b03f92542afd0d9ad525f04e93ea76d92a94e`, executable `7ad14ecaf5e5c971e2ef713261c4d8f6baa4571fab47cca795d877f98504f67f`. Archive/executable/physical resources and ad-hoc signature verified before/after; no rebuild/runtime edits. The `833a…` executions above remain historical and unchanged.

Fresh harnesses/evidence: `F=$E/final-refresh-FhpXa5`.

| Fresh final-build criterion | Checked result |
|---|---|
| Same installed path, old → FINAL → old-supported rollback | **PASS**, `F/attempt-IpOlzu/evidence.json`. Actual schema 14 → 14 → 14. Old result viewed in FINAL; one new same-dialog task completed with durable write receipt; old result viewed after restoring the old snapshot to a separate rollback profile. Runs 3 → 5 → 4 (viewer reads separately audited); four deterministic loopback POSTs, not live inference. Upgraded closed database and original external bytes/identities/times preserved by rollback. |
| Genuine 13 → 14, separate old-13 restore | **PASS**, `F/attempt-l5FHFj/migration13-evidence.json`. Old package seeds/history/manual memory; FINAL migration-only preserves every row of 32 original tables, except the expected migration-ledger extension. Legacy routes retain NULL connection/model/origin. Actual installed profile upgrades; supported old snapshot restores/launches at 13. |
| Four local SIGKILL cuts with two restarts each | **PASS**, `F/attempt-QXpqTD/crash-evidence.json`: pending-before-dispatch → waiting/absent output; dispatch-before-effect → unknown/absent; effect-before-receipt → unknown/present; completed-receipt → succeeded/present. Exact checkpoint/journal/file readback; zero replayed helper actions, POSTs or new Runs. |
| Long-request details and separate decision | **PASS**, six real inert detail-window traversals (three update/viewer/task, three crash actions). First-sheet index 1 is disclosure only; Playwright clicks visible **«Вернуться к решению»**, then the distinct final sheet receives synthetic explicit response 1. Captured full text/hashes, inert DOM, button arrays/indices and final answers; no global keyboard. |
| Independent readback | **PASS**, `F/independent-final-verification.json` and `.log`: closed SQLite, immutable journal prefixes, receipts, current artifact bytes/identity, migration, crash states, owned-PID ESRCH, FINAL archive/executable/physical bytes/signature, details and distinct final answers. Zero app launches/provider requests by verifier. Existing evidence-backed mutation tests: **24 passed, 0 failed, 0 skipped**, `F/verifier-tests.log`. |

Update and rollback idle checks remain bounded to 1.8 s: zero grants/prompts/helper dispatches/process spawns/context-bearing POSTs/new Runs; one explicitly allowed source revalidation open and two catalogue GETs per startup, matched to the old-runtime baseline. This is not a zero-read/network claim.

Preserved harness failures: `F/attempt-aVLJM0` selected nonexistent «Назад» rather than the actual Back label; `F/attempt-1VhwBL` executed all four cuts but its details observer lost the effect-cut click acknowledgement to the intentional SIGKILL. Neither is silently upgraded to end-to-end green. The fresh full rerun `attempt-QXpqTD` holds only the **synthetic final-answer continuation** until Playwright has completed Back and saved the traversal, then returns its separate final answer; production review code is untouched. First independent-verifier failure is retained in `F/independent-first-failure.log`. No GUI tests were started during the requested pause; execution resumed at **18:34:00 +07**.

```sh
F=/Users/apetrenko/VardoAI-QA-evidence/ui09-stage2/upgrade/final-refresh-FhpXa5
FINAL_CRASH_EVIDENCE="$F/attempt-QXpqTD" node "$F/independent-final-verify.mjs"
QA05_EVIDENCE="$F/attempt-IpOlzu" node --test "$F/qa05-update-verifier.test.mjs"
```

Post-refresh **ad-hoc verification PASS**: `F/adhoc-final-verification.json` and `.log` record eight focused checks—syntax of the three changed scripts, APFS/details/separate-answer guards, actual portable exporter execution with unchanged manifest hash, independent live readback and all 24 verifier tests. Zero new app launches/provider requests. An OS-safe `hermes-verify-*` temporary script was created under the mandated Hermes scratch directory (rather than system temporary storage) and removed. This is not canonical suite/build green.

Only this addendum changed the repository in this lane; new harnesses, synthetic profiles, APFS-cloned private installations and evidence live under F. No installed app, ordinary profile, permission, secret, `IDEA.md` or historical evidence changes; no commit/foreign deletion. All owned app PIDs exited. About 4.3 GiB remained after execution. MCP lost-reply was **not rerun on FINAL**; its earlier result stays tied to `833a…`. All broader/live/distribution/secret boundaries above remain open.

## Final-120 — fresh local execution (not a carry-forward)

The preceding addendum exercised `224ae910…`. The new private installed-path, migration and four crash-cut runs exercised `cbea2799457172ff0c91806fa313781a657aae907f4c19d3f38af73adc0e86c1`. Under `~/VardoAI-QA-evidence/ui09-stage2/upgrade/cbea-clones`: update `attempt-CSWqLM`, schema 13→14→13 `attempt-eFIfq9`, crash `attempt-PYXfMv`. `independent-final-verification.json`: PASS, 32 original tables, two restarts per cut and 18 owned processes absent. `verifier-tests-02.log`: 24/24; first verifier-only wrong-build pin failure remains in `verifier-tests.log`. Installation used `cp -cR` only at owned paths; no ordinary installation was replaced. Full package differences are in `../final120-runtime-diff.json` for the compared ASAR files and unpacked/modules/sdk resources. MCP lost-reply was not rerun here.
