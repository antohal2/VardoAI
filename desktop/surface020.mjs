export function el(tag,text,cls){
 const node=document.createElement(tag);if(text!=null)node.textContent=text;if(cls)node.className=cls;return node;
}
export function button(text,run,cls){
 const node=el('button',text,cls);node.type='button';node.onclick=()=>Promise.resolve().then(run).catch(failure);return node;
}
export function failure(e){document.getElementById('issue020').textContent=(e.message||String(e)).replace(/^Error invoking remote method 'v:personal': Error: /,'')}
export function select(label,entries,value,change){
 const node=el('select');node.setAttribute('aria-label',label);
 for(const [id,title] of entries)node.add(new Option(title,id));
 node.value=value;node.onchange=()=>Promise.resolve().then(()=>change(node.value)).catch(failure);return node;
}
export function surface(){
 const root=el('div');root.id='surface020';const side=el('aside'),page=el('div',null,'page'),bar=el('div',null,'bar'),
 stream=el('div',null,'stream'),issue=el('div',null,'issue'),composer=el('div',null,'entry'),input=el('textarea');
 input.rows=1;input.placeholder='Напишите сообщение…';input.setAttribute('aria-label','Сообщение');
 issue.id='issue020';issue.setAttribute('role','alert');page.append(bar,stream,issue,composer);root.append(side,page);
 return {root,side,page,bar,stream,issue,composer,input};
}
