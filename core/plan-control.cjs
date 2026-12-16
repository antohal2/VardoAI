'use strict';
const limits=Object.freeze({steps:8,attempts:2,revisions:2,attemptMs:120000,launchMs:300000});
function deadline(now,until=Infinity){return Math.min(now+limits.attemptMs,until)}
function admit(op,version,attempts){
 if(op==='start'&&attempts>=limits.attempts)throw Error('Исчерпаны две попытки шага.');
 if(op==='save'&&version>limits.revisions)throw Error('Исчерпаны два пересмотра плана.');
}
module.exports={limits,deadline,admit};
