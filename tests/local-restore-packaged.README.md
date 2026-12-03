# Packaged local backup/restore harness

Run from the repository root:

```sh
TMPDIR="$HOME/.hermes/cache/scratch" node tests/local-restore-packaged.mjs \
  dist/qa05-dialogs-9LxMja/VardoAI-darwin-arm64/VardoAI.app
```

The argument is an **existing unchanged `.app`**, not a build request. Each attempt creates a fresh `dist/local-restore-review/attempt-*` evidence directory and a separate synthetic scratch project/source/restored profile. No credentials, real documents, production changes, or commits are involved.

## Method

- Verify codesign and archive/executable hashes. Match the snapshot/store/dialog/recovery source modules against their actual packaged bytes.
- Create two persistent dialogs with the same model ID on two distinct harness-owned HTTP fixture receivers. Complete actual Core read/tool-result/final-response loops, result/proposal writes, artifact registration, and successful run-bound write receipts. Add a third real Files artifact for the changed-file control.
- Create explicit manual memory and a separate pending candidate through product IPC. Keep dialog A selected and B as the default.
- Close the app and call the sibling `await seedRecoveryFixture({profile,project})`. That helper creates a genuine pending exact-action checkpoint and a separate actual local effect whose durable success receipt is deliberately rejected. Its output honestly remains unknown. The helper's required legacy scheduled-model connection is retained; the harness restores B's dialog default with the real Store method before backup. The original two dialogs/routes remain immutable.
- Use actual `Store.snapshot` (`VACUUM INTO`) and `Store.restore` into a fresh profile. Require checksum, quick/foreign-key checks, exact restored rows, and refusal of corrupt snapshots/overwrites. The baseline uses raw read-only SQLite, not a recovery-triggering Store constructor.
- Install passive probes **before main executes** using the Node inspector. Before any manual artifact reads, require zero native consent/helper opens, zero provider POSTs, unchanged fixture receiver counts, unchanged external files including inode/hash/mtime/ctime, empty run queue, pending checkpoint unchanged except its explicit restart reason, and unknown operation still requiring reconciliation.
- Open the available artifact using its actual history button. Rename one actual target and change another; require product IPC errors plus actual history-button viewer failures, empty/hidden viewer, and immutable historical receipts. Read memory explicitly and require the candidate to remain separate/not indexed.
- Repeat restored startup. State is idempotent; exact informational no-replay/no-grant recovery events may append. Historical rows/receipts never change.

## Latest exercised result

Final current harness: **PASS**, six scenario groups:
`dist/local-restore-review/attempt-VHhpVy/evidence.json`.
Independent read-only SQLite/disk/hash verification:
`dist/local-restore-review/attempt-VHhpVy/independent-verification.json`.
Full source suite: **540/540 PASS**, `attempt-VHhpVy/npm-test.log`.
Accepted-app shell smoke: **PASS**, `attempt-VHhpVy/smoke.log`.
Earlier attempts are preserved, not rewritten as successes.

The successful attempt includes a durable database snapshot/manifest, original row export, pre-manual restored export, post-manual export, second-restart export, actual HTTP request/response bodies, pre-ready probes, historical artifact-byte copies, and recovery-helper metadata. Scratch runtime paths remain in JSON for independent inspection.

## Limits and observations

- Deterministic **fixture provider**, not live LM Studio/Codex inference or remote-service acceptance.
- Database-only backup: external files are deliberately not restored. Historical byte copies are evidence, not a product external-file backup.
- Credential portability is excluded and belongs to the parent's separate lane.
- Each restored startup emitted two discovery-only `GET http://127.0.0.1:1234/v1/models` attempts. This is not zero network traffic; no provider POST/context transmission or fixture receiver replay occurred.
- Startup observation windows are 2.5 seconds and 1.5 seconds, not an unbounded absence proof. No power-loss or OS-sandbox claim.
- Viewer errors can be cleared by asynchronous UI refresh; the harness records actual DOM mutations as well as returned codes and durable failed read Runs. It does not claim a persistent error banner.
- Helper startup updates checkpoint reasons to `RESTART_REVALIDATED_NO_GRANT` / `RESTART_NO_REPLAY` and appends informational events. These are recorded explicitly, not hidden by rewriting historical receipts.
