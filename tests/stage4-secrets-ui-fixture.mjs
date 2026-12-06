import fs from 'node:fs';
import vm from 'node:vm';
// Component DOM, not browser/layout/accessibility evidence. No GUI is launched.
class Node{
 constructor(tag,doc){this.tagName=tag.toUpperCase();this.ownerDocument=doc;this.children=[];this.parentElement=null;this.attributes={};this.dataset={};this.disabled=false;this.value='';this._text=''}
 set textContent(s){this._text=String(s);this.replaceChildren()}
 get textContent(){return this._text+this.children.map(n=>n.textContent).join('')}
 get isConnected(){return this===this.ownerDocument.body||!!this.parentElement?.isConnected}
 append(...nodes){for(const node of nodes){node.parentElement=this;this.children.push(node)}}
 replaceChildren(...nodes){for(const node of this.children)node.parentElement=null;this.children=[];this.append(...nodes)}
 setAttribute(k,v){this.attributes[k]=String(v)}
 getAttribute(k){return this.attributes[k]??null}
 querySelectorAll(selector){const selectors=selector.split(','),match=n=>selectors.some(s=>s===n.tagName.toLowerCase()||(s==='[data-secrets-action]'&&n.dataset.secretsAction)||(s.startsWith('[aria-label=')&&/^\[aria-label="(.+)"\]$/.exec(s)?.[1]===n.attributes['aria-label']));return this.children.flatMap(n=>[...(match(n)?[n]:[]),...n.querySelectorAll(selector)])}
 querySelector(s){return this.querySelectorAll(s)[0]??null}
 focus(){this.ownerDocument.activeElement=this}
}
export function loadUI(){
 const document={};document.createElement=tag=>new Node(tag,document);document.body=new Node('body',document);const window={};
 vm.runInNewContext(fs.readFileSync(new URL('../desktop/stage4-secrets.js',import.meta.url),'utf8'),{window},{filename:'stage4-secrets.js'});
 const container=document.createElement('main');document.body.append(container);return {api:window.Stage4Secrets,container,document};
}
export const settle=async()=>{for(let i=0;i<8;i++)await new Promise(r=>setImmediate(r))};
export const input=(ui,label)=>ui.container.querySelector('[aria-label="'+label+'"]');
export const button=(ui,action)=>ui.container.querySelectorAll('[data-secrets-action]').find(b=>b.dataset.secretsAction===action);
export const click=(ui,action)=>{const b=button(ui,action);if(!b||b.disabled)throw Error('Missing/disabled action '+action);return b.onclick({preventDefault(){}})};
