# Module SDK v1 — isolated implementation

This directory is **not wired into the production desktop runtime**. It is an executable Node implementation of the module contract and an integration surface for Core. It does not replace `core/broker.mjs`.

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

The existing production Broker only permits synchronous verified Files effects. Do **not** pass a worker Promise to that dispatch method: it would violate its receipt semantics. A future Core async path must implement this contract, persistence/recovery, resource locking, activation/update reference counts and trusted caller binding before registration.

## Security and integration limits

The transport here is Node `child_process.fork` with a private JSON IPC channel and trusted bootstrap, **not** packaged Electron utilityProcess/MessagePort integration. `env:{}` and `execArgv:[]` avoid inheritance of host environment/Node options; stdio is ignored and no host credentials are sent. There is no download/install/network API in this SDK.

**A worker is trusted installed executable code, not an OS sandbox.** It still runs as the current OS user and can import Node APIs, read accessible files, spawn processes or open sockets. Requested capabilities describe Broker-mediated actions; they do not restrict arbitrary code at the OS level. Message size limits are application checks after IPC deserialization, not protection against a malicious executable exhausting OS resources.

Package fingerprinting does not prove authorship/safety and cannot eliminate a filesystem mutation between recheck and import. Managed immutable revision storage, dependency/import confinement, UI sender/CSP/resource-protocol checks, live update/disable/refcount management, production Files/Terminal migration and packaged Electron evidence remain separate work. Do not mark the overall B014/QA independence gates complete from these tests alone.
