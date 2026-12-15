import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const window={};
runInNewContext(readFileSync(new URL('../desktop/answers025.js',import.meta.url),'utf8'),{window});
const {format,track}=window.vardoAnswers025;

function node(localName){
 return {localName,children:[],classList:{add(){}},ownerDocument:{createElement:node,createDocumentFragment:()=>node('fragment')},
  append(...items){this.children.push(...items)},
  replaceChildren(fragment){this.children=fragment.children}};
}
test('reply formatting creates only inert elements and preserves literal code',()=>{
 const root=node('div');
 format(root,'## Итог\n- **12 300**\n- `x*y`\n```html\n<img src=x>**a**\n```\n<script>alert(1)</script>');
 const [title,list,block,line]=root.children;
 assert.equal(title.localName,'h4');
 assert.equal(list.children[0].children[1].localName,'strong');
 assert.equal(list.children[1].children[1].textContent,'x*y');
 assert.equal(block.children[0].textContent,'<img src=x>**a**');
 assert.deepEqual(line.children,['<script>alert(1)</script>']);
});
test('unfinished fences and pathological messages retain original text',()=>{
 for(const text of ['```md\n**x**','*a* '.repeat(10000),'plain']){
  const root=node('div');root.append(text);format(root,text);assert.deepEqual(root.children,[text]);
 }
});
test('jump tracks only new replies in the same project dialog and clears on scroll and navigation',()=>{
 const thread=Object.assign(node('section'),{scrollTop:0,scrollHeight:900,clientHeight:250,after(x){this.jump=x},addEventListener(k,f){this[k]=f},focus(){}});
 const update=(key,id,follow=false)=>track(thread,key,id,follow);
 update('a',null);assert(thread.jump.hidden);
 update('a','1');assert(!thread.jump.hidden);assert.equal(thread.scrollTop,0);
 thread.jump.onclick();assert.equal(thread.scrollTop,900);assert(thread.jump.hidden);
 thread.scrollTop=0;update('a','1');assert(thread.jump.hidden);
 update('a','2');assert(!thread.jump.hidden);update('b','3');assert(thread.jump.hidden);
 update('b','4',true);assert(thread.jump.hidden);update('b','5');assert(!thread.jump.hidden);
 thread.scrollTop=650;thread.scroll();assert(thread.jump.hidden);
 update(null,null);assert(thread.jump.hidden);
});
test('jump survives transient hidden layout, click targets the start of a long reply',()=>{
 const thread=Object.assign(node('section'),{scrollTop:0,scrollHeight:900,clientHeight:250,after(x){this.jump=x},addEventListener(k,f){this[k]=f},focus(){}});
 track(thread,'a','1',false);
 thread.clientHeight=0;track(thread,'a','2',true);thread.scroll();
 thread.clientHeight=250;track(thread,'a','2',false);assert(!thread.jump.hidden);
 track(thread,'a',null,false);track(thread,'a','2',false);assert(!thread.jump.hidden);
 let target;
 thread.querySelectorAll=()=>[{dataset:{runId:'2'},querySelector:()=>({offsetHeight:650,scrollIntoView:o=>target=o.block})}];
 thread.jump.onclick();assert.equal(target,'start');assert(thread.jump.hidden);
 track(thread,'a','2',false);assert(thread.jump.hidden);
});
test('jump reappears when the reader scrolls above an already rendered answer',()=>{
 const thread=Object.assign(node('section'),{scrollTop:650,scrollHeight:900,clientHeight:250,after(x){this.jump=x},addEventListener(k,f){this[k]=f},focus(){},
  getBoundingClientRect:()=>({bottom:250}),querySelectorAll:()=>[{dataset:{runId:'late'},querySelector:()=>({getBoundingClientRect:()=>({top:780-thread.scrollTop})})}]});
 track(thread,'a','late',true);assert(thread.jump.hidden);
 thread.scrollTop=0;thread.scroll();assert(!thread.jump.hidden);
 track(thread,'a','late',false);assert(!thread.jump.hidden);
 thread.jump.onclick();assert(thread.jump.hidden);
 track(thread,null,null,false);thread.scrollTop=0;thread.scroll();assert(thread.jump.hidden);
});
test('a partially visible long reply can be followed to its end without changing scroll on render',()=>{
 const t=Object.assign(node('section'),{scrollTop:300,scrollHeight:1000,clientHeight:250,after(x){this.jump=x},addEventListener(k,f){this[k]=f},focus(){},
  getBoundingClientRect:()=>({top:0,bottom:250}),querySelectorAll:()=>[{dataset:{runId:'long'},querySelector:()=>({offsetHeight:700,getBoundingClientRect:()=>({top:200-t.scrollTop,bottom:900-t.scrollTop})})}]});
 track(t,'a','long',false);assert(!t.jump.hidden);assert.equal(t.scrollTop,300);
 t.jump.onclick();assert.equal(t.scrollTop,1000);t.scroll();assert(t.jump.hidden);
 t.scrollTop=500;t.scroll();assert(!t.jump.hidden);
});
