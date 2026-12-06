# B055: standalone document-preservation research

Not a production replacement helper. No package script, application source, permissions policy,
or accepted app bundle is changed. All destructive counterexamples target new synthetic files.
The marker/path checks prevent accidental misuse; they are not an OS sandbox.

## Reproduce the non-GUI matrix

From the repository root on macOS, with Xcode/CLT, system Vim and Python 3 available:

```sh
python3 spikes/b055-research/probe.py /absolute/existing-parent/new-run-directory
python3 spikes/b055-research/capture-sdk.py /absolute/existing-parent/new-sdk-directory
python3 spikes/b012-update/probe.py
```

Each output directory must NOT exist. The B012 command independently creates a fresh scratch
root and prints it; preserve that root before scratch cleanup. The main probe imports only
B012's fixture/metadata helpers, not production code. Native source is compiled directly with
Foundation, ARC, blocks, `-Wall -Wextra`. Nothing is installed or signed.

The 11 named cases are enumerated in `probe.py`; successful completion produces `summary.json`.
`cases.jsonl`, child logs and `native-calls.jsonl` retain completed observations even on failure.
The driver uses bounded subprocess waits and kills/reaps held children. It does not assert
that a counterexample is a successful product update.

Cases: two participating editor-like clients; ordinary Vim saving during a coordinator accessor;
dirty synthetic NSFilePresenter; cancel before write; SIGKILL before rename; ordinary/SWAP/EXCL/
SECLUDE rename against a changed destination and retained open descriptor; Foundation replacement
with backup and metadata; persistent document version creation/resolution/restore in separate processes.

## Reproduce the real GUI race (exclusive GUI slot)

Use a new empty parent named `research`. Never point this procedure at an existing document.
Do not change TextEdit preferences. Use only the newly opened test window, not any other document.

```sh
python3 spikes/b055-research/init-gui.py /absolute/new-test/research/gui
open -a TextEdit /absolute/new-test/research/gui/source.txt
```

The initializer records base A before TextEdit is opened. Capture the window showing A.
Select all ONLY in this synthetic document and enter:

```text
B055 SYNTHETIC DOCUMENT - TextEdit race
EXTERNAL revision B - new edit typed in real TextEdit AFTER base check.
This external edit must survive a stale replacement attempt.
```

Capture the modified buffer. Save using TextEdit's Save command / Cmd-S and capture the saved
window (no modified indicator). Do not write B using Python: the real external editor must save it.
Then, without closing that window:

```sh
python3 spikes/b055-research/gui-step.py /absolute/new-test/research/gui safe
```

This requires fresh ledger state and disk bytes containing the external edit. It records
readback/revision conflict, retains `external-B.saved-copy.txt` and `proposed-C.txt`, and actually
attempts `renamex_np(..., RENAME_EXCL)`. Occupied-name refusal must leave both files intact.
That is a refusal/control, not conditional overwriting of an existing document.

Optional explicit NEGATIVE CONTROL on this same synthetic source only:

```sh
python3 spikes/b055-research/gui-step.py /absolute/new-test/research/gui negative
```

This deliberately uses unconditional `os.replace` after the stale base check. It requires the
saved B copy first. Capture what the already-open window displays; close only that window,
reopen `source.txt`, capture the actual physical replacement. Compare disk readback independently.
The GUI observation need not reproduce the same repaint timing; record actual behavior.
Close only the test window and immediately hand the GUI slot back via `GUI-FREE.txt` beside task.md.

Actual run: the original fixture was initialized using the equivalent terminal procedure before
`init-gui.py` was added. The new initializer was separately exercised without opening a GUI.
The actual TextEdit input was delivered through accessibility, with a net-zero keyboard edit
(space/backspace) to mark the document dirty, followed by Cmd-S; disk readback verified saving.
No test text was submitted to any external service.

## Evidence and boundaries

Final report: `../../docs/reports/B055_RESEARCH.md`.
Local raw evidence: `/Users/apetrenko/VardoAI-QA-evidence/b055-adG7J8/research/`.
Final native execution: `native-04/`; supporting fresh B012: `b012-fresh/`.
Failures are retained: `native-01` compiler error; `native-02` opaque-ID unarchive initialization
error; `native-03` successful precursor before extra revision IDs and high-resolution event times.
No private framework or private class mapping was added to resolve the opaque-ID issue: the
public NSFileVersion subsystem is initialized by enumerating versions before unarchiving its ID.

Do not interpret the sampled metadata (mode/execute bits, UID/GID, flags, ACL, xattrs, birthtime)
as an exhaustive preservation policy. No production authorization/revocation protocol was added.
SIGKILL is not power loss, a second process is not a reboot, and the synthetic presenter is not
TextEdit. Backup/recovery retains ambiguous outcomes instead of blindly overwriting/retrying.
B055 stays BLOCKED; normal separate-edition and internal managed-document modes stay unchanged.
