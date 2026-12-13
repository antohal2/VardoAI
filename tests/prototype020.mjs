import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const browser=await chromium.launch({channel:'chrome'});
try{
 const page=await browser.newPage();
 await page.route('http://localhost/**',route=>{
  const name=new URL(route.request().url()).pathname.slice(1);
  return ['surface020.mjs','navigation020.mjs'].includes(name)?route.fulfill({contentType:'text/javascript',body:fs.readFileSync('desktop/'+name)}):route.fulfill({contentType:'text/html',body:'<!doctype html><body>'});
 });
 await page.goto('http://localhost/');
 await page.evaluate(async()=>{
  const {surface,button}=await import('/surface020.mjs'),nav=(await import('/navigation020.mjs')).navigation();
  const {root,side,stream,input,composer}=surface();document.body.append(root);composer.append(input);
  function draw(){stream.textContent=nav.current.screen;for(const b of side.children)b.setAttribute('aria-current',String(b.textContent===nav.current.screen))}
  for(const name of ['chat','project','overview','settings'])side.append(button(name,()=>{if(name==='chat')nav.resume();else nav.open(name);draw()}));draw();
 });
 await page.fill('textarea','Черновик 📝');
 for(const name of ['project','overview','settings'])for(const target of [name,'chat']){
  await page.getByText(target,{exact:true}).filter({visible:true}).first().click();
  assert.equal(await page.locator('[aria-current=true]').allTextContents().then(x=>x.join()),target);
  assert.equal(await page.inputValue('textarea'),'Черновик 📝');
 }
}finally{await browser.close()}
