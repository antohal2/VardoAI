#!/usr/bin/env python3
"""Mutation-test the saved-trace verifier without starting VardoAI or a provider."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import sys
import tempfile

spec = importlib.util.spec_from_file_location('verifier', Path(__file__).with_name('b034-local-install-verify.py'))
assert spec is not None and spec.loader is not None
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
source = Path(sys.argv[1]).resolve()
original = json.loads(source.read_text())
module.verify(source)
checks = []

def check(name, mutate):
    report = copy.deepcopy(original)
    mutate(report)
    with tempfile.TemporaryDirectory(prefix='b034-verifier-mutation-', dir=str(Path.home() / '.hermes/cache/scratch')) as folder:
        candidate = Path(folder) / 'report.json'
        candidate.write_text(json.dumps(report))
        try:
            module.verify(candidate)
        except (AssertionError, KeyError, FileNotFoundError, ValueError):
            checks.append({'name': name, 'status': 'PASS', 'tamperedEvidenceRejected': True})
        else:
            raise AssertionError('Verifier accepted mutation: ' + name)

check('wrong installed archive digest', lambda r: r['identity'].update(asar='0' * 64))
check('failed first Run', lambda r: r.update(status='FAIL'))
check('module child fallback to external node', lambda r: r['workers'][0].update(process='/usr/local/bin/node worker.mjs'))
check('restart silently reactivated', lambda r: r['restartActivation'].update(after=r['restartActivation']['before']))
check('changed worker arguments', lambda r: r['workers'][0]['args'].update(text='foreign data'))
check('different selected endpoint', lambda r: r.update(origin='http://127.0.0.1:9'))
check('changed artifact hash', lambda r: r['runs'][0].update(artifactHash='0' * 64))
check('duplicate explicit Run identity', lambda r: r['runs'][1].update(id=r['runs'][0]['id']))
check('different no-replay baseline', lambda r: r.update(preRestartSnapshot=r['snapshot']))
def change_wire(r):
    index = next(i for i, q in enumerate(r['wire']) if q.get('body'))
    response = json.loads(r['wire'][index]['response'])
    response['choices'][0]['message']['tool_calls'][0]['id'] = 'forged-call-id'
    r['wire'][index]['response'] = json.dumps(response)
check('forged provider call ID', change_wire)
result = {'status': 'PASS', 'primary': str(source), 'primarySHA256': hashlib.sha256(source.read_bytes()).hexdigest(), 'newProviderRequests': 0, 'mutationCount': len(checks), 'checks': checks}
print(json.dumps(result, indent=2))
