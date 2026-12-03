# B044 input-read continuation — runtime source verification

## Scope

Implemented the bounded built-in lane: enabled UTF-8 project inputs → scheduled LM Studio model → a new Markdown file. The schedule must explicitly declare **both** `files_read` and `files_create_markdown`; missing/other tools fail closed. No PDF/DOCX/XLSX, Codex, Terminal, Skills, MCP, Memory or generic worker continuation is introduced.

This report covers source/runtime tests only. Packaged automated acceptance and manual live acceptance belong to separate harnesses. No build, commit, OS setting change, user notification click or live-model claim was made by this runtime implementation task.

## Durable input checkpoint

- The existing `background_approvals` table holds version-3 input checkpoints; no schema migration is necessary. Existing version-1/2 output checkpoints remain supported.
- If any enabled input requires `ask`, the adapter parks **before opening any source content or calling the provider**. It pins every enabled source id/root/path, regular non-linked file identity, size, mode, nanosecond mtime/ctime, parent identities, project epochs, model, schedule revision, Run/occurrence and scheduled UTC slot.
- `scopedFiles.metadata()` uses metadata operations only. The first accepted read checks those pins immediately before open, against the opened descriptor before reading any bytes, and after the read. No content hash is calculated before input consent.
- The checkpoint's native preview explicitly lists its metadata-only sources and read/transmission purpose. IPC remains closed: `backgroundReview(project,{id,digest})`; the renderer cannot supply an answer, replacement bytes, authority scope or a grant.
- The trusted adapter's initial metadata-dispatch boundary passes the existing occurrence start guard, creating the separate four-hour approval window. Neither acceptance, output preparation nor restart extends that window; original occurrence start lateness is not reused as the approval deadline.

## Acceptance, revocation and output

- Acceptance reacquires the schedule/file queue resources, rechecks all bindings and journals exact input consent. A durable dispatch marker precedes any accepted content open/provider request.
- The actual existing broker/model loop resumes on the **same occurrence and Run**. Read approvals are answered only for the exact consented source resources, inside this closed runtime; no generic policy allow or reusable token is created.
- Deny still wins. Epoch/scope/root/source/model/definition changes, metadata revisions, cancellation, deadline and unknown receipts are checked before dispatch. A bounded watcher also aborts in-flight provider transport when those guards fail; its original guard reason is retained.
- Output `ask` atomically replaces the input checkpoint payload with the exact generated Markdown checkpoint, keeping the row id but issuing a **new digest**. The previous input digest cannot approve output. The original source consent is journal-bound and carried only for revalidation of the same pinned inputs. A second native decision authorizes only the new Markdown action.
- Existing output `allow` creates the new file without a second prompt; output denial does not create it. All modifying dispatches retain existing broker receipts and readback verification. A known successful write is not relabeled stale by revocation occurring after the verified effect. Lost write receipts remain unknown.

## Restart and notifications

- Unaccepted input restarts to metadata-revalidated `waiting_approval`, without source opens, provider calls, retained answer or grant. A response lost before the dispatch marker is re-asked.
- Dispatched input restarts as `needs_reconciliation`/unknown and cannot replay consent/provider. A parked output resumes only its saved Markdown write, never the model phase. Terminal rows cannot be answered twice.
- The actual Electron notification `click` listener carries the trusted stored project/Run target, checks persisted Run ownership, and opens/focuses that Run, including history-limit fallback. It never invokes approval or review. Notification delivery and a real human OS click are **not verified here**; the routing unit test invokes only a synthetic notification callback.

## Evidence

Commands:

```sh
node --test tests/background-input.test.mjs tests/background-approval.test.mjs tests/background-lm.test.mjs tests/background-lifecycle.test.mjs
npm test
```

**Final source verification:** targeted **46/46 PASS**, full canonical `npm test` **519/519 PASS**, exit 0. Syntax checks of all changed runtime JavaScript and `git diff --check` also passed.

Logs are written under `dist/b044-read-UmPd9z/` as `runtime-targeted-tests.log` and `runtime-tests.log`. The tests use real SQLite, filesystem writes/readback and loopback HTTP transport with a deterministic provider fixture, **not live LM Studio inference**. The targeted input cases include no-open-before-consent/restart, separate output ask/digest, explicit output allow, lost success receipt, post-effect revocation, source identity replacement, policy/scope/source/root/definition revocation, deadlines, cancellation during provider transport, unknown restart/no replay, closed schedule tool declarations and notification-only navigation.
