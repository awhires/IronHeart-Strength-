import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeTrainingQuestion} from '../shared/phase3.mjs';

const library=[{id:'db',name:'Dumbbell Bench Press',trackingType:'strength'},{id:'bb',name:'Barbell Bench Press',trackingType:'strength'}];
const log=(id,date,source,exerciseId='db',load=100)=>({id,workoutDate:date,source,status:'completed',sessionName:id,exercises:[{exerciseId,sets:[{reps:5,load,loadUnit:'lbs',completed:true},{reps:99,load:999,completed:false}]}]});
const logs=[log('assigned','2026-10-01','assigned'),log('journal','2026-12-18','tracker', 'db',110),log('old','2026-08-01','tracker'),log('other','2026-12-10','tracker','bb')];
const ask=question=>analyzeTrainingQuestion({question,logs,library,now:new Date('2026-12-19T12:00:00Z')});
test('history searches assigned and journal records using actual sets, aliases and rolling dates',()=>{
 const result=ask('List all DB Bench Press workouts in the past 3 months');
 assert.equal(result.deterministic,true);
 assert.deepEqual(result.evidence[0].sessions.map(s=>s.id),['assigned','journal']);
 assert.deepEqual(result.evidence[0].sessions.map(s=>s.source),['assigned','journal']);
 assert.equal(result.evidence[0].sessions[1].exercises[0].sets.length,1);
 assert.match(result.answer,/2026-12-18.*110 lbs × 5 reps/);
 assert.doesNotMatch(result.answer,/999|99 reps/);
});
test('history searches beyond 500 records and retains distinct exercises',()=>{
 const many=[log('first','2026-01-01','assigned'),...Array.from({length:501},(_,i)=>log('other'+i,'2026-12-01','tracker','bb'))];
 const result=analyzeTrainingQuestion({question:'Show all DB Bench Press workouts',logs:many,library});
 assert.deepEqual(result.evidence[0].sessions.map(s=>s.id),['first']);
});
test('existing exact rep queries still use actual sets and missing ranges return no results',()=>{
 assert.equal(ask('Heaviest 5 rep DB Bench Press').evidence[0].actualLoad,110);
 assert.equal(ask('List DB Bench Press workouts from 2025-01-01 to 2025-02-01').evidence[0].kind,'insufficient_data');
});

test('oversized date ranges cannot overflow calendar arithmetic',()=>{
 const result=ask('List DB Bench Press workouts in the past 999999999999999999999 years');
 assert.equal(result.evidence[0].sessions.length,3);
 assert.equal(result.evidence[0].dateRange.start,'0001-01-01');
});
