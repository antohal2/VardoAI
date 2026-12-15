import {readFile,writeFile} from 'node:fs/promises';
import {createPublicKey} from 'node:crypto';
import {join} from 'node:path';

// Only the staged copy receives the pin. Runtime environment variables cannot change it.
export async function pinPublisher(stage,path){
 const pem=await readFile(path,'utf8');
 if(!pem.startsWith('-----BEGIN PUBLIC KEY-----'))throw Error('Public SPKI PEM required');
 const key=createPublicKey(pem);
 if(key.asymmetricKeyType!=='ed25519')throw Error('Expected Ed25519');
 const der=key.export({type:'spki',format:'der'}).toString('base64');
 const file=join(stage,'desktop','release-proof026.mjs');
 const source=await readFile(file,'utf8'),marker='export const publisherKey=null;';
 if(!source.includes(marker))throw Error('Publisher bootstrap marker missing');
 await writeFile(file,"import {createPublicKey} from 'node:crypto';\n"+source.replace(marker,
  "export const publisherKey=createPublicKey({key:Buffer.from('"+der+"','base64'),type:'spki',format:'der'});"));
}
