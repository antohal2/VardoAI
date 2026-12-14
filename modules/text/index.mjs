import {fileURLToPath} from 'node:url';
import {ModuleWorker,inspectLocalModule} from '../../sdk/host.mjs';
export const manifest={schemaVersion:1,id:'dev.vardo.text',name:'Text statistics',version:'0.1.0',coreApi:'^1.0.0',runtime:{kind:'node-worker',entry:'worker.mjs'},tools:[{name:'summarize_text',title:'Count characters and lines',inputSchema:{type:'object',properties:{text:{type:'string',maxLength:100000}},required:['text'],additionalProperties:false},outputSchema:{type:'object',properties:{characters:{type:'integer'},lines:{type:'integer'}},required:['characters','lines'],additionalProperties:false},effect:'read',capabilities:[],idempotency:'supported',cancellation:'cooperative'}]};
// Trusted host factory; not a renderer API. Same bootstrap and wire as external modules.
export async function loadBuiltinText(options={}) {
 return new ModuleWorker(await inspectLocalModule(fileURLToPath(new URL('.',import.meta.url)),manifest),{...options,trusted:true});
}
