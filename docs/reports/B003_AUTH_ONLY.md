# B003 — independent auth-only and execution gates

**Текущий статус:** `ALREADY_AUTHENTICATED` в двух свежих процессах. Пользователь уже выполнил вход; повторять историческую инструкцию ниже не нужно. [Подтверждение](AUTH_RESTART.json).

## История: состояние до входа

**2026-12-02 — auth-only READY_USER_ACTION; execution BLOCKED.** Supersedes the combined login-gate conclusions in `B003_HOME.md` / `B003_LOGIN.md`. Does not mark B003 or M0 PASS; no backlog/M0 files changed.

## Exact user action (agent did not initiate OAuth)

In your own **unrecorded local Terminal**, run exactly:

```sh
/Users/apetrenko/dev/VardoAI/scripts/vardo-codex login
```

Complete the official ChatGPT browser sign-in. Do not paste credentials, callback URLs, authorization codes, tokens, login logs, or terminal transcripts into chat. Do not run `codex` without the wrapper, change `CODEX_HOME`, add flags, or start a prompt/turn. After the browser flow finishes, run:

```sh
/Users/apetrenko/dev/VardoAI/scripts/vardo-codex status
/Users/apetrenko/dev/VardoAI/scripts/vardo-codex skills-check
```

Expected auth status after successful sign-in: `credential_lookup.classification: CHATGPT_LOGGED_IN`, `auth_only_gate: ALREADY_AUTHENTICATED`. **This is an expectation, not an observed result.** Current actual status is `UNAUTHENTICATED`, exit 1 from pinned `login status`; the wrapper's successful auth-only preflight exits 0 and reports `READY_USER_ACTION`. Exit 0 never authorizes inference or tools. An unknown/denied/unavailable/timed-out auth lookup fails closed, not as “not logged in.” The login branch requires all three standard streams to be TTYs, accepts no extra arguments, and does nothing if already authenticated.

## Verified command and stable state

- Pinned official executable: `codex-cli 0.173.0`, SHA-256 `c1b28ffe0db1902e6b4e0c8c7df8c028cd0f4509e248ed13e0008bd3923df6f2`.
- Auth argv is exactly `[pinned_binary, "login"]`, not the TUI, `exec`, an API-key login, a thread, or a turn. Pinned `login --help` completed with exit 0. Pinned CLI source confirms the direct ChatGPT login-server path. A synthetic intercepted dispatch test checks the actual wrapper branch's argv/cwd/environment without executing login. **Interactive OAuth itself is NOT_RUN.**
- Actual account-database `HOME`: `/Users/apetrenko`. Persistent, unchanged `CODEX_HOME`: `/Users/apetrenko/Library/Application Support/VardoAI/CodexSubscription/state`. Cwd is the dedicated sibling `workspace` Git root. Existing keyring identity is not relocated or copied.
- Explicit config remains `cli_auth_credentials_store = "keyring"`, `forced_login_method = "chatgpt"`, `approval_policy = "on-request"`, `sandbox_mode = "read-only"`, plus the exact-path disable selectors described below. No file/auto credential fallback. `auth.json` absent after checks.
- Bootstrap uses isolated Python and a clean child environment containing only `HOME`, `CODEX_HOME`, `PATH`, `TMPDIR`, `LANG`. Existing binary digest, ownership/private modes, ancestors, config bytes/hash, dedicated Git root and source-layer checks remain enforced. No inherited provider keys or personal Codex config are forwarded.
- Auth preflight uses only `initialize`, `config/read`, `configRequirements/read`. It neither asks for skills nor lists/initializes MCP servers or plugins. The shared RPC client has a small method allowlist; it cannot send thread/turn/command/auth RPCs or answer a server execution request.
- Observed config source types: `user`, `system`. Effective keyring/ChatGPT/on-request/read-only match. System/MDM/organization layers and requirements are not removed, rewritten, or overridden. Unexpected source types/policy mismatch stop instead. A non-null requirements field is not proof of any particular enterprise policy or authenticated policy refresh.
- Keychain preflight reports only default-store metadata availability. Actual pinned `login status` independently reports UNAUTHENTICATED. Credential creation, successful existing-credential read and refresh remain **NOT_RUN**, not inferred from metadata availability.

## Live supported skill controls, scoped to VardoAI state

The first explicit `scripts/vardo-codex prepare-skills` ran the pinned app-server with experimental API and:

1. `skills/list` with `{"cwds":[dedicated_workspace],"forceReload":true}`.
2. For each of the **18 HOME-derived user skill paths returned verbatim**, `skills/config/write` with exactly `{"path": exact_returned_absolute_path, "enabled": false}`. No name selectors, globs, enable writes or policy flags. Each actual response had `effectiveEnabled: false` (this is the pinned schema, not a generic `status: ok`).
3. Read back effective config: base policy/non-skill effective fields unchanged; exactly the expected disabled selectors present.
4. Forced reload, then **terminated that app-server and started another process**, reloaded config and inventoried again.

All persistent changes are Vardo-owned: dedicated-state `config.toml` (18 disable entries) and private `vardo-skills-receipt.json`. Personal skill documents/directories and personal/global config were not edited. Exact personal paths necessarily occur in those **private Vardo state selectors/receipt**, not in the repository evidence/output. No personal skill names, descriptions, instruction bodies or paths are serialized into the report JSON. The receipt was extended once during implementation to add an effective-config/layers/requirements fingerprint while preserving its existing inventory and config hashes; normal commands have no automatic upgrade/rebaseline branch.

**Actual post-restart active set: 24 discovered = 18 disabled user + 6 enabled bundled system.** The explicit bundled allowlist is `create-statusline`, `imagegen`, `openai-docs`, `review-agent`, `skill-creator`, `skill-installer` at their exact dedicated `skills/.system/<name>/SKILL.md` paths. This preserves the pinned bundled set; it does not mean “no skills.” No admin skills were observed or disabled. An unexpected admin/system source stops for policy review rather than being silenced.

Current inventory SHA-256: `10fd0af2284aa02c2b23a86762cc5b9fdd1935dfe8f2d596b4577c0d81c9e980`; config SHA-256: `dedfdb640584a28d99e3a473f4f316534435780cd92b094afd165d7dcb5d5764`. Full inventory metadata is hashed in memory, not persisted in plaintext. Config/layers/requirements are also fingerprinted without serializing their raw contents.

`skills-check` is a fresh-process check, not a write/reconcile command. It rejects unexpected enabled skills, malformed/duplicate paths, discovery errors, wrong cwd, missing/changed bundled set, and inventory/config-source/requirements drift. It never silently disables a newly discovered skill or overwrites the baseline. A second `prepare-skills` refuses an existing receipt; discrepancies require review. Partial preparation failure leaves execution blocked; do not delete the receipt or alter personal/system config to make a check green.

### Live fail-closed check

`probes/b003_auth_only_probe.py` temporarily created one **benign synthetic** skill document under Vardo's own `CODEX_HOME/skills`. The pinned API actually discovered it enabled; the production validator rejected it specifically as an unexpected enabled skill, and the real wrapper `skills-check` exited **2**. No turn/invocation was sent and no auto-disable/rebaseline occurred. The fixture was removed in `finally`; a fresh process again verified the original 24/18/6 inventory. Config and receipt matched before/after; default-Keychain metadata digest matched before/after. This is a discovery-policy test, not an exploit or proof of OS isolation.

## Automatic model catalogue: what is and is not proven

Pinned official source provides a local, inspectable chain supporting exclusion from the **automatic host-skill catalogue**:

- `config/src/skills_config.rs`: disabled path rules are resolved from user/session configuration; exact paths enter `disabled_paths`.
- `ext/skills/src/host_outcome.rs:60–67`: enablement is the absence of the document path from that disabled set.
- `ext/skills/src/provider/host.rs:126–168`: transfers this enablement into catalogue entries; disabled entries stay disabled.
- `ext/skills/src/catalog.rs:286–287`: model visibility requires `enabled && prompt_visible`.
- `ext/skills/src/render_dedup.rs:44–48`: automatic rendering filters by that predicate.

The probe verifies full-file pinned SHA-256 values and these code locations against `rust-v0.173.0`; provenance, exact markers and line numbers are in `probes/evidence/b003-auth-only.json`. This is **PINNED_UPSTREAM_SOURCE_ONLY** evidence plus a live persisted-inventory check. The upstream Rust renderer/test suite was not built or run here. No supported no-turn prompt-preview mechanism was established in this work; no private/debug shortcut or synthetic model response is substituted. Therefore the exact prompt received by a live model, cloud/executor/plugin catalogues and the effective **per-turn** catalogue remain **NOT_RUN**. A disabled entry still appearing in `skills/list` is expected discovery metadata and is not proof that the model sees it.

## Execution gate and revalidation rule

`execution_gate` remains **BLOCKED unconditionally**; the wrapper exposes no execution command. Auth readiness is deliberately independent of the still-unverified model-turn tool registry/Core mediation. After user login, signed-in requirements must be re-read, not assumed equal to unsigned state.

Before any future execution gate can open, repeat forced inventory/restart/config/requirements checks whenever the binary/version/hash, configuration/source layers, discovered roots, skills or plugin/MCP/organization state changes, and immediately before dispatch. Compare with a reviewed baseline; any unexpected enabled skill or drift fails closed. A startup check is not a permanent approval, file-content integrity audit, watcher, or defense against concurrent same-user changes. This work does **not** implement an execution/dispatch path that could claim those guarantees.

Skill enablement/catalogue policy is **not filesystem isolation, tool isolation, OS sandboxing or complete prompt isolation**. Disabled skill files may still be reachable by other mechanisms if an execution surface is later opened. Preserved `read-only` / `on-request`, empty configured MCP/plugins, a dedicated cwd/HOME-state split, and RPC method names do not prove all built-in, hosted, shell/patch, file, browser/computer or delegation paths are mediated by Core. These broader execution checks, completed inference, Core callbacks and authenticated cancellation/revocation remain open, not PASS.

## Reproduction and verification

```sh
/usr/bin/python3 -I scripts/vardo-codex-test.py -v
/usr/bin/python3 -I probes/b003_auth_only_probe.py
npm test
git diff --check
```

- Latest evidence run: `2026-12-02T09:10:49Z`; probe exited 0 and verified its persisted JSON read-back. The probe never runs `login`; only the user command above does.
- Launcher synthetic boundary tests: **19 passed**. OAuth dispatch is intercepted; no mock is counted as live auth. Existing source-policy/permission/auth-status/timeout tests remain covered.
- Latest repository `npm run test`: **49 passed, 0 failed/skipped**. A preceding run during concurrent work yielded 48 passed / 1 failed (`tests/context-revocation.test.mjs:12`: expected `STALE_CONTEXT`, actual `STALE_EPOCH` from `core/run.mjs:47`); the subsequent fresh run passed after concurrent changes. Those files are outside this B003 subtask and were not modified here. B003's 19 tests and fresh pinned `skills-check` also pass; `git diff --check` passes.
- Initial probe failed on an incorrect source-marker spelling (`start_login_server`); corrected to the actually inspected pinned `run_login_server(opts)?`, then reran successfully. No fabricated source result.
- Official auth/app-server docs were consulted as background; pinned CLI help, generated schemas, upstream source digests and actual local RPC results govern this version. No OAuth, credentials, personal config edits, system-policy changes or model/tool execution were performed. Unrelated concurrent files were preserved.