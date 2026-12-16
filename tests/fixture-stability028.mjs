import fs from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';

// Only before the first binding. Never retry a read, authorization or assertion.
export async function settleFixtures(paths) {
  const sample=()=>paths.map(file=>{
    const {dev,ino,size,mtimeNs,ctimeNs,mode}=fs.lstatSync(file,{bigint:true});
    return {identity:[dev,ino,size,mtimeNs,mode].join(':'),ctimeNs};
  });
  let previous=sample(),stable=0,changes=0;
  for(let n=0;n<30;n++) {
    await delay(100);
    const current=sample();
    if(current.some((v,i)=>v.identity!==previous[i].identity)) throw Error('Fixture identity changed during setup');
    const changed=current.filter((v,i)=>v.ctimeNs!==previous[i].ctimeNs).length;
    changes+=changed;
    stable=changed?0:stable+1;
    if(stable===5) return changes;
    previous=current;
  }
  throw Error('Fixture metadata did not stabilize before binding');
}
