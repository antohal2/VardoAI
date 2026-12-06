// Read-only geometry evidence. Check horizontal clipping at every ancestor,
// including glyph Ranges, rather than a single focused button/document width.
export function measureEventForm(){
 const form=document.querySelector('[data-event-key="save"]')?.closest('section');
 if(!form?.isConnected||form.clientWidth<=0)throw Error('Missing measurable event form');
 const violations=[],elements=[],texts=[];
 const clip=e=>{let left=0,right=innerWidth;for(let p=e.parentElement;p;p=p.parentElement){const s=getComputedStyle(p),r=p.getBoundingClientRect();if(s.overflowX!=='visible'){left=Math.max(left,r.left+p.clientLeft);right=Math.min(right,r.left+p.clientLeft+p.clientWidth)}}return {left,right}};
 for(const e of [form,...form.querySelectorAll('*')]){if(e.matches('option')||!e.getClientRects().length)continue;const r=e.getBoundingClientRect(),c=clip(e),v={tag:e.tagName,key:e.dataset.eventKey??null,rect:r.toJSON(),clip:c,client:e.clientWidth,scroll:e.scrollWidth};elements.push(v);if(r.left<c.left-1||r.right>c.right+1||e.scrollWidth>e.clientWidth+1)violations.push({kind:'element',...v});}
 const walker=document.createTreeWalker(form,NodeFilter.SHOW_TEXT);let n;
 // pre-wrap may hang trailing whitespace beyond the line; inspect every visible glyph.
 while(n=walker.nextNode()){const e=n.parentElement;if(e.closest('select,option')||!e.getClientRects().length)continue;const c=clip(e),er=e.getBoundingClientRect();if(getComputedStyle(e).overflowX!=='visible'){c.left=Math.max(c.left,er.left+e.clientLeft);c.right=Math.min(c.right,er.left+e.clientLeft+e.clientWidth)}let chars=0,left=Infinity,right=-Infinity;for(let i=0;i<n.length;){const length=String.fromCodePoint(n.textContent.codePointAt(i)).length,r=document.createRange();r.setStart(n,i);r.setEnd(n,i+length);for(const b of r.getClientRects()){if(!b.width||!b.height||!n.textContent.slice(i,i+length).trim())continue;chars++;left=Math.min(left,b.left);right=Math.max(right,b.right);if(b.left<c.left-1||b.right>c.right+1)violations.push({kind:'text',tag:e.tagName,offset:i,char:n.textContent.slice(i,i+length),rect:b.toJSON(),clip:c})}i+=length}if(chars)texts.push({tag:e.tagName,text:n.textContent,chars,left,right,clip:c});}
 return {viewport:{width:innerWidth,height:innerHeight},form:form.getBoundingClientRect().toJSON(),elements,texts,violations};
}
