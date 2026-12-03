# B003 — official-source Rust embedding spike

**Latest authorized derivative attempt — 2026-12-03, actual Mac arm64: identity-only lock verification PASS; baseline library BUILD PASS; host TYPECHECK/BUILD PASS; runtime `FAILED_OR_BLOCKED_RUNTIME` (dyld SIGABRT before main). B003, subscription and product gates remain OPEN.**

The authorized changed-lock experiment and current evidence are documented in the final section, **“Authorized workspace-identity derivative”**. The original source/lock investigation below is preserved as historical evidence; its “uncompiled / NOT_RUN” statements describe that original attempt, not the later successful derivative compilation. No synthetic engine-policy/runtime probe has completed in either attempt.

## Original pristine-lock attempt (historical)

**2026-12-02 UTC / 2026-12-03 UTC+07, actual Mac arm64. Result: `BLOCKED_BASELINE_BUILD`. B003 remains OPEN; no Codex/M0 execution gate is closed.**

The untouched official release cannot pass its original `Cargo.lock --locked` check on the pinned Rust toolchain. Consequently **no Rust host was typechecked, no session was created, no synthetic response server was started, and no handler/cancellation/lifecycle probe ran**. This report distinguishes implemented experiment source, source inspection, driver tests, and actual runtime proof.

## Scope and preservation

Read `B003_REASSESSMENT.md`, ADR-002 and `HERMES_START.md`. This is the separately authorized Rust investigation, not a change to the installed `codex-cli 0.173.0`, its launcher, profile, configuration, authentication, backlog, ADR, or another development lane. No installed Codex executable was invoked. No credential lookup/login/Keychain operation, real provider request, external tool, MCP server, shell/patch tool call, or inference occurred. No commits were made.

All persistent experiment source/scripts and evidence are under `spikes/b003-rust/`; this report is the only documentation file added outside that spike. Existing dirty repository files were preserved. A final read-only hash of the installed managed CLI still matched the reassessment's `c1b28ffe0db1902e6b4e0c8c7df8c028cd0f4509e248ed13e0008bd3923df6f2`; it was not executed. Build source, target, toolchain, dependency cache, HOME and temp files are isolated under:

```text
/Users/apetrenko/.hermes/cache/scratch/b003-rust-c_klyfpf
```

This is filesystem/environment separation, **not a demonstrated OS sandbox**. The intended runtime additionally requires `runtime.sb`; because compilation never succeeded, that profile has **not** been validated and is not accepted isolation evidence. Scratch can be pruned; checked-in text evidence is independent of retaining the scratch directory.

## Pin and provenance actually checked

| Item | Observed value |
|---|---|
| Official repository/tag | `openai/codex`, `rust-v0.173.0` |
| Annotated tag object | `1920a2494b8717bb64337a9b49a3fac4af586109` |
| Peeled commit | `fcff6f6317b59220fa4a928b10c8f75cc706960d` |
| Official fixed-commit archive SHA-256 | `3547775bd9c766d6526bcfb506248b1deadbbde79dc456028825e77c75f80f52` |
| Original `codex-rs/Cargo.lock` SHA-256, before and after | `c21a4090190f1c6f104374338d2d680066c66ef60e8aa5fdad395b441f71274d` |
| Original workspace `Cargo.toml` SHA-256 | `0005dbd2f42129ea448b7cfbcc040b95173f785276043d38aef01d297363169d` |
| Source preservation | All **10,512 original regular files** compared with the verified archive; unchanged after the final failed build |
| Upstream toolchain | `rust-toolchain.toml`: `1.99.1`; actual `rustc 1.99.1 (58cf8f9c3 2026-10-13)`, `aarch64-apple-darwin`, LLVM `23.1.1` |

`git ls-remote` was repeated by the reproduction driver. GitHub's official tag-object API independently identified the same commit; it reports the annotated tag **unsigned**, so this is verified repository/tag resolution, not signature verification. Official raw `Cargo.toml` and `Cargo.lock` at the commit were independently downloaded and matched the archive byte-for-byte. No mutable `main`, alternate release, dependency override, or regenerated lockfile was used.

Rust/Cargo were initially absent from the task PATH and `~/.cargo/bin` was absent. Rust was installed **only in scratch**, with scratch `CARGO_HOME`/`RUSTUP_HOME`, `--no-modify-path`, and the upstream version. The installer reported a HOME/euid-home mismatch but exited 0; the subsequent actual rustc version confirms installation. No shell startup/profile files were edited.

## Actual build results and diagnosis

1. Unmodified upstream baseline: `cargo check --locked -p codex-core --lib`. Initial libgit2 acquisition reached the pinned `rusty_v8` submodules, then logged `SecureTransport error: connection closed via error; class=Net (12)`. That acquisition attempt was stopped; it is **not** reported as a compiler failure or success.
2. Retried through Cargo's Git CLI transport (`CARGO_NET_GIT_FETCH_WITH_CLI=true`), with public remote URLs and revisions unchanged, global/system Git config disabled and interactive prompts disabled. Acquisition advanced past the V8/Chromium submodules. The original-lock baseline then exited **101**. A fresh driver repeat also exited **101** before any host example was added:

```text
error: cannot update the lock file .../codex-rs/Cargo.lock because --locked was passed to prevent this
```

3. Independent diagnostic `cargo metadata --locked --offline --format-version 1`, with resolver logging, also exited **101** with the same lockfile refusal. Thus the final blocker is not merely the earlier transient network acquisition failure, nor an error introduced by the host example.
4. Inspected the actual manifests/lockfile without changing them: the workspace declares version **`0.173.0`**, whereas **all 178 source-less lockfile packages declare `0.0.0`**, including `codex-core`, `codex-extension-api`, `codex-cli` and `core_test_support`. This is a concrete release-manifest/lockfile inconsistency that requires a lockfile change for those workspace package identities. Additional differences, if any, were **not** determined by generating a replacement lockfile.

Cargo's suggestion to remove `--locked` was **not followed**. No workspace version was rewritten to `0.0.0`, no package was substituted, no local dependency fork was built, and no generated lockfile was accepted. This task does not establish that the source is unbuildable under a different, explicitly approved set of constraints; it establishes failure under the requested original-source/original-lock constraint.

Durable proof: `spikes/b003-rust/evidence/{receipt.json,tag.log,rust-version.log,rust-install.log,initial-libgit-build.log,baseline-build.log,resolver-trace.log,version-diagnosis.json}`. The receipt includes exact final command/exit codes, hashes and source-file preservation count. The initial long Git-CLI acquisition log was superseded by the fresh repeat; the retained final refusal and full offline resolver trace are the reproducible failure evidence.

## Implemented host source and precise test status

`spikes/b003-rust/host.rs` is a **parse-checked, uncompiled experiment**, not verified integration. The driver deliberately checks unmodified upstream first and does not add/build/run the example when the baseline fails. The following are assertions in that source, **not observed Codex results**:

| Requested property | Intended experiment / exact limit | Actual status |
|---|---|---|
| Policy before startup | Explicit empty or exact `functions.vardo_inert` policy inserted into `StartThreadOptions.thread_extension_init` before the sole `start_thread_until` call. No `TestCodexBuilder::build` initial unprotected thread. | **NOT_RUN** |
| Empty ceiling | Register inert dynamic candidates, then require zero advertised tools, unsupported-call results and zero callback entries. | **NOT_RUN** |
| One exact Vardo callback | Advertise only exact callback; validate namespace and exact `{}` arguments; return fixed text and increment an in-memory execution counter. No product Core dispatcher is connected. | **NOT_RUN** |
| Native/external dispatch denial | Synthetic valid `update_plan` call and inert dynamic external/prefix/other-namespace calls; assert unsupported-call outputs, zero native plan events and no excluded callback entries, not just absence from advertising. | **NOT_RUN**; native plan-event counter is **not** instrumented native handler-entry coverage |
| Name/namespace matching | Plain/default-`functions` equivalence; reject another namespace, longer prefix name and non-exact callback. | **NOT_RUN** |
| Immutable ceiling | Replace mutable extension data after startup with a wider policy; expect original captured inventory/dispatch ceiling, preserving callback even though the replacement omits it. | **NOT_RUN** |
| Cancellation | Close the host callback gate before `Op::Interrupt`; require failed/cancelled dynamic item, TurnAborted, no callback execution and rejection of the pending action by the host gate. Owner cancellation must remove the live thread. | **NOT_RUN**; arbitrary late replies to the engine are deliberately not submitted/tested |
| Lifecycle fail closed | Proposed narrow host rejects no-policy startup, fork, resume and children before engine dispatch. It does not expose a raw manager API. | **NOT_RUN**; rejection-only design, not proof of working fork/resume/child inheritance |
| Initialization/MCP/hooks/other effects | Empty execution environments, empty extension registry, isolated session, no configured MCP; disable shell snapshots, shell, hooks/plugins, Apps, Collab and Code Mode; require only loopback response paths and no hook/MCP/exec/patch effect events. Mandatory experimental OS profile on runtime launch. | **NOT_RUN**; neither absence of hidden effects nor profile enforcement is demonstrated |

Actual verification successes: **three Python driver tests passed** (clean environment, changed-source rejection, timeout cannot become success), pinned `rustfmt --edition 2024 --check host.rs` exited **0**, and the requested repository-wide `npm run test` exited **0** with **257 passed, 0 failed, 0 cancelled, 0 skipped**. Evidence is recorded in `evidence/{runner-tests.log,rustfmt-check.log,product-tests.log,verification.json}`. Formatting validates parsing, **not Rust types/APIs**. Neither driver tests nor the product Node suite are Codex Rust runtime evidence; the original-lock Rust build remains blocked.

## Source-supported versus unsupported integration paths

These findings concern the pinned source, not a stable/public support guarantee:

- **Rust startup injection exists:** `ext/extension-api/src/tool_policy.rs` explicitly documents `ExtensionDataInit` before startup; `core/src/thread_manager.rs` exposes `StartThreadOptions.thread_extension_init`. `core/src/session/session.rs:1068–1077` captures the policy once into the session. Registry trusted/external registration filters by it (`core/src/tools/registry.rs:581–633`). This remains a candidate pending execution.
- **No-policy startup is not upstream fail-closed:** ordinary session fallback is `ToolPolicy::default()`, with `allowed_tools: None`. The proposed host must reject omission; it cannot rely on upstream defaults.
- **Fork is not assumed to inherit the ceiling:** `fork_options_from_parent` constructs fresh extension init with a reasoning pin, not a copied general policy (`thread_manager.rs:1829–1855`). Fork methods that accept `StartThreadOptions` are possible explicit-reinjection candidates, **unsupported by this spike** until separately exercised.
- **Convenience cold resume is not a verified policy entry point:** `resume_thread_with_history` constructs fresh `StartThreadOptions::new(config)` and exposes no extension-init argument (`thread_manager.rs:1652–1678`). The ToolPolicy API itself says to reapply it on resume. Lower-level startup/history construction is not an implemented/verified resume solution here.
- **Children:** no general `ToolPolicy` propagation was established in the inspected `core/src/agent` sources. This is not an exhaustive impossibility claim. Native/model spawning is excluded by the intended ceiling and disabled Collab; host child creation is unsupported/rejected. Child inheritance is **NOT_RUN**.
- **Initialization is a separate boundary:** filtering tool registration does not itself prohibit extension preparation, startup hooks, catalog discovery or MCP initialization. Empty configuration/registries and the proposed profile are independent precautions, not a consequence of the allowlist. No initialization observation occurred.
- **Installed CLI/app-server:** no new public transport mapping to this Rust policy was established. Nothing here supersedes `B003_REASSESSMENT.md`, proves subscription inference, implements Vardo Core dispatch/receipts, or adopts Rust embedding as the product architecture.

## Reproduction and next gate

```sh
cd /Users/apetrenko/dev/VardoAI
/usr/bin/python3 -B spikes/b003-rust/test_runner.py
/usr/bin/python3 -B spikes/b003-rust/run.py --install-rust --timeout 900
```

The driver creates a fresh scratch directory. `--prepare-only` verifies/downloads source without installing Rust or compiling; `--scratch <existing-b003-rust-directory>` reuses only this experiment's isolated cache. Full options and the preserved attempt path are documented in `spikes/b003-rust/README.md`. Runtime has no unsandboxed fallback, and source/lockfile drift is an error.

**Next prerequisite is an upstream-consistent official source/lock pair, or an explicit separately authorized changed-source/lock experiment. Neither was substituted here.** Until that decision, the requested runtime evidence is unavailable and all related gates remain open. No new login is needed to diagnose this build failure.

### Official pinned references

- Tag object: `https://api.github.com/repos/openai/codex/git/tags/1920a2494b8717bb64337a9b49a3fac4af586109`
- Archive: `https://codeload.github.com/openai/codex/tar.gz/fcff6f6317b59220fa4a928b10c8f75cc706960d`
- Manifest: `https://raw.githubusercontent.com/openai/codex/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/Cargo.toml`
- Original lockfile: `https://raw.githubusercontent.com/openai/codex/fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs/Cargo.lock`
- Source findings above refer to paths in that exact verified archive, not current main.

## Authorized workspace-identity derivative

### Scope, precise transform and mechanical proof

On **2026-12-03**, the user separately authorized an isolated derivative of **the same commit `fcff6f6317b59220fa4a928b10c8f75cc706960d`**, not a new release, dependency refresh or substitution. The existing pinned archive was rehashed, then extracted separately to:

```text
/Users/apetrenko/.hermes/cache/scratch/b003-rust-c_klyfpf/identity-derivative/codex-fcff6f6317b59220fa4a928b10c8f75cc706960d
```

Only **178 source-less workspace package version fields** in the derivative's `codex-rs/Cargo.lock` change, **`0.0.0` → `0.173.0`**, matching all 178 unchanged manifests' inherited workspace version. No manifest was changed. No dependency string was changed. No Cargo unlocked resolution, `cargo update`, replacement revision, patch or dependency override was used. The pristine source tree and lock remain intact. All **10,511 archive regular files plus the one original LICENSE symlink** were read back: pristine source unchanged; derivative original-file differences exactly `codex-rs/Cargo.lock`. The added host example is a new file, not an upstream Rust edit. The historical count of 10,512 included the symlink's dereferenced content.

`identity_derivative.py` parses both locks, requires every nonidentity package field and raw dependency string to compare exactly, resolves each edge to one package identity, and compares the complete graph after mapping only local versions. Actual checks:

| Property | Verified result |
|---|---|
| Total package records | **1,502** |
| Normalized workspace identities | **178** |
| External package records unchanged, including all fields | **1,324** |
| Registry checksums unchanged | **1,310** |
| Git package source/revision entries unchanged | **14** (10 distinct complete source strings) |
| Resolved dependency edges unchanged | **7,723**, including **6,448** edges targeting external packages |
| Exact diff | **178 removed `version = "0.0.0"` lines, 178 added `version = "0.173.0"` lines; no other changes** |

Hashes are SHA-256:

| Artifact | Hash |
|---|---|
| Pristine lock | `c21a4090190f1c6f104374338d2d680066c66ef60e8aa5fdad395b441f71274d` |
| Identity-normalized lock | `46d493554856d63a6f1b9bd434165a4e458669c510dbcebda7d5c5a2fdb27318` |
| Unchanged workspace manifest | `0005dbd2f42129ea448b7cfbcc040b95173f785276043d38aef01d297363169d` |
| Exact lock diff | `dd92e05fedf9e2498f156e48a823fd08c6c4158cd62b3acfe542d3f1e4e5479d` |
| Canonical resolved graph after identity mapping | `cab89401dba36ed75155eb986af595dcdac13ff0a9719c1e389467b0824781d2` |
| Final host source | `648b803e81e2ccc514befaa686ceba6e266c6a51e992b6e9878404a3672e134b` |
| Built host executable | `12b6a21760560a502b2d6c0eab58db363b5a92a9d0bd2eeed39c957a2e934370` |

This proves the lock graph's external records/revisions/checksums are unchanged; it is not an independent audit of every upstream build script or downloaded native artifact.

### Executed build sequence and runtime blocker

All commands used the existing **scratch-only Rust 1.99.1 toolchain**, clean build environment and isolated HOME. The host was not copied into the derivative until the baseline library build succeeded.

1. `cargo build --locked -p codex-core --lib`: **exit 0**, initial cold build **453.293 seconds**. This is the identity-normalized derivative baseline, **not** a success for the pristine release lock. Full initial log and receipt are retained in `evidence/identity-derivative/attempt-1/`; a later cached repeat also exited 0.
2. Initial `cargo check --locked -p codex-core --example b003_vardo`: **exit 101**, one concrete host error: `start_thread_until` requires `self: &Arc<ThreadManager>`. Inspected the pinned method signature, then changed only the added host constructor to `Arc::new(ThreadManager::new(...))`. Original host, failed check and exact two-line correction diff are retained. No upstream implementation was patched.
3. Corrected host `cargo check --locked -p codex-core --example b003_vardo`: **exit 0**. Pinned `rustfmt --edition 2024 --check host.rs` also **exit 0**.
4. `cargo build --locked -p codex-core --example b003_vardo`: **exit 0**, **245.284 seconds**. Upstream unused-variable and linker compact-unwind-size warnings are retained; they were not “fixed” by changing dependencies or upstream source.
5. Mandatory `/usr/bin/sandbox-exec -f <materialized-original-runtime.sb> <built-host>` launch: **SIGABRT**, Python return code **`-6`**, **5.959 seconds**, **empty stdout/stderr**. No host probe marker was produced. The exact runtime profile was only materialized with the scratch path; the source `runtime.sb` was **not edited**, permissions were not broadened, and there was **no unsandboxed fallback**.
6. The process-specific macOS crash report shows `EXC_CRASH/SIGABRT`, termination namespace `<0x23>`, code `2`, and a dyld bootstrap stack through `ignition_halt`, `ignite`, `dyld4::CacheFinder` and `dyld4::start`. Only a sanitized subset plus the original crash-report hash is archived. Scoped unified-log queries produced no precise denial explanation. **The exact denied operation/root cause is UNKNOWN**; a runtime bootstrap incompatibility under this profile is a hypothesis, not a demonstrated missing permission or ToolPolicy failure.

Current driver result: **`FAILED_OR_BLOCKED_RUNTIME`**, specifically **runtime-loader/bootstrap blocked before main**. **All synthetic engine probes remain NOT_RUN**: empty/exact inventories; native/external handler denial; namespace/prefix behavior; captured-ceiling immutability; pending callback cancellation; owner cleanup; host lifecycle rejection; initialization hook/MCP/process-effect checks. Successful Rust typechecking is new evidence, but is not runtime proof. The intended lifecycle scope still rejects unsupported fork/resume/children, rather than proving their upstream inheritance. Native handler-entry instrumentation, arbitrary late engine replies, and full syscall tracing remain unsupported even if the existing probes later run.

### Durable evidence, secondary tests and reproduction

Primary sanitized text artifacts are under **`spikes/b003-rust/evidence/identity-derivative/`**, including full pristine/normalized locks, original manifest, exact lock and host diffs, both attempts' receipts/logs, runtime profile materialization, zero-byte runtime log, process diagnostics and sanitized crash summary. `final-verification.json` rechecks source preservation, all graph assertions, command-log hashes, built-artifact hashes, script hashes and every archived evidence file recursively. No credential-like pattern was found by its supplemental log scan; the stronger precaution was never passing real credentials/profile environment to the builds or host. The full machine crash report was not copied into the repository.

**Six Python driver/normalizer tests passed** (3 original driver + 3 identity tests, including rejection of external source/version/checksum/edge changes). An initial isolated Python 3.9 test invocation lacked `tomli`; it is preserved as a failed harness attempt, and the final tests use the already installed Python 3.11 stdlib `tomllib`, without installing packages or modifying a profile.

The repository `npm run test` was also actually run. An initial isolated-HOME run failed because the suite expected `$HOME/.hermes/cache/scratch` to exist; its original log is preserved. After creating that directory **inside the isolated scratch HOME only**, that repeat finished **421 tests: 420 passed, 1 failed, 0 cancelled/skipped**. Its failure was `tests/broker.test.mjs:8`, **“deny dominates narrow allow; specific ask overrides broad allow; unrelated project/root never matches”**, line 13: actual `allow`, expected `ask`. No product policy or desktop file was changed in this B003 lane to conceal it.

**Later fresh verification of the current worktree: `npm run test` exited 0, 428 passed, 0 failed/cancelled/skipped.** Primary output and command receipt are retained as `product-tests-fresh.log` and `product-tests-fresh.json`; the earlier failed run remains preserved rather than overwritten. All six Python tests and the derivative evidence verifier also passed again. The earlier `final-verification.json` product-suite field describes the preserved 421-test attempt; `fresh-verification.json` records the later passing suite. This does not change the dyld runtime blocker or close any B003 gate.

```sh
cd /Users/apetrenko/dev/VardoAI
/opt/homebrew/bin/python3.11 -B spikes/b003-rust/test_identity.py
/opt/homebrew/bin/python3.11 -B spikes/b003-rust/identity_derivative.py \
  --scratch /Users/apetrenko/.hermes/cache/scratch/b003-rust-c_klyfpf --timeout 1800
/opt/homebrew/bin/python3.11 -B spikes/b003-rust/verify_identity.py \
  --scratch /Users/apetrenko/.hermes/cache/scratch/b003-rust-c_klyfpf
```

The existing scratch prerequisite and fresh-source acquisition path are documented in the spike README. Preserve each prior attempt's evidence before repeating; do not run concurrent drivers against the same target/log paths. A repeat is expected to retain the observed runtime blocker unless its cause is separately resolved; no success is promised.

**Next narrow prerequisite:** establish a working, independently validated macOS runtime bootstrap/isolation setup without exposing personal credentials, real models or alternate execution paths, then rerun the built synthetic host. No authorization to broaden the sandbox is inferred here. No real model/subscription inference, installed CLI invocation or profile/credential edit occurred. No commit, global backlog update, desktop edit or product architecture adoption was made. **B003, subscription and product gates remain OPEN.**

## Same-binary bootstrap diagnosis — 2026-12-03

**Result: `BLOCKED_PRE_MAIN_BOOTSTRAP`; no supported restriction-preserving fix established; host retry NOT_RUN.** Details and primary evidence: `spikes/b003-rust/BOOTSTRAP_DIAGNOSIS.md` and `spikes/b003-rust/evidence/bootstrap-diagnostic/`.

- Same existing host SHA-256 remains `12b6a21760560a502b2d6c0eab58db363b5a92a9d0bd2eeed39c957a2e934370`. No dependency/build repetition, CLI/auth change, signature modification or commit.
- Hash-verified original `.ips` was inspected selectively with path/UUID redaction. Observed dyld CacheFinder/ignite/ignition_halt stack and termination `<0x23>` / code 2; no precise explanatory error string in the selected original fields. Full crash reports and personal identifiers were not copied.
- Existing host, benign control and system dyld each pass `codesign --verify --strict`. Host is ad-hoc/linker-signed, not Developer ID signed/notarized; no entitlement slots. Limited Mach-O command/segment/signature/entry bounds pass. All 10 direct dylib imports are system-absolute, with no LC_RPATH. **Transitive resolution/shared-cache integrity remain NOT_VERIFIED**, not silently treated as PASS.
- Newly compiled fixed puts-only arm64 C control launched under (1) equivalent original restrictions with only the exact executable literal replaced, and (2) a stricter subset removing loopback networking. **Both return -6/SIGABRT, empty output, no main marker.** One collected process-specific crash has the identical triggered symbolic stack and termination fields as the original host; it is not falsely counted as two reports or assigned to a specific class.
- This reproduces a bootstrap blocker independently of Codex/Rust/host initialization, without proving a specific denied operation or ruling out later host defects. No unsandboxed comparison, broadened grant, loader environment workaround or control disablement was attempted. No host rerun without a demonstrated compliant fix.
- Read-back verifier actually returns `PASS_EVIDENCE_CHECKS_NOT_RUNTIME`; checks archived hashes, exact profile equivalence/stricter subset, unchanged host/policy, binary metadata and original/probe crash equality. Command: `/usr/bin/python3 -B spikes/b003-rust/verify_bootstrap_diagnostic.py`. A subsequently requested product verification is retained in `product-tests-post-diagnostic*`: first full run timed out (final report 426 pass, 1 fail, 1 cancelled), focused document suites then passed 31/31, and a fresh unchanged `npm run test` repeat exited 0 with **436 passed, 0 failed/cancelled/skipped**. The first native-parser mismatch/hang remains unexplained; no product code or timeout was changed in this diagnostic lane. Differing per-attempt test inventories are preserved separately and not aggregated; neither run is B003 runtime proof.

**All engine-policy synthetic probes remain NOT_RUN; B003/subscription/Core gates remain OPEN.** The next prerequisite is supported loader/isolation compatibility preserving this security scope, or precise OS diagnostics identifying the bootstrap failure—not speculative permission expansion.
