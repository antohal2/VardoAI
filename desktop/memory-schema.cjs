// Appended migration: existing ledger checksums stay unchanged.
module.exports=`CREATE TABLE memory_records(
 id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(folder),
 scope TEXT NOT NULL CHECK(scope IN ('project','global')), text TEXT NOT NULL,
 evidence TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0),
 mode TEXT NOT NULL CHECK(mode IN ('manual','derived')),
 status TEXT NOT NULL CHECK(status IN ('active','deleted','invalidated')),
 created INTEGER NOT NULL, updated INTEGER NOT NULL);
CREATE INDEX memory_scope ON memory_records(project,scope,status);
CREATE VIRTUAL TABLE memory_index USING fts5(id UNINDEXED, text, tokenize='unicode61');
CREATE TABLE memory_edges(parent TEXT NOT NULL REFERENCES memory_records(id),child TEXT NOT NULL REFERENCES memory_records(id),revision INTEGER NOT NULL,PRIMARY KEY(parent,child));
CREATE TABLE memory_changes(seq INTEGER PRIMARY KEY, id TEXT NOT NULL REFERENCES memory_records(id),revision INTEGER NOT NULL,operation TEXT NOT NULL,at INTEGER NOT NULL);`;
