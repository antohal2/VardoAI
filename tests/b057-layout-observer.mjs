// Read-only geometry plus normal wheel input. No CSS/DOM layout mutations.
export async function rangeReadback(page,selector,expected,tail){
  return page.locator(selector).first().evaluate((el,{expected,tail})=>{
    if(!el.isConnected||!el.getClientRects().length)return {transient:true};
    const text=el.textContent,walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let node,found;
    while((node=walker.nextNode())){const offset=node.textContent.lastIndexOf(tail);if(offset>=0)found={node,offset};}
    if(!found)return {text,expectedPresent:text.includes(expected),tail,tailFound:false};
    const range=document.createRange();range.setStart(found.node,found.offset);range.setEnd(found.node,found.offset+tail.length);
    const rects=[...range.getClientRects()].filter(r=>r.width>0&&r.height>0).map(r=>r.toJSON());
    let clip={left:0,top:0,right:innerWidth,bottom:innerHeight};const ancestors=[];
    for(let p=found.node.parentElement;p;p=p.parentElement){const r=p.getBoundingClientRect(),s=getComputedStyle(p);ancestors.push({tag:p.tagName,id:p.id,class:p.className,rect:r.toJSON(),top:p.scrollTop,left:p.scrollLeft,sh:p.scrollHeight,ch:p.clientHeight,sw:p.scrollWidth,cw:p.clientWidth,overflowX:s.overflowX,overflowY:s.overflowY,lineClamp:s.webkitLineClamp,textOverflow:s.textOverflow});
      if(s.overflowX!=='visible'){clip.left=Math.max(clip.left,r.left+p.clientLeft);clip.right=Math.min(clip.right,r.left+p.clientLeft+p.clientWidth);}
      if(s.overflowY!=='visible'){clip.top=Math.max(clip.top,r.top+p.clientTop);clip.bottom=Math.min(clip.bottom,r.top+p.clientTop+p.clientHeight);}}
    const points=rects.flatMap(r=>[.15,.5,.85].map(x=>{x=r.left+x*r.width;const y=r.top+r.height/2;return {x,y,hit:el.contains(document.elementFromPoint(x,y))};}));
    const full=rects.length>0&&rects.every(r=>r.left>=clip.left-1&&r.right<=clip.right+1&&r.top>=clip.top-1&&r.bottom<=clip.bottom+1);
    return {text,expectedPresent:text.includes(expected),tail,tailFound:true,rangeText:range.toString(),rects,clip,ancestors,points,fullyVisible:full,hit:points.length>0&&points.every(p=>p.hit)};
  },{expected,tail});
}
export async function wheelToTail(page,selector,expected,tail){
  const steps=[];
  for(let n=0;n<65;n++){
    const r=await rangeReadback(page,selector,expected,tail);steps.push(r);if(r.transient){await page.waitForTimeout(80);continue;}if(!r.tailFound||!r.expectedPresent)return {steps,final:r};if(r.fullyVisible&&r.hit)return {steps,final:r};
    // Innermost vertically scrollable ancestor with visible content on screen.
    // Scroll outside it first if its viewport is itself clipped by a parent.
    const viewport=await page.evaluate(()=>({w:innerWidth,h:innerHeight}));
    const scrollable=r.ancestors.filter(a=>a.sh>a.ch+2&&['auto','scroll'].includes(a.overflowY));
    const candidates=scrollable.filter(a=>a.rect.bottom>0&&a.rect.top<viewport.h&&a.rect.right>0&&a.rect.left<viewport.w);
    const tailRect=r.rects.at(-1);if(!tailRect){await page.waitForTimeout(80);continue;}
    // A deeply scrolled inner PRE can put its Range near the screen while the
    // PRE viewport itself is offscreen. Reveal the container before its text.
    const hidden=scrollable.find(a=>a.rect.top>viewport.h-40||a.rect.bottom<40);
    const targetRect=hidden?.rect??tailRect;
    const candidate=candidates.find(a=>targetRect.top<a.rect.top||targetRect.bottom>a.rect.bottom)??candidates.at(-1);
    if(!candidate)break;
    let top=Math.max(0,candidate.rect.top),bottom=Math.min(viewport.h,candidate.rect.bottom),left=Math.max(0,candidate.rect.left),right=Math.min(viewport.w,candidate.rect.right);
    for(const a of r.ancestors.slice(r.ancestors.indexOf(candidate)+1)){if(a.overflowY!=='visible'){top=Math.max(top,a.rect.top);bottom=Math.min(bottom,a.rect.bottom);}if(a.overflowX!=='visible'){left=Math.max(left,a.rect.left);right=Math.min(right,a.rect.right);}}
    if(bottom<=top||right<=left)break;
    await page.mouse.move((left+right)/2,(top+bottom)/2);
    const rect=targetRect,delta=rect.bottom>bottom?Math.min(180,Math.max(30,rect.bottom-bottom+12)):-Math.min(180,Math.max(30,top-rect.top+12));
    await page.mouse.wheel(0,delta);await page.waitForTimeout(70);
  }
  return {steps,final:await rangeReadback(page,selector,expected,tail)};
}
export async function paletteActive(page){return page.evaluate(()=>{
  const input=document.querySelector('#shellSearch'),el=document.getElementById(input.getAttribute('aria-activedescendant'));
  if(!el)return null;const r=el.getBoundingClientRect(),list=document.querySelector('#shellSearchResults'),b=list.getBoundingClientRect();
  const clip={left:Math.max(0,b.left),right:Math.min(innerWidth,b.right),top:Math.max(0,b.top),bottom:Math.min(innerHeight,b.bottom)};
  const x=(Math.max(r.left,clip.left)+Math.min(r.right,clip.right))/2,y=(Math.max(r.top,clip.top)+Math.min(r.bottom,clip.bottom))/2;
  return {id:el.id,label:el.querySelector('strong').textContent,detail:el.querySelector('span').textContent,rect:r.toJSON(),list:b.toJSON(),scrollTop:list.scrollTop,clip,selected:el.getAttribute('aria-selected'),visible:r.bottom>clip.top&&r.top<clip.bottom&&el.contains(document.elementFromPoint(x,y)),fullyVisible:r.left>=clip.left-1&&r.right<=clip.right+1&&r.top>=clip.top-1&&r.bottom<=clip.bottom+1,active:document.activeElement.id};
});}
