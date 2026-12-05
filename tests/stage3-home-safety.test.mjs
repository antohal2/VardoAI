import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fixture, populatedState} from './stage3-home-fixture.mjs';

test('lost Core never presents retained permission/memory/extension details as current',async()=>{
  const state=populatedState();state.modules=[{id:'RETAINED MODULE',state:'ready'}];state.memoryStatus={mode:'automatic',scope:'RETAINED SCOPE'};
  const ui=fixture({snapshot:state});await ui.home.refresh();ui.home.openWizard();await ui.click('mode-expanded');
  ui.setRead(async()=>{throw Error('offline');});await ui.home.refresh();
  for(let i=0;i<5;i++)await ui.click('next');
  assert.match(ui.text(),/Список расширений недоступен/);assert.doesNotMatch(ui.text(),/RETAINED MODULE/);
  await ui.click('back');assert.doesNotMatch(ui.text(),/RETAINED SCOPE|Режим памяти: Автоматически/);
  await ui.click('back');assert.doesNotMatch(ui.text(),/Есть явно разрешённые папки|Режим правил: По правилам/);
});
test('task card cannot cross project or rebind after a fresh snapshot removes it',async()=>{
  for(const changed of ['project','deleted']){
    const state=populatedState();state.tasks=[{id:'task-A',projectId:state.folder,title:'Fixture Task'}];
    const ui=fixture({snapshot:state});await ui.home.refresh();ui.key('template').value='full';ui.key('template').onchange();
    const next=structuredClone(state);if(changed==='project')next.folder='/synthetic/B';else next.tasks=[];
    ui.setState(next);await ui.click('task-task-A');assert.equal(ui.calls.length,0);
    assert.match(ui.text(),/Задача недоступна|Контекст проекта изменился/);
  }
});
test('briefing requires exact project scope and preserves actual stale timestamp',async()=>{
  const state=populatedState();state.briefing={projectId:'/synthetic/B',text:'FOREIGN BRIEFING',updatedAt:'2026-12-05T00:00:00Z',stale:true};
  const ui=fixture({snapshot:state});await ui.home.refresh();ui.key('template').value='full';ui.key('template').onchange();assert.doesNotMatch(ui.text(),/FOREIGN BRIEFING/);
  state.briefing.projectId=state.folder;ui.home.render(state);assert.match(ui.text(),/Устаревший брифинг · 2026-12-05T00:00:00Z/);
});
test('saved layouts are isolated by injected renderer profile storage',async()=>{
  const a=fixture({profileReady:true}),b=fixture({profileReady:true});await a.home.refresh();await b.home.refresh();
  a.key('template').value='full';a.key('template').onchange();await a.click('hide-requests');
  assert.equal(b.key('template').value,'minimal');assert.ok(b.mount.querySelector('[data-widget="requests"]'));
});
test('CSS is locally scoped and supplies reduced-motion and narrow-window rules',()=>{
  const css=fs.readFileSync(new URL('../desktop/stage3-home.css',import.meta.url),'utf8');
  assert.match(css,/prefers-reduced-motion:reduce/);assert.match(css,/@media \(max-width:650px\)/);
  assert.doesNotMatch(css,/(?:^|\n)(?:body|:root|button|input|textarea|select)[{\s]/);
});
test('explicit theme text and control/focus boundaries meet numeric contrast thresholds',()=>{
  const css=fs.readFileSync(new URL('../desktop/stage3-home.css',import.meta.url),'utf8');
  const luminance=hex=>{const values=hex.match(/../g).map(part=>parseInt(part,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return values[0]*.2126+values[1]*.7152+values[2]*.0722;};
  const contrast=(a,b)=>{const [low,high]=[luminance(a),luminance(b)].sort((x,y)=>x-y);return (high+.05)/(low+.05);};
  for(const theme of ['light','dark']){
    const block=css.match(new RegExp('\\.stage3-home\\[data-theme="'+theme+'"\\] \\{([^}]+)\\}'))[1];
    const colors=Object.fromEntries([...block.matchAll(/--s3-([a-z-]+):#([0-9a-f]{3,6})/g)].map(match=>[match[1],match[2].length===3?[...match[2]].map(c=>c+c).join(''):match[2]]));
    for(const bg of ['bg','surface','sub']){
      for(const fg of ['text','muted'])assert.ok(contrast(colors[fg],colors[bg])>=4.5,theme+' '+fg+' / '+bg);
      for(const fg of ['line','focus'])assert.ok(contrast(colors[fg],colors[bg])>=3,theme+' '+fg+' / '+bg);
    }
    assert.ok(contrast(colors['accent-text'],colors.selection)>=4.5,theme+' selected text');
  }
});
