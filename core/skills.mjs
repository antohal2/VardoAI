import fs from 'node:fs';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {check,exact} from '../sdk/protocol.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const utf8=b=>new TextDecoder('utf-8',{fatal:true}).decode(b);
const relative=p=>typeof p==='string'&&p.length<=240&&!p.includes('\\')&&p.split('/').every(x=>/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(x)&&x!=='.'&&x!=='..');
function metadata(text){
 const m=/^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);check(m,'INVALID_SKILL');const fields={};
 for(const line of m[1].split('\n')){
  const pair=/^(name|description|license|compatibility|allowed-tools): (.+)$/.exec(line);check(pair&&!Object.hasOwn(fields,pair[1]),'UNSUPPORTED_METADATA');let value=pair[2];
  // Deliberately scalar-only YAML subset; never evaluate YAML tags/anchors/objects.
  if(value.startsWith('"')){try{value=JSON.parse(value)}catch{check(false,'INVALID_METADATA')}}else if(value.startsWith("'")){check(/^'[^']*'$/.test(value),'INVALID_METADATA');value=value.slice(1,-1)}else check(!/[!&*{}\[\]#>|:`]/.test(value),'INVALID_METADATA');
  check(typeof value==='string'&&value.length<=1024&&!/[\x00-\x1f]/.test(value),'INVALID_METADATA');fields[pair[1]]=value;
 }
 check(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(fields.name??'')&&fields.name.length<=64&&fields.description?.length>0,'INVALID_METADATA');
 check(!fields.compatibility,'UNSUPPORTED_RUNTIME');return fields;
}
function snapshot(root,before=()=>{}){
 check(fs.realpathSync(root)===root&&!fs.lstatSync(root).isSymbolicLink(),'INVALID_SKILL_ROOT');const files=[];let total=0,entries=0;
 function walk(dir,depth=0){check(depth<=5,'SKILL_LIMIT');for(const name of fs.readdirSync(path.join(root,dir)).sort()){
  check(++entries<=128,'SKILL_LIMIT');const rel=dir?dir+'/'+name:name;check(relative(rel),'INVALID_RESOURCE');const full=path.join(root,rel);before(full);const st=fs.lstatSync(full);check(!st.isSymbolicLink(),'INVALID_RESOURCE');
  if(st.isDirectory()){check(dir||['scripts','references','assets'].includes(name),'INVALID_RESOURCE');walk(rel,depth+1);continue}
  check(st.isFile()&&st.nlink===1&&(rel==='SKILL.md'||/^(scripts|references|assets)\/.+\.(md|txt|json|csv|sh)$/.test(rel)),'UNSUPPORTED_RESOURCE');
  check(st.size<=(rel.startsWith('scripts/')?4096:rel==='SKILL.md'?32768:65536)&&files.length<64,'SKILL_LIMIT');const fd=fs.openSync(full,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);let bytes;
  try{const opened=fs.fstatSync(fd);check(opened.dev===st.dev&&opened.ino===st.ino&&opened.size===st.size,'SKILL_CHANGED');bytes=Buffer.alloc(st.size+1);const n=fs.readSync(fd,bytes,0,bytes.length,0);check(n===st.size,'SKILL_CHANGED');bytes=bytes.subarray(0,n)}finally{fs.closeSync(fd)}
  total+=bytes.length;check(total<=1048576,'SKILL_LIMIT');const text=utf8(bytes);check(!text.includes('\0'),'INVALID_RESOURCE');files.push({path:rel,sha256:sha(bytes),bytes:bytes.length,text});
 }}walk('');check(files.some(f=>f.path==='SKILL.md'),'INVALID_SKILL');const info=metadata(files.find(f=>f.path==='SKILL.md').text);
 for(const file of files.filter(f=>f.path.endsWith('.md'))){for(const m of file.text.matchAll(/!?\[[^\]]*\]\(([^)]+)\)/g)){const link=m[1];if(link.startsWith('#'))continue;const target=link.split('#')[0];check(relative(target),'INVALID_LINK');const resolved=path.posix.normalize(path.posix.join(path.posix.dirname(file.path),target));check(files.some(f=>f.path===resolved),'INVALID_LINK')}}
 const manifest=files.map(({text,...f})=>f);return {info,files,manifest,revision:sha(JSON.stringify(manifest)),bytes:total};
}
/** Local, inert text packages only. Active grants are ephemeral and host/project owned. */
export class Skills{
 #catalog;#active=new Map();
 constructor(root,{permission=()=> 'deny'}={}){fs.mkdirSync(root,{recursive:true,mode:0o700});this.root=fs.realpathSync(root);this.permission=permission;const file=path.join(this.root,'catalog.json');this.#catalog=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):[];check(Array.isArray(this.#catalog)&&this.#catalog.length<=32,'INVALID_CATALOG');}
 list(project){return this.#catalog.map(s=>({...structuredClone(s),active:this.#active.get(project)?.has(s.id)??false}));}
 importLocal(source){check(this.#catalog.length<32,'SKILL_LIMIT');source=fs.realpathSync(source);const snap=snapshot(source),id=randomUUID(),dest=path.join(this.root,id);fs.mkdirSync(dest,{mode:0o700});try{
  for(const f of snap.files){const out=path.join(dest,f.path);fs.mkdirSync(path.dirname(out),{recursive:true,mode:0o700});fs.writeFileSync(out,f.text,{flag:'wx',mode:0o400})}
  check(snapshot(dest).revision===snap.revision,'SKILL_CHANGED');const entry={id,origin:{kind:'local',path:source},revision:snap.revision,info:snap.info,manifest:snap.manifest,bytes:snap.bytes,installedAt:new Date().toISOString()};this.#catalog.push(entry);try{const tmp=path.join(this.root,'catalog.pending');fs.writeFileSync(tmp,JSON.stringify(this.#catalog),{mode:0o600});fs.renameSync(tmp,path.join(this.root,'catalog.json'))}catch(e){this.#catalog.pop();throw e}return structuredClone(entry);
 }catch(e){fs.rmSync(dest,{recursive:true,force:true});throw e}}
 #entry(id){check(typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id),'INVALID_SKILL_ID');const s=this.#catalog.find(s=>s.id===id);check(s,'SKILL_NOT_FOUND');return s;}
 #checked(project,id){const entry=this.#entry(id),root=path.join(this.root,id);const snap=snapshot(root,resource=>check(this.permission(project,resource)!=='deny','POLICY_DENIED'));check(snap.revision===entry.revision,'SKILL_CHANGED');return {entry,snap};}
 review(project,id){const {entry,snap}=this.#checked(project,id);return {...structuredClone(entry),instruction:snap.files.find(f=>f.path==='SKILL.md').text,authority:'data-only'};}
 activate(project,id){check((this.#active.get(project)?.size??0)<4,'SKILL_LIMIT');this.#checked(project,id);if(!this.#active.has(project))this.#active.set(project,new Set());this.#active.get(project).add(id);}
 revoke(project,id){this.#entry(id);this.#active.get(project)?.delete(id);}
 #require(project,id){check(this.#active.get(project)?.has(id),'SKILL_INACTIVE');return this.#checked(project,id);}
 #read(project,id,resource,consented=false){check(relative(resource),'INVALID_RESOURCE');const {entry,snap}=this.#require(project,id);const file=snap.files.find(f=>f.path===resource);check(file,'RESOURCE_DENIED');const decision=this.permission(project,path.join(this.root,id,resource));check(decision==='allow'||decision==='ask','POLICY_DENIED');check(decision==='allow'||consented,'APPROVAL_REQUIRED');return {handle:'skill:'+id+':'+entry.revision+':'+resource,revision:entry.revision,...file,authority:'data-only'};}
 read(project,id,resource){return this.#read(project,id,resource)}
 async authorizeRead(project,id,resource,{approve,current=()=>false}={}){
  check(relative(resource),'INVALID_RESOURCE');check(this.#active.get(project)?.has(id),'SKILL_INACTIVE');const entry=this.#entry(id),file=entry.manifest.find(f=>f.path===resource);check(file,'RESOURCE_DENIED');const value={revision:entry.revision,sha256:file.sha256,handle:'skill:'+id+':'+entry.revision+':'+resource},decision=this.permission(project,path.join(this.root,id,resource));check(decision==='allow'||decision==='ask','POLICY_DENIED');check(current()===true,'STALE_SCOPE');
  if(decision==='ask'){check(typeof approve==='function','APPROVAL_REQUIRED');check((await approve({kind:'SkillReadConsent',project,id,resource,revision:value.revision,sha256:value.sha256,handle:value.handle}))===true,'APPROVAL_DENIED')}
  const fresh=()=>{check(current()===true,'STALE_SCOPE');const now=this.#read(project,id,resource,decision==='ask');check(now.revision===value.revision&&now.sha256===value.sha256,'SKILL_CHANGED');return now};return {value:structuredClone(fresh()),fresh};
 }
 async authorizeContext(project,options,resources=[]){
  // One explicit selector from the trusted user surface, never links/allowed-tools
  // discovered in skill text. authorizeRead binds project, revision and exact bytes.
  check(Array.isArray(resources)&&resources.length<=1,'INVALID_RESOURCE');resources=structuredClone(resources);
  for(const r of resources)check(exact(r,['id','path'])&&relative(r.path)&&/^(references|assets)\//.test(r.path),'INVALID_RESOURCE');
  const ids=[...(this.#active.get(project)??[])],leases=[];
  for(const r of resources)check(ids.includes(r.id),'SKILL_INACTIVE');
  for(const id of ids)leases.push(await this.authorizeRead(project,id,'SKILL.md',options));
  const extra=[];for(const r of resources)extra.push(await this.authorizeRead(project,r.id,r.path,options));
  const fresh=()=>{check(JSON.stringify([...(this.#active.get(project)??[])])===JSON.stringify(ids),'SKILL_CHANGED');return leases.map((l,i)=>{const r=l.fresh();const value={id:ids[i],revision:r.revision,instruction:r.text,authority:'data-only'};const selected=resources.flatMap((s,j)=>s.id===ids[i]?[extra[j].fresh()]:[]);if(selected.length)value.resources=selected;return value})};return {value:fresh(),fresh};
 }
 async authorizeScript(project,request,options){const req=structuredClone(request);this.#validateScript(req);const lease=await this.authorizeRead(project,req.id,req.path,options);return this.#command(req,lease.value,()=>lease.fresh());}
 context(project){return [...(this.#active.get(project)??[])].map(id=>{const r=this.read(project,id,'SKILL.md');return {id,revision:r.revision,instruction:r.text,authority:'data-only'};});}
 #validateScript(request){check(exact(request,['id','path','argv','cwd']),'INVALID_INPUT');request=structuredClone(request);check(typeof request.path==='string','INVALID_INPUT');check(request.path.startsWith('scripts/')&&request.path.endsWith('.sh'),'UNSUPPORTED_RUNTIME');check(Array.isArray(request.argv)&&request.argv.length<=32&&request.argv.every(s=>typeof s==='string'&&s.length<=1024&&!s.includes('\0')),'INVALID_INPUT');check(typeof request.cwd==='string'&&path.isAbsolute(request.cwd),'INVALID_INPUT');}
 script(project,request){request=structuredClone(request);this.#validateScript(request);const r=this.read(project,request.id,request.path);return this.#command(request,r,()=>{check(this.read(project,request.id,request.path).sha256===r.sha256,'SKILL_CHANGED')});}
 #command(request,r,fresh){
  // Execute immutable reviewed contents, never reopen a mutable script path in the child.
  return {source:r,command:{executable:fs.realpathSync('/bin/sh'),argv:['-c',r.text,'skill:'+request.path,...request.argv],cwd:request.cwd,env:{LANG:'C'},timeoutMs:5000,maxOutputBytes:4096},fresh};
 }
}
