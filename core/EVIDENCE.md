# Core LM Studio + Files vertical slice — B002 / M1

Verified on the target Mac on **2026-12-02**. This is a working, deliberately narrow Core slice, not a declaration that all of B002, M0, M1, or the MVP is complete.

## Host API

```js
import { run } from './core/run.mjs';
import { listModels } from './core/lmstudio.mjs';

const models = await listModels(); // local /v1/models, no external fallback
const controller = new AbortController();
const result = await run({
  folder: '/absolute/trusted/selected/project',
  file: 'notes/source.txt', // relative to folder; never an absolute file path
  prompt: 'Summarize this source',
  model: models[0], // host must explicitly select a generation model, not an embedding
  // Alternatively: {id: 'explicit-model-id', baseURL: 'http://127.0.0.1:1234/v1'}
  approve: async ({ name, markdown }) => {
    // Show EXACT filename and full Markdown (including Sources) to the user.
    // Return strictly true only for this exact preview. Anything else is denial.
    return await trustedHostApprovalUI({ name, markdown });
  },
  signal: controller.signal,
  onEvent: event => trustedHostJournal(event),
});
// result === {path: absoluteCreatedPath, markdown: exactApprovedMarkdown}
```

The example UI/journal names above are host integration points, not provided functions. `run` has no dependencies beyond Node's built-ins and requires an explicit model ID. Default endpoint: `http://127.0.0.1:1234/v1`. Only loopback HTTP `/v1` endpoints are accepted; redirects, credentials and external addresses are denied. Requests time out after 120 seconds. Model discovery has a 5-second timeout.

`folder`, `file`, `approve`, `signal`, and the selected connection are **trusted host inputs**. Do not expose this API directly to a renderer, provider, or extension and allow them to supply their own grant/approval callback. IPC sender/project ownership remains the host's responsibility. The selected file is the read grant; `approve` governs the new Markdown write, not the initial source read.

Events contain `{type, runId, seq, at, ...}`. Types: `preparing`, `running`, `tool_requested`, `tool_succeeded`, `waiting_approval` (also `{name, markdown}`), `write_authorized`, `write_succeeded`, `completed`, `failed`, `cancelled`, `needs_reconciliation`. Sequence starts at 1 per run. Observers are notifications, not approval authorities; their thrown errors/rejected promises are isolated and they are not awaited. Host must persist these notifications if it needs a durable journal.

Failures reject with `Error.code`. Important codes: `INVALID_INPUT`, `MODEL_REQUIRED`, `LOCAL_ENDPOINT_REQUIRED`, `SCOPE_DENIED`, `SOURCE_UNAVAILABLE`, `UNSUPPORTED_FILE`, `FILE_TOO_LARGE`, `INVALID_TOOL_CALL`, `STREAM_INCOMPLETE`, `INVALID_OUTPUT`, `APPROVAL_DENIED`, `STALE_SOURCE`, `DESTINATION_EXISTS`, `CANCELLED`, `PROVIDER_HTTP_ERROR`, `PROVIDER_UNREACHABLE`, `PROVIDER_TIMEOUT`, `PROTOCOL_ERROR`. `WRITE_UNKNOWN` additionally carries `.path` and emits `needs_reconciliation`: inspect it before any retry; a partial/complete newly created file may exist. No automatic retry is performed.

## Implemented boundary

- Core owns a fresh local conversation and per-run identifiers. No provider sessions, ambient histories, MCP integrations, plugins, shell, browser, or arbitrary model tools are enabled.
- Two actual Chat Completions requests: model requests exactly one `files_read`; Core validates all argument keys and the exact selected path, performs the read, and sends the actual content/hash as `role: tool`; model returns final Markdown with tools disabled. Missing reads, unknown functions, extra arguments, additional calls and truncated completions fail closed.
- Only UTF-8 `.txt/.md/.markdown/.csv/.json/.log/.yaml/.yml` regular files up to 1 MiB. Binary, oversized, hardlinked sources, traversal, absolute source paths and symlinked scope components are rejected. Reads use bounded buffers and `O_NOFOLLOW`.
- Core appends the source-relative link and SHA-256; the frozen preview contains all final bytes before approval. The callback cannot replace the destination or text. Only boolean `true` grants the write.
- Core generates a unique root-level `.md` name, rechecks scope ancestor device/inode identity, source identity/content hash and cancellation after approval, then creates mode `0600` with `O_EXCL | O_NOFOLLOW`. Existing paths, including symlinks, never get overwritten. Output is fsynced and compared byte-for-byte through the same file descriptor, with named inode verification before reporting success.
- Cancellation blocks later dispatch, aborts HTTP and interrupts even a pending approval. Once the bounded synchronous create has dispatched, an already-completed effect is not relabelled as cancelled. Persistence/read-back failures after creation are UNKNOWN rather than success or an ordinary retryable failure.

## Executed evidence

Runtime: Node **v26.3.1**. Installed LM Studio bundle: **0.4.26+4**, read from `/Applications/LM Studio.app/Contents/Info.plist`. Live server was already running; no settings, server lifecycle, models, packages or global configuration were changed by this slice.

Catalogue returned:

- `qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive`
- `text-embedding-nomic-embed-text-v1.5`

Actual generation model: `qwen3.6-35b-a3b-uncensored-hauhaucs-aggressive`. Endpoint: loopback port 1234. The installed bundle version does not independently authenticate the version of the process serving that port.

| Check | Kind | Result / retained evidence |
|---|---|---|
| Core permission/security/error tests | Synthetic model HTTP + real filesystem | **18/18 PASS**, `core/evidence/verification.json` |
| Repository script `npm test` at verification time | Other agent's persistence test | **1/1 PASS**, same verification record; script currently excludes `core/*.test.mjs` |
| Combined automatic discovery `node --test` | All discovered tests at execution time | **19/19 PASS** |
| Real tool → actual file result → completed inference → approved MD | Live LM Studio, independent synthetic source | **PASS**, `core/evidence/live-ttBju2/report.json`, case `approved` |
| Real inference, denied preview | Live LM Studio | **PASS expected denial**, no Markdown created, case `denied` |
| Cancellation from approval | Live LM Studio | **PASS**, no Markdown created, case `cancelled-before-write` |
| Abort during actual HTTP request | Live LM Studio | **PASS transport cancellation**, no tool/write dispatched, case `cancelled-in-flight` |
| Two simultaneous runs with distinct random source-only markers | Live LM Studio | **PASS**, both completed, own marker present and other marker absent, cases `parallel-a` / `parallel-b` |
| Independent process verifies saved outputs and source hashes | Actual retained filesystem artifacts | **PASS**, six cases / three outputs, `core/verify-evidence.mjs` |

Latest live run was 06:22:22–06:22:52 UTC. Its report contains actual timestamps, per-run events, previews, source hashes and output paths; source/output files are retained beside it. First earlier independent live round-trip suite is also retained under `core/evidence/live-i6dQIm/`.

Synthetic tests additionally cover malicious/extra tool arguments, unknown tools, another file inside the same folder, path traversal, source/ancestor symlinks, destination symlinks/collisions, replaced project directories during approval, stale source bytes, partial completion, cross-run isolation, unresolved approval cancellation, external endpoint denial, provider HTTP failure, output mutation attempts, and injected post-dispatch fsync/destination-identity faults. Fault injection is synthetic, not a live disk failure claim.

## Reproduction

```sh
node --test core/run.test.mjs
node --test
npm test
node core/live-probe.mjs --full
node core/verify-evidence.mjs core/evidence/live-ttBju2/report.json
```

The live probe only reads/writes unique synthetic fixtures under `core/evidence/`. It selects the sole non-embedding catalogue model, or requires `VARDO_MODEL` when ambiguous. Production `run` never auto-selects or silently changes a model. Each probe invocation creates a separate evidence directory. `verify-evidence` can be rerun against the newly printed report path.

## Explicit limits / remaining gates

- **Not an OS sandbox.** `O_NOFOLLOW` protects leaf opens, and ancestor identity checks reject symlinks/replacements before dispatch and detect observed post-write changes. Pure Node path APIs on macOS do **not** provide race-free `openat` traversal against a hostile concurrent native process that mutates ancestor directories between validation and open. A `/dev/fd/<directory-fd>/child` capability-path probe returned ENOENT on this Mac, so it was not presented as a solution. Do not grant hostile executable code access and call this isolation.
- Server-side generation stop after HTTP abort is **UNKNOWN**; only transport cancellation and suppression of further Core effects were observed. No shared model was unloaded.
- Crash recovery/durable approval receipts, persisted Core run state, capability epochs/revocation beyond this run's AbortSignal, generic extension SDK/Broker dispatch, IPC authentication, full Files operations/formats, PDF/DOCX/XLSX readers, and packaged host integration are outside this narrow API. They remain M1/later work, not implied PASS by this slice.
- Invalid-model-call tests use a synthetic provider: they establish Core rejection, not that the real model emitted malicious calls. Model semantic quality is not guaranteed by the protocol.
- `npm test` currently targets only `tests/*.test.mjs`; the parent should include Core tests in its project-wide script. No root/package/docs files were changed by this work.
- Git discovery found the encompassing repository at `/Users/apetrenko`, not a standalone VardoAI repository. No Git init, commits, publication, or unrelated-file changes were made.
