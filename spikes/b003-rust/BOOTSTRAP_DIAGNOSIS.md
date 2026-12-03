# B003 same-binary bootstrap diagnosis — 2026-12-03

**Outcome: `BLOCKED_PRE_MAIN_BOOTSTRAP`; B003 remains OPEN.** A minimal C program reproduces the dyld ignition failure without Codex/Rust dependencies, under the same restriction classes. No supported correction preserving all restrictions was established. Therefore the existing synthetic host was **not retried**.

## Identity and scope

Actual machine: macOS 27.2.1 / 26B131, arm64. Diagnostic execution: 2026-12-03 05:14 UTC. The existing host's SHA-256 before and after is exactly:

```text
12b6a21760560a502b2d6c0eab58db363b5a92a9d0bd2eeed39c957a2e934370
```

No dependency graph checks/builds were repeated. No Cargo, installed CLI, authentication, credential lookup, real provider/model request, signing modification, quarantine/provenance removal, OS-control change, unrestricted host/probe launch, or commit occurred. Only the fixed benign C bootstrap control was compiled. Its main only calls `puts` with a constant marker and returns. New binary/source files live inside the already-authorized scratch root. Persistent primary evidence lives in `evidence/bootstrap-diagnostic/`.

## Original crash: selective inspection, not full export

The original process-specific `.ips` was read only after verifying its previously recorded hash `0784c610fd29296a1507d1933cd185756eced071dc4c7b3fe20ce2bb969f8e4c`. Only allowlisted exception/termination, OS/architecture, code-signing numeric fields, SIP state, triggered-frame symbols and image metadata were retained. Personal paths and UUIDs are redacted; machine/user identifiers, register dumps, addresses and unrelated diagnostics are not exported. The original full `.ips` remains outside the repository. No credential files or environments were inspected.

Observed: `EXC_CRASH`, `SIGABRT`, termination namespace `<0x23>`, code `2`, flags `582`; SIP reported `enabled`. Stack proceeds from `dyld4::start` through `ProcessConfig`, `DyldCache`, `CacheFinder`, `ignite`, `boot_boot`, `ignition_halt` and abort. Only executable/dyld images are identified. The selected original report has no `asi`, `ktriageinfo` or `dyldErrorString` explanation. **No exact denied operation or permission requirement is established.** The numeric namespace is preserved, not assigned an undocumented meaning.

## Mach-O, signature and dependency checks

- Same existing executable: thin arm64, PIE, 26 load commands, minimum macOS 11.0, SDK 27.2, loader `/usr/lib/dyld`.
- Independent byte parsing verified command/segment/signature-blob bounds and an in-file `LC_MAIN` entry offset. This is limited structural validation, not a proof of complete Mach-O semantic correctness.
- `codesign --verify --strict --verbose=4` exited **0** for the host, benign control and system `/usr/lib/dyld`. Host is **ad-hoc/linker-signed**, not Developer ID signed/notarized; no TeamIdentifier. Embedded signature slots contain only CodeDirectory slot 0, with no XML/DER entitlement slots.
- All **10 direct dynamic dependencies** are absolute `/System/Library/...` or `/usr/lib/...` names. No `LC_RPATH`, scratch/home dylib import, or `@rpath` dependency was found. Full names/load commands are archived. Importing the Security framework is not evidence that a Keychain call ran; this crash is earlier.
- No change was made to the executable or xattrs. Xattr-name inspection found `com.apple.provenance`; values were not inspected.
- **Transitive dependency resolution and dyld shared-cache integrity remain NOT_VERIFIED.** Static system import names and signatures do not establish that the isolated loader can resolve/map them. No dependency package, system library or cache was replaced, repaired or rebuilt.

## Minimal benign bootstrap controls

Both runs use a fresh puts-only arm64 executable with the isolated HOME/TMP and a small explicit environment (no inherited personal credentials/configuration). No model, network, subprocess or Mach-service operation is requested by its source.

| Isolation class | Exact delta from original materialized profile | Actual result |
|---|---|---|
| Equivalent restrictions | Replace the sole exact host executable allow-literal with the sole exact benign probe executable; every other policy byte unchanged | return `-6` / SIGABRT; empty stdout/stderr; no main marker |
| Stricter network-free subset | Same exact executable substitution; remove the three loopback network allow lines | return `-6` / SIGABRT; empty stdout/stderr; no main marker |

Default-deny, scratch/system read scope, scratch write scope, no process-fork, no arbitrary child-exec, and no Mach-service/Keychain grants remain in both profiles. No permissive/unsandboxed comparison or loader-behavior environment switch was attempted. These runs are **not validation that all intended sandbox restrictions work**: they never reached main.

One fresh process-specific probe `.ips` was available after the two runs; it has **identical termination fields and identical triggered symbolic stack** to the original host crash, including `CacheFinder`/`ignite`/`ignition_halt`. Both exit receipts are retained; do not infer two crash reports or assign this one report to a specific class without additional correlation evidence.

**Inference:** the same pre-main failure does not require the Codex dependency set, Rust runtime, large host image, ToolPolicy, host initialization, or model turn: the small libSystem-only control reproduces it. This localizes an independent blocker to loader/bootstrap under these isolation conditions. It does **not** prove the host has no additional defects, that a specific sandbox rule is responsible, or that a new permission would be sufficient/safe.

## Disposition and safe next prerequisite

`NOT_ESTABLISHED`: a legitimate supported fix that retains all existing restrictions. No speculative fix, replacement signature, privilege grant, cache repair, disabling control, or host retry was performed. Next prerequisite is a supported bootstrap/isolation arrangement demonstrated to preserve this exact security scope, or precise OS diagnostic evidence identifying the bootstrap failure. This report does not authorize or recommend relaxing a restriction to obtain a runtime PASS.

All original synthetic engine probes remain **NOT_RUN**, and B003/subscription/Core integration gates remain **OPEN**.

Public Apple reference context consulted (not an OS-27.2.1-specific fix): `https://developer.apple.com/library/archive/technotes/tn2206/_index.html` distinguishes code-signature validity from each subsystem's trust/policy. `https://developer.apple.com/documentation/xcode/diagnosing-issues-using-crash-reports-and-device-logs` is general crash-report documentation. Neither establishes a restriction-preserving correction for this observed failure.

## Evidence and read-back verification

- `bootstrap_diagnostic.py`: fixed-scope acquisition/probe driver; refuses to overwrite an existing diagnostic attempt. **Do not rerun it against the occupied output directory or use the build drivers to repeat this diagnosis.**
- `verify_bootstrap_diagnostic.py`: verifies archived hashes, exact profile equivalence/subset, same-host/source-policy hashes, Mach-O bounds, signature slots, system-only imports, and original/probe crash equality. Executes only read-only system codesign verification, not the host/probe.
- `evidence/bootstrap-diagnostic/receipt.json`: actual command/exit/time/hash receipts, both failed launches, unchanged host/profile hashes.
- `original-crash-selective.json`, `b003_bootstrap_probe-*.selective.json`: redacted primary diagnostic subsets with original-file SHA-256.
- `host-*.log`, `probe-*.log`, `system-dyld-signature-verify.log`, `*.sb`, `bootstrap-probe.c`: primary logs, exact tested policies and inert control source.
- `verification.json`: `PASS_EVIDENCE_CHECKS_NOT_RUNTIME`, explicit dependency-resolution limit, artifact hashes and unchanged OPEN gates.

Read-back command, from the repository root:

```sh
/usr/bin/python3 -B spikes/b003-rust/verify_bootstrap_diagnostic.py
```

The initial `codesign -d --entitlements :-` inspection emitted a deprecation warning but exited 0; independent embedded-signature parsing confirms no entitlement slots. This warning is retained, not hidden.

### Requested post-edit product verification

A later explicitly requested `npm run test` used an isolated synthetic HOME. The initial run hit a native-parser failure (`tests/documents.test.mjs:23`: expected `SCOPE_DENIED`, got `DOCUMENT_TIMEOUT`) and stalled in `tests/live-documents.test.mjs`; the 240-second supervisor expired, and only the owned runner/worker were terminated after stdout/stderr log ownership was confirmed. Its final report retained **428 tests: 426 passed, 1 failed, 1 cancelled**. This attempt is not PASS.

A bounded focused rerun of both affected files passed **31/31**, exit 0. A fresh **unchanged `npm run test`** repeat then exited **0**, **436 passed, 0 failed/cancelled/skipped**, in 32.556 seconds. The two full attempts reported different test totals; each original inventory is retained separately and is not aggregated or treated as identical. No product test, native helper, timeout, policy or B003 host was changed to obtain this result; the initial intermittent failure's cause remains UNKNOWN.

All three attempts' original logs and command/count/hash receipts are retained as `product-tests-post-diagnostic*` in the primary evidence directory. Product-suite PASS is not proof of B003 runtime or OS sandbox enforcement.
