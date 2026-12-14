const fs=require('node:fs');
const path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const hash=data=>createHash('sha256').update(data).digest('hex');
const baseline={projects:'folder TEXT PRIMARY KEY',selection:'id INTEGER PRIMARY KEY,folder TEXT',runs:'id TEXT PRIMARY KEY,folder TEXT,prompt TEXT,model TEXT,file TEXT,status TEXT,result TEXT,created INTEGER',events:'run TEXT NOT NULL,seq INTEGER NOT NULL,type TEXT NOT NULL,detail TEXT NOT NULL,PRIMARY KEY(run,seq)',epochs:'folder TEXT PRIMARY KEY,contextEpoch INTEGER NOT NULL,capabilityEpoch INTEGER NOT NULL'};
const migrations=[Object.entries(baseline).map(([name,cols])=>`CREATE TABLE IF NOT EXISTS ${name}(${cols});`).join('\n'),'CREATE TABLE preferences(key TEXT PRIMARY KEY,value INTEGER NOT NULL);', `CREATE TABLE project_connections(project TEXT PRIMARY KEY REFERENCES projects(folder), model TEXT NOT NULL);\nCREATE TABLE project_roots(project TEXT NOT NULL REFERENCES projects(folder), folder TEXT NOT NULL, dev TEXT NOT NULL, ino TEXT NOT NULL, enabled INTEGER NOT NULL CHECK(enabled IN (0,1)), PRIMARY KEY(project,folder));\nCREATE TABLE project_sources(id TEXT PRIMARY KEY, project TEXT NOT NULL, root TEXT NOT NULL, file TEXT NOT NULL, enabled INTEGER NOT NULL CHECK(enabled IN (0,1)), UNIQUE(project,root,file), FOREIGN KEY(project,root) REFERENCES project_roots(project,folder));`, `CREATE TABLE tool_policies(id TEXT PRIMARY KEY, project TEXT REFERENCES projects(folder), tool TEXT NOT NULL, scope TEXT NOT NULL, resource TEXT NOT NULL, decision TEXT NOT NULL CHECK(decision IN ('allow','ask','deny')));\nCREATE TABLE autonomy(project TEXT PRIMARY KEY REFERENCES projects(folder), mode TEXT NOT NULL CHECK(mode IN ('rules','confirm','autonomous')));`, `CREATE TABLE proposal_receipts(run TEXT PRIMARY KEY REFERENCES runs(id),project TEXT NOT NULL REFERENCES projects(folder),payload TEXT NOT NULL);`];
migrations.push(require('./memory-schema.cjs'));
migrations.push(require('./memory-modes-schema.cjs'));
migrations.push(require('./schedules-schema.cjs'));
migrations.push('CREATE TABLE policy_action_scopes(id TEXT PRIMARY KEY REFERENCES tool_policies(id) ON DELETE CASCADE, payload TEXT NOT NULL);');
migrations.push(require('./occurrences-schema.cjs'));
migrations.push(require('./background-approval-schema.cjs'));
migrations.push(require('./revocation-schema.cjs'));
migrations.push(require('./background-lifecycle-schema.cjs'));
migrations.push(require('./dialogs-schema.cjs'));
migrations.push('CREATE TABLE installed_settings(project TEXT NOT NULL REFERENCES projects(folder),installation TEXT NOT NULL,revision TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(project,installation,revision));');
migrations.push(require('./tasks-schema.cjs'));
migrations.push(require('./stage4-privacy-schema.cjs'));
function requireThat(ok,message){if(!ok)throw Error(message)}
function integrity(db){requireThat(db.prepare('pragma quick_check').get().quick_check==='ok','SQLite quick_check failed')}
function version(db){return db.prepare('pragma user_version').get().user_version}
function verify(db,v){requireThat(v<=migrations.length,'Unsupported SQLite schema version');if(v){const applied=db.prepare('select version,checksum from migrations order by version').all();requireThat(applied.length===v&&applied.every((r,i)=>r.version===i+1&&r.checksum===hash(migrations[i])),'Migration ledger mismatch')}}
// Online SQLite snapshot. Only internal DB is backed up; external user files are not owned by the app.
function snapshot(db,directory){fs.mkdirSync(directory,{mode:0o700});const dest=path.join(directory,'store.sqlite');db.prepare('VACUUM INTO ?').run(dest);const copy=new DatabaseSync(dest,{readOnly:true});let manifest;try{integrity(copy);manifest={format:1,version:version(copy),sha256:hash(fs.readFileSync(dest)),scope:'database-only',externalResults:copy.prepare("select result from runs where status IN ('Завершено','Создана предложенная редакция') and result<>''").all().map(row=>row.result)}}finally{copy.close()}fs.writeFileSync(dest+'.json',JSON.stringify(manifest,null,2),{flag:'wx',mode:0o600});return dest}
function restore(src,dest){const manifest=JSON.parse(fs.readFileSync(src+'.json'));const data=fs.readFileSync(src);requireThat(manifest.format===1&&hash(data)===manifest.sha256,'Snapshot checksum mismatch');const tmp=path.join(path.dirname(dest),'.vardo-restore-'+randomUUID());fs.writeFileSync(tmp,data,{flag:'wx',mode:0o600});try{const db=new DatabaseSync(tmp,{readOnly:true});try{integrity(db);verify(db,version(db));requireThat(version(db)===manifest.version,'Snapshot version mismatch')}finally{db.close()}fs.linkSync(tmp,dest)}finally{fs.unlinkSync(tmp)}}
function migrate(db,file){let v=version(db);verify(db,v);if(v===0){const listing=db.prepare("select type,name,sql from sqlite_schema where name not like 'sqlite_%'").all();if(listing.length){const normalize=s=>s.toLowerCase().replace(/\s+/g,'').replace('ifnotexists','');requireThat(['projects','selection','runs','events'].every(n=>listing.some(r=>r.name===n))&&listing.every(r=>r.type==='table'&&Object.hasOwn(baseline,r.name)&&normalize(r.sql)===normalize(`create table ${r.name}(${baseline[r.name]})`)),'Unrecognized legacy database')}}
 if(v<migrations.length&&db.prepare("select count(*) n from sqlite_schema where type='table'").get().n)snapshot(db,file+'.pre-migration-'+randomUUID());
 db.exec('pragma foreign_keys=ON; pragma synchronous=FULL; pragma busy_timeout=2000; pragma journal_mode=DELETE;');if(v===migrations.length)return;
 db.exec('begin immediate');try{db.exec('create table if not exists migrations(version INTEGER PRIMARY KEY, checksum TEXT NOT NULL)');while(v<migrations.length){const sql=migrations[v];db.exec(sql);db.prepare('insert into migrations values (?,?)').run(++v,hash(sql));db.exec(`pragma user_version=${v}`)}verify(db,v);db.exec('commit')}catch(e){db.exec('rollback');throw e}}
module.exports={migrate,snapshot,restore};
