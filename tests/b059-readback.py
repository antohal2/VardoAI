#!/usr/bin/env python3
"""Offline B059 readback: hashes, SQLite, protocol metadata, independent timing.
No GUI, model calls, raw provider content, credentials, or profile publication.
"""
import copy
import hashlib
import json
from pathlib import Path
import sqlite3
import sys


def sha(file):
    return hashlib.sha256(Path(file).read_bytes()).hexdigest()


def verify(directory, expected_sha, report=None):
    root = Path(directory)
    r = report if report is not None else json.loads((root / 'report.json').read_text())
    assert r['status'] == 'PASS'
    assert r['archiveSHA'] == r['archiveAfter'] == expected_sha
    assert sha(Path(r['bundle']) / 'Contents/Resources/app.asar') == expected_sha
    assert sha(Path(r['project']) / 'source.txt') == r['sourceSHA']
    db = sqlite3.connect('file:' + str(root / 'vardo.sqlite') + '?mode=ro', uri=True)
    db.row_factory = sqlite3.Row
    try:
        assert db.execute('pragma integrity_check').fetchone()[0] == 'ok'
        rows = lambda sql, args=(): [dict(x) for x in db.execute(sql, args)]
        physical = []
        for item in r['runs']:
            run = rows('select * from runs where id=?', (item['id'],))[0]
            assert run['folder'] == item['folder'] and run['status'] == item['status']
            binding = rows('select * from run_dialog_bindings where run=?', (item['id'],))[0]
            assert binding == item['route']
            if run['status'] != 'Завершено':
                assert not item.get('outputSHA')
                assert item['noArtifact'] is True
                assert not rows("select * from events where run=? and json_extract(detail,'$.kind')='Artifact'", (item['id'],))
                for name in ['source-result-' + item['id'] + '.md', 'codex-' + item['id'] + '.md']:
                    assert not (Path(run['folder']) / name).exists()
                continue
            assert run['result'] == item['result'] and sha(run['result']) == item['outputSHA']
            journal = [json.loads(x['detail']) for x in rows('select * from events where run=? order by seq', (item['id'],))]
            invocations = {x['invocationId']: x for x in journal if x.get('kind') == 'ToolInvocation'}
            writes = [x for x in journal if x.get('kind') == 'Receipt' and x.get('outcome') == 'succeeded' and invocations[x['invocationId']]['tool'] == 'files_create_markdown']
            assert len(writes) == 1
            assert writes[0]['detail']['path'] == run['result'] and writes[0]['detail']['sha256'] == item['outputSHA']
            assert any(x.get('kind') == 'Artifact' and x['creatorRunId'] == item['id'] and x['sha256'] == item['outputSHA'] for x in journal)
            physical.append({'runId': item['id'], 'sha256': item['outputSHA'], 'writeReceipt': writes[0]['receiptId']})
        measurements = []
        for sample in r['observations']:
            o = sample['observation']
            run = rows('select * from runs where id=?', (o['runId'],))[0]
            binding = rows('select * from run_dialog_bindings where run=?', (o['runId'],))[0]
            assert run['status'] == 'Завершено' and run['folder'] == o['projectId']
            assert (binding['connection'], binding['model'], binding['origin']) == (o['connectionId'], o['model'], o['origin'])
            assert o['scope'] == 'interactive-utf8-builtin-result' and o['storage'] == 'process-memory'
            if o['kind'] == 'lmstudio':
                w = sample['wire']
                assert w in r['sessions'][0]['http']
                assert w['final'] and w['status'] == 200 and w['toolNames'] == []
                assert w['model'] == w['responseModel'] == o['model']
                assert w['finishes'] == ['stop'] and w['calls'] == []
                assert o['boundary'] == 'lm-final-http'
                assert w['url'] == o['origin'] + '/v1/chat/completions'
                assert len(w['toolResults']) == 1
                tool = w['toolResults'][0]
                assert tool['sourceSHA'] == tool['textSHA'] == r['sourceSHA']
                journal = [json.loads(x['detail']) for x in rows('select * from events where run=? order by seq', (o['runId'],))]
                event = next(x for x in journal if x.get('kind') == 'AdapterEvent' and x.get('type') == 'tool_call_requested' and x['payload']['callId'] == tool['callId'])
                assert any(x.get('kind') == 'Receipt' and x.get('outcome') == 'succeeded' and x.get('invocationId') == event['payload']['invocationId'] and x['detail']['sha256'] == r['sourceSHA'] for x in journal)
                independent = (w['endClock'] - w['startClock']) if r['mode'] == 'fixture' else (int(w['endNs']) - int(w['startNs'])) / 1e6
                assert abs(w['durationMs'] - (int(w['endNs']) - int(w['startNs'])) / 1e6) < 0.000001
                assert abs(o['startedAt'] - w['startedAt']) < 50 and abs(o['completedAt'] - w['completedAt']) < 50
            else:
                assert r['mode'] == 'fixture' and o['kind'] == 'codex-subscription' and o['boundary'] == 'codex-final-wait'
                w = sample['wire']
                sent = [x for x in w['writes'] if x['kind'] == 'callback_result'][-1]
                start = next(x for x in w['reads'] if int(x['startNs']) >= int(sent['ns']))
                end = [x for x in w['reads'] if x['kind'] == 'turn_complete'][-1]
                assert sent['callId'] == o['callbackId']
                independent = end['endClock'] - start['startClock']
                assert independent == 78
            tolerance = 0.0001 if r['mode'] == 'fixture' else 25
            assert abs(o['durationMs'] - independent) < tolerance
            assert abs(sample['independent'] - independent) < 0.0001
            measurements.append({'runId': o['runId'], 'kind': o['kind'], 'durationMs': o['durationMs'], 'independentMs': independent, 'type': r['mode']})
        for s in r['screenshots']:
            assert sha(s['file']) == s['sha256']
            data = Path(s['file']).read_bytes()
            assert data[:8] == b'\x89PNG\r\n\x1a\n'
            assert int.from_bytes(data[16:20], 'big') == s['width'] and int.from_bytes(data[20:24], 'big') == s['height']
        assert r['beforeRestart']['profiles'] and any(c['observation'] for c in r['beforeRestart']['profiles'])
        assert all(c['observation'] is None for c in r['afterRestart']['profiles'])
        assert not [x for x in r['sessions'][-1]['http'] if x['method'] == 'POST']
        assert not r['sessions'][-1]['writes']
        assert not rows("select name from sqlite_master where type='table' and name like '%observation%'")
        assert all(x['status'] == 'PASS' for x in r['checks'])
        return {'status': 'PASS', 'mode': r['mode'], 'checks': len(r['checks']), 'screenshots': len(r['screenshots']), 'layoutCells': len(r['layout']), 'physical': physical, 'measurements': measurements}
    finally:
        db.close()


def controls(directory, expected):
    original = json.loads((Path(directory) / 'report.json').read_text())
    mutations = {
        'duration': lambda r: r['observations'][0]['observation'].update(durationMs=999999),
        'connection': lambda r: r['observations'][0]['observation'].update(connectionId='foreign'),
        'project': lambda r: r['observations'][0]['observation'].update(projectId=r['other']),
        'model': lambda r: r['observations'][0]['observation'].update(model='foreign'),
        'not_final': lambda r: r['observations'][0]['wire'].update(final=False),
        'source': lambda r: r.update(sourceSHA='0'*64),
        'restart': lambda r: r['afterRestart']['profiles'][0].update(observation=r['observations'][0]['observation']),
        'output_hash': lambda r: r['runs'][0].update(outputSHA='0'*64),
    }
    result = []
    for name, mutate in mutations.items():
        candidate = copy.deepcopy(original)
        mutate(candidate)
        try:
            verify(directory, expected, candidate)
        except (AssertionError, KeyError, IndexError, StopIteration):
            result.append({'case': name, 'status': 'REJECTED_AS_REQUIRED'})
        else:
            raise AssertionError('Verifier accepted mutation: ' + name)
    return result


if __name__ == '__main__':
    directory, expected = sys.argv[1:3]
    result = verify(directory, expected)
    result['negativeControls'] = controls(directory, expected)
    print(json.dumps(result, ensure_ascii=False, indent=2))
