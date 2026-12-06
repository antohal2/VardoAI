#!/usr/bin/env python3
import json,pathlib,shutil,sqlite3,subprocess,sys,tempfile
source=pathlib.Path(sys.argv[1]).resolve();expected=sys.argv[2];root=pathlib.Path(tempfile.mkdtemp(prefix='b041-negative-',dir=pathlib.Path.home()/'.hermes/cache/scratch'));target=root/'copy';shutil.copytree(source,target);dbfile=target/'vardo.sqlite';original=dbfile.read_bytes();report=(target/'report.json').read_bytes();fixture=(target/'original.md').read_bytes();rows=[]
def run(name):
 p=subprocess.run([sys.executable,str(pathlib.Path(__file__).with_name('b041-managed-verify.py')),str(target),expected],capture_output=True,text=True);rows.append({'case':name,'exitCode':p.returncode});return p.returncode
try:
 assert run('unchanged')==0
 db=sqlite3.connect(dbfile);db.execute("update stage4_managed_text set text='bad bytes'");db.commit();db.close();assert run('tampered-text')!=0;dbfile.write_bytes(original)
 db=sqlite3.connect(dbfile);db.execute("delete from events where type='managed:Receipt'");db.commit();db.close();assert run('missing-bound-receipt')!=0;dbfile.write_bytes(original)
 r=json.loads(report);r['cases']=r['cases'][:-1];(target/'report.json').write_text(json.dumps(r));assert run('missing-scenario')!=0;(target/'report.json').write_bytes(report)
 (target/'original.md').write_text('external change');assert run('original-byte-mismatch')!=0;(target/'original.md').write_bytes(fixture)
 assert run('restored-control')==0
 print(json.dumps({'status':'PASS','archive':expected,'cases':rows,'newProviderRequests':0},indent=2))
finally:shutil.rmtree(root)
