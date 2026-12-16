import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {rangeReadback,wheelToTail,paletteActive} from './b057-layout-observer.mjs';

// Synthetic headless observer controls, never packaged/physical acceptance.
test('B057 Range evidence rejects missing, parent-clipped and clamped tails',{skip:process.env.VARDO_MATRIX_CHROME},async t=>{
  const scratch=path.join(process.env.HOME,'.hermes/cache/scratch');
  const profile=await fs.mkdtemp(path.join(scratch,'b057-range-control-'));
  const browser=await chromium.launchPersistentContext(profile,{channel:'chrome',headless:true,chromiumSandbox:true,viewport:{width:480,height:304}});
  t.after(async()=>{await browser.close();await fs.rm(profile,{recursive:true,force:true});});const page=await browser.newPage();
  const text='Ожидаемое полное существенное значение '.repeat(5)+'КОНЕЦ ПУТИ';
  await page.setContent('<style>body{margin:0}#parent{width:200px;height:50px;overflow:hidden}p{margin:0;font:16px/24px sans-serif}</style><div id="parent"><p id="value"></p></div>');
  await page.locator('#value').evaluate((e,text)=>e.textContent=text,text);
  await t.test('parent clips tail despite element scrollWidth matching clientWidth',async()=>{const r=await rangeReadback(page,'#value',text,'КОНЕЦ ПУТИ');assert.ok(r.expectedPresent&&r.tailFound);assert.equal(r.fullyVisible,false);assert.equal(r.hit,false);});
  await t.test('text truncated before insertion is not complete',async()=>{await page.locator('#value').evaluate(e=>e.textContent=e.textContent.replace('КОНЕЦ ПУТИ','…'));const r=await rangeReadback(page,'#value',text,'КОНЕЦ ПУТИ');assert.equal(r.expectedPresent,false);assert.equal(r.tailFound,false);});
  await t.test('line-clamp is not readable text merely because DOM contains it',async()=>{await page.locator('#parent').evaluate(e=>e.style.height='auto');await page.locator('#value').evaluate((e,text)=>{e.textContent=text;e.style.cssText='display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden'},text);const r=await rangeReadback(page,'#value',text,'КОНЕЦ ПУТИ');assert.ok(r.expectedPresent&&r.tailFound);assert.equal(r.fullyVisible&&r.hit,false);});
  await t.test('normal wheel reaches exact tail inside a scroll container',async()=>{await page.locator('#value').evaluate(e=>e.style.cssText='');await page.locator('#parent').evaluate(e=>e.style.cssText='height:140px;overflow:auto');const r=await wheelToTail(page,'#value',text,'КОНЕЦ ПУТИ');assert.ok(r.steps.length>1);assert.ok(r.final.expectedPresent&&r.final.fullyVisible&&r.final.hit,JSON.stringify(r.final));});
  await t.test('active palette option must be in visible list viewport',async()=>{await page.setContent('<input id="shellSearch" aria-activedescendant="option"><div id="shellSearchResults" style="height:40px;overflow:hidden"><div style="height:100px"></div><div id="option" aria-selected="true"><strong>Полное имя</strong><span>Задача</span></div></div>');const r=await paletteActive(page);assert.equal(r.visible,false);assert.equal(r.fullyVisible,false);});
});
