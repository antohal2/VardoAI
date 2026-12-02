# B012 — existing-file update investigation

## Outcome

**Existing-file update remains BLOCKED; B012 is not completed by this work.** Production `native/files-helper.m` and the broker are unchanged. Matching-revision update still returns `UNSUPPORTED_ATOMIC_REPLACE`; stale content returns `REVISION_CONFLICT`. No unconditional rename, swap-and-check, truncate-in-place, or weaker fallback was added.

The proposed detached-original protocol provides useful **no-clobber capture/publication/restoration**, but the tested composition is **not an atomic conditional replacement**. It has an observable missing-name interval and does not freeze a captured inode against an already-open writer. Making this a transparent implementation of `write_text` would require changing the concurrency/visibility contract, not just implementing recovery. No such decision was made, and `docs/08_FILES_AND_TERMINAL.md` is unchanged.

## Scope and reproducibility

Observed **December 2, 2026**, on the actual Mac: macOS **27.2.1 / 26B131**, arm64, Darwin **27.2.0**. The probe's fixture filesystem reports **APFS**. This is native execution, not a Linux mock or inference from documentation.

```sh
cd /Users/apetrenko/dev/VardoAI
python3 spikes/b012-update/probe.py
npm test
```

The standalone probe compiles its Objective-C component with `/usr/bin/clang`, uses actual `renameatx_np(..., RENAME_EXCL)`, and creates only synthetic resources under `~/.hermes/cache/scratch/b012-update-*`. It has a finite case list, checkpoint timeouts, subprocess deadlines, and kills/reaps held child processes. It does not import the application or enable an update API. Internal crash/recovery entry points require the synthetic-root marker; this is an accidental-misuse guard, not a security boundary.

Recorded run: `B012_UPDATE_EVIDENCE.json`, **11 completed cases**, at `2026-12-02T17:38:06+0700`; source SHA-256 values are included. Fixtures and native binary retained at:

```text
/Users/apetrenko/.hermes/cache/scratch/b012-update-90kizn92
```

The evidence records probe observations, not a production acceptance PASS. `npm test` was run before and after the experiment: **79 passed, 0 failed, 0 skipped** both times. Existing production tests, including the refusal and metadata-preservation-on-refusal cases, were not changed. Packaged-app acceptance, new AI inference, power interruption, and a production update implementation are **NOT_RUN** here.

## Contract being preserved

`docs/08_FILES_AND_TERMINAL.md`, §§2 and 9, requires revision-based overwrite decisions, no silent overwrite after a conflict, staged/verified text and atomic publication where applicable, original mode/execute bits, and either verified metadata preservation or an explicit limitation **before replacement**. A sequence of atomic operations is not necessarily an atomic operation as observed by other readers. The wording “where applicable” is not treated as permission to silently turn an ordinary existing-file update into a temporarily absent pathname with possibly manual restoration.

`docs/00_DECISIONS.md` U22 still requires editing; leaving it blocked is not claiming that save-as fulfills editing. Existing guards, permissions, receipts, and no-clobber create/move remain intact. No backlog, M0, ADR, launch instructions, or application source was edited; no commits were made. Pre-existing untracked `IDEA.md` was left alone.

## Native primitive findings

| Candidate | Finding | Applicability |
|---|---|---|
| `renameat` / ordinary `rename` | Local `rename(2)` describes replacing the destination; no expected inode/hash argument exists. | Atomic visibility is **not revision CAS**. Check-then-rename remains unsafe against an intervening replacement. |
| `RENAME_EXCL` | Actual APFS operations returned `EEXIST` on occupied publication/restoration targets. | Good atomic absence condition, not an expected-existing-file condition. Never fall back to ordinary rename. |
| `RENAME_SWAP` | Local man page specifies unconditional atomic exchange, and rejects combining SWAP with EXCL. | Inspecting the swapped-out inode happens after exposing the replacement; rollback can collide. Not expected-revision CAS. No swap implementation was attempted. |
| `fcntl`/OFD locks / `flock` | Local `fcntl(2)` calls the locks advisory. | Can serialize participants, not arbitrary tools/editors; cannot justify a stronger filesystem guarantee. |
| File/directory leases | Actual native results below; public header constants exist but acquisition is gated. | Not a usable public mechanism for this app in the tested configuration. |
| `NSFileCoordinator` | Two native processes coordinated a single URL, but a raw subprocess changed its bytes during the first accessor. | Useful cooperation with participating apps/presenters, not exclusion of ordinary POSIX writers. |

### APFS leases: checked, not assumed absent

The installed SDK exposes `F_SETLEASE=106`, `F_GETLEASE=107`, and `F_SETLEASE_ARG(type, expectedOpenCount)`. The probe used that macro with an expected count of one, not an invented Linux lease API.

Actual APFS results from the unprivileged probe:

- Regular-file read lease: `-1`, `errno=1` (**EPERM**).
- Regular-file write lease: `-1`, `errno=1` (**EPERM**).
- Directory read lease: `-1`, `errno=1` (**EPERM**).
- Directory write lease: `-1`, `errno=45` (**ENOTSUP**).
- `F_GETLEASE` returned `F_UNLCK=2` after each attempt; it did not report an acquired lease.

Apple's published XNU source independently explains this: `allow_setlease` checks `com.apple.private.vfs.file-leases`, `vnode_setlease` returns EPERM without it, and `kern_descrip.c` rejects directory write leases. Apple's lease tests carry that private entitlement. No entitlement was added, no root escalation/sysctl was attempted, and ad-hoc signing was not represented as a way to acquire an Apple-private right.

Published source also implements lease-break handling with a timeout. Even a hypothetically entitled process would need a separate proof of directory/name protection, existing descriptor/mmap behavior, breaks, suspension and crash recovery. It would not follow from a lease constant or a successful lease syscall that expected-revision replacement is universally safe. The published source is explanatory evidence, **not asserted to be the exact source of this newer running kernel**; the actual errno results are the host evidence.

### Cooperative coordination

The experiment holds an `NSFileCoordinatorWritingForReplacing` accessor open in process A. Process B's coordinated write did not enter during a bounded 500 ms observation; after releasing A, B entered and completed. In that interval, a third, **nonparticipating** process successfully wrote `UNCOORDINATED WRITE\n`; A read those changed bytes before leaving its accessor.

Thus coordination works for the tested participants but does not enforce the required revision condition against nonparticipants. It remains applicable as an interoperability layer for document-based apps/file presenters, or in a separately specified all-participants-managed environment. It must not be used to relabel an unconditional rename as CAS. An eventual integration would also need bounded waits/cancellation and a fresh policy check immediately before effects; no production coordinator integration is claimed here.

## Detached-original protocol: actual counterexamples and recovery

The candidate was deliberately examined rather than dismissed merely because there is no rename-CAS flag:

1. Create a private `0700` sibling transaction directory; stage/flush bytes. Crash fixtures write a minimal JSON intent (not a production versioned journal) containing original device/inode/link count/content SHA-256 and metadata, then fsync the intent/directory.
2. Atomically capture the **currently named entry** into `transaction/original` using descriptor-relative `RENAME_EXCL`. Inspect the captured device/inode, revision and sampled metadata, not just a descriptor opened before capture.
3. On mismatch, do not publish; restore the captured entry with `RENAME_EXCL` **only if the old pathname is absent**. If occupied, retain both versions and report an unresolved effect.
4. On a matching capture, publish the verified stage with `RENAME_EXCL` **only if the pathname is absent**. On a collision, preserve destination, stage and captured original. Do not retry with overwrite.
5. Recover conservatively from retained intent plus actual namespace/identity/content/metadata. Never infer success from the last recorded phase alone; never reapply an uncertain write automatically.

| Tested case | Actual observation |
|---|---|
| Matching capture, successful publish | Captured inode/revision/sampled metadata survived rename. Between capture and publication, opening the public pathname returned **ENOENT**. |
| Source name changed after precheck | Captured the different inode; validation detected mismatch. With no collider, no-clobber restoration returned that captured entry to its old name; the external backup was retained. |
| Mismatch plus destination collision | Restore returned EEXIST; both collider and mismatched captured file remained. No overwrite or cleanup. |
| Publication collision | Both publication and restoration returned EEXIST; destination, staged replacement and captured original all remained. |
| Writer holding the original descriptor | After capture validation, a separate process wrote `LATE EXTERNAL EDIT\n` through the retained descriptor. A later mode/xattr mutation also reached the captured original. Publication of the staged text still succeeded. The public file had the new staged content and old `0750` mode while the original retained late bytes and `0700` mode. |
| SIGKILL after detach, name absent | Fresh recovery process read intent, checked captured snapshot and restored with EXCL; no content update was retried. |
| SIGKILL after detach, new collider | Recovery returned `UNKNOWN_OCCUPIED_PRESERVED`; captured original and collider retained. |
| SIGKILL after publication, before completion record | Recovery preserved the published replacement and original; reported `UNKNOWN_OCCUPIED_PRESERVED`, not success or automatic retry. |
| SIGKILL after detach, captured data subsequently changed | Fresh recovery returned `UNKNOWN_CHANGED_CAPTURE_PRESERVED`; kept changed capture and stage, did not restore or publish. Public pathname remained absent. |

These are deterministic scheduled interleavings, not probabilistic stress loops. Keeping all versions is substantially better than data destruction, but **preserved in a hidden recovery directory is not the same as maintaining the user's visible file or reporting a revision conflict before change**.

### Why not ship it under the present contract?

- **Visibility/atomicity:** capture and publication are two syscalls. There is a real ENOENT interval even with no competing writer. A crash can extend it until recovery, and a conservative conflict can leave it unresolved. The protocol is a recoverable namespace transaction, not one atomic replacement.
- **Mutable captured inode:** `0700` is not exclusion of other same-UID processes and does not revoke already-open descriptors. Capturing the right inode/hash once does not freeze its revision or metadata. Another prepublication check merely moves the last-check boundary. Postpublication checking can detect a problem only after publication and must then return unknown; it does not retroactively provide CAS.
- **Metadata:** the synthetic `cp -p` stage retained `0750`, owner/group, one ACL, the custom xattr and the observed provenance xattr. However, **birthtime differed**. Zero file flags were sampled, not nonzero-flag preservation. Resource forks, Finder metadata variants, compressed/dataless files, security-restricted xattrs, timestamp policy, ACL inheritance, privileged ownership changes, concurrent metadata changes and failed copying were not comprehensively validated. Birthtime is not proved impossible to preserve; it is a concrete reason this candidate is not a verified general metadata-preserving implementation. Unsupported classes would need pre-detach refusal, not a warning after replacement.
- **Recovery/durability:** fixture intent and relevant files/directories were fsynced; real SIGKILL and fresh-process recovery were exercised. **This is not power-loss durability testing.** No production authenticated/versioned journal, atomic phase-record replacement, SQLite receipt linkage, directory identity recovery, torn/corrupt journal handling, disk-full/I/O-failure matrix, retained quota/garbage-collection policy, or safe orphan discovery exists. A private sibling directory is not trustworthy against a hostile same-UID writer. `F_FULLFSYNC`/storage ordering and actual power-failure behavior require an explicit design/proof; ordinary fsync plus a process restart is insufficient evidence.

These are bounded findings, not a theorem that no future platform mechanism can work. Investigation stopped after the public-lease blocker, cooperative/noncooperative test, deterministic protocol counterexamples, and recovery cuts; no endless alternate-syscall search was used.

## Specific decision alternatives

1. **Keep the strict boundary — recommended now.** Leave existing-file update unavailable; keep staged no-clobber create, offer a separate proposed sibling file/patch for inspection, and retain B012's open requirement. This does not deliver existing-file editing, but needs no weakening of docs/08. A future implementation needs a demonstrably sufficient native mechanism or an explicitly enforceable ownership model.
2. **Explicit cooperative-only editing mode.** Restrict its promise to files whose writers/readers participate in the agreed coordination protocol, integrate NSFileCoordinator and per-resource serialization, preserve/verify supported metadata before replacement, and clearly exclude ordinary editors/tools outside that protocol. Atomic visibility is achievable with ordinary rename **under the cooperation assumption**, not unconditional revision CAS. There is no proof here that ordinary user-selected project folders meet this assumption. This requires a user-visible contract decision, not a quiet default.
3. **Explicit recoverable detached-update mode.** Accept the missing-name window and retained-original conflict workflow as product behavior; specify when an approved revision is considered captured, what happens to later old-descriptor writes, exact metadata exclusions/refusal, retention, recovery UI, and unknown receipts. Then implement a durable journal and fault matrix before enabling it. This is not a drop-in atomic `write_text`; accepting it would be a concrete semantics change. The spike is not production-ready recovery code.

No option was silently selected except retaining the existing fail-closed behavior. If an implementation decision is required, ask one question: **keep strict atomic/revision semantics blocked for now, or explicitly authorize one of the two narrower editing contracts?**

## Primary references consulted

- Local installed SDK: `usr/include/sys/fcntl.h` (`F_SETLEASE`, `F_GETLEASE`), `usr/include/sys/stdio.h` (rename flags), `usr/include/sys/attr.h` (volume capabilities).
- Local `man 2 rename` and `man 2 fcntl`: replacement/exclusive/swap semantics, advisory locks, fsync barriers/full flush. Documentation evidence is separate from the actual APFS probe.
- Apple's NSFileCoordinator API and File System Programming Guide, “The Role of File Coordinators and Presenters”, retrieved December 2, 2026:

```text
https://developer.apple.com/documentation/foundation/nsfilecoordinator
https://developer.apple.com/library/archive/documentation/FileManagement/Conceptual/FileSystemProgrammingGuide/FileCoordinators/FileCoordinators.html
```

- Apple XNU primary source pinned to commit `f6217f891ac0bb64f3d375211650a4c1ff8ca1ea`, fetched and compared with the initially retrieved source:

```text
https://github.com/apple-oss-distributions/xnu/blob/f6217f891ac0bb64f3d375211650a4c1ff8ca1ea/bsd/vfs/vfs_subr.c
https://github.com/apple-oss-distributions/xnu/blob/f6217f891ac0bb64f3d375211650a4c1ff8ca1ea/bsd/kern/kern_descrip.c
https://github.com/apple-oss-distributions/xnu/blob/f6217f891ac0bb64f3d375211650a4c1ff8ca1ea/tests/file_leases.entitlements
https://github.com/apple-oss-distributions/xnu/blob/f6217f891ac0bb64f3d375211650a4c1ff8ca1ea/tests/file_leases.c
```

## Files added

- `docs/reports/B012_UPDATE.md` — this bounded finding/decision report.
- `docs/reports/B012_UPDATE_EVIDENCE.json` — actual host results and probe hashes.
- `spikes/b012-update/probe.py` — finite native/synthetic protocol experiment and conservative crash recovery demonstration.
- `spikes/b012-update/native-probe.m` — native lease and cooperative-coordinator probes.
- `spikes/b012-update/README.md` — execution instructions and verdict.
