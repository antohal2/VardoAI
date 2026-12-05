// Harness-only native promise settlement; no product permission semantics.
export function heldNativeAnswer(row,signal){
 let resolve,settled=false;const promise=new Promise(r=>resolve=r);
 const answer=value=>{if(settled){(row.lateAnswers??=[]).push(value);return false}settled=true;row.answer=value;row.settledAt=performance.now();resolve({response:value});return true};
 const abort=()=>{if(settled){row.abortAfterSettlement=true;return}row.aborted=true;answer(0)};
 if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
 return {promise,answer};
}
