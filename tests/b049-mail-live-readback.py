"""Read retained evidence only; never launches an app, model or MCP server."""
import base64, datetime, hashlib, json, sqlite3, sys
from pathlib import Path
D = Path(sys.argv[1]).resolve(); e=json.loads((D/'evidence.json').read_text()); db=sqlite3.connect((D/'profile/vardo.sqlite').as_uri()+'?mode=ro', uri=True)
sha=lambda b:hashlib.sha256(b).hexdigest()
assert db.execute('pragma integrity_check').fetchall()==[('ok',)] and not db.execute('pragma foreign_key_check').fetchall()
assert sha((D/'profile/vardo.sqlite').read_bytes())==e['databaseSHA256'] and sha(Path(e['archive']).read_bytes())==e['archiveBefore']==e['archiveAfter']
assert e['counts']=={'userRuns':2,'completionRequests':3,'pipeCalls':1,'actionReviews':2} and len(e['cases'])==2
rows=[json.loads(l) for l in (D/'fake-mail-stdio.jsonl').read_text().splitlines()]; messages={}
for direction in ('host-to-server','server-to-host'):
    parts=[]
    for r in rows:
        if r.get('direction')==direction:
            b=base64.b64decode(r['base64'],validate=True); assert sha(b)==r['sha256'];parts.append(b)
    messages[direction]=[json.loads(l) for l in b''.join(parts).splitlines()]
req=messages['host-to-server']; res=messages['server-to-host']; one=lambda xs:singleton(list(xs))
def singleton(xs):
    assert len(xs)==1,len(xs);return xs[0]
get=lambda method:one(x for x in req if x.get('method')==method)
reply=lambda q:one(x for x in res if x.get('id')==q['id'])['result']
assert reply(get('initialize'))['serverInfo']=={'name':'mail-mcp','version':'2.0.0'};assert reply(get('initialize'))['protocolVersion']=='2025-11-25';catalog=reply(get('tools/list'))['tools'];assert len(catalog)==6
q=get('tools/call');assert q['params']=={'name':'list_mailboxes','arguments':{}};out=reply(q);data=out['structuredContent'];assert not out.get('isError') and data['ok'] and data['untrusted_data'];boxes=data['data']['mailboxes'];assert sorted((b['account_id'],b['mailbox'],b['message_count'],b['unread_count']) for b in boxes)==[('@local','Local',0,0),('a','Archive',0,0),('a','INBOX',2,0),('a','Parent/Child',0,0),('a','Trash',0,0),('b','INBOX',0,0)];assert sorted((a['id'],a['name']) for a in data['data']['accounts'])==[('@local','On My Mac'),('a','Work'),('b','Personal')]
report=[]
for i,c in enumerate(e['cases']):
    run=c['id'];assert c['pipeCallsBefore']==0 and c['pipeCallsAfter']==i and c['policyDecision']=='ask';ask=one(x for x in e['dialogs'] if x.get('title')=='Разрешение MCP' and x['runId']==run);assert ask['response']==i and ask['pipeCallsWhileHeld']==0;preview=json.JSONDecoder().raw_decode(ask['detail'][ask['detail'].index('{'):])[0];a=preview['action'];assert a['runId']==run and a['tool']=='list_mailboxes' and a['args']=={} and a['connectionId']==e['connection']['id'] and a['catalogueRevision']==e['connection']['catalogueRevision'];digest=sha(json.dumps(a,ensure_ascii=False,separators=(',',':')).encode());assert digest==preview['actionDigest'];
    events=[(s,t,json.loads(d) if d.startswith('{') else d) for s,t,d in db.execute('select seq,type,detail from events where run=? order by seq',(run,))];rs=[(s,r) for s,t,r in events if t=='mcp:MCPReceipt'];assert [r['outcome'] for _,r in rs]==(['prepared','dispatched','succeeded'] if i else ['prepared','cancelled_before_dispatch']);assert all(r['operationId']==a['operationId'] and r['actionDigest']==digest and r['connectionId']==a['connectionId'] for _,r in rs); assert one(r for _,t,r in events if t=='mcp:MCPInvocation')['action']==a
    wire=[x for x in e['wire'] if x.get('runId')==run and x['url'].endswith('/chat/completions')];assert len(wire)==1+i;first=json.loads(wire[0]['body']);assert sorted(t['function']['name'] for t in first['tools'])==['files_read','mcp_selected_list_mailboxes'];ch=json.loads(wire[0]['response'])['choices'][0];assert ch['finish_reason']=='tool_calls';prop=one(ch['message']['tool_calls']);assert prop['function']['name']=='mcp_selected_list_mailboxes' and json.loads(prop['function']['arguments'])=={};status,result=db.execute('select status,result from runs where id=?',(run,)).fetchone();assert status==c['run']['status']; seq,last=rs[-1]
    if i:
        mr=one(r for _,t,r in events if t=='model-tool:ModelToolResult');assert mr['operationId']==a['operationId'] and mr['actionDigest']==digest and mr['callId']==prop['id'] and mr['sha256']==sha(mr['content'].encode());assert json.loads(mr['content'])['output']['structuredContent']==data;ui=one(c['uiResults']);assert ui['tool']=='list_mailboxes' and ui['callId']==prop['id'] and json.loads(ui['text'][ui['text'].index('{'):])==data;msg=one(m for m in json.loads(wire[1]['body'])['messages'] if m['role']=='tool');assert msg['content']==mr['content'] and msg['tool_call_id']==prop['id'];final=json.loads(wire[1]['response'])['choices'][0];assert final['finish_reason']=='stop' and status=='Завершено';art=one(c['run']['artifacts']);b=(D/'project'/Path(result).name).read_bytes();assert sha(b)==art['sha256'] and art['creatorRunId']==run and final['message']['content'].strip() in b.decode();assert any(isinstance(r,dict) and r.get('kind')=='Receipt' and r.get('outcome')=='succeeded' and r.get('detail',{}).get('sha256')==sha(b) for _,_,r in events)
    else:assert result=='APPROVAL_DENIED' and not c['uiResults']
    report.append(dict(run=run,operation=a['operationId'],actionDigest=digest,receiptSeq=seq,outcome=last['outcome'],delivered=i,status=status))
print(json.dumps(dict(toolCheck='PASS',catalogueSize=len(catalog),rpcId=q['id'],runs=report,mailboxes=boxes,newRequests=0,originalHarnessBlocker=e.get('blocker')),ensure_ascii=False,indent=2))
