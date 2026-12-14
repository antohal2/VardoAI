import {verify} from 'node:crypto';

// Bootstrap only by shipping a reviewed public key with a trusted build.
// Never replace this pin with data from the release, preferences or IPC.
export const publisherKey=null;
export function payload({version,size,digest}){
 if(typeof version!=='string'||version.length>100||!/^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(version)||
    !Number.isSafeInteger(size)||size<=0||size>1500000000||typeof digest!=='string'||!/^sha256:[a-f0-9]{64}$/.test(digest))
  throw Error('Некорректные данные выпуска');
 return Buffer.from(JSON.stringify(['antohal2/VardoAI/dmg/v1','darwin','arm64',version,size,digest]));
}
export async function verifyPublisher(asset,key,load){
 const data=payload(asset);
 const signature=Buffer.alloc(64);
 let offset=0;
 try{
  if(key?.type!=='public'||key.asymmetricKeyType!=='ed25519')throw Error();
  const stream=await load(asset.url+'.sig');
  for await(const part of stream){
   if(!(part instanceof Uint8Array)||offset+part.length>64)throw Error();
   signature.set(part,offset);offset+=part.length;
  }
  if(offset!==64||!verify(null,data,key,signature))throw Error();
 }catch{
  throw Error('Не удалось подтвердить подпись выпуска. Загрузка образа заблокирована.');
 }
}
