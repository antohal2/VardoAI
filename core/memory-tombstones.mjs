// Core-owned deletion bases. Matching is deliberately conservative per whole
// source revision / parent revision, not a claim of semantic deduplication.
function bases(evidence){
 const out=[...(evidence.deletionBases??[])];
 if(evidence.kind==='source')out.push(JSON.stringify(['source',evidence.sourceId,evidence.sourceRevision]));
 if(evidence.kind==='receipt-snapshot'){
  out.push(JSON.stringify(['source',evidence.source.sourceId,evidence.source.revision]));
  out.push(JSON.stringify(['mcp',evidence.projectId,evidence.runId,evidence.mcp.operationId,evidence.mcp.actionDigest,evidence.mcp.resultSha256]));
 }
 if(evidence.kind==='manual'&&evidence.sha256)out.push(JSON.stringify(['manual',evidence.sha256]));
 if(evidence.kind==='manual'&&evidence.editedTextSha256)out.push(JSON.stringify(['manual',evidence.editedTextSha256]));
 for(const p of evidence.parents??[])out.push(JSON.stringify(['memory',p.id,p.revision]));
 if(evidence.kind==='derived')out.push(JSON.stringify(['memory',evidence.parent,evidence.parentRevision]));
 return out;
}
function lineageBases(db,evidence,seen=new Set()){
 const out=bases(evidence),parents=[...(evidence.parents??[]),...(evidence.kind==='derived'?[{id:evidence.parent,revision:evidence.parentRevision}]:[])];
 for(const p of parents){const key=p.id+':'+p.revision;if(seen.has(key))continue;seen.add(key);const r=db.prepare('select evidence,revision from memory_records where id=?').get(p.id);if(r?.revision===p.revision)out.push(...lineageBases(db,JSON.parse(r.evidence),seen))}
 return [...new Set(out)];
}
export function memoryTombstoned(db,project,evidence){
 const incoming=new Set(lineageBases(db,evidence));
 return db.prepare('select record,revision,evidence from memory_tombstones where project=?').all(project).some(r=>incoming.has(JSON.stringify(['memory',r.record,r.revision]))||lineageBases(db,JSON.parse(r.evidence)).some(b=>incoming.has(b)));
}
// Caller already owns the transaction: deletion, index/descendant invalidation,
// change receipt and epoch either all commit or all roll back.
export function tombstoneMemory(db,record,now){
 const evidence={...record.evidence,deletionBases:lineageBases(db,record.evidence)};
 db.prepare('insert into memory_tombstones(record,project,revision,evidence,created) values(?,?,?,?,?)').run(record.id,record.project,record.revision,JSON.stringify(evidence),now);
}
