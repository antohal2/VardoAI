# B053 Inspector Result Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan in the current session.

**Goal:** Open the exact selected Run’s confirmed Markdown, then return to its existing card.

**Architecture:** Extend the existing main-window Inspector using the selected Run’s artifact metadata and successful matching write receipt. Use existing `focusRun`, `artifactCall`, and viewer back control; no new Core capabilities or contract fields.

**Tech Stack:** Electron renderer, Node test/SQLite, Playwright Electron.

**Spec:** Approved B053 in `docs/11_BACKLOG.md`, with acceptance specified in the conversation.

## Global Constraints

- Keep B052, both system themes, and native read authorization intact. Only the explicit viewer action can create a read Run. Leave `IDEA.md` out of the local commit.

## Review Focus

- Missing/foreign receipt; same-path mismatched digest; selecting an older record; stale controls or details after selection changes; double clicks and async redraws.

### Task 1: Result Inspector and packaged verification

**Files:** `desktop/ui.js`, `desktop/ui.css`, `desktop/result-summary.js`, `tests/b053-result-inspector-packaged.mjs`, `tests/b053-result-inspector.test.mjs`, `tests/desktop-draft-ui.test.mjs`, both backlogs and the B053 report.

- [x] Exercise the old package with two distinct completed synthetic model Runs and one no-file outcome. Require failure specifically at missing selected result UI; keep the trace.
- [x] Prove the exact artifact/receipt selection against foreign and missing evidence with a failing unit test; implement the projection and reuse the audited viewer from the visible Inspector action.
- [x] Build privately. Run the same packaged scenario, both themes, B052 route, shell smoke and full `npm run test` with `QA05_EVIDENCE` pointing to the existing portable evidence. Record exact package/Run IDs, counters, receipt and byte hashes.
- [x] Review the final change, update both backlogs and the evidence report, and commit only B053 locally.

**Review ruling:** Wait for the newest renderer refresh before publishing the explicit read result. A superseded refresh can finish without applying state. Deferred-response tests proved the race, then passed with the fix; packaged acceptance and QA05-backed regression were repeated on the final tree. Retain the existing Core write-invocation authority rather than expanding the renderer contract.
