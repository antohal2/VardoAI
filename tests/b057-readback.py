#!/usr/bin/env python3
"""Saved B057 evidence verifier. No GUI, providers or state changes."""
import argparse,hashlib,json,pathlib,sqlite3,struct,zlib

def require(value,message):
 if not value: raise AssertionError(message)
def digest(data): return hashlib.sha256(data).hexdigest()
def read(path): return json.loads(path.read_text())
def visible(f):
 r,c=f['rect'],f['clip']
 return r['width']>0 and r['height']>0 and r['left']>=c['left']-1 and r['right']<=c['right']+1 and r['top']>=c['top']-1 and r['bottom']<=c['bottom']+1 and all(p['hit'] for p in f['points'])
def tail(r,expected,value):
 require(r['expectedPresent'] and expected in r['text'],'Full fixture text missing')
 require(r['tailFound'] and r['rangeText']==value and value in r['text'],'Expected tail missing')
 c=r['clip'];require(bool(r['rects']) and all(x['left']>=c['left']-1 and x['right']<=c['right']+1 and x['top']>=c['top']-1 and x['bottom']<=c['bottom']+1 for x in r['rects']),'Range clipped by viewport/ancestor')
 require(bool(r['points']) and all(p['hit'] for p in r['points']),'Tail hit-test failed')
def png(path):
 # Validate every PNG chunk CRC, actual decompression and IHDR. Pixels are also
 # independently decoded by Pillow in the evidence image audit (not invented).
 b=path.read_bytes();require(b[:8]==b'\x89PNG\r\n\x1a\n','PNG signature');offset=8;data=[];end=False
 while offset<len(b):
  length=struct.unpack('>I',b[offset:offset+4])[0];kind=b[offset+4:offset+8];payload=b[offset+8:offset+8+length];crc=struct.unpack('>I',b[offset+8+length:offset+12+length])[0];require(zlib.crc32(kind+payload)&0xffffffff==crc,'PNG CRC')
  if kind==b'IDAT':data.append(payload)
  if kind==b'IEND':end=True
  offset+=length+12
 require(end and offset==len(b),'Complete PNG required');decoded=zlib.decompress(b''.join(data));require(len(decoded)>1000 and len(set(decoded))>30,'Empty PNG data');return {'sha256':digest(b),'width':struct.unpack('>I',b[16:20])[0],'height':struct.unpack('>I',b[20:24])[0]}
def verify(root,report=None,full=True):
 r=read(root/'report.json') if report is None else report
 require(r.get('status')=='PASS_ELECTRON_SYNTHETIC_INPUT','Harness did not complete successfully')
 require(not r.get('fatal') and not r.get('cleanupError'),'Execution/cleanup failure')
 require(all(c['status']=='PASS' for c in r['checks']),'Failed primary criterion')
 require(r['identityBefore']==r['identityAfter'],'Changed package during acceptance')
 require(digest(pathlib.Path(r['identityAfter']['archive']).read_bytes())==r['identityAfter']['archiveSHA256'],'Current archive differs')
 for name,sha in r['harnessHashes'].items():require(digest((root/name).read_bytes())==sha,'Captured harness bytes mismatch '+name)
 expected={f'{t}-{w}x{h}-{z}' for t in ['light','dark'] for w,h in [(960,640),(1440,900)] for z in [100,125,200]}
 rows=r['matrix'];require(len({x['id'] for x in rows})==len(rows),'Duplicate cases')
 if full:require({x['id'] for x in rows}==expected and r['caseFilter'] is None,'Full twelve-case matrix required')
 f=r['fixture'];counts=r['baselineCounters'];require(r['finalCounters']==counts,'Navigation created effects')
 require(counts['posts']==counts['opens']==counts['helpers']==counts['blocked']==0,'Fixture unexpectedly performed protected effects')
 for row in rows:
  native=row['geometry']['native'];req=row['requested'];dom=row['geometry']['dom'];v=dom['viewport']
  require(native['outer']['width']==req['width'] and native['outer']['height']==req['height'],'Wrong actual native outer bounds')
  require(native['zoom']==req['zoom'],'Wrong actual zoom')
  require(abs(v['width']-native['content']['width']/native['zoom'])<=1 and abs(v['height']-native['content']['height']/native['zoom'])<=1,'Viewport not derived from real content bounds')
  require(dom['document']['width']<=v['width'] and dom['theme']==req['theme'],'Overflow/theme mismatch')
  require(row['selection']['task']==f['taskId'] and row['selection']['title']==f['title'] and row['selection']['attempt']=='attempt-'+f['runId'],'Selected Task/name/attempt mismatch')
  require([x['view'] for x in row['views']]==['board','calendar','table'],'Missing S05 view traversal')
  for view in row['views']:
   require(view['selection']['task']==f['taskId'] and view['selection']['attempt']=='attempt-'+f['runId'] and view['selection']['title']==f['title'] and visible(view['focus']),'View switch lost selection/focus')
  require(row['afterCounters']==counts and all(x==0 for x in row['counterDelta'].values()),'Nonzero navigation effects')
  require(row['afterState']['draft']==r['baselineState']['draft'] and row['afterState']['dialogState']==r['baselineState']['dialogState'],'Draft/context lost')
  require(row['openedRun']['runId']==f['runId'] and row['openedRun']['projectId']==f['project'],'Wrong destination Run')
  require(row['returned']==row['beforeRun'] and row['returnFocus']['key']=='open-run-'+f['runId'],'Return mismatch')
  for focus in [row['reverse'],row['paletteFocus'],row['afterEscape'],row['returnFocus'],*row['paletteTabs'],*[x for x in row['focusSteps'] if x.get('key')]]:
   require(visible(focus) and focus['focusVisible'] and float(focus['outline']['width'].removesuffix('px'))>=2,'Invisible keyboard focus')
  require(all(x['inPalette'] for x in row['paletteTabs']),'Palette focus escaped')
  require(all(x['visible'] and x['selected']=='true' for x in row['activeResults']),'Active palette option invisible')
  tail(row['paletteTitleAfter'],f['title'],'КОНЕЦ НАЗВАНИЯ')
  if req['zoom']==2:
   require(visible(row['selectedFromKeyboard']),'Selected title focus invisible')
   require(len(row['reading'])==2,'Missing middle/end keyboard reading')
   for reading in row['reading']:
    a,b=reading['before'],reading['after'];require(b['draws']>=a['draws']+2,'Not two real background redraws')
    require(a['connected'] and b['connected'] and a['height']>0 and b['height']>0 and a['total']>a['height'] and b['total']>b['height'],'Detached/empty measurement')
    require(a['top']>0 and a['top']==b['top'] and a['key']==b['key'] and a['text']==b['text'] and b['focused'] and visible(b['focus']),'Reading position/text/focus lost')
    if reading['phase']=='середина':require(.4<=a['top']/(a['total']-a['height'])<=.65,'Not the middle of the request')
    require(json.loads(b['text'])['digest']==f['latest']['checkpoint']['digest'],'Reading wrong checkpoint')
   require(row['reading'][1]['after']['top']+row['reading'][1]['after']['height']>=row['reading'][1]['after']['total']-2,'End not reached')
   require(len(row['longFields'])==5,'Missing significant fields')
   for field in row['longFields']:
    tail(field['final'],field['expected'],field['tail'])
    if field['selector']=='.stage3-tasks-checkpoint pre':tail(field['afterRefresh'],f['file'],field['tail'])
 require(r['b056']['before']==r['b056']['after'] and r['b056']['registration']['registered'] and r['b056']['returnFocus']['id']=='quickAccessChoice','B056 route regression')
 change=r['identityTransitions'];require(change['old']['checkpoint']['id']!=change['new']['checkpoint']['id'] and change['newReading']['top']==0,'Replacement inherited reading position')
 require(change['afterReturn']['preCount']==change['afterRevoke']['preCount']==0 and change['new']['checkpoint']['digest'] not in change['afterReturn']['text'],'Revoked parameters returned')
 require(change['after']['runs']-change['before']['runs']==1,'Explicit retry count')
 for k in ['opens','helpers','posts','native','blocked']:require(change['after'][k]==change['before'][k],'Unexpected transition effect '+k)
 # Fresh read-only SQLite readback, not just primary report counters.
 con=sqlite3.connect('file:'+str(root/'frozen.sqlite')+'?mode=ro',uri=True);con.row_factory=sqlite3.Row
 try:
  tables={name:[dict(x) for x in con.execute('select * from "'+name+'"')] for name, in con.execute("select name from sqlite_schema where type='table' and name not like 'sqlite_%'")}
 finally:con.close()
 def sqlite_blob(value):
  # node:sqlite returns Uint8Array; JSON.stringify writes its numeric properties.
  # Preserve exact byte values rather than dropping the FTS shadow-table blobs.
  if isinstance(value,bytes):return {str(i):byte for i,byte in enumerate(value)}
  raise TypeError(type(value).__name__)
 canonical=lambda rows:sorted(json.dumps(x,ensure_ascii=False,sort_keys=True,default=sqlite_blob) for x in rows)
 for name,items in r['closedDatabase']['tables'].items():require(canonical(items)==canonical(tables[name]),'SQLite mismatch '+name)
 for name in ['runs','events','task_attempts','task_checkpoints','tool_policies','chat_drafts_v1']:
  require(canonical(r['baselineDatabase']['tables'][name])==canonical(r['navigationDatabase']['tables'][name]),'Navigation changed durable '+name)
 require(len(tables['runs'])==change['after']['runs'],'Durable Run count')
 cp=next(x for x in tables['task_checkpoints'] if x['id']==change['new']['checkpoint']['id']);require(cp['state']!='waiting_approval','Revoked checkpoint remains waiting')
 require(not any(x['method'].upper()=='POST' for x in r['requests']),'Receiver saw inference')
 images=[]
 for image in r['screenshots']:
  value=png(root/image['file']);require(value['sha256']==image['sha256'] and value['width']==image['width'] and value['height']==image['height'],'PNG digest/dimensions mismatch');images.append({'file':image['file'],**value})
 require(len(r['resizeEvents'])>=len(rows),'Missing actual resize events')
 return {'schema':'b057-readback-v1','status':'PASS_SAVED_ELECTRON_EVIDENCE','scope':'Независимый read-only readback сохранённого Electron-прогона; не новый GUI, не физический ввод и не новый запуск AI','asar':r['identityAfter']['archiveSHA256'],'matrixRows':len(rows),'criteria':len(r['checks']),'pngCount':len(images),'runs':len(tables['runs']),'navigationDelta':{k:0 for k in counts if isinstance(counts[k],int)},'providerPOSTs':0,'physicalInput':'NOT_RUN','screenshots':images}
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('root',type=pathlib.Path);p.add_argument('--partial',action='store_true');a=p.parse_args();print(json.dumps(verify(a.root,full=not a.partial),ensure_ascii=False,indent=2))
