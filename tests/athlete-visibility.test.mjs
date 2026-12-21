import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarDay,currentProgramWeek,visibleProgramWeeks,canViewWeek,athleteAssignmentView,assignmentDay,discoverProgramView,canUseBenchmark} from '../shared/athlete-visibility.mjs';

const assignment={id:'a',athleteId:'one',startDate:'2026-12-14',schedule:{startDate:'2026-12-14',dates:{'1:0':'2026-12-15','2:0':'2026-12-22','3:0':'2026-12-29'}},plan:Array.from({length:5},(_,i)=>({week:i+1,sessions:[{name:'Session '+(i+1),day:1,exercises:[{exerciseId:'bench',load:100+i}]}]}))};
test('rolling visibility advances at local week boundaries including DST and year change',()=>{
 assert.equal(calendarDay(new Date('2026-12-21T02:00:00Z'),'America/Chicago'),'2026-12-20');
 assert.equal(assignmentDay({...assignment,timeZone:'America/Chicago'},new Date('2026-12-21T02:00:00Z')),'2026-12-20');
 assert.equal(currentProgramWeek(assignment,'2026-12-20'),1);
 assert.deepEqual(visibleProgramWeeks(assignment,'2026-12-21').map(w=>w.week),[2,3]);
 assert.deepEqual(visibleProgramWeeks(assignment,'2027-01-04').map(w=>w.week),[4,5]);
 assert.equal(canViewWeek(assignment,4,'2026-12-21'),false);
 assert.equal(currentProgramWeek({...assignment,schedule:{startDate:'2026-03-02'}},'2026-03-09'),2);
});
test('projection removes future prescriptions, dates and recommendations without mutating assignments',()=>{
 const original=structuredClone(assignment);
 const personalized={...assignment,visibilityWeeks:1,recommendations:{'1:0':['private'],'2:0':['future']}};
 const view=athleteAssignmentView(personalized,'2026-12-15');
 assert.deepEqual(view.visibleWeeks,[1]);
 assert.equal(view.plan[0].sessions[0].exercises[0].load,100);
 assert.deepEqual(view.plan[1].sessions,[]);
 assert.deepEqual(view.schedule.dates,{'1:0':'2026-12-15'});
 assert.deepEqual(Object.keys(view.recommendations),['1:0']);
 assert.deepEqual(assignment,original);
 assert.equal(discoverProgramView({id:'p',weeks:5,plan:assignment.plan}).sessions[0].exercises.length,0);
 assert.equal(athleteAssignmentView({...personalized,sessions:assignment.plan[4].sessions},'2026-12-15').sessions,undefined,'legacy template sessions cannot bypass the window');
});

test('benchmark access permits visible weeks and recorded past benchmarks only',()=>{
 const a={...assignment,programId:'p'},benchmark={id:'b',programId:'p',week:3};
 assert.equal(canUseBenchmark(a,benchmark,'2026-12-15'),false);
 assert.equal(canUseBenchmark(a,benchmark,'2026-12-21'),true);
 assert.equal(canUseBenchmark(a,benchmark,'2027-01-04',[{athleteId:'other',benchmarkId:'b'}]),false);
 assert.equal(canUseBenchmark(a,benchmark,'2027-01-04',[{athleteId:'one',benchmarkId:'b'}]),true);
});

test('coach visibility setting and personalized sessions are preserved across transitions',()=>{
 const a=structuredClone(assignment);
 a.visibilityWeeks=3;
 a.plan[2].sessions[0].exercises[0].load=123;
 const before=structuredClone(a);
 assert.deepEqual(athleteAssignmentView(a,'2026-12-20').visibleWeeks,[1,2,3]);
 const next=athleteAssignmentView(a,'2026-12-21');
 assert.deepEqual(next.visibleWeeks,[2,3,4]);
 assert.equal(next.plan[2].sessions[0].exercises[0].load,123);
 assert.equal(next.plan[0].sessions.length,0);
 assert.deepEqual(a,before);
 assert.equal(currentProgramWeek({startDate:'2026-12-16'},'2026-12-21'),2,'legacy weeks use Monday schedule boundaries');
 assert.equal(currentProgramWeek({...a,schedule:{startDate:'2026-12-16'}},'2026-12-21'),1,'athlete schedule starts the seven-day cycle');
});
