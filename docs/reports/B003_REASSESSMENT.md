# B003 — pinned Codex tool-boundary reassessment

**2026-12-02, actual Mac / arm64. Verdict: execution remains BLOCKED; B003/M0 are not PASS.**

`view_image` **can be disabled through a supported invocation-local switch**. That is not the missing universal Core-only allowlist. No supported public CLI/app-server mapping to the upstream startup `ToolPolicy.allowed_tools` was established for **0.173.0**. No model turn, thread, Core callback, Codex action, login or credential lookup was requested in this reassessment.

## Scope and fresh local evidence

Read `B003-B004.md`, `B003_LOGIN.md`, `B003_HOME.md`, `B003_AUTH_ONLY.md` and `B003_SIGNED_IN.md` before probing. The signed-in report remains the authentication evidence; its earlier successful status/skills checks were **not repeated**. Authentication and complete action mediation remain separate gates.

- Reverified installed `codex-cli 0.173.0`, binary SHA-256 `c1b28ffe0db1902e6b4e0c8c7df8c028cd0f4509e248ed13e0008bd3923df6f2`.
- Executed only version/help, `features list`, and ordinary/experimental `app-server generate-json-schema`. All exited **0**. No app-server RPC session was started.
- Used the existing launcher's checked binary/cwd and clean child environment (`HOME`, dedicated `CODEX_HOME`, fixed `PATH`, `TMPDIR`, `LANG`), not personal Codex configuration or inherited provider credentials. Managed config and skill receipt matched before/after. No persistent feature/config writes, profile changes, installation, version replacement or policy weakening.
- Only repository file written by this task: this report. Existing dirty files were preserved; no code, backlog, M0 or commits changed. Offline schema/help evidence is retained temporarily at `/Users/apetrenko/.hermes/cache/scratch/b003-reassessment-rbiv8c90/evidence.json`; schema directories are beside it. Scratch evidence is not a permanent acceptance receipt.

### Supported feature disabling — verified, not hypothetical

The pinned top-level and app-server help expose `--disable <FEATURE>` as invocation-local `features.<name>=false`. In contrast, `features disable <name>` writes configuration and **was not used**. With the pinned binary:

```text
--disable view_image --disable shell_tool features list
  view_image  stable  false
  shell_tool  stable  false
features list                         # separate fresh process, no overrides
  view_image  stable  true
  shell_tool  stable  true
```

This proves accepted/effective flag metadata and no persistent toggle, **not an exercised model registry**. Official config reference documents both switches; pinned planner guards image registration with `Feature::ViewImage` and shell registration with `Feature::ShellTool`.[1][9] The image handler otherwise reads through the selected executor filesystem with its sandbox context, not Core's dynamic callback. This is native sandboxed authority, not a sandbox vulnerability.[12]

Dynamic tool registration is a separate subsequent path (`append_dynamic_tool_runtimes`, then `register_external`); those two feature guards do not suppress it structurally.[1] **Runtime preservation of an approved Core callback is NOT_RUN**, not claimed from metadata/source alone.

## Per-session allowlist investigation

| Evidence | Verified finding / limit |
|---|---|
| Locally generated ordinary + experimental schemas | Experimental `ThreadStartParams` has `dynamicTools`, free-form `config`, and `selectedCapabilityRoots`; ordinary export omits `dynamicTools`. Start/resume/fork/turn expose no named `allowedTools`, `allowed_tools` or `toolPolicy` input. A free-form config map is not proof that arbitrary security keys are implemented. |
| Pinned configuration schema | No root `allowed_tools`, `disabled_tools` or `tool_policy`. `ToolsToml` contains only `experimental_request_user_input`, `update_plan`, `web_search`; `ToolRegistryConfigToml` only collision-error and turn-tool-metadata controls. No general native-tool allowlist here.[3] |
| **Actual upstream allowlist exists** | Rust `ToolPolicy.allowed_tools: Option<Vec<ToolName>>`, supplied through `ExtensionDataInit` **before** thread creation. `None` means ordinary selection; empty means no tools. The policy is captured once and must be supplied again on resume; namespaces/generated tools matter.[2][5] |
| Enforcement and preservation candidate | Registry registration filters by `ToolPolicy::allows`; hosted specs are filtered too, and dynamic tools enter the same registry. An embedding-host ceiling naming only an exact Core callback is therefore a source-supported candidate, **not a tested CLI configuration**.[1][4] |
| Public transport mapping search | Retrieved the complete official tagged source archive; validated cited source bytes against GitHub's non-truncated tag tree (`fcff6f6317b59220fa4a928b10c8f75cc706960d`). Literal Rust-symbol scans found no app-server injection of the general `ToolPolicy`; production `allowed_tools` uses were in the extension API and internal reviewer implementations, not a public request/config adapter. Scoped app policy symbols are different. This supports “no mapping established,” not a mathematical impossibility claim.[2][5] |
| Upstream tests | `managed_threads_tests.rs` demonstrates host-side insertion before startup and resistance to later replacement using synthetic responses. Inspected only; **not built/run here**, and not a subscription inference or Core integration result.[8] |
| Current official docs | OpenAI app-server documentation recommends version-local schema generation; config reference documents family/scoped controls, not the missing general native-tool ceiling. Both official URLs redirected to ChatGPT Learn. Mutable documentation is context, not a substitute for pinned behavior.[9][10] |

Experimental schema SHA-256:

```text
ThreadStartParams   1d41b8b95bcd810592eb66a1f2a12479543b3f50b9e5fc4a46c860c44333205c
TurnStartParams     230cfc155a9e682ea0527f296e0ffcba992b2c4c03fff68d1a4d90618bf3c29f
ThreadResumeParams  462e7749c0ba1d3355850f495d9a7fb7763edae624ab185dbc9bc59aaf799655
ThreadForkParams    9c85b0347ef12c9a7eef7f08b3710d859569a16414bdf0f18254b0c42560a47e
```

## Why disabling the image and shell families is insufficient

- **Patch:** registration depends on model `apply_patch_tool_type`, not the shell/image guards. `apply_patch_freeform` is explicitly a **removed compatibility flag**; its false value is not a patch-disable guarantee.[1][11]
- **Other native/extension reads and actions:** app-server installs skill, MCP/plugin, web-search and image-generation extensions. Skills include executor-backed resource reads. Disabling image/shell or personal skill catalogue entries does not establish that these families are absent or routed through Core.[6][7]
- **Scoped selectors:** capability roots select runtime capability roots; app/MCP tool filters and disabled plugin IDs have their own scopes. No complete native/hosted/child-action ceiling follows from those selectors or empty local catalogues.[3][10]
- **Sandbox/approval and transport:** read-only permission is not per-read Core authorization. Client `fs/*`, process and command APIs are separate transport surfaces, not automatically model tools; keep the host RPC allowlist closed rather than exposing the transport.[10][12]

No prompt-only restriction, invented config key, reviewer-identity spoofing, model-catalog substitution, private API, credential export, API fallback or sandbox relaxation was used. Full effective per-turn inventory, child inheritance, live callback/denial/cancellation/revocation remain **NOT_RUN**. Earlier Core fixture passes are not relabelled as Codex evidence.

## Concrete safe next option

**Keep the existing execution gate closed and request a version-specific upstream/public integration answer**: “How can a 0.173.0 app-server host supply the immutable `ExtensionDataInit` → `ToolPolicy.allowed_tools` ceiling through a supported public interface, retaining only an exact dynamic Core callback, including on resume/fork/child execution?” Require a documented request/config mapping plus enforcement coverage for native, extension, generated and hosted tools **before authorizing any model turn**. No new login is needed for this question.

If that mapping is unavailable, the next decision is separately approving a different official-source Rust embedding investigation; it is **not** a completed pinned-CLI gate and no build/install is authorized by this report. Under the present no-code/no-version-change scope there is no verified safe live-turn experiment to run.

Initial source fetches for two legacy Rust paths returned 404; resolved through the official tag tree and source archive, without guessing replacement evidence. No other execution blocker was hidden.

## Sources

[1] https://raw.githubusercontent.com/openai/codex/rust-v0.173.0/codex-rs/core/src/tools/spec_plan.rs
[2] https://raw.githubusercontent.com/openai/codex/rust-v0.173.0/codex-rs/ext/extension-api/src/tool_policy.rs
[3] https://raw.githubusercontent.com/openai/codex/rust-v0.173.0/codex-rs/core/config.schema.json
[4] https://raw.githubusercontent.com/openai/codex/rust-v0.173.0/codex-rs/core/src/tools/registry.rs
[5] https://raw.githubusercontent.com/openai/codex/rust-v0.173.0/codex-rs/core/src/session/session.rs
[6] https://raw.githubusercontent.com/openai/codex/rust-v0.173.0/codex-rs/app-server/src/extensions.rs
[7] https://raw.githubusercontent.com/openai/codex/rust-v0.173.0/codex-rs/ext/skills/src/tools/read.rs
[8] https://raw.githubusercontent.com/openai/codex/rust-v0.173.0/codex-rs/core/tests/suite/managed_threads_tests.rs
[9] https://developers.openai.com/codex/config-reference
[10] https://developers.openai.com/codex/app-server
[11] https://raw.githubusercontent.com/openai/codex/rust-v0.173.0/codex-rs/features/src/lib.rs
[12] https://raw.githubusercontent.com/openai/codex/rust-v0.173.0/codex-rs/core/src/tools/handlers/view_image.rs
