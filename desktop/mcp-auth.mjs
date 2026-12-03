// Sender-gated host provisioning. Native picker only; no renderer plaintext API.
import fs from 'node:fs';
import {validateMCPConnection} from '../core/mcp.mjs';
const fail=code=>Object.assign(Error(code),{code});
export function attachMCPAuth({bind,scheduler,store,credentials,mcp,selected,dialog,approval,main,refresh}){
 bind('mcpCredentialImport',async(_,...args)=>{
  let ref,project;
  try{
   if(args.length!==1)throw fail('INVALID_INPUT');const config=validateMCPConnection(args[0]);if(config.auth?.type!=='bearer')throw fail('INVALID_CONNECTION');
   project=scheduler.project();selected(project);const epochs=JSON.stringify(store.epochs(project));
   const fresh=()=>{selected(project);if(store.state().folder!==project||JSON.stringify(store.epochs(project))!==epochs)throw fail('STALE_SCOPE')};
   const consent=await approval(main,{type:'warning',title:'MCP · импорт Bearer',message:'Импортировать credential для точного loopback endpoint?',detail:JSON.stringify({project,url:config.url,protocolVersion:config.protocolVersion,authentication:'bearer',allowInsecureLoopback:true},null,2)+'\n\nТолько отдельный приватный файл (0600) с токеном; не JSON/URL/argv/env. Значение не показывается. Файл остаётся на диске: удалите его отдельно после импорта. Хранение внутри host — OS-backed ciphertext только до выхода; импорт не даёт доверия соединению или права вызова. Plaintext HTTP разрешается только на этом numeric loopback endpoint.',buttons:['Отмена','Выбрать приватный файл'],defaultId:0,cancelId:0});fresh();if(consent.response!==1)return {ok:false,code:'APPROVAL_DENIED'};
   const choice=await dialog.showOpenDialog(main,{title:'MCP · приватный Bearer файл',properties:['openFile']});fresh();if(choice.canceled)return {ok:false,code:'CANCELLED'};if(choice.filePaths.length!==1)throw fail('MCP_INVALID_CREDENTIAL_FILE');
   let fd,buffer;try{
    fd=fs.openSync(choice.filePaths[0],fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);const stat=fs.fstatSync(fd);
    if(!stat.isFile()||stat.uid!==process.getuid()||(stat.mode&0o077)!==0||stat.size<16||stat.size>4096)throw fail('MCP_INVALID_CREDENTIAL_FILE');
    buffer=Buffer.alloc(4097);const bytes=fs.readSync(fd,buffer,0,buffer.length,0);if(bytes<16||bytes>4096)throw fail('MCP_INVALID_CREDENTIAL_FILE');
    ref=await credentials.importToken(project,config,buffer.subarray(0,bytes).toString('utf8'));fresh();
   }finally{if(fd!==undefined)fs.closeSync(fd);buffer?.fill(0)}
   return {ok:true,configuration:{...config,auth:{type:'bearer',credentialRef:ref}}};
  }catch(e){if(ref)credentials.revoke(project,ref);return {ok:false,code:e.code?.startsWith('MCP_')||['INVALID_INPUT','INVALID_CONNECTION','INVALID_ENDPOINT','UNSUPPORTED_PROTOCOL','STALE_SCOPE'].includes(e.code)?e.code:'MCP_CREDENTIAL_IMPORT_FAILED'}}
 });
 bind('mcpCredentialRevoke',(_,...args)=>{if(args.length!==1||typeof args[0]!=='string')throw fail('INVALID_INPUT');const project=scheduler.project();selected(project);credentials.revoke(project,args[0]);mcp.revokeCredential(project,args[0]);refresh();return {ok:true}});
}
