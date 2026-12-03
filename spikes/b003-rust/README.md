# B003 Rust embedding spike — synthetic only

**Current authorized derivative: baseline BUILD PASS; host TYPECHECK/BUILD PASS; runtime `FAILED_OR_BLOCKED_RUNTIME` (dyld SIGABRT before main). B003 remains OPEN.** See `../../docs/reports/B003_RUST_SPIKE.md`.

This directory is an experiment, not a product adapter or replacement Codex CLI. The original pristine-lock attempt remains `BLOCKED_BASELINE_BUILD`. The separately authorized identity-only lock derivative now builds the library and host with `--locked`, but the mandatory sandboxed launch aborts before any host probe output. **No ToolPolicy engine/runtime probe has completed.** No sandbox permissions or personal profiles were changed, and there was no unsandboxed fallback.

## Latest same-binary bootstrap diagnosis (2026-12-03)

See `BOOTSTRAP_DIAGNOSIS.md` and `evidence/bootstrap-diagnostic/`. The same unchanged host passes strict on-disk signature validation and limited Mach-O bounds checks; all 10 direct dylib imports are system-absolute. A puts-only C control aborts before main under both equivalent restrictions (exact executable substitution only) and a stricter no-network subset. Its collected crash has the same dyld ignition stack/termination as the original host. Exact operation and a supported restriction-preserving fix remain UNKNOWN/NOT_ESTABLISHED; **no host retry** was made. B003 stays OPEN; this does not validate sandbox enforcement or runtime dependency resolution.

Read back this evidence **without rebuilding or executing the host/probe**:

```sh
/usr/bin/python3 -B spikes/b003-rust/verify_bootstrap_diagnostic.py
```

`bootstrap_diagnostic.py` is the fixed-scope acquisition driver; it refuses to overwrite an existing diagnostic attempt. The older build commands below are historical/general reproduction paths, **not required or run for this diagnostic task**.

## Reproduce

From `/Users/apetrenko/dev/VardoAI`:

```sh
/usr/bin/python3 -B spikes/b003-rust/test_runner.py
/usr/bin/python3 -B spikes/b003-rust/run.py --install-rust --timeout 900
```

The second command creates a new `b003-rust-*` directory under the configured Hermes scratch root. It downloads the official fixed-commit archive and, only when requested, installs Rust **inside that scratch directory**, with `--no-modify-path`. No installed Codex executable, personal Codex HOME, login flow, Keychain API, or subscription inference is used. It needs public network access for source, toolchain, and locked dependencies; runtime networking is a separate, loopback-only experiment.

To reuse this attempt's dependency/toolchain cache:

```sh
/usr/bin/python3 -B spikes/b003-rust/run.py \
  --scratch /Users/apetrenko/.hermes/cache/scratch/b003-rust-c_klyfpf \
  --timeout 120
```

Scratch may be pruned. For a fresh run, omit `--scratch` and keep `--install-rust`. The script rejects a moved tag, changed archive, edited original source, or changed lockfile. It never removes `--locked`, regenerates a lockfile, changes a dependency, or modifies a release manifest to make it compile. Git CLI transport is explicitly used after the initial libgit2 SecureTransport failure; URLs/revisions stay pinned.

## Authorized workspace-identity derivative (separate experiment)

`identity_derivative.py` uses the **same pinned archive/commit and Rust toolchain**, extracting a separate source tree under the original scratch root's `identity-derivative/`. It does not modify the pristine source or use `cargo update` / unlocked resolution. The sole original-source difference is 178 source-less `Cargo.lock` package versions, `0.0.0` → the unmodified workspace manifest's `0.173.0`.

The driver parses both locks, requires every nonidentity package field and raw dependency string to remain identical, resolves every dependency edge unambiguously, and compares the complete graph after mapping only local identities. It retains both full locks, the exact unified diff, manifest and hashes in `evidence/identity-derivative/`. Primary command logs are written directly there, not left only in disposable scratch. The host is added **only after `cargo build --locked -p codex-core --lib` succeeds**, then separately checked, built and launched through the mandatory runtime sandbox.

Use Python 3.11+ (stdlib TOML parsing), not macOS's isolated Python 3.9 without `tomli`:

```sh
/opt/homebrew/bin/python3.11 -B spikes/b003-rust/test_identity.py
/opt/homebrew/bin/python3.11 -B spikes/b003-rust/identity_derivative.py \
  --scratch /Users/apetrenko/.hermes/cache/scratch/b003-rust-c_klyfpf \
  --timeout 1800
/opt/homebrew/bin/python3.11 -B spikes/b003-rust/verify_identity.py \
  --scratch /Users/apetrenko/.hermes/cache/scratch/b003-rust-c_klyfpf
```

The existing scratch must contain the hash-verified `source.tar.gz`, pristine extracted source and pinned scratch toolchain; use the original `run.py --prepare-only` / `--install-rust` path to acquire these on a fresh machine. `--prepare-only` on the derivative driver verifies and records the identity transform without compiling. Do not run two derivative drivers against the same target/evidence directory concurrently. Driver tests are not Codex policy/runtime proof. The original `run.py` and its original-lock failure evidence remain unchanged.

## Files and gates

- `run.py`: official tag/peeled-commit verification, complete original-file comparison, isolated build environment, original `Cargo.lock --locked`, bounded subprocess groups, durable scratch receipt. Checks unmodified upstream **before** adding a host example. Failures do not become runtime PASS.
- `test_runner.py`: three driver tests (environment isolation, source mismatch rejection, timeout not success). These do **not** test Codex.
- `host.rs`: proposed example using pinned Rust APIs. Supplies `ToolPolicy` through `thread_extension_init` **before the first/only session creation path**. Does not use upstream `TestCodexBuilder::build`, which would create an initial thread without this policy.
- `runtime.sb`: unchanged mandatory experimental macOS profile. Launch attempted; dyld SIGABRT before main. **Not validated as an isolation implementation.**
- `identity_derivative.py`, `test_identity.py`, `verify_identity.py`: exact lock identity transform, negative graph-preservation tests and independent source/evidence read-back.
- `evidence/`: original actual tag/build/resolver/driver receipts; `identity-derivative/` additionally retains complete locks/diffs, both build attempts, the pre-main runtime failure and sanitized crash diagnostics. No invented runtime events.

The host source intends to exercise empty/exact-callback ceilings; benign `update_plan` and inert external/prefix/namespace dispatch denials; late policy replacement; pending-callback cancellation; owner cleanup; unexpected hook/MCP/process-effect events and request paths. The only implemented callback effect is an in-memory counter. Native plan-event counters are not an instrumented native handler-entry counter.

The intentionally narrow host rejects missing-policy startup, fork, resume, and child creation at its own boundary. It does **not** claim that upstream defaults, raw lifecycle APIs, or children inherit a safe ceiling. No host probe has run yet. Even a future synthetic PASS would not close B003, prove the public app-server mapping, or establish subscription inference/Core integration.
