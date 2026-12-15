(() => {
 'use strict';
 // A small, inert Markdown subset. Never interpret HTML, URLs, or embedded media.
 function format(root, text) {
  if (!text || !/[`*]|^(?:#{1,4} |[-+] |\d+\. )/m.test(text)) return;
  const doc = root.ownerDocument;
  const output = doc.createDocumentFragment();
  let remaining = 4000;
  function add(parent, tag, content) {
   const node = doc.createElement(tag);
   if (content !== undefined) node.textContent = content;
   parent.append(node);
   return node;
  }
  function inline(parent, line) {
   let start = 0;
   for (const match of line.matchAll(/`([^`\n]+)`|\*\*([^*\n]+)\*\*|(?<!\*)\*([^*\n]+)\*(?!\*)/g)) {
    if (--remaining < 0) return;
    parent.append(line.slice(start, match.index));
    add(parent, match[1] ? 'code' : match[2] ? 'strong' : 'em', match[1] ?? match[2] ?? match[3]);
    start = match.index + match[0].length;
   }
   parent.append(line.slice(start));
  }
  let code = null, list = null;
  const lines = text.split(/\r?\n/);
  if (lines.length > 5000) return;
  for (const line of lines) {
   if (--remaining < 0) return; // Keep original plain text for pathological output.
   if (code) {
    if (/^\s*```\s*$/.test(line)) {
     add(add(output, 'pre'), 'code', code.join('\n'));
     code = null;
    } else code.push(line);
    continue;
   }
   if (/^\s*```[\w.+#-]*\s*$/.test(line)) { code = []; list = null; continue; }
   const item = /^\s*(?:[-+*]|(\d{1,8})\.)\s+(.+)$/.exec(line);
   if (item) {
    const tag = item[1] ? 'ol' : 'ul';
    if (list?.localName !== tag) {
     list = add(output, tag);
     if (item[1]) list.start = Number(item[1]);
    }
    inline(add(list, 'li'), item[2]);
    continue;
   }
   list = null;
   const heading = /^(#{1,4})\s+(.+)$/.exec(line);
   if (heading) inline(add(output, 'h' + (heading[1].length + 2)), heading[2]);
   else if (line) inline(add(output, 'div'), line);
   else add(output, 'br');
  }
  if (code || remaining < 0) return;
  root.classList.add('formatted025');
  root.replaceChildren(output);
 }

 const streams = new WeakMap();
 function track(thread, key, latest, follow) {
  let state = streams.get(thread);
  if (!state && !key) return;
  if (!state) {
   const jump = thread.ownerDocument.createElement('button');
   jump.type = 'button';
   jump.className = 'jump025';
   jump.textContent = 'Новый ответ ↓';
   jump.hidden = true;
   thread.after(jump);
   state = {jump};
   streams.set(thread, state);
   const answer = () => Array.from(thread.querySelectorAll?.('article[data-run-id]') || [])
    .find(row => row.dataset.runId === state.latest)?.querySelector('.result-summary');
   // Re-evaluate the actual position on every scroll, including a late layout
   // or a reply which arrived before the current dialog was painted.
   state.paint = () => {
    if (!state.key || !state.latest || !thread.clientHeight) { jump.hidden = true; return; }
    const gap = thread.scrollHeight - thread.scrollTop - thread.clientHeight;
    const body = answer();
    const rect=body?.getBoundingClientRect?.(), frame=thread.getBoundingClientRect?.();
    const below=rect && frame && (rect.top>=frame.bottom-2 || rect.bottom>frame.bottom+4);
    jump.hidden=gap<24 || !(state.pending || below);
    // Keep the control outside the flow. Showing it must not resize the scroll port.
    if(!jump.hidden && frame && jump.style){
     jump.style.left=(frame.left+frame.width/2)+'px';
     jump.style.top=(Math.min(frame.bottom,window.innerHeight)-12)+'px';
    }
   };
   thread.addEventListener('scroll', () => {
    if (thread.clientHeight && thread.scrollHeight - thread.scrollTop - thread.clientHeight < 24) state.pending = false;
    state.paint();
   });
   if (window.ResizeObserver) {
    const observer = new window.ResizeObserver(state.paint);
    observer.observe(thread);
    const runs = thread.querySelector('#runs');
    if (runs) observer.observe(runs);
   }
   jump.onclick = () => {
    jump.hidden = true;
    state.pending = false;
    const body = answer();
    const frame=thread.getBoundingClientRect?.(), rect=body?.getBoundingClientRect?.();
    if (body && body.offsetHeight > thread.clientHeight && (!frame || !rect || rect.top>frame.top+4)) {
     body.scrollIntoView({block:'start'});
    }
    else thread.scrollTop = thread.scrollHeight;
    thread.focus({preventScroll:true});
   };
  }
  if (!key || key !== state.key) state.pending = false;
  else if (latest && latest !== state.latest) state.pending = !follow || !thread.clientHeight;
  if (latest || key !== state.key) state.latest = latest;
  state.key = key;
  if (latest) {
   state.paint();
   if(window.requestAnimationFrame && !state.frame)state.frame=window.requestAnimationFrame(()=>{
    state.frame=null;state.paint();
   });
  }
  else state.jump.hidden = true;
 }
 window.vardoAnswers025 = {format, track};
})();
