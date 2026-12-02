# B003 — real macOS HOME / dedicated Codex state

**2026-12-02 — PARTIAL; login gate BLOCKED.** This report supersedes the HOME/launch mechanics in `B003_LOGIN.md`, not its historical observations. B003 and M0 are not PASS. No M0/backlog changes were made.

## Outcome

Real HOME removes the observed default-Keychain lookup failure, **but reintroduces 18 user skills from `HOME/.agents/skills`**. The unchanged dedicated `CODEX_HOME`, dedicated Git-root workspace and clean environment do not isolate this source. Therefore the launcher **does not start OAuth under any circumstances in this revision**. No user action is requested and no login-ready command is offered.

Verified diagnostic command (not a login command):

```sh
/Users/apetrenko/dev/VardoAI/scripts/vardo-codex check
```

It prints sanitized JSON and intentionally exits **2** with `login_gate: BLOCKED`, even when diagnostics finish successfully. `prepare` and `status` use the same gate semantics. `login` remains recognized for compatibility, requires a local TTY and is then unconditionally refused; the previous `execve(... login --device-auth ...)` branch was removed. Arbitrary arguments are rejected.

## Stable state and boundaries

- Actual target host: macOS 27.2.1 / arm64. Pinned executable remains `codex-cli 0.173.0`, SHA-256 `c1b28ffe0db1902e6b4e0c8c7df8c028cd0f4509e248ed13e0008bd3923df6f2`.
- `HOME` is obtained from the current macOS account database: `/Users/apetrenko`. It is not inherited from the invoking environment.
- Existing dedicated `CODEX_HOME` is unchanged: `/Users/apetrenko/Library/Application Support/VardoAI/CodexSubscription/state`. Its path determines the pinned direct-keyring credential identity; it was not moved, reset or populated with another profile's credentials.
- Cwd remains `.../CodexSubscription/workspace`, with its own Git root. The old private `.../home` is retained only for comparison probes, not used as production HOME.
- Bootstrap still clears the environment and runs isolated Python. Child environment contains exactly `HOME`, `CODEX_HOME`, `PATH`, `TMPDIR`, `LANG`; no API/provider/proxy/Git/Python credentials or overrides are forwarded.
- Managed config is unchanged: `cli_auth_credentials_store = "keyring"`, `forced_login_method = "chatgpt"`, `approval_policy = "on-request"`, `sandbox_mode = "read-only"`. No `file`/`auto` fallback, command-line policy override, system/MDM/organization config edit or global Keychain change.
- Hash, ownership/private directories, config bytes, Git root and expected user config source are checked. Workspace `.codex`, `.agents`, `AGENTS.md`, `AGENTS.override.md` and dedicated-state `auth.json` are refused, including dangling links. These checks are hygiene, **not an OS sandbox or defense against concurrent same-user mutation**.

## Actual credential lookup versus preflight

`probes/evidence/b003-home.json` was produced and read back by `python3 -I probes/b003_home_probe.py` at `2026-12-02T08:00:06Z`. Both comparison runs used **the same dedicated CODEX_HOME, executable, config and cwd**, changing only HOME.

| Observation | Isolated HOME | Real macOS HOME |
|---|---|---|
| `security default-keychain -d user` (metadata only) | exit 1 / UNAVAILABLE | exit 0 / METADATA_AVAILABLE |
| Actual pinned `codex login status` | exit 1 / UNAVAILABLE | exit 1 / UNAUTHENTICATED |
| File credentials after probe | absent | absent |

Preflight success is explicitly **not credential-read proof**. The real pinned CLI returned its exact unauthenticated status, rather than a default-Keychain error. This establishes that this dedicated identity is not signed in; it does not establish successful credential creation, reading an existing credential, token refresh or future interactive access. Pinned storage source selects keyring without the `auto` fallback. No other identity was queried, no Keychain items enumerated, no existing credential copied, and no credential payload was printed or saved.

Classifier distinctions:

- `UNAUTHENTICATED`: exact pinned CLI `Not logged in`, exit 1 — live observed.
- `UNAVAILABLE`: default-Keychain failure — live observed with isolated HOME. Executable/spawn failure also fails closed as unavailable.
- `DENIED`: known OS denied/cancelled/interaction-not-allowed messages/codes — synthetic classifier cases only; **live NOT_RUN**. No locking, denied-item creation or Keychain-policy modification was performed to manufacture a denial.
- `TIMEOUT`: subprocess deadline, including forced zero-deadline run of the real pinned CLI — live process supervision observed. This **does not prove an OS Keychain operation timed out**; it may terminate before lookup. A sleeping synthetic executable additionally verifies bounded process cleanup.
- `UNKNOWN`: all other outputs, including API-key status and ambiguous errors; raw output is suppressed, never treated as unauthenticated or ready.

## Discovery and inventories (real pinned app-server)

Executed stdio `initialize` with experimental API, `config/read` including layers and controlled cwd, `configRequirements/read`, `skills/list` with force reload, `mcpServerStatus/list`, local-only `plugin/list`, and paginated `experimentalFeature/list`. Both app-server processes exited **0**.

| Inventory | Isolated HOME | Real HOME |
|---|---|---|
| Config layers | user, system | user, system |
| Effective auth/policy | keyring / ChatGPT / on-request / read-only | same |
| Skills | 6 system | 6 system + **18 user** |
| Skill roots returned | dedicated `skills/.system` | dedicated `skills/.system` + **HOME/.agents/skills** |
| Skill errors | 0 | 0 |
| Configured MCP / reported MCP servers / tools | 0 / 0 / 0 | 0 / 0 / 0 |
| Configured plugins / local marketplaces / load errors | 0 / 0 / 0 | 0 / 0 / 0 |
| Feature flags inventoried | 226 | 226 |

The 18 personal skill names, descriptions, instruction bodies and paths are not persisted; the diagnostic stores only counts, scopes and root categories. Codex itself reads skill metadata for `skills/list`. Pinned `host_roots.rs` independently confirms that HOME `.agents/skills` is added separately from CODEX_HOME and that user/admin discovery follows directory symlinks. No personal skill was executed or disabled, and global discovery files were not edited.

`requirements_present: true` means a non-null RPC field, not evidence that a specific enterprise restriction exists or that signed-in policy is covered. The system layer stays active. Config mismatch/unexpected layer refuses operation instead of removing system constraints. No authenticated cloud-policy refresh was requested.

The selected additional config fields (hooks, notify, instruction strings/files, skills, apps, agents) were false/empty in the returned config; feature flags were present. This is a field-presence observation, not an exhaustive source audit. Enabled feature metadata includes shell/unified execution, hooks, plugins, apps, browser/computer use and multi-agent surfaces. **Enabled flags are not effective model tools or permission grants.** MCP listing is skipped if an unreviewed MCP configuration appears, rather than starting arbitrary configured processes for enumeration. Local plugin listing explicitly avoids remote refetch.

Pinned `spec_plan.rs` was fetched and hashed; the evidence includes 29 imported candidate handler classes. It builds from core sources, MCP, extension executors, dynamic tools and hosted specs. This static inventory is **not the effective per-turn registry**. Shell/patch/code-mode, MCP/resources/apps, plugins, browser/computer/hosted tools and agent delegation are not proven globally mediated by Core. No tool was invoked, no exploit or offensive capability was tested, and no model turn was started.

## Verification and remaining gate

- `/usr/bin/python3 -I scripts/vardo-codex-test.py -v`: **12/12 passed**, after observed RED for missing HOME/classification/gate behavior and dangling-link/`.agents` rejection. Synthetic denial/unknown cases are not live Keychain results.
- `/usr/bin/python3 -I probes/b003_home_probe.py`: completed, evidence persisted and exact JSON read-back verified. Includes pinned source hashes, both HOME inventories, preflight versus lookup and process timeout.
- `npm test`: **42 passed, 0 failed/skipped** in the contemporaneous repository state (other agents may be working independently).
- Real default-Keychain metadata digest matched before/after. This is a narrow read-back, not a claim to have audited every global OS setting. The task issued no Keychain-setting/write commands.

**Not ready:** A supported, tested way to bound HOME-derived user skills and all effective execution/tool sources is missing. Do not equate the fixed credential lookup with a ready OAuth/inference gate. Credential write/read/refresh, signed-in requirements, completed inference, Core callback, approvals/cancellation/revocation and exhaustive runtime registry/control remain NOT_RUN. Do not ask the user to authenticate until that boundary is established.

Reproduce safely with the diagnostic command above. Re-run the comparison probe to refresh evidence; it never initiates login, reads only the dedicated auth identity through the pinned CLI, and serializes no raw config, OS/provider errors or credential data. Public pinned source URLs and SHA-256 values are in `probes/evidence/b003-home.json`; mutable official auth/config documentation was consulted only for context, not counted as live verification.
