# B023 — trusted artifacts and extraction boundaries

## Verdict and scope

**PASS — B023 on this Mac, December 2, 2026.** Markdown/TXT/CSV artifacts are registered by trusted Core code against the actual creator run/project and successful write receipts; document-derived artifacts retain source-run lineage, SHA-256 revision, per-unit references and visible extraction bounds. Main window and panel open the selected artifact from its creator's history card through fresh authorization and disk/receipt checks.

This increment stops at B023. It does not declare M3, QA-22's complete memory lifecycle, QA-25's future index, QA-39, Codex or the whole MVP complete. **Live inference: NOT_RUN.** The packaged model-loop cases used four explicitly injected deterministic responses; real model analysis of PDF/DOCX/XLSX is not claimed. No backlog, M0, B019/B022 report/evidence or `IDEA.md` was edited; no commits were made.

## User-visible behavior

1. Extract the actual permitted PDF/DOCX/XLSX using B022's existing Files UI. Its history card now displays status/completeness, warnings, truncation, emitted-unit count and source revision, including `none` / no-text rather than claiming the whole document was studied.
2. In **that extraction run**, choose **«Сохранить extraction MD/TXT/CSV…»**. Core loads its own durable extraction snapshot, verifies the original extraction invocation/receipt and current source access/revision, then creates a uniquely named new file in the source's permitted root. The save has a **different creator run**; its provenance links back to the extraction run. This is a deterministic export of emitted data, not AI synthesis or continued extraction.
3. In the **creator run**, choose **«Открыть артефакт»**. Both main window and panel show verified bytes in the in-app text viewer, with Core provenance. No HTML/JS is executed, Markdown links are not followed, and no shell, spreadsheet, browser or external application is dispatched. Markdown is displayed as literal text, not formatted HTML.
4. Plain Files MD/TXT/CSV saves and existing model result/proposal outputs also acquire artifact metadata. A manual text save has empty lineage, `not_applicable` completeness and an explicit supplied-text basis: the editor cannot claim it came from a PDF or a model merely by embedding provenance-like text.

Exports include creator project/run, source run/path/revision and extraction status/warnings/truncation in their bytes as well as durable metadata. Per-unit refs preserve PDF page/fragment, DOCX extraction paragraph ordinal, or XLSX sheet/cell; these are not invented Word page numbers or inferred ranges. A no-text export can be a valid artifact while its extraction completeness remains `none`. The 1 MiB output cap is enforced; an oversized export fails explicitly rather than dropping units or changing `partial` to `complete`.

## Trust, authorization and persistence

- `ExtractionSnapshot` and `Artifact` are versioned, Core-owned records in the existing SQLite run journal. No schema migration, user-controlled provenance API or artifact backfill was introduced. Historical unregistered paths are not guessed into trusted artifacts.
- The artifact IPC accepts only exact `open {runId, artifactId}` or `export {sourceRunId, format}` selectors. It does not accept a filesystem target, project, creator, source list, raw extraction result, origin or approval flag. Main/panel sender and main-frame checks remain mandatory; a foreign renderer is rejected.
- Lookup first verifies the selected project's actual run row. Registration/opening requires the matching creator's write invocation and succeeded receipt, exact resource and SHA-256; a failed/unknown receipt or a hash from another run is not sufficient. The selected artifact ID cannot be combined with a neighboring extraction run or another project's run.
- Publication uses the existing Files broker and no-clobber writer. The native writer returns the identity of the file descriptor actually created and read back; Core validates it. The legacy Markdown creator returns its actual created identity too. Artifact registration refuses a same-byte replacement after the write; provenance-journal failure is `WRITE_UNKNOWN` with the candidate path, without automatic retry.
- Opening reauthorizes output `files_read_text` and every lineage source. AI text lineage retains its original `files_read` policy, so a `files_read_text` path cannot bypass an AI-source deny. Document lineage checks use `files_extract_document` policy and native revision snapshots; they are **source revision validations**, not new parser/inference completions.
- Source/root checks use trusted project bindings and descriptor-relative, no-follow native snapshots. Source verification grants are acquired before target consent; after that asynchronous consent, source revision/root/revocation checks run synchronously inside the final target read/create effect. Target policy/epoch/cancellation is guarded again after those checks. This closes the tested source-change-during-write and source-change-during-final-read consent windows.
- Open compares actual target SHA-256 and device/inode with the artifact. Missing, moved, linked, substituted or content-changed targets do not open a similarly named file. It rereads after asynchronous source consent rather than publishing an earlier unverified buffer.
- Explicit source revocation and root/policy revocation affect future derived opens. Changes to selected project or context/capability epochs clear already displayed artifact text in both app surfaces. Metadata/receipts remain historical evidence, not automatically enabled AI context. Root revoke/regrant does not restore explicitly revoked text sources.

B022's existing boundary is unchanged: document resources are selected through enabled project roots and per-resource Files policy; they are not added as text-context sources. Text source-binding revocation is tested using an actual supported `.txt` source, while PDF-source denial and root revocation are tested separately. General memory tombstones/index invalidation remain B026/future work, not claimed here.

## CSV data policy

All CSV creation through the existing Files writer, including manual editor saves and extraction exports, defaults to **data**, not executable formulas:

- UTF-8, fixed comma delimiter, CRLF row endings, all cells quoted; doubled internal quotes and quoted embedded newlines.
- A leading apostrophe is added for formula-like `=`, `+`, `-`, `@` values, including after whitespace, and for leading tab/CR/LF values. Negative numeric-looking strings are also treated conservatively as data. This can change the literal value an external importer displays; it is intentional and shown in the exact native write preview.
- Extraction formula text is stored as inert JSON metadata; cached/missing values and B022's warnings remain explicit. No formula recalculation, macro execution or external-link refresh occurs.
- Artifact metadata records delimiter, encoding, newline, quoting and formula policy. The approved hash and durable receipt cover **the normalized, escaped bytes actually saved**, not the original unsafe editor text.
- Malformed quoted CSV or output beyond 1 MiB is refused. No opt-in unsafe formula mode was added.

CSV quoting alone is not advertised as a security guarantee for every office application. No spreadsheet application was launched during testing; external re-import/edit transformations remain outside this in-app text-view/data policy.

## Executed verification

```sh
npm test                         # final: 212 passed, 0 failed/skipped; 12 B023 tests
npm run package                  # native build; physical helpers; ad-hoc sign + strict verification
node tests/artifacts-packaged.mjs # final: PASS, 20 cases, 8 registered artifacts
node tests/verify-artifact-evidence.mjs
                                 # PASS_SAVED_EVIDENCE_AND_DISK; zero new provider requests
```

Packaged evidence: [`B023_PACKAGED_EVIDENCE.json`](B023_PACKAGED_EVIDENCE.json).

- Observed at `2026-12-02T14:53:05.554Z`.
- Actual app: `dist/VardoAI-darwin-arm64/VardoAI.app`.
- Archive SHA-256: `d6af82ec2cfe04116aa312f100cf28b8aea6ba2e745568ceb1babf0d666605b1`.
- Evidence SHA-256: `a4b7c3c26ecc3e8baef2187cdb677fac3263badd492097f1aa562660b2583081`.
- Signed physical Files helper SHA-256: `41111a2ac1a26cd8fdd1421342942157ee8a175499823f447a0ce723b77da179`.
- Signed physical document helper SHA-256: `187b5b32409cb954f5a5d7566064f67117b236271e5bf43b05526afd1d3144a6`.

The evidence records packaged runtime/source hashes, native source-to-signed-binary manifest, actual requests/results, native dispatch observations and independently reread SQLite records. The separate verifier reopens the actual synthetic SQLite database and disk files, checks all eight artifacts against creator receipts and file identities, and compares final package/source hashes. Seven files still match their write receipt; the eighth is **the intentionally modified TXT target**, explicitly classified `INTENTIONALLY_CHANGED_TARGET` and rejected by the product. It is not counted as a valid current file by the verifier. All eight were independently read and hashed immediately after creation by the packaged harness.

The 20 packaged cases cover:

- Actual history export/open buttons and correct creator/extraction association; real main/panel safe-text display and inert markup.
- MD/TXT/CSV source revisions and unit refs, partial/no-text visibility, cached/missing formula disclosure, fixed CSV data escaping and no invented manual-save sources.
- A separate permitted secondary root without changing the host-selected project or redirecting output to the main root.
- Wrong run, forged authority field, foreign renderer and foreign project rejection.
- Output deny with zero native reads; document-source deny and original AI `files_read` deny with zero protected source reads; declined native consent.
- Same-byte inode replacement, changed output content, stale source revision and source change during held exact-write consent with zero created output.
- Root revocation during pending open and explicit text-source revocation clearing visible output and blocking future derived open.
- Deterministic two-round model tool loops for both existing result and proposal paths, with actual filesystem writes and receipts, but **not live model inference**.
- Restart preserving the exact artifact/creator pair and durable receipt while requiring fresh current authorization.

Unit coverage additionally exercises source changes during final target-read consent, malformed CSV, receipt/hash substitution, same-byte replacement between writer receipt and registration, and failed provenance persistence retaining a real created candidate as unknown.

Fresh final-package regressions: unchanged B022 packaged harness **PASS (23 cases, 22 document invocations)**, unchanged B019 packaged harness **PASS (14 cases)** and shell smoke **PASS**, including main/panel selection, SQLite `3.54.1` and project restoration after restart. They ran from `/Users/apetrenko/.hermes/cache/scratch/b023-regression-wgt2usvp`, using runtime/test symlinks and a separate `docs/reports` directory. They did not overwrite B019/B022/M0 evidence. Keychain probes were not enabled by smoke. Protected-file SHA-256 comparison confirmed unchanged `IDEA.md`, both backlog files, M0 and both B019/B022 report/evidence pairs.

One early full-suite run hit the pre-existing SDK negative test `uncooperative invoke is killed by bounded timeout and outstanding health settles` with `HANDSHAKE_TIMEOUT` during concurrent native builds. It passed on isolated rerun and both later full-suite runs, including the final **212/212**. SDK code/timeouts were not changed. Harness-only corrections included polling a boolean instead of trying to serialize a function, and using a supported text source for explicit source-binding revocation rather than pretending PDF was already a text-context format.

A later full-suite run exposed a real test-build collision: the new artifact test initially compiled into the shared `core/documents-helper` while other test files did the same. The linker reported `errno=17 (File exists)`; `tests/artifacts.test.mjs` could not load and B022 parser launches then failed. B023 tests now build both native helpers in their own scratch directory and pass those exact helper paths to the service; production/B022 test code was not changed. The subsequent full suite passed **212/212**. Affected B022 test names in that failed run were:

- `B022 in-flight source replacement, revoke and policy deny cannot publish stale parser results`
- `B022 worksheet prefixes are namespace-independent and unsupported Word math is disclosed`
- `B022 zero emitted units after output limit or unsupported-only content is not called empty`
- `B022 rejects malformed ZIP/local headers, archive entry limits and external sheets without fetch`
- `B022 rich strings do not misrepresent phonetic annotations as cell values`
- `B022 actual selected PDF pages carry exact resource/revision source refs; no source writes`
- `B022 no-text PDF and mixed PDF do not masquerade as fully read text`
- `B022 DOCX main paragraphs and table text have extraction ordinals and omission warnings`
- `B022 XLSX all sheets, hidden flag, cell types, formula and cached/missing values; never evaluates`
- `B022 corrupt, protected, entity and archive bombs have explicit fail-closed errors`
- `B022 bounded input, output units and XML structure explicitly disclose limits`

CSV global warnings/provenance are emitted once in the extraction-metadata row rather than duplicated for every unit; a regression test prevents that avoidable output amplification.

**Real:** packaged app, Core IPC/policy, native source/parser/target operations, SQLite persistence, restart and independent disk/receipt validation. **Synthetic:** locally authored benign documents/text/CSV, native picker/consent answers, held approvals/external fixture edits and deterministic provider responses. **NOT_RUN:** fresh LM Studio/Codex inference, real private documents, office-application CSV import behavior and notarized distribution.

## Files and remaining boundaries

New: `core/artifacts.mjs`, `tests/artifacts.test.mjs`, `tests/artifacts-packaged.mjs`, `tests/verify-artifact-evidence.mjs`, this report and its evidence JSON.

Extended for B023: `core/files.mjs`, `native/files-helper.m`, `desktop/main.cjs`, `desktop/preload.cjs`, `desktop/ui.js`, `desktop/index.html`, packaging allowlist, README and the current-behavior note in `docs/08_FILES_AND_TERMINAL.md`. Existing B019/B022 code and user work were preserved; no cleanup/reset/commit was performed.

The output viewer is a verified snapshot at the time of opening, not a continuous filesystem watcher. Source changes can make an old artifact unavailable for a new derived open; historical provenance does not assert current-source equivalence. There is no automatic conversion of document artifacts into provider context, no implicit AI-analysis pipeline, no office editing/OCR/password unlock, no OS sandbox or hostile same-user-process isolation claim, and no backfill of old unregistered outputs. Those limits do not silently promote later backlog gates.
