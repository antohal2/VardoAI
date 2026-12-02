# B005 — asynchronous native secret service in full packaged desktop

**2026-12-02 — PASS for the bounded synthetic scenario below, not blanket B005/product readiness. Original synchronous-probe timeout cause: UNKNOWN.**

## Implementation

- `desktop/secrets.cjs`: main-only `SecretService`, using Electron 45.6.0 native `isAsyncEncryptionAvailable`, `encryptStringAsync`, `decryptStringAsync`. No worker wrapper around synchronous Keychain calls, synchronous fallback, plaintext fallback or security-policy changes.
- `desktop/main.cjs` creates the service but does not wait for Keychain to open windows/register normal IPC. Backend initialization is lazy and shared; repeated readiness callers cannot accumulate native initialization requests. `v:state` returns only readiness metadata. No renderer secret/encrypt/decrypt API, arbitrary secret identifier or plaintext/ciphertext IPC exists.
- Readiness and operation timings are separate. The default 30-second budget applies separately to each readiness wait and encrypt/decrypt operation. A timeout is `UNKNOWN`, not proof of unavailability, denial, corruption or cancellation. Timing out does not cancel the underlying native promise. Its eventual initialization completion can make the same service ready; no automatic encryption retry or ciphertext rewrite is performed. A decrypt response preserves `shouldReEncrypt` metadata for a future trusted credential owner; this prototype does not implement credential persistence/rotation.
- Errors are fixed codes, not native messages potentially containing sensitive data. Bounds reject malformed/oversize main-process input. Missing async API fails closed. No existing user credentials, Keychain passwords, global defaults, login-item settings, ACLs or partition lists were read/changed by the probe.

## Real packaged evidence

`tests/secrets-packaged.mjs` independently stages and packages **all desktop and core source**, builds A, launches A, restarts A, then builds and launches B. It does not read or overwrite `dist`. Both packages use bundle ID `local.vardoai.desktop`, Electron **45.6.0**, ad-hoc signing and no TeamIdentifier. Both pass `codesign --verify --deep --strict`.

This is the actual full desktop host (windows, panel, Store, preload, IPC and the new service), **not the former minimal Keychain host fixture**. A staging-only entry wrapper changes app name to a unique synthetic Keychain namespace and delegates to the unchanged `desktop/main.cjs`. It also carries an A/B build marker. Therefore this is **full desktop code under synthetic identity**, not a test of the existing production Keychain item/ACL or the final production-identity `dist` package. The verifier compares every recorded desktop/core source hash with both app.asar archives.

Final run:

- Namespace: `VardoAI B005 Async 4d6db407-cf1a-41c2-add6-732ecbaeaac6`.
- Packages/profile: `/Users/apetrenko/.hermes/cache/scratch/vardo-async-UJyiy0`.
- A CDHash: `3e41a3f834604bbf0a0804f5c558b24a0b247991`.
- B CDHash: `d47c45e415b4fc8cd0a448def25c1bb0b0019432`.
- A encrypted only `vardo-async-synthetic-only`. Restarted A and rebuilt B decrypted the **same unchanged 35-byte file**, matching plaintext. Both reported `shouldReEncrypt: false`.
- Ciphertext SHA-256: `3489ca5bf686f31fb8b1d3946fe2b091a45cdecec912bf4339de37ee999b474b`.

| Phase | Native readiness, ms | Encrypt/decrypt after readiness, ms | Observed pending IPC/main samples | Maximum sampled pending IPC + main round trip, ms |
|---|---:|---:|---:|---:|
| A-create | 19.905 | 0.056 encrypt | 1 | 4.179 |
| A-restart | 14.285 | 0.071 decrypt | 1 | 14.028 |
| B-rebuild | 11792.814 | 0.466 decrypt | 60 | 67.105 |

During the **real B native readiness wait**, renderer `window.vardo.state()` continued round-tripping through the existing authenticated IPC handler; independent main-process evaluations completed, and a 10-ms main timer advanced to 165 ticks across the sampled period. Sampling covers the initial portion of the wait, not a continuous latency SLA over all 11.8 seconds. These observations distinguish asynchronous pending initialization from main-thread blocking. They do **not** identify why native readiness took 11.8 seconds or establish the cause of the historical timeout. No system-dialog interaction was automated; presence/absence of a prompt was not instrumentally established. Do not claim unattended/no-prompt update reliability.

Evidence: `probes/secrets-async/evidence/result.json`, `verification.json`, `synthetic.ciphertext`. `node probes/secrets-async/verify.mjs` independently passed **67 assertions**, including both bundle signatures, changed CDHash, complete recorded source inclusion, same profile/blob, observed native-pending responsiveness and metadata-only lookup of the exact synthetic Keychain service/account. The metadata lookup did not request password data (`-g`/`-w` were not used).

## Fixtures and other checks (not live failure-condition evidence)

`tests/secrets.test.mjs`: **5 fixture tests**. Cover native-shaped return metadata, unavailable backend, initialization rejection, simulated corrupt/locked decrypt rejection, malformed input, missing async API without sync fallback, bounded readiness/decryption timeouts, shared pending initialization and recovery after late readiness completion. They use injected synthetic backends; **not** actual locked-Keychain, denied-prompt or corrupted-production-ciphertext tests.

Each packaged phase separately exercises five renderer/main round trips while an **injected pending backend fixture** waits on an explicitly released gate. Those samples have `INJECTED_PENDING_BACKEND` labels and are separate from the real native samples above.

`npm test`: **42 passed, 0 failed/skipped** at verification (includes concurrent repository tests outside this subtask). Test-first run failed because the new secret service did not yet exist; the five new tests then passed with the implementation.

`tests/desktop-smoke.mjs`, exercised against staged B with `VARDO_APP_PATH` and `VARDO_KEY_PROBE=1`: full shell/window/panel folder selection and restart restore PASS; picker response is injected, not native picker UI automation. SQLite 3.54.1 and synthetic CDP page PASS. Native async synthetic round-trip PASS (readiness 10.166 ms, decrypt 0.187 ms). Login-item state read-only, false. No live model inference requested by this run. Keychain opt-in now rejects ordinary production identity; use the isolated packaged probe instead of touching an existing production namespace.

## Reproduction

```sh
npm test
node tests/secrets-packaged.mjs
node probes/secrets-async/verify.mjs
# Normal smoke after the parent packages dist (does not access Keychain):
npm run smoke
```

Each packaged probe creates a unique synthetic namespace/key item, two independently signed full packages and one isolated profile. Retains evidence and bundles in Hermes scratch; leaves synthetic Keychain items rather than modifying ACLs/deleting credentials. One exploratory run preceded the final evidence run and left a second synthetic namespace (`VardoAI B005 Async efa90f4f-eb7a-40fb-a103-5da4baabb26c`). Its staging accidentally followed the inherited system TMPDIR; those exploratory build artifacts were removed. The final script explicitly uses Hermes scratch. Only final-run evidence is reported in the measurement table.

## Remaining limits

- Final production-identity `dist` package is delegated to the parent; no `dist` write performed here.
- Developer ID/notarization, production credentials/ACLs, locked Keychain, denied prompt, reboot/login, another Mac/account, secure credential lifecycle/rotation and indefinite native waits remain NOT_RUN outside fixture coverage.
- This main-only service is a bounded OS-backed cryptographic primitive, not a complete provider-credential repository or grant model. It deliberately adds no generic renderer secret API.
- Original timeout cause remains **UNKNOWN**; the measured native initialization delay is evidence, not a root-cause attribution.
- Backlog and `M0_REPORT.md` intentionally unchanged by this subtask.
