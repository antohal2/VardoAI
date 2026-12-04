import test from 'node:test';import assert from 'node:assert/strict';import {verifyCase} from './b038-focus-return-verify.mjs';
// Deliberately synthetic verifier unit fixture, not packaged acceptance evidence.
const fixture=()=>{
 const s={folder:'p',dialogState:{activeDialogId:'d'},draft:{prompt:'MARK'},runs:[{id:'r'}]};
 return {id:'main-same',action:'same',kind:'main',project:'p',marker:'MARK',sent:true,initial:{dialogState:{activeDialogId:'d'}},
 open:{native:{appActive:true,keyWindow:{class:'_NSAlertPanel',key:true,sheetParent:4,buttons:[{tag:0,keyEquivalent:'\r'},{tag:2,keyEquivalent:'\x1b'}]}},windows:[{id:1,nativeNumber:4,url:'file:///app/index.html',visible:true}]},
 during:{active:{tag:'BODY',id:''},sendDisabled:true,trace:[{type:'pointerdown',id:'send'},{type:'focusin',id:'send'},{type:'focusout',id:'send',tag:'BODY'}]},
 settled:{active:{tag:'TEXTAREA',id:'prompt'},trace:[{type:'terminal-card',at:10},{type:'focusin',id:'prompt',at:11}]},settledNative:{native:{appActive:true},windows:[{id:1,focused:true,visible:true}]},
 afterTyping:{prompt:'MARK'},stateBeforeTyping:structuredClone(s),stateAfterTyping:structuredClone(s),independentState:structuredClone(s),policyBefore:{},policyAfter:{},runs:[{id:'r',status:'Отклонено',folder:'p'}],
 events:[{type:'denied'},{type:'v1:Receipt',detail:JSON.stringify({runId:'r',projectId:'p',outcome:'prepared'})},{type:'v1:Receipt',detail:JSON.stringify({runId:'r',projectId:'p',outcome:'cancelled_before_dispatch'})}],
 probe:{boxes:[{at:1,atReturn:2,message:'Прочитать файл для AI?',buttons:['Отклонить','Разрешить один раз','Отмена'],defaultId:0,cancelId:2,response:0,parent:1}],opens:[],helpers:[],fetch:[],ipc:[{channel:'v:claimComposerReturn',result:true}]}};
};
test('focus verifier accepts only a complete explicitly synthetic component fixture',()=>assert.equal(verifyCase(fixture(),true).markerPresent,true));
const mutations={
 'native allow':c=>c.probe.boxes[0].response=1,
 'wrong native parent':c=>c.open.native.keyWindow.sheetParent=7,
 'wrong window':c=>c.open.windows[0].url+='#panel',
 'app inactive':c=>c.settledNative.native.appActive=false,
 'hidden owner':c=>c.settledNative.windows[0].visible=false,
 'body focus':c=>c.settled.active={tag:'BODY',id:''},
 'marker missing':c=>c.afterTyping.prompt='',
 'wrong dialog':c=>c.independentState.dialogState.activeDialogId='foreign',
 'new Run from typing':c=>c.runs.push({id:'extra'}),
 'protected open':c=>c.probe.opens.push({}),
 'helper dispatch':c=>c.probe.helpers.push({}),
 'provider POST':c=>c.probe.fetch.push({method:'POST'}),
 'approved once':c=>c.events.push({type:'approved_once'}),
 'focus before card':c=>c.settled.trace[1].at=5,
 'duplicate completion focus':c=>c.probe.ipc.push({channel:'v:claimComposerReturn',result:true}),
 'dispatched receipt':c=>c.events[2].detail=JSON.stringify({runId:'r',projectId:'p',outcome:'dispatched'})
};
for(const [name,mutate] of Object.entries(mutations))test('focus verifier rejects '+name,()=>{const c=fixture();mutate(c);assert.throws(()=>verifyCase(c,true))});
