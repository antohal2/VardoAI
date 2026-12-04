import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {inspectorArtifacts}=createRequire(import.meta.url)('../desktop/result-summary.js');

const folder='/project',id='selected',sha256='a'.repeat(64);
const artifact={id:'artifact',kind:'Artifact',creatorRunId:id,projectId:folder,path:folder+'/earlier.md',format:'md',sha256};
const receipt={kind:'Receipt',outcome:'succeeded',runId:id,projectId:folder,detail:{path:artifact.path,sha256}};
const run={id,folder,status:'Завершено',artifacts:[artifact],technicalEvidence:[receipt]};

test('B053 presents only selected Run Markdown with a matching successful receipt',()=>{
 assert.deepEqual(inspectorArtifacts(run),[{name:'earlier.md',artifact,receipt}]);
 for(const row of [{...receipt,runId:'later'}, {...receipt,projectId:'/other'}, {...receipt,kind:'ModelToolResult'}, {...receipt,outcome:'unknown'}, {...receipt,detail:{...receipt.detail,sha256:'b'.repeat(64)}}, {...receipt,detail:{...receipt.detail,path:folder+'/later.md'}}]){
  assert.deepEqual(inspectorArtifacts({...run,technicalEvidence:[row]}),[]);
 }
 assert.deepEqual(inspectorArtifacts({...run,technicalEvidence:[]}),[]);
 assert.deepEqual(inspectorArtifacts({...run,artifacts:[{...artifact,creatorRunId:'later'}]}),[]);
 assert.deepEqual(inspectorArtifacts({...run,artifacts:[{...artifact,format:'csv'}]}),[]);
 assert.deepEqual(inspectorArtifacts({...run,artifacts:[]}),[]);
 assert.deepEqual(inspectorArtifacts({...run,status:'Нужна проверка результата'}),[]);
});
