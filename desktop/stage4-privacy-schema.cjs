'use strict';
// One numbered migration. Project only attested Core completions, never the
// prompt, event payload, source path, mutable project default or result bytes.
const projectFacts = filter => `INSERT INTO privacy_facts(project,run,seq,at,recipient,fact)
 SELECT r.folder,e.run,e.seq,CAST(round(unixepoch(e.detail->>'$.at','subsec')*1000) AS INTEGER),h.detail->>'$.connectionId',e.detail->>'$.type'
 FROM events e JOIN runs r ON r.id=e.run JOIN events h ON h.run=e.run AND h.seq<e.seq
 AND h.type IN ('v1:Run','background-v1:Run') AND h.type=replace(e.type,'AdapterEvent','Run')
 WHERE ${filter} AND CASE WHEN json_valid(e.detail) AND json_valid(h.detail) THEN
 e.type IN ('v1:AdapterEvent','background-v1:AdapterEvent') AND e.detail->>'$.kind'='AdapterEvent'
 AND e.detail->>'$.version'=1 AND h.detail->>'$.kind'='Run' AND h.detail->>'$.version'=1
 AND h.detail->>'$.connectionId' IN ('lmstudio','codex-subscription')
 AND h.detail->>'$.projectId'=r.folder AND e.detail->>'$.projectId'=r.folder
 AND h.detail->>'$.runId'=e.run AND e.detail->>'$.runId'=e.run
 AND length(e.run)=36 AND e.run NOT GLOB '*[^a-fA-F0-9-]*'
 AND length(h.detail->>'$.sessionId')=36 AND h.detail->>'$.sessionId'=e.detail->>'$.sessionId'
 AND h.detail->>'$.contextEpoch'=e.detail->>'$.contextEpoch' AND h.detail->>'$.capabilityEpoch'=e.detail->>'$.capabilityEpoch'
 AND e.detail->>'$.type' IN ('provider_completed','tool_call_requested') AND unixepoch(e.detail->>'$.at','subsec') IS NOT NULL
 ELSE 0 END ON CONFLICT(project,run,seq) DO NOTHING;`;
module.exports=`CREATE TABLE privacy_policy(project TEXT PRIMARY KEY REFERENCES projects(folder), localOnly INTEGER NOT NULL CHECK(localOnly IN(0,1)), days INTEGER NOT NULL CHECK(days IN(0,7,30,90)), revision INTEGER NOT NULL);
CREATE TABLE privacy_facts(project TEXT NOT NULL REFERENCES projects(folder),run TEXT NOT NULL,seq INTEGER NOT NULL,at INTEGER NOT NULL,recipient TEXT NOT NULL CHECK(recipient IN('lmstudio','codex-subscription')),fact TEXT NOT NULL CHECK(fact IN('provider_completed','tool_call_requested')), PRIMARY KEY(project,run,seq));
CREATE INDEX privacy_project_time ON privacy_facts(project,at,run,seq);
CREATE INDEX privacy_recipient_time ON privacy_facts(project,recipient,at,run,seq);
CREATE INDEX privacy_header ON events(run,type,seq) WHERE type IN ('v1:Run','background-v1:Run');
${projectFacts("e.type IN ('v1:AdapterEvent','background-v1:AdapterEvent')")}
CREATE TRIGGER privacy_observe AFTER INSERT ON events WHEN NEW.type IN ('v1:AdapterEvent','background-v1:AdapterEvent') BEGIN
${projectFacts('e.run=NEW.run AND e.seq=NEW.seq')}END;`;
