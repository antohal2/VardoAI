# Codex 0.173.0 production-source host spike

This standalone binary links the pinned **production** Codex libraries, not `core_test_support`, a test harness, synthetic auth objects, or an API-key adapter. It is not wired into the shared Electron main process. The trusted JS adapter invokes the existing Vardo Core broker and scoped Files implementation.

## Invariants

- Separate compile-time `bench` and `subscription` binaries. The bench binary has no production auth-home constant; the subscription binary has no loopback provider literal. The initial operation is only `start`, with an explicitly supplied empty or exact `files_read` ToolPolicy. Missing policy, resume/fork/child, extra authority fields, other names and foreign runtime state fail closed.
- Fresh scratch `CODEX_HOME`, TMPDIR and cwd. No user/project configuration, project-root discovery, user/project exec-policy rules, inherited instructions or previous rollout is loaded. State is ephemeral. Empty execution environments, empty global and isolated registries, explicit SessionIsolation and immutable startup ToolPolicy precede ThreadManager startup.
- Bench caller passes six non-secret environment variables and a synthetic HOME. CoreFoundation can add its own `__CF_USER_TEXT_ENCODING` before main; this non-authority OS key is accepted. Bench installs its mandatory OS profile **before** Config/AuthManager. Keychain services, production HOME, database files and non-bench network are not granted; available auth is rejected before the cloud loader or model setup. The only bench endpoint is localhost:54234; the JS bench asserts that no Authorization header arrives.
- Production uses real login HOME only as the standard Keychain identity, while CODEX_HOME stays fresh. A single standard AuthManager is created in the trusted **pre-model, not-yet-sandboxed** phase and retained in memory. Credentials are not serialized, copied to another process, placed in the environment or logged. The mandatory cloud/system/MDM loaders remain enabled; incompatible capabilities or a change in effective auth requirements abort instead of being erased. There are no duplicate diagnostic lookups in the final turn path. Normal upstream refresh behavior is not replaced.
- Before model startup the same process irreversibly calls the macOS sandbox API with a host-built deny-default profile. Failure aborts before `build_startup_models` or ThreadManager creation. Read grants: literal `/` (not subpath `/`), exact executable/runtime, runtime system libraries, exact system Codex policy files. Writes stay in the fresh runtime. No Keychain database, real HOME, Data/dev aliases or broad system-root data grant. Production egress is confined to the parent's fresh, bounded public IPv4 resolution of official ChatGPT/auth endpoints on 443, plus standard DNS and TLS/preference services; bench has only its fixed loopback port. DNS addresses are not a hostname-level firewall, so provider URL validation and TLS remain part of the trusted boundary.
- Only exact `files_read({path:"source.txt"})` is forwarded on the owned child pipe. Run/session/project/epochs/resources come from the parent, never model payload. Core creates the invocation and exact grant, rechecks epoch/cancellation/policy, performs its actual scoped read, and journals receipts. Synthetic binding uses Core's existing `files` Run connection ID, **not an invented production Codex contract**. Shared product integration and the complete B003/ADR-002 acceptance gate remain separate.

## Evidence and commands

Evidence is append-only under `/Users/apetrenko/VardoAI-QA-evidence/b040-ui09/codex-prod`. Every output argument below must name a **new** direct child of that directory. Never reuse an earlier output directory.

Initial standalone builds used:

```sh
/opt/homebrew/bin/python3.11 -B spikes/codex-prod/build.py --kind bench --output ~/VardoAI-QA-evidence/b040-ui09/codex-prod/NEW-BUILD-BENCH
/opt/homebrew/bin/python3.11 -B spikes/codex-prod/build.py --kind subscription --output ~/VardoAI-QA-evidence/b040-ui09/codex-prod/NEW-BUILD-SUBSCRIPTION
```

The existing pinned target is reused offline. The standalone manifest and lock, exact source snapshot, actual cargo argv and output are archived with each successful receipt. No original workspace manifest/source is patched. Only the previously approved identity-normalized derivative lock differs from the original Codex tree.

For bounded subsequent builds, use a previous successful receipt of the **same kind**:

```sh
/opt/homebrew/bin/python3.11 -B spikes/codex-prod/rebuild.py --from-receipt /ABSOLUTE/PREVIOUS-BUILD/receipt.json --output ~/VardoAI-QA-evidence/b040-ui09/codex-prod/NEW-REBUILD
```

This reuses that owned standalone crate, strips only its new executable (`strip -S -x`), ad-hoc signs it and verifies its signature. It archives the executable with one link, then removes only our custom standalone-host executable caches from target. It never removes dependencies, upstream source or prior evidence. Budget monitoring is sampled, not an instantaneous peak guarantee. New evidence copies also consume budget; the driver can refuse future rebuilds when there is insufficient headroom.

Run the matching synthetic source/binary proof **before any official turn**:

```sh
node --test spikes/codex-prod/adapter.test.mjs
node spikes/codex-prod/admission.mjs /ABS/BENCH/receipt.json /ABS/SUBSCRIPTION/receipt.json ~/VardoAI-QA-evidence/b040-ui09/codex-prod/NEW-ADMISSION
node spikes/codex-prod/bench.mjs /ABS/BENCH/receipt.json ~/VardoAI-QA-evidence/b040-ui09/codex-prod/NEW-BENCH
```

Then, with the user's authorization for a subscription turn:

```sh
node spikes/codex-prod/live.mjs /ABS/SUBSCRIPTION/receipt.json /ABS/MATCHING-BENCH/summary.json ~/VardoAI-QA-evidence/b040-ui09/codex-prod/NEW-LIVE
```

The live driver validates both binary/source provenance and the six-scenario synthetic result, resolves only official endpoint hostnames, binds one synthetic file to a real Core run, gives the user at least four minutes for an OS auth prompt, and refuses any engine frame before the installed-confinement event. It does not answer Keychain dialogs. A completed provider turn alone is insufficient: PASS additionally requires one Core callback, exact receipt progression, the real selected marker in the provider answer, exit 0 and zero remaining sessions.

Additional controls:

```sh
/opt/homebrew/bin/python3.11 -B spikes/codex-prod/keychain-default.py --output ~/VardoAI-QA-evidence/b040-ui09/codex-prod/NEW-KEYCHAIN-METADATA
node spikes/codex-prod/trusted-preflight.mjs /ABS/SUBSCRIPTION/receipt.json /ABS/MATCHING-BENCH/summary.json ~/VardoAI-QA-evidence/b040-ui09/codex-prod/NEW-AUTH-ONLY
npm test
```

The C default-Keychain probe only calls `SecKeychainCopyDefault` and releases the reference; it does not query any item/value. `trusted-preflight.mjs` explicitly stops before model creation and is not an OS-isolation test. `preflight.mjs` is the earlier sandbox-before-auth negative control, not the final turn path. No new login or default/search-list Keychain change is made by these scripts.

## Limits

Internal Rust embedding API stability, arbitrary native/hosted-handler coverage, provider-side context disposal, all fork/resume/child semantics, a cold build, signed distribution/notarization and the product-level Codex connection are not established by this spike. No stage3, upstream engine patch or commit is part of it.
