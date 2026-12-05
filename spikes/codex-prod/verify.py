#!/usr/bin/env python3
"""Read-back verification only. No engine, login, credential or network calls."""
import argparse,gzip,hashlib,json,re,subprocess,tarfile,tomllib,time,shutil
from pathlib import Path
HERE=Path(__file__).resolve().parent
BASE=Path('/Users/apetrenko/VardoAI-QA-evidence/b040-ui09/codex-prod')
OLD=Path('/Users/apetrenko/.hermes/cache/scratch/b003-rust-c_klyfpf')
COMMIT='fcff6f6317b59220fa4a928b10c8f75cc706960d'
W=OLD/'identity-derivative'/('codex-'+COMMIT)/'codex-rs'
def sha(p):
 h=hashlib.sha256()
 with Path(p).open('rb') as f:
  for chunk in iter(lambda:f.read(1024*1024),b''):h.update(chunk)
 return h.hexdigest()
def payload(receipt):
 if 'compressed_executable' in receipt:
  assert sha(receipt['compressed_executable'])==receipt['compressed_sha256']
  with gzip.open(receipt['compressed_executable'],'rb') as f:data=f.read(512*1024*1024+1)
  assert len(data)==receipt['executable_bytes']
 else:data=Path(receipt['executable']).read_bytes()
 assert isinstance(data,bytes)
 assert hashlib.sha256(data).hexdigest()==receipt['executable_sha256']
 return data
def load(p):return json.loads(Path(p).read_text())
def size(p):return int(subprocess.check_output(['/usr/bin/du','-sk',str(p)],text=True).split()[0])*1024
def names(tools,ns='functions'):
 out=[]
 for tool in tools:
  if tool['type']=='namespace':out+=names(tool['tools'],tool['name'])
  else:out.append(ns+'.'+tool.get('name',tool['type']))
 return sorted(out)
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();assert a.output.parent==BASE and not a.output.exists()
 report={'utc':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),'inference':'SEE_SUBSCRIPTION_TURN','checks':{}}
 archive=OLD/'source.tar.gz';assert sha(archive)=='3547775bd9c766d6526bcfb506248b1deadbbde79dc456028825e77c75f80f52'
 roots={'pristine':OLD/('codex-'+COMMIT),'derivative':W.parent};diff={k:[] for k in roots};regular=symlinks=0
 with tarfile.open(archive,'r:gz') as package:
  for member in package.getmembers():
   relative=Path(member.name).relative_to('codex-'+COMMIT)
   if member.isfile():
    regular+=1;stream=package.extractfile(member);assert stream
    expected=hashlib.sha256(stream.read()).hexdigest()
    for key,root in roots.items():
     if sha(root/relative)!=expected:diff[key].append(str(relative))
   elif member.issym():
    symlinks+=1
    for root in roots.values():assert (root/relative).is_symlink() and (root/relative).readlink()==Path(member.linkname)
 assert diff=={'pristine':[],'derivative':['codex-rs/Cargo.lock']},diff
 report['checks']['source_preservation']={'regular_files':regular,'symlinks':symlinks,'differences':diff}
 upstream=tomllib.loads((W/'Cargo.lock').read_text());indexed={(p['name'],p['version'],p.get('source')):p for p in upstream['package']}
 builds=[]
 for directory,kind in [('build-21-bench','bench'),('build-20-subscription','subscription')]:
  receipt=load(BASE/directory/'receipt.json');assert receipt['compiled_kind']==kind
  data=payload(receipt);assert (b'http://127.0.0.1:54235' in data)==(kind=='subscription')
  assert sha(HERE/'host.rs')==receipt['host_sha256']==sha(BASE/directory/'host.rs')
  assert receipt['loopback_literal_present']==(kind=='bench');assert receipt['production_auth_home_literal_present']==(kind=='subscription')
  for step in receipt['steps']:
   assert step['exit_code']==0 and step['stop_reason'] is None
   assert '--offline' in step['argv'] and '--locked' in step['argv'] and '-C' in step['argv']
   assert sha(BASE/directory/'build.log')
  manifest=tomllib.loads((BASE/directory/'Cargo.toml').read_text());assert manifest['bin'][0]['test'] is False and manifest['bin'][0]['bench'] is False and 'dev-dependencies' not in manifest
  lock=tomllib.loads((BASE/directory/'Cargo.lock').read_text());external=[p for p in lock['package'] if 'source' in p]
  for p in external:
   old=indexed[p['name'],p['version'],p['source']];assert p.get('checksum')==old.get('checksum')
  assert len(external)==receipt['external_records_retained']
  source=(BASE/directory/'host.rs').read_text();assert not any(x in source for x in ['core_test_support','from_auth_for_testing','CodexAuth::from_api_key','wiremock'])
  builds.append({'kind':kind,'sha256':receipt['executable_sha256'],'external_pins_retained':len(external),'host_sha256':receipt['host_sha256']})
 report['checks']['builds']=builds
 s=load(BASE/'bench-07/summary.json');assert s['status']=='PASS_PRODUCTION_SOURCE_SYNTHETIC_CORE' and len(s['runs'])==6
 rows=[]
 for row in s['runs']:
  scenario=row['scenario'];assert row['verified'] and row['result']=={'code':0,'signal':None}
  root=Path(row['root']);runtime=root/'runtime';assert root.parent==Path('/Users/apetrenko/.hermes/cache/scratch')
  frames=[json.loads(line) for line in (BASE/'bench-07'/f'{scenario}-host.jsonl').read_text().splitlines()]
  assert frames[-1]=={'kind':'cleanup','remaining_sessions':0}
  assert next(f for f in frames if f['kind']=='auth_metadata')['chatgpt'] is False
  installed=next(f for f in frames if f['kind']=='confinement_installed');assert installed['before_engine'] and installed['bench'];assert frames.index(installed)<next(i for i,f in enumerate(frames) if f['kind']=='configured')
  configured=next(f for f in frames if f['kind']=='configured');assert configured['loaded_config_fingerprint'].startswith('sha256:')
  requests=load(BASE/'bench-07'/f'{scenario}-requests.json');assert all(r['path']=='/v1/responses' for r in requests)
  assert names(requests[0]['body']['tools'])==([] if scenario=='empty' else ['functions.files_read'])
  jp=BASE/'bench-07'/f'{scenario}-core.jsonl';journal=[json.loads(x) for x in jp.read_text().splitlines()] if jp.exists() else []
  assert all(m['runId']==row['runId'] and m['projectId']==str(root/'selected') for m in journal)
  outcomes=[m['outcome'] for m in journal if m['kind']=='Receipt']
  if scenario.startswith('allow'):
   assert outcomes==['prepared','authorized','dispatched','succeeded'] and len(requests)==2
   marker=(root/'selected/source.txt').read_text().strip();assert marker in json.dumps(requests[1]['body'])
   assert any(f.get('text')==marker for f in frames)
  elif scenario=='empty':assert outcomes==[] and len(requests)==2 and 'unsupported call' in json.dumps(requests[1]['body'])
  else:assert outcomes==['prepared','cancelled_before_dispatch'] and len(requests)==1 and any(f['kind']=='turn_aborted' for f in frames)
  profile=(BASE/'bench-07'/f'{scenario}-installed.sb').read_text()
  assert '(allow file-read-data (literal "/"))' in profile
  assert all(x not in profile for x in ['(subpath "/")','/System/Volumes/Data','/dev','localhost:*','mach-lookup','Keychains'])
  assert profile.count('network-outbound')==1 and 'localhost:54234' in profile
  # Ephemeral engine stores must not write or discover persisted rollouts.
  state=runtime/'state';assert not (state/'auth.json').exists()
  for directory in ['sessions','archived_sessions']:
   assert not (state/directory).exists() or not list((state/directory).rglob('*.jsonl'))
  rows.append({'scenario':scenario,'runId':row['runId'],'requests':len(requests),'outcomes':outcomes,'remaining_sessions':0,'loaded_config_fingerprint':configured['loaded_config_fingerprint']})
 assert rows[0]['runId']!=rows[1]['runId']
 report['checks']['synthetic_core']=rows
 admission=load(BASE/'admission-05/receipt.json');assert admission['status']=='PASS_ADMISSION' and len(admission['rows'])==11 and admission['requests']==[]
 report['checks']['admission']={'checks':11,'requests':0}
 preflight=load(BASE/'preflight-02/receipt.json');assert preflight['result']['code']==1 and preflight['inference']=='NOT_RUN' and preflight['model_session']=='NOT_STARTED'
 lookup=next(f for f in preflight['frames'] if f['kind']=='auth_storage');assert lookup['status']=='LOOKUP_ERROR' and lookup['native_os_status']==-25307
 trusted=load(BASE/'trusted-preflight-02/receipt.json');assert trusted['status']=='PASS_TRUSTED_AUTH_ONLY_NO_INFERENCE' and trusted['result']['code']==0 and trusted['inference']=='NOT_RUN'
 assert any(f.get('chatgpt') is True for f in trusted['frames'])
 control=load(BASE/'pinned-auth-control.json');assert control['control']['classification']=='CHATGPT_LOGGED_IN'
 probe=load(BASE/'keychain-default-01/receipt.json');assert len(probe['rows'])==7 and probe['item_value_reads']==0
 for row in probe['rows']:assert row['result']['item_value_reads']==0 and row['result']['status']==(-25307 if 'synthetic-home' in row['name'] else 0)
 report['checks']['production_auth']={'status':'PASS_TRUSTED_AUTH_ONLY','earlier_native_os_status':-25307,'default_keychain_probe_cases':7,'item_value_reads_in_probe':0,'pinned_cli_control':'CHATGPT_LOGGED_IN','inference_in_preflight':'NOT_RUN','approval':'user explicitly reported Allow Once for Codex Auth / PID 3352'}
 live=load(BASE/'live-01/receipt.json');report['checks']['subscription_turn']={k:live[k] for k in ['status','result','callbacks','outcomes','confinement','credentials_exported']}
 if live['status']=='PASS_SUBSCRIPTION_CORE_ROUNDTRIP':
  assert live['result']['code']==0 and live['callbacks']==1 and live['confinement'] and not live['credentials_exported']
  assert live['outcomes']==['prepared','authorized','dispatched','succeeded']
  lf=live['frames'];assert lf[-1]=={'kind':'cleanup','remaining_sessions':0}
  assert next(i for i,f in enumerate(lf) if f['kind']=='confinement_installed')<next(i for i,f in enumerate(lf) if f['kind']=='session_started')
  marker=(Path(live['root'])/'selected/source.txt').read_text().strip();assert any(f['kind']=='answer' and marker in f['text'] for f in lf)
  report['checks']['subscription_turn']['verified_model_answer_marker']=True
 report['checks']['prior_binaries_preserved']=[]
 for receipt_path in sorted(BASE.glob('build-*/receipt.json')):
  old_receipt=load(receipt_path)
  if 'executable' in old_receipt:
   assert sha(old_receipt['executable'])==old_receipt['executable_sha256']
   report['checks']['prior_binaries_preserved'].append(str(receipt_path.parent.name))
 sampled=[]
 for receipt_path in BASE.glob('build-*/receipt.json'):
  for step in load(receipt_path).get('steps',[]):
   sampled.extend(x['additional_bytes'] for x in step.get('samples',[]) if 'additional_bytes' in x)
 report['checks']['budget_sampled_high_water_bytes']=max(sampled)
 report['checks']['budget_guard_overshoot_observed']=max(sampled)>8*1024**3

 for name in ['repository-suite.log','repository-suite-final.log']:
  text=(BASE/name).read_text();counts={key:int(re.search(r'^# '+key+r' (\d+)$',text,re.M)[1]) for key in ['tests','pass','fail','skipped']};assert counts['fail']==0 and counts['tests']==counts['pass']+counts['skipped'];report['checks'][name]=counts
 additional=size(OLD/'target')+size(BASE)-8802951168
 scratch_roots=list(Path('/Users/apetrenko/.hermes/cache/scratch').glob('codex-prod-build-*'))+list(Path('/Users/apetrenko/.hermes/cache/scratch').glob('codex-prod-run-*'))+list(Path('/Users/apetrenko/.hermes/cache/scratch').glob('codex-prod-keychain-*'))
 scratch_bytes=sum(size(root) for root in scratch_roots);additional+=scratch_bytes
 assert additional<8*1024**3
 report['checks']['space']={'target_and_evidence_plus_own_scratch_additional_bytes':additional,'additional_gib':round(additional/1024**3,4),'budget_bytes':8*1024**3,'free_bytes':shutil.disk_usage(BASE).free,'limit':'sampled allocation, not continuous instantaneous peak'}
 report['files']={str(p.relative_to(HERE)):sha(p) for p in sorted(HERE.iterdir()) if p.is_file()}
 report['status']='PASS_SUBSCRIPTION_CORE_SPIKE' if live['status']=='PASS_SUBSCRIPTION_CORE_ROUNDTRIP' else 'PASS_SYNTHETIC_AUTH_ONLY_SUBSCRIPTION_BLOCKED'
 with a.output.open('x') as f:json.dump(report,f,indent=2);f.write('\n')
 print(json.dumps({k:v for k,v in report.items() if k!='files'},indent=2))
if __name__=='__main__':main()