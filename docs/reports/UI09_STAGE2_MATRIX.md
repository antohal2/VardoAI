# UI09 Stage 2 · independent QA/dependency matrix

5 December 2026, macOS 27.2.1 / arm64, Node 26.3.1. Baseline HEAD `ec5e0927359f7744f20571f995e1e254d9857833`. **PARTIAL; no overall MVP/M6 PASS.** This is the independent LM Studio / MCP / restore / crash / schedule lane, not the parent's native-focus or Codex acceptance. Backlog statuses below are recorded task statuses, not inferred full QA acceptance.

## Executed evidence and exact limits

Evidence root **E**: `/Users/apetrenko/VardoAI-QA-evidence/ui09-stage2/matrix/`. Earlier evidence preserved; no package built, copied, installed or modified; no provider-account, Login Item, OS preference, Keychain, Mail or other real-user-resource mutation. Synthetic directories only. `IDEA.md` was neither read nor changed. No commits and no primary app/backlog edits. Other lanes' untracked files were left untouched. Evidence size measured 5.5 MiB before this report; free space fell from 5.4 to 3.4 GiB across concurrent work, not a basis for rebuilding Electron.

| Key | Actual fresh result | Primary evidence / boundary |
|---|---|---|
| C | **205 passed, 0 failed, 0 skipped**, 19 source files | `component-01/{tests.log,result.json}`. MCP real local stdio/HTTP, SQLite migration/restore, schedule controlled clocks, background input/output approval, real process crash/restart. Not desktop/package acceptance. |
| F1 | 741 discovered; **718 passed, 0 failed, 23 skipped** | `full-source-01/{suite.log,result.json}`. Missing QA05_EVIDENCE meant evidence-backed cases really skipped; not called 741 passes. |
| F | **741 passed, 0 failed/cancelled/skipped** | `full-source-02/{suite.log,result.json}` with explicit `QA05_EVIDENCE=/Users/apetrenko/VardoAI-QA-evidence/b034-qa05-update/PRIMARY-portable`. Source components + offline historical update/rollback verification/mutations. No new historical model requests or package launch. |
| L | Real **LM Studio** source Core loop, 2 completion POSTs, `tool_calls` then `stop`, actual file tool and Markdown/receipt | `source-live-Au74gG/evidence.json`, `retained-verification.json`; model `qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive`, origin `http://127.0.0.1:1234`; no substituted inference. |
| M | Real **independent official MCP SDK example** over stdio, synthetic weather; deny 0 deliveries / allow exactly 1 / policy deny 0 additional / revoke 0 additional; child gone | `source-live-Au74gG/{evidence.json,mcp-stdio.json}`, retained DB/project/pipe capture. Inspected installed SDK `1.32.1`, example server `mcp-output-schema-high-level-example` / `1.0.0`, negotiated `2025-11-25`, `get_weather`. No Mail server startup or actual weather service. Core authorization callbacks synthetic. |
| D | **DRY_RUN_ONLY**, stage/syntax and original-app identity verification | `suite-dry-run-02/suite-result.json`, code-sign logs + 6 syntax logs. Unchanged historical stage1 `.app`, no Electron launch. Initial adapter failure (two main-window callsites, not one) preserved under `suite-dry-run-01/adapter-failure.json`; fixed only test adaptation. |
| H | Prior Mac UI/lifecycle proof, not rerun here | [stage1 Mac](UI09_STAGE1_MAC.md), [prior sleep](B032_REAL_SLEEP_PASS_PTzUI6.md), [prior login](B032_LOGIN_QA05_GQT8S7.md), [prior update/rollback](B034_QA05_UPDATE_fNxc1S.md). Historical acceptance identities retained, not upgraded to final stage2. |

**Source-only LM distinction:** Run header `d035f7cf-3de6-4b13-8678-ce14ce5b9d97` was created for durable contract binding, but the test calls Core `run()` directly and does not invoke desktop host finalization; its durable display status remains `Выполняется`. This is a harness boundary, not a claimed terminal desktop Run or diagnosed product defect. Model tool call `RiMW9y9dRarnVdUEaa5zVXltVt0GVvGy` is joined to the exact second-request tool result and successful create receipt. Actual Markdown SHA-256 `80e2365f335f767830ca74d43b302a25b09ab40c176f8d8de0049327a652d257`. Independent offline validation recomputed request Base64/SHA, response SHA, call/result identity, `stop`, artifact hash and durable events with **0 new requests**. Retained copies outside expiring scratch allow later DB/byte verification. No assertion of packaged UI terminal status, live cancellation/server generation stop or Codex parity follows from it.

**Restore, schedules and lifecycle are separate lanes.** Migration/checksum/snapshot/restore, crash recovery, occurrence uniqueness/deadline and background approval components executed in C/F. Fresh package restore, schedule controls and close-window/timer/quit remain NOT_RUN without the final candidate. Native secrets/canary exclusion, live installed upgrade, physical sleep/wake, notification presentation/click and actual login launch are NOT_RUN here, not inferred from source tests. No credential was imported or Keychain item created.

### Additional ad-hoc harness verification

`E/adhoc-verification.json`: **PASS_AD_HOC**, seven focused checks covering both Python scripts and Node syntax, retained SQLite/wire/receipt/artifact readback, rejection of corrupted request bytes, fresh no-build staging/signature/syntax/package-identity checks, and refusal to overwrite existing evidence. Zero new provider requests and zero Electron launches. This is **ad-hoc verification, not canonical suite green or final-package acceptance**. The temporary `hermes-verify-` script and fixtures used the configured permitted Hermes scratch directory (system temporary writes are prohibited by workspace instructions) and were removed after execution.

## Complete QA-01–QA-40 traceability

Every direct B reference below is generated from `docs/backlog.json`, including early-task references that do not close a full multi-stage QA. C/F/L/M/D/H refer to the evidence above. PARTIAL explicitly means mandatory live/desktop/other-adapter portions remain. No row receives full QA PASS from source tests.

| QA | Traced B tasks | This lane verdict and exact remaining boundary |
|---|---|---|
| QA-01 | B011, B038 | **PARTIAL** — F: state/dialog/renderer components; H: stage1 MAC. Current packaged panel ↔ main + restart NOT_RUN. |
| QA-02 | B001, B002, B003, B010, B014, B015, B018, B020, B034, B036, B039, B045, B049, B050 | **PARTIAL** — L: live source Core → files_read → actual result → stop → Markdown/receipt. Desktop terminal status, live unavailable/cancel branches NOT_RUN. |
| QA-03 | B001, B003, B014, B015, B018, B020, B021, B034, B036, B039, B049, B050 | **BLOCKED** — Backlog B003 BLOCKED, B020/B021 PLANNED. No Codex request/account modification here; separate adapter lane must provide final evidence. |
| QA-04 | B002, B003, B006, B009, B013, B019, B020, B021, B028, B036, B043, B046, B051 | **BLOCKED** — C/F broker/recovery + L local LM; no live cross-adapter action inventory/parity. Codex dependency remains. |
| QA-05 | B010, B011, B020, B038, B045 | **PARTIAL** — C/F pinned local routes/dialog bindings, unavailable/no-fallback fixtures. Cross-adapter live + final desktop NOT_RUN. |
| QA-06 | B003, B009, B021, B033, B035, B044, B051 | **PARTIAL** — C/F exact consent, scoped policies, immutable args; no fresh packaged/native keyboard evidence in this lane. |
| QA-07 | B003, B009, B021, B033, B035, B044, B051 | **PARTIAL** — C/F revoked epoch/source, held approval/late result. Current packaged cross-adapter NOT_RUN. |
| QA-08 | B003, B004, B009, B012, B016, B017, B018, B021, B035, B049, B051 | **PARTIAL** — F file scope/Terminal boundaries; independent M uses explicit process/cwd, NOT OS sandbox. Codex paths not accepted. |
| QA-09 | B004, B006, B014, B016 | **PARTIAL** — F SDK/install/UI components. No new module-after-build desktop execution in this lane. |
| QA-10 | B014, B015, B050 | **PARTIAL** — F installer fixtures/negative validation only. No GitHub network request; historical B050 not rerun. |
| QA-11 | B003, B004, B009, B012, B016, B017, B018, B021, B035, B049, B051 | **PARTIAL** — F broker/IPC/UI-sender and forged authority components. No fresh packaged chat + module-screen comparison. |
| QA-12 | B001, B003, B014, B015, B018, B020, B034, B039, B049, B050 | **PARTIAL** — F actual local worker lifecycle components; package lifecycle separately prepared, current candidate NOT_RUN. |
| QA-13 | B001, B003, B014, B015, B018, B020, B034, B036, B039, B049, B050 | **PARTIAL** — M: inspected independent SDK 1.32.1 stdio, revision 2025-11-25, denied 0 / allowed 1, child ESRCH. C HTTP/stdio fixture revisions. Packaged/native status, protected HTTP/OAuth/Mail not refreshed. |
| QA-14 | B003, B004, B009, B012, B016, B017, B018, B021, B035, B036, B049, B051 | **PARTIAL** — C/F malformed schemas/output, limits, server sampling refusal, revocation; M real catalogue/output. Remote/Mail/model untrusted-data complete desktop gate open. |
| QA-15 | B019, B036, B046 | **PARTIAL** — F pinned skill/manual Terminal/revision/revocation components. No new packaged live skill/model scenario. |
| QA-16 | B012 | **PARTIAL** — F real native helper/text/proposal and errors. L created actual result. All final-package text operations/restart NOT_RUN. |
| QA-17 | B022, B047 | **PARTIAL** — F document/native parser fixtures and extraction/provenance; current packaged document/model matrix NOT_RUN. |
| QA-18 | B017 | **PARTIAL** — F real local benign Terminal subprocess/output-limit/timeout components; desktop output presentation NOT_RUN. |
| QA-19 | B005, B006, B010, B013, B017, B028, B035, B043, B045 | **PARTIAL** — F real process-group cancellation/descendant boundary components; no fresh UI Stop or cross-adapter cancellation. |
| QA-20 | B005, B006, B009, B010, B013, B017, B028, B035, B043, B045, B051 | **PARTIAL** — C/F late result/revoke/cancel and real local transport faults; final desktop/cross-adapter NOT_RUN. |
| QA-21 | B008, B011, B026, B042 | **PARTIAL** — C/F scoped projects, contexts and queues; no fresh simultaneous live two-project packaged runs. |
| QA-22 | B003, B008, B012, B013, B021, B022, B023, B024, B026, B035, B038, B042, B047 | **PARTIAL** — L file tool-call/receipt/hash; M MCP action/result; F lineage. No new whole file+MCP→memory→report desktop chain. |
| QA-23 | B025, B035, B048 | **PARTIAL** — F memory modes/rules/candidates. No fresh live model + packaged manual/offer/auto coverage. |
| QA-24 | B024, B025, B038, B048 | **PARTIAL** — F edit/delete/FTS/derived rollback; current packaged UI edit/search/delete NOT_RUN. |
| QA-25 | B003, B008, B011, B021, B023, B024, B026, B035, B042 | **PARTIAL** — C/F source revocation and derived context; both live adapters not exercised; B026 gated by B021. |
| QA-26 | B001, B005, B007, B034, B037 | **PARTIAL** — C actual SQLite migration/snapshot/restore/checksum/crash components; historical QA05 offline verifier F. Fresh packaged restore/credential canary NOT_RUN; no Keychain writes. |
| QA-27 | B027 | **PARTIAL** — F queue limits and measured benign subprocess intervals; final desktop manual+scheduled queue NOT_RUN. |
| QA-28 | B027 | **PARTIAL** — F conflict-resource ordering/independent work; no claim to infer arbitrary shell effects. |
| QA-29 | B029, B031 | **PARTIAL** — C once/daily/weekdays/selected weekdays, civil-time DST gap/fold, persisted revisions; current packaged controls/TZ matrix prepared NOT_RUN. |
| QA-30 | B030, B031, B035 | **PARTIAL** — C real SQLite latest coalesce + controlled clock, running/queued occurrences; desktop and real wake catch-up NOT_RUN. |
| QA-31 | B030, B031, B035 | **PARTIAL** — C inclusive 4h first dispatch, expired queued skips, already-started continues; controlled-clock source, not four real elapsed hours. |
| QA-32 | B030, B031, B035 | **PARTIAL** — C per-definition lateness/null/skip, dispatchGrace source cases; final desktop edits NOT_RUN. |
| QA-33 | B029, B030, B035 | **PARTIAL** — C real restart/SQLite occurrence uniqueness and no replay; current packaged recurrence/restart NOT_RUN. |
| QA-34 | B005, B006, B007, B010, B013, B017, B028, B030, B035, B037, B043, B045 | **PARTIAL** — C real owned SIGKILL/restart before/after dispatch/effect/lost receipt; source Core/LM fixture protocol, not packaged live-provider crash. |
| QA-35 | B005, B006, B007, B009, B013, B028, B030, B035, B037, B043, B051 | **PARTIAL** — C real loopback MCP effect+lost reply/unknown/no replay, receipt binding negatives. No verified idempotent retry-service acceptance. |
| QA-36 | B001, B005, B007, B028, B030, B035, B037, B043 | **PARTIAL** — C actual synthetic local effect, lost durable receipt/restart and unknown; no current-package crash cut. Does not extend to arbitrary shell rollback. |
| QA-37 | B033, B044 | **PARTIAL** — C input/output asks, accept/deny/revoke/expiry/cancel-late/restart. Notification API/callback fixture ≠ actual OS presentation/click. |
| QA-38 | B005, B031, B032, B038 | **PARTIAL** — C lifecycle components; H real prior Mac tests remain historical. Fresh final-package close/timer/quit prepared; sleep/wake/login/reboot/system changes NOT_RUN. |
| QA-39 | B002, B006, B009, B012, B013, B019, B021, B022, B023, B036, B038, B039, B040, B046, B047, B051 | **BLOCKED** — No complete final packaged combined scenario, and required Codex/cross-adapter gates remain. Separate passing lanes cannot compose into full QA-39. |
| QA-40 | B001, B003, B005, B007, B014, B015, B018, B020, B032, B034, B036, B037, B039, B040, B049, B050 | **PARTIAL** — D: unchanged historical stage1 signature+hash and harness syntax only, no launch. Final package READY absent; installer/update/distribution/notarization not accepted. |

## All backlog dependencies (no status changes)

Generated inventory `E/dependency-inventory.json` includes all 40 QA IDs, all 54 B IDs, direct and complete transitive dependencies, and every non-PASS ancestor. This table preserves explicit edges; early task PASS is not a blanket milestone/QA verdict. B052–B054 are UX tasks with no direct `qa` list and are retained rather than dropped. B041 is POST_MVP.

| B | Milestone | Recorded status | Direct B dependencies |
|---|---|---|---|
| B001 | M0 | PASS | — |
| B002 | M0 | PASS | B001 |
| B003 | M0 | BLOCKED | B001 |
| B004 | M0 | PASS | B001 |
| B005 | M0 | PASS | B001 |
| B006 | M1 | PASS | B002, B004 |
| B007 | M1 | PASS | B005, B006 |
| B008 | M1 | PASS | B006, B007 |
| B009 | M1 | PASS | B006, B007 |
| B010 | M1 | PASS | B002, B008, B009 |
| B011 | M1 | PASS | B006, B007 |
| B012 | M1 | PASS | B008, B009 |
| B013 | M1 | PASS | B010, B011, B012 |
| B014 | M2 | PASS | B004, B006, B009 |
| B015 | M2 | PASS | B014 |
| B016 | M2 | PASS | B011, B014 |
| B017 | M2 | PASS | B005, B009, B014 |
| B018 | M2 | PASS | B009, B014 |
| B019 | M2 | PASS | B015, B017, B018 |
| B020 | M3 | PLANNED | B003, B006, B009 |
| B021 | M3 | PLANNED | B020, B018, B019 |
| B022 | M3 | PASS | B012, B014 |
| B023 | M3 | PASS | B022, B008, B013 |
| B024 | M4 | PASS | B007, B008, B011 |
| B025 | M4 | PASS | B024, B009 |
| B026 | M4 | PLANNED | B021, B042 |
| B027 | M4 | PASS | B013, B017, B018 |
| B028 | M4 | PLANNED | B021, B043 |
| B029 | M5 | PASS | B007, B008 |
| B030 | M5 | PASS | B027, B043, B029 |
| B031 | M5 | PASS | B011, B029, B030 |
| B032 | M5 | PASS | B005, B030 |
| B033 | M5 | PLANNED | B021, B044 |
| B034 | M6 | IN_PROGRESS | B032, B033, B026 |
| B035 | M6 | PLANNED | B023, B025, B026, B028, B030, B033 |
| B036 | M6 | PLANNED | B021, B023, B025, B027, B033, B034 |
| B037 | M6 | PLANNED | B028, B034 |
| B038 | M6 | IN_PROGRESS | B031, B032, B034 |
| B039 | M6 | PLANNED | B034, B035, B036, B037, B038 |
| B040 | M6 | PLANNED | B039, B045, B046, B047, B048, B049, B050, B051 |
| B041 | POST_MVP | PLANNED | B040, B012 |
| B042 | M4 | PASS | B023, B024, B025 |
| B043 | M4 | PASS | B007, B027 |
| B044 | M5 | PASS | B009, B019, B030, B031 |
| B045 | M1 | PASS | B009, B010, B014, B017, B018 |
| B046 | M2 | PASS | B019, B045 |
| B047 | M3 | PASS | B022, B023, B045 |
| B048 | M4 | PASS | B024, B025, B045 |
| B049 | M2 | IN_PROGRESS | B018 |
| B050 | M2 | PASS | B015 |
| B051 | M1 | PASS | B009, B017, B019, B025 |
| B052 | UX | PASS | — |
| B053 | UX | PASS | B052 |
| B054 | UX | PASS | B052, B053 |

### Milestone dependency gates

- **M0:** B003 remains BLOCKED in the recorded backlog. B001/B002/B004/B005 PASS do not close M0 or the Codex control gate.
- **M1:** local Core/LM tasks B006–B013 and B045/B051 have historical scoped PASS; this lane refreshed source components and live source inference, not every final-package UX criterion.
- **M2:** B014–B019 scoped task PASS, B050 historical PASS; **B049 IN_PROGRESS**. Fresh independent safe MCP stdio proof is not protected HTTP/OAuth/Mail or the full supported-server matrix.
- **M3:** **B020 ← B003**, **B021 ← B020/B018/B019**. B022/B023/B047 local document proof does not close either Codex task.
- **M4:** **B026 ← B021/B042**, **B028 ← B021/B043** remain PLANNED; local counterparts B042/B043 PASS do not remove B021. B024/B025/B027/B048 task PASS retain their scoped evidence.
- **M5:** B029–B032 task PASS, but **B033 ← B021/B044** remains PLANNED. Current final-build sleep/login behavior is not refreshed here.
- **M6:** **B034 ← B032/B033/B026** IN_PROGRESS; B035 depends B023/B025/B026/B028/B030/B033; B036 depends B021/B023/B025/B027/B033/B034; B037 depends B028/B034; B038 IN_PROGRESS depends B031/B032/B034; **B039 ← B034–B038**, **B040 ← B039/B045–B051**. Thus local passing slices cannot close final acceptance. The full machine-readable transitive closure is retained; no dependency edge was deleted to make a lane pass.

## Rerunnable no-build final-package suite

At the last readiness check after component/live work, `/Users/apetrenko/VardoAI-QA-evidence/ui09-stage2/READY.txt` did not exist. No polling/wait loop was started. The parent can run the exact final candidate explicitly:

```sh
python3 /Users/apetrenko/VardoAI-QA-evidence/ui09-stage2/matrix/packaged-suite.py \
  /absolute/private/final/VardoAI.app \
  /Users/apetrenko/VardoAI-QA-evidence/ui09-stage2/matrix/final-package-NEW \
  --live
```

Without `--live`, the suite deliberately omits live model/MCP-model submissions and runs the negative background-checkpoint subset. `--dry-run` stages/syntax-checks only, never closes acceptance. Output must be a **new absolute directory**; existing evidence is refused. It uses the supplied executable and signature plus before/after ASAR/executable/physical-resource hashes; no packaging command and no Electron copy. Test copies are staged under output; runtime/dependency symlinks are read-only by convention, not OS-enforced isolation.

Separate saved lane logs/results: calendar definitions; authored MCP stdio + Streamable HTTP/POST-SSE; database-only restore; window-close/timer/quit + injected resume with Login Item writes blocked; input read approval/revoke/expiry/cancel-late/restart; optional live LM Studio dialog; optional independent SDK MCP + live LM deny/allow. Native answers/timing/faults remain explicitly synthetic. Independent final-package DB/artifact readback is still required before broad PASS; the runner's positive status deliberately says `REQUIRES_INDEPENDENT_READBACK`.

Harness-only changes are recorded with original/adapted hashes: explicit app argument, exact main-window selection on initial/restart, explicit MCP `ask` before a held-consent test, removal of old build-directory-only guard and replacement of unavailable build metadata with actual supplied-candidate identity, SDK path resolved to the inspected installed package. **No production edits or test permission bypass.** The legacy restore harness retains its zero-native-helper-open startup assertion. If a valid existing read grant causes exact source revalidation (as prior B034 evidence observed), its failure must be preserved and diagnosed against baseline; the suite does not silently widen zero opens or manufacture a new restore success.

No local module download, external service call, Codex account action, Login Item enablement or native secret provisioning is included. Current source paths are hash-compared by legacy harnesses; if parent runtime sources drift from supplied candidate, preserve the mismatch rather than rebuilding automatically. Suite watchdog timeouts are recorded per lane before failure propagation; report cleanup/process survivors rather than asserting total containment from a signal.

Offline source proof can be rechecked without new requests:

```sh
python3 /Users/apetrenko/VardoAI-QA-evidence/ui09-stage2/matrix/verify-source-live.py \
  /Users/apetrenko/VardoAI-QA-evidence/ui09-stage2/matrix/source-live-Au74gG \
  /Users/apetrenko/VardoAI-QA-evidence/ui09-stage2/matrix/source-live-Au74gG/verification-NEW.json
```

**Next verifiable step:** final-candidate READY identity from parent → run supplied-package suite into a fresh output → independently reopen its isolated SQLite and actual result files → reconcile this matrix with parent Codex/native/package lanes. Do not equate any source/historical PASS with that missing fresh final-package execution.
