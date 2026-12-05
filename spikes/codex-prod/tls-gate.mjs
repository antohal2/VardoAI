// Strict record/ClientHello inspection without TLS termination or key access.
import {Transform} from 'node:stream';
const invalid=()=>{throw Error('TLS admission rejected')};
export function inspectClientHello(raw,expectedHost){
 let offset=0,handshake=Buffer.alloc(0);
 while(offset<raw.length){
  if(raw.length-offset<5)return null;
  const type=raw[offset],version=raw.readUInt16BE(offset+1),n=raw.readUInt16BE(offset+3);
  if(type!==22||version<0x0301||version>0x0303||n<1||n>16384)invalid();
  if(raw.length-offset-5<n)return null;
  handshake=Buffer.concat([handshake,raw.subarray(offset+5,offset+5+n)]);offset+=5+n;
  if(handshake.length<4)continue;
  if(handshake[0]!==1)invalid();const size=handshake.readUIntBE(1,3);if(size<40||size>65536)invalid();
  if(handshake.length<4+size)continue;if(handshake.length!==4+size)invalid();
  const body=handshake.subarray(4);let p=34;
  const take=n=>{if(p+n>body.length)invalid();const b=body.subarray(p,p+n);p+=n;return b};
  if(body.readUInt16BE(0)!==0x0303)invalid();
  const session=take(1)[0];if(session>32)invalid();take(session);
  const ciphers=take(2).readUInt16BE(0);if(ciphers<2||ciphers%2)invalid();take(ciphers);
  const compression=take(1)[0];if(compression<1||!take(compression).includes(0))invalid();
  const extensionsSize=take(2).readUInt16BE(0);if(p+extensionsSize!==body.length)invalid();
  let sni=null;const seen=new Set();while(p<body.length){const ext=take(2).readUInt16BE(0),len=take(2).readUInt16BE(0),value=take(len);if(seen.has(ext)||ext===0xfe0d||ext===0xffce)invalid();seen.add(ext);
   if(ext===0){if(value.length<5||value.readUInt16BE(0)!==value.length-2||value[2]!==0||value.readUInt16BE(3)!==value.length-5)invalid();sni=value.subarray(5);}
  }
  if(!sni||!sni.equals(Buffer.from(expectedHost,'ascii')))invalid();
  return {consumed:offset};
 }
 return null;
}
export class TLSRecordGate extends Transform{
 #pending=Buffer.alloc(0);
 _transform(chunk,_encoding,callback){try{this.#pending=Buffer.concat([this.#pending,chunk]);while(this.#pending.length>=5){const b=this.#pending,n=b.readUInt16BE(3),version=b.readUInt16BE(1);if(![20,21,22,23].includes(b[0])||version<0x0301||version>0x0303||n<1||n>18432)invalid();if(b.length<n+5)break;this.push(b.subarray(0,n+5));this.#pending=b.subarray(n+5);}callback()}catch{callback(Error('TLS record rejected'))}}
 _flush(callback){callback(this.#pending.length?Error('Incomplete TLS record'):undefined)}
}
