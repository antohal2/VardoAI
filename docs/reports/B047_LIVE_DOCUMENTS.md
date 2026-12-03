# B047 — live LM Studio analysis of selected documents

## Verdict

**PASS for the exercised selected-document vertical. B045 remains OPEN; this is not full provider/module acceptance or MVP acceptance.** Real packaged macOS UI, existing Core Files authorization/native extraction, actual local model inference, separately approved native Markdown creation, durable artifact registration and independent disk/SQLite/wire readback were exercised for PDF, DOCX and XLSX.

No commits or global backlog/M0 edits were made by this lane. Existing working-tree and parallel schedule-lane changes were preserved. The test package was built at a **private output path**, not the shared `dist` or any schedule-lane package/profile:

```text
/Users/apetrenko/.hermes/cache/scratch/b047-private-package/VardoAI-darwin-arm64/VardoAI.app
```

## Implementation / UI use

1. Choose a synthetic project folder, select the available local LM Studio model, and explicitly add the selected `.pdf`, `.docx` or `.xlsx` as a project source using the existing source controls. Source grants retain canonical-path/root identity, no-link and explicit-restore checks; macro-enabled extensions are not enabled.
2. Enter that exact relative file in the existing task file control, choose **result** mode and submit a task. The host routes documents to `core/document-run.mjs`. Proposal editing, custom destinations and selected skill resources are refused for this lane. No model tools are offered.
3. Core separately authorizes bounded read-only extraction through the existing Files service and native parser. Only the selected document's emitted supported units and extraction metadata are sent as untrusted user-role data. Other enabled documents, text sources, skills, history and other-project content are not assembled into this document request.
4. Exact source ID/project/model binding, roots, epochs, current policy and expected content revision are checked again before transmission and before derived creation. A trusted Files verification continuation initiates transport synchronously after the final authorized source snapshots, avoiding an unguarded caller `await` gap. Derived writes keep the existing final synchronous native source checks after consent.
5. The model returns Markdown; Core adds canonical per-unit locators, source revision, status, completeness, truncation and warnings, with an explicit statement that unread contents remain unknown. The existing Files writer authorizes exact bytes and creates a new `.md` without replacement. Artifact metadata retains the same partial/complete extraction bounds; it does not relabel partial input as complete comprehension.
6. Existing history displays extraction bounds and source-aware artifact controls. Open the artifact for a separately authorized current-source-validated readback. A historical receipt is not a renewed source grant.

The adapter's existing default completion budget stays 2048 tokens for other lanes. This document lane explicitly requests a bounded **8192-token** completion budget; unfinished responses still fail closed. Native extraction limits, formula/cache behavior, omission handling and no-OCR/no-editing behavior remain the existing B022 implementation.

## Live evidence

- Model: `qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive`; endpoint `http://127.0.0.1:1234/v1`.
- Evidence: `B047_LIVE_DOCUMENTS_EVIDENCE.json`; independent verifier output: `B047_LIVE_DOCUMENTS_VERIFICATION.json`.
- Final evidence recorded at `2026-12-02T19:27:44.842Z` (December 3 in the conversation's UTC+07 timezone).
- **14 packaged cases, 7 actual completion requests, 5 completed model-to-artifact runs.** The other two requests completed real inference but deliberately lost source authorization/freshness before writing; neither produced an artifact.
- Final synthetic project/profile root: `/Users/apetrenko/.hermes/cache/scratch/b047-live-2WP8i4`.
- Private packaged ASAR SHA-256: `d905157cd075d5eab112a16eac3c516f8524aaecd6b0139847f398a1ce3554c0`.
- Evidence SHA-256: `9964e03c196c818283940f61efa4c1081abc474c4a2537207849d08c0bc54cca`.

| Packaged case | Observed result |
|---|---|
| Two-page text PDF | Actual marker, 41 units on Page 1 and 9 on Page 2; supported text extraction complete |
| Mixed text/no-text PDF | Actual 27-unit value on Page 1; `PAGE_NO_TEXT` on Page 2; partial and unread/unknown explicitly disclosed |
| DOCX main body + flattened table + omitted header | Actual 18 and 7 boxes with extraction Paragraph 1/2 citations; `OMITTED_PART` and `TABLE_STRUCTURE_FLATTENED`; header content not transmitted or invented |
| XLSX visible/hidden sheets and missing formula cache | Actual `12.5`, cached `25`, source sheet/cell citations, hidden `B2`; `FORMULA_NO_CACHE` at `Visible!D1`, result unknown, no recalculation |
| PDF without text layer | Zero model requests, no analysis artifact |
| Decline extraction consent | Zero model requests, no analysis artifact |
| Revise authored source after durable extraction snapshot | Revision conflict before provider, zero requests/artifacts |
| Revoke source through UI during pre-provider validation consent | Stopped, zero requests/artifacts |
| Revise source during exact write consent after live inference | One real request retained; revision conflict, no write/artifact |
| Revoke source through UI during exact write consent | One real request retained; stopped, no write/artifact |
| Forge old project folder while another project selected | Rejected before provider |
| Attempt Files Markdown write into other project's root | `SCOPE_DENIED` before effect; target absent |
| Second project's actual PDF analysis | Separate source marker and artifact; every request excludes all other document/project/unselected markers |
| Restart | DOCX artifact read back exactly through UI; revoked PDF source remains revoked; new submission rejected without provider traffic |

Successful output filenames are `*-analysis-<runId>.md`. Full paths/hashes are in the verification JSON. Representative per-format results:

| Input | Run ID | Artifact SHA-256 |
|---|---|---|
| PDF | `185f65c4-1c4f-483a-9de8-72b33caccaf9` | `ce504952ee7b687d97de4c10ddd532c1cb3d162ce0a6e3828ccf3361651d0074` |
| DOCX | `1346576b-d22b-421a-b8af-057f3cd466b4` | `969dfb1ba414ecda0bc9cc92548ad450f2eba8859fb4011f502557179cbcf2fd` |
| XLSX | `61f8aeec-70f3-4fc1-8899-2c4d05a1a4bd` | `ff7a291cfb02e219ad9c5c37d6597a9331e9a81e1a78e9c93b75df1b72c73013` |

## Independent verification

A separate Node process parses the **complete** evidence JSON, decodes every request/response Base64 body, compares exact UTF-8 bytes and SHA-256, verifies HTTP 200 / `finish_reason: stop`, and re-queries the real read-only SQLite database. It compares all saved journal/run/source/connection rows, joins extraction invocation/success receipt/native snapshot hash to the exact transmitted document, checks the selected-marker exclusion matrix, and joins exact approved Markdown bytes/action digest to the write invocation/success receipt, artifact lineage and fresh disk content.

All actual initial requests offered `tools: []` and `tool_choice: none`. The journal contains no Terminal, MCP or model-tool events. Native source and output hashes were independently reread. The known UI-only artifact `eventType` decoration is checked and removed before comparison with the durable Artifact payload; no provenance fields are discarded. Natural-language checks accept equivalent `Sheet!Cell`/`Sheet:Cell` citations and equivalent no-recalculation wording; byte/hash/receipt comparisons remain exact.

**Synthetic / injected:** locally authored benign documents and markers, native picker/consent responses, held dialogs, authored-file revision timing, UI revocation, and passive forwarding fetch/native-helper/SQLite observers. Model inference and native file effects were not replaced. Capture is **at main-process fetch**, not packet capture or a whole-machine network audit. Only the loopback LM endpoint was allowed by the capture harness; no document-driven external transport was made. No production documents, credentials or existing user profiles were read.

## Tests / reproduction

```sh
node --test tests/live-documents.test.mjs tests/artifacts.test.mjs tests/documents.test.mjs tests/lm-broker.test.mjs core/run.test.mjs
node --check desktop/main.cjs
node --check core/document-run.mjs
node scripts/package.mjs --out /Users/apetrenko/.hermes/cache/scratch/b047-private-package
node tests/live-documents-packaged.mjs /Users/apetrenko/.hermes/cache/scratch/b047-private-package/VardoAI-darwin-arm64/VardoAI.app/Contents/MacOS/VardoAI
node tests/verify-live-documents-evidence.mjs
codesign --verify --deep --strict /Users/apetrenko/.hermes/cache/scratch/b047-private-package/VardoAI-darwin-arm64/VardoAI.app
git diff --check
```

**84/84 targeted tests PASS**, zero failures/cancellations/skips. New B047 tests were run red before implementation: unsupported UTF-8-only document routing, source binding rejection, insufficient document completion budget, and source revision/revocation crossing the final async verification boundary. The last two race tests first observed an actual fixture HTTP request escaping before failure; the guarded implementation now observes zero requests. HTTP fixture tests are not counted as live inference. Packaging and deep/strict ad-hoc signature verification passed.

Follow-up verification explicitly requested the canonical full suite, superseding the initial targeted-only scope: `npm run test` completed with **345/345 PASS**, zero failures/cancellations/skips, exit 0. No repair was required. The tool recorded fresh full-scope passing verification evidence for this workspace.

## Issues / remaining limits

- The first packaged attempt exposed the existing project's text-only source binding allowlist despite working direct Files extraction. Added explicit PDF/DOCX/XLSX binding support, preserving all other resource checks; executable/macro-enabled extensions remain rejected.
- An early real inference exhausted the old 2048-token budget and returned `finish_reason: length`; no artifact was created. Its actual failed wire/run evidence is retained in `B047_LIVE_DOCUMENTS_LENGTH_ATTEMPT.json`. The budget was then explicitly increased only for this lane, and a fresh isolated fixture run completed. The completion policy was not weakened.
- Verification initially exposed the UI/durable artifact decoration difference and natural-language citation/wording variants; those representation checks were corrected without changing the saved evidence or relaxing source identity, uncertainty, hash, byte or receipt requirements.
- Scope is selected **single-document** analysis. This does not add multi-document context assembly, automatic inclusion of binary documents in the legacy UTF-8 task/proposal context, OCR, document editing, macro execution, formula evaluation, arbitrary shell, external services, or a provider-driven document tool catalogue. Legacy UTF-8 paths remain fail-closed on unsupported binary context.
- Core app-scope authorization is not an OS sandbox. The parser/worker and fetch evidence do not establish whole-machine confinement. No claim is made that arbitrary model prose can never hallucinate; the exercised outputs were inspected against source units, partial warnings and unread uncertainty, and Core preserves canonical bounds independently of prose.
- The broader B045 dependency and any unexercised provider/module/MCP/Codex/document matrices remain **OPEN**.

## Files changed by this lane

- Modified: `core/bindings.cjs`, `core/files.mjs` (trusted verification continuation only), `core/run.mjs`, `core/lmstudio.mjs` (bounded optional budget, unchanged default), `desktop/main.cjs` (selected-document host routing/metadata), `scripts/package.mjs` (allowlist + explicit private `--out`).
- Created: `core/document-run.mjs`; `tests/live-documents.test.mjs`; `tests/live-documents-packaged.mjs`; `tests/verify-live-documents-evidence.mjs`; this report; `B047_LIVE_DOCUMENTS_EVIDENCE.json`; `B047_LIVE_DOCUMENTS_VERIFICATION.json`; `B047_LIVE_DOCUMENTS_LENGTH_ATTEMPT.json`.
- No schedule implementation, shared `dist`, global backlog or M0 changes were made by this lane.
