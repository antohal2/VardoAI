"""Independent provider-free QA39 exact bytes / SQLite / disk verifier.
Does not construct product Store or send network requests. Partial captures stay partial.
"""
import base64, hashlib, json, pathlib, sqlite3, sys
p=pathlib.Path(sys.argv[1]).resolve(); e=json.loads(p.read_bytes())
def sha(b): return hashlib.sha256(b).hexdigest()
def same(actual, expected, label):
    if actual != expected: raise AssertionError(f'{label}: {actual!r} != {expected!r}')
db=sqlite3.connect('file:'+str(p.parent/'vardo.sqlite')+'?mode=ro',uri=True);db.row_factory=sqlite3.Row
same(db.execute('pragma quick_check').fetchone()[0],'ok','SQLite quick_check')
runs={r['id']:dict(r) for r in db.execute('select * from runs')}
events=[dict(r) for r in db.execute('select * from events order by run,seq')]
for r in events:
    try: r['payload']=json.loads(r['detail'])
    except (ValueError,TypeError): r['payload']=None
checks=[]; failures=[]
for q in e.get('wire',[]):
    if q.get('body'):
        raw=q['body'].encode();same(sha(raw),q['bodyHash'],'request hash');same(base64.b64decode(q['bodyBase64']),raw,'request exact bytes')
        same(json.loads(raw)['model'],e['model'],'model')
    if q.get('response'):
        same(sha(q['response'].encode()),q['responseHash'],'response hash');same(base64.b64decode(q['responseBase64']),q['response'].encode(),'response exact bytes')
    if q.get('body') and not q.get('error'): same(q['status'],200,'HTTP status')
for x in e.get('runs',[]):
    r=x['run'];same(runs[r['id']]['status'],r['status'],'durable terminal status')
    parsed=[j['payload'] for j in events if j['run']==r['id'] and isinstance(j['payload'],dict)]
    calls=[];reasons=[]
    for q in e['wire'][x['wireStart']:x['wireEnd']]:
        if not q.get('body'): continue
        body=json.loads(q['body']);resp=json.loads(q['response'])
        same(body['model'],e['model'],'selected model')
        reasons.extend(c.get('finish_reason') for c in resp.get('choices',[]))
        for c in resp.get('choices',[]): calls.extend(c.get('message',{}).get('tool_calls') or [])
    for c in calls:
        if c.get('function',{}).get('name')!='files_read': continue
        link=next(j['payload'] for j in parsed if j.get('kind')=='AdapterEvent' and j.get('type')=='tool_call_requested' and j.get('payload',{}).get('callId')==c['id'])
        receipt=next(j for j in parsed if j.get('invocationId')==link['invocationId'] and j.get('outcome')=='succeeded')
        transmitted=[m for q in e['wire'][x['wireStart']:x['wireEnd']] if q.get('body') for m in json.loads(q['body'])['messages'] if m.get('role')=='tool' and m.get('tool_call_id')==c['id']]
        if not transmitted: raise AssertionError('selected file result missing')
        for m in transmitted:
            data=json.loads(m['content']);same(data.get('sha256'),receipt['detail']['sha256'],'selected read receipt to model')
            same(sha(data['text'].encode()),data['sha256'],'selected actual text hash')
    lineage=[j for j in parsed if j.get('kind')=='ModelToolResult']
    for l in lineage:
        same(sha(l['content'].encode()),l['sha256'],'model tool-result hash')
        if not any(c['id']==l['callId'] for c in calls): raise AssertionError('missing actual model tool call '+l['callId'])
        if not any(j.get('outcome')=='succeeded' and j.get('operationId')==l['operationId'] and j.get('actionDigest')==l['actionDigest'] for j in parsed): raise AssertionError('model result without successful exact receipt')
        transmitted=[m for q in e['wire'][x['wireStart']:x['wireEnd']] if q.get('body') for m in json.loads(q['body'])['messages'] if m.get('role')=='tool' and m.get('tool_call_id')==l['callId']]
        if not transmitted or any(m['content']!=l['content'] for m in transmitted): raise AssertionError('model tool result not transmitted unchanged')
        worker=[w for w in e.get('workers',[]) if w.get('context',{}).get('operationId')==l['operationId']]
        if worker: same(worker[0]['result']['output'],json.loads(l['content'])['output'],'actual worker output to model')
    artifacts=[]
    for a in r.get('artifacts',[]):
        b=pathlib.Path(a['path']).read_bytes();same(sha(b),a['sha256'],'artifact disk hash');same(a['creatorRunId'] if 'creatorRunId' in a else a.get('runId',r['id']),r['id'],'creator')
        receipts=[j for j in parsed if j.get('outcome')=='succeeded' and j.get('detail',{}).get('sha256')==a['sha256']]
        if not receipts: raise AssertionError('no successful write receipt '+r['id'])
        artifacts.append({'id':a['id'],'path':a['path'],'sha256':a['sha256'],'writeReceiptIds':[j.get('receiptId') for j in receipts]})
    if x['label'] in ['09-pdf','09-docx','09-xlsx']:
        q=next(q for q in e['wire'][x['wireStart']:x['wireEnd']] if q.get('body'));body=json.loads(q['body']);same(body['tools'],[],'document has no tools');same(body['tool_choice'],'none','document no tools choice')
        data=json.loads(body['messages'][1]['content']);doc=data['document'];same(doc['sha256'],e['originals'][data['selectedFile']],'selected document snapshot')
        for u in doc['units']:
            same(u['source']['revision'],doc['sha256'],'exact unit revision')
            same(u['source']['path'],data['selectedFile'],'selected document only')
            if json.dumps(u['source'],ensure_ascii=False,separators=(',',':')) not in x['markdown']: raise AssertionError('unit locator missing from saved provenance')
        same(r['artifacts'][0]['completeness'],doc['completeness'],'saved document completeness');same(r['artifacts'][0]['warnings'],doc['warnings'],'saved document warnings')
        for marker in ['QA39_TEXT_1031','QA39_MEMORY_7097','QA39_TEMPLATE_5075']:
            if marker in q['body']: raise AssertionError('unselected context entered document request')
    complete=r['status'] in ['Завершено','Создана предложенная редакция']
    if complete and (not reasons or reasons[-1]!='stop'): raise AssertionError('terminal model completion not stop')
    checks.append({'label':x['label'],'runId':r['id'],'status':r['status'],'finishReasons':reasons,'modelCallIds':[c['id'] for c in calls],'modelResultOperationIds':[l['operationId'] for l in lineage],'artifacts':artifacts})
for f,h in e.get('originals',{}).items():same(sha((pathlib.Path(e['project'])/f).read_bytes()),h,'original unchanged '+f)
same(sha(pathlib.Path(e['archive']).read_bytes()),e['archiveBefore'],'unchanged current ASAR');same(e['archiveAfter'],e['archiveBefore'],'unchanged captured ASAR')
# Preserve independent schema/table inventory rather than assuming a table name.
tables=[r[0] for r in db.execute("select name from sqlite_schema where type='table' order by name")]
mem=[dict(r) for r in db.execute('select * from memory_records')]
if e.get('memory'):
    m=next(r for r in mem if r['id']==e['memory']['id']);same(m['project'],e['project'],'memory owner');same(m['text'],e['memory']['text'],'memory bytes')
scheduled=None
if e.get('scheduleHistory'):
    h=e['scheduleHistory'];same(h['state'],'succeeded','real scheduled occurrence')
    row=dict(db.execute('select * from schedule_occurrences where id=?',(h['id'],)).fetchone());same(row['runId'],h['runId'],'scheduled run binding');same(row['state'],'succeeded','durable scheduled state')
    rr=runs[h['runId']];same(rr['status'],'Завершено','scheduled terminal run')
    b=pathlib.Path(rr['result']).read_bytes();receipts=[j['payload'] for j in events if j['run']==rr['id'] and isinstance(j['payload'],dict) and j['payload'].get('outcome')=='succeeded' and j['payload'].get('detail',{}).get('sha256')==sha(b)]
    if not receipts: raise AssertionError('scheduled file lacks write receipt')
    scheduled={'occurrenceId':row['id'],'runId':rr['id'],'path':rr['result'],'sha256':sha(b),'writeReceiptIds':[j.get('receiptId') for j in receipts]}
    if db.execute('select 1 from run_dialog_bindings where run=?',(rr['id'],)).fetchone(): raise AssertionError('background schedule unexpectedly dialog bound')
    if db.execute('select 1 from background_lifecycle_bindings where scheduleId=?',(h['scheduleId'],)).fetchone(): raise AssertionError('synthetic lifecycle still enabled')
proposal=next((x for x in e.get('runs',[]) if x['label']=='06-proposal'),None)
if proposal and proposal['run']['status']=='Неполный ответ · файл не создан':
    row=proposal['run'];rid=row['id'];checked=next(c for c in checks if c['runId']==rid)
    same(e['status'],'PARTIAL_OR_FAILED','incomplete proposal is not an accepted scenario')
    same(checked['finishReasons'][-1],'length','truncated completion')
    same(row['proposal'],None,'no proposal projection');same(row['artifacts'],[],'no artifact projection')
    same(db.execute('select count(*) from proposal_receipts where run=?',(rid,)).fetchone()[0],0,'no saved proposal receipt')
    if not any(j['run']==rid and j['type']=='proposal_incomplete' for j in events):raise AssertionError('missing incomplete event')
    if any(j['run']==rid and isinstance(j['payload'],dict) and j['payload'].get('tool')=='files_create_markdown' for j in events):raise AssertionError('unexpected write invocation for incomplete proposal')
elif proposal:
    pr=proposal['run']['proposal'];same(pr['sourceHash'],e['originals']['source.txt'],'proposal immutable source hash');same(pr['resultHash'],sha(pathlib.Path(proposal['run']['result']).read_bytes()),'proposal resulting bytes')
# SDK observer gives actual stdio protocol calls, not merely host dispatch intent.
rpc={}
for direction in ['host-to-server','server-to-host']:
    raw=b''.join(base64.b64decode(x['base64']) for x in e.get('mcpStdio',[]) if x.get('direction')==direction)
    rpc[direction]=[json.loads(line) for line in raw.splitlines() if line.strip()]
mcp_calls=[x for x in rpc['host-to-server'] if x.get('method')=='tools/call']
for c in mcp_calls:
    response=next(r for r in rpc['server-to-host'] if r.get('id')==c['id'] and 'result' in r)
    lineage=[j['payload'] for j in events if isinstance(j['payload'],dict) and j['payload'].get('kind')=='ModelToolResult' and j['payload'].get('family')=='mcp']
    if not any(json.loads(l['content'])['output']['structuredContent']==response['result']['structuredContent'] for l in lineage): raise AssertionError('MCP actual wire output not linked to model')
result={'status':'VERIFIED_CAPTURE_NOT_FULL_QA39','newProviderRequests':0,'input':str(p),'inputSHA256':sha(p.read_bytes()),'candidateASAR':e['archiveBefore'],'capturedStatus':e['status'],'completedInteractiveRuns':sum(x['run']['status'] in ['Завершено','Создана предложенная редакция'] for x in e.get('runs',[])),'capturePOSTs':sum(bool(x.get('body')) for x in e.get('wire',[])),'checkedRuns':checks,'scheduled':scheduled,'MCPActualCalls':mcp_calls,'memoryIds':[m['id'] for m in mem],'tables':tables,'gates':e.get('gates',{})}
db.close();print(json.dumps(result,ensure_ascii=False,indent=2))
