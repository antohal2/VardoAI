// Append-only Stage3 migration. No historical chat/schedule row is reclassified.
// Execution/checkpoint tables mirror B040's closed executor contracts in their
// own namespace: a manual Task is never a timer definition or occurrence.
module.exports=`CREATE TABLE project_tasks(
 id TEXT PRIMARY KEY,
 projectId TEXT NOT NULL REFERENCES projects(folder),
 revision INTEGER NOT NULL CHECK(revision>0),
 payload TEXT NOT NULL,
 created INTEGER NOT NULL,
 updated INTEGER NOT NULL
);
CREATE TABLE task_attempts(
 runId TEXT PRIMARY KEY REFERENCES runs(id),
 taskId TEXT NOT NULL REFERENCES project_tasks(id),
 projectId TEXT NOT NULL REFERENCES projects(folder),
 previousRunId TEXT REFERENCES task_attempts(runId),
 taskRevision INTEGER NOT NULL,
 snapshot TEXT NOT NULL,
 created INTEGER NOT NULL
);
CREATE UNIQUE INDEX task_start_once ON task_attempts(taskId,coalesce(previousRunId,''));
CREATE INDEX task_project ON project_tasks(projectId,created);
CREATE TRIGGER task_attempt_immutable_update BEFORE UPDATE ON task_attempts BEGIN SELECT RAISE(ABORT,'IMMUTABLE_TASK_ATTEMPT'); END;
CREATE TRIGGER task_attempt_immutable_delete BEFORE DELETE ON task_attempts BEGIN SELECT RAISE(ABORT,'IMMUTABLE_TASK_ATTEMPT'); END;
CREATE TABLE task_dispatches(
 id TEXT PRIMARY KEY REFERENCES task_attempts(runId),
 scheduleId TEXT NOT NULL REFERENCES task_attempts(runId),
 projectId TEXT NOT NULL REFERENCES projects(folder),
 definitionRevision INTEGER NOT NULL,
 scheduledForUTC INTEGER NOT NULL,
 deadline INTEGER,
 runId TEXT NOT NULL UNIQUE REFERENCES runs(id),
 state TEXT NOT NULL,
 reason TEXT NOT NULL DEFAULT '',
 epochs TEXT NOT NULL,
 startedAt INTEGER
);
CREATE TABLE task_checkpoints(
 id TEXT PRIMARY KEY,
 occurrenceId TEXT NOT NULL UNIQUE REFERENCES task_dispatches(id),
 projectId TEXT NOT NULL REFERENCES projects(folder),
 digest TEXT NOT NULL,
 payload TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('waiting_approval','responding','dispatched','succeeded','denied','cancelled','invalidated','unknown')),
 reason TEXT NOT NULL DEFAULT ''
);
CREATE TABLE task_route_bindings(
 scheduleId TEXT PRIMARY KEY REFERENCES task_attempts(runId),
 projectId TEXT NOT NULL REFERENCES projects(folder),
 payload TEXT NOT NULL
);`;
