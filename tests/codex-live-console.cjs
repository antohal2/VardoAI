'use strict';
const {execFileSync}=require('node:child_process');
// Query only the OS console-lock boolean. Unknown/missing/invalid is not unlocked.
module.exports=function requireUnlocked(){
  const data=execFileSync('/usr/sbin/ioreg',['-a','-n','Root','-d','1'],{maxBuffer:8*1024*1024});
  const locked=execFileSync('/usr/bin/plutil',['-extract','IOConsoleLocked','raw','-expect','bool','-o','-','--','-'],{input:data,encoding:'utf8'}).trim();
  if(locked!=='false')throw Error('Console locked or unknown: no live host started');
};
