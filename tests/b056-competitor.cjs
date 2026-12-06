// Isolated test process, not product runtime. Owns only explicitly requested keys.
const {app,BrowserWindow,globalShortcut}=require('electron');
// Exclusive backend is restricted to this separate test process.
const archive=process.argv.find(a=>a.endsWith('/app.asar'));
const modulePath=process.argv.find(a=>a.startsWith('--exclusive-module='))?.slice('--exclusive-module='.length);
const helper=modulePath?require(modulePath):null;
const {CHOICES}=require('../desktop/quick-access.cjs'),id=k=>{const c=CHOICES.find(c=>c.accelerator===k);if(!c)throw Error('INVALID_TEST_SHORTCUT');return c.id};
const native=helper?{register:(k,f)=>helper.register(id(k),f),unregister:k=>helper.unregister(id(k)),isRegistered:k=>helper.isRegistered(id(k))}:archive?require(archive+'/desktop/quick-access-native.cjs').createNativeShortcuts():globalShortcut;
app.setName('B056 shortcut competitor');
globalThis.hits=[];globalThis.keys=new Set();globalThis.sharedKeys=new Set();
globalThis.reserve=key=>{if(keys.has(key))return true;const ok=native.register(key,()=>hits.push({key,at:Date.now()}));if(ok)keys.add(key);return ok};
globalThis.reserveShared=key=>{const ok=globalShortcut.register(key,()=>hits.push({key,at:Date.now(),shared:true}));if(ok)sharedKeys.add(key);return ok};
globalThis.owns=key=>native.isRegistered(key)||globalShortcut.isRegistered(key);
globalThis.release=key=>{if(keys.delete(key))native.unregister(key);if(sharedKeys.delete(key))globalShortcut.unregister(key)};
app.whenReady().then(()=>{const w=new BrowserWindow({title:'B056 · другое тестовое окно',width:600,height:350,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});w.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent('<!doctype html><meta charset="utf-8"><h1>B056 · другое тестовое окно</h1><p>Только тест конфликта системного сочетания. Нет AI и пользовательских файлов.</p><input aria-label="Контроль ввода" autofocus>'));});
app.on('will-quit',()=>{for(const key of keys)native.unregister(key);for(const key of sharedKeys)globalShortcut.unregister(key)});
