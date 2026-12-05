#!/usr/bin/env python3
"""Standalone production-library host; offline; no upstream edits or new toolchain."""
import argparse,hashlib,importlib.util,json,os,signal,subprocess,tempfile,time,tomllib,shutil
from pathlib import Path
HERE=Path(__file__).resolve().parent
OLD=Path('/Users/apetrenko/.hermes/cache/scratch/b003-rust-c_klyfpf')
W=OLD/'identity-derivative/codex-fcff6f6317b59220fa4a928b10c8f75cc706960d/codex-rs'
BASE=Path('/Users/apetrenko/VardoAI-QA-evidence/b040-ui09/codex-prod')
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def size(p):
 for attempt in range(3):
  r=subprocess.run(['/usr/bin/du','-sk',str(p)],text=True,capture_output=True)
  if r.returncode==0:return int(r.stdout.split()[0])*1024
  if attempt<2:time.sleep(0.1)
 raise RuntimeError('allocation measurement failed; refusing unmonitored build: '+r.stderr)
def inline(v):
 if isinstance(v,str):return json.dumps(v)
 if isinstance(v,list):return '['+','.join(inline(x) for x in v)+']'
 if isinstance(v,bool):return 'true' if v else 'false'
 if isinstance(v,dict):return '{'+','.join(json.dumps(k)+'='+inline(x) for k,x in v.items())+'}'
 raise TypeError(v)
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--output',type=Path,required=True);ap.add_argument('--kind',choices=['bench','subscription'],required=True);a=ap.parse_args()
 binary='vardo-codex-'+a.kind
 out=a.output.absolute();assert out.parent==BASE
 out.mkdir(parents=True,exist_ok=False)
 root=Path(tempfile.mkdtemp(prefix='codex-prod-build-',dir='/Users/apetrenko/.hermes/cache/scratch'))
 for n in ('home','tmp','src'):(root/n).mkdir()
 assert sha(W/'Cargo.lock')=='46d493554856d63a6f1b9bd434165a4e458669c510dbcebda7d5c5a2fdb27318'
 assert sha(W/'Cargo.toml')=='0005dbd2f42129ea448b7cfbcc040b95173f785276043d38aef01d297363169d'
 original=tomllib.loads((W/'Cargo.toml').read_text());deps=original['workspace']['dependencies']
 names=['codex-core','codex-cloud-config','codex-config','codex-extension-api','codex-features','codex-login','codex-models-manager','codex-protocol','codex-exec-server','codex-http-client','anyhow','serde','serde_json','tokio','tokio-util','toml']
 manifest='[package]\nname="vardo-codex-prod"\nversion="0.1.0"\nedition="2024"\n[workspace]\n[features]\ndefault=[]\nbench=[]\n[[bin]]\nname='+json.dumps(binary)+'\npath="src/main.rs"\ntest=false\nbench=false\n[dependencies]\n'
 for name in names:
  value=deps[name]
  if isinstance(value,dict):value=dict(value)
  if isinstance(value,dict) and 'path' in value:value['path']=str(W/value['path'])
  if name=='serde':value={'version':'1','features':['rc','derive']}
  if name=='tokio':value={'version':'1','features':['io-std','io-util','macros','rt-multi-thread','time']}
  if name=='tokio-util':value={'version':'0.7.18','features':['rt']}
  manifest+=json.dumps(name)+'='+inline(value)+'\n'
 manifest+='security-framework="3"\n'
 for source,patches in original.get('patch',{}).items():
  manifest+='[patch.'+json.dumps(source)+']\n'
  for name,value in patches.items():manifest+=json.dumps(name)+'='+inline(value)+'\n'
 (root/'Cargo.toml').write_text(manifest);shutil.copyfile(W/'Cargo.lock',root/'Cargo.lock')
 shutil.copyfile(HERE/'host.rs',root/'src/main.rs')
 for src,dst in [(HERE/'host.rs',out/'host.rs'),(root/'Cargo.toml',out/'Cargo.toml')]:shutil.copyfile(src,dst)
 spec=importlib.util.spec_from_file_location('old',HERE.parent/'b003-rust/run.py');assert spec and spec.loader
 old=importlib.util.module_from_spec(spec);spec.loader.exec_module(old)
 env=old.clean_env(OLD);env.update(HOME=str(root/'home'),TMPDIR=str(root/'tmp'),CARGO_NET_OFFLINE='true',CARGO_INCREMENTAL='0')
 if a.kind=='bench':env['VARDO_BENCH_ROOT']=str(OLD.parent)
 before=size(OLD/'target')
 receipt={'root':str(root),'source_workspace':str(W),'target_before_bytes':before,'budget_bytes':8*1024**3,'offline':True,'environment_keys':sorted(env),'host_sha256':sha(HERE/'host.rs'),'steps':[],'disk_before':shutil.disk_usage(root)._asdict()}
 def save():
  (out/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
 def run(args,name,timeout=900):
  log=out/name;started=time.monotonic();reason=None;samples=[]
  with log.open('xb') as f:
   p=subprocess.Popen([str(x) for x in args],cwd=root,env=env,stdout=f,stderr=subprocess.STDOUT,start_new_session=True)
   receipt['child_pid']=p.pid;save()
   try:
    while p.poll() is None:
     n=size(OLD/'target')+size(BASE);samples.append({'seconds':round(time.monotonic()-started,3),'bytes':n})
     if n-8802951168>8*1024**3:reason='BUILD_BUDGET'
     if shutil.disk_usage(root).free<3*1024**3:reason='FREE_DISK_FLOOR'
     if time.monotonic()-started>timeout:reason='TIMEOUT'
     if reason:break
     time.sleep(2)
   except BaseException as e:
    reason='MONITOR_ERROR: '+str(e)
   finally:
    if p.poll() is None:
     os.killpg(p.pid,signal.SIGTERM)
     try:p.wait(10)
     except subprocess.TimeoutExpired:os.killpg(p.pid,signal.SIGKILL);p.wait()
  receipt['steps'].append({'argv':[str(x) for x in args],'exit_code':p.returncode,'stop_reason':reason,'seconds':round(time.monotonic()-started,3),'log':str(log),'sha256':sha(log),'samples':samples});save()
  return p.returncode==0
 cargo=OLD/'cargo/bin/cargo'
 if not run([cargo,'metadata','--offline','--filter-platform','aarch64-apple-darwin','--format-version','1'],'metadata.log',120):raise SystemExit(2)
 lock=tomllib.loads((root/'Cargo.lock').read_text());oldlock=tomllib.loads((W/'Cargo.lock').read_text())
 indexed={(x['name'],x['version'],x.get('source')):x for x in oldlock['package']}
 external=[x for x in lock['package'] if 'source' in x]
 for p in external:
  original=indexed.get((p['name'],p['version'],p['source']));assert original and p.get('checksum')==original.get('checksum'),('external identity changed',p['name'])
 receipt['external_records_retained']=len(external);receipt['lock_sha256']=sha(root/'Cargo.lock');save();shutil.copyfile(root/'Cargo.lock',out/'Cargo.lock')
 args=[cargo,'build','--offline','--locked','--bin',binary]
 if a.kind=='bench':args+=['--features','bench']
 if not run(args,'build.log'):raise SystemExit(2)
 exe=out/binary;shutil.copy2(OLD/'target/debug'/binary,exe)
 receipt['compiled_kind']=a.kind
 bytes_=exe.read_bytes()
 receipt['loopback_literal_present']=b'http://127.0.0.1:54234/v1' in bytes_
 receipt['production_auth_home_literal_present']=b'/Users/apetrenko/Library/Application Support/VardoAI/CodexSubscription/state' in bytes_
 assert receipt['loopback_literal_present']==(a.kind=='bench')
 assert receipt['production_auth_home_literal_present']==(a.kind=='subscription')
 receipt.update(executable=str(exe),executable_sha256=sha(exe),target_after_bytes=size(OLD/'target'),disk_after=shutil.disk_usage(root)._asdict(),total_additional_bytes=size(OLD/'target')+size(BASE)-8802951168)
 receipt['additional_bytes']=receipt['target_after_bytes']-before
 receipt['upstream_manifest_unchanged']=sha(W/'Cargo.toml')=='0005dbd2f42129ea448b7cfbcc040b95173f785276043d38aef01d297363169d'
 receipt['upstream_lock_unchanged']=sha(W/'Cargo.lock')=='46d493554856d63a6f1b9bd434165a4e458669c510dbcebda7d5c5a2fdb27318'
 save();print(json.dumps({k:v for k,v in receipt.items() if k!='steps'},indent=2))
if __name__=='__main__':main()
