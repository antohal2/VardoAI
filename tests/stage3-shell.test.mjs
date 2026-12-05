import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const file=new URL('../desktop/stage3-shell.js',import.meta.url);
function load(){const context={window:{},module:{exports:{}}};if(fs.existsSync(file))vm.runInNewContext(fs.readFileSync(file,'utf8'),context);return context.module.exports;}
const project='/synthetic/A',other='/synthetic/B';
const snapshot=()=>({folder:project,projects:[project,other],runs:[{id:'run-a',folder:project,prompt:'Local report',artifacts:[{kind:'Artifact',id:'artifact-a',projectId:project,creatorRunId:'run-a',path:'report.md'},{kind:'Artifact',id:'wrong',projectId:other,creatorRunId:'run-a',path:'secret.md'}]},{id:'foreign',folder:other,prompt:'Private foreign prompt'}],tasks:[{id:'task-a',projectId:project,title:'Local task',attempts:[{runId:'attempt-a',projectId:project,taskId:'task-a',checkpoint:{id:'cp-a',runId:'attempt-a',projectId:project,taskId:'task-a'}}]},{id:'task-b',projectId:other,title:'Private foreign task'}],project:{roots:[{folder:project,enabled:true}],sources:[{id:'source-a',root:project,file:'brief.txt',enabled:true},{id:'revoked',root:project,file:'revoked.txt',enabled:false}]},dialogState:{dialogs:[{id:'dialog-a',connectionId:'local'}],connections:[{connectionId:'local',model:'fixture'}]},modules:[],skills:[]});
const plain=x=>JSON.parse(JSON.stringify(x));
test('shell has an actual renderer factory',()=>assert.equal(typeof load().create,'function'));
test('search exposes only Core-authorized current-project objects and registered artifacts',()=>{
 const api=load();assert.equal(typeof api.searchIndex,'function');const rows=plain(api.searchIndex(snapshot()));
 assert.ok(rows.some(x=>x.target.runId==='run-a'));assert.ok(rows.some(x=>x.target.artifactId==='artifact-a'));assert.ok(rows.some(x=>x.target.taskId==='task-a'));assert.ok(rows.some(x=>x.target.projectId===other&&x.target.route==='projects'));
 assert.doesNotMatch(JSON.stringify(rows),/Private foreign|secret.md|revoked.txt|"foreign"|"task-b"/);
});
test('exact targets fail closed after revocation, project changes or checkpoint mismatch',()=>{
 const api=load();assert.equal(typeof api.validateTarget,'function');const s=snapshot();
 assert.equal(api.validateTarget(s,{route:'runs',projectId:project,runId:'run-a',artifactId:'artifact-a'}),true);
 assert.equal(api.validateTarget(s,{route:'runs',projectId:project,runId:'run-a',artifactId:'wrong'}),false);
 assert.equal(api.validateTarget(s,{route:'runs',projectId:other,runId:'run-a'}),false);
 assert.equal(api.validateTarget(s,{route:'runs',projectId:project,runId:'attempt-a',taskId:'task-a',checkpointId:'cp-a'}),true);
 assert.equal(api.validateTarget(s,{route:'runs',projectId:project,runId:'attempt-a',checkpointId:'not-cp'}),false);
 assert.equal(api.validateTarget(s,{route:'tasks',projectId:project,taskId:'task-b'}),false);
 assert.equal(api.validateTarget(s,{route:'files',projectId:project,sourceId:'revoked'}),false);
 s.project.roots[0].enabled=false;assert.equal(api.validateTarget(s,{route:'files',projectId:project,sourceId:'source-a'}),false);assert.equal(api.searchIndex(s).some(x=>x.target.sourceId==='source-a'),false);
 s.runs=[];assert.equal(api.validateTarget(s,{route:'runs',projectId:project,runId:'run-a'}),false);
});
test('search is stable and searches labels plus object identifiers without executing',()=>{
 const api=load();assert.equal(typeof api.filterSearch,'function');const rows=api.searchIndex(snapshot());
 assert.ok(api.filterSearch(rows,'LOCAL REPORT').some(x=>x.target.runId==='run-a'));
 assert.ok(api.filterSearch(rows,'artifact-a').some(x=>x.target.artifactId==='artifact-a'));
 assert.equal(api.filterSearch(rows,'not present').length,0);
});
