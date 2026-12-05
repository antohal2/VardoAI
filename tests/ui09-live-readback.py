"""Offline readback of Stage 2's synthetic files and weather runs; never replay inference."""
import argparse, base64, hashlib, json, sqlite3
from pathlib import Path

def sha(b): return hashlib.sha256(b).hexdigest()

def check(capture, weather):
    e=json.loads(capture.read_bytes()); c=e['cases'][1] if weather else {'id':e['run']['id']}
    run=c['id']; retained=capture.parent if weather else capture.parent/'files-retained'
    dbpath=retained/('profile/vardo.sqlite' if weather else 'vardo.sqlite')
    db=sqlite3.connect(dbpath.as_uri()+'?mode=ro', uri=True)
    status,target=db.execute('select status,result from runs where id=?',(run,)).fetchone(); assert status=='Завершено'
    rows=[(t,json.loads(d)) for t,d in db.execute('select type,detail from events where run=? order by seq',(run,)) if t in ('v1:Receipt','mcp:MCPReceipt','artifact:Artifact')]; db.close()
    b=(retained/'project'/Path(target).name).read_bytes(); digest=sha(b); receipt,=[r for t,r in rows if t=='v1:Receipt' and r['outcome']=='succeeded' and r['detail'].get('path')==target]; assert receipt['detail']['sha256']==digest
    artifact,=[r for t,r in rows if t=='artifact:Artifact' and r['path']==target]; assert artifact['creatorRunId']==run and artifact['sha256']==digest
    trace=[x for x in e['wire'] if x.get('body') and (not weather or x['runId']==run)]; assert len(trace)==2
    for x in trace:
        assert x['status']==200 and x['url']=='http://127.0.0.1:1234/v1/chat/completions' and json.loads(x['body'])['model']==e['model']
        if 'bodySHA256' in x: assert sha(x['body'].encode())==x['bodySHA256'] and base64.b64decode(x['bodyBase64'])==x['body'].encode()
    initial,last=[json.loads(x['response'])['choices'][0] for x in trace]; assert [initial['finish_reason'],last['finish_reason']]==['tool_calls','stop']; call,=initial['message']['tool_calls']; msg,=[m for m in json.loads(trace[1]['body'])['messages'] if m['role']=='tool']; assert msg['tool_call_id']==call['id'] and last['message']['content'].strip() in b.decode()
    out=dict(run=run,artifact=artifact['id'],sha256=digest,writeReceipt=receipt['receiptId'],callId=call['id'],finished=['tool_calls','stop'])
    if weather:
        v,=c['validatedMCPResults']; assert v['callId']==call['id']; r,=[r for t,r in rows if t=='mcp:MCPReceipt' and r['outcome']=='succeeded']; assert r['operationId']==v['operationId'] and r['actionDigest']==v['actionDigest']; assert (c['pipeCallsBefore'],c['pipeCallsAfter'])==(0,1); assert e['cases'][0]['pipeCallsAfter']==0 and e['cases'][0]['run']['status']=='Отклонено'; assert v['structuredContent']['conditions'] in msg['content']; assert b==(capture.parent/'project'/Path(target).name).read_bytes();out.update(mcpOperation=r['operationId'],denyRun=e['cases'][0]['id'])
    else: assert call['function']['name']=='files_read' and 'QA05 synthetic source only' in msg['content'] and b'QA05 synthetic source only' in b
    return out

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('files',type=Path);p.add_argument('weather',type=Path);a=p.parse_args();print(json.dumps({'files':check(a.files,False),'weather':check(a.weather,True)},indent=2))
