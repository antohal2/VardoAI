import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const require=createRequire(import.meta.url);
test('Settings intercepts only plain Command-W and does not forward repeats',()=>{
 const contents=Object.assign(new EventEmitter(),{setWindowOpenHandler(){},send(name){sent.push(name)}});
 class BrowserWindow extends EventEmitter{webContents=contents;loadURL(){}}
 const electron={BrowserWindow,ipcMain:{handle(){}},Menu:{buildFromTemplate(){},setApplicationMenu(){}}};
 const exports={},sent=[],routes={};
 vm.runInNewContext(readFileSync(new URL('../desktop/settings020.cjs',import.meta.url),'utf8'),{
  require:key=>key==='electron'?electron:require(key),exports,__dirname:'/tmp'
 });
 exports.install({bind:(key,handler)=>routes[key]=handler,quitting:()=>false});
 BrowserWindow.fromWebContents=()=>({});
 routes.open020({});
 let prevented=0;
 const send=extra=>contents.emit('before-input-event',{preventDefault(){prevented++}},{type:'keyDown',code:'KeyW',meta:true,...extra});
 for(const other of [{meta:false},{shift:true},{alt:true},{control:true},{isComposing:true},{code:'KeyQ'},{type:'keyUp'}])send(other);
 assert.equal(prevented,0);send({});send({isAutoRepeat:true});
 assert.equal(prevented,2);assert.deepEqual(sent,['prefs020:close']);
});
