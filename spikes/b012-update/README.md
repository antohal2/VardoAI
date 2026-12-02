# B012 existing-file update spike

## Question

Can native macOS mechanisms or a no-clobber detached-original protocol provide the existing-file update contract without silently weakening revision, visibility, metadata or recovery guarantees?

## Run

```sh
cd /Users/apetrenko/dev/VardoAI
python3 spikes/b012-update/probe.py
```

Requires macOS, Python 3, Command Line Tools/clang, Foundation, and stock macOS `cp`, `chmod`, `xattr`, `ls`, `id` commands. No packages, network, credentials, app launch, or user files are needed. All fixtures and the compiled native probe are created under a new `~/.hermes/cache/scratch/b012-update-*` directory. JSON is printed to stdout and also saved in that directory. Fixtures are retained for inspection; the script never accepts an arbitrary file as an update target through its public invocation. Internal worker/recovery entry points require the synthetic-root marker, not a production authorization mechanism.

This is a finite counterexample experiment. The coordinator checkpoint has a five-second timeout; its overlap observation is 500 ms. Compilation and native/worker subprocesses have deadlines. A held child is killed/reaped on failure. This does **not** make every underlying filesystem call time-bounded under kernel/storage failure. To apply an overall deadline, use the execution harness's timeout (the recorded run used 120 seconds).

## Verdict: INVALIDATED as a transparent atomic revision-conditional update

**11 cases completed on native macOS/APFS.** This is evidence against the candidate guarantee, not an update acceptance PASS.

- File leases exist in SDK headers, but actual file read/write and directory read acquisition returned EPERM; directory write returned ENOTSUP. Apple's primary XNU source gates acquisition on a private entitlement.
- NSFileCoordinator serialized two participating processes in the observation, but did not stop a third raw writer during the accessor.
- RENAME_EXCL captured/published/restored without overwriting colliding destinations; mismatched captured entries and all colliding versions were retained.
- Detaching the original exposed an ENOENT interval before publication.
- An already-open writer changed the captured original after validation. The staged file could still publish; the mechanism did not freeze the old revision or metadata.
- `cp -p` retained sampled mode/ACL/xattrs but not birthtime. This does not prove that birthtime cannot be copied; it prevents claiming this candidate preserves all metadata.
- Four SIGKILL cuts recovered in fresh processes: restore only when absent and captured snapshot unchanged; otherwise preserve collision/changed capture and report unknown. These are process-failure fixtures, **not power-loss testing or a production recovery engine**.

No application code was changed. Existing-file update remains fail-closed. See `../../docs/reports/B012_UPDATE.md` and `../../docs/reports/B012_UPDATE_EVIDENCE.json` for exact observations, limitations, primary references, and three decision alternatives. The recommended current decision is to keep the strict boundary and leave B012 update open.
