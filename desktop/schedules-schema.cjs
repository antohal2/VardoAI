module.exports=`
CREATE TABLE schedules(id TEXT PRIMARY KEY,project TEXT NOT NULL REFERENCES projects(folder),revision INTEGER NOT NULL CHECK(revision>0),payload TEXT NOT NULL);
CREATE TABLE schedule_revisions(schedule TEXT NOT NULL REFERENCES schedules(id),revision INTEGER NOT NULL,project TEXT NOT NULL REFERENCES projects(folder),savedAt INTEGER NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(schedule,revision));
CREATE INDEX schedules_project ON schedules(project);
`;
