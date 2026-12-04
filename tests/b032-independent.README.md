# B032 independent observer harness

Run from `/Users/apetrenko/dev/VardoAI`. Only `tests/b032-*` harness code changes. The accepted unchanged package is `dist/qa05-dialogs-9LxMja/VardoAI-darwin-arm64/VardoAI.app`. No build, production changes, live inference, OS sleep commands, logout or Login Item changes.

## Parent: arm only when ready for the human's real sleep

```sh
cd /Users/apetrenko/dev/VardoAI
node tests/b032-independent.mjs arm
```

This returns `ATTEMPT <absolute directory>` and then **READY** with exact UTC/local due time (8–9 minutes ahead), app PID, independent watcher/collector PIDs and isolated profile. Set `E` to that printed attempt directory. Do not copy the rehearsal path for a real attempt.

READY means:
- The installed executable was directly spawned detached, not owned by Playwright Electron.
- Main-process probes were installed before main entry executes. Real OS events, wall clock, monotonic process uptime, PID, product action journal, actual 30-second lifecycle callbacks, queue jobs/locks and metadata-only approval state are synchronously persisted by main without renderer/controller/collector participation.
- Native lifecycle enable was answered once by a **synthetic test-only native dialog response**; tool read remains `ask` and no read consent is granted.
- The setup controller has physically detached an actual renderer CDP session, confirmed a subsequent read fails, disconnected browser/main inspector sessions, and exited. Renderer CDP is used only for the initial real lifecycleConfigure call.
- Read-only collector has successfully reopened SQLite and main logs; `READY-verified.json` contains this independent capture and setup-controller-exit evidence. It is not a real-sleep PASS.
- App, collector and exit watcher are separately detached processes with file stdio. Nothing auto-quits on deadlines, session/controller loss, window loss, renderer loss or collector loss. No auto restart.

Ask the human to sleep before `dueLocal` and wake after it, within four hours; leave at least another 60–90 seconds after wake to observe **two subsequent real product ticks**. Do not approve the pending read, click approval controls, change sources/policy, or invoke inference.

Readiness/capture inspection (read only):

```sh
node tests/b032-independent.mjs status "$E"
```

Post-wake verification (read-only `pmset -g log` is captured automatically; this command never sleeps the Mac):

```sh
node tests/b032-independent.mjs verify "$E" real-sleep
```

Requires adjacent real main-process suspend/resume events spanning the due instant, matching pmset sleep/wake entries, exactly one due occurrence/Run/input-read approval, no consent/read/helper/POST/output, and at least two subsequent observed actual product timer callbacks with no duplicate. A failure leaves every process/evidence intact; wait for additional real ticks and retry when appropriate. A lost app is classified only by `exit-watcher.jsonl`, never inferred from a renderer/CDP error.

Explicit finish, **only after capture/verification or a deliberate decision to end**:

```sh
node tests/b032-independent.mjs finish "$E"
```

This is the only explicit app quit path. It confirms actual process disappearance plus the independent watcher record, saves a consistent `final.sqlite` snapshot under the evidence directory (source opened read-only), writes `FINISHED`, then the collector exits. Verification can use this persisted snapshot after scratch-profile expiry.

## No-sleep fault rehearsal

```sh
node tests/b032-independent.mjs rehearse
node tests/b032-independent.mjs verify dist/b032-independent/rehearsal-OYRPZ5
node --test tests/b032-independent.test.mjs
```

The rehearsal uses a fresh genuine once schedule about a minute ahead. It kills the original collector with SIGKILL, proves main logs advance during a 2.5-second collector outage, starts a new read-only collector and reads it back against the same app PID. It destroys **both actual test windows and their renderers**, disconnects the main inspector again, waits for the real product schedule and two subsequent 30-second callbacks, verifies, then explicitly finishes the test. Poll/deadline timers never synthesize product ticks or OS events.

Only the no-sleep rehearsal registers an explicit `window-all-closed` keep-alive listener. This is a declared **test-harness lifetime guard**, not a production behavior change or evidence that stock Electron's last-window default is keep-alive. The real product scheduling callback, clock, queue, Core read policy and occurrence execution are not replaced. `app.quit()` is used only by the explicit finish action; there is no ElectronApplication.close/app.close/finally teardown.

The native observer blocks and records any attempted non-GET fetch rather than letting an unexpected write escape test scope. Zero attempts (not just zero successful requests) are required. No model need be loaded: the real pre-inference input-read ask parks before any provider POST.

## Preserved runs

- **Current fresh full PASS:** `dist/b032-independent/rehearsal-OYRPZ5/verification-no-sleep.json`; `main.jsonl`, `collector-fault.json`, `renderer-disconnected.json`, `READY-verified.json`, `exit-watcher.jsonl`, `final.sqlite`, `FINISHED`.
- `rehearsal-7LvyN8`: preserved failure. Before the explicit keep-alive listener, destroying both windows triggered Electron's default last-window quit. Independent watcher recorded actual exit; this was not called a scheduler failure. The collector also exposed an incorrect harness table name (`schedule_definitions`, corrected to actual `schedules`). Only its orphaned read-only collector was explicitly stopped later; logs were not repaired.
- `rehearsal-dkOZ4k`: preserved intermediate execution. App survived physical renderer destruction and collector replacement; CLI wait timed out because the verifier incorrectly expected `payload.stage`/top-level approval runId. Actual packaged contract is v3 `preview.tool=files_read`, null `readConsent`, `payload.runId`. After inspecting real SQLite, verification was corrected and the intermediate app explicitly finished. The later full rehearsal above includes the strengthened main action journal and READY/fault readbacks.
- Historical `dist/b032-real-resume/attempt-ZEAq1g` is untouched.

Real sleep/wake is **NOT_RUN in this delivery**. No real attempt has been armed by the implementer. Parent owns arming, documentation/backlog/hash reconciliation and commit.
