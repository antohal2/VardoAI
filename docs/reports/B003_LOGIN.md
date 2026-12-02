# B003 — durable isolated subscription login preparation

Date: **2026-12-02**, actual macOS host. Scope: `scripts/vardo-codex*` and this report only. **PARTIAL / BLOCKED**, not a completed B003 gate.

## Result

- Installed the existing pinned official `codex-cli 0.173.0` outside expiring Hermes scratch, under `/Users/apetrenko/Library/Application Support/VardoAI/CodexSubscription/bin/codex-0.173.0`.
- Freshly verified source **and installed executable** SHA-256: `c1b28ffe0db1902e6b4e0c8c7df8c028cd0f4509e248ed13e0008bd3923df6f2`.
- Source: `/Users/apetrenko/.hermes/cache/scratch/vardo-b003-umi0y9st/codex`, previously release-verified in `probes/evidence/b003-inspection.json`. The archive digest was not freshly rechecked: this task reused the extracted executable and verified its pinned digest. No global installation or update.
- Separate persistent `home`, `state` (`CODEX_HOME`), `workspace` with its own `.git`, `tmp`, and `bin`, all owner-only directories (`0700`). Managed config is `0600`; installed executable is `0700`. Codex writes some non-secret files with explicit broader file modes (observed `installation_id` at `0644`); private parent directories still protect access.
- Clean bootstrap uses `/usr/bin/env -i`, `/usr/bin/python3 -I`, and exactly five child environment keys: `HOME`, `CODEX_HOME`, `PATH`, `TMPDIR`, `LANG`. It does not forward API keys, Hermes credentials, provider/proxy/Git/Python overrides, or the user's `~/.codex` state. No shell profile sourcing or global PATH changes.
- Config: `cli_auth_credentials_store = "keyring"`, `forced_login_method = "chatgpt"`, `approval_policy = "on-request"`, `sandbox_mode = "read-only"`. No plaintext fallback, API-key login, workspace-ID invention, managed-policy override, or arbitrary CLI argument forwarding.
- **The isolated HOME has no default macOS Keychain.** Actual `login status` exits **1**, with a secure-store error, not `Not logged in`. The wrapper reports `BLOCKED_KEYCHAIN_UNAVAILABLE` and exits **2** before any login flow. Do not treat the preparation as login-ready.

## Exact user action

The prepared user-only command, to run directly in a private local Terminal **after the secure-store blocker is resolved**, is:

```sh
/Users/apetrenko/dev/VardoAI/scripts/vardo-codex login
```

This selects the pinned CLI's supported `login --device-auth` only after hash, permissions, Git root, config, secure-store status, and TTY checks. It is not a verified successful login: this host currently fails the secure-store preflight. No login was initiated to test it. Do not paste device codes, tokens, auth files, passwords, or terminal transcripts into chat. Do not run through `tee`, a recorded terminal, or agent tools.

Official authentication documentation currently describes ChatGPT sign-in as subscription access and API-key sign-in as separately billed API access. The pinned binary's own `login --help` confirms `--device-auth`; this wrapper does not add unsupported flags or select an API fallback.

## Actual verification

Executed `/usr/bin/python3 -I scripts/vardo-codex-test.py -v`: **6/6 synthetic boundary tests passed**. They exercise environment isolation plus real dedicated Git-root creation, changed binary rejection, changed config rejection, symlink rejection, project-instruction rejection, private-mode rejection and refusal of additional login flags. These tests do not establish OS sandboxing or Keychain writes.

Executed `scripts/vardo-codex prepare`, then `scripts/vardo-codex check`/`status` against the real installed binary:

```json
{"config_check":"PASS","layer_types":["user","system"],"requirements_present":true,"approval_policy":"on-request","sandbox_mode":"read-only"}
{"auth":"BLOCKED_KEYCHAIN_UNAVAILABLE","login_started":false}
```

Config proof: real stdio app-server `initialize`, `initialized`, `config/read` (`includeLayers: true`, dedicated cwd), `configRequirements/read`; normal process shutdown with exit **0**. No account-read, token refresh request, model turn, shell/filesystem tool request, or login RPC. Raw configuration/requirements are not serialized into the report or logs. `requirements_present: true` means a non-null RPC field, not evidence that any particular organization policy exists or was fully audited. System layer remains active; no requirements file, MDM setting, or organization policy was edited. Unexpected project config causes refusal.

The actual private-HOME Keychain error was `A default keychain could not be found.` The real user's default Keychain metadata points to `/Users/apetrenko/Library/Keychains/login.keychain-db`; this path was read as metadata only. A one-time attempt to select that existing default using `security default-keychain -d user -s` under the isolated HOME returned success but **did not resolve** the isolated-HOME lookup. Read-back still failed, and the real user's default path was unchanged. No Keychain credentials were queried, imported, copied, created, or deleted. That unsuccessful command is deliberately not in the launcher and is not recommended as a fix.

Verified `state/auth.json` **does not exist**, dedicated Git root equals the managed workspace, and persistent directories have private modes. No existing Hermes or `~/.codex` credentials were inspected or copied. Launcher status output is classified/sanitized rather than blindly relayed (API-key status can contain key fragments).

## Limits and next decision

1. **BLOCKED:** verify an OS-backed credential-store setup compatible with this isolated HOME without copying credentials, weakening isolation, or changing the user's existing default/search list. The launcher fails closed until then. Do not silently use `file` or `auto`. Reusing the real HOME would require a separately justified audit of global discovery sources, not a quick fallback.
2. Keyring identity depends on the canonical `CODEX_HOME` in the pinned storage implementation; keep the persistent path stable. Actual write/read/refresh of a subscription credential remains **NOT_RUN**. This task did not inspect any keyring item, including other Codex entries.
3. System/organization configuration stays authoritative; a conflict stops preparation instead of disabling it. Future signed-in cloud requirements have not been tested.
4. Config metadata isolation does not prove absence of all instructions/skills in a future model turn. App-server initialization itself populated built-in `.system` skills, databases and marketplace staging under the new state. No model used them. Audit actual effective sources before the live B003 gate.
5. Separate directories/processes are **not an OS sandbox**. The wrapper only exposes preparation/config/status and user login, not general `exec`/app-server access. All model turns, Core callback, approvals/cancellation/revocation parity remain outside this task and unverified.

## Primary official references

- Pinned release: https://github.com/openai/codex/releases/tag/rust-v0.173.0
- Pinned credential-storage implementation (home-derived keyring identity; `keyring` versus `auto`): https://github.com/openai/codex/blob/rust-v0.173.0/codex-rs/login/src/auth/storage.rs
- Pinned schema consulted: https://github.com/openai/codex/blob/rust-v0.173.0/codex-rs/core/config.schema.json
- Official auth semantics (fetched through the OpenAI URL; currently redirects to ChatGPT Learn): https://developers.openai.com/codex/auth
- Official config layers: https://developers.openai.com/codex/config-basic
- Official state paths/project-root discovery: https://developers.openai.com/codex/config-advanced

Mutable documentation is context, not a substitute for testing the pinned executable. No backlog, ADR, product code, other probes or reports were changed by this task.
