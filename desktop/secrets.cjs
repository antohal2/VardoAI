'use strict';
// Main-process only. Never expose this object or plaintext through renderer IPC.
const {performance}=require('node:perf_hooks');
class SecretService {
  #backend; #timeout; #initialization; #readiness='NOT_STARTED'; #readinessMs=null;
  constructor(backend,{timeoutMs=30000}={}) { this.#backend=backend; this.#timeout=timeoutMs; }
  status() { return {readiness:this.#readiness,readinessMs:this.#readinessMs}; }
  async #bounded(promise,code) {
    let timer;try{return await Promise.race([promise,new Promise(resolve=>{timer=setTimeout(()=>resolve({status:'UNKNOWN',code}),this.#timeout)})]);}finally{clearTimeout(timer)}
  }
  async ready() {
    const start=performance.now();
    if(!this.#initialization) {
      if(!['isAsyncEncryptionAvailable','encryptStringAsync','decryptStringAsync'].every(k=>typeof this.#backend[k]==='function'))return {status:'FAIL',code:'ASYNC_API_UNAVAILABLE',readinessMs:0};
      this.#readiness='PENDING';
      this.#initialization=Promise.resolve().then(()=>this.#backend.isAsyncEncryptionAvailable()).then(available=>({status:available?'PASS':'FAIL',code:available?'READY':'BACKEND_UNAVAILABLE'}),()=>({status:'FAIL',code:'READINESS_FAILED'})).then(result=>{
        this.#readiness=result.status==='PASS'?'READY':result.code;this.#readinessMs=performance.now()-start;return result;
      });
    }
    const result=await this.#bounded(this.#initialization,'READINESS_TIMEOUT');
    return {...result,readinessMs:performance.now()-start};
  }
  async #operation(kind,input) {
    if(kind==='encrypt'?(typeof input!=='string'||input.length>65536):(!Buffer.isBuffer(input)||!input.length||input.length>1048576))return {status:'FAIL',code:'INVALID_INPUT'};
    const readiness=await this.ready();if(readiness.status!=='PASS')return readiness;
    const start=performance.now();
    const result=await this.#bounded(Promise.resolve().then(()=>this.#backend[kind+'StringAsync'](input)).then(value=>({status:'PASS',value}),error=>({status:'FAIL',code:error?.isTemporarilyUnavailable?'TEMPORARILY_UNAVAILABLE':kind.toUpperCase()+'_FAILED'})),kind.toUpperCase()+'_TIMEOUT');
    return {...result,readinessMs:readiness.readinessMs,operationMs:performance.now()-start};
  }
  encrypt(plaintext) { return this.#operation('encrypt',plaintext); }
  decrypt(ciphertext) { return this.#operation('decrypt',ciphertext); }
}
let instance;
function initializeSecretService(backend) { if(instance)throw Error('Secret service already initialized');instance=new SecretService(backend);return instance; }
function getSecretService() { if(!instance)throw Error('Secret service not initialized');return instance; }
module.exports={SecretService,initializeSecretService,getSecretService};
