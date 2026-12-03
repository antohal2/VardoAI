# Focused SecretStore / protected MCP diagnosis

## Current result (2026-12-03)

**PASS on the exact, unchanged `dist/review-sequential/VardoAI-darwin-arm64/VardoAI.app`**; app.asar SHA-256 `908b8626066bcbe1940f348fabd0b441f548a64eb0a30e49e9b61edd3b74cde2`.

Authoritative isolated evidence:
- `MCP_SECRET_READINESS_PRE_READY_EXACT.json`: actual Electron 45.6.0 safeStorage async readiness/encrypt/decrypt, complete synthetic roundtrip. Readiness 121.231 ms, encryption 0.046 ms, decryption 0.024 ms; native rejections/errors **none**.
- `MCP_SECRET_PROTECTED_PRE_READY_EXACT.json`: 6 focused cases, 7 actual LM Studio requests, 2 protected echo calls, 2 completed checked Markdown artifacts; zero Terminal effects. Its actual SecretService readiness was 15.416 ms; native readiness/encrypt/decrypt errors none. Covers trust rejection, allow, ask rejection/acceptance, policy deny, credential revoke during held consent. Ciphertext is the product's actual OS-backed storage; no backend/model/transport substitution.
- `MCP_SECRET_PROTECTED_PRE_READY_VERIFICATION.json`: independent provider-free SQLite/artifact readback, raw wire hashes/call IDs/results, exact archive/physical runtime hashes and synthetic item cleanup verified.
- Both use fresh scratch profiles and fresh pre-ready synthetic names. Their exact synthetic Keychain items were found, deleted individually, and re-read as absent (`security` exit 44). No global Keychain settings, ACLs, credentials or plaintext fallback changed.

## Findings and limits

The historical `MCP_SECRET_BACKEND_UNAVAILABLE` **did not reproduce** in the verified isolated run. The old error conflates readiness, encrypt/decrypt rejection, timeout and invalid result type. Historical evidence contains no native exception or stage/timing, so its original cause is **UNKNOWN**, not proven fixed. No SecretService/credential implementation change and no timeout increase was justified or made.

A demonstrated **test isolation defect** was fixed in the new focused harnesses: late `app.setName()` after Playwright launch is too late to establish the macOS Keychain namespace. Electron snapshots the name during PostCreateMainMessageLoop. The helper now pauses the **unchanged final executable** with Node inspector before its main script, sets a random synthetic app name, checks before-ready state, resumes, then verifies initialization. It never substitutes the secret backend. A `-r` preload experiment was ignored by the packaged app; verification failed closed before any secret call.

Earlier newly recorded `MCP_SECRET_READINESS_EXACT.json`, `MCP_SECRET_PROTECTED_EXACT.json`, and `MCP_SECRET_PROTECTED_HARNESS_ATTEMPT.json` are **NON-ACCEPTANCE exploratory attempts**: they initially inherited the old late-name approach. No user token or app data was imported, but isolation of the OS-generated Safe Storage key was not established; those runs must not count as isolated proof. The first readiness attempt took ~19.944 s without native error; this suggests variability but **does not prove** the historical 30 s timeout was its cause. The first protected harness also omitted the UI's required selected synthetic source binding, leading to disabled Send; this was a harness error, not a product bug. Subsequent isolated harness selects only a benign UI-binding file, offers only MCP, executes no Files/script tool.

The initial helper cleanup used the upstream unsuffixed account name; Electron's MAS compatibility patch adds ` Key` on this darwin build. The helper was corrected; both earlier pre-ready diagnostic synthetic items were individually deleted and re-read absent. The authoritative JSONs contain the correct suffixed account and successful cleanup.

## Reproduction against any final executable

```sh
node tests/mcp-secret-readiness-packaged.mjs /absolute/final.app /absolute/readiness.json
node tests/protected-mcp-model-packaged.mjs /absolute/final.app /absolute/protected.json
```

Both accept `.app` or executable path, never build/edit/re-sign the target, and verify archive unchanged. Model lane requires the local LM Studio endpoint/model. No accepted script scenario was rerun. Parent owns historical evidence/backlog/final packaging; none updated here.

## Source basis for isolation diagnosis

Pinned Electron v45.6.0 sources inspected: `shell/browser/electron_browser_main_parts.cc` (PostCreateMainMessageLoop sets service/account names); `patches/chromium/feat_ensure_mas_builds_of_the_same_application_can_use_safestorage.patch` (darwin account suffix); `shell/browser/api/electron_api_safe_storage.cc` (native async contracts). Native error metadata is observed by forwarding wrappers without argument or result plaintext logging; exact final archive unchanged.
