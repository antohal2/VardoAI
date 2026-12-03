// Authored dependency-free benign package, created only in synthetic directories.
import fs from 'node:fs/promises';
import path from 'node:path';
export const inputSchema={type:'object',properties:{text:{type:'string',maxLength:256}},required:['text'],additionalProperties:false};
export async function makeInstalledFixture(folder,{id='dev.synthetic.transform',tool='uppercase',effect='read',capabilities=[]}={}){
 const manifest={schemaVersion:1,id,name:'Synthetic independent transform',version:'1.0.0',coreApi:'^1.0.0',runtime:{kind:'node-worker',entry:'worker.mjs'},tools:[{name:tool,title:'Uppercase supplied synthetic text',inputSchema,outputSchema:{type:'object',properties:{text:{type:'string',maxLength:256},characters:{type:'integer'}},required:['text','characters'],additionalProperties:false},effect,capabilities,idempotency:'supported',cancellation:'cooperative'}]};
 await fs.mkdir(folder,{recursive:true});await fs.writeFile(path.join(folder,'vardo.module.json'),JSON.stringify(manifest));
 await fs.writeFile(path.join(folder,'worker.mjs'),`export default {async initialize(){},async health(){return {ok:true}},async invoke(tool,{text},{signal}){if(signal.aborted)throw Object.assign(Error('cancelled'),{code:'CANCELLED'});return {text:text.toUpperCase(),characters:[...text].length}},async shutdown(){}};\n`);
 return manifest;
}
