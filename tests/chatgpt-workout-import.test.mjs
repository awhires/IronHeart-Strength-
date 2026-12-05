import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {exercises} from '../server/seed.mjs';
import {trackingExercises} from '../shared/tracking.mjs';
import {conditioningExercises} from '../shared/conditioning-library.mjs';
import {createFixture} from '../shared/ai/fixtures.mjs';
import {prepareBlocks} from '../shared/workout-blocks.mjs';
import {parseChatGPTWorkoutImport,applyWorkoutImportMappings,validateMappedWorkoutImport,chatGPTWorkoutImportEnvelope} from '../shared/chatgpt-workout-import.mjs';

const library=[...exercises,...trackingExercises,...conditioningExercises];
const envelope=draft=>JSON.stringify(chatGPTWorkoutImportEnvelope(draft));
function hybrid(weeks=6){
 const draft=createFixture();draft.schemaVersion=2;draft.program.name='ChatGPT Hybrid Example';draft.program.goal='Strength and conditioning';draft.program.weeks=weeks;
 draft.program.plan=Array.from({length:weeks},(_,wi)=>({week:wi+1,sessions:[
  {name:'Strength + Metcon',day:1,maxDurationMinutes:75,coachNotes:'Keep technique crisp.',exercises:[{...structuredClone(draft.program.plan[0].sessions[0].exercises[0]),exerciseId:'bench',exerciseName:'Bench Press',sets:5,reps:5,setBlocks:[{sets:3,reps:5,loadMode:'athlete_selected',load:null,loadUnit:'lbs',loadDelta:null,percent1RM:null,referenceExerciseId:null,referenceExerciseName:null,reference1RM:null,referenceLoad:null,effortMode:'none',rpe:null,rir:null,rest:120,tempo:null,increment:5,notes:'',progressionInstructions:''},{sets:2,reps:3,loadMode:'athlete_selected',load:null,loadUnit:'lbs',loadDelta:null,percent1RM:null,referenceExerciseId:null,referenceExerciseName:null,reference1RM:null,referenceLoad:null,effortMode:'none',rpe:null,rir:null,rest:120,tempo:null,increment:5,notes:'Back-off',progressionInstructions:''}]},{...structuredClone(draft.program.plan[0].sessions[0].exercises[1]),exerciseId:'row',exerciseName:'Bent-over Barbell Row'}],blocks:[{id:`super-${wi}`,type:'Strength',name:'A1/A2 Superset',exerciseIndexes:[0,1],superset:true,supersetNotes:'Alternate movements.',restSeconds:90},{id:`metcon-${wi}`,type:'Metcon',name:'Conditioning',metcon:{name:'Short AMRAP',scoreType:'AMRAP',scoreMode:'rounds_reps',format:'standard',benchmark:false,repScheme:[],movements:[{exerciseId:'burpees',exerciseName:'Burpees',reps:8}],rounds:null,durationSeconds:600,intervalSeconds:null,timeCapSeconds:null,workSeconds:null,restSeconds:null,notes:''}}]},
  {name:'Run Intervals',day:3,maxDurationMinutes:60,coachNotes:'Assessment-derived target; coach confirms source.',exercises:[{exerciseId:'outdoor-running',exerciseName:'Outdoor Running',trackingType:'running',intervalCount:6,restSeconds:0,metrics:{distance:null,distanceUnit:'mi',paceUnit:'mi',durationSeconds:null,paceSeconds:null},intervals:[{rounds:6,work:{durationSeconds:120,paceSeconds:300,paceUnit:'mi'},segments:[{kind:'work',label:'Work',metrics:{durationSeconds:120,paceSeconds:300,paceUnit:'mi'}}],recovery:{durationSeconds:90},recoveryAfterFinal:false,recoveryRule:{preset:'threshold',recoveryPerWork:0.75,workDurationSeconds:120}}],paceMethod:{type:'assessment',source:'six_minute',category:'vo2Intervals',unit:'mi',locked:false},notes:'',progressionInstructions:'Progress only after review.'}],blocks:[{id:`cardio-${wi}`,type:'Cardio',name:'Running intervals',exerciseIndexes:[0]}]}
 ]}));
 return draft;
}
function firstExerciseAs(draft,name,id=null){
 const target=draft.program.plan[0].sessions[0].exercises[0];target.exerciseName=name;target.exerciseId=id;
 return target;
}

test('versioned import accepts complete six-week hybrid with grouped sets, superset, interval recovery and assessment pace',()=>{
 const before=hybrid(),result=parseChatGPTWorkoutImport(envelope(before),library);
 assert.equal(result.draft.program.plan.length,6);assert.deepEqual(result.unresolved,[]);
 assert.equal(result.draft.program.plan[0].sessions[0].exercises[0].setBlocks.length,2);
 assert.equal(result.draft.program.plan[0].sessions[0].blocks[0].superset,true);
 const run=result.draft.program.plan[0].sessions[1].exercises[0];assert.equal(run.intervals[0].recoveryRule.recoveryPerWork,.75);assert.equal(run.paceMethod.source,'six_minute');
 const validation=validateMappedWorkoutImport(result.draft,library);assert.equal(validation.canApprove,true,JSON.stringify(validation.findings));
 assert.equal(before.status,'draft');assert.equal(before.athleteId,null);
});
test('malformed or incompatible envelopes are rejected without mutation',()=>{
 assert.throws(()=>parseChatGPTWorkoutImport('{oops',library),/Invalid JSON/);
 const wrong=hybrid();assert.throws(()=>parseChatGPTWorkoutImport(JSON.stringify({format:'iron-heart-strength-workout',version:2,draft:wrong}),library),/version 2/);
 const assigned=hybrid();assigned.athleteId='athlete-1';assert.throws(()=>parseChatGPTWorkoutImport(JSON.stringify({format:'iron-heart-strength-workout',version:1,draft:assigned}),library),/cannot target an athlete/);
 const published=hybrid();published.status='approved';assert.throws(()=>parseChatGPTWorkoutImport(JSON.stringify({format:'iron-heart-strength-workout',version:1,draft:published}),library),/status "draft"/);
});
test('unknown library exercises remain explicit and can only be mapped by coach choice',()=>{
 const draft=hybrid(1);draft.program.plan[0].sessions[0].exercises[0].exerciseId=null;draft.program.plan[0].sessions[0].exercises[0].exerciseName='Bench Press (unknown alias)';
 const parsed=parseChatGPTWorkoutImport(envelope(draft),library);assert.ok(parsed.unresolved.some(x=>x.path==='/program/plan/0/sessions/0/exercises/0'));
 assert.doesNotThrow(()=>applyWorkoutImportMappings(parsed.draft,{["/program/plan/0/sessions/0/exercises/0"]:''},library));
 const path='/program/plan/0/sessions/0/exercises/0',mapped=applyWorkoutImportMappings(parsed.draft,{[path]:'bench'},library);
 assert.equal(mapped.program.plan[0].sessions[0].exercises[0].exerciseName,'Bench Press');
 const validation=validateMappedWorkoutImport(mapped,library);assert.equal(validation.counts.error,0,JSON.stringify(validation.findings));
});
test('normalizes abbreviations, punctuation, hyphenation and singular/plural without changing the movement',()=>{
 const cases=[
  ['DB Bench Press','db-bench','Dumbbell Bench Press','normalized'],
  ['Bench-Press, DB','db-bench','Dumbbell Bench Press','normalized'],
  ['Pull-ups','pullup','Pull-up','normalized'],
  ['Push-ups','pushup-standard','Standard Push-up','alias']
 ];
 for(const [input,id,name,level] of cases){
  const draft=hybrid(1);firstExerciseAs(draft,input);
  const parsed=parseChatGPTWorkoutImport(envelope(draft),library.filter(item=>item.id===id));
  const result=parsed.draft.program.plan[0].sessions[0].exercises[0];
  assert.equal(result.exerciseId,id,input);assert.equal(result.exerciseName,name,input);
  assert.equal(parsed.matched.find(item=>item.path.endsWith('/exercises/0')).matchLevel,level,input);
 }
 const custom={id:'coach-bb-bench',name:'Barbell Bench Press',region:'Upper body',equipment:'Barbell',pattern:'Push',cues:'Custom coach exercise.',video:''};
 const bb=hybrid(1);firstExerciseAs(bb,'BB Bench Press');
 const result=parseChatGPTWorkoutImport(envelope(bb),[custom]);
 assert.equal(result.draft.program.plan[0].sessions[0].exercises[0].exerciseId,custom.id);
 assert.equal(result.draft.program.plan[0].sessions[0].exercises[0].exerciseName,custom.name);
 const kb={id:'coach-kb-squat',name:'Kettlebell Goblet Squat',region:'Lower body',equipment:'Kettlebell',pattern:'Squat',cues:'Custom.',video:''};
 const kbDraft=hybrid(1);firstExerciseAs(kbDraft,'KB Goblet Squats');
 const kbResult=parseChatGPTWorkoutImport(envelope(kbDraft),[kb]);
 assert.equal(kbResult.draft.program.plan[0].sessions[0].exercises[0].exerciseId,kb.id);
 const farmer={id:'coach-farmer-carry',name:'Farmer Carry',region:'Core',equipment:'Bodyweight',pattern:'Carry',cues:'Custom.',video:''};
 const farmerDraft=hybrid(1);firstExerciseAs(farmerDraft,"Farmer's Carry");
 const farmerResult=parseChatGPTWorkoutImport(envelope(farmerDraft),[farmer]);
 assert.equal(farmerResult.draft.program.plan[0].sessions[0].exercises[0].exerciseId,farmer.id);
});
test('Zercher lunge variants map only to the custom Zercher movement and never a regular lunge',()=>{
 const zercher={id:'coach-zercher-lunge',name:'Zercher Lunge',region:'Lower body',equipment:'Barbell',pattern:'Lunge',cues:'Custom.',video:''};
 const draft=hybrid(1),target=firstExerciseAs(draft,'Zercher Lunges');target.sets=4;target.reps=6;target.load=135;
 const parsed=parseChatGPTWorkoutImport(envelope(draft),[...library,zercher]);
 const matched=parsed.draft.program.plan[0].sessions[0].exercises[0];
 assert.equal(matched.exerciseId,zercher.id);assert.equal(matched.exerciseName,zercher.name);
 assert.deepEqual([matched.sets,matched.reps,matched.load],[4,6,135]);
 const withoutCustom=parseChatGPTWorkoutImport(envelope(draft),library);
 assert.equal(withoutCustom.draft.program.plan[0].sessions[0].exercises[0].exerciseId,null);
 assert.ok(withoutCustom.unresolved[0].candidates.some(item=>item.id==='lunge'));
});
test('generic Deadlift maps to Conventional Deadlift only when the supplied library makes it unambiguous',()=>{
 const draft=hybrid(1);firstExerciseAs(draft,'Deadlift');
 const conventional=library.find(item=>item.id==='deadlift');
 const unambiguous=parseChatGPTWorkoutImport(envelope(draft),[conventional]);
 assert.equal(unambiguous.draft.program.plan[0].sessions[0].exercises[0].exerciseId,'deadlift');
 assert.equal(unambiguous.matched[0].matchLevel,'alias');
 const ambiguous=parseChatGPTWorkoutImport(envelope(draft),library);
 assert.equal(ambiguous.draft.program.plan[0].sessions[0].exercises[0].exerciseId,null);
 assert.equal(ambiguous.unresolved.length,1);
});
test('four-week repeated unknown name asks once and applies the coach mapping without changing prescriptions',()=>{
 const draft=hybrid(4),custom={id:'coach-custom-press',name:'Coach Custom Press',region:'Upper body',equipment:'Machine',pattern:'Push',cues:'Custom.',video:''};
 for(const week of draft.program.plan){const item=week.sessions[0].exercises[0];item.exerciseId=null;item.exerciseName='My Custom Press';item.sets=week.week+2;item.reps=5;item.load=100+week.week;item.notes=`Week ${week.week} notes`;}
 const parsed=parseChatGPTWorkoutImport(envelope(draft),[...library,custom]);
 assert.equal(parsed.unresolved.length,1);assert.equal(parsed.unresolved[0].paths.length,4);
 const mapped=applyWorkoutImportMappings(parsed.draft,{[parsed.unresolved[0].key]:custom.id},[...library,custom],parsed.unresolved);
 for(const week of mapped.program.plan){const item=week.sessions[0].exercises[0];assert.equal(item.exerciseId,custom.id);assert.equal(item.exerciseName,custom.name);assert.equal(item.sets,week.week+2);assert.equal(item.reps,5);assert.equal(item.load,100+week.week);assert.equal(item.notes,`Week ${week.week} notes`);}
});
test('ambiguous library names require manual confirmation rather than selecting equipment or variation silently',()=>{
 const draft=hybrid(1);firstExerciseAs(draft,'Suitcase Carries');
 const parsed=parseChatGPTWorkoutImport(envelope(draft),library);
 assert.equal(parsed.unresolved.length,1);assert.equal(parsed.unresolved[0].candidates.length,2);
 const selected=parsed.unresolved[0].candidates.find(item=>item.id==='suitcase-kb');
 const mapped=applyWorkoutImportMappings(parsed.draft,{[parsed.unresolved[0].key]:selected.id},library,parsed.unresolved);
 assert.equal(mapped.program.plan[0].sessions[0].exercises[0].exerciseId,'suitcase-kb');
});
test('invalid blocks remain visible as validation errors and are not silently repaired',()=>{
 const draft=hybrid(1);draft.program.plan[0].sessions[0].blocks[0].exerciseIndexes=[0];
 const parsed=parseChatGPTWorkoutImport(envelope(draft),library);assert.ok(parsed.validation.findings.some(x=>x.code==='INVALID_WORKOUT_BLOCK'||x.code==='INVALID_SUPERSET'));
 assert.throws(()=>prepareBlocks([{id:'bad',type:'Metcon',name:'Missing score'}],[ ],library),/Metcon|movements|scoring/i);
});
test('import helper is pure and returns an unapproved draft; it performs no athlete/program writes',()=>{
 const draft=hybrid(1),result=parseChatGPTWorkoutImport(envelope(draft),library);
 assert.equal(result.draft.status,'draft');assert.equal(result.draft.athleteId,null);assert.equal(result.draft.sourceProgramId,null);
 assert.equal(Object.hasOwn(result,'assignment'),false);assert.equal(Object.hasOwn(result,'savedProgram'),false);
});
test('documented six-week hybrid JSON remains importable and keeps its no-baseline warnings',()=>{
 const json=readFileSync(new URL('../docs/examples/chatgpt-hybrid-6-week-v1.json',import.meta.url),'utf8');
 const result=parseChatGPTWorkoutImport(json,library);
 assert.equal(result.draft.program.plan.length,6);assert.equal(result.unresolved.length,0);assert.equal(result.validation.counts.error,0);
 assert.ok(result.validation.findings.some(f=>f.code==='MISSING_REFERENCE_1RM'),'example should explain that no estimated weight is invented without a baseline');
});
