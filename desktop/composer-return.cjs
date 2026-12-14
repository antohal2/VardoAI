// Presentation-only one-shot lease. Never shows/focuses a BrowserWindow or app.
exports.createComposerReturn=({context})=>{
 let epoch=0,nativeSerial=0;const pending=new Set(),claims=new Map();
 const current=t=>{const c=context();return t.epoch===epoch&&c.project===t.project&&c.dialog===t.dialog&&!t.window.isDestroyed()&&t.window.isVisible()&&t.window.isFocused()&&pending.size===0&&t.native===nativeSerial};
 return {
  invalidate(){epoch++;claims.clear()},
  begin(window,project,dialog){return {window,project,dialog,epoch,native:null}},
  nativeStart(){const id=++nativeSerial;pending.add(id);claims.clear();return id},
  nativeEnd(id){pending.delete(id)},
  hasNative(){return pending.size!==0},
  denied(ticket,id){ticket.native=id},
  complete(ticket){if(ticket.native===null||!current(ticket))return null;const token=require('node:crypto').randomUUID();claims.set(token,ticket);return token},
  claim(window,token){const ticket=claims.get(token);claims.delete(token);return !!ticket&&ticket.window===window&&current(ticket)}
 };
};
