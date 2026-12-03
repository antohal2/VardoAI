// Append-only migration. Schedule identity + UTC instant is independent of
// definition revision, so editing or a backwards clock cannot duplicate a slot.
module.exports=`
CREATE TABLE schedule_cursors(
 schedule TEXT NOT NULL REFERENCES schedules(id), revision INTEGER NOT NULL,
 nextDue TEXT, PRIMARY KEY(schedule,revision)
);
CREATE TABLE schedule_occurrences(
 id TEXT PRIMARY KEY,
 scheduleId TEXT NOT NULL REFERENCES schedules(id),
 projectId TEXT NOT NULL REFERENCES projects(folder),
 definitionRevision INTEGER NOT NULL,
 scheduledForUTC TEXT NOT NULL,
 slot TEXT NOT NULL,
 deadline INTEGER,
 missedCount INTEGER NOT NULL DEFAULT 0 CHECK(missedCount>=0),
 state TEXT NOT NULL CHECK(state IN ('pending','queued','waiting_approval','running','coalesced','skipped','skipped_expired','skipped_obsolete','cancelled','denied','blocked_stale','succeeded','failed','interrupted','needs_reconciliation')),
 runId TEXT UNIQUE REFERENCES runs(id),
 epochs TEXT,
 startedAt INTEGER,
 reason TEXT NOT NULL DEFAULT '',
 UNIQUE(scheduleId,scheduledForUTC)
);
CREATE INDEX occurrences_project ON schedule_occurrences(projectId,scheduleId,scheduledForUTC);
`;
