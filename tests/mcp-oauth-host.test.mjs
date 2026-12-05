import test from 'node:test';
import assert from 'node:assert/strict';
import {attachMCPAuth} from '../desktop/mcp-auth.mjs';
const config={transport:'http',url:'https://127.0.0.1:4443/mcp',protocolVersion:'2025-11-25',auth:{type:'oauth',credentialRef:'pending',issuer:'https://127.0.0.1:4443',clientId:'vardo-synthetic',scope:'echo'}};
test('host OAuth has exact sender-bound request, native consent, scheduler cancellation, stale protection, metadata-only journal',async()=>{
 let consent=0,epoch=1,selectedProject='/synthetic',authorizations=0,started=0,active,mutate=false;const handlers={},events=[];
 const scheduler={project:()=>selectedProject,activate:r=>active=r,start:async()=>started++,finish:()=>{},current:()=>active};
 attachMCPAuth({bind:(k,f)=>handlers[k]=f,scheduler,store:{state:()=>({folder:selectedProject}),epochs:()=>({contextEpoch:epoch}),record:(...a)=>events.push(a),update:()=>{}},credentials:{},oauth:{authorize:async(p,c,o)=>{authorizations++;assert.equal(o.signal,active.ac.signal);assert.equal(o.current(),true);if(mutate)epoch++;assert.equal(o.current(),!mutate);return {...c,auth:{...c.auth,credentialRef:'opaque-oauth-ref'}}},revoke:async()=>({local:'revoked',remote:'confirmed'}),has:()=>true},mcp:{revokeCredential:()=>{}},selected:p=>assert.equal(p,selectedProject),approval:async()=>({response:consent}),beginRun:()=> 'synthetic-oauth-run',refresh:()=>{}});
 assert.equal(typeof handlers.mcpOAuthAuthorize,'function','missing host OAuth handler');
 assert.equal((await handlers.mcpOAuthAuthorize(null,config)).code,'APPROVAL_DENIED');assert.equal(authorizations,0);
 consent=1;for(const c of [{...config,approved:true},{...config,projectId:'/other'},{...config,ca:'renderer-ca'}])assert.equal((await handlers.mcpOAuthAuthorize(null,c)).ok,false);
 assert.equal((await handlers.mcpOAuthAuthorize(null,config,'extra')).code,'INVALID_INPUT');
 const result=await handlers.mcpOAuthAuthorize(null,config);assert.equal(result.ok,true);assert.equal(started,2);assert.equal(authorizations,1);assert.equal(events.some(e=>e[1]==='mcp:OAuthCredential'),true);
 mutate=true;assert.equal((await handlers.mcpOAuthAuthorize(null,config)).code,'STALE_SCOPE');
});
