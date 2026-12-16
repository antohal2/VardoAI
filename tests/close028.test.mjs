import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {readFileSync} from 'node:fs';
import {EventEmitter} from 'node:events';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {sendPlanProjection} from '../desktop/personal-codex.mjs';
test('B152 Chrome closes only top modal in plan and settings, restores focus and preserves drafts',{skip:process.env.VARDO_MATRIX_CHROME},async t=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true});t.after(()=>browser.close());
 for(const settings of [false,true]){
  const page=await browser.newPage();let requests=0;page.on('request',()=>requests++);
  await page.setContent('<button id="openPlan">open</button><dialog id="child"><input></dialog><dialog id="steps026"><textarea>draft</textarea><button id="more">more</button></dialog>');
  await page.evaluate(settings=>{window[settings?'preferences':'vardo']={onClose:fn=>window.cmdW=fn}},settings);
  await page.addScriptTag({path:'desktop/close028.js'});
  await page.evaluate(()=>{openPlan.focus();steps026.showModal();more.focus();child.showModal();window.cmdW()});
  assert.deepEqual(await page.evaluate(()=>[child.open,steps026.open,document.activeElement.id]),[false,true,'more']);
  await page.evaluate(()=>{child.showModal();window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',repeat:true,cancelable:true}))});
  assert.equal(await page.locator('dialog[open]').count(),2);await page.keyboard.press('Escape');
  assert.equal(await page.locator('dialog[open]').count(),1);assert.equal(await page.locator('textarea').inputValue(),'draft');
  await page.evaluate(()=>window.cmdW());assert.equal(await page.evaluate(()=>document.activeElement.id),'openPlan');assert.equal(requests,0);await page.close();
 }
});
test('B152 cloud Command-W and Escape refuse projection without sending or closing parent',async()=>{
 const require=createRequire(import.meta.url);
 for(const key of [{meta:true,code:'KeyW'},{key:'Escape'}]){
  let child,sends=0,focus=0;
  class BrowserWindow extends EventEmitter{
   constructor(){super();child=this;this.webContents=Object.assign(new EventEmitter(),{setWindowOpenHandler(){}})}
   loadFile(){return new Promise(()=>{})}isDestroyed(){return !!this.dead}destroy(){this.dead=true;this.emit('closed')}
  }
  const parent=Object.assign(new EventEmitter(),{isDestroyed:()=>false,getBounds:()=>({}),focus:()=>focus++});
  const module={exports:{}},electron={BrowserWindow,screen:{getDisplayMatching:()=>({workAreaSize:{width:800,height:600}})}};
  vm.runInNewContext(readFileSync('desktop/native-review.cjs','utf8'),{module,require:key=>key==='electron'?electron:require(key),__dirname:'desktop'});
  const {inspectText,present}=module.exports;
  const pending=sendPlanProjection({messages:[{role:'user',content:'synthetic'}],fresh(){},send:()=>sends++,confirm:async(_,detail)=>{
   const answer=await present({buttons:['Нет','Да'],defaultId:0,cancelId:0,cloud:{},detail},assert.fail,(text,signal,c)=>inspectText(parent,text,signal,c));return answer.response===1;
  }});
  const press=extra=>child.webContents.emit('before-input-event',{preventDefault(){}},{type:'keyDown',...key,...extra});
  press({isAutoRepeat:true});assert.ok(!child.dead);press({});assert.ok(child.dead);
  await assert.rejects(pending,{code:'STEP_DECLINED'});assert.equal(sends,0);assert.equal(focus,1);
 }
});
