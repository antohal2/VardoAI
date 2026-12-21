'use strict';
// Definition calculation only: no timers, queue, provider, or tool dispatch.
const keys='connection,date,enabled,maxLateness,missedPolicy,model,prompt,recurrence,time,timezone,tools,weekdays';
const formatters=new Map();
function formatter(zone){if(!formatters.has(zone)){if(formatters.size>=64)formatters.clear();formatters.set(zone,new Intl.DateTimeFormat('en-CA',{timeZone:zone,calendar:'iso8601',numberingSystem:'latn',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}))}return formatters.get(zone)}
function parts(ms,zone){const p=Object.fromEntries(formatter(zone).formatToParts(ms).filter(p=>p.type!=='literal').map(p=>[p.type,Number(p.value)]));return p}
const epoch=p=>Date.UTC(p.year,p.month-1,p.day,p.hour??0,p.minute??0,p.second??0);
const dateString=p=>`${String(p.year).padStart(4,'0')}-${String(p.month).padStart(2,'0')}-${String(p.day).padStart(2,'0')}`;
function validateDefinition(d){
 if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).sort().join()!==keys)throw Error('INVALID_SCHEDULE_FIELDS');
 if(!['once','daily','weekdays','selected_weekdays'].includes(d.recurrence)||typeof d.enabled!=='boolean')throw Error('INVALID_RECURRENCE');
 // Reject fixed-offset syntax and locale-dependent abbreviations; UTC is an IANA link.
 if(typeof d.timezone!=='string'||d.timezone.length>100||!(/^[A-Za-z_]+(?:\/[A-Za-z0-9_+\-]+)+$/.test(d.timezone)||d.timezone==='UTC'))throw Error('INVALID_IANA_ZONE');
 try{formatter(d.timezone)}catch{throw Error('INVALID_IANA_ZONE')}
 if(typeof d.time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time))throw Error('INVALID_LOCAL_TIME');
 if(d.recurrence==='once'){
  if(typeof d.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d.date)||Number(d.date.slice(0,4))<1970||Number(d.date.slice(0,4))>9998||new Date(d.date+'T00:00:00Z').toISOString().slice(0,10)!==d.date)throw Error('INVALID_LOCAL_DATE');
 }else if(d.date!==null)throw Error('UNEXPECTED_DATE');
 if(!Array.isArray(d.weekdays)||d.weekdays.some(x=>!Number.isInteger(x)||x<1||x>7)||new Set(d.weekdays).size!==d.weekdays.length||(d.recurrence==='selected_weekdays'?d.weekdays.length===0:d.weekdays.length!==0))throw Error('INVALID_WEEKDAYS');
 for(const field of ['prompt','connection','model'])if(typeof d[field]!=='string'||!d[field].trim()||d[field].length>(field==='prompt'?10000:200))throw Error('INVALID_SCHEDULE_'+field.toUpperCase());
 if(!Array.isArray(d.tools)||d.tools.length>100||d.tools.some(x=>typeof x!=='string'||!x.trim()||x.length>200)||new Set(d.tools).size!==d.tools.length)throw Error('INVALID_TOOLS');
 if(!['coalesce_latest','skip'].includes(d.missedPolicy)||(d.maxLateness!==null&&(!Number.isSafeInteger(d.maxLateness)||d.maxLateness<0)))throw Error('INVALID_LATENESS');
 return structuredClone(d);
}
function candidates(date,time,zone){
 const target=Date.parse(date+'T'+time+':00Z'),offsets=new Set();
 // Sample both sides of civil transitions (including 24h date-line jumps).
 // Round-trip each candidate; gaps have none, folds choose the earliest UTC.
 for(let h=-48;h<=48;h+=6){const t=target+h*3600000;offsets.add(epoch(parts(t,zone))-t)}
 return [...offsets].map(o=>target-o).filter(t=>epoch(parts(t,zone))===target).sort((a,b)=>a-b);
}
function nextDue(definition,after){
 const d=validateDefinition(definition);
 if(!Number.isSafeInteger(after)||after<Date.parse('1970-01-01T00:00Z')||after>Date.parse('9998-12-30T00:00Z'))throw Error('INVALID_CALCULATION_CLOCK');
 if(!d.enabled)return null;
 const start=Date.parse(dateString(parts(after,d.timezone))+'T00:00:00Z');
 for(let i=0;i<370;i++){
  const day=new Date(start+i*86400000),date=d.recurrence==='once'?d.date:day.toISOString().slice(0,10),weekday=day.getUTCDay()||7;
  if(d.recurrence==='weekdays'&&weekday>5||d.recurrence==='selected_weekdays'&&!d.weekdays.includes(weekday))continue;
  const first=candidates(date,d.time,d.timezone)[0];
  if(first>after)return {scheduledForUTC:new Date(first).toISOString(),localDate:date,localTime:d.time,timezone:d.timezone,offsetMinutes:(Date.parse(date+'T'+d.time+':00Z')-first)/60000};
  if(d.recurrence==='once')return null;
 }
 throw Error('NO_FUTURE_SLOT_WITHIN_370_DAYS');
}
// Project routes are unique by project, canonical origin and model. Never
// reinterpret an older 'lmstudio' definition as a project connection.
function localTarget(store,project,d){
 const origin='http://127.0.0.1:1234';
 const route=d.connection==='lmstudio:project'
  ?store.dialogState(project).connections.find(c=>c.origin===origin&&c.model===d.model)
  :d.connection==='lmstudio'&&store.project(project).connection?.id===d.model?{origin,model:d.model}:null;
 if(!route)return null;
 store.checkCatalogModel?.(project,route);
 return route;
}
function localProject(store,project,d){
 const p=store.project(project);
 if(d.connection!=='lmstudio:project')return p;
 const route=localTarget(store,project,d);
 if(!route)throw Object.assign(Error('MODEL_CHANGED'),{code:'MODEL_CHANGED'});
 return {...p,connection:{id:route.model}};
}
module.exports={validateDefinition,nextDue,localTarget,localProject};
