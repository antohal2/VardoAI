# Synthetic packaged Keychain continuity probe

From the repository root:

```sh
node probes/keychain/run.mjs
node probes/keychain/verify.mjs
```

This is opt-in and creates **one new synthetic macOS Keychain item per execution**. It never accepts a real secret. Two separate `VardoAI.app` packages share `local.vardoai.desktop`, a unique runtime app name/Keychain namespace, and one isolated profile. A creates and fsyncs a fixed synthetic ciphertext; restarted A and separately packaged B only decrypt that persisted file. Packaging is under `~/.hermes/cache/scratch`, never `dist`.

Every synchronous operation logs a durable before/after boundary. The parent watchdog bounds each app invocation to 20 seconds, then sends group SIGTERM and SIGKILL after 2 seconds. It does not answer permission UI. If the process times out, the outcome is `TIMEOUT_UNKNOWN`, not success or a conclusion about the system dialog.

`evidence/result.json` retains command output, app paths, identity/DR, events, and ciphertext state; `verify.mjs` independently rereads both signatures, exact identity, JSONL, unchanged ciphertext, common profile, and own Keychain item metadata. It never requests the password with `security -g/-w`. The main probe uses the same synchronous safeStorage methods as the original desktop smoke, despite their deprecation warning in Electron 45.6.0.

Important diagnostic lesson: this runtime creates account `<app name> Key`, **not** `<app name>`. Querying metadata with the latter account gives a false item-not-found result; use an exact unique service-only query and record the actual account. The preserved main result has those failed initial metadata queries; corrected independent read-back is in `evidence/verification.json`.

Read `docs/reports/B005_KEYCHAIN.md` for measured results and limits. A successful synthetic run does not close the overall B005 gate, prove prompt-free upgrades, or validate an existing production item's ACL. Initial rehearsal evidence is preserved separately; its old system-temp staging was removed after rerunning correctly in Hermes scratch.
