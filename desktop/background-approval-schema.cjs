// Versioned exact-action checkpoints; deliberately stores no approval/grant.
module.exports=`CREATE TABLE background_approvals(
 id TEXT PRIMARY KEY,
 occurrenceId TEXT NOT NULL UNIQUE REFERENCES schedule_occurrences(id),
 projectId TEXT NOT NULL REFERENCES projects(folder),
 digest TEXT NOT NULL,
 payload TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('waiting_approval','responding','dispatched','succeeded','denied','cancelled','invalidated','unknown')),
 reason TEXT NOT NULL DEFAULT ''
);`;
