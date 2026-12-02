# B003 — signed-in gate on pinned CLI

**2026-12-02 — AUTHENTICATED; EXECUTION BLOCKED. B003 and M0 are not PASS.**

The former `UNAUTHENTICATED` / `READY_USER_ACTION` snapshot in `B003_AUTH_ONLY.md` is historical. Two new launcher processes now report **`CHATGPT_LOGGED_IN`**, exit 0, `ALREADY_AUTHENTICATED`. No new login is needed or requested. No login, logout, credential export/copy, thread, model turn or Codex tool/action RPC was performed by this task.

## Result and decision

**A supported public restriction that makes every actual Codex action, including native reads, pass through Vardo Core has not been demonstrated for the pinned CLI/app-server. Keep its execution gate closed.** This is a gate decision about the verified integration, not a claim that every possible upstream architecture is incapable of mediation.

There is a concrete source-grounded counterexample to treating the current configuration as Core-only: the effective `view_image` feature is enabled. Its pinned tool planner registers a native handler independently of dynamic tools; that handler resolves the selected executor, obtains its filesystem/sandbox context, queries metadata and reads image bytes itself. It does **not** go through the dynamic-tool callback carrying Core's exact invocation grant. The handler also checks image-model compatibility, so reachability in a particular model's turn is conditional, not observed here.[1][2][3]

This path respects Codex's own filesystem sandbox; it is **not a sandbox bypass or vulnerability**. The mismatch is ordinary Codex-native read authority versus the product invariant that Core owns every action. No image, personal file or tool was read through Codex to demonstrate it. Source inspection is sufficient to refuse the proposed unrestricted turn; it is not mislabelled as a live model trace.

## Fresh safe observations

Machine observation: `2026-12-02T09:41:16Z`; exact results are in `probes/evidence/b003-signed-in.json`.

| Check | Observed result / scope |
|---|---|
| Binary | Official pinned `codex-cli 0.173.0`; SHA-256 `c1b28ffe0db1902e6b4e0c8c7df8c028cd0f4509e248ed13e0008bd3923df6f2` verified by existing launcher |
| Auth | Both fresh `status` and `skills-check` processes: `CHATGPT_LOGGED_IN`, CLI exit 0; no account/email/token fields queried or printed |
| Effective config | `keyring`, forced ChatGPT, `on-request`, `read-only`; source types `user`, `system` |
| Signed-in requirements | Re-read after authentication; non-null requirements object. Only key names and source fingerprint retained; presence is not proof every optional rule is populated |
| Source/config fingerprint | `454f550634d3584dad2e4de3da83cdfe9a4b6a6c9be23dacef9c5bce28c00783`; matches reviewed receipt |
| Skills, forced reload in fresh process | 24 discovered: 18 disabled user, 6 enabled bundled, **enabled_user=0**; exact reviewed inventory/config/source hashes match |
| Bundled active set | `create-statusline`, `imagegen`, `openai-docs`, `review-agent`, `skill-creator`, `skill-installer`; not “no skills” |
| Local optional config | Configured MCP 0, plugins 0; `hooks`, `notify`, `instructions`, `developer_instructions` absent/empty. This is config presence, not a discovery of every managed/cloud hook or connector |
| Features | 226 CLI feature rows captured, with stage and boolean only. Feature enabled ≠ model-visible tool available |
| Integrity | Managed config and skill receipt unchanged; file credentials `auth.json` absent; original real HOME/dedicated CODEX_HOME preserved |
| Execution | Wrapper still unconditionally `BLOCKED`; no execution command added |

Metadata uses the existing checked clean environment, dedicated Git root and RPC allowlist: `initialize`, `config/read`, `configRequirements/read`, `skills/list`. The new probe does not use `skills/config/write`. CLI operations are `login status` via the wrapper, `features list`, and offline version-local schema generation. System/organization requirements are preserved, not overridden to obtain a result. Startup metadata can create Codex's normal internal state; no guarantee of a bitwise read-only state directory is implied.

## Available action-path inventory

Evidence levels below are deliberately separate: **LOCAL_CONFIG** / **FEATURE_METADATA**, **GENERATED_PROTOCOL**, **PINNED_SOURCE**, and **LIVE_TURN (NOT_RUN)**. The generated protocol is a transport surface, not a model tool catalogue. Source planner conditions depend on model, feature, environment and provider capabilities; no unconditional complete per-turn inventory is claimed.

| Path family | Evidence / supported control | Core mediation conclusion |
|---|---|---|
| Dynamic tools | `ThreadStartParams.dynamicTools`, server `item/tool/call`; separate dynamic handler registers/waits for a dynamic result.[1][3] | Suitable candidate Core callback path; **not** a replacement for all native/hosted tools. No callback sent here |
| Shell / resumable execution | Actual `shell_tool=true`, `unified_exec=true`; planner adds `ExecCommandHandler` and `WriteStdinHandler` subject to model/policy. `features.shell_tool` is a supported per-family switch.[1] | Existing native authority; approval is not transfer of execution to Core. Disabling shell alone cannot close native reads |
| Patch / file mutations | Planner adds `ApplyPatchHandler` when model metadata advertises patch support; generated approval family `item/fileChange/requestApproval`.[1] | Conditional native path; read-only/approval controls are not an all-action Core dispatcher |
| Native image read | Actual `view_image=true`; planner and filesystem handler chain above. `features.view_image` individually disables it.[1][2] | **Concrete current unmediated native-read candidate**, independent of shell and dynamic tools |
| Native skill resources | Six bundled skills enabled; app-server installs skill extension with host/executor and optional cloud providers. `skills.read` has an executor filesystem resource route; disabled personal catalogue entries are not filesystem denials.[5][6] | Source-level conditional native-read family; per-turn exposure NOT_RUN |
| MCP tools and resources | Configured MCP 0. Planner has native MCP resource handlers; protocol includes `mcpServer/tool/call`, `mcpServer/resource/read`, reload and OAuth. Configured-server/tool filtering is scoped to MCP.[1][5] | No MCP initialized/listed/called here. A controlled MCP fixture alone would not suppress unrelated native actions |
| Apps/plugins / discovery/install | Configured plugins 0; actual `apps=true`, `skill_search=true`, `skill_mcp_dependency_install=true`. Plugin/app methods appear in generated protocol; native plugin install suggestion and resource selection are conditional.[1][5] | Empty local lists do not prove an empty authenticated hosted/provider catalogue |
| Hosted web / image generation | Web config is null (not an explicit disabled value); actual image-generation feature true. App-server installs corresponding extensions.[5] | Model/provider-dependent, not exercised; no claim these routes reach Core |
| Browser/computer / in-app browser | CLI feature metadata reports true for browser/computer/in-app families; generated schema/config have their control surfaces | Availability and per-turn wiring UNKNOWN; flags alone do not prove runtime availability or Core ownership |
| Delegation / agents | `multi_agent=true` (deprecated), `multi_agent_v2=false`; planner has conditional collaboration handlers.[1] | Child inheritance/restriction completeness not demonstrated; no agent spawned |
| Code Mode / tool search | `code_mode=false`, `code_mode_only=false`, `code_mode_host=true` | Host flag does not mean Code Mode was used; no code execution or simulated backend injection |
| Hooks / notify / instructions | Local config presence false; hooks feature true; protocol exposes `hooks/list` | No hook discovery/execution requested. No claim config emptiness disables every managed hook |
| App-server **client** fs/process/search | Generated `fs/readFile`, `fs/readDirectory`, metadata/write/copy/remove/watch; `command/exec`, process spawn/stdin/kill; `thread/shellCommand`, fuzzy search and environment APIs | Separate client-owned routes, **not automatically model tools**. Existing metadata wrapper cannot send them; do not expose them directly to renderer/model |
| Thread/history/context/realtime | Generated thread resume/fork/read/inject/sample, memory and realtime methods | Potential context/continuation surfaces, not permission grants; none called. Old session reuse after revoke remains a separate provider integration requirement |

Full protocol method/field names and all feature rows are machine-readable in the evidence. No account identifiers, actual personal skill paths, descriptions, instruction contents, raw config values or credentials are recorded.

## Restrictions examined: what they do not prove

1. **`read-only` / named permissions profiles / `on-request`:** these constrain Codex-owned authority. A native handler performing an allowed filesystem read with its own sandbox context still bypasses Vardo's action broker in the architectural sense; it need not request a dynamic callback.[2]
2. **Individual feature switches:** shell and image can each be omitted by their supported planner feature conditions. We did not change those flags or silently broaden/replace managed policy. They do not constitute a verified complete allowlist for patches, skill resources, hosted tools, extensions, delegation and future model capabilities.[1][5]
3. **Dynamic tools:** they are appended to the registry after native/extension tool construction. Supplying only a Core fixture dynamic tool does not demonstrate that it is the only executable tool.[1][3]
4. **There really is an upstream `ToolPolicy.allowed_tools`:** it is a Rust extension-data startup ceiling, defaults to `None`, and must be provided by the embedding host before a thread/resume. Do not ignore this evidence or claim Codex has no allowlisting mechanism anywhere.[4] However, the pinned generated public `ThreadStartParams`/`TurnStartParams` do not expose this field. The pinned config schema's `ToolsToml` has only `experimental_request_user_input`, `update_plan`, `web_search`; its registry config has only collision-error and turn-tool-metadata settings; root config has no `allowed_tools`, `disabled_tools` or `tool_policy`.[7] No supported public CLI/app-server mapping to the Rust ceiling was established. No custom build, hidden/private field, undocumented flag, backend-response substitution or source modification was attempted.
5. **`selectedCapabilityRoots`, runtime roots, disabled plugin IDs, MCP/app filters:** public schemas contain such scoped selectors; none is evidence that all native tools become Core callbacks. Their existence is not silently treated as a universal all-tool ceiling.
6. **Requirements:** signed-in requirements are re-read and fingerprinted. No organizational policy is disabled or replaced. Absence of a demonstrated public control is a blocker, not authorization to bypass restrictions or start a “harmless” model turn.

**Concrete blocker:** preserve subscription auth and the pinned binary, but obtain a documented/version-matched public all-action ceiling or equivalent supported architecture, including native reads and all extension/child/hosted routes, and demonstrate it **before** any live turn. Merely adding Core tools, disabling shell, observing an empty MCP list, or using a prompt saying “use only Core” is insufficient. A custom Rust embedding would be a different integration decision requiring separate approval/evidence, not a completed CLI gate.

## Separate Core-only fixtures — not a Codex live model

`probes/evidence/b003-core-fixtures.json` records actual Node test output and SHA-256 values for inspected Core/test files. These use a loopback **synthetic HTTP responder** and real fixture files or direct Core contracts. No synthetic provider response is injected into Codex.

- Selected Core round-trip/denial/argument validation/file scope/cancellation/context/capability epoch tests: **9 passed**. Includes completed synthetic responder → Core read → synthetic response → exact-preview approved output, denied writes, cancellation during provider request and pending approval, late approval blocked.
- Contract/source-revocation/rotation suite: **14 passed**. Source revoked during the first synthetic HTTP request prevents the second request and write. New B003 rotation fixture creates a new Core session, rejects the prior invocation on the new channel (`UNBOUND_INVOCATION`) and on the invalidated old channel (`STALE_EPOCH`); current-session fixture dispatch succeeds once.
- Launcher/auth boundary unit suite: **19 passed**, including method allowlisting, changed config/binary/skills receipt refusal and intercepted auth-only dispatch.
- Final broad repository `npm test`: **63 passed, 0 failed/skipped**; output saved in `probes/evidence/b003-regression.json`. It does not automatically include the new probe-local rotation test, which was run explicitly above.

An earlier broad Core/contracts run during concurrent Core editing had 32 pass / 1 failure: folder-replacement fixture expected `SCOPE_DENIED`, observed `SOURCE_UNAVAILABLE`. No B003 changes were made to Core or that test. The later full 63-test repository run passed after concurrent changes. This transient failure is not hidden or reclassified as a pass.

**Live Codex model → Core fixture → response, live denial/cancel, provider-side source revocation and Codex session rotation: all NOT_RUN.** Core fixture success does not prove upstream provider-session disposal, old-history exclusion, cancellation settlement or live all-action mediation.

## Reproduction

No login command is part of this procedure:

```sh
scripts/vardo-codex status
scripts/vardo-codex skills-check
/usr/bin/python3 -I probes/b003_signed_in_probe.py
/usr/bin/python3 -I scripts/vardo-codex-test.py -v
node --test --test-name-pattern='real tool round-trip|denial and non-boolean|complete argument|model read is bound|cancelled approval|abort during provider|never-resolving approval|contextEpoch changed|capabilityEpoch changed' core/run.test.mjs
node --test tests/contracts.test.mjs tests/context-revocation.test.mjs probes/b003_session_fixture.test.mjs
npm test
git diff --check
```

The signed-in probe needs network access only to fetch official pinned source/tree metadata for provenance checks. It fails closed on unknown auth/config/skills/source/schema formats. It does not automatically rebaseline state. Initial development probe attempts failed closed on the legitimate dotted feature name `guardianv2.thread_context`; parser corrected to accept dots, then the complete probe passed. Source markers were verified against actual pinned content, not inferred spellings.

## Files and scope

Created `probes/b003_signed_in_probe.py`, `probes/b003_session_fixture.test.mjs`, B003-only evidence files and this report. Existing launcher/scripts, Core, desktop, backlog, ADR and M0 report were not edited by this task. Concurrent Core/desktop changes and pre-existing `IDEA.md` were preserved. No commits. No new login request. No secret output.

## Sources

[1] https://raw.githubusercontent.com/openai/codex/rust-v0.173.0/codex-rs/core/src/tools/spec_plan.rs
[2] https://raw.githubusercontent.com/openai/codex/rust-v0.173.0/codex-rs/core/src/tools/handlers/view_image.rs
[3] https://raw.githubusercontent.com/openai/codex/rust-v0.173.0/codex-rs/core/src/tools/handlers/dynamic.rs
[4] https://raw.githubusercontent.com/openai/codex/rust-v0.173.0/codex-rs/ext/extension-api/src/tool_policy.rs
[5] https://raw.githubusercontent.com/openai/codex/rust-v0.173.0/codex-rs/app-server/src/extensions.rs
[6] https://raw.githubusercontent.com/openai/codex/rust-v0.173.0/codex-rs/ext/skills/src/tools/read.rs
[7] https://raw.githubusercontent.com/openai/codex/rust-v0.173.0/codex-rs/core/config.schema.json
