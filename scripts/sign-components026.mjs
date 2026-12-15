// Offline signing. No GitHub access. Outputs for a components-N release.
import {createPrivateKey,sign} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {encode,bundled} from '../desktop/components026.mjs';
const [seq,line,input,path,out]=process.argv.slice(2);
if(!out||process.stdin.isTTY||!/^\d{1,15}$/.test(seq))throw Error('Usage: seq line data.json|- encrypted.pem output-dir (passphrase via stdin)');
const bytes=encode(Number(seq),line,input==='-'?bundled:JSON.parse(await readFile(input,'utf8')));
const pem=await readFile(path,'utf8');
if(!pem.startsWith('-----BEGIN ENCRYPTED PRIVATE KEY-----'))throw Error('Encrypted PKCS8 required');
let passphrase='';process.stdin.setEncoding('utf8');
for await(const chunk of process.stdin)passphrase+=chunk;
const key=createPrivateKey({key:pem,passphrase:passphrase.replace(/\r?\n$/,'')});
if(key.asymmetricKeyType!=='ed25519')throw Error('Expected Ed25519');
const name=join(out,'components-'+line+'.json');
await writeFile(name,bytes,{flag:'wx'});
await writeFile(name+'.sig',sign(null,bytes,key),{flag:'wx'});
