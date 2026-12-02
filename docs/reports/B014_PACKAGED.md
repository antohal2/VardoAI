# B014 — Packaged builtin text integration

**Решение по приёмке: B014 PASS по исходной формулировке DoD.** Интеграция проверена для встроенного текстового модуля; установщик, независимый UI и весь M2 этим не принимаются. Далее — протокол исполнителя. No backlog, M0, dependency, Files/proposal implementation or existing SDK evidence report was changed; no commit was made.

## Production behavior

- The fixed trusted `dev.vardo.text` builtin starts with the desktop host using the existing SDK descriptor, manifest, bootstrap, strict v1 envelope, schema checks, private channel identity and correlated results. Host startup awaits initialize, describe and a real health response before advertising readiness. Failed workers are reactivated only for a **new** invocation; a lost invocation is never automatically retried.
- `sdk/electron-transport.mjs` uses Electron's own `utilityProcess.fork`, not the app executable as a guessed Node binary, `ELECTRON_RUN_AS_NODE`, a system Node installation, or simulated worker responses. Main receives the utility's actual messages; bootstrap reads `process.parentPort` events' `data`. Posting a message is only enqueueing; success requires the correlated validated worker result. The standalone Node transport remains available and its existing lifecycle tests still pass.
- `core/module-broker.mjs` supplies the **real Core policy integration** for this one allowlisted, read-only builtin. It reuses `sdk/broker.mjs`, `sdk/protocol.mjs` and `core/policy.cjs`, rather than passing a Promise to the synchronous Files broker. Tool policy identity is `text_summarize`; worker identity is `summarize_text`. The project root is a policy anchor for supplied text, **not permission to read that directory**.
- The Core owns project/run/installation identity, current selected project, active run and epoch checks, native approval, expiration and durable SQLite journaling. Default `rules` mode asks; deny wins, including autonomous mode. A one-time answer is bound to the exact SDK action digest, arguments, schema/package revisions, run and epochs. There is no blanket module grant. Pure supplied-text computation needs no filesystem mutation locks; this is not a general async external-effects implementation.
- Authenticated main-window/panel IPC offers only `window.vardo.text({text})` (maximum 100,000 UTF-16 code units). Extra origin/project/run/approval fields are rejected, and an unrelated window cannot invoke it even with the product preload and page. The SDK worker/service/registry are not exposed to the renderer. The existing active-run slot prevents simultaneous Files/provider/module execution; cancellation and policy/root/source revocation use the same host AbortSignal.
- SDK action and receipt records are persisted as `sdk:ModuleInvocation` and `sdk:Receipt`, not forged Core v1 Files contracts. The immutable SDK action is persisted before approval; its digest is independently recomputed by acceptance. SDK `dispatched` is **durable dispatch intent before the last guard**, not proof the child received or executed it. Results are not reported as success until awaited worker validation and the success receipt have completed.
- Quit rejects new IPC, aborts the active run, awaits module shutdown, and waits for worker exit. A nonresponsive utility receives a bounded hard kill against its still-owned PID. Packaging retains the native Files helper outside ASAR and adds explicit SDK/text runtime allowlists. The worker loads physical `Contents/Resources/sdk` and `Contents/Resources/modules/text` paths; Core's adapter imports the shared SDK from ASAR. Acceptance compares both copies with the source tree.

## Executed verification

Commands executed on the local Mac in `/Users/apetrenko/dev/VardoAI`:

```sh
npm test
npm run package
node tests/module-packaged.mjs
TMPDIR=/Users/apetrenko/.hermes/cache/scratch npm run smoke
git diff --check
codesign --verify --deep --strict dist/VardoAI-darwin-arm64/VardoAI.app
```

- Full repository suite: **120/120 PASS**, zero failures, skipped or cancelled tests. This includes five new real-worker Core integration tests and existing SDK, Files, proposal, policy, storage, revocation and cancellation regressions.
- Build: **PASS**, Electron **45.6.0**, darwin arm64; local ad-hoc signing and deep strict verification succeeded. This does **not** establish Developer ID/notarization/distribution readiness.
- Actual packaged acceptance: **14 cases PASS**, not a source-only or standalone Node test. Native picker/approval answers, held approvals, worker SIGSTOP/SIGCONT scheduling and SIGKILL are explicitly synthetic harness inputs. Real policy evaluation, SQLite, host IPC, worker transport, computation, Files mutation/readback and process lifecycle are not replaced.
- Shell smoke: **PASS**, main/panel shared state, project restoration after packaged restart and runtime SQLite/CDP checks. The final smoke used the explicit permitted scratch TMPDIR. No new Keychain proof is claimed.
- TDD evidence: the Core test first failed on the missing production adapter, then passed after implementation (a test's mistaken expected schema error code was corrected to the SDK's actual `INVALID_INPUT`). A subsequent packaged health assertion failed with `undefined` before production describe/health startup was added; the rebuilt final package passes it.

### Packaged cases

1. Actual host approval → async SDK invocation → correct Unicode character/line counts → successful durable receipt.
2. Extra authority fields rejected before creating a run.
3. An unrelated BrowserWindow with the same preload/page denied by real IPC sender validation.
4. Persisted tool deny rejects before dispatch intent.
5. Declined native exact-action approval rejects the invocation.
6. Policy revoked during pending approval; late affirmative answer cannot dispatch.
7. Pending native approval cancelled promptly without dispatch.
8. Cancellation after actual dispatch intent, with a harness-frozen/resumed utility: `CANCELLED`, no succeeded receipt.
9. Utility killed during an outstanding call: `WORKER_EXIT`, failed worker, responsive host.
10. A distinct subsequent call reactivates the builtin and returns a real correct result.
11. Existing production Files write still works through its own unchanged broker; bytes independently read back.
12. Graceful host shutdown reaps the utility; independent PID probe returns `ESRCH`.
13. Selected project and durable text policy survive a real host restart.
14. Shutdown with the utility stopped by the harness hard-kills/reaps it in **5,171 ms**; independent PID probe returns `ESRCH`.

Evidence: `docs/reports/B014_PACKAGED_EVIDENCE.json`, observed **2026-12-02T12:00:18.688Z**. It contains cases, exact synthetic native dialog previews, worker process metrics, 27 durable SDK journal rows, 13 ASAR runtime hashes and six physical resource hashes. The harness independently validates action digests, run/project linkage, successful receipt/action linkage and all captured source/resource hashes. Synthetic workspace: `/Users/apetrenko/.hermes/cache/scratch/b014-packaged-wEJxh6`.

Evidence SHA-256: `345bb6baf1a0bcd6393c5aaa6c67033a6b749b841ac2c333a65bc6009e8be8bc`.

## Boundaries and remaining gates

- **Not an OS sandbox.** The actual text utility metric reports `sandboxed: false`. Empty explicit environment, no inherited exec arguments, private IPC, schema checks, app policy and process/crash isolation do not revoke ambient current-user OS privileges from executable code. The benign worker performs only supplied-text computation; no module network/file/process operation or external module install was added. The acceptance harness blocks main-process fetch after setup and does not invoke a model/provider.
- **No arbitrary installer/update path.** No downloads, npm hooks, dependency changes, caller-selected module path, external package activation or GitHub integration. Fingerprint verification is not authorship verification or a general immutable installation manager.
- **Independent module UI NOT_DONE.** This adds a narrow first-party preload invocation and visible run history, not a module screen, renderer resource protocol, dynamic tool catalogue, settings UI, external module UI sender binding or after-build screen installation. Text policy can be changed through the existing authenticated policy IPC and native confirmation, but no text-specific policy selector/control was added to the current UI.
- **Files/Terminal SDK migration NOT_DONE.** Their production code is preserved; the new builtin proves sharing of the SDK contracts with standalone external fixtures, not that every builtin already uses that SDK. Existing proposal behavior passes the full source suite; no new live provider/proposal packaged acceptance is claimed here.
- **Async broker scope is deliberately narrow.** Write/external effects, resource-handle resolution, generalized conflict locking/recovery, module contribution installation and arbitrary module UI remain later work. SDK unknown-effect tests still pass at their existing layer; they are not promoted to packaged external-write proof.
- This report supersedes the production-transport / Core-hookup NOT_RUN items in `B014_SDK.md` **only for this fixed builtin and packaged path**. Broader extension acceptance and subsequent installer/UI gates are not complete. Backlog and M0 were intentionally left unchanged.

## Files

Created: `core/module-broker.mjs`, `desktop/text-module.mjs`, `sdk/electron-transport.mjs`, `tests/module-core.test.mjs`, `tests/module-packaged.mjs`, this report and `B014_PACKAGED_EVIDENCE.json`.

Modified: `core/policy.cjs`, `desktop/main.cjs`, `desktop/preload.cjs`, `sdk/host.mjs`, `sdk/bootstrap.mjs`, `scripts/package.mjs`. Existing untracked `IDEA.md` was preserved.