# UI09 Stage2 — Codex B003 / ADR-002

**5 December 2026; HEAD `ec5e0927359f7744f20571f995e1e254d9857833`. Result: metadata isolation checks PASS; subscription execution / B003 / ADR-002 remain BLOCKED.** No inference, provider thread, Core callback, credential lookup, login or real-profile Codex configuration operation was performed. No product adapter was enabled. This is a bounded defensive feasibility check, not an exploit reproduction or a claim that the Codex sandbox is broken.

## Scope and files

Read `AGENTS.md`, `HERMES_START.md`, requirements, `03_AI_CONNECTIONS.md`, ADR-002 and earlier B003 authentication/reassessment reports. Preserved the existing `IDEA.md` without opening it. No shared documents/backlog, existing launcher, Core, desktop, installed application, packages or settings were edited; no other agents or commits.

New repository files only:

- `probes/b003_stage2_isolation.py`: explicit metadata-only probe, pinned binary, fresh synthetic directories and closed outgoing/incoming protocol guards. It does not import/run the real-profile launcher.
- `probes/test_b003_stage2_isolation.py`: eight defensive fixture tests. It is run explicitly, not implicitly by `npm test`.
- This report.

Evidence root: `/Users/apetrenko/VardoAI-QA-evidence/ui09-stage2/codex`. Final current-code protocol receipt: `run-20261205-final/report.json`. Earlier `run-20261205-01` and `-02` remain separate historical probe runs. No old evidence was relabelled as a live inference result.

## Installed binary and official provenance

The probe uses only the existing absolute path:

```text
/Users/apetrenko/Library/Application Support/VardoAI/CodexSubscription/bin/codex-0.173.0
codex-cli 0.173.0
SHA-256 c1b28ffe0db1902e6b4e0c8c7df8c028cd0f4509e248ed13e0008bd3923df6f2
```

Freshly downloaded the official release archive into memory only, checked its digest against GitHub release metadata, and compared its exact executable member with the installed pin. Nothing was installed or written as a replacement binary. Archive SHA-256 `b86f5558ea21fbbbbd17bab6144484ef22988cc9cefb3e58e2d438b463ad949e`; tag `rust-v0.173.0`; commit `fcff6f6317b59220fa4a928b10c8f75cc706960d`. Seven inspected tagged source files independently match Git blob IDs in that commit's complete, non-truncated tree. See `official-release.json`, `binary-provenance.json`, `source-provenance.json`, `official-sources/manifest.json`.

`command -v codex` now selects a **different** executable inside ChatGPT.app: `/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex`, SHA-256 `fc619f029971ada5ad68194b4fef0155f84d08d24378d8e07fde30ebf240ca30`. It was hashed, **not executed or selected**; its version is not asserted. Do not silently replace the Vardo pin with whichever executable PATH returns. See `path-binary.json`.

## Safe live metadata and negative checks

Each probe fixture has newly created owner-only directories, an initially empty synthetic `HOME`, a separate synthetic `CODEX_HOME`, an empty Git root and a private temporary directory. Environment is constructed from exactly `HOME`, `CODEX_HOME`, fixed `PATH`, `TMPDIR`, `LANG`; inherited API keys, proxy, Git and provider variables do not enter the Codex child. Synthetic file-only auth storage plus `forced_login_method = "chatgpt"` prevents this probe from selecting the real Keychain-backed state. Synthetic config uses `on-request` / `read-only`; neither is treated as Core mediation or OS confinement.

| Check | Observation and limit |
|---|---|
| Outgoing protocol writer | 18 action/auth/settings/discovery methods rejected **before any wire bytes**. Includes thread start/resume/fork, turn/start, native command/process/fs, MCP, account, skill/config writes. This is the probe's closed client boundary, **not a native Codex all-tool denial test**. |
| Arguments | Exact metadata argument sets and the synthetic cwd are required; unknown keys, foreign cwd, bool/int substitutions and unsupported methods are refused before writing. |
| Fixture discovery | Benign dangling symlinks for synthetic config/instruction/skill/auth paths cause preflight rejection. No symlink target is followed to reproduce an attack. |
| Environment/config/skill negatives | Parent inert API-key/proxy/Git variables excluded; changed auth/approval/sandbox policy, nonempty optional capabilities, unexpected configuration layers and foreign skill sources refused. No auto-disable/rebaseline/settings write. |
| Invalid config, separate empty HOME | Inert invalid approval enum: app-server exits **1**, **0 stdout bytes**, before protocol startup. Synthetic HOME remains empty and auth file absent. It is not a denied native action or sandbox-effect test. |
| App-server first process and fresh restart | `initialize` → `initialized` → `config/read` → `configRequirements/read` → `skills/list`; each exits **0**, stderr empty. No other request sent. |
| Configuration sources | Exactly synthetic `user` and existing `system` layer; no project layer. Effective file/ChatGPT/on-request/read-only values checked. MCP 0 and plugins 0 are local configuration counts, not a hosted catalogue claim. System/organization constraints were read as supported metadata, not changed or bypassed. Requirements object is present in both processes; receipt fingerprints match across restart. |
| Skills | 0 personal/user, 6 enabled bundled system skills in the synthetic state: create-statusline, imagegen, openai-docs, review-agent, skill-creator, skill-installer. **Not an empty capability set** and not a per-turn effective tool catalogue. |
| Incoming protocol | Malformed/mismatched IDs, errors, server-initiated action requests and unexpected notifications fail closed. Pending frames are checked again after transport shutdown; no approval/tool request is answered. Only observed metadata notification: `remoteControl/status/changed`; it is not evidence that remote control was used. |
| State | Synthetic HOME still empty after both metadata processes; synthetic `auth.json` absent. Internal files/bundled skills may be created under synthetic CODEX_HOME. Existing profile/auth state was not queried or copied. No syscall/network sandbox observation is claimed. |

## Public schema and isolation feasibility

Generated ordinary **and experimental** JSON schemas directly with the verified 0.173.0 binary, using its public `app-server generate-json-schema [--experimental] --out …` command. Both generations exit 0. The official app-server documentation describes version-local schema generation and stdio JSONL; mutable documentation was not substituted for the pin's generated interface. Public transport/help output is retained in each run receipt, full schemas beside it.

Experimental schema digests (same as the earlier pinned reassessment):

```text
ThreadStartParams  1d41b8b95bcd810592eb66a1f2a12479543b3f50b9e5fc4a46c860c44333205c
ThreadResumeParams 462e7749c0ba1d3355850f495d9a7fb7763edae624ab185dbc9bc59aaf799655
ThreadForkParams   9c85b0347ef12c9a7eef7f08b3710d859569a16414bdf0f18254b0c42560a47e
TurnStartParams    230cfc155a9e682ea0527f296e0ffcba992b2c4c03fff68d1a4d90618bf3c29f
```

**No supported public universal all-action ceiling mapping was established for this pin.** This is unresolved integration feasibility, not a claim that Codex has no filtering mechanism anywhere:

- The generated start/resume/fork/turn property sets contain no named `allowedTools`, `allowed_tools`, `toolPolicy`, `tool_policy` or `disabled_tools`. A free-form `config` map does not prove that invented security keys take effect. No such key was injected to try to obtain privileges.
- The pinned root config schema contains none of those ceiling keys. `ToolsToml` contains only `experimental_request_user_input`, `update_plan`, `web_search`; `ToolRegistryConfigToml` contains `error_on_tool_collisions` and `turn_metadata_includes_tool_info`. See `schema-assessment.json`.
- There **is** an upstream Rust `ToolPolicy.allowed_tools` startup ceiling, supplied through `ExtensionDataInit` before a thread and again on resume. The registry and hosted-spec planner consult it. This supports a distinct embedding candidate, not an exposed CLI/app-server configuration. Fresh literal scans across 263 `.rs` files under app-server and app-server-protocol production `src` found only scoped `AppToolPolicyEvaluator` references, not this startup-policy mapping. See `public-mapping-source-scan.json`; bounded literal absence is not a proof against every conceivable semantic mapping.
- Experimental `environments: []` is a real public field for disabling environment access unless overridden later. It is **not documented by that field as a universal native/extension/hosted tool ceiling**. Its enforcement coverage, child inheritance and Core-only callback preservation remain NOT_RUN; no thread was created to speculate about them.
- Fresh isolated feature metadata still has shell, view_image, apps, hooks and image-generation families enabled. Planner source adds native shell/image and conditional patch routes separately from dynamic callbacks; app-server installs skill, web-search and image-generation extensions. These are source/configuration observations, **not an exercised model-visible catalogue or demonstrated native effect**. Individual switches, read-only sandbox and an empty personal MCP catalogue cannot close ADR-002 by themselves.

Source locations are preserved under `official-sources/`: `ext/extension-api/src/tool_policy.rs` (startup policy); `core/src/tools/{spec_plan.rs,registry.rs}` (registration/filtering); `app-server/src/extensions.rs`; `app-server-protocol/src/protocol/v2/thread.rs`; `core/config.schema.json`; `core/src/session/session.rs`. They are pinned to the commit above, not mutable main.

## Verification

- New Python boundary suite: **8 passed**. Initial missing-probe tests were observed failing before implementation; the later inbound-frame test was observed failing before its guard (`inbound-red.log`), then passing.
- Existing launcher synthetic suite: **19 passed**. It does not establish a fresh login, Keychain success or real-profile readiness.
- Repository `npm test`: **718 passed, 0 failed, 23 skipped** (741 total). Skips are the existing `qa05-update-verifier.test.mjs` primary-evidence/mutation checks gated on `QA05_EVIDENCE`, which was not supplied. Not a full unskipped 741-case PASS and not new QA05/package acceptance. Names/log: `repository-suite.log` and `test-summary.json`.
- Final metadata probe repeats the negative/parser checks and both fresh app-server processes. **PASS_METADATA_ONLY_EXECUTION_BLOCKED**, not B003 PASS. Tests did not launch GUI or package an app.
- Final source/evidence digest ledger and diff checks are in `verification.json`; raw focused logs are `stage2-unit.log`, `launcher-unit.log`, `metadata-run-final.log`.

Reproduce safely from the repository root, using a **new** child output directory each time:

```sh
python3 -B probes/test_b003_stage2_isolation.py -v
python3 -B scripts/vardo-codex-test.py -v
python3 -B probes/b003_stage2_isolation.py --output /Users/apetrenko/VardoAI-QA-evidence/ui09-stage2/codex/NEW-RUN
npm test
git diff --check
```

## Remaining gate / precise next prerequisite

Subscription/authentication in this run **NOT_RUN**; completed inference **NOT_RUN**; allowed Core round-trip, actual native tool inventory, native effect denial, live revocation/cancellation, provider history disposal, resume/fork/child inheritance **NOT_RUN**. No API-key, alternate plan adapter, prompt-only restriction, model-response substitution, source fork, permissive sandbox retry or settings change was used. Historical signed-in evidence is not invalidated and no new login is requested.

Before any inference, obtain a documented/version-matched public mapping for the immutable startup tool ceiling (or separately approve and prove a different official-source architecture), covering native reads/mutations, skill resources, MCP/Apps, hosted tools and descendants while preserving only exact Core callbacks. Then test that guarantee on synthetic resources, and only after that separately validate subscription execution. Existing user consent to use Codex is not evidence that this mediation gate has passed. Independent Stage2 work can continue without weakening this requirement.

Issues encountered: the direct Python 3.9 documentation fetch did not follow HTTP 308 from developers.openai.com; fetched the official canonical ChatGPT Learn URLs already resolved by web extraction, both HTTP 200. No access wall was bypassed. Metadata/provenance checks otherwise completed; the integration blocker remains missing demonstrated complete mediation.

Official retrieval provenance: `documentation-sources.json` stores canonical URLs and hashes of the retained HTML; release/source receipts store exact upstream URLs. App-server documentation entry: `https://developers.openai.com/codex/app-server/`; config reference: `https://developers.openai.com/codex/config-reference/`; pinned sources/release: `https://github.com/openai/codex/tree/rust-v0.173.0` and `https://github.com/openai/codex/releases/tag/rust-v0.173.0`.
