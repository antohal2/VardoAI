"""Exercise QA39 offline verifier rejection without touching live resources."""
import base64, copy, hashlib, json, os, pathlib, shutil, subprocess, sys, tempfile
source=pathlib.Path(sys.argv[1]).resolve();original=json.loads(source.read_bytes())
verifier=pathlib.Path(__file__).with_name('b040-qa39-readback.py')
root=pathlib.Path(tempfile.mkdtemp(prefix='qa39-negative-',dir=pathlib.Path.home()/'.hermes/cache/scratch'))
rows=[]
def check(label,data,expected):
    p=root/label;p.mkdir();(p/'evidence.json').write_text(json.dumps(data,ensure_ascii=False));shutil.copyfile(source.parent/'vardo.sqlite',p/'vardo.sqlite')
    r=subprocess.run([sys.executable,str(verifier),str(p/'evidence.json')],text=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    rows.append({'label':label,'exitCode':r.returncode,'expected':expected,'tail':r.stderr[-1400:]})
    if (r.returncode==0)!=expected: raise AssertionError(label+' unexpected verifier result')
check('unchanged-positive',copy.deepcopy(original),True)
e=copy.deepcopy(original);next(q for q in e['wire'] if q.get('body'))['bodyHash']='0'*64;check('wrong-wire-hash',e,False)
e=copy.deepcopy(original);q=next(q for q in e['wire'] if q.get('body') and any(m.get('role')=='tool' for m in json.loads(q['body'])['messages']));b=json.loads(q['body']);next(m for m in b['messages'] if m.get('role')=='tool')['content']='{"output":{"text":"tampered"}}';q['body']=json.dumps(b,separators=(',',':'),ensure_ascii=False);q['bodyBase64']=base64.b64encode(q['body'].encode()).decode();q['bodyHash']=hashlib.sha256(q['body'].encode()).hexdigest();check('changed-tool-result-valid-wire-hash',e,False)
e=copy.deepcopy(original);e['runs'][0]['run']['artifacts'][0]['sha256']='0'*64;check('wrong-artifact-hash',e,False)
e=copy.deepcopy(original);r=next(r for r in e['runs'] if r['label']=='09-pdf');q=next(q for q in e['wire'][r['wireStart']:r['wireEnd']] if q.get('body'));b=json.loads(q['body']);d=json.loads(b['messages'][1]['content']);d['document']['units'][0]['source']['revision']='0'*64;b['messages'][1]['content']=json.dumps(d,separators=(',',':'),ensure_ascii=False);q['body']=json.dumps(b,separators=(',',':'),ensure_ascii=False);q['bodyBase64']=base64.b64encode(q['body'].encode()).decode();q['bodyHash']=hashlib.sha256(q['body'].encode()).hexdigest();check('wrong-unit-revision-valid-wire-hash',e,False)
print(json.dumps({'status':'PASS_OFFLINE_VERIFIER_CONTROLS','newProviderRequests':0,'input':str(source),'scratch':str(root),'cases':rows},ensure_ascii=False,indent=2))
