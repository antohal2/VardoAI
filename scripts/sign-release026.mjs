// Offline only. Pass an encrypted PEM Ed25519 key through a local path.
// The passphrase is read from stdin. Never write key material to the repo.
import {createPrivateKey,createHash,sign} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {readFile,writeFile} from 'node:fs/promises';
import {basename} from 'node:path';
import {payload} from '../desktop/release-proof026.mjs';
const [image,path]=process.argv.slice(2);
if(!image||!path||process.stdin.isTTY)throw Error('Pass DMG and PEM paths, pipe passphrase on stdin');
const version=basename(image).match(/^VardoAI-(.+)-arm64\.dmg$/)?.[1];
const pem=await readFile(path,'utf8');
if(!pem.startsWith('-----BEGIN ENCRYPTED PRIVATE KEY-----'))throw Error('Encrypted PKCS8 required');
let passphrase='';process.stdin.setEncoding('utf8');
for await(const chunk of process.stdin)passphrase+=chunk;
const key=createPrivateKey({key:pem,passphrase:passphrase.replace(/\r?\n$/,'')});
if(key.asymmetricKeyType!=='ed25519')throw Error('Expected Ed25519');
const hash=createHash('sha256');let size=0;
for await(const chunk of createReadStream(image)){size+=chunk.length;hash.update(chunk)}
const signature=sign(null,payload({version,size,digest:'sha256:'+hash.digest('hex')}),key);
await writeFile(image+'.sig',signature,{flag:'wx'});
