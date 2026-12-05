#!/usr/bin/env python3
"""Same production crate/dependencies; direct rustc output + symbol stripping,
then immutable gzip artifact. Avoid duplicate link outputs within the 8-GiB cap.
"""
import argparse,gzip,hashlib,importlib.util,json,os,shutil,signal,subprocess,time
from pathlib import Path
HERE=Path(__file__).resolve().parent
BASE=Path('/Users/apetrenko/VardoAI-QA-evidence/b040-ui09/codex-prod')
OLD=Path('/Users/apetrenko/.hermes/cache/scratch/b003-rust-c_klyfpf');SCRATCH=OLD.parent
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def mod(name,p):
 s=importlib.util.spec_from_file_location(name,p);assert s and s.loader;m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--from-receipt',type=Path,required=True);ap.add_argument('--output',type=Path,required=True);ap.add_argument('--packaged-phase',action='store_true');ap.add_argument('--qa04-bench',action='store_true');a=ap.parse_args()
 prior=json.loads(a.from_receipt.read_text());out=a.output.absolute();assert out.parent==BASE;out.mkdir(mode=0o700,exist_ok=False)
 root=Path(prior['root']);assert root.parent==SCRATCH and root.name.startswith('codex-prod-build-');assert sha(prior['executable'])==prior['executable_sha256']
 assert sha(root/'Cargo.toml')==sha(a.from_receipt.parent/'Cargo.toml') and sha(root/'Cargo.lock')==prior['lock_sha256']
 assert sha(root/'src/main.rs') in {prior['host_sha256'],sha(HERE/'host.rs')}|{sha(p) for p in BASE.glob('build-*/host.rs')}
 old=mod('old',HERE.parent/'b003-rust/run.py');bounded=mod('bounded',HERE/'build.py');env=old.clean_env(OLD);env.update(HOME=str(root/'home'),TMPDIR=str(root/'tmp'),CARGO_NET_OFFLINE='true',CARGO_INCREMENTAL='0')
 if prior['compiled_kind']=='bench':env['VARDO_BENCH_ROOT']=str(SCRATCH)
 shutil.copyfile(HERE/'host.rs',root/'src/main.rs')
 if a.qa04_bench:
  assert prior['compiled_kind']=='bench';src=root/'src/main.rs';text=src.read_text();assert text.count('"gpt-5.5"')==3
  point='    let loaded_config_fingerprint =';assert text.count(point)==1
  # Test observer: metadata only, never raw config/environment or authentication data.
  view='''    #[cfg(not(feature="bench"))] compile_error!("QA04 is bench only");
    emit(json!({"kind":"qa04_config","model":cfg.model,"ephemeral":cfg.ephemeral,"features_disabled":([Feature::ShellTool,Feature::ShellSnapshot,Feature::ShellSnapshotV2,Feature::CodeMode,Feature::CodeModeHost,Feature::CodeModePrewarm,Feature::CodeModeOnly,Feature::CodexHooks,Feature::PluginHooks,Feature::Apps,Feature::Collab,Feature::ImageGeneration,Feature::ToolSuggest,Feature::RecommendedPlugins,Feature::SystemProxyFallback].map(|f| (format!("{:?}",f),!cfg.features.enabled(f)))),"strict_third_party":cfg.features.enabled(Feature::CodeModeOnlyStrictThirdPartyTools),"layers":cfg.config_layer_stack.all_layers_low_to_high().map(|l|json!({"source":format!("{:?}",l.name),"version":l.version,"disabled":l.is_disabled()})).collect::<Vec<_>>(),"projectless":cfg.config_layer_stack.is_projectless(),"ignore_exec_rules":cfg.config_layer_stack.ignore_user_and_project_exec_policy_rules(),"mcp_count":cfg.mcp_servers.get().len(),"provider":cfg.model_provider_id,"bench_base":cfg.model_provider.base_url,"requires_auth":cfg.model_provider.requires_openai_auth,"respect_system_proxy":cfg.respect_system_proxy}))?;
'''
  match_point='   match event {';assert text.count(match_point)==1
  events=('ExecCommandBegin','PatchApplyBegin','McpToolCallBegin','HookStarted','ViewImageToolCall','CollabAgentSpawnBegin','ImageGenerationBegin','WebSearchBegin','DynamicToolCallRequest')
  observe='   if let Some(name)=match &event {'+','.join('EventMsg::'+v+'(_)=>Some("'+v+'")' for v in events)+',_=>None}{emit(json!({"kind":"qa04_event","event":name}))?;}\n'
  text=text.replace(match_point,observe+match_point)
  src.write_text(text.replace('"gpt-5.5"','SUBSCRIPTION_MODEL').replace(point,view+point))
 for name,src in [('host.rs',root/'src/main.rs'),('Cargo.toml',root/'Cargo.toml'),('Cargo.lock',root/'Cargo.lock')]:shutil.copyfile(src,out/name)
 kind=prior['compiled_kind'];binary='vardo-codex-'+kind;prefix=root/('direct-'+out.name);assert not list(root.glob(prefix.name+'*'))
 argv=[str(OLD/'cargo/bin/cargo'),'rustc','--offline','--locked','--bin',binary]+(['--features','bench']if kind=='bench'else[])+['--','-C','strip=symbols','-C','link-arg=-Wl,-no_exported_symbols,-x','-o',str(prefix)]
 def allocated():return bounded.size(OLD/'target')+bounded.size(BASE)+sum(bounded.size(p)for p in SCRATCH.glob('codex-prod-*')if p.is_dir())-8802951168
 samples=[];before=allocated();ceiling=(before+384*1024**2 if a.packaged_phase else 8*1024**3);assert before<=ceiling and shutil.disk_usage(BASE).free>4*1024**3;started=time.monotonic();reason=None
 with (out/'build.log').open('xb') as f:
  child=subprocess.Popen(argv,cwd=root,env=env,stdout=f,stderr=subprocess.STDOUT,start_new_session=True)
  while child.poll() is None:
   count=allocated();samples.append({'seconds':round(time.monotonic()-started,3),'additional_bytes':count})
   if count>ceiling:reason='BUILD_BUDGET'
   if time.monotonic()-started>300:reason='TIMEOUT'
   if reason:os.killpg(child.pid,signal.SIGTERM);child.wait();break
   time.sleep(.5)
 receipt={k:prior[k]for k in ['source_workspace','compiled_kind','external_records_retained','lock_sha256']};receipt.update(root=str(root),previous_receipt=str(a.from_receipt),host_sha256=sha(HERE/'host.rs'),offline=True,budget_bytes=8*1024**3,additional_before_bytes=before,steps=[{'argv':argv,'exit_code':child.returncode,'stop_reason':reason,'seconds':round(time.monotonic()-started,3),'samples':samples}])
 receipt.update(host_sha256=sha(out/'host.rs'),base_host_sha256=sha(HERE/'host.rs'),qa04_bench=a.qa04_bench,budget_bytes=ceiling,phase='separately authorized UI integration: 384 MiB incremental link budget' if a.packaged_phase else 'original standalone')
 if child.returncode==0:
  candidates=[p for p in root.glob(prefix.name+'*')if p.is_file()and p.stat().st_size>1024*1024];assert len(candidates)==1;c=candidates[0]
  signing=subprocess.run(['/usr/bin/codesign','--force','--sign','-','--identifier',binary,str(c)],capture_output=True,text=True);(out/'codesign.log').write_text(signing.stdout+signing.stderr);assert signing.returncode==0
  verify=subprocess.run(['/usr/bin/codesign','--verify','--strict',str(c)],capture_output=True,text=True);assert verify.returncode==0
  data=c.read_bytes();signed_hash=hashlib.sha256(data).hexdigest();assert signed_hash==sha(c);archive=out/(binary+'.gz')
  c.unlink() # Only this invocation's transient signed link output. Its bytes remain in memory.
  with archive.open('xb')as raw:
   with gzip.GzipFile(filename=binary,mode='wb',fileobj=raw,mtime=0,compresslevel=6)as g:g.write(data)
  with gzip.GzipFile(filename=archive,mode='rb') as f:assert hashlib.sha256(f.read(len(data)+1)).hexdigest()==signed_hash
  receipt.update(compressed_executable=str(archive),compressed_sha256=sha(archive),executable_sha256=signed_hash,executable_bytes=len(data),loopback_literal_present=b'http://127.0.0.1:54234/v1'in data,production_auth_home_literal_present=b'/Users/apetrenko/Library/Application Support/VardoAI/CodexSubscription/state'in data,closed_proxy_literal_present=b'http://127.0.0.1:54235'in data,binary_transform={'strip':'RUSTC_-C_strip=symbols','signing':'AD_HOC_OWN_HOST_ONLY','verification_exit_code':verify.returncode},artifact_retention='IMMUTABLE_GZIP; fresh verified materialization per run')
  assert receipt['loopback_literal_present']==(kind=='bench') and not receipt['production_auth_home_literal_present'] and receipt['closed_proxy_literal_present']==(kind=='subscription')
  receipt['peak_after_archive_bytes']=allocated();assert receipt['peak_after_archive_bytes']<=ceiling

 receipt.update(total_additional_bytes=allocated(),disk_after=shutil.disk_usage(BASE)._asdict());(out/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps({k:v for k,v in receipt.items()if k!='steps'},indent=2));assert sha(prior['executable'])==prior['executable_sha256'];raise SystemExit(0 if child.returncode==0 else 2)
if __name__=='__main__':main()
