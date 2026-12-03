# B051 — Terminal / Skills / Memory policy alignment

## Result

Implemented and verified with harmless local fixtures. `allow` now skips **action** consent within its scope, `ask` requires literal `true`, and `deny` blocks before execution/disclosure. Installation/activation trust remains independent. No Terminal tool was added to model tools, and no provider inference, offensive tools, private files or credentials were used.

## Policy contract

- Terminal does **not** treat a global/project/root/cwd `allow`, wildcard `*`, or autonomous default as permission for arbitrary executable code. Such rules still require exact action consent.
- Skipping Terminal consent requires a native-confirmed `setPolicy(project, rule)` rule with `tool: 'terminal_execute'`, `scope: 'resource'`, `resource: command.cwd`, and an additional `action` object:

```js
{
  command: { executable, argv, cwd, env, timeoutMs, maxOutputBytes },
  skill: null // direct Terminal; for a Skill use {handle, revision, sha256}
}
```

All command fields and the entire ordered argv must match; there is no prefix/glob matching. Unknown keys and unbounded action schemas are rejected. Normal policy specificity applies; a matching deny always wins, and confirm mode still asks. Different bounded commands coexist. Adding a bounded allow cannot delete a broad deny.

- The existing native-confirmed policy IPC can persist bounded rules; the existing generic policy form alone cannot create a bounded command rule. No new command-rule editor was added.
- Command validation, canonical executable/cwd checks, trusted root identity, project/run/module identity, exact action digest, schema revision, cancellation, capability/context epochs, resource rechecks and expiry remain in force. Skill identity/revision/hash is included in the immutable module action settings/digest. Module revision changes invalidate dispatch.
- Script execution uses the immutable imported bytes, not a mutable source path. `Skills.authorizeRead`, `authorizeContext` and `authorizeScript` return private exact-revision freshness leases. Ask consent does not become an application-wide grant. Revocation, policy changes, context changes and package tampering invalidate pending work. Ask preview uses installed metadata before loading resource contents.
- Skill import remains disabled by default; activation still requires separate native trust consent even when `skills_read` is allow. Activation is not an action permission. Skills reads, context inclusion and script preparation now independently apply action policy. Standalone reads and script preparation participate in cancellable host runs.
- Memory create/search/edit/delete/derive and mode operations use action policy instead of unconditional consent. Reads needed by edits/derivation and global search are checked too. A project read allow alone does not silently authorize global memory. Source-backed memory still goes through Files permissions and revision checks. Mode rules, record revisions, atomic transactions and epoch invalidation are preserved. Consent previews are copied so a callback cannot mutate pending Memory bytes.

## Verification

Initial red tests observed unsupported bounded rules, redundant Memory consent and the missing Skills authorization API. A separate red regression demonstrated mutable Memory preview bytes; the subsequent copy fixes it.

Executed targeted tests (not the whole repository suite, as requested):

```sh
node --test tests/policy-alignment.test.mjs tests/terminal.test.mjs tests/skills.test.mjs tests/memory.test.mjs tests/memory-modes.test.mjs
node --check desktop/main.cjs
npm run package
node tests/policy-alignment-packaged.mjs
git diff --check
```

- **29/29 targeted tests PASS**, including 7 new policy-alignment tests.
- Follow-up verification explicitly requested the canonical full suite: `npm run test` completed with **289/289 PASS**, zero failures/cancellations/skips (exit 0). This supersedes the earlier targeted-only verification scope; no repair was required.
- A subsequent full-suite attempt hit the tool's 300-second timeout while `tests/documents.test.mjs` remained pending after its XLSX case (285 passes, one cancelled suite; exit 124). The isolated documents suite then passed **15/15** without code changes. A fresh canonical full-suite rerun follows this report update; do not treat the interrupted attempt as a pass.
- **12 packaged cases PASS** against the rebuilt ad-hoc-signed macOS arm64 app (Electron 45.6.0). `B051_PACKAGED_EVIDENCE.json` contains exact packaged-source hashes, native dialog observations, immutable-action digest verification, worker receipts and independent SQLite readback.
- Positive observations: exact command stdout `B051 bounded command`, changed-argv ask/accept stdout `B051 changed`, exact skill stdout `B051 bounded script`, Memory create/search/settings with zero action prompts, persisted Memory edit revision 2.
- Negative observations: broad Terminal allow still prompts; declined changed argv, deny over exact allow, denied Skills reads/script preparation, revoked activation, cancellation during held read consent with late acceptance, script tampering/revocation immediately before dispatch, cross-project and confirm-mode scope boundaries, non-boolean consent and preview mutation cannot widen actions. Unit tests also cover managed-process timeout/cancellation, inherited-env absence and stale epochs.
- The packaged fixture observes exactly three Terminal executions; declined/denied requests contribute no observations. SQLite independently retains the approved memory bytes after the denied delete.

Native pickers/consent answers and held dialogs are **synthetic**. Host IPC, worker processes, harmless subprocess effects, packaging/signature verification and SQLite storage/readback are **real**. Expected IPC denial/cancellation errors appear on stderr; shutdown can also log rejected renderer refreshes after sender teardown. Neither is counted as a successful action. Live model inference is **NOT_RUN**, not claimed by this task.

## Files changed for B051

- `core/policy.cjs`, `core/terminal.mjs`, `core/skills.mjs`, `core/memory.mjs`, `core/memory-modes.mjs`.
- `desktop/main.cjs`, `desktop/store.cjs`, `desktop/storage-schema.cjs` (additive bounded-policy storage; existing migration checksums unchanged).
- `tests/policy-alignment.test.mjs`, `tests/policy-alignment-packaged.mjs`.
- `docs/reports/B051_PACKAGED_EVIDENCE.json`, this report.
- `scripts/package.mjs`: added the concurrently introduced `core/recovery.cjs` to the explicit runtime allowlist after a real packaged startup failed on that missing module. No recovery implementation was changed here.

## Boundaries / issues

- Arbitrary trusted executables still have ambient OS rights; canonical cwd and exact argv are **not** an OS sandbox, and direct executable-path rules do not pin every file a program might later read. Use only separately trusted code. Imported Skill package revisions are content-pinned. No ambient credentials are inherited by the Terminal child.
- Exact rule creation remains an explicit host-native-confirmed policy operation, never an authority supplied by model/tool content. No model Terminal exposure or broad executable delegation was introduced.
- Initial packaged startup attempts failed because the shared working tree had gained a Store dependency on `recovery.cjs` outside the packaging allowlist. The allowlist fix was rebuilt and the actual packaged cases rerun successfully. One harness cancellation expectation was corrected to accept the queue's actual `CANCELLED` result rather than demanding only `STALE_SCOPE`.
- Existing unrelated/adjacent module-broker and other work was retained. Backlog, M0 and commits were not touched. Older milestone reports/evidence remain historical; their unconditional-consent wording is superseded by this scoped contract, not reclassified as fresh B051 evidence.
