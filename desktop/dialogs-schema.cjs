module.exports=`
CREATE TABLE IF NOT EXISTS local_connections(id TEXT PRIMARY KEY,project TEXT NOT NULL REFERENCES projects(folder),model TEXT NOT NULL,origin TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS project_dialog_defaults(project TEXT PRIMARY KEY REFERENCES projects(folder),connection TEXT NOT NULL REFERENCES local_connections(id));
CREATE TABLE IF NOT EXISTS dialogs(id TEXT PRIMARY KEY,project TEXT NOT NULL REFERENCES projects(folder),connection TEXT REFERENCES local_connections(id),legacy INTEGER NOT NULL CHECK(legacy IN (0,1)),created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS dialog_selection(project TEXT PRIMARY KEY REFERENCES projects(folder),dialog TEXT NOT NULL REFERENCES dialogs(id));
CREATE TABLE IF NOT EXISTS run_dialog_bindings(run TEXT PRIMARY KEY REFERENCES runs(id),dialog TEXT NOT NULL REFERENCES dialogs(id),connection TEXT REFERENCES local_connections(id),model TEXT,origin TEXT);
-- Old history has no trustworthy endpoint. It is intentionally inert, never
-- reconstructed from the project's mutable/default connection or Run model.
INSERT OR IGNORE INTO dialogs SELECT 'legacy:'||folder,folder,NULL,1,0 FROM projects WHERE EXISTS(SELECT 1 FROM runs WHERE runs.folder=projects.folder);
INSERT OR IGNORE INTO run_dialog_bindings SELECT id,'legacy:'||folder,NULL,NULL,NULL FROM runs WHERE EXISTS(SELECT 1 FROM dialogs WHERE dialogs.id='legacy:'||runs.folder);
INSERT OR IGNORE INTO local_connections SELECT 'legacy-connection:'||project,project,model,'http://127.0.0.1:1234' FROM project_connections;
INSERT OR IGNORE INTO project_dialog_defaults SELECT project,'legacy-connection:'||project FROM project_connections;
CREATE TRIGGER IF NOT EXISTS local_connections_immutable_update BEFORE UPDATE ON local_connections BEGIN SELECT RAISE(ABORT,'IMMUTABLE_CONNECTION'); END;
CREATE TRIGGER IF NOT EXISTS local_connections_immutable_delete BEFORE DELETE ON local_connections BEGIN SELECT RAISE(ABORT,'IMMUTABLE_CONNECTION'); END;
CREATE TRIGGER IF NOT EXISTS dialogs_immutable_update BEFORE UPDATE ON dialogs BEGIN SELECT RAISE(ABORT,'IMMUTABLE_DIALOG'); END;
CREATE TRIGGER IF NOT EXISTS dialogs_immutable_delete BEFORE DELETE ON dialogs BEGIN SELECT RAISE(ABORT,'IMMUTABLE_DIALOG'); END;
CREATE TRIGGER IF NOT EXISTS run_binding_immutable_update BEFORE UPDATE ON run_dialog_bindings BEGIN SELECT RAISE(ABORT,'IMMUTABLE_RUN_BINDING'); END;
CREATE TRIGGER IF NOT EXISTS run_binding_immutable_delete BEFORE DELETE ON run_dialog_bindings BEGIN SELECT RAISE(ABORT,'IMMUTABLE_RUN_BINDING'); END;
`;