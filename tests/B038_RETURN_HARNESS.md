# B038 physical Return-only harness (harness files only)

## Current state

Prepared without launching any GUI: `dist/b038-return-only/attempt-xXiP79/prepared.json`.
Fresh profile: `/Users/apetrenko/.hermes/cache/scratch/b038-return-Qaxe5X/profile`.
One synthetic `Synthetic/source.txt`, exact resource `files_read=ask`, one selected nonlegacy dialog.
Package: unchanged `dist/b038-panel-priority/build-final-2/VardoAI-darwin-arm64/VardoAI.app`.
No protected read, native consent, model POST or physical attempt has been launched by this worker.

## Parent-only invocation, AFTER sibling diagnostics finish

```sh
cd /Users/apetrenko/dev/VardoAI
node tests/b038-return-manual.mjs --arm /Users/apetrenko/dev/VardoAI/dist/b038-return-only/attempt-xXiP79
```

Run under the parent-owned persistent terminal/process manager, not a short-lived subagent. Arming launches the unchanged package and focuses the main composer **only during setup**. It fills but never sends the draft. It verifies the real Send control is enabled, one ask/source, zero Runs and zero native dialogs before writing `READY.json`. Do not call PREPARED equivalent to READY. The approval deadline begins only after the user sends; the background observer sampling interval is not a consent deadline. No automatic retry or second attempt exists. A random loopback provider returns a labeled fixture completion if an accidental approval reaches POST; it never requests further tools.

Before asking the user to Send, parent must read `READY.json`, verify its app/harness PIDs are alive, and re-read `live-results.json` for `run:null`, no native dialogs and zero counters. If that failed, tell the user not to press Return. Give the full instruction below before Send, not after opening the prompt.

## Exact user instructions (Russian)

> Проверяем только Return. Когда вы уже у Mac, в подготовленном главном окне VardoAI нажмите кнопку отправки сообщения. После появления настоящего запроса «Прочитать файл для AI?» не переключайтесь в чат. Если видна ожидаемая кнопка «Отклонить», нажмите **Return ровно один раз** и запомните, закрылся ли запрос. Если выделение неясно или ничего не произошло, остановитесь: не нажимайте мышь, Escape, Tab или Space в этом запросе. Сначала сообщите: была ли нажата Return, закрылся ли запрос сразу, что было видно. Если затем понадобится Escape или мышь для выхода, это будет отдельное действие, а не результат основной попытки.

Do not infer the physical key from a default button, blue color, response index, Chromium event, or final Core state.

Record the actual user's words separately, for example (replace values with the actual report):

```sh
node tests/b038-return-manual.mjs --note /Users/apetrenko/dev/VardoAI/dist/b038-return-only/attempt-xXiP79 '{"primary":{"key":"Return","count":1,"closedImmediately":true,"userWords":"ACTUAL USER REPORT"},"laterActions":[]}'
```

If Return did not close the dialog, set that exact observation. Any later Escape or mouse action belongs in `laterActions` with its user-reported order/time, not as the primary Return outcome. No tool simulates that input.

## Persistent evidence

All under the exact attempt directory in `dist/b038-return-only/`:

- `prepared.json`: fixture and unchanged package SHA-256, selected connection/dialog IDs, no deadline.
- `preparation-verification.json`: GUI-free fixture/schema/process verification; not live READY.
- `READY.json`: actual app/controller PIDs, zero-Run baseline, draft and enabled Send proof.
- `native-observer.json`: direct pass-through original native call, unchanged ordered buttons/default/cancel IDs, parent window/WC IDs, precise wall and monotonic call/return/abort clocks, Electron visibility/focus and app events, protected opens/helper/fetch counters. Written inside main independently of renderer polling.
- `os-status.jsonl`: passive NSWorkspace frontmost PID/bundle and own-PID CG windows, native AX focus if already trusted; each sample bounded by external monotonic before/after clocks.
- `live-results.json`: exact SQLite Run, binding and all its Core events with original IDs, counters and current native state.
- `core-terminal.json`: first observed terminal Core state, never overwritten by a late native answer.
- `outcome.json`: latest terminal readback plus later native callback; never automatically grants physical PASS.
- `post-close-elements.json` and `post-close-settled-elements.json`: actual per-window `activeElement.tag`, possibly-empty `id`, role/type, `document.hasFocus`, renderer text and native window flags. Read only **after the native promise returns**, with a separate settled sample at least 600ms later. No focus command, renderer key injection, screenshot or page activation occurs during the pending consent.
- `provider-requests.json`: synthetic local receiver requests. Zero POST is separately corroborated by the main fetch observer.
- `AWAITING-CLEANUP.json`: after 60s post-Core terminal; observer still running, not an automatic native close.
- `user-report.json`: explicit physical-input attestation; separate later actions.
- `cleanup-before-quit.json`, `cleanup.json`, `core-final.sqlite`: separately labeled harness teardown, app exit check, unchanged package identity and durable read-only SQLite snapshot.
- `ERROR.json`: any failure; do not silently relaunch.

### Clock/focus limits

`called` is the exact `showMessageBox` invocation, **not an exact photon/on-screen presentation clock**. `returned` is the promise continuation clock. OS samples can bound observed window appearance, but do not turn API invocation into proven visual display. The worker's passive self-probe found `accessibilityTrusted:false`; it requested no permission and changed no setting. Thus AX-focused native element is currently unavailable. NSWorkspace, own-PID CG windows and Electron window focus remain available; exact human key time remains user-reported, not globally monitored.

### Cleanup (only after evidence and separate late actions are recorded)

```sh
node tests/b038-return-manual.mjs --stop /Users/apetrenko/dev/VardoAI/dist/b038-return-only/attempt-xXiP79
```

The controller observes STOP, persists evidence, closes only its own app/server, verifies app PID disappearance, records package hashes and snapshots SQLite. Any native return caused by this teardown is cleanup, not human Return. Keep the synthetic scratch profile until the final readback; deleting it is not needed to finish the test.

To prepare a fresh attempt without launching GUI:

```sh
node tests/b038-return-manual.mjs --prepare /Users/apetrenko/dev/VardoAI/dist/b038-panel-priority/build-final-2/VardoAI-darwin-arm64/VardoAI.app
```

`LATEST-PREPARED.json` points to the new attempt. Never reuse an armed/stopped attempt. To test a verified separate fix, supply its explicit `.app` path to `--prepare`; do not overwrite baseline.

## Verification actually performed

- GUI-free `--prepare` executed against codesign-verified baseline using the baseline ASAR's own extracted Store/schema; no current-product Store imports.
- Three isolated JS observer tests passed: native method/argument/answer identity preserved, no auto-answer on abort and a separately recorded late answer, actual BODY tag plus empty ID retained. These use fake unit dependencies only and are **not native consent/human evidence**; their temporary fixture files and wrappers are cleaned up.
- Full `npm test` passed 644/644 (zero failures); log retained as `npm-test.log` in the attempt directory. Subsequent observer-only changes were rechecked with the same three focused tests.
- Swift passive helper compiled and executed against its own PID, no window activation and no AX permission request.
- Physical/native live launch, physical Return behavior and live teardown remain **NOT_RUN**: parent alone arms after siblings finish. Do not claim packaged live observer readiness from the component tests.
