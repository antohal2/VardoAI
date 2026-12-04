# B038 — scoped interactive source-read cancel mitigation (2026-12-04)

## Физическая проверка после автоматической диагностики

Ручной PASS на исправленной сборке `7ac2285`, `dist/b038-return-only/attempt-0F2E2t/`. Пользователь: «Было выделено Отклонить, нажал return, диалог сразу закрылся». Run `f8bf8481-c6c8-49b5-bc4a-00b9912aa8f4`: вызов нативного API 2026-12-04 19:30:18.986 UTC, ответ 19:30:21.607 UTC, `response=0`, без abort. Родитель — активное главное окно №1. Видимая карточка «Действие не разрешено», финальная SQLite: «Отклонено» / `APPROVAL_DENIED`; защищённые открытия/helper/POST — 0/0/0. После закрытия в активном главном окне `BODY` без id, не поле ввода. Первичные данные: `user-report.json`, `native-observer.json`, `post-close-settled-elements.json`, `core-final.sqlite`. Старый `attempt-yThWLs` остаётся отказом мышью. B034 открыта; B038 IN_PROGRESS, полный QA-39 не принят.

## Verdict and scope (before physical check)

- **Панель:** the previously accepted panel scenario is unchanged; no human route was replayed.
- **Отказ клавиатурой:** **PASS for process-local synthetic native Return on the final package, main and compact panel; physical Return remains NOT_RUN.** The old package was reproduced RED before the production edit. This does not identify the physical key or cause of the historical mouse-completed attempt.
- **Возврат фокуса:** no focus patch, shim or restoration claim. This remains separate from the native key-equivalent mitigation.

Only `desktop/main.cjs`'s interactive callback whose message is **«Прочитать файл для AI?»** changes its native button configuration (`files_read` and `files_extract_document`). It now presents:

```js
buttons: ['Отклонить', 'Разрешить один раз', 'Отмена']
defaultId: 0
cancelId: 2
```

The existing strict `a.response === 1 && !ac.signal.aborted` remains unchanged. Denial remains index 0 and the native Return default; allow-once remains explicit numeric index 1; Escape/abort go to the separately labeled safe cancel index 2. Unrelated write/proposal/tool/permission dialogs are unchanged. Core queue, policy, cancellation and real 30-second approval timeout are byte-identical to the old archive. No blanket dialog rewrite, Electron upgrade, focus workaround, OS change, Accessibility permission, live model, personal profile or real document was used. `IDEA.md` and the return-only/manual harness were not edited or armed.

B038 overall remains **IN_PROGRESS** with its independent B034/physical gates; this is not full QA-39 acceptance.

## Exact final package for parent preparation

```text
/Users/apetrenko/dev/VardoAI/dist/b038-safe-cancel/build-final/VardoAI-darwin-arm64/VardoAI.app
```

Archive SHA-256:

```text
f2a31e83b15da884306f9dc26313cd9351e68ce43a067f931ba97ff9f2199c42
```

Standard `npm run package -- --out /Users/apetrenko/dev/VardoAI/dist/b038-safe-cancel/build-final` completed, including the packaged import-closure checker. `codesign --verify --deep --strict` passed after build and again after all acceptance runs; signature is local ad-hoc, not notarization. Both packages' ASAR hashes stayed unchanged during their native tests. Final archived `desktop/main.cjs` SHA-256 is `07097218e3a72e7aa2ed564b80ecc4bb86979b300358b35b62b8fdf05572eb79`; archived runtime hashes match the final checkout. Evidence: `dist/b038-safe-cancel/build.log` and `runtime-and-effects.json`.

The old archive is the unchanged accepted `dist/b038-panel-priority/build-final-2/VardoAI-darwin-arm64/VardoAI.app`, SHA-256 `1be427af4332f68d58d7fbf5c19c51d4f46f753239f54fa9c240f21a12a21138`. Electron is 45.6.0; host macOS is 27.2.1 / 26B131 / arm64.

## RED → GREEN native execution

The new harness launches the actual signed packaged executable, using its own extracted Store to seed isolated synthetic profiles under Hermes scratch. It observes the original native `showMessageBox` and returned answer without substituting consent. The retained diagnostic N-API probe sends process-local synthetic NSEvents through NSApp's existing key window; it does not focus/select a different window, use CGEvent/Accessibility, or intercept physical keys. The explicit-allow control performs the native index-1 NSButton action, labeled synthetic; the close fault calls native `endSheet(..., NSModalResponseCancel)`, not a physical close gesture. Abort uses public `window.vardo.cancel()`. Timeout waits for the unchanged real Core deadline. GET model discovery is answered in-process; any POST is recorded and rejected before network.

- **RED**, before production editing: old native denial has Escape rather than Return as its key equivalent. Synthetic Return leaves the sheet open; separately timestamped Escape cleanup returns 0. Both main and panel have zero protected opens/helper dispatches/provider POSTs.
- **GREEN**: denial has native `keyEquivalent=Return`, `defaultButtonCell=true`; index 2 has Escape. Native Return immediately returns 0 and Core records `Отклонено`. Independent Escape returns 2, never 1. Both native parent paths were exercised.
- **Allow once, old and new**: explicitly selecting native button 1 produces exactly one `approved_once`, one successful protected read and its durable receipt. The existing independent final-freshness read asks again. The harness separately denies that second ask (old response 0; new response 2), proving the first approval did not become a lasting grant. These Runs end `Отклонено` intentionally, with one authorized protected open each and **zero provider POSTs**. They are not end-to-end inference-success claims.
- **Negative final routes**, main and panel: Return, separate Escape, native close fault, public abort, and real timeout each produce **zero approved_once, protected source opens, helper dispatches, context-bearing POSTs and successful/dispatched read receipts**. Policy readback equals its original exact-resource `files_read=ask` rule in every case. Abort is `Остановлено`; timeout is `Ошибка` with `APPROVAL_TIMEOUT`, not misclassified as keyboard denial.

### Primary artifacts and independent verifier

```text
dist/b038-safe-cancel/red-wYAG4X/report.json
  SHA-256 5f6f45b8e7073b184e0ec7dc00ec46a5697481e103f35e8f76b0e26ae375383d
  offline-verification.json: PASS_RED_COLLISION_REPRODUCED (4 cases)
dist/b038-safe-cancel/green-ZVpJce/report.json
  SHA-256 fb0b5faef46f9db02b0ea01ce6ac9e24fc7e46b087380bd069a7f87fc059b14b
  offline-verification.json: PASS_GREEN_NATIVE_SYNTHETIC (12 cases)
  verifier-mutation-checks.json: rejected 10/10 corruptions
```

These directories retain native-probe source/binary, exercised harness sources and SHA-256 identities, captured native snapshots/options/parent/response/timestamps, and independent SQLite snapshots with Run/event rows. The offline verifier reopens those SQLite files read-only, compares exact captured rows and hashes, binds receipts to their Run/invocation, checks terminal outcomes and effect counters, and checks current package/executable/runtime identities. Mutation checks reject false physical acceptance, missing cases, Escape granting, unsafe cancel ID, failed Return dismissal, hidden protected reads, forged durable grants, lost Return key equivalent, wrong parent, and a close response relabeled consent.

### Final GREEN Run IDs

| Path | Main Run | Compact-panel Run |
|---|---|---|
| Return → 0, denied | `32390ca3-0425-4e5f-b82e-7b539dd6e677` | `24973330-64cc-45d6-9c6c-2fec17d88716` |
| Escape → 2, denied | `6377b597-da79-48a6-9e6d-8ae5c755409c` | `72777f46-6b88-4886-bd07-b1a02f3afd6a` |
| Explicit allow once → 1; second ask separately denied | `710bc6bd-ad34-420f-b123-4c71a5c43432` | `d671d6be-b610-458d-bd52-0165f4f39489` |
| Native close fault → 0, denied | `aeeda6d3-f01f-42e2-9ece-d95600ccd4ab` | `f8484090-30d1-48b1-b4f2-4236ad546cbc` |
| Public cancel → abort, no grant | `32a5c693-3082-4c6e-81c6-3c91d1ff6455` | `2f304fb6-14a2-446b-bfc0-b77008fb991f` |
| Real approval timeout, no grant | `39753951-0cce-4db7-b23e-5c6841942650` | `635a52cc-f94b-4d6b-8d5d-1c84c313fe33` |

Old RED Return Run IDs are `10fc7985-ede2-4932-8a9e-11c4e9f0a03a` and `1445fdb0-6b93-41d1-b62d-e7a572af0591`. Old explicit-allow control IDs are included in its offline verification artifact.

## Regression and preserved failures

- Test-first `tests/source-read-consent.test.mjs`: **RED 2 failed / 14 passed** for the missing distinct cancel button, then **GREEN 16/16**. It executes the actual app callback in an isolated VM and checks the exact read options, unchanged unrelated-write options, strict numeric response 1 only, negative/unexpected response values, abort-before/after approval and native rejection.
- Fresh final full `npm test`: **660 passed, 0 failed, 0 skipped**, up from the previous 644 by these 16 tests. `dist/b038-safe-cancel/npm-test-final.log`; `unit-red.log`, `unit-green-final.log`; production syntax check passed.
- **Unmodified legacy shell smoke is NOT PASS on the final package.** Three preserved attempts (`smoke.log`, `smoke-final-retry.log`, `smoke-final-3.log`) stop at the existing immediate `#swap.isVisible() === false` assertion, before any consent. The same unchanged smoke passed on the old package (`smoke-baseline.log`). A separately labeled diagnostic copy explicitly selecting main and waiting 500 ms passes the full shell/panel/SQLite/restart checks on the final package (`desktop-smoke-main-diagnostic.mjs`, `smoke-main-diagnostic.log`). No production UI or original smoke assertion was changed, and this diagnostic success does not relabel the original smoke as green. The startup/visibility discrepancy remains an open harness/UI measurement limitation, not a proven consent regression. Old/final archived desktop files differ only in `desktop/main.cjs`; archived renderer JS/HTML/styles are identical.
- First new RED run `red-hJwvus` hit concurrent SQLite readback locking after its native action; preserved and corrected with a bounded 5-second read-only busy timeout.
- First new GREEN `green-LxfatL` assumed a single allowed source read completed the whole preflight. It reached the existing second independent source-read ask instead. Preserved; the final control explicitly observes and separately denies that second ask without weakening Core policy. Other intermediate reports remain historical, not the final claim.
- A sheet can disappear before its native promise returns. The final harness waits separately for terminal Core state **and** native `atReturn`; final timeout responses are captured as 2, not inferred from sheet disappearance or timeout.

## Reproduction and remaining gate

```sh
TMPDIR=/Users/apetrenko/.hermes/cache/scratch node tests/b038-safe-cancel-native.mjs \
  dist/b038-panel-priority/build-final-2/VardoAI-darwin-arm64/VardoAI.app red
TMPDIR=/Users/apetrenko/.hermes/cache/scratch node tests/b038-safe-cancel-native.mjs \
  dist/b038-safe-cancel/build-final/VardoAI-darwin-arm64/VardoAI.app green
node tests/b038-safe-cancel-verify.mjs dist/b038-safe-cancel/red-wYAG4X/report.json
node tests/b038-safe-cancel-verify.mjs dist/b038-safe-cancel/green-ZVpJce/report.json
node tests/b038-safe-cancel-verifier-check.mjs dist/b038-safe-cancel/green-ZVpJce/report.json
```

This completes the scoped app-level mitigation and automated native safety proof. No physical session was launched or human action requested. The parent can prepare/arm its already-owned return-only observer against the exact final `.app` above; physical Return and visible user confirmation remain a separate future gate. Tab/Space, physical window-close, live inference, focus restoration and full QA-39 are not claimed here.
