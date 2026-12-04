#!/usr/bin/env python3
"""Provider-free installed acceptance verification. No Store or product imports.
Usage: python3 tests/b034-local-install-verify.py /absolute/PRIMARY/report.json
"""
import hashlib
import json
from pathlib import Path
import sqlite3
import sys
import zipfile

EXPECTED = '394dbc228f9c39654574f24a9950d328cebd3227481c00de4160c5dde2feab5e'

def sha(data):
    return hashlib.sha256(data).hexdigest()

def read_db(filename):
    db = sqlite3.connect(Path(filename).as_uri() + '?mode=ro', uri=True)
    db.row_factory = sqlite3.Row
    try:
        names = [x[0] for x in db.execute("select name from sqlite_master where type='table' order by name")]
        return {name: [dict(row) for row in db.execute('select * from "' + name.replace('"', '""') + '"')] for name in names}
    finally:
        db.close()

def canonical(x):
    return json.dumps(x, ensure_ascii=False, separators=(',', ':'))

def verify(report):
    r = json.loads(Path(report).read_text())
    assert r['status'] == 'PASS', 'nonpassing primary attempt'
    assert not r['errors'] and not r.get('fatal') and not r.get('closeError')
    assert all(x['status'] == 'PASS' for x in r['steps'])
    root = Path(r['root'])
    assert not str(root).startswith(str(Path(__file__).resolve().parents[1]))
    assert sha((Path(r['bundle']) / 'Contents/Resources/app.asar').read_bytes()) == EXPECTED
    assert r['finalIdentity'] == {'asar': EXPECTED, 'baseline': EXPECTED}
    assert r['identity']['asar'] == EXPECTED
    assert sha(Path(r['executable']).read_bytes()) == r['identity']['executable']
    assert 'Signature=adhoc' in r['identity']['signature']
    assert len(r['launches']) == 2
    for launch in r['launches']:
        assert launch['execPath'] == r['executable']
        assert launch['cwd'] == r['cwd']
        assert launch['userData'] == r['profile']
        assert launch['packaged'] and launch['arch'] == 'arm64'
        assert launch['openDatabase'] == ['n' + str(Path(r['profile']) / 'vardo.sqlite')]
        assert launch['env']['PATH'] == '/usr/bin:/bin:/usr/sbin:/sbin'
        assert launch['env']['TMPDIR'].endswith('/.hermes/cache/scratch')
    assert r['launches'][0]['pid'] != r['launches'][1]['pid']
    assert r['emptyState']['folder'] is None
    assert r['emptyState']['runs'] == [] and r['emptyState']['modules'] == []
    assert r['beforeRestart']['dialogState'] == r['afterRestart']['dialogState']
    assert r['afterRestart']['folder'] == r['project']
    assert r['restartActivation']['before'][0]['state'] == 'ready'
    assert r['restartActivation']['after'] == []
    assert r['installation']['state'] == 'installed_disabled'
    assert r['installation']['revision'] == 'fc00191c2fff206ae6790d54248f3238df0fb8248cd52ad2b8fb55b2a87ff67f'
    assert r['identity']['packageFiles'] == {
        'vardo.module.json': 'b01dfb533ba9dec680bbd450ce88214f0c3ccd1f2978767c7f599eccefbca0dc',
        'worker.mjs': '432ca1f6bdc418fbab657f41a488368fa23bab62e9ad0548635014152ad26749',
    }
    for name, digest in r['identity']['packageFiles'].items():
        for folder in [str(root / 'Post-build local module'), str(Path(r['profile']) / 'managed-modules/packages' / r['installation']['revision'])]:
            assert sha((Path(folder) / name).read_bytes()) == digest
    # Compare independently frozen SQL rows across the entire idle restart.
    before = read_db(r['preRestartSnapshot'])
    idle = read_db(r['idleRestartSnapshot'])
    for name in ['runs', 'events', 'dialogs', 'local_connections', 'run_dialog_bindings', 'project_dialog_defaults']:
        assert before[name] == idle[name], 'restart changed ' + name
    db = read_db(r['snapshot'])
    actual = read_db(r['database'])
    assert db == actual, 'closed profile differs from independent frozen SQL rows'
    assert len(r['runs']) == 2 and len({x['id'] for x in r['runs']}) == 2
    assert len(before['runs']) == 1
    assert len(db['runs']) == 3, 'two explicit model Runs plus one audited artifact-viewer read'
    assert len(db['run_dialog_bindings']) == 2
    assert len(r['workers']) == 2
    primary = []
    posts = [q for q in r['wire'] if q.get('body')]
    assert len(posts) == 4
    for q in r['wire']:
        assert q['url'].startswith(r['origin'] + '/v1/')
        assert q['status'] == 200 and not q.get('error')
    for i, record in enumerate(r['runs']):
        run_id = record['id']
        runs = [x for x in db['runs'] if x['id'] == run_id]
        assert len(runs) == 1
        run = runs[0]
        assert run['status'] == 'Завершено' and run['folder'] == r['project']
        assert run['model'] == r['model'] and run['result'] == record['run']['result']
        bind, = [x for x in db['run_dialog_bindings'] if x['run'] == run_id]
        assert bind['dialog'] == r['afterRestart']['dialogState']['activeDialogId']
        assert bind['origin'] == r['origin'] and bind['model'] == r['model']
        connection, = [x for x in db['local_connections'] if x['id'] == bind['connection']]
        assert connection['origin'] == bind['origin'] and connection['model'] == bind['model']
        events = [(x['type'], json.loads(x['detail'])) for x in db['events'] if x['run'] == run_id and x['detail'].startswith('{')]
        inv, = [e for t, e in events if t == 'model-tool:ModuleInvocation']
        lineage, = [e for t, e in events if t == 'model-tool:ModelToolResult']
        action = inv['action']
        assert sha(canonical(action).encode()) == inv['actionDigest'] == lineage['actionDigest']
        assert action['context']['runId'] == lineage['runId'] == run_id
        assert action['projectId'] == lineage['projectId'] == r['project']
        assert action['installationId'] == lineage['installationId'] == r['installation']['installationId']
        assert action['schemaRevision'] == lineage['schemaRevision']
        assert action['effect'] == 'read' and action['capabilities'] == []
        assert lineage['moduleRevision'] == r['installation']['revision']
        receipt, = [e for t, e in events if t == 'model-tool:Receipt' and e['outcome'] == 'succeeded']
        assert receipt['operationId'] == action['context']['operationId'] == lineage['operationId']
        assert receipt['actionDigest'] == lineage['actionDigest']
        worker, = [w for w in r['workers'] if w['context']['runId'] == run_id]
        text = ['module first', 'module second'][i]
        assert worker['args'] == action['args'] == {'text': text}
        assert worker['result']['output'] == {'text': text.upper(), 'characters': len(text)}
        assert worker['context']['operationId'] == receipt['operationId']
        assert worker['tool'] == action['tool'] == 'uppercase_supplied'
        assert str(root / 'Applications/VardoAI.app/Contents/Frameworks/VardoAI Helper.app/Contents/MacOS/VardoAI Helper') in worker['process']
        assert '--utility-sub-type=node.mojom.NodeService' in worker['process']
        assert '--service-sandbox-type=none' in worker['process']
        assert str(Path(r['profile']) / 'managed-modules/packages' / r['installation']['revision']) in worker['cwd']
        assert sha(lineage['content'].encode()) == lineage['sha256']
        assert json.loads(lineage['content'])['output'] == worker['result']['output']
        chain = [q for q in r['wire'][record['wireStart']:record['wireEnd']] if q.get('body')]
        assert len(chain) == 2
        for q in chain:
            request, response = json.loads(q['body']), json.loads(q['response'])
            assert request['model'] == response['model'] == r['model']
            assert len(request['tools']) == 1
            tool = request['tools'][0]['function']
            assert tool['name'] == lineage['tool'] and tool['name'].startswith('installed_')
            assert tool['parameters'] == r['manifest']['tools'][0]['inputSchema']
        response1 = json.loads(chain[0]['response'])['choices'][0]
        assert response1['finish_reason'] == 'tool_calls'
        call, = response1['message']['tool_calls']
        assert call['id'] == lineage['callId'] and call['function']['name'] == lineage['tool']
        assert json.loads(call['function']['arguments']) == action['args']
        result, = [m for m in json.loads(chain[1]['body'])['messages'] if m['role'] == 'tool']
        assert result['tool_call_id'] == lineage['callId'] and result['content'] == lineage['content']
        response2 = json.loads(chain[1]['response'])['choices'][0]
        assert response2['finish_reason'] == 'stop'
        assert text.upper() in response2['message']['content']
        artifact, = [e for t, e in events if t == 'artifact:Artifact']
        content = Path(run['result']).read_bytes()
        assert content.decode() == record['markdown']
        assert sha(content) == artifact['sha256'] == record['artifactHash']
        assert artifact['creatorRunId'] == run_id and artifact['projectId'] == r['project']
        assert artifact['path'] == run['result']
        stat = Path(run['result']).stat()
        assert artifact['identity'] == str(stat.st_dev) + ':' + str(stat.st_ino)
        write, = [e for t, e in events if t == 'v1:Receipt' and e.get('outcome') == 'succeeded' and e.get('detail', {}).get('path') == run['result']]
        assert write['detail']['sha256'] == artifact['sha256']
        invocation, = [e for t, e in events if t == 'v1:ToolInvocation' and e['invocationId'] == write['invocationId']]
        assert invocation['tool'] == 'files_create_markdown'
        assert invocation['args']['sha256'] == artifact['sha256']
        assert response2['message']['content'] in content.decode()
        assert canonical(lineage) in content.decode()
        primary.append({'runId': run_id, 'callId': lineage['callId'], 'operationId': lineage['operationId'], 'moduleReceiptId': receipt['receiptId'], 'writeReceiptId': write['receiptId'], 'artifact': run['result'], 'sha256': artifact['sha256'], 'connectionId': bind['connection'], 'dialogId': bind['dialog']})
    viewer, = [x for x in db['runs'] if x['id'] not in {x['id'] for x in r['runs']}]
    assert viewer['prompt'] == 'Artifact · open' and viewer['status'] == 'Завершено'
    assert not any(x['run'] == viewer['id'] and x['type'] == 'model-tool:ModuleInvocation' for x in db['events'])
    for f in r['screenshots']:
        assert Path(f).read_bytes().startswith(b'\x89PNG\r\n\x1a\n')
    for i in [1, 2]:
        with zipfile.ZipFile(root / 'PRIMARY' / f'launch-{i}-trace.zip') as archive:
            assert archive.testzip() is None
            assert any(n.endswith('.trace') for n in archive.namelist())
    return {'status': 'PASS', 'report': str(report), 'reportSHA256': sha(Path(report).read_bytes()), 'mode': r['mode'], 'newProviderRequests': 0, 'modelRuns': len(primary), 'capturedProviderPOSTs': len(posts), 'moduleDispatches': len(r['workers']), 'viewerRunId': viewer['id'], 'idleRestartRowsUnchanged': True, 'moduleActivationAfterRestart': 'session activation reset; explicit new approval verified', 'receipts': primary}

if __name__ == '__main__':
    try:
        result = verify(Path(sys.argv[1]).resolve())
        print(json.dumps(result, indent=2))
    except Exception as error:
        print(json.dumps({'status': 'FAIL', 'error': str(error), 'type': type(error).__name__}))
        raise
