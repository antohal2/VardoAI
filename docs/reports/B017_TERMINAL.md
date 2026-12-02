# B017 — Terminal module

## Outcome

Implemented and exercised a bounded **user-controlled, noninteractive local command** path in the actual packaged macOS app: main/panel form → trusted IPC sender gate → shared Core policy + exact native consent → SDK broker → SDK utility worker → managed process group. This report does not change backlog, M0, requirements, or any acceptance scope.

Fresh verification on 2026-12-02:

- `npm test`: **154/154 PASS**, including four new real-process Terminal tests; no skipped tests.
- `npm run package`: PASS, arm64 Electron 45.6.0; build script ad-hoc signs and verifies `.app` with `codesign --verify --deep --strict`.
- `node tests/terminal-packaged.mjs`: **12 packaged scenarios PASS**, actual form and Stop button exercised. Native picker/consent/policy answers, held approvals and worker crash are explicitly synthetic. Commands are locally authored benign fixtures only.
- `TMPDIR="$HOME/.hermes/cache/scratch" npm run smoke`: PASS, pre-existing packaged shell/panel/SQLite/local synthetic CDP/project-restart smoke. Keychain probe and live provider scenario **not enabled**.
- `git diff --check`: PASS. No commit performed.

Evidence: `B017_TEST_LOG.txt`, `B017_PACKAGED_LOG.txt`, `B017_PACKAGED_EVIDENCE.json`. Packaged evidence contains exact consent/arguments/results, independent SQLite records, managed leader/child PIDs with external ESRCH assertions, actual runtime metrics and ASAR/physical worker source hashes compared to the source files. Raw process metrics retain the existing transport's generic `VardoAI text module` service label; the harness identifies the newly created Terminal utility by PID difference, not by mislabeling Text as Terminal.

## Implementation and authority

- `modules/terminal/{index,contract,worker}.mjs`: fixed trusted builtin, SDK v1 manifest/schema, standard initialize/describe/health/invoke/shutdown lifecycle. Runtime worker bytes are copied by the packaging allowlist to physical resources; Core contract bytes are also available in ASAR.
- `core/terminal.mjs`: public shared SDK broker adapter, private Core-selected project/run/installation identity, exact immutable action digest/schema/module revision, durable invocation and dispatch receipts, epoch/cancellation rechecks and canonical resource validation. `core/policy.cjs` accepts `terminal_execute` for global/project/root/resource rules. Any matching deny wins.
- **Every command requires fresh native one-shot consent, including allow/autonomous policy modes.** Policy allow is not autonomous command consent. Renderer `approved`, `origin`, `projectId` or extra request fields are rejected, not authority. There is no model/provider Terminal tool catalogue and no autonomous or offensive workflow.
- The Core registers an abort handler only for its own running SDK call. It may send the narrow manifest-declared `stop_command` RPC for the **same host-selected runId**. This lifecycle stop cannot launch a command, choose a PID or target another run and is not exposed as a renderer method. Execution still travels through the shared SDK authorization/journaling adapter. No SDK protocol/receipt/cancellation semantics were weakened.
- After dispatch the execute RPC itself remains awaited, while the separate stop RPC requests group termination. This preserves the final worker observation even during cancellation. `TerminalObservation` records the resulting output and group status **before** the adapter records cancellation/unknown. The shared adapter conservatively returns `EFFECT_UNKNOWN` for cancellation, revocation, worker loss, or failed result persistence after execution. Observed process death is not proof of rollback or absence of earlier side effects. No automatic replay.
- IPC is accepted only from the actual host main/panel main frame and exact page URL. Worker objects and arbitrary tool names are not exposed. The existing host busy gate serializes user runs. Project/policy revocation aborts the active command; project changes cannot silently rebind it.

## Exact implemented limits

| Area | Implemented behavior |
|---|---|
| Request | Exactly `executable`, `argv`, `cwd`, `env`, `timeoutMs`, `maxOutputBytes`; explicit values required. Strings ≤4096 JS code units, no NUL. No implicit executable lookup or shell parsing. |
| Executable | Absolute normalized canonical path, regular file, executable permission checked by Core and rechecked at dispatch. Symlink aliases are rejected. This is path validation, **not immutable executable/argv-file pinning**. |
| argv | Explicit string array, ≤128 entries, ≤4096 code units each. Metacharacters remain literal argv unless the **user explicitly chooses an interpreter**. `shell:false` is not a ban on interpreters. |
| cwd | Explicit absolute normalized canonical existing directory under an enabled root of the selected project; root dev/inode identity rechecked. This selects working directory and consent resource; it is **not filesystem confinement**. |
| env | Required explicit object; only optional `LANG`, `LC_ALL`, `TZ`, `TERM`, each ≤256 code units. Empty object is allowed. No inherited HOME/PATH/tokens/NODE_OPTIONS or provider credentials. Environment does not block ambient filesystem credential access by trusted commands. |
| Interaction | stdin ignored/EOF; stdout/stderr are pipes; no PTY, input forwarding, shell session or SSH. |
| Output | Retain at most `maxOutputBytes` **raw bytes per stream independently**, range 1024–65536. Continue draining/discarding the rest; separate truncation flags. Final snapshots displayed in UI/history, not live renderer streaming. UTF-8 replacement decoding can expand encoded display size (up to 3× retained bytes for invalid input); no byte-perfect binary artifact claim. No unbounded accumulated output. |
| Runtime | Command timer 100–45000 ms, measured from spawn. Termination overhead is additional: SIGTERM, 200 ms grace, SIGKILL if group still exists, then poll group existence every 25 ms up to 1500 ms and 25 ms output-drain grace. Event-loop/OS scheduling can add latency; no hard real-time claim. |
| Group | `detached:true` creates a managed process group; negative PID signals only that group. Poll negative PID with signal 0; `groupGone:true` requires observed ESRCH, not merely successful signal delivery. Normal leader exit also cleans remaining same-group members. `groupGone:false` is reported rather than silently promoted. |
| Pipe lifetime | Do not await child `close` indefinitely: detached descendants may retain output descriptors. Pipes are destroyed after the bounded observation/drain period. |
| Result | stdout/stderr + truncation flags, exitCode (−1 if no numeric exit), signal, reason (`exited`, `timed_out`, `cancelled`), PID, groupGone, spawnError. SDK `succeeded`/UI `ok:true` means an invocation returned an observation, **not exitCode zero**. UI marks nonzero/spawn/group failures as error and timeout separately. |
| Consent/deadline | Consent must be answered within 30 seconds; late acceptance fails. Dispatch/post-result grant checks permit the requested runtime +10 seconds after timely consent. SDK total operation deadline is requested runtime +40 seconds; individual worker requests cap at 60 seconds. A late dialog can remain visible until resolved/cancelled/operation deadline but cannot dispatch after consent expiry. |
| Persistence | SDK prepared/dispatched/succeeded or unknown receipts plus exact immutable ModuleInvocation; bounded result observation separately durable. Missing final persistence never becomes verified external-effect success. No auto-retry of interrupted commands on restart. |

## Observed lifecycle boundaries — not OS confinement

**No OS sandbox, network isolation, credential isolation, interpreter restriction, process-count/CPU/disk quota or adversarial-command safety is claimed.** Commands and trusted workers run with the current user's ambient OS privileges. They can read/change accessible resources or use sockets regardless of cwd/env. Tests do not exercise network access, credentials, downloaded commands or security attacks.

Two limits were deliberately observed rather than concealed:

1. A benign descendant using a new detached session/process group **survived** while the original managed group was observed gone. The harness independently verified the survivor then explicitly SIGKILL-cleaned it. `groupGone` concerns only the original group, never all descendants. Reparenting/setsid/setpgid escapes are not tracked or stopped.
2. Synthetic **worker SIGKILL during an active command** returned `EFFECT_UNKNOWN`; its managed command survived worker loss because that worker owned the timer/group manager. The harness observed survival, cleaned only its known fixture group, and proved host survival and a **distinct new invocation** recovery. Abrupt host/worker death or an unresponsive worker does not guarantee timeout/cleanup; no false termination claim or replay is made. Graceful host quit with a responsive worker was separately tested and both managed leader and TERM-resistant child were observed gone.

Filesystem/executable/argv-file content can change between validation and OS use; path checks and package hashes do not solve OS TOCTOU. Group identifiers are ordinary OS identifiers, not pidfd-backed immutable handles. The bounded MVP lifecycle proof is for responsive trusted execution and the observed managed group, not containment of malicious processes.

## Packaged acceptance scenarios

1. Actual Terminal form, exact argv/cwd/env, independent stderr and nonzero exit shown as error.
2. stdout/stderr flood retained at independent requested caps with both truncation flags.
3. Timeout: managed leader + TERM-resistant child both ESRCH, groupGone observed.
4. Actual Stop button: leader + child both ESRCH; durable observation plus unknown-effects semantics.
5. Detached survivor limitation observed and harness-cleaned.
6. Native one-shot consent denial.
7. Shared Core durable policy deny with no dispatch.
8. Pending consent revoked; late approval cannot dispatch.
9. Spoofed authority fields and NODE_OPTIONS env rejected.
10. Unauthorized host-like window rejected by IPC sender checks.
11. Worker loss honestly unknown, survivor observed/cleaned, host survives, distinct call recovery.
12. Graceful quit during an active command: leader/child gone, cancellation observation independently read from SQLite after quit.

## Reproduction / user path

From `/Users/apetrenko/dev/VardoAI`:

```sh
npm test
npm run package
node tests/terminal-packaged.mjs
TMPDIR="$HOME/.hermes/cache/scratch" npm run smoke
```

Open `dist/VardoAI-darwin-arm64/VardoAI.app` (or use existing `npm start` for development), choose a project and enable its folder, expand **Terminal · локальная диагностика**, enter a canonical absolute executable, JSON argv, explicit cwd/env and limits, then **Выполнить с подтверждением…**. Inspect the native exact-call review; decline unless it matches the intended command. **Остановить Terminal** requests managed-group stop. Inspect `groupGone`, exit/signal, reason and the persistent history; unknown effects require independent user investigation, not retry.

Backlog/M0 reconciliation is intentionally left to the parent task. This implements only bounded B017, not other M2 modules or the full MVP.
