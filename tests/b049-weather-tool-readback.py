"""Offline tool-result gate (not a completed-prose/Markdown gate)."""
import base64, hashlib, json, sqlite3, sys
from pathlib import Path
D = Path(sys.argv[1]).resolve(); E = json.loads((D/'evidence.json').read_text()); db = sqlite3.connect((D/'profile/vardo.sqlite').as_uri()+'?mode=ro', uri=True)
assert db.execute('pragma integrity_check').fetchall()==[('ok',)] and not db.execute('pragma foreign_key_check').fetchall()
rows = [json.loads(l) for l in (D/'weather-stdio.jsonl').read_text().splitlines()]; messages={}
for direction in ('host-to-server','server-to-host'):
    parts=[]
    for r in rows:
        if r.get('direction')==direction:
            b=base64.b64decode(r['base64'],validate=True); assert hashlib.sha256(b).hexdigest()==r['sha256'];parts.append(b)
    messages[direction]=[json.loads(l) for l in b''.join(parts).splitlines()]
call,=[q for q in messages['host-to-server'] if q.get('method')=='tools/call'];response,=[q for q in messages['server-to-host'] if q.get('id')==call['id']]; result=response['result']; weather=result['structuredContent'];assert not result.get('isError') and json.loads(result['content'][0]['text'])==weather
assert len(E['cases'])==2 and len({c['id'] for c in E['cases']})==2; receipts=[]
for i,c in enumerate(E['cases']):
    rid=c['id']; args={k:E['plan'][i][k] for k in ('city','country')};assert c['policyDecision']=='ask' and c['pipeCallsBefore']==0 and c['pipeCallsAfter']==i
    ask,=[x for x in E['dialogs'] if x['title']=='Разрешение MCP' and x['runId']==rid]; assert ask['response']==i and ask['pipeCallsWhileHeld']==0
    preview=json.loads(ask['detail'][ask['detail'].index('{'):].split('\n\n')[0]); action=preview['action'];assert action['args']==args and action['tool']=='get_weather' and action['connectionId']==E['connection']['id'] and action['runId']==rid
    rec=[(s,json.loads(d)) for s,d in db.execute('select seq,detail from events where run=? and type=? order by seq',(rid,'mcp:MCPReceipt'))];assert [r['outcome'] for _,r in rec]==(['prepared','dispatched','succeeded'] if i else ['prepared','cancelled_before_dispatch']);assert all(r['operationId']==action['operationId'] and r['actionDigest']==preview['actionDigest'] for _,r in rec);receipts.append(rec[-1]); wire=[q for q in E['wire'] if q.get('runId')==rid and q['url'].endswith('/chat/completions')];assert len(wire)==1+i
    offered=[t['function']['name'] for t in json.loads(wire[0]['body'])['tools']];assert sorted(offered)==['files_read','mcp_selected_get_weather'];choice=json.loads(wire[0]['response'])['choices'][0];assert choice['finish_reason']=='tool_calls';proposal,=choice['message']['tool_calls'];assert proposal['function']['name']=='mcp_selected_get_weather' and json.loads(proposal['function']['arguments'])==args
    if i:
        assert call['params']=={'name':'get_weather','arguments':args}; seq,detail=db.execute('select seq,detail from events where run=? and type=?',(rid,'model-tool:ModelToolResult')).fetchone();l=json.loads(detail);assert l['operationId']==action['operationId'] and l['actionDigest']==preview['actionDigest'] and l['callId']==proposal['id'];assert json.loads(l['content'])['output']['structuredContent']==weather and hashlib.sha256(l['content'].encode()).hexdigest()==l['sha256'];u,=c['uiResults'];assert u['callId']==proposal['id'] and u['tool']=='get_weather' and json.loads(u['text'][u['text'].index('{'):])==weather;assert json.loads(wire[1]['response'])['choices'][0]['finish_reason']=='length' and 'length' in c['run']['result'] and not c.get('artifact');assert sorted(p.name for p in (D/'project').iterdir())==['source.txt'];t,=[m for m in json.loads(wire[1]['body'])['messages'] if m['role']=='tool'];assert t['tool_call_id']==proposal['id'] and t['content']==l['content']
print(json.dumps({'toolCheck':'PASS','finalCompletion':'INCOMPLETE_LENGTH','rpcId':call['id'],'result':weather,'terminalReceipts':receipts,'newRequests':0},ensure_ascii=False))
