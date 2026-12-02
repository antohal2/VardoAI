# Module SDK v1

The benign builtin Text worker is wired into the production desktop runtime through the narrow async Core module broker (B014). B015 adds a **data-only installer** and trusted-host install review UI; installed external modules remain disabled in the product. General external tool registration, activation controls and optional module screens are not implemented. This does not replace `core/broker.mjs`.

## Staged installation (B015)

`ModuleInstaller.open(privateManagedDirectory)` is Core-only. Use one owner per directory; do not expose the instance to renderer/model/module code.

- `stageLocal(absoluteFolder)` copies to private staging, with no executable imports or hooks. `stageGitHub({owner,repo,commit})` downloads a **public repository root at a full lowercase 40-hex commit**, using fixed GitHub HTTPS Git commit/tree/blob GET endpoints, no credentials or redirects, 60s total deadline. Branches/tags, archive/release URLs, submodules, LFS resolution and private repositories are not supported.
- Both return an opaque review ID, validated inline-schema manifest, version, package SHA-256 revision, raw manifest SHA-256, origin and size/count. Native host UI shows identity, effects/capabilities, hashes, origin and the no-OS-sandbox warning. Nothing is installed until `commit({reviewId,revision,trust:true})` matches that exact pending review; decline calls `discard(reviewId)`. Review expires in 15 minutes; at most 8 pending reviews per manager.
- Limits: 1000 **entries including directories**, 16 MiB total, 4 MiB per file, depth 16, relative ASCII paths ≤512 bytes. Reject absolute/traversal/backslash/empty segments, case-fold collisions, leading/trailing spaces, trailing dots, symlinks, special files, `.git`, `node_modules`, and any non-empty package.json scripts/dependency maps. Local hardlinks are copied as ordinary independent bytes, not retained as links. File modes are normalized, not used as execution grants. Source/managed-tree overlap is refused. Requiring a build yields `BUILD_REQUIRED`; the installer never runs npm, dependency scripts or build/install hooks.
- GitHub metadata is bounded before parsing. Commit/tree identity, non-truncated complete parent tree metadata, allowed regular file modes, blob sizes/base64 and Git blob SHA-1 are checked; installed identity is the SDK package SHA-256. These hashes do **not** authenticate the author or prove harmlessness.
- Managed `packages/<revision>` stores copied bytes, never a live reference to the source. `registry.json` atomically replaces the installed pointer with UUID, version/manifest, revision/hash, origin, timestamp and `user_reviewed` trust. No installer method executes package code. Packages start disabled; activation is deliberately absent from renderer IPC/UI.
- For a trusted Core integration only, `setEnabled(id,true)` allows `acquire(id)` to return a branded descriptor/installation UUID/capability epoch and an idempotent `release()`. **This is not a permission grant**: worker calls must still go through the existing exact-action Broker. Core must retain the lease until its worker/run has stopped. An update while leased stays pending; new leases are refused until all old leases release. Old workers keep their old copied bytes. Tool/schema/effect/capability changes increment epoch and disable new activation; restarting the manager disables every module. Old package revisions are retained, not deleted or hot-overwritten.

The app exposes **Модули · установка и обновление** in both trusted windows. Local paths come only from the native folder picker. GitHub payload accepts only owner/repo/commit; renderer cannot submit trust, review IDs, destination or activation flags. Existing sender/main-frame checks apply. No agent/model-driven install API is added.

Verification: `node --test tests/module-install.test.mjs`, then `npm run package && node tests/install-packaged.mjs`. Optional network-only negative proof: `node tests/install-github-live.mjs`. The latter fetches a real public README-only immutable snapshot, verifies blob bytes and refuses its missing manifest; it is **not** proof of a real third-party module install. Valid GitHub module lifecycle is a labeled injected HTTP fixture, never fetched-code execution. See `docs/reports/B015_INSTALL.md` for exact evidence/limits.

Storage is Core-owned and version-addressed, not OS-immutable or sandboxed against same-user tampering. Revision checks detect changes at install/acquire/start; they cannot eliminate same-user filesystem races or prevent an already trusted worker using ambient Node/OS APIs. Multi-process writers, global disk quota/garbage collection, power-loss/fsync durability, uninstall/data disposition and dependency/import confinement remain outside B015. Abandoned staging and historical revisions are never activated automatically.

## Run the evidence

From the repository root:

```sh
node --test tests/sdk*.test.mjs
npm test
```

No dependency installation, package build, Electron launch, network connection or arbitrary install hook is needed. Tests create temporary synthetic modules under the configured OS temporary directory, launch real child processes and remove their fixtures.

## Trusted host API

- `inspectLocalModule(directory, manifest)` validates an already local package, recursively fingerprints its files plus manifest, refuses symlinks and path traversal, and returns a branded descriptor. Limits: 1,000 files / 16 MiB; manifest and messages: 1 MiB. This is inspection, **not installation or immutable managed storage**.
- `new ModuleWorker(descriptor, {trusted: true, timeoutMs})` is a privileged Core-only object. Trust must come from the host's installation state, never from package metadata, model arguments or module UI. The descriptor's manifest is cloned/frozen; the package fingerprint is checked again before activation.
- `await start(settings)` launches the trusted bootstrap, validates `hello`, then awaits successful `initialize` before `ready`.
- `describe()`, `health()`, `invoke(tool, args, context, {signal, onProgress})`, `shutdown()` exercise real IPC. AbortSignal is translated into a correlated `cancel` message. An uncooperative request times out and terminates that worker; shutdown is bounded and escalates to SIGKILL.
- `invoke` validates complete input and context before IPC. The bootstrap repeats validation, provides a cooperative AbortSignal/deadline and structured progress, validates output, and replies with a result envelope. Host validates again. Remote errors expose stable codes, not stack traces; diagnostic references are currently null.
- `modules/text` is a benign builtin using exactly this descriptor, bootstrap and lifecycle. Its only tool counts supplied text; it requests no capabilities. It is not a Files or Terminal replacement.

Worker states exercised here: `installed_disabled → starting → ready`, degraded health disables dispatch, `stopping → installed_disabled`, and failure on crash/protocol violation/timeout. Restart requires explicit shutdown/reset, then a fresh start. Manifest incompatibility is rejected during inspection rather than registering an incompatible worker.

## Wire and schemas

Every message has exact `protocolVersion`, `messageId`, `correlationId`, `type`, `payload`. Version 1 only. Direction-specific types, payload keys, replay IDs, correlation and request/result type matching are checked. Host owns the child IPC channel; a body `origin`, actor or project field cannot choose a different identity. Progress is a fraction in [0,1]. Results carry status, structured output, artifact/source references, warnings and completeness.

Schemas are inline in this first SDK revision. The explicit draft 2020-12 subset supports `type`, object `properties`/`required`/`additionalProperties:false`, array `items`, `enum`, `maxLength`, `maxItems`, and the exact optional `$schema` dialect URI. Objects are closed. Unsupported keywords, references, schema file paths and optional manifest UI/settings-schema fields fail registration; they are not silently ignored. JSON data is finite, prototype-free and depth-bounded. This is **not** a complete draft 2020-12 implementation or the complete package manifest from the proposed extension specification.

## Async Broker integration contract

`createModuleBrokerAdapter({worker, snapshot, current, authorize, journal, settings})` must be constructed only by Core. Do not expose the worker or constructors to a renderer, provider or module. Its narrow `invoke` accepts tool/arguments plus signal, deadline, resource handles and operation key; caller-supplied project/actor/approval fields are rejected.

Core supplies:

1. A trusted snapshot: installation UUID, project ID, run UUID, context and capability epochs. `current()` must be bound to **that exact run/project**, return its `active` state and current epochs, and never rely on worker/model fields.
2. An `authorize(action, digest)` callback. It receives a deeply immutable exact action, including installation UUID, provider kind, tool/schema revision, package revision, arguments, handles, effects/capabilities, settings, epochs and deadline. It must resolve actual resources, apply policy and exact approvals, acquire conflict locks, and return a **synchronous throw-on-denial** recheck closure. Returning false also denies. An asynchronous recheck is rejected. Approval waits are abortable/deadline-bounded; late approval cannot resume dispatch.
3. A `journal(receipt)` callback. It must durably complete or reject; callbacks are currently required to settle (the adapter does not cancel a hanging storage write). Receipts bind the action digest, run/project, operation and package revision. `dispatched` is the durable **dispatch intent**, recorded before the final guard/IPC; `cancelled_before_dispatch` may therefore follow it. It is not proof that the module executed.
4. A Core-owned AbortSignal connected to run cancellation/revocation. Epochs and active state are rechecked around authorization, after journaling, after the recheck closure and before IPC, and before returning output. There is no polling-based proactive epoch notification while a worker is running; connect the signal for prompt interruption.

Read failures after dispatch are `failed`. Crashes, lost responses, cancellation, stale scope or failed durable success journaling after changing tools are conservatively `unknown` and throw `EFFECT_UNKNOWN`. No automatic retry/deduplication is provided; operation keys are forwarded. Artifact/source strings from a module are untrusted references, **not** grants or verified artifacts; Core must resolve them before access/publication. Cross-module host service calls are not exposed.

The narrow production Text adapter now implements the async authorization/journaling path; see `core/module-broker.mjs` and the B014 packaged report. It does not expose a generalized external-module resource resolver or dynamic catalogue. Never pass a worker Promise to the synchronous Files dispatch method: that would violate its receipt semantics.

## Security and integration limits

The SDK supports Node `child_process.fork` and packaged Electron utilityProcess/MessagePort through the trusted transport adapter. `env:{}` and `execArgv:[]` avoid inheritance of host environment/Node options; stdio is ignored and no host credentials are sent. The B015 installer network path is data-only and separate from worker execution.

**A worker is trusted installed executable code, not an OS sandbox.** It still runs as the current OS user and can import Node APIs, read accessible files, spawn processes or open sockets. Requested capabilities describe Broker-mediated actions; they do not restrict arbitrary code at the OS level. Message size limits are application checks after IPC deserialization, not protection against a malicious executable exhausting OS resources.

Package fingerprinting does not prove authorship/safety and cannot eliminate a filesystem mutation between recheck and import. B015 adds version-addressed storage/review/leases, not OS-enforced immutable storage. Dependency/import confinement, UI sender/CSP/resource-protocol checks for external screens, full activation/disable/uninstall integration, and production Files/Terminal migration remain separate work. Do not mark the overall independence/optional UI gates complete from installer or standalone SDK tests alone.
