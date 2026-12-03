"""Offline verification; argument is the durable packaged evidence directory."""
import base64, hashlib, json, sqlite3, sys
from pathlib import Path
D=Path(sys.argv[1]).resolve(); e=json.loads((D/'live.json').read_bytes()); db=sqlite3.connect((D/'profile/vardo.sqlite').as_uri()+'?mode=ro',uri=True); sha=lambda x:hashlib.sha256(x).hexdigest(); folder=Path(e['folder']); keep,drop=e['keep'],e['drop']; text=e['text']; src={s['file']:s['id'] for s in e['stages']['both']['project']['sources']}; banned=[text[drop].strip(),src[drop],drop,str(folder/drop),sha(text[drop].encode())]; results={}
for key in ('both','revoked','restart','returned'):
 sources=e['stages'][key]['project']['sources'];assert {s['file']:(s['id'],s['enabled']) for s in sources}=={keep:(src[keep],1),drop:(src[drop],int(key=='both'))}
assert e['stages']['away']['folder']!=str(folder) and e['stages']['returned']['folder']==str(folder);assert e['proof']['origBefore']==e['proof']['origAfter'] and e['proof']['historyUnchanged'];assert not e['proof']['switchOpens'];
for n in text:assert (folder/n).read_text()==text[n]
for key,r in e['records'].items():
 rid=r['run']['id']; ev=[{**json.loads(z),'eventType':t} for t,z in db.execute('select type,detail from events where run=? order by seq',(rid,))];assert ev==r['events']; epoch,={x['contextEpoch'] for x in ev if 'contextEpoch' in x}; assert all(x.get('projectId',str(folder))==str(folder) and x.get('runId',rid)==rid for x in ev); neg=key=='negative';before=key=='before';expected=set(src) if before else {keep};selected=drop if before else keep;trace=r['trace'];assert len(trace)==(1 if neg else 2)
 for q in trace:
  assert base64.b64decode(q['bodyBase64'])==q['body'].encode() and sha(q['body'].encode())==q['bodySHA256'];assert q['status']==200 and q['target']==q['destination']=='http://127.0.0.1:1234/v1/chat/completions';assert bool(q.get('fixture'))==neg
  body=json.loads(q['body']);ctx,=[m['content'] for m in body['messages'] if m['content'] and m['content'].startswith('Explicit project source data')];items=json.loads(ctx.split('\n',1)[1]);assert {x['path'] for x in items}==expected;assert all(x['projectId']==str(folder) and x['root']==str(folder) and x['sourceId']==src[x['path']] and x['text']==text[x['path']] and x['sha256']==sha(x['text'].encode()) for x in items)
  if not before:assert not any(v in q['body'] for v in banned)
  if not before and not neg:assert not any(v in q['response'] for v in banned)
 call,=json.loads(trace[0]['response'])['choices'][0]['message']['tool_calls'];assert json.loads(call['function']['arguments'])=={'path':drop if neg else selected} and call['function']['name']=='files_read';opens=r['opens'].count(str(folder/drop));assert opens>0 if before else opens==0
 if neg:
  assert any(x['eventType']=='failed' and x['code']=='SCOPE_DENIED' for x in ev);assert not any(x.get('type')=='tool_call_requested' or x.get('kind')=='Artifact' or (x.get('tool')=='files_read' and x.get('args',{}).get('path')==drop) for x in ev);assert not r['run']['artifacts']
 else:
  tool,=[m for m in json.loads(trace[1]['body'])['messages'] if m['role']=='tool'];assert tool['tool_call_id']==call['id'] and json.loads(tool['content'])=={'path':selected,'text':text[selected],'sha256':sha(text[selected].encode())};req,=[x['payload'] for x in ev if x.get('type')=='tool_call_requested'];assert req['callId']==call['id'] and any(x.get('invocationId')==req['invocationId'] and x.get('outcome')=='succeeded' for x in ev);art,=[x for x in ev if x.get('kind')=='Artifact'];f=Path(art['path']);assert f.parent==folder and art['creatorRunId']==rid and art['sha256']==sha(f.read_bytes()) and f.read_text()==r['markdown'];assert {x['sourceId'] for x in art['lineage']}=={src[n] for n in expected} and not art['memoryLineage'];assert any(x.get('outcome')=='succeeded' and x.get('detail',{}).get('sha256')==art['sha256'] for x in ev)
  if not before:assert not any(v in r['markdown']+json.dumps(art) for v in banned) and text[keep].strip() in r['markdown']
 results[key]={'run':rid,'contextEpoch':epoch,'requests':len(trace),'revokedFileOpens':opens,'providerCall':call['id']}
assert results['before']['contextEpoch']+1==results['after']['contextEpoch']==results['negative']['contextEpoch'];print(json.dumps({'status':'PASS','sources':src,'phases':results,'memoryRows':{t:db.execute('select count(*) from '+t).fetchone()[0] for t in ('memory_records','memory_candidates','memory_tombstones')}},indent=2))
