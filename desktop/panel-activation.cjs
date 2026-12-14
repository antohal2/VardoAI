// Let macOS finish handling the global shortcut before the first activation/show.
exports.createPanelActivation=({safe,open,now=()=>performance.now(),later=setTimeout})=>{
 let current=null;
 function begin(){
  if(current||!safe())return;
  const intent=current={until:now()+500};
  later(()=>{
   if(intent!==current)return;
   current=null;
   if(now()<intent.until&&safe())open();
  },120);
 }
 return {begin,cancel(){current=null}};
};
