# B022 — bounded read-only PDF / DOCX / XLSX

## Verdict and scope

**PASS — the dependency-ready B022 increment on this Mac**, verified December 2, 2026. This is not a declaration that all of M3, QA-17's AI scenario, QA-22, QA-39, Codex integration or the complete MVP has passed. Backlog and M0 were not edited by this increment; no commits were created. Existing uncommitted B019 changes and `IDEA.md` were preserved.

Implemented the existing Files `extract_document` operation, not a new provider tool or an office editor. Main window and panel use the existing trusted Files IPC sender checks, Core policy, run binding and SQLite receipts. The actual user-selected root and relative filename are used throughout; no synthetic PDF/text substitute is selected in production. Reading does not overwrite PDF/DOCX/XLSX. Results can be consumed locally and separately saved using the already-authorized text writer. The packaged comparison test saves Markdown using deterministic test code, **not model inference**.

## Runtime and authorization

Request, with an exact schema and no additional authority fields:

```json
{"operation":"extract_document","rootId":"/absolute/enabled/project/root","path":"actual-document.pdf","expectedRevision":null}
```

`expectedRevision` is explicitly required as either `null` (snapshot the current file) or a lowercase SHA-256 (require that exact revision). Approval binds the precise request and canonical resource. Core resolves `rootId` against the host-selected project and enabled root identity, checks canonical spelling, and rejects traversal, aliases and symlink components. The existing descriptor-relative helper opens a regular, non-symlink, single-link file using no-follow descriptors and verifies stable size/mtime/ctime while taking the bounded byte snapshot. A supplied revision mismatch is `REVISION_CONFLICT`, with the observed current hash.

Only after authorization does Core send snapshot bytes to the parser. The parser receives **no source path, root authority, approval token, provider context or inherited host environment**. The private async broker path is restricted to `files_extract_document`; synchronous mutation dispatch is unchanged. Before publishing, Core repeats epoch/policy/root/path checks and rereads the selected source to compare both descriptor identity/revision metadata and SHA-256. Replacement, modification or revocation during parsing prevents publication; success is journaled only after a validated parser result and these checks. Crash/timeout is not automatically replayed.

Each extracted unit's `source` includes the actual canonical `locator`, `rootId`, relative `path`, and SHA-256 `revision`, plus:

- PDF: one-based `page`, extraction `fragment` (one page-text unit, not a geometric region).
- DOCX: one-based main-body paragraph/extraction ordinal, **not a Word page number**.
- XLSX: sheet name and exact cell address as `range`; no invented contiguous range or calculated formula result.

A revision identifies the read snapshot, not an assurance the file can never change later. Descriptor scope/process separation is **not an OS sandbox**, and this does not isolate malicious same-user processes.

## Parser choice and support map

The documentation's PDF.js/Mammoth/ExcelJS entries are candidates, not mandated dependencies. This implementation uses macOS **PDFKit**, Foundation's namespace-aware `NSXMLParser`, and a small bounded ZIP32 store/deflate reader with system zlib. No new npm dependency or network document fetch was needed. ZIP entries are validated in memory, never extracted to paths. Central/local header consistency, sizes, CRC, duplicate names, overlapping payloads and unsafe names/types are checked. DTD/entity declarations are rejected before XML parsing; external entity resolution is disabled. Relationships are resolved only within the supported package shape; external worksheets are rejected rather than fetched.

| Format | Extracted | Explicit bounds / losses |
|---|---|---|
| PDF | Text layer, independently for each visited page | No OCR or scan detection beyond absence of extractable text; no layout/reading-order fidelity guarantee, annotation/form/image analysis or rendering. Blank and image-only pages both report `PAGE_NO_TEXT`; a document with no extractable text reports `no_text_layer`, not successful empty text. Encrypted/locked/restricted PDFs are rejected without unlock. |
| DOCX | Transitional WordprocessingML main-body paragraphs, text runs, tabs/breaks; table paragraph text | Table structure is flattened and warned. Headers/footers, footnotes/endnotes, comments, media and embeddings are omitted with part warnings when present. Drawing/object/field/track-change/content-control/altChunk structures and unsupported namespaces are warned when detected. No Word pagination, styles, exact layout or general OOXML fidelity is promised. Conventional `word/document.xml` package shape and UTF-8 XML only. Protection metadata causes conservative refusal; password handling is absent. |
| XLSX | Transitional SpreadsheetML sheets, including hidden/veryHidden sheets; typed raw cell values, shared/rich/inline strings; exact addresses; formula text and stored cache | Numbers/dates/booleans/errors retain raw XML value strings with `cellType`; this is not formatted Excel display. Formulas are never evaluated; `cached:true` only means a stored value exists, **not that it is fresh**. No cache returns `value:null`, `cached:false` and `FORMULA_NO_CACHE`. Phonetic text is excluded from base string values and warned. Styles/date formatting, merges, links, drawings, comments, charts, pivots, external-link/connection/embedding parts and other detected unsupported structures are warned. No macro execution, refresh or external fetch. Conventional `xl/workbook.xml` package shape, bounded internal worksheet relationships, UTF-8 XML only. Workbook/sheet protection causes conservative refusal. |

Encrypted ZIP is rejected as `PROTECTED_DOCUMENT`; PDF encryption/protection and DOCX protection are exercised on actual authored fixtures. An OLE container is **not falsely diagnosed as definitely encrypted**: it returns `UNSUPPORTED_DOCUMENT` explaining that it may be encrypted Office or legacy, without password/legacy parsing. ZIP64, multidisk ZIP, unsupported compression, strict/non-supported OOXML namespaces and unsupported package shapes are not claimed compatible. Macro/VBA content is refused by metadata checks; no macro fixture was executed or authored.

## Result truthfulness and limits

`ok:true` means the transport/read action returned a structured result, **not that all document content was read**. Consumers must inspect `status`, `completeness`, `warnings` and `truncated`:

- `text` / `complete`: extracted supported content without detected omissions.
- `partial` / `partial`: some units plus warnings/limits/omissions.
- `empty` / `none`: no supported content and no detected omitted-content warning (e.g. empty DOCX).
- `no_text_layer` / `none`: PDF without extractable page text; not an OCR result.
- `limit` / `none`: limit reached before any unit could be emitted; never mislabeled empty.
- `no_supported_content` / `none`: only omitted/unsupported content was found; never mislabeled empty.

The Files history uses distinct localized partial/no-text/empty/limit states rather than the ordinary completed label for every result. Hard parser failures return `ok:false` with `CORRUPT_DOCUMENT`, `PROTECTED_DOCUMENT`, `UNSUPPORTED_DOCUMENT`, `DOCUMENT_LIMIT`, `DOCUMENT_TIMEOUT` or `DOCUMENT_WORKER_FAILED`. Authorization, cancellation and source revision failures retain their existing specific codes. An empty array on parser failure is never substituted for an error.

| Bound | Value / behavior |
|---|---|
| Source bytes | 1 MiB, before decoding/parsing; larger sources rejected |
| ZIP entries / expanded bytes | 512 / 8 MiB aggregate; oversized entry/aggregate rejected before allocation/inflate |
| XML tree | 50,000 nodes per part, depth 64; DTD/entities refused |
| PDF pages / XLSX sheets | 200 visited pages (partial with warning when more) / 64 sheets (reject above limit) |
| Emitted units / parser unit JSON | 2,000 / 512 KiB, before Core adds canonical resource/revision refs; a whole oversized unit is omitted, not silently clipped |
| Warnings | At most 256 records; repeated/remaining omissions need not each have a separate record, but incompleteness remains explicit |
| Worker output | 2 MiB raw transport limit; overflow kills owned worker and fails |
| Wall / CPU | 15 s parent wall timeout; native helper requests OS CPU limit 10 s and file-descriptor limit 32; core dumps disabled |
| Stop / crash | Kill owned parser, await close/reaping, return cancellation or worker failure; subsequent new call may recover |
| Continuation | Always `null`; no resumable document cursor is promised. Limits remain visible; retry does not imply the rest was read. |
| Memory / isolation | Bounded bytes, structures and output, but **no hard RSS cap and no OS sandbox**. PDFKit itself can allocate internally; these limits are not a hostile-document security guarantee. |

Runtime bounds are published in `service.capabilities.documents`. Core's appended source refs add bounded resource strings after the parser unit budget; the 512 KiB number is not advertised as a final IPC JSON-size bound.

## Executed evidence

Environment: macOS **27.2.1 (26B131), arm64**, Apple clang 21.0.0, Node **26.3.1**, packaged Electron **45.6.0**. Runtime/support claims here are verified on this target, not on all macOS releases.

Final executed commands/results:

```sh
npm test                         # 200 passed, 0 failed/skipped; includes 15 B022 tests
npm run package                  # native build, physical ASAR unpack, ad-hoc sign + strict verification
node tests/documents-packaged.mjs # PASS: 23 cases, 22 document invocations
```

Fresh final-package regressions: unchanged `tests/skills-packaged.mjs` **PASS (14 cases)** and `TMPDIR="$HOME/.hermes/cache/scratch" npm run smoke` **PASS** (main/panel selection, SQLite 3.54.1 and restored project after restart). These ran from `/Users/apetrenko/.hermes/cache/scratch/b022-regression-2pnw43lg` with runtime/test symlinks and a separate `docs/reports` directory so they did **not overwrite B019 or M0 evidence**. The B019 script uses its existing synthetic model replies, not a new live provider run. Secret/Keychain probes were not enabled by smoke.

**Artifact:** [`B022_PACKAGED_EVIDENCE.json`](B022_PACKAGED_EVIDENCE.json).

- Observed at `2026-12-02T14:25:25.256Z`.
- Actual app: `dist/VardoAI-darwin-arm64/VardoAI.app`.
- App archive SHA-256: `4fb2bbca3903b295c54fb46b29499c1d24c84839184730900a916f85af9557e5`.
- Evidence SHA-256: `6f8d3a5be88226bd7d9bd50d7b7d5a799f6077c9086c2b534b204d20c0704d6e`.
- Native parser source SHA-256: `0b3479e9f151fbd32b124ce08d2322de7e7c1083b9829182257c8dd97dd55208`.
- Signed unpacked parser SHA-256: `187b5b32409cb954f5a5d7566064f67117b236271e5bf43b05526afd1d3144a6`.

The artifact records actual packaged ASAR module hashes, source-to-signed-binary build manifest, physical helper hashes, document hashes, observed results, parser PIDs, snapshot dispatches and independently reread SQLite journal entries. The harness asserts every named original synthetic PDF/DOCX/XLSX is byte-identical after reading; the intentional revision fault uses a separate `changing.pdf`. It independently rereads saved Markdown and matches its durable success receipt/hash. Counts are derived from recorded arrays, not equated with model/tool-loop completions.

Packaged cases cover the actual extraction button, multipage PDF refs, table/omission DOCX refs, all-sheet XLSX refs, cached and missing formulas, no-text/mixed/empty inputs, page/unit limits, genuinely encrypted PDF, protected DOCX, corrupt inputs, XXE rejection, expansion bomb, stale expected revision, separate Markdown save, exact-resource deny with **zero snapshot-helper dispatches**, declined native approval, root revoke during pending approval, changed revision during real parsing, actual Stop/reaping, parser death and a new successful call, forged fields, foreign renderer and foreign-project root rejection. Unit tests additionally exercise file identity replacement, policy/epoch/root revocation during parsing, real bounded timeout and reaping, malformed worker output, malformed ZIP/local headers, archive entry limits, external worksheet refusal, namespace-prefix independence, unsupported-only content, zero-unit output limits and phonetic/base rich-string separation.

All documents were locally authored synthetic fixtures under Hermes scratch. **Synthetic:** native picker/consent answers, held approvals, owned-parser SIGSTOP/SIGKILL scheduling faults, deterministic comparison text. **Real:** packaged app, Files IPC/Core authorization, native byte reads/parsers, actual subprocess lifecycle, SQLite receipts and filesystem readback. No private document, OCR, document editing, macro execution or document network download was used. This increment does not expand LM Studio/Codex model tools or claim a completed live document-analysis inference.

## Files and remaining boundaries

New: `core/documents.mjs`, `native/documents-helper.m`, `tests/document-fixtures.mjs`, `tests/document-protection.m`, `tests/documents.test.mjs`, `tests/documents-packaged.mjs`, this report and its evidence JSON.

Extended: existing Files/contracts/policy/broker, native Files snapshot helper, native build and packaging allowlists/build manifest, existing Files UI/history status, `.gitignore`, README and the current-behavior note in `docs/08_FILES_AND_TERMINAL.md`. No installation/SDK authority was granted to document bytes; the established Files path remains the Core-owned broker boundary. Additive Files wire validation does not make document text trusted instructions.

B022 stops here. Automatic document tools/context for a provider, cross-provider inference, OCR, office editing/export, password unlock, generic OOXML compatibility, hostile-parser hard memory isolation and broader release acceptance remain outside this increment. Existing unrelated gates are not silently promoted.
