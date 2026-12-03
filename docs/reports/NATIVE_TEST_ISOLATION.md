# Native test-build isolation

Verified on December 2, 2026 on macOS 27.2.1 (26B131), Node v26.3.1.

## Outcome and confidence

**PASS: native test-build ownership and independence regression. Historical proposal failure: NOT REPRODUCED; causal diagnosis remains UNKNOWN.**

The B024 report's `WRITE_UNKNOWN / Helper did not finish` and B029's same proposal failure were investigated without changing their historical evidence. The concrete harness defect is established: document tests rebuilt development executables which proposal tests resolved implicitly. It has been removed. This is **not** proof that concurrent rebuilding caused those historical failures, nor a claim that every possible proposal flake is fixed.

## Findings before the fix

- `tests/documents.test.mjs` invoked `scripts/build-files.mjs` with no target. The build script therefore wrote `core/files-helper` and its sibling `core/documents-helper`.
- `tests/proposal.test.mjs` imported repository `core/run.mjs`. `runProposal` constructed `createFilesService` with its production default: the executable next to that module. Thus another test process owned writes to a path used for real proposal publication. Proposal tests also depended on an undeclared pre-existing development build or the timing of the document suite's build.
- A new real-subprocess ownership regression failed before the harness fix: **`Tests rebuilt development helpers`**, with changed inode/mtime/ctime for both development executables. This establishes shared mutable build state, not a native launch crash.
- `tests/files.test.mjs` already used private fixture binaries. `tests/artifacts.test.mjs` already built its pair in a unique scratch directory. `scripts/package.mjs` already passed a unique staging path to the build script. Packaging itself is not established as a writer of `core/files-helper`.
- The Core native adapter deliberately maps an unconfirmed mutating dispatch to `WRITE_UNKNOWN`; its generic `Helper did not finish` does not identify an underlying status, signal, launch error or timeout. Those details were not available from the historical reports. No specific linker/kernel/signature-cache failure is established.

### Attempts to reproduce the reported failure

All stress probes used disposable scratch copies, not real documents or application profiles:

1. Unmodified proposal test logic and a copied Core module graph shared one scratch build target. **12 proposal suite runs (17 cases each), concurrent with 8 rebuilds: all passed; all rebuilds exited 0.**
2. A tighter native executable probe performed **7,775 actual dispatches concurrent with 20 rebuilds** of that same scratch target: **no nonzero status, signal or spawn error observed**; all rebuilds completed successfully.

These negative results do not prove the historical reports wrong. They prevent treating the proposed launch-race mechanism as established. They also show why a deterministic ownership test is preferable to a probabilistic failure assertion.

## Harness-only changes

- **New `tests/native-harness.mjs`:** creates an unpredictable, process-owned scratch directory and explicitly builds both native helpers inside it. Cleans its own directory after the suite, on ordinary process exit, or on build failure.
- **`tests/documents.test.mjs`:** uses that private helper pair, preserving real native extraction, stopped-parser/cancellation tests, malformed-output handling and the existing 15-second timeout test.
- **`tests/proposal.test.mjs`:** builds its own pair and copies the current Core `.mjs`/`.cjs` source graph byte-for-byte into the same private runtime directory. It imports the copied `run.mjs`, preserving production-relative executable resolution. This avoids introducing a production environment override or test-only helper injection API. The real Store, broker, filesystem and synthetic loopback model server still execute; all existing proposal assertions are unchanged.
- **New `tests/native-isolation.test.mjs`:** concurrently starts a selected real document case and two independent selected proposal cases. Read-only child-process tracing checks explicit private build targets, disjoint directories, actual private Files/parser dispatch, suite cleanup, and unchanged development-helper identity/timestamps (or continued absence). It forwards all calls unchanged; it does not fabricate native output. The nested supervisor removes inherited `NODE_TEST_CONTEXT` so children run as independent test runners rather than inheriting the parent's worker context.

No product code, build script, permission check, receipt rule, timeout, package allowlist or test-concurrency limit was changed. Existing artifact/Files harnesses were left intact. No commits, real user documents, credentials, backlog/M0 edits or historical evidence rewrites were made. Other pre-existing dirty changes were retained.

## Executed verification

| Check | Result |
|---|---|
| New ownership regression before isolation change | FAIL as expected: development helper inode/timestamps changed |
| Initial focused `node --test tests/native-isolation.test.mjs tests/proposal.test.mjs tests/documents.test.mjs` | 33 passed, 0 failed/skipped |
| Three stress rounds; five simultaneous commands per round: documents, proposal, second proposal, artifacts, isolation regression | Each round: 15 + 17 + 17 + 12 + 1 = **62 passed**; 186 total top-level cases, all 15 commands exit 0 |
| `npm test`, first final run | **239 passed, 0 failed, 0 skipped**, exit 0 |
| `npm test`, second final run | **239 passed, 0 failed, 0 skipped**, exit 0 |
| Cold source-copy verification, excluding both development helper binaries before execution | **33 passed**, exit 0; both development helper paths absent before **and after** |
| `node --check tests/native-harness.mjs` and `node --check tests/native-isolation.test.mjs` | exit 0 |
| `git diff --check` | exit 0 |

Stress commands (start all five concurrently; wait for every exit before the next round):

```sh
node --test tests/documents.test.mjs
node --test tests/proposal.test.mjs
node --test tests/proposal.test.mjs
node --test tests/artifacts.test.mjs
node --test tests/native-isolation.test.mjs
```

The new regression itself includes three nested selected-case processes; those assertions are not added again to the top-level totals. Both final full suites retained all existing product checks, including source identity/revocation, immutable snapshots, destination no-clobber, unknown outcomes and parser timeout/cancellation.

### Raw local execution records

Scratch records are subject to the environment's cleanup policy. Paths and SHA-256 values below identify observed executions, not a promise of permanent retention.

Base directory: `/Users/apetrenko/.hermes/cache/scratch/native-isolation-investigation/`.

| Record | SHA-256 |
|---|---|
| `verification.json` (per-command exits, counts and log paths) | `fc7ffc2b5007eb0eba1fe33e50f4acdb6299be6680d4b95589864dea4f04d526` |
| `full-1.log` | `7687b6dd62644129111ec01bd061ebee8a72e5c82d464f4cf33b23bc195443de` |
| `full-2.log` | `2922c9985f4643971bdb9847bcf270f59b2bd0042b4a9083d236b218424325db` |

Additional records:

- Before-fix shared-target stress: `/Users/apetrenko/.hermes/cache/scratch/native-collision-before-tyfQPj/results.json`, SHA-256 `f3bd3d4b9119647c78b894b515e8947088ac8a2f85c846dff0f124f63b846a0a`.
- Tight native dispatch/relink probe: `/Users/apetrenko/.hermes/cache/scratch/native-link-race-k8jJJz/results.json`, SHA-256 `eeabcd38f24155dfc8b5719c42873487e89061a4b7bf00323ec0ed4cc3510178`.
- Cold source-copy run: `/Users/apetrenko/.hermes/cache/scratch/native-cold-check-zQryCj/result.json`, SHA-256 `5fc207728854c89bd91cc2105cbe3855a701f5ae75242399d808ecb15daffcd2`.

## Remaining uncertainty / not run

- The historical native failure was not reproduced. Its actual child status/signal/error, possible OS signing behavior and exact scheduling remain unknown. If it recurs, capture those dispatch facts in a separately scoped diagnostic change before attributing a cause. Do not retry an unknown write automatically.
- Private builds remove cross-suite ownership and cold-start dependency; they cannot guarantee freedom from resource-pressure, native framework or unrelated product failures.
- This is local macOS native test verification, not new packaged-app acceptance, live inference, OS sandbox validation, Developer ID signing or notarization. Packaged evidence was intentionally not regenerated or overwritten.
