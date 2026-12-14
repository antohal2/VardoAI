module.exports=`CREATE TABLE background_lifecycle_bindings(scheduleId TEXT PRIMARY KEY REFERENCES schedules(id), projectId TEXT NOT NULL REFERENCES projects(folder), payload TEXT NOT NULL);`;
