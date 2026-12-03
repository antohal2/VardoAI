# Independent installed-module model integration (priority 2)

## Result

**PASS — real post-build installation, current manifest catalogue, model → Core → independent worker → actual tool results → checked Markdown.** No module-specific Core branch, no fixture baked into the application, no script/Terminal/MCP regression lane was run.

Isolated reviewed build:
`/Users/apetrenko/.hermes/cache/scratch/vardo-installed-model-review/VardoAI-darwin-arm64/VardoAI.app`

app.asar SHA-256: `a7f709984a9ef39c9fc2de54c5588d71e37f11e3c2b4b393205c04306bc0b219`.
The authored module was physically created **after** this archive; archive unchanged throughout installation/execution. Packaging performed only into this scratch output; parent owns final packaging/commits/historical evidence.

Evidence:
- `INSTALLED_MODULE_MODEL_EVIDENCE.json`: 8 focused cases, 9 real LM Studio requests, 3 actual independent-module calls, 2 checked Markdown artifacts, **0 Terminal effects**.
- `INSTALLED_MODULE_MODEL_VERIFICATION.json`: provider-free independent SQLite/disk readback, provider call IDs/argument/result joins, exact SDK action/schema/revision/installation digests, final model text versus saved Markdown, current runtime-source hashes versus exercised package. No new provider requests.
- Positive multi-round run actually called the independently installed tool twice, with distinct model call IDs under one Run, then saved Markdown reporting `MODULE ONE` and `MODULE TWO`. The separate ask-accept run reported `MODULE ONE`.
- Native install trust, activation trust and action permission are separately observed. Installed bytes alone start no worker. Declined activation exposes no model authority. Ask rejection, deny, cancellation during held consent, and revoke during held consent produce zero worker calls/derived artifacts; late accept cannot resume dispatch.

## Implemented boundary

- Main-only `installed-model-modules.mjs` owns session/project activation and pinned worker/installation/revision leases. Activation uses a separate native trust prompt; exact revision/project/epochs are checked after consent. Project change, revoke, update and shutdown invalidate authority; restart never restores activation. Late activation approval is fenced by a generation counter.
- `installed-model-host.mjs` exposes only activate/revoke for a host-selected project and an installed ID; actual IPC sender/main frame continues through the existing trusted binding. Module UI activation is independent.
- `createInstalledModelTools` derives the tool aliases and JSON schemas from the authorized current worker manifest, not from renderer/provider fields. No module ID/tool name is hardcoded in Core. Unit fixtures use different arbitrary IDs/tool names from the packaged fixture.
- Only complete modules with **1–8 read tools, no declared capabilities** enter this bounded family. Mixed/changing/capability-bearing manifests are rejected, not silently broadened. Worker code is explicitly trusted ambient executable code, **not an OS sandbox**.
- Each invocation validates the full schema/args through the shared SDK broker, checks `module_model_invoke` policy, binds optional exact consent to the SDK action digest, and repeats project/epochs/cancellation/trust/revision/expiry checks before dispatch and after result/journaling.
- The existing common model loop gains an opt-in bounded installed family: at least one, at most **3** sequential calls, exactly one call per turn, unique bounded IDs, no retry after rejection. Only selected installed schemas are offered (no Files/builtin/Terminal/MCP catalogue). Early final output is allowed only after an actual tool result; exhaustion forces one tool-free completion. All verified result lineages are included in Markdown.
- Limits: catalogue 32 KiB, model arguments 16 KiB, each published tool result 32 KiB, exact-consent/invocation budget 30 s, existing worker/provider deadlines and provider token/response bounds retained.

## UI / reproduction

Install a prebuilt local package in Modules → activate it separately **for model** → select it in the active module selector → choose the installed-module model family. `module_model_invoke` has separate allow/ask/deny policy controls. No production test bypass flags were added.

```sh
# Parent can replay against its actual final executable without rebuilding it:
node tests/installed-module-model-packaged.mjs /absolute/final.app /absolute/evidence.json
node tests/verify-installed-model-evidence.mjs /absolute/evidence.json /absolute/final.app /absolute/verification.json

# Focused deterministic tests use real installers/workers/native Files helpers;
# only their model responses are authored fixtures, unlike the live evidence:
node --test tests/installed-model-tools.test.mjs tests/installed-model-loop.test.mjs
```

The focused unit set passes **11 tests**: generic manifest/SDK provenance, trust separation, schema/forged selector denial, policy denial, held revoke, epochs/cancel/project changes, late activation revoke/switch, restart reset, unsupported capabilities/effects, two-round result joining, three-call hard cap, replayed IDs, malformed args, and post-result cancellation. RED was observed before implementing the registry and multi-round loop. Full `npm test` also passes **447/447**, zero failed/cancelled/skipped (`INSTALLED_MODULE_MODEL_TESTS.json`, actual process `proc_053a61ea97de`).

## Changed files

Production: `core/model-tools.mjs`, `core/run.mjs`, `core/policy.cjs`, `desktop/main.cjs`, `desktop/preload.cjs`, `desktop/ui.js`, `desktop/index.html`; new `desktop/installed-model-host.mjs`, `desktop/installed-model-modules.mjs`.

New focused fixtures/tests/harness/verifier: `tests/installed-module-fixture.mjs`, `tests/installed-model-tools.test.mjs`, `tests/installed-model-loop.test.mjs`, `tests/installed-module-model-packaged.mjs`, `tests/verify-installed-model-evidence.mjs`. Reports only; no global backlog/README/history/accepted background evidence changed.

## Limits and issues

This does **not** make arbitrary module code OS-isolated or enable changing/external tools, declared capabilities, arbitrary resource handles, executable selection, unrestricted autonomous agents, remote installation authenticity or credentials. A manifest is a dispatch contract, not proof code is harmless. No third-party module was downloaded/executed.

Cross-project, restart, activation-race, epoch, malformed/replay and round-limit checks are deterministic real-worker tests; their model replies are synthetic and are not claimed as live model acceptance. The live packaged matrix is the explicitly bounded 8-case lane above. Generic UI/API changes are not present in the immutable historical review-sequential app; parent must package the combined tree to deliver them.

One verifier attempt initially compared SQLite null-prototype rows directly to parsed JSON; it was corrected to normalize serialization, without relaxing any data/content assertions. No live evidence was regenerated to bypass this verifier issue. No accepted script scenario was re-proved.
