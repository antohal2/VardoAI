# B044 packaged read-ask automated lane

This harness **does not build or edit the supplied app**. Six scenarios each get their own new scratch profile/project. Only `accept` sends live LM Studio inference; all negative scenarios require zero provider requests and zero protected opens. Do not equate this lane with real OS notification delivery/click; those belong to the parent's manual lane.

## Commands

Run from `/Users/apetrenko/dev/VardoAI` with an explicit final executable and loaded model:

```sh
B044_EVIDENCE=dist/b044-read-UmPd9z node tests/b044-read-automated.mjs \
  /absolute/final/VardoAI.app/Contents/MacOS/VardoAI \
  qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive
node tests/b044-read-automated-verify.mjs /absolute/automated-b044-read-auto-XXXXXX.json --require-full
```

Optional `B044_CASES=denial,revoke` selects a diagnostic subset. The verifier never promotes a subset to full acceptance. The runner exits nonzero and preserves its report on the first failure. Evidence JSON names are unique, not overwritten historical reports. Omit `B044_EVIDENCE` to save under the private fixture scratch root.

Reproduce/verify the observed current-package gap:

```sh
B044_CASES=denial B044_EVIDENCE=dist/b044-read-UmPd9z node tests/b044-read-automated.mjs \
  dist/b042-memory-5k9erC/fixed/VardoAI-darwin-arm64/VardoAI.app/Contents/MacOS/VardoAI \
  qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive
node tests/b044-read-automated-verify.mjs dist/b044-read-UmPd9z/automated-b044-read-auto-dXMIVm.json
```

Observed report: `automated-b044-read-auto-dXMIVm.json`, SHA-256 `1db311e51d603eaa2c624815700730b97f2d0a4b0e1f3ca690a0bfce004f7182`. Current app rejects lifecycle opt-in with `BACKGROUND_READ_APPROVAL_REQUIRED`, before occurrence creation. Independent readback confirms zero protected opens, zero provider requests, no approval/occurrence rows, and only the original source file. This is **GAP_CONFIRMED**, not read-ask acceptance.

## Acceptance assertions

- Exact enabled `source.txt` has resource-level `files_read=ask`; output also asks. Real production opt-in and scheduler create the durable `files_read` checkpoint.
- Before consent: no source `fs.openSync`, no Files native helper dispatch, no provider request, no source bytes in preview. Queue has zero jobs **and** zero locks after parking.
- Native read review binds exact source and digest and discloses context/provider transmission purpose.
- `accept`: genuine forwarded loopback request/response capture, two-round `files_read`/tool-result completion with matching tool ID, source marker disclosure only after consent, separate Markdown ask, byte/hash/identity readback and occurrence-bound successful receipt.
- `denial`: fresh synthetic native decline, durable denial, zero source reads/provider/effects.
- `revoke`: hold native decision, revoke via real IPC, release late acceptance; zero reads/provider/effects.
- `cancellation-late`: hold native decision, invoke real `window.vardo.cancel(runId)`, release late acceptance. This deliberately fails if the production cancel IPC cannot cancel a parked occurrence; no SQL cancellation is substituted.
- `restart`: same isolated profile retains exact checkpoint/digest but no execution/grant/provider request; fresh native denial is still required.
- `expiry`: close app, shift only the private checkpoint deadline and occurrence start timestamp by five hours, recompute checkpoint digest, restart, require `DEADLINE_EXPIRED` without reads/provider/effects. This is explicitly **synthetic persisted timing**, not four hours of real wall-clock waiting.
- Before/after ASAR hashes must match. Provider-free verifier independently reopens the exact private SQLite database and artifact bytes/identity; it makes no provider requests.

## Synthetic/live boundary and limitations

Fixture markers, native consent answers/held response, `powerMonitor.emit('resume')`, and expiry timestamp injection are synthetic. Resume uses the real production scheduler but does not establish a real OS power event or automatic timer. No login item is changed. The read instrumentation observes the existing JS `scopedFiles` open boundary and native `files-helper` invocation boundary; it is application-authority evidence, not OS sandbox proof.

The full six-case post-integration package run remains required. Initial verification also ran `npm test`: 502 tests, 494 passed, 8 failed in the concurrently authored `tests/background-input.test.mjs`: primary durable-input checkpoint test and deny/revision/identity/scope/cancel/deadline/definition variants. All failed because the durable input checkpoint was absent in the source snapshot tested. No runtime/build/commit changes were made by this lane.
