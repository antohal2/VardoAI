#!/usr/bin/env python3
"""Default Keychain reference metadata, never item lookups or credential values."""
import argparse,hashlib,importlib.util,json,os,subprocess,tempfile
from pathlib import Path
HERE=Path(__file__).resolve().parent
BASE=Path('/Users/apetrenko/VardoAI-QA-evidence/b040-ui09/codex-prod')
SCRATCH=Path('/Users/apetrenko/.hermes/cache/scratch')
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--output',type=Path,required=True);a=ap.parse_args();out=a.output.absolute();assert out.parent==BASE;out.mkdir(mode=0o700,exist_ok=False)
 root=Path(tempfile.mkdtemp(prefix='codex-prod-keychain-',dir=SCRATCH));runtime=root/'runtime';runtime.mkdir()
 for n in ('home','state','tmp'):(runtime/n).mkdir()
 exe=root/'keychain-default';compile=subprocess.run(['/usr/bin/clang','-O0',str(HERE/'keychain-default.c'),'-framework','Security','-framework','CoreFoundation','-o',str(exe)],capture_output=True,text=True)
 (out/'compile.log').write_text(compile.stdout+compile.stderr);assert compile.returncode==0
 # Reuse the already approved literal-root loader profile; no original evidence writes.
 spec=importlib.util.spec_from_file_location('sandbox',BASE.parent/'codex/run_b040.py');assert spec and spec.loader
 old=importlib.util.module_from_spec(spec);spec.loader.exec_module(old)
 base=old.profile(exe,runtime,False)
 services='(allow mach-lookup (global-name "com.apple.securityd.xpc") (global-name "com.apple.securityd") (global-name "com.apple.cfprefsd.agent") (global-name "com.apple.cfprefsd.daemon"))\n'
 rows=[]
 for name,home,sandbox,preferences in [
  ('trusted-real-home','/Users/apetrenko',False,False),
  ('trusted-synthetic-home',str(runtime/'home'),False,False),
  ('trusted-home-absent',None,False,False),
  ('confined-real-home','/Users/apetrenko',True,False),
  ('confined-synthetic-home',str(runtime/'home'),True,False),
  ('confined-real-home-pref-literals','/Users/apetrenko',True,True),
  ('confined-synthetic-home-pref-literals',str(runtime/'home'),True,True),
 ]:
  env={'CODEX_HOME':str(runtime/'state'),'TMPDIR':str(runtime/'tmp'),'PATH':'/usr/bin:/bin:/usr/sbin:/sbin','LANG':'en_US.UTF-8'}
  if home is not None:env['HOME']=home
  argv=[str(exe)]
  if sandbox:
   profile=base+services
   if preferences:profile+='(allow file-read* (literal "/Users/apetrenko/Library/Preferences/com.apple.security.plist") (literal "/Library/Preferences/com.apple.security.plist"))\n'
   assert '/Library/Keychains' not in profile and '(subpath "/")' not in profile
   p=out/(name+'.sb');p.write_text(profile);argv=['/usr/bin/sandbox-exec','-f',str(p),str(exe)]
  result=subprocess.run(argv,cwd=runtime,env=env,capture_output=True,text=True,timeout=20)
  (out/(name+'-stdout.log')).write_text(result.stdout);(out/(name+'-stderr.log')).write_text(result.stderr)
  assert result.returncode==0
  value=json.loads(result.stdout);assert value['item_value_reads']==0
  rows.append({'name':name,'home':home,'codex_home':env['CODEX_HOME'],'sandbox':sandbox,'pref_literals':preferences,'result':value,'exit_code':result.returncode})
 receipt={'source_sha256':sha(HERE/'keychain-default.c'),'executable_sha256':sha(exe),'root':str(root),'item_value_reads':0,'rows':rows}
 (out/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps(receipt,indent=2))
if __name__=='__main__':main()
