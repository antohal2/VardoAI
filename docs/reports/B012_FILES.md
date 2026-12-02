# B012 — bounded text Files and basic operations

## Verdict

**PARTIAL — not a B012 DoD PASS.** Read/list/path search/text search, staged create and same-volume no-clobber move are implemented and exercised in the packaged macOS application. Existing-file update is deliberately **BLOCKED** with `UNSUPPORTED_ATOMIC_REPLACE`. No unsafe hash-check followed by an unconditional replacement was substituted for a conditional atomic commit.

Backlog, M0, the existing B008–B011 acceptance artifacts and the pre-existing untracked `IDEA.md` were not edited. Shared broker/contracts were extended without changing the existing provider loop; the full regression suite remained green. No commits. Packaging and packaged launches were run serially by this task.

## Observed verification

Final packaged observation: **2026-12-02T10:23:50.437Z**.

| Check | Observed result |
|---|---|
| Initial Files RED | 8/8 new behavior tests failed: `createFilesService` missing |
| Local-only Run binding RED | Expected `files`, received `lmstudio` |
| Incomplete native-result RED | `{ok:true}` incorrectly accepted; missing expected rejection |
| Case-alias policy RED | `A.TXT` could read `a.txt` despite an exact-resource deny on this case-insensitive fixture volume |
| Final `npm test` | **79 passed, 0 failed, 0 skipped**; includes **15 B012 tests** and the existing B008/B009/provider-loop/storage tests |
| `npm run build:files` | Native Objective-C helper compiled successfully on this Mac |
| Final `npm run package` | macOS arm64 Electron 45.6.0 package built; helper and app ad-hoc signed; strict deep codesign verification succeeded |
| `node tests/files-packaged.mjs` | **19 implemented-scope cases passed**; 60 persisted receipts; package/source runtime hashes matched |
| `TMPDIR=/Users/apetrenko/.hermes/cache/scratch npm run smoke` | Existing packaged shell smoke passed: folder selection, shared panel, SQLite 3.54.1, local synthetic CDP and restart selection |
| New live AI inference | **NOT_RUN by B012**; Files actions are local, not provider requests. Parent owns separate B010 evidence |
| Existing-file replacement | **BLOCKED**, not counted as a successful update |
| Cross-volume move / hostile same-user racing / ACL preservation fixture | **NOT_RUN**; no claims of a tested stronger guarantee |

Evidence: `B012_FILES_EVIDENCE.json` contains exact cases, invocation arguments, approval dialog details, receipts, package hashes and matching source hashes. `B012_FILES_UI.png` is a screenshot, not the basis for success. Synthetic resources/profile are under `/Users/apetrenko/.hermes/cache/scratch/b012-packaged-UFmOOd`.

The 60 receipts are 16 prepared, 14 authorized, 14 dispatched, 8 succeeded, 5 failed, 2 cancelled-before-dispatch and 1 unknown. They are **not** 60 successful operations. Successful search also produces separate listing/read receipts. Rejected malformed/symlink requests can fail before preparation.

## Implemented boundary

- Exact argument schemas reject unknown keys, caller-provided `approved`, absolute/traversal relative paths, invalid expected revisions and unsupported operations. Core resolves `rootId` against the current project's enabled roots and stored device/inode identity. A foreign project's root cannot be injected.
- Files uses the existing shared `createToolBroker`, private one-use grants, durable policy and v1 receipts. Move authorizes **both** source and destination; deny on either blocks the action. Exact approval binds source/destination, requested revision and text hash; native UI shows the proposed bytes for creation.
- Cancellation, epochs, current grants/root identity, canonical path spelling and policy are checked before the synchronous effect. Final broker guards still run after journal callbacks. Case/Unicode aliases of existing filesystem components are refused rather than silently normalized into a different exact resource.
- Native helper walks components with descriptor-relative `openat`/`O_NOFOLLOW`; rejects symlinks, non-regular or hard-linked sources; enforces a 1 MiB source/text bound. It receives JSON over stdin, not a shell command, and only a minimal fixed environment. Helper path/configuration is Core-owned, not IPC input.
- `read_text` returns UTF-8 data, SHA-256/revision, encoding and completeness. Invalid UTF-8/binary text is rejected. Source-code extensions are supported as plain text, not declared valid executable code.
- `list`, `search_paths` and `search_text` return bounded snapshot pages. Text matches carry relative path, one-based line and source hash. Directory listing and content reads receive separate broker checks. Denied/unreadable/unsafe entries produce warnings and partial completeness rather than a false complete empty search. Limits: 512 visited entries, depth 8, 512 text matches/approximately 1 MiB accumulated match output; per-page limit 1–100. Opaque one-use snapshot cursors bind operation/query/root/project/epochs, expire after 120 seconds, and are bounded to 32 retained snapshots.
- Create writes to an exclusive temporary file in the destination directory, fsyncs and reads it back, then publishes using macOS `renameatx_np(..., RENAME_EXCL)`. Existing files and destination symlinks are never replaced. Success additionally checks destination identity/content and directory fsync. There is no ordinary-rename fallback.
- Same-device move uses `RENAME_EXCL`, checks expected source content, verifies destination identity/hash and source absence, and fsyncs both directories. Cross-device paths are rejected with `UNSUPPORTED_CROSS_DEVICE`; there is no hidden copy/remove path. Rename retains the inode; unit fixtures observed executable bits and xattrs retained. Move also works on bounded binary contents without interpreting them.
- Missing/malformed native response, post-publication verification failure or failed durable success receipt becomes `WRITE_UNKNOWN`. A real packaged create followed by a **synthetically discarded helper response** left the actual file on disk and persisted **unknown**, never success. It remained visible after restart. No automatic retry or rollback was performed.

## Trusted UI and packaging

The existing main window/panel contains **Files · текст и файлы** with enabled-root selection, read/list/search, revision, text, create/move controls and pagination. All responses are rendered using `textContent`/form values, not executable document HTML. Files does not implicitly add a source to AI context. Switching project clears Files content and cursors in the renderer.

`v:files` is exposed only through the existing sender/frame-validated IPC binding. An unauthorized BrowserWindow with the same preload was rejected by the packaged test. Durable rule changes retain native policy confirmation. History and unknown outcomes persist in the existing SQLite store; local Files runs identify their connection as `files`, not LM Studio.

The helper is explicitly unpacked from ASAR (`**/files-helper`), launched from its physical unpacked path, and included in signing. Earlier packaged runs exposed that an archived executable could be hashed yet could not be spawned; the final package actually executed the unpacked helper. The original B009 invariant that receipt `path` is broker-owned was retained after the full suite caught an attempted relaxation; move destination remains bound in invocation arguments and the independently read-back result.

## Remaining blocker / limits

1. **Existing-file update is not delivered.** A correct expected hash is checked, but the operation stops before replacement. A stale hash returns `REVISION_CONFLICT` with `currentRevision`. A matching hash returns `UNSUPPORTED_ATOMIC_REPLACE`, leaving bytes, mode, ACL and xattrs untouched. Implementing/proving a safe update protocol, including metadata preservation, remains necessary before closing B012.
2. A generic preflight hash plus rename is not being described as a content-CAS primitive. Native no-replace rename prevents **destination clobber**, not a malicious same-user process from racing source content/name changes. Such races can become unknown after mutation; there is no OS sandbox or cross-process source-revision transaction claim. Core calls themselves are synchronous/serialized through the host's active-run boundary. Stronger source-revision concurrency guarantees remain unproved.
3. Helper execution is synchronous and bounded by a 15-second timeout; cancellation is a **pre-dispatch** guarantee, not an interruptible native commit or retroactive undo. An unknown mutation must be inspected before retry. A crash can leave a staging file; no unverified automatic cleanup/replay is promised.
4. Plain UTF-8 text only: no JSON/YAML structural validation request, CSV generation/formula-safety claim, document extraction, OCR or Office editing was added. Those unsupported extra fields are rejected.
5. Ad-hoc signing is not Developer ID/notarization. The new helper is not a new independent extension/module package and does not complete the entire future SDK.

## Files changed / reproduction

Runtime: `core/files.mjs`, `core/contracts.mjs`, `core/broker.mjs`, `core/policy.cjs`, `native/files-helper.m`, `desktop/main.cjs`, `desktop/preload.cjs`, `desktop/index.html`, `desktop/ui.js`.

Build/docs/tests: `scripts/build-files.mjs`, `scripts/package.mjs`, `package.json`, `.gitignore`, `README.md`, `tests/files.test.mjs`, `tests/files-binding.test.mjs`, `tests/files-packaged.mjs`, and this report/evidence/screenshot. No dependency was added.

```sh
npm test
npm run build:files
npm run package
node tests/files-packaged.mjs
TMPDIR=/Users/apetrenko/.hermes/cache/scratch npm run smoke
```

For development, `npm start` now runs the native build via `prestart`. macOS Command Line Tools `/usr/bin/clang` is required. Existing-file update remains visibly unavailable; do not mark B012 complete from the passing implemented-scope acceptance command.
