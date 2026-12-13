"""Exercise the shipped setup function without Keychain, login or account profile."""
import importlib.util
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('setup021', 'scripts/vardo-codex.py')
from typing import Any
assert spec and spec.loader
mod: Any = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
with tempfile.TemporaryDirectory() as home:
    mod.REAL_HOME = str(Path(home).resolve())
    mod.BASE = Path(mod.REAL_HOME) / 'Library/Application Support/VardoAI/CodexSubscription'
    mod.SOURCE = Path(sys.argv[1]).resolve() / 'codex-cli.gz'
    with patch.object(sys, 'argv', ['vardo-codex', 'bootstrap']), patch.object(mod, 'config_check', side_effect=AssertionError):
        assert mod.main() == 0
        assert mod.main() == 0
    assert not (mod.BASE / 'state/auth.json').exists()
    binary, cwd, env = mod.setup()
    assert binary.is_file() and env['HOME'] == mod.REAL_HOME
    assert str(cwd).startswith(mod.REAL_HOME + '/')
    print('Clean install and repeat OK; Keychain, sign-in, model NOT_RUN')
