#!/usr/bin/env python3
"""Read-only saved B058 evidence verification. No GUI or provider calls."""
import hashlib
import json
from pathlib import Path
import sqlite3
import sys


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def verify_lane(directory, expected_sha, report=None, db_path=None):
    directory = Path(directory)
    report = report or json.loads((directory / 'report.json').read_text())
    assert report['status'] == 'PASS'
    assert report['archiveSHA'] == report['archiveAfter'] == expected_sha
    db = sqlite3.connect('file:' + str(db_path or directory / 'vardo.sqlite') + '?mode=ro', uri=True)
    db.row_factory = sqlite3.Row
    try:
        assert db.execute('pragma integrity_check').fetchone()[0] == 'ok'
        rows = lambda sql, args=(): [dict(x) for x in db.execute(sql, args)]
        events = rows('select * from managed_event_log order by seq')
        deliveries = rows('select * from managed_event_deliveries order by id')
        attempts = rows('select * from task_attempts order by created')
        assert len({(d['receiptId'], d['ruleId']) for d in deliveries}) == len(deliveries)
        assert len([d for d in deliveries if d['runId']]) == len(attempts)
        assert not rows('select * from managed_event_log where projectId=?', (report['other'],))
        assert not rows('select * from runs where folder=?', (report['other'],))
        assert not rows('select * from schedules')
        assert not rows('select * from schedule_occurrences')
        for event in events:
            receipts = rows("select detail from events where run=? and type='managed:Receipt'", (event['creatorRunId'],))
            receipt = next(json.loads(x['detail']) for x in receipts if json.loads(x['detail'])['receiptId'] == event['receiptId'])
            assert receipt['outcome'] == 'succeeded' and receipt['projectId'] == event['projectId']
            version = rows('select * from stage4_document_versions where id=?', (event['versionId'],))[0]
            assert event['type'] == ('managed_created' if version['ordinal'] == 1 else 'managed_version')
            assert receipt['documentId'] == event['documentId'] and receipt['versionId'] == event['versionId']
        for d in deliveries:
            event = next(e for e in events if e['receiptId'] == d['receiptId'])
            assert d['projectId'] == event['projectId']
            if not d['runId']:
                assert d['state'] == 'skipped' and d['reason']
                continue
            a = next(a for a in attempts if a['runId'] == d['runId'])
            binding = json.loads(a['snapshot'])['event']
            assert binding == {'deliveryId': d['id'], 'ruleId': d['ruleId'], 'ruleRevision': d['ruleRevision'], 'deadline': event['created'] + 14400000}
            assert len(rows("select * from events where run=? and type='event:binding'", (d['runId'],))) == 1
            dispatch = rows('select * from task_dispatches where runId=?', (d['runId'],))[0]
            assert dispatch['deadline'] == binding['deadline']
        posts = [w for w in report['wire'] if w['method'] == 'POST']
        serialized = json.dumps(posts, ensure_ascii=False)
        for marker in ['DOC_PRIVATE_B058', 'DRAFT_PRIVATE_B058', 'EXCLUDED_SOURCE_B058', 'ManagedDocumentReceipt', 'managed_created']:
            assert marker not in serialized, 'event/private disclosure: ' + marker
        for e in events:
            for k in ['receiptId', 'documentId', 'versionId']:
                assert e[k] not in serialized
        successful = [w for w in posts if w.get('status') == 200]
        assert len(successful) == 2 * len(report['outputs'])
        results = []
        for index, output in enumerate(report['outputs']):
            run_id = output['runId']
            run = rows('select * from runs where id=?', (run_id,))[0]
            assert run['status'] == 'Завершено' and run['folder'] == report['project']
            assert run['result'] == output['path'] and sha(output['path']) == output['sha256']
            journal = [json.loads(e['detail']) for e in rows('select * from events where run=? order by seq', (run_id,))]
            invocations = {e['invocationId']: e for e in journal if e.get('kind') == 'ToolInvocation'}
            receipts = [e for e in journal if e.get('kind') == 'Receipt' and e.get('outcome') == 'succeeded']
            writes = [e for e in receipts if invocations[e['invocationId']]['tool'] == 'files_create_markdown']
            assert len(writes) == 1 and writes[0]['detail']['path'] == output['path'] and writes[0]['detail']['sha256'] == output['sha256']
            artifact = next(e for e in journal if e.get('kind') == 'Artifact')
            assert artifact['creatorRunId'] == run_id and artifact['sha256'] == output['sha256']
            first, second = successful[index * 2:index * 2 + 2]
            b1, b2 = json.loads(first['body']), json.loads(second['body'])
            a1, a2 = json.loads(first['response']), json.loads(second['response'])
            assert first['url'] == second['url'] == report['route']['origin'] + '/v1/chat/completions'
            assert b1['model'] == b2['model'] == report['route']['model']
            assert [x['function']['name'] for x in b1['tools']] == ['files_read'] and b2['tools'] == []
            assert a1['choices'][0]['finish_reason'] == 'tool_calls' and a2['choices'][0]['finish_reason'] == 'stop'
            call = a1['choices'][0]['message']['tool_calls'][0]
            assert call['function']['name'] == 'files_read' and json.loads(call['function']['arguments']) == {'path': 'source.txt'}
            result = next(m for m in b2['messages'] if m['role'] == 'tool')
            assert result['tool_call_id'] == call['id']
            tool_result = json.loads(result['content'])
            assert tool_result['sha256'] == report['sourceSHA'] == hashlib.sha256(tool_result['text'].encode()).hexdigest()
            requested = next(e for e in journal if e.get('kind') == 'AdapterEvent' and e.get('type') == 'tool_call_requested' and e['payload']['callId'] == call['id'])
            assert any(r['invocationId'] == requested['payload']['invocationId'] and r['detail']['sha256'] == report['sourceSHA'] for r in receipts)
            results.append({'runId': run_id, 'output': output['path'], 'sha256': output['sha256'], 'writeReceipt': writes[0]['receiptId'], 'modelCallId': call['id'], 'successfulReadReceipts': sum(invocations[e['invocationId']]['tool'] == 'files_read' for e in receipts), 'requestSHA256': [hashlib.sha256(w['body'].encode()).hexdigest() for w in [first, second]]})
        for shot in report['screenshots']:
            assert sha(shot['file']) == shot['sha256']
        assert sha(Path(report['project']) / 'source.txt') == report['sourceSHA']
        assert sha(Path(report['project']) / 'trigger.md') == report['documentSHA']
        if report['mode'] == 'fixture':
            assert len(events) == 8 and len(attempts) == 5
            assert {e['type'] for e in events} == {'managed_created', 'managed_version'}
            for prefix in ['navigation', 'expiry', 'revoked']:
                before = json.loads((directory / (prefix + '-before.json')).read_text())['probe']
                after = json.loads((directory / (prefix + '-after.json')).read_text())['probe']
                for field in ['opens', 'fetch', 'helpers']:
                    assert before[field] == after[field], prefix + '/' + field
            reasons = {d['reason'] for d in deliveries} | {d['reason'] for d in rows('select * from task_dispatches')}
            assert {'RULE_DISABLED', 'STALE_EVENT_CONFIGURATION', 'DEADLINE_EXPIRED', 'STALE_SCOPE'} <= reasons
            assert len(posts) == 5 and len(successful) == 4
            assert all(p['url'].startswith(report['route']['origin'] + '/') for p in posts)
        else:
            assert len(events) == 2 and len(attempts) == 1 and len(posts) == 2
        return {'lane': directory.name, 'status': 'PASS_SAVED_EVIDENCE', 'sqliteSHA256': sha(directory / 'vardo.sqlite'), 'reportSHA256': sha(directory / 'report.json'), 'eventCount': len(events), 'deliveryCount': len(deliveries), 'attemptCount': len(attempts), 'posts': len(posts), 'successfulPosts': len(successful), 'outputs': results, 'deliveries': deliveries}
    finally:
        db.close()


def main():
    root = Path(sys.argv[1]).resolve()
    archive = root / 'package-final/VardoAI-darwin-arm64/VardoAI.app/Contents/Resources/app.asar'
    expected = sha(archive)
    results = [verify_lane(root / lane, expected) for lane in ['fixture-final', 'live-final']]
    print(json.dumps({'status': 'PASS_SAVED_EVIDENCE', 'newProviderRequests': 0, 'archiveSHA256': expected, 'lanes': results}, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
