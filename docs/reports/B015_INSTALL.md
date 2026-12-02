# B015 — Safe staged module installation

Observed on the target Mac, **December 2, 2026**. Scope: bounded B015 installer DoD; not complete extension UI/activation or overall M2/M0 acceptance. No commits. Backlog and M0 are left to the parent agent.

## Outcome

**Implemented and exercised:** local-folder staging/copy, public GitHub immutable-commit staging, manifest/schema/API/entry/path/size validation, exact review/trust binding, version-addressed managed copies, persisted provenance/hash/version, install-disabled product UI, and revision leases across update. Installation never imports or executes package code, runs hooks, invokes npm/git/build tools, or installs dependencies. No execution/permission grant was added.

The full test suite passed **145/145**, including **25 B015 tests/subtests**. A freshly built/ad-hoc-signed `.app` passed **6 packaged acceptance cases**. Real public GitHub transport was exercised read-only with a README-only commit and correctly rejected for missing manifest; **successful GitHub module installation is an injected HTTP fixture, not a live third-party module install**.

## Implemented boundaries

- `sdk/install.mjs`: Core-only `ModuleInstaller`. Local source is copied into private `staging/<review UUID>`; source edits do not affect that copy. Managed `packages/<SHA-256 revision>` is never overwritten by the updater. GitHub only accepts `{owner,repo,commit}` with a full lowercase 40-hex commit; fixed HTTPS GitHub Git commit/tree/blob GET endpoints, no credentials, arbitrary URLs, redirects, archive extraction, checkout, submodule or LFS resolution. Total GitHub request deadline: 60 seconds.
- Validate before review and again before commit/acquire. Existing SDK validates exact manifest keys, API compatibility, node-worker entry and inline closed schemas. Installer checks regular files/directories, manifest/entry existence, source/managed overlap, paths and budgets. Blob identity/size/base64 and Git SHA-1 are verified; SDK package SHA-256 and raw manifest SHA-256 identify installed bytes. Hash is not author authentication or a safety assessment.
- Bounds: **1000 entries including directories**, **16 MiB total**, **4 MiB/file**, depth **16**, ASCII relative paths up to **512 bytes**. Reject symlinks, special files, traversal/absolute/backslash/empty segments, case-fold collisions, leading/trailing spaces, trailing dots, `.git` and `node_modules`. Local hardlinks are copied as independent bytes, not retained as links. GitHub tree metadata must be complete/non-truncated, have exact parent directory records and only regular-file/directory modes. Response bodies are byte-bounded before JSON parsing; blob response bounds track advertised file size.
- Reject nonempty `package.json` scripts or dependency maps with `BUILD_REQUIRED`. Ready bundles only; any preparation/build is a separate task, not an installer side effect. Existing SDK optional UI/settings/schema-file fields remain unsupported and fail closed.
- Review is an opaque in-memory ID plus exact package revision, expires after 15 minutes, at most 8 pending reviews per manager. `trust:true` is accepted only from privileged Core, not package metadata or the renderer. Invalid/replayed/declined/tampered reviews do not install. Registry stores installation UUID, manifest/version, revision, manifest hash, origin/local source or GitHub commit/tree, timestamp, trust state and capability epoch; the pointer file is atomically renamed.
- `acquire` returns a branded descriptor and revision-specific lease after explicit Core enablement; release is idempotent. Updates wait while old leases exist; new leases are denied during that wait. Old copied revision remains available to the running worker. Tool/schema/effect/capability changes increment epoch and disable new activation; all external modules reopen disabled after restart. A second pending update is rejected before moving/consuming its reviewed stage, so it remains retryable after release. Old revisions are retained.

## User-visible integration

Both trusted host windows have **«Модули · установка и обновление»**: native local-folder picker, GitHub owner/repository/full-commit fields, install/update buttons, and installed identity/version/hash/manifest hash/origin/date/trust/state. Provenance wraps within the actual 540px compact panel; a failing overflow acceptance check exposed and then verified the CSS fix.

After staging, the **trusted native host review** shows source, identity/version, tools/effects/capabilities, both hashes and size/count. It warns that workers execute as the current OS user, are **not an OS sandbox**, and hashes do not establish author safety. Default/cancel is refusal. Acceptance installs **`installed_disabled`**, without worker activation or tool rights. Renderer IPC cannot supply source paths (local picker only), trust, review IDs, destination or activation flags. Existing sender/main-frame identity checks apply; a foreign renderer failed before staging. No model/module install API or blanket allow rule was introduced.

Screenshot of the actual packaged compact UI: `B015_INSTALL.png`. Native answers in the automated proof were **synthetic**, not human trust decisions; captured dialog contents are recorded in the JSON evidence.

## Verification and reproduction

From `/Users/apetrenko/dev/VardoAI`:

```sh
TMPDIR="$HOME/.hermes/cache/scratch" npm test
npm run package
node tests/install-packaged.mjs
node tests/install-github-live.mjs    # optional real public network read-only negative
codesign --verify --deep --strict dist/VardoAI-darwin-arm64/VardoAI.app
git diff --check
```

| Check | Observed result / evidence |
|---|---|
| Complete repository test command | **PASS — 145 tests, 0 failures/skips**, exact output `B015_TEST_LOG.txt` |
| B015 test file | **PASS — 25 tests/subtests**, included in full run |
| Packaging and ad-hoc signature verification | **PASS**, Electron 45.6.0 darwin-arm64 `.app`; no Developer ID/notarization claim |
| Packaged UI/IPC/storage + benign local lifecycle | **PASS — 6 cases**, `B015_PACKAGED_EVIDENCE.json` |
| Current ASAR implementation/UI hashes equal working-tree files | **PASS**, recorded in packaged evidence |
| Real public GitHub immutable transport | **PASS_READ_ONLY_NEGATIVE**, 3 HTTP 200 GETs; `B015_GITHUB_EVIDENCE.json` |
| Whitespace/diff check | **PASS** |

### Negative controls

Tests cover no/wrong trust and revision, review replay/discard, staged/managed tampering, source mutation after staging, disabled activation, restart disablement, missing/escaping entry, incompatible Core API, hooks/dependencies/node_modules, symlinks (including selected root), invalid/backslash paths, source/storage overlap and aliased overlap, directory depth/count and individual/aggregate byte limits, mutable/short/uppercase/malformed commit refs, payload authority injection, foreign renderer, case aliases, truncated tree, missing parent metadata, submodule/symlink Git modes, corrupt blob, commit identity mismatch, denied HTTP, redirects and oversized response bodies. Changed capability declarations bump epoch/disable; update waits for the lease and a subsequent version is only acquired after release. No arbitrary fetched code is executed.

Initial red evidence: the new unit tests failed because `sdk/install.mjs` did not exist; packaged UI test failed because the old `.app` had no installer. Later regression tests failed on consumed staging during a second pending update and missing GitHub parent metadata, then passed after fixes. A static local case-collision fixture was invalid on the case-insensitive Mac (it overwrote rather than creating two names), so the real collision control uses injected GitHub tree metadata. Harness-only dynamic `import` inside Playwright evaluation was unsupported; Node `createRequire` loads the actual packaged ESM instead. Final runs have no failures.

### What the packaged proof actually exercises

1. Declined native-review answer leaves zero installed modules.
2. Real renderer button → native-picker boundary → staging → native-review boundary → managed disabled install; installed state is visible in actual UI.
3. GitHub payload with forged approval/extra field cannot authorize installation.
4. A separate foreign window using the real preload cannot call installer IPC.
5. A **distinct scratch-owned Core manager**, using the actual packaged SDK and Electron utility transport, installs and runs only the generated benign local echo fixture. During update, the current pointer stays on r1 and pending points to r2; the old invocation returns `old-v1`, then after worker shutdown/release the new worker returns `new-v2`. Real worker PIDs are recorded. This is not a user-facing external-module activation route or external-write/permission proof.
6. Production-installed local revision/trust/origin survives `.app` restart and remains disabled.

The fixture's old revision is `1c4aa8d7e6dfc8825a1ffefbe98847ad8522a7696272a636ba81e67a9f89a99e`; new revision is `4e575c4e90247abf390152bc40ddd4c7ab94b11899a50610b11e003d36a08139`. The packaged evidence binds current implementation/UI hashes; no host rebuild is used between installing the fixture and updating it.

### Live GitHub result — deliberately not promoted to install success

Read-only public repository `octocat/Hello-World`, commit **`7fd1a60b01f91b314f59955a4e4d4e80d8edf11d`**, tree `b4eecafa9be2f2006ce1b709d6857b07069b4608`: downloaded one 13-byte `README`, Git blob `980a0d5f19a64b4b30a87d4206aade58726b60e3`, bytes SHA-256 `03ba204e50d126e4674c005e04d82e84c21366780af1f43bd54a37816b6ab340`. Installer blob validation succeeded; absent `vardo.module.json` yielded **ENOENT**, empty registry and cleaned staging. No review/activation/execution, repository mutation, publishing or third-party hooks. A compatible real public Vardo package was not installed or executed. The successful GitHub prepared-package path is explicitly an **injected HTTP fixture** whose fetched worker text would throw if imported, but is never imported.

## Files

- Created: `sdk/install.mjs`; `tests/module-install.test.mjs`; `tests/install-packaged.mjs`; `tests/install-github-live.mjs`; this report; `B015_TEST_LOG.txt`; `B015_PACKAGED_EVIDENCE.json`; `B015_GITHUB_EVIDENCE.json`; `B015_INSTALL.png`.
- Modified: `desktop/main.cjs`, `desktop/preload.cjs`, `desktop/index.html`, `desktop/ui.js`, `desktop/ui.css`, `scripts/package.mjs`, `sdk/README.md`, `README.md`, `docs/04_EXTENSIONS.md`.
- Rebuilt ignored `dist/VardoAI-darwin-arm64/VardoAI.app`. Existing unrelated `IDEA.md` preserved. No backlog/M0 edits, commits, publication, real user/Hermes profile changes, or permission grants. Acceptance application profiles/resources are synthetic scratch directories.

## Remaining gates and limits

- **NOT_DONE:** product-facing activation/dynamic external tool catalogue, project bindings/settings, optional module renderer/resources/CSP/foreign-project UI (B016), uninstall/data choice/GC, migration of Files/Terminal onto SDK. Do not mark the overall independently installed tool+screen QA or all M2 complete from B015.
- **FIXTURE_ONLY:** successful GitHub prepared-module installation; **LIVE_NEGATIVE_ONLY:** real public transport. No publisher/authorship/signature verification, GitHub auth/private repos, release archives, package subdirectory selection, dependency resolver/build, LFS/submodules or automatic update polling.
- **Not OS isolation or OS immutability.** Core-owned copied storage plus rechecks are not a defense against a same-user OS attacker or arbitrary installed worker. A worker retains ambient Node/OS privileges; no static import/dependency confinement is claimed. Checks do not eliminate filesystem races between recheck and use. Trust in executable code is distinct from Broker-mediated permissions.
- Lease owners must retain references until the worker/run stops; B015 does not add a generalized product scheduler, proactive cancellation of external calls, update cancellation or removal lifecycle. The synthetic lifecycle deliberately invokes only its benign read tool through the SDK; no blanket grant is used. General tools still need exact-action Broker authorization and final epoch/version/resource checks.
- Single manager/process owns a storage directory; no multi-process writer lock. Atomic rename is not fsync/power-loss durability. Abandoned staging and old/orphan revisions are never scanned for activation but are retained; per-package limits do not establish a global disk quota or garbage collector. Storage-failure recovery/unknown-outcome reconciliation is not newly proven here.
- Native review answers are injected in automated acceptance; a real human trust decision is **NOT_RUN**. Screenshot proves actual renderer layout, not human acceptance. No fetched third-party worker execution is part of install or tests.
- Existing Codex/M0 and earlier task blockers are unchanged; parent owns their status. No broad execution permission or fallback provider change was made.
