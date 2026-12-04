# B038 — native-dialog diagnosis (nonhuman only, 2026-12-04)

> Historical diagnosis retained unchanged below. The subsequently authorized, narrowly scoped app-level mitigation and separate final package are recorded in [B038_SOURCE_READ_CANCEL_MITIGATION.md](B038_SOURCE_READ_CANCEL_MITIGATION.md). Its native synthetic Return proof does not close the physical-key gate or reassign a cause to the old human attempt.

## Three separate conclusions

- **Панель:** this lane does not change the accepted panel verdict or replay its human route. Main and compact-panel native-parent paths both passed the diagnostic attachment/focus checks. The panel acceptance record remains independently owned.
- **Отказ клавиатурой:** physical Return acceptance is **NOT_RUN** here. A current, reproducible **Electron 45.6.0 macOS key-equivalent collision** is established for VardoAI's `defaultId:0, cancelId:0` configuration, including a minimum Electron app. Synthetic Return did not dismiss 20 such dialogs; separately recorded synthetic Escape then returned denial. Neither a VardoAI-specific focus/parent defect nor observer-induced foregrounding was reproduced. No production patch or replacement `.app` was made.
- **Возврат фокуса:** independently measured after dismissal: keyboard submission retained `#prompt`; clicking the Send button, which becomes disabled, left `document.activeElement.id === ''`. Both outcomes also occurred in the minimum app. This is separate from native-key delivery, and is not a cause assigned to the historical attempt.

## Scope and immutable baseline

Repository: `/Users/apetrenko/dev/VardoAI`.

Unchanged package:

```text
dist/b038-panel-priority/build-final-2/VardoAI-darwin-arm64/VardoAI.app
```

Its archive SHA-256 before/after the final comparison was identical:

```text
1be427af4332f68d58d7fbf5c19c51d4f46f753239f54fa9c240f21a12a21138
```

`codesign --verify --deep --strict` passed. Actual `process.versions.electron` was **45.6.0** in all 22 launches; both programs ran on **macOS 27.2.1 / 26B131 / arm64**. The minimum app uses the installed same-version Electron runtime, not a second VardoAI production build. Its entire source is retained under the evidence directory.

No human action was requested or armed. No keyboard settings, Accessibility access, CGEvent posting, global key interception, live model request, user profile, real document, `IDEA.md`, historical evidence, or production source was changed. The native addon is diagnostic-only and loaded into these isolated test processes; it is not installed into the baseline package. Product startup's existing shortcut registration remains product behavior; the diagnostic adds no global shortcut or monitor.

## Historical starting point — unchanged, not reinterpreted

`dist/b038-manual-key/attempt-yThWLs/` remains the historical record: the user saw a highlighted button, attempted an unspecified physical key, then used the mouse. Native response 0 arrived after **16.360 s**, before timeout; Core showed **Отклонено**, with protected opens/helper/POST **0/0/0**. The concrete physical key is unknown. The closed document had focus with an empty active-element ID. The present controlled reproduction does **not** establish which key was pressed then, whether it reached that dialog, or why that historical attempt behaved as it did.

## Command → parent → native dialog → Core

The packaged source was compared with the checkout before analysis; `desktop/main.cjs`, `desktop/ui.js`, `desktop/run-queue.mjs` and `core/queue.mjs` were byte-identical (see `runtime-source-identity.json`).

1. `desktop/ui.js:169,179`: the Send handler flushes the shared draft, sets `submitting`, disables Send through `enable()`, and invokes `v.send` with the selected dialog binding. Meta+Return invokes that same handler; it is not a native-alert key binding.
2. `desktop/main.cjs:14,247–308`: sender/main-frame validation, draft submission and trusted dialog routing precede run creation and queue entry. The read-approval callback at line 304 obtains **`BrowserWindow.fromWebContents(e.sender)`**, not a hardcoded main window. The actual recorded parent was main ID 1 for main sends and panel ID 2 for panel sends.
3. Native read options are exactly `buttons:['Отклонить','Разрешить один раз']`, **`defaultId:0`, `cancelId:0`**. Only response 1 while the run is not aborted becomes consent; response 0 records `denied`.
4. `desktop/run-queue.mjs:22`: approval pauses the queue execution slot, relays cancellation into a new native-dialog AbortSignal, and aborts that signal in `finally`. There is no focus/show operation in this wrapper.
5. `core/queue.mjs:6,42–50`: the default approval deadline is **30,000 ms**; a Promise race rejects with `APPROVAL_TIMEOUT`. The host's `finally` aborts the native dialog; a late native response 0 does not turn a timed-out run into a successful keyboard refusal. Resource leases remain bounded and the execution slot is re-entered only after a timely answer.
6. `show()` at `desktop/main.cjs:12` calls `show`, `focus`, and sends `v:composer-focus`; explicit main/panel, tray, activation and shortcut routes call it. Renderer `v.onComposerFocus` focuses the prompt. These are navigation/opening paths; the focused send/read-consent path itself does not call `show()` during the open dialog. In the actual matrix no window-focus event occurred between sheet-open and post-Return observation.
7. Refresh/draw does not ordinarily focus the composer. The explicit `backgroundOpen` destination can focus its request on first navigation (`desktop/ui.js:166`); the fresh single-read profiles have no such background navigation. No inherited background fixture was used.

## Observer inspection and one-variable comparison

The historical `tests/b038-manual-key.mjs` observer calls the original native method once and logs timestamps/options/response. Its native wrapper, helper/open/fetch counters and prompt-only DOM event recording do not call `show`, `focus`, `bringToFront`, or renderer focus. Its explicit `vardo.main()` and prompt fill/focus are setup operations before Send; outcome screenshots/readback happen after a terminal result. Inspection establishes what this observer code does, not historical OS focus at an unrecorded instant.

The new comparison toggles the passive `showMessageBox` observation wrapper off/on, keeping the process-local native snapshot probe, instrumentation, network guard, synthetic input mechanism and setup common to both. “Observer off” therefore means **native-method wrapper off**, not absence of all measurement. The on variant adds read-only native before/after snapshots beyond the old logging wrapper; it neither changes options nor fabricates an answer. The full future physical harness belongs to the separate lane and was not armed or tested here.

## Executed comparison and positive control

Primary evidence:

```text
dist/b038-native-focus-pehJ5n/report.json
dist/b038-native-focus-pehJ5n/offline-verification.json
dist/b038-native-focus-pehJ5n/verifier-mutation-checks.json
```

Report SHA-256:

```text
a74f4c518e51d67aa618fb494c1f035587c162e88dad4b5361d5c1dd10e62323
```

| Matrix | Cases | Direct result |
|---|---:|---|
| VardoAI/minimum × main/panel × native-method observer off/on × two repetitions; keyboard Send | 16 | Correct key native sheet; synthetic Return leaves it open; separately logged synthetic Escape returns 0 |
| VardoAI/minimum × main/panel; click Send, observer on | 4 | Same Return/Escape result; post-close document focused but active ID empty |
| Minimum only, main/panel; **only `cancelId` changes 0→1** | 2 | Synthetic Return closes immediately, response 0; no Escape cleanup |

The minimum app matches native parent construction (main 1000×820, compact 540×650, compact `alwaysOnTop:true`, hidden until shown), sandbox/context-isolation flags, sender-selected parent, message, button order and default. It reuses the captured VardoAI option bytes including detail; the last control changes only `cancelId`. It has no VardoAI queue, project refresh, tray or run machinery.

All 20 collision-configuration cases had the native **`_NSAlertPanel` as NSApp's key window**, app active, and that sheet attached to the correct `ElectronNSWindow` (normal level 0 / compact level 3). The first responder was the **alert panel, not either button**. In the same observations renderer `document.hasFocus()` could still be true: DOM focus alone cannot establish native key ownership.

The actual denial NSButton had:

```text
tag=0; keyEquivalent=ESC; highlighted=true;
firstResponder=false; defaultButtonCell=false
```

The allow button had no key equivalent. In the two positive controls the denial button instead had `keyEquivalent=Return` and `defaultButtonCell=true`; the exact same synthetic key mechanism then closed the dialog. Thus the negative Return results are not merely an unvalidated injector that cannot activate any native dialog.

**Important:** `cancelId:1` is an intentionally unsafe-for-production diagnostic control: it would make Escape select permission rather than denial. It was used only in the minimum synthetic app and is **not a proposed production fix**. Neither returned index nor button color is used to infer a physical key.

The addon constructs key-down/key-up NSEvents and sends them through this process's `NSApplication.sendEvent` to its already-current key window. It does not choose/focus a sheet, invoke NSButton `performClick`, return a substituted response, monitor keyboard input, or access Accessibility. These are **synthetic process-local events**, not physical, HID, OS-user-input, Tab, or Space coverage. Return and Escape each have distinct timestamps in each case.

### Established mechanism in pinned Electron source

Retained primary source: `dist/b038-native-focus-pehJ5n/electron-v45.6.0-message_box_mac.mm`.

Origin:

```text
https://raw.githubusercontent.com/electron/electron/v45.6.0/shell/browser/ui/message_box_mac.mm
```

`CreateNSAlert` first assigns Return to `default_id`. It then assigns Escape to `cancel_id`, overwriting the **same button's** single key-equivalent property when IDs coincide. It separately calls `highlight:YES` when both IDs coincide. This precisely matches the observed native button properties, including a highlighted denial without a Return equivalent or button first-responder status. Changing just the cancel target restores the denial's Return equivalent and actual synthetic Return dismissal.

This explains the **present controlled reproduction**, independent of VardoAI focus, main versus panel, and the passive wrapper. It is not proof of the old physical attempt's cause. No application-specific production defect was established that warrants a focus workaround, setting change, permission weakening or invasive native shim. Fixing upstream or changing the product's native-dialog design requires a separately reviewed safe strategy; no such behavior change is smuggled into this diagnostic task.

## Independent safety and focus readback

Ten VardoAI Runs were independently reopened from saved SQLite snapshots under the evidence directory. All were **Отклонено**, had one `denied`, no `approved_once`, and a `cancelled_before_dispatch` receipt bound to their actual Run. Protected source opens/helper dispatches/provider POSTs total **0/0/0**. They are **synthetic Escape denials**, not Return PASS. GET model discovery is answered by a deterministic in-process fixture; no live provider is used.

After close the key native window was again `ElectronNSWindow`. For all 18 keyboard-submission cases (including the two minimum positive controls), active ID was `prompt`. The four click-submission cases (VardoAI and minimum, both parent kinds) had empty active ID. The minimum reproducer demonstrates the disabled-Send focus behavior separately from sheet delivery. The report does not promise automatic composer restoration and does not treat the absence of that enhancement as proven native-dialog key theft.

## Verification, preserved failures and deliverables

- Final real execution: **22/22 diagnostic cases completed**. This means the expected diagnostic outcomes were verified, **not** that Return worked in the collision configuration.
- Independent offline verification: **PASS_OFFLINE_SYNTHETIC_DIAGNOSIS**, all 22 identities/options/native windows and 10 durable Runs checked; **physicalKeyboard=NOT_RUN**.
- The verifier rejected **9/9** mutations (false physical claim, missing/duplicate case, false Return success, wrong native key window, hidden protected open, changed durable result, wrong native answer and lost positive control).
- Fresh full `npm test`: **644 passed, 0 failed, 0 skipped**; durable log `dist/b038-native-focus-pehJ5n/npm-test.log`. Source syntax checks passed.
- Initial diagnostic assumptions expected Return to close. Two preserved attempts (`dist/b038-native-focus-kTLRcP/`, `dist/b038-native-focus-8tucOz/`) instead reached real `APPROVAL_TIMEOUT`; each now has a separate `synthetic-timeout.sqlite` and `timeout-readback.json`. Their original reports were not rewritten. Those failures prompted the native key-equivalent comparison, not a production patch. Intermediate completed runs remain under `dist/b038-native-focus-P9AWmJ/` and `dist/b038-native-focus-f4xwj7/`.
- Durable minimum-app sources: `dist/b038-native-focus-pehJ5n/minimum-native-app/` (package, main and sandbox preload); native probe binary and exact exercised harness/probe sources are retained alongside it. Scratch profiles are disposable; durable SQLite snapshots do not depend on scratch lifetime.
- New repository files are diagnostic harness, launcher, native probe, offline verifier, verifier-mutation runner and this report. **No production files were changed, so no separate fixed `.app` was built.** The accepted baseline remains the build to hand off.
- No physical harness was armed; no user input requested; no historical cause assigned. B038, B034 and full QA-39 remain governed by their independent acceptance gates.

Reproduce (explicitly synthetic, switches focus only among harness-owned windows):

```sh
TMPDIR=/Users/apetrenko/.hermes/cache/scratch node tests/b038-native-focus-diagnosis.mjs \
  dist/b038-panel-priority/build-final-2/VardoAI-darwin-arm64/VardoAI.app
node tests/b038-native-focus-verify.mjs dist/b038-native-focus-pehJ5n/report.json
node tests/b038-native-focus-verifier-check.mjs dist/b038-native-focus-pehJ5n/report.json
```

The diagnostic compilation requires Xcode clang and Node N-API headers at `/opt/homebrew/include/node`; this local dependency is not a production runtime requirement.
