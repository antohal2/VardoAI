// DOM order is not the top layer: prefer the focused modal, then its open order.
(()=>{
 const stack=[];
 document.addEventListener('beforetoggle',e=>{
  if(!(e.target instanceof HTMLDialogElement))return;
  const i=stack.indexOf(e.target);if(i>=0)stack.splice(i,1);
  if(e.newState==='open')stack.push(e.target);
 },true);
 function closeOne(){
  const top=document.activeElement?.closest('dialog[open]:modal')??stack.findLast(d=>d.open&&d.isConnected&&d.matches(':modal'))??
   document.activeElement?.closest('dialog[open]')??document.querySelector('dialog[open]');
  if(top){top.requestClose();return true}
  const palette=document.getElementById('shellPalette');
  if(palette&&!palette.hidden){document.getElementById('shellPaletteClose')?.click();return true}
  const drawer=document.getElementById('settingsDrawer');
  if(drawer&&!drawer.hidden){document.getElementById('closeSettings')?.click();return true}
  return false;
 }
 const bridge=window.preferences??window.vardo;
 if(bridge&&Object.hasOwn(bridge,'onClose'))bridge.onClose(()=>{if(!closeOne())window.close()});
 window.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||e.defaultPrevented||e.isComposing)return;
  if(e.repeat||closeOne()){e.preventDefault();e.stopImmediatePropagation()}
 },true);
})();
