#!/usr/bin/env python3
"""Literal public IPv4:443 profile syntax/TCP control. No Keychain or payload."""
import argparse,hashlib,importlib.util,json,subprocess,tempfile
from pathlib import Path
HERE=Path(__file__).resolve().parent
BASE=Path('/Users/apetrenko/VardoAI-QA-evidence/b040-ui09/codex-prod')
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();out=a.output.absolute();assert out.parent==BASE;out.mkdir(mode=0o700,exist_ok=False)
 root=Path(tempfile.mkdtemp(prefix='codex-prod-ip-profile-',dir='/Users/apetrenko/.hermes/cache/scratch'));runtime=root/'runtime';runtime.mkdir()
 for n in ('home','state','tmp'):(runtime/n).mkdir()
 exe=root/'ip-profile';c=subprocess.run(['/usr/bin/clang',str(HERE/'ip-profile.c'),'-o',str(exe)],capture_output=True,text=True);(out/'compile.log').write_text(c.stdout+c.stderr);assert c.returncode==0
 spec=importlib.util.spec_from_file_location('sandbox',BASE.parent/'codex/run_b040.py');assert spec and spec.loader
 old=importlib.util.module_from_spec(spec);spec.loader.exec_module(old)
 resolved=json.loads((BASE/'live-01/official-endpoints.json').read_text())['resolved'];rows=[]
 for hostname in ['chatgpt.com','auth.openai.com']:
  ip=resolved[hostname][0];profile=old.profile(exe,runtime,False)+f'(allow network-outbound (remote ip "{ip}:443"))\n'
  assert 'Keychains' not in profile and 'mach-lookup' not in profile and '(subpath "/")' not in profile
  p=out/(hostname+'.sb');p.write_text(profile)
  env={'HOME':str(runtime/'home'),'CODEX_HOME':str(runtime/'state'),'TMPDIR':str(runtime/'tmp'),'PATH':'/usr/bin:/bin:/usr/sbin:/sbin','LANG':'en_US.UTF-8'}
  r=subprocess.run(['/usr/bin/sandbox-exec','-f',str(p),str(exe),ip],cwd=runtime,env=env,capture_output=True,text=True,timeout=15)
  (out/(hostname+'-stdout.log')).write_text(r.stdout);(out/(hostname+'-stderr.log')).write_text(r.stderr)
  value=json.loads(r.stdout) if r.returncode==0 and r.stdout.strip().startswith('{') else None
  rows.append({'hostname':hostname,'ip':ip,'exit_code':r.returncode,'profile_parsed_and_main_reached':value is not None,'probe':value,'stderr':r.stderr})
 receipt={'source_sha256':sha(HERE/'ip-profile.c'),'executable_sha256':sha(exe),'root':str(root),'rows':rows,'credentials':'NOT_ACCESSED','http_bytes_sent':0,'status':'PASS_IP_PROFILE_AND_BENIGN_TCP' if all(r['profile_parsed_and_main_reached'] and r['probe']['result']==0 for r in rows) else 'PROFILE_OR_CONNECT_NOT_PROVEN'}
 (out/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps(receipt,indent=2))
if __name__=='__main__':main()
