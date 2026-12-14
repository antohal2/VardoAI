// Benign builtin: no filesystem, network or process invocation.
export default {
 async initialize() {},
 async invoke(tool,{text},{signal}) {
  if(signal.aborted)throw Object.assign(Error('cancelled'),{code:'CANCELLED'});
  return {characters:[...text].length,lines:text.length ? text.split('\n').length : 0};
 },
 async health(){return {ok:true};},
 async shutdown(){}
};
