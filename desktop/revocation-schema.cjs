// B042 additive migration. Preserve original evidence/receipts and ledger checksums.
// Evidence is the basis, not candidate wording or the provider's run/session ID.
module.exports=`CREATE TABLE memory_tombstones(
 record TEXT PRIMARY KEY REFERENCES memory_records(id),
 project TEXT NOT NULL REFERENCES projects(folder),
 revision INTEGER NOT NULL CHECK(revision>0),
 evidence TEXT NOT NULL, created INTEGER NOT NULL);
CREATE INDEX memory_tombstone_project ON memory_tombstones(project);
INSERT INTO memory_tombstones(record,project,revision,evidence,created)
 SELECT id,project,max(1,revision-1),evidence,updated FROM memory_records WHERE status='deleted';`;