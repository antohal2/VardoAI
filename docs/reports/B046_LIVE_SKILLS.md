# B046 — live LM Studio skills vertical (partial independent proof)

## Verdict and scope

**PASS for the exercised slice; B046 remains partial.** Built and exercised the actual packaged macOS arm64 app using the accepted fixed builtin portion of B045 and B051 Skills action-policy leases. One explicitly selected, authorized, project-bound pinned skill reference reached real local LM Studio, which chose the inert builtin; its actual worker result returned unchanged to the model and produced an approved, verified Markdown artifact.

This does **not** close the broader B045 dependency, general external-module/model-tool integration, skill-script model dispatch, MCP, Codex, or the remaining provider/skill matrix. No arbitrary shell or remote tools were exposed or used in the live scenario. No commits, backlog or M0 edits were made by this lane; existing working-tree changes were preserved.

## Implemented boundary

- Added a one-shot checkbox beside the existing Skills resource selector: explicitly include the selected `references/` or `assets/` resource in the next **result** task. Project changes clear it; submitting consumes it. Proposal mode does not accept this option.
- `Skills.authorizeContext` accepts at most one exact `{id,path}` selector, rejects extra authority fields/traversal/inactive or cross-project selectors, and authorizes instruction and selected resource separately. The private freshness lease pins project activation, package revision, resource handle and content hash. Activation is not action consent.
- The Core host journals authorized resource identity and supplies its bytes only as untrusted user-role data. Links and `allowed-tools: all` do not select resources, add tools, or grant rights. The unselected reference marker was absent from **every** actual provider request.
- The fixed builtin SDK action digest includes skill/resource identity metadata, not content-derived authority. Core now rechecks the Skills lease inside the final synchronous module authorization guard, including after the durable dispatch intent and before worker IPC. This closes a gap exposed by the new red tests: previously a revision/revocation at that point could still dispatch the worker and only fail afterwards.
- Existing provider-send and write freshness checks remain. Markdown adds pinned skill/resource provenance alongside the actual module result lineage and project-source provenance. The Artifact record retains its existing project-source lineage contract; skill provenance is in the Markdown, `skill:Context`/`skill:Read` records and immutable module action settings, not misrepresented as a Files source.

The selected resource is bounded by the existing import limits (64 KiB text resource, 1 MiB package). Package freshness verification still reads/checks the bounded installed package; this is **not** a claim that only the selected resource is opened internally. Only the instruction and explicitly selected reference are transmitted.

## Real packaged observations

Evidence: `B046_LIVE_SKILLS_EVIDENCE.json`; independent recheck: `B046_LIVE_SKILLS_VERIFICATION.json`. The complete wire capture was parsed in a separate process, decoded from Base64, hashed again, and joined to actual SQLite, packaged sources/physical SDK resources, worker output and disk readback. This is capture **at main-process fetch**, not packet capture.

- Actual model: `qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive`, loopback `127.0.0.1:1234`.
- **11 packaged cases; 6 actual completion requests; 2 actual worker dispatches; 1 completed model-to-artifact run.** The second worker dispatch belongs to the deliberate post-worker revision case and is not counted as a completed inference/artifact.
- Successful worker output and final model prose: **30 Unicode characters, 2 lines** from the exact selected reference including newline/globe. Actual tool-result bytes equal `JSON.stringify({output: actualWorker.output})`.
- Successful run: `a7590e13-7b10-4b71-b266-0f63de06f17d`.
- Disk artifact: `/Users/apetrenko/.hermes/cache/scratch/b046-live-4xhABY/Project/source-result-a7590e13-7b10-4b71-b266-0f63de06f17d.md`.
- Artifact SHA-256: `bd3875a280618997737e71d5883046c895925e8d24cd1cb35a7efd16a8abdf75`.
- Skill revision: `f7f91b11425486e73406fe5cdcc4f536ff4537f421f0b81f5406fc5f3575c5cc`.
- Reference SHA-256: `763baaee53c2d2b736748d072f90ed61575975ac71ff18a8071df96eb30dfb97`.
- Packaged ASAR SHA-256: `1fe3408de90bb9579323a8b488087d88428327a79cbebea17f66c6e1597f4d5c`.

| Packaged case | Observed result |
|---|---|
| Import / activation decline then accept | Disabled import; separate native trust; project-only activation |
| Existing resource-read form | Core pinned handle/hash; exact reference bytes; data-only |
| Live resource → inert builtin → result | 2 real requests, 1 worker, exact authorized save and artifact readback |
| Decline resource read | 0 provider requests, 0 workers, no artifact |
| Decline model tool | 1 real tool-choice request, 0 workers, no artifact |
| Revoke skill using UI during held tool consent | Stopped; 1 request, 0 workers, no artifact |
| Revise managed reference during tool consent | `SKILL_CHANGED`; 1 request, 0 workers, no artifact |
| Revise immediately after actual worker result lineage | Worker success retained; no second provider request or artifact |
| Revise during resource consent | `SKILL_CHANGED`; 0 provider requests, 0 workers |
| Other project | Skill inactive; read rejected; no new model request |
| Restart | Artifact/history and exact readback retained; import not silently reactivated |

Every offered initial tool catalogue was exactly `files_read` + `text_summarize`; final requests offered no tools. No Terminal observations or MCP events occurred. Core file-write receipts, module action digests, operation IDs, success receipts, tool-result bytes and artifact disk identity/hash were independently matched.

## Reproduction / targeted verification

```sh
node --test tests/module-core.test.mjs tests/live-skills.test.mjs tests/lm-broker.test.mjs tests/skills.test.mjs tests/policy-alignment.test.mjs core/run.test.mjs
node --check desktop/main.cjs
node --check desktop/ui.js
npm run package
node tests/live-skills-packaged.mjs
node tests/verify-live-skills-evidence.mjs
codesign --verify --deep --strict dist/VardoAI-darwin-arm64/VardoAI.app
git diff --check
```

**66/66 targeted tests PASS**, no failures/skips/cancellations. New tests were run red first: missing selected-resource support, unchecked selectors, and revision/revocation after dispatch intent failed; the implementation then passed. Packaging and deep/strict signature verification passed. The deterministic HTTP tests are fixtures, not counted as live inference.

Follow-up verification explicitly requested the canonical full suite, superseding the initial targeted-only scope: `npm run test` completed with **320/320 PASS**, zero failures/cancellations/skips, exit 0. No repair was required. The tool recorded fresh full-scope passing verification evidence for this workspace.

**Synthetic / injected:** isolated authored projects and skill; native picker and exact consent responses; held dialogs; deliberate managed-resource revisions; forwarding fetch/worker observers and a forwarding SQLite-record observer used for the post-worker mutation. The model responses, worker output, Core execution, native file effects, receipts and disk readback are real. No existing documents, credentials, private profiles or production resources were used. Native consent delivery is injected, not a claim of manual human sheet acceptance.

## Files / issues

Changed: `core/skills.mjs`, `core/module-broker.mjs`, `core/run.mjs`, `desktop/main.cjs`, `desktop/ui.js`, `desktop/index.html`.

Created: `tests/live-skills.test.mjs`, `tests/live-skills-packaged.mjs`, `tests/verify-live-skills-evidence.mjs`, this report, and the two B046 evidence/verification JSON files. The existing packaging script was used without changing its allowlist.

No live transport or packaging blocker occurred. Initial independent-verifier comparisons exposed two representation differences (UI-only `active` decoration and SQLite null-prototype rows); the verifier now explicitly checks/removes only that decoration and normalizes row prototypes without changing values. No evidence or acceptance condition was weakened.

Workers remain trusted executable code, **not an OS sandbox**. Restarted historical artifact viewing does not reactivate skills or grant future model context. Automated resource discovery, general skill execution, other providers and the broader B045 dependency remain open.
