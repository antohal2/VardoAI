# B034 / QA-40 installed-copy acceptance

The harness does **not** package, sign, patch, seed a Store, import source runtime into the app, or fall back to checkout/Node execution. It accepts the unchanged B038 candidate ASAR `394dbc228f9c39654574f24a9950d328cebd3227481c00de4160c5dde2feab5e` and installs a byte-preserving `ditto` copy outside the checkout under a new `~/VardoAI-B034-*` directory. Every attempt is preserved.

## Execute

From the repository, using the controller's existing Playwright dependency:

```sh
node tests/b034-local-install.mjs \
  /Users/apetrenko/dev/VardoAI/dist/b038-focus-return/build-final/VardoAI-darwin-arm64/VardoAI.app live
```

The app receives an explicit OS-only PATH and permitted scratch TMPDIR; its cwd is a new unrelated empty directory. The controlling Node/Playwright dependency belongs to the acceptance harness, **not** to the installed application. The installed main process, actual open SQLite path and actual module utility-child executable/cwd are captured.

The live mode discovers the non-embedding model from local LM Studio `http://127.0.0.1:1234/v1/models`; all app fetches are forwarded unchanged and recorded, and other origins are refused. Project, local connection, dialog, source, post-build module installation and module selection are driven through visible renderer controls. Directory picker and exact native-consent answers are injected and clearly labeled synthetic. This is not manual physical GUI/native-button acceptance. All content is synthetic; no credentials are used.

The already accepted local package `dist/b050-rvz5sb/fixture` is copied **after** host packaging. Its pinned revision is `fc00191c2fff206ae6790d54248f3238df0fb8248cd52ad2b8fb55b2a87ff67f`. Install review, disabled installation, activation and exact action consent remain separate transitions.

The scenario submits one task, quits, restarts the **same installed executable/profile**, observes an idle interval, opens the first saved artifact, explicitly reactivates the session-scoped module and explicitly submits a distinct second task. Read-only SQLite snapshots distinguish idle restart from the later artifact-viewer read Run. Module activation intentionally resets on restart; installed bytes/identity persist. Do not describe this as automatic activation persistence.

A live failure must remain preserved. A separate continuity-only fixture attempt can be run by replacing `live` with `fixture`; it creates a fresh install/profile and labels deterministic model responses **NOT live inference**. Never use fixture results to upgrade a failed live outcome. Neither mode publishes anything.

## Primary evidence and offline checks

The launcher prints its durable `PRIMARY/report.json`. Primary evidence includes two Playwright traces, screenshots/AX snapshots, untouched exact request/response strings, native-preview records, worker output/process observations, artifact bytes, and independent SQLite snapshots. `dist/b034-local-install/` contains copy-ready handoff pointers, not the only copy of evidence.

```sh
python3 tests/b034-local-install-verify.py /absolute/PRIMARY/report.json
python3 tests/b034-local-install-verifier-check.py /absolute/PRIMARY/report.json
node tests/b034-package-identity.mjs /absolute/Applications/VardoAI.app bfd2641 /absolute/PRIMARY/package-identity.json
```

The Python verifier is stdlib-only, provider-free and does not construct the product Store. It independently joins actual provider call ID → Core module action/digest → operation/success receipt → worker result → next request's tool-result bytes → terminal model answer → creation receipt → current artifact hash/inode. It validates dialog/connection/model/origin binding, whole idle-restart row equality, two explicit model Runs plus the separately audited artifact-viewer Run, archive/executable/module identity, trace integrity, screenshots and actual bundled child-runtime path. The mutation check requires ten independently altered evidence cases to be rejected. The identity checker compares all 85 archived runtime source/assets and native build source hashes against the recorded Git tree, and hashes physical SDK/modules/native helpers. It does not rebuild or contact a provider.

A preserved initial live attempt may have narrower instrumentation than the final verifier contract. Do not edit that old report to make it fit the new contract: keep it historical and use the explicitly identified final attempt with its own complete snapshots and signature capture.

## Scope

These checks establish local clean installation/onboarding, a local independent-module tool loop, explicit continued work after restart and no automatic replay in the observed idle interval. They do not prove OS sandboxing (the utility child actually reports `--service-sandbox-type=none`), Developer ID/notarization, GitHub publication, subscription Codex compatibility, updater/rollback, another account/machine, physical Return, sleep/login, full QA-39 or overall MVP readiness.
