// B025 additive migration; B024 ledger checksum is deliberately unchanged.
module.exports=`ALTER TABLE memory_records ADD COLUMN acquisition TEXT CHECK(acquisition IN ('auto','suggestion'));
CREATE TABLE memory_rules(level TEXT NOT NULL CHECK(level IN ('default','project','source')),owner TEXT NOT NULL,source TEXT NOT NULL,mode TEXT NOT NULL CHECK(mode IN ('manual','suggestions','auto')),updated INTEGER NOT NULL,PRIMARY KEY(level,owner,source));
CREATE TABLE memory_candidates(id TEXT PRIMARY KEY,project TEXT NOT NULL REFERENCES projects(folder),text TEXT NOT NULL,evidence TEXT NOT NULL,target TEXT REFERENCES memory_records(id),target_revision INTEGER,assertion TEXT NOT NULL CHECK(assertion IN ('inference','statement')),status TEXT NOT NULL CHECK(status IN ('pending','conflict','accepted','rejected')),created INTEGER NOT NULL,resolved INTEGER,record TEXT REFERENCES memory_records(id));
CREATE INDEX memory_candidate_scope ON memory_candidates(project,status);`;
