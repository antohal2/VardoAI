# ADR 006 — bounded Core-owned MCP tools client

Date: 2026-12-02. Status: implemented and locally verified for the bounded B018 slice; not acceptance of general MCP compatibility, remote authentication or the whole MVP.

## Decision

Use a small dependency-free Core-owned legacy tools client for stdio and numeric loopback Streamable HTTP. Explicitly pin either `2025-11-25` or `2025-06-18`; reject a different initialize result rather than infer an era or silently downgrade. These are legacy revisions, **not latest**. The official `2026-07-28` versioning document describes a different per-request-metadata era; this implementation rejects it.

`core/mcp-client.mjs` owns wire/lifecycle. `core/mcp.mjs` owns private connection/project binding, validated catalogue, exact action, shared Core policy evaluation and authorization/revocation. Host main/panel exposes only connect/call/revoke through its existing actual-sender/main-frame gate. No provider catalogue or model-direct execution is added.

A native connection review grants trust to the configured executable/argv/cwd or exact loopback endpoint for this application session. It permits startup/discovery, not tool execution. Every call additionally requires fresh exact native consent, even with allow/autonomous policy. Unknown server annotations never reduce this requirement; all calls are conservatively external effects. Results/metadata remain data.

## Alternatives and scope

- **Official SDK:** remains the preferred candidate for broader compatibility/OAuth from the extensions proposal. No official SDK version has been integrated or tested here; this is not an SDK certification. Selecting an unexamined dependency and enabling its broad callbacks, remote auth and fallbacks would exceed the deliberately local fixture scope of this task.
- **Complete custom dual-era client:** requires modern discovery/metadata, authentication, resumption and a larger compatibility matrix. Not necessary to establish the requested bounded transport/authority path; deliberately not claimed.
- **Chosen bounded client:** reuses the already-tested SDK JSON/schema subset and shared Core policy evaluator without altering SDK wire contracts. It supplies explicit rejection and known limitations rather than pretending to cover arbitrary MCP servers.

This is a technical implementation choice, not a change to product U20 or a user selection of a particular technology. The full extensions/authentication targets remain open. No M0/backlog status changes are made by this ADR.

## Consequences

Auth support is **none**: no bearer/custom headers, cookies, OAuth/OIDC, metadata discovery, credential refs, or stdio secret environment. Only explicitly trusted numeric loopback plaintext HTTP is accepted; remote HTTP/HTTPS and hostnames are rejected. OS-backed credential support must be implemented and separately verified before an authenticated server can be claimed compatible.

Live connections/catalogue registries are ephemeral and project scoped; run actions/receipts and the displayed nonsecret connect-result metadata (configuration and observed catalogue) are durable history, not active grants. Never place secrets in configuration/argv/arguments. Restart does not re-launch code, re-trust endpoints, reconnect or replay unknown effects. A connection/schema change requires explicit revoke and new connection review. No immutable executable/argv-file pinning, server implementation pinning, general conflict/resource resolver, OS sandbox or rollback guarantee is introduced.

Detailed limits, primary protocol references, measured tests and remaining gaps: [B018 report](../reports/B018_MCP.md).

## B049 amendment — 2026-12-03

The auth:none-only consequence above describes B018. B049 extends **only numeric loopback HTTP** with manually provisioned static Bearer references, an explicit `allowInsecureLoopback:true`, and the same pinned legacy revisions. It does not implement OAuth, its discovery/refresh flows, remote HTTPS, arbitrary headers, authenticated stdio, an official MCP SDK, or modern revision support. These target requirements remain open rather than being silently redefined as static-token support.

Main owns a session-lifetime encrypted credential registry using the existing native async OS secret service. Provisioning is sender-gated native consent plus a bounded owner-private regular-file picker, never renderer plaintext/filename input. References are bound to project, exact URL, protocol revision and auth type; neither reference nor token is a grant. File plaintext remains the user's responsibility after import. A separate native connection review and exact per-invocation approval remain mandatory. Existing sender/frame, project/run, schema, policy, cancellation and epoch boundaries are retained, with an added post-decryption pre-wire check and bounded async authorization slots. Revoke invalidates late decrypts and all attached connections; restart restores neither credentials nor trust. Unknown post-dispatch effects are not replayed.

Alternatives: enabling general custom headers/URL tokens would expand credential destinations and renderer leakage, so it is rejected. Adding OAuth/SDK discovery without independently verified issuer/resource/redirect/secret boundaries is deferred; a static Bearer fixture is not evidence for it. The bounded extension provides a working protected local lane without weakening the earlier endpoint policy.

Private packaged evidence uses a synthetic app/Keychain namespace and ephemeral synthetic credential against an authored protected IPv4 loopback fixture; native crypto is real, native user answers are injected. Full B049 matrix and deployment/production-identity gates remain PARTIAL/NOT_RUN as itemized in the [B049 report](../reports/B049_PROTECTED_MCP.md). No backlog/M0 or provider-run/catalog change is made by this amendment.

## Дополнение: проверенная совместимость личного MVP (5 декабря 2026)

Предыдущее решение о static Bearer описывает исторический этап, а не текущий предел. На `parity-02` проверены stdio и Streamable HTTP (SDK 1.32.1, две явные legacy revisions, JSON/POST-SSE), независимый FakeMail и защищённый Bearer. Core по-прежнему проверяет схему, endpoint, действие, получателя, отзыв и фактическую доставку. Официальные OAuth primitives SDK применены в host; клиентский RPC остаётся bounded. OAuth с одним issuer и реальным browser/PKCE/refresh проверялся отдельно на HTTPS QA-пакете с собственным CA; TLS production не ослаблялся. Непроверенные варианты не объявляются поддержанными. [Матрица, реальные сборки и границы](../reports/B040_FINAL_RU.md).
