# B003/B004 disposable local probes

These are synthetic feasibility fixtures, not product modules or a production security boundary. They do not authenticate Codex, call a model, read user credentials, or test exploits.

## Reproduce from repository root

```sh
python3 probes/b003_codex_inspect.py
python3 probes/b003_rpc.py
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s probes -p 'test_b004.py' -v
node probes/b004-electron-smoke.mjs
```

The Codex inspector downloads **only** official `rust-v0.173.0` macOS arm64 release bytes and verifies the pinned archive SHA-256 before executing. The binary and fresh HOME/CODEX_HOME live under `/Users/apetrenko/.hermes/cache/scratch`; that cache can expire. Run the inspector again if needed. No global installation is made. The RPC probe uses only initialize/config/account metadata, not tool execution or model turns; unexpected project config discovery fails closed. System/managed requirements are not overridden.

**Isolation lesson:** a fresh HOME/CODEX_HOME alone did not prevent ancestor project-config discovery when scratch inherited a home-directory Git root. A new synthetic Git repository for the fixture cwd removed that ancestor layer in the observed effective config. Never trust the home project to silence that warning, and do not infer instruction/skill isolation for a real turn from config metadata alone. `evidence/b003-rpc-initial.json` preserves the initial finding with key names only, not config values.

The Electron smoke uses repository-installed, pinned `electron` and `playwright-core` dependencies. It starts a separate development app with a fresh userData directory, copies `electron-module/` into a managed fixture directory after host startup, uses utilityProcess + MessageChannelMain, checks sandbox preferences and sender identity, and closes the app. It does not modify the main app, dependencies, packaging scripts, or package lock. The module worker is trusted executable code, not an OS sandbox.

An additional Chromium iframe fixture can be opened interactively:

```sh
python3 probes/b004_ui_server.py
```

Open its printed loopback address. One exact synthetic echo is pre-approved at host startup; changed arguments, extra authority fields, or approval reuse are denied. This HTTP server is an **unauthenticated local demonstration**, not product IPC, and should not be exposed outside loopback. Stop it with Ctrl-C. Native Electron sender checks are exercised separately by the smoke script.

## Files and scope

- `b003_codex_inspect.py`, `b003_rpc.py`: pinned CLI/schema/config/auth-status inspection only.
- `b004_fixture.py`, `test_b004.py`: minimal Python policy, real worker stdio and managed process groups.
- `fixture-module/`: separately installed Python worker and static screen package.
- `b004_ui_server.py`: optional local iframe/UI demonstration.
- `b004-electron/`, `electron-module/`, `b004-electron-smoke.mjs`: selected-runtime native sender/worker/UI spike.
- `evidence/`: actual observations, test logs, pinned official source snapshots/hashes and screenshots.

The Python worker protocol is fixture JSONL, **not an MCP SDK/conformance implementation**. Terminal tests cover normal managed descendants and SIGTERM→SIGKILL; no containment claim is made for detached descendants, arbitrary executable workers, or external effects. Python policy/session tests and the small Electron broker are synthetic, separate prototypes, not the production Core or a live Codex callback. See `docs/reports/B003-B004.md` for remaining gates.
