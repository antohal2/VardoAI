#!/usr/bin/env python3
"""Bounded same-package rebuild; archive only our new binary without duplicate bytes."""
import argparse,hashlib,importlib.util,json,os,shutil,signal,subprocess,time
from pathlib import Path
HERE=Path(__file__).resolve().parent
BASE=Path('/Users/apetrenko/VardoAI-QA-evidence/b040-ui09/codex-prod')
OLD=Path('/Users/apetrenko/.hermes/cache/scratch/b003-rust-c_klyfpf')
SCRATCH=OLD.parent
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def load(p):return json.loads(Path(p).read_text())
def module(name,p):
 spec=importlib.util.spec_from_file_location(name,p);assert spec and spec.loader
 result=importlib.util.module_from_spec(spec);spec.loader.exec_module(result);return result
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--from-receipt',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);a=ap.parse_args()
 prior=load(a.from_receipt);out=a.output.absolute();assert out.parent==BASE;out.mkdir(mode=0o700,exist_ok=False)
 root=Path(prior['root']);assert root.parent==SCRATCH and root.name.startswith('codex-prod-build-')
 assert sha(prior['executable'])==prior['executable_sha256']
 known_sources={prior['host_sha256'],sha(HERE/'host.rs')}|{sha(p) for p in BASE.glob('build-*/host.rs')}
 assert sha(root/'src/main.rs') in known_sources
 assert sha(root/'Cargo.toml')==sha(a.from_receipt.parent/'Cargo.toml') and sha(root/'Cargo.lock')==prior['lock_sha256']
 b=module('bounded',HERE/'build.py');old=module('oldbuild',HERE.parent/'b003-rust/run.py')
 env=old.clean_env(OLD);env.update(HOME=str(root/'home'),TMPDIR=str(root/'tmp'),CARGO_NET_OFFLINE='true',CARGO_INCREMENTAL='0')
 source=HERE/'host.rs';shutil.copyfile(source,root/'src/main.rs')
 for name,src in [('host.rs',source),('Cargo.toml',root/'Cargo.toml'),('Cargo.lock',root/'Cargo.lock')]:shutil.copyfile(src,out/name)
 kind=prior['compiled_kind'];binary='vardo-codex-'+kind;argv=[str(OLD/'cargo/bin/cargo'),'build','--offline','--locked','--bin',binary]
 if kind=='bench':argv+=['--features','bench']
 receipt={k:prior[k] for k in ['source_workspace','compiled_kind','external_records_retained','lock_sha256']}
 receipt.update(root=str(root),host_sha256=sha(source),previous_receipt=str(a.from_receipt),budget_bytes=8*1024**3,offline=True,steps=[])
 def allocated():
  own=list(SCRATCH.glob('codex-prod-build-*'))+list(SCRATCH.glob('codex-prod-run-*'))+list(SCRATCH.glob('codex-prod-keychain-*'))
  return b.size(OLD/'target')+b.size(BASE)+sum(b.size(p) for p in own)-8802951168
 before=allocated();started=time.monotonic();reason=None;samples=[];log=out/'build.log'
 with log.open('xb') as f:
  child=subprocess.Popen(argv,cwd=root,env=env,stdout=f,stderr=subprocess.STDOUT,start_new_session=True)
  try:
   while child.poll() is None:
    n=allocated();samples.append({'seconds':round(time.monotonic()-started,3),'additional_bytes':n})
    if n>8*1024**3:reason='BUILD_BUDGET'
    if time.monotonic()-started>300:reason='TIMEOUT'
    if reason:break
    time.sleep(2)
  except BaseException as e:reason='MONITOR_ERROR: '+str(e)
  finally:
   if child.poll() is None:
    os.killpg(child.pid,signal.SIGTERM)
    try:child.wait(10)
    except subprocess.TimeoutExpired:os.killpg(child.pid,signal.SIGKILL);child.wait()
 receipt['steps']=[{'argv':argv,'exit_code':child.returncode,'stop_reason':reason,'seconds':round(time.monotonic()-started,3),'log':str(log),'sha256':sha(log),'samples':samples}]
 if child.returncode==0:
  target=OLD/'target/debug'/binary
  receipt['unstripped_executable_sha256']=sha(target);receipt['unstripped_executable_bytes']=target.stat().st_size
  transform=subprocess.run(['/usr/bin/strip','-S','-x',str(target)],capture_output=True,text=True)
  (out/'strip.log').write_text(transform.stdout+transform.stderr);assert transform.returncode==0
  signing=subprocess.run(['/usr/bin/codesign','--force','--sign','-','--identifier',binary,str(target)],capture_output=True,text=True)
  (out/'codesign.log').write_text(signing.stdout+signing.stderr);assert signing.returncode==0
  verify_signing=subprocess.run(['/usr/bin/codesign','--verify','--strict',str(target)],capture_output=True,text=True)
  (out/'codesign-verify.log').write_text(verify_signing.stdout+verify_signing.stderr);assert verify_signing.returncode==0
  receipt['binary_transform']={'strip':['-S','-x'],'signing':'AD_HOC_OWN_HOST_ONLY','verification_exit_code':verify_signing.returncode,'final_bytes':target.stat().st_size}
  st=target.stat();destination=out/binary
  # Cargo hardlinks its own executable into debug/deps. Archive then detach ONLY
  # our newly built executable links, leaving the evidence with a single inode
  # owner. No upstream or dependency artifacts, old evidence or user files removed.
  paths=[target]
  for p in (OLD/'target/debug/deps').iterdir():
   if p.name.startswith((binary+'-',binary.replace('-','_')+'-')) and p.is_file():
    ps=p.stat()
    if (ps.st_dev,ps.st_ino)==(st.st_dev,st.st_ino):paths.append(p)
  os.link(target,destination)
  try:assert destination.stat().st_nlink==len(paths)+1
  except BaseException:destination.unlink();raise
  detached=[]
  for p in paths:p.unlink();detached.append(str(p))
  assert destination.stat().st_nlink==1
  # rustc leaves separate unstripped Mach-O copies under deps. Remove only
  # our custom standalone-host executable caches after archiving the verified
  # final binary. No source, dependency library or prior evidence is removed.
  duplicates=[];digest=sha(destination)
  for p in (OLD/'target/debug/deps').iterdir():
   if p.name.startswith((binary+'-',binary.replace('-','_')+'-')) and p.is_file() and p.stat().st_size>1024*1024:
    with p.open('rb') as f:magic=f.read(4)
    if magic==b'\xcf\xfa\xed\xfe':
     duplicates.append({'path':str(p),'sha256':sha(p),'bytes':p.stat().st_size,'scope':'OWN_STANDALONE_HOST_EXECUTABLE_CACHE_NOT_EVIDENCE'});p.unlink()
  receipt['removed_duplicate_owned_executable_outputs']=duplicates
  receipt.update(executable=str(destination),executable_sha256=digest,detached_new_binary_links=detached,evidence_link_count=1)
  data=destination.read_bytes();receipt['loopback_literal_present']=b'http://127.0.0.1:54234/v1' in data;receipt['production_auth_home_literal_present']=b'/Users/apetrenko/Library/Application Support/VardoAI/CodexSubscription/state' in data
  assert receipt['loopback_literal_present']==(kind=='bench') and receipt['production_auth_home_literal_present']==(kind=='subscription')
 receipt.update(additional_before_bytes=before,total_additional_bytes=allocated(),disk_after=shutil.disk_usage(BASE)._asdict())
 with (out/'receipt.json').open('x') as f:json.dump(receipt,f,indent=2);f.write('\n')
 assert sha(prior['executable'])==prior['executable_sha256']
 print(json.dumps({k:v for k,v in receipt.items() if k!='steps'},indent=2));raise SystemExit(0 if child.returncode==0 else 2)
if __name__=='__main__':main()
