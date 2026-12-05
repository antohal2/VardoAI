# B054 Selected Task Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans and test-driven-development. Work inline on `development`, starting at `2f93a52`.

**Goal:** Keep the open result, selected card and Inspector together while unrelated Runs complete or request a decision.

**Architecture:** Use existing exact `focusRun` navigation and Core state. Hold one temporary, renderer-only snapshot of an already authorized file only for an explicit B excursion. Reconcile renderer snapshot identity against the project, creator/artifact and Core epochs before restoring; strip bytes on mismatch or context exit. No Core contract or policy change.

**Tech Stack:** Electron renderer, Playwright Electron, SQLite.

**Spec:** B054 in `docs/11_BACKLOG.md` and the approved follow-up in the conversation.

## Global Constraints

No implicit `artifact` IPC, Run, consent or model POST after first opening. Technical identities remain in details. Keep B052/B053; leave IDEA.md untracked.

## Review Focus

Project switch while returning, stale epochs/record, scroll position and exact focus during refresh, wrong checkpoint, and a retained return control.

### Task 1: Main-window separation and bounded return

- [x] Write `tests/b054-selection-packaged.mjs`; baseline `.app` failed at missing file identification. Uses a real isolated Core write for A and a real Core checkpoint for B; no live provider.
- [x] Edit `desktop/index.html`, `desktop/ui.js` and `desktop/ui.css`: exact selection, separate waiting list and bounded return. Review fixes covered by four observed red-to-green renderer tests.
- [x] Run the same script on a fresh packaged build: no-file, A → B → A with inner and outer scroll/focus, epoch revocation while on B, and project switch. A passive renderer observer rejects any stale publication.
- [x] Repeat B052, B053, packaged smoke and full QA05-backed suite; update report and both backlogs, attach both themes and counter evidence, commit locally.
