// B053/B054 synthetic fixture only: compare the entire interval, not filtered helper names.
import assert from 'node:assert/strict';
import path from 'node:path';

export function verifySnapshotReads(requests,{project,root,source,sourceHash,artifact}){
 assert.equal(root.project,project);assert.equal(root.folder,project);assert.equal(root.enabled,1);
 assert.equal(source.project,project);assert.equal(source.root,project);assert.equal(source.file,'source.txt');assert.equal(source.enabled,1);
 assert.equal(artifact.projectId,project);assert.equal(artifact.rootId,project);assert.equal(artifact.path,path.join(project,artifact.relativePath));
 assert.equal(path.basename(artifact.relativePath),artifact.relativePath);assert.match(artifact.relativePath,/\.md$/);assert.match(sourceHash,/^[a-f0-9]{64}$/);
 assert.equal(artifact.lineage.length,1);const [s]=artifact.lineage;
 assert.equal(s.sourceId,source.id);assert.equal(s.rootId,project);assert.equal(s.path,source.file);assert.equal(s.revision,sourceHash);assert.equal(s.readTool,'files_read');assert.equal(s.document,false);
 const descriptor={project,folder:project,dev:root.dev,ino:root.ino,enabled:1};
 const target={operation:'read_document',root:descriptor,path:artifact.relativePath,expectedRevision:null};
 const origin={operation:'read_document',root:descriptor,path:source.file,expectedRevision:sourceHash};
 assert.deepEqual(requests,[target,origin,origin,target],'exact native target/source/source/target reads');
}

export function verifyOpenReceipts(events,run,artifact){
 const [s]=artifact.lineage,project=artifact.projectId;
 assert.equal(run.folder,project);assert.equal(run.file,artifact.creatorRunId);assert.equal(run.result,artifact.path);assert.equal(run.status,'Завершено');
 const invocations=events.filter(e=>e?.kind==='ToolInvocation'),receipts=events.filter(e=>e?.kind==='Receipt');
 const target=['files_read_text',{rootId:project,path:artifact.relativePath}],origin=['files_read',{path:s.path}];
 assert.deepEqual(invocations.map(i=>[i.tool,i.args]),[target,origin,origin,target]);assert.equal(new Set(invocations.map(i=>i.invocationId)).size,4);assert.equal(receipts.length,16);
 for(const i of invocations){
  assert.equal(i.runId,run.id);assert.equal(i.projectId,project);
  const chain=receipts.filter(r=>r.invocationId===i.invocationId);assert.deepEqual(chain.map(r=>r.outcome),['prepared','authorized','dispatched','succeeded']);
  const file=path.join(project,i.args.path);for(const r of chain){for(const k of ['runId','sessionId','projectId','contextEpoch','capabilityEpoch'])assert.equal(r[k],i[k]);assert.equal(r.detail.path,file)}
  assert.equal(chain.at(-1).detail.sha256,i.tool==='files_read'?s.revision:artifact.sha256);
 }
}
