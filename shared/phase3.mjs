import {trackingProfile} from './tracking.mjs';
import {cardioMetrics} from './cardio-stats.mjs';
import {convertWeight} from './ai/contract.mjs';
import {workoutDate} from './volume-stats.mjs';
import {scoreText} from './workout-blocks.mjs';
import {initialCardioActuals} from './cardio-logging.mjs';
import {localDateString} from './workout-tracker.mjs';
import {mentionedExercises,normalizedExerciseName} from './exercise-name.mjs';

const dayKey=(value,timeZone='UTC')=>{
  if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value))return value;
  try{return new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));}
  catch{return new Date(value).toISOString().slice(0,10);}
};
const validZone=value=>{try{new Intl.DateTimeFormat('en-US',{timeZone:value});return value;}catch{return 'UTC';}};
const round=(value,n=2)=>Number(value.toFixed(n));
const dateFor=log=>workoutDate(log)||log.createdAt?.slice(0,10)||'';
const norm=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const dateKey=(date)=>date.toISOString().slice(0,10);
const moveDate=(value,days)=>{const date=new Date(`${value}T12:00:00Z`);date.setUTCDate(date.getUTCDate()+days);return dateKey(date);};

function dateWindow(question,timeZone,now){
  const q=norm(question),today=dayKey(now,validZone(timeZone));
  const rolling=q.match(/\b(?:past|last|previous)\s+(\d+)\s+(days?|weeks?|months?|years?)\b/);
  if(rolling){
    const count=Number(rolling[1]),unit=rolling[2],start=new Date(today+'T12:00:00Z');
    // Bound calendar arithmetic to the supported four-digit date range.
    const years=Number(today.slice(0,4))-1;
    const limit=unit.startsWith('year')?years:unit.startsWith('month')?years*12:unit.startsWith('week')?years*52:years*365;
    if(!Number.isSafeInteger(count)||count>limit)return {start:'0001-01-01',end:moveDate(today,1),label:rolling[0]};
    if(unit.startsWith('day')||unit.startsWith('week'))start.setUTCDate(start.getUTCDate()-count*(unit.startsWith('week')?7:1));
    else{const day=start.getUTCDate();start.setUTCDate(1);start.setUTCMonth(start.getUTCMonth()-count*(unit.startsWith('year')?12:1));const endMonth=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,0)).getUTCDate();start.setUTCDate(Math.min(day,endMonth));}
    return {start:dateKey(start),end:moveDate(today,1),label:rolling[0]};
  }
  const range=String(question).match(/\b(?:between|from)\s+(\d{4}-\d{2}-\d{2})\s+(?:and|to|through)\s+(\d{4}-\d{2}-\d{2})\b/i);
  if(range&&range[1]<=range[2])return {start:range[1],end:moveDate(range[2],1),label:`${range[1]} through ${range[2]}`};
  const onDate=String(question).match(/\bon\s+(\d{4}-\d{2}-\d{2})\b/i);
  if(onDate)return {start:onDate[1],end:moveDate(onDate[1],1),label:onDate[1]};
  if(/\b(?:last|this) week\b/.test(q)){
    const mondayOffset=(new Date(`${today}T12:00:00Z`).getUTCDay()+6)%7;
    const currentMonday=moveDate(today,-mondayOffset),start=q.includes('last week')?moveDate(currentMonday,-7):currentMonday;
    return {start,end:moveDate(start,7),label:q.includes('last week')?'last week':'this week'};
  }
  return null;
}

function findExercise(question,library){
  const named=mentionedExercises(question,library);
  if(named.length)return named[0];
  const q=norm(question),qWords=new Set(q.split(' '));
  return library.map(exercise=>{
    const name=norm(exercise.name),words=name.split(' '),matched=words.filter(word=>qWords.has(word)).length;
    const exactPhrase=q===name||q.includes(` ${name} `)||q.startsWith(`${name} `)||q.endsWith(` ${name}`);
    const runningMention=trackingProfile(exercise)==='running'&&/\b(run|running|mile|miles|mi|5k|10k)\b/.test(q);
    const score=exactPhrase?10000+words.length:matched?matched*100-words.length+(runningMention?10:0):runningMention?10:0;
    return {exercise,score,nameLength:words.length};
  }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.nameLength-b.nameLength||norm(a.exercise.name).localeCompare(norm(b.exercise.name)))[0]?.exercise;
}

const REP_WORDS=Object.freeze({one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,single:1,double:2,triple:3});
function exactRepCount(question){
  const q=norm(question);
  const match=q.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|single|double|triple)\s*(?:rep(?:s|etition(?:s)?)?\s*(?:max(?:imum)?|record)?|rm)\b/);
  if(match)return /^\d+$/.test(match[1])?Number(match[1]):REP_WORDS[match[1]];
  const reps=q.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|single|double|triple)\s+reps?\b/);
  if(reps)return /^\d+$/.test(reps[1])?Number(reps[1]):REP_WORDS[reps[1]];
  const colloquial=q.match(/\b(single|double|triple)\b/);
  return colloquial?REP_WORDS[colloquial[1]]:null;
}

const runningProgressQuestion=q=>/\b(?:improv\w*|change\w*|trend\w*|progress\w*|better|faster|slower|getting (?:better|faster|slower)|how (?:am i|is my|has my).*(?:run|running|mile|pace|time)|how.*(?:run|running).*(?:going|doing))\b/.test(q);

function requestedDistance(question){
  const q=norm(question);
  const shortDistance=q.match(/\b(5k|10k)\b/);
  if(shortDistance)return shortDistance[1]==='5k'?{meters:5000,unitMeters:1000,value:5,label:'5 km'}:{meters:10000,unitMeters:1000,value:10,label:'10 km'};
  const match=q.match(/\b(5k|10k|\d+(?:\.\d+)?)\s*(mile|miles|mi|kilometer|kilometers|kilometre|kilometres|km|meter|meters|metre|metres|m|yard|yards|yd)\b/);
  if(!match){
    const unitOnly=q.match(/\b(mile|miles|mi|kilometer|kilometers|kilometre|kilometres|km|meter|meters|metre|metres|yard|yards|yd)\b/);
    if(!unitOnly)return null;
    const unit=unitOnly[1],unitMeters=/^mi|^mile/.test(unit)?1609.344:/^k/.test(unit)?1000:/^y|^yd/.test(unit)?.9144:1;
    return {meters:unitMeters,unitMeters,value:1,label:/^mi|^mile/.test(unit)?'1 mile':/^k/.test(unit)?'1 km':/^y|^yd/.test(unit)?'1 yard':'1 meter'};
  }
  if(match[1]==='5k')return {meters:5000,unitMeters:1000,value:5,label:'5 km'};
  if(match[1]==='10k')return {meters:10000,unitMeters:1000,value:10,label:'10 km'};
  const value=Number(match[1]),unit=match[2];
  const unitMeters=/^mi|^mile/.test(unit)?1609.344:/^k/.test(unit)?1000:/^y|^yd/.test(unit)?.9144:/^m|^met/.test(unit)?1:0;
  if(!unitMeters)return null;
  const label=/^mi|^mile/.test(unit)?'miles':/^k/.test(unit)?'km':/^y|^yd/.test(unit)?'yards':'meters';
  return {meters:value*unitMeters,unitMeters,value,label:`${value} ${label}`};
}

export function completedProgram(assignment,logs){
  if(!assignment?.id||!Array.isArray(assignment.plan))return false;
  const required=assignment.plan.flatMap(w=>w.sessions.map((session,index)=>({week:w.week,index,session}))).filter(x=>!x.session.cancelled);
  return required.length>0&&required.every(({week,index})=>logs.some(l=>l.assignmentId===assignment.id&&l.week===week&&l.session===index&&['completed','skipped'].includes(l.status||'completed')));
}

export function repeatProgramInstance(assignment,{id,startDate,startedAt=new Date().toISOString()},logs=[]){
  if(!completedProgram(assignment,logs))throw Error('Finish or skip every scheduled workout before repeating this program.');
  if(assignment.repeatable===false)throw Error('Your coach has not enabled repeating this program.');
  if(typeof startDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(startDate)||!Number.isFinite(Date.parse(`${startDate}T00:00:00Z`)))throw Error('Choose a valid start date.');
  const plan=structuredClone(assignment.plan).map(w=>({...w,sessions:w.sessions.map(s=>({...s,prescriptionRevision:0,cancelled:false}))}));
  const {schedule,recommendations,...source}=structuredClone(assignment);
  return {...source,id,startDate,plan,instanceNumber:(assignment.instanceNumber||1)+1,repeatOfAssignmentId:assignment.id,repeatStartedAt:startedAt,enrollment:{...(assignment.enrollment||{}),status:'active'}};
}

export function repeatWorkoutDraft(log,exercises){
  if(!log?.id||!Array.isArray(log.exercises))throw Error('Workout history is unavailable for repeating.');
  const entries=log.exercises.filter(e=>e.target||e.setBlocks?.length||e.sets?.length).map(e=>{
    const profile=trackingProfile(exercises.find(x=>x.id===e.exerciseId));
    const target=e.target?structuredClone(e.target):null;
    const source=e.setBlocks?.length?e.setBlocks:(e.sets||[]).map(s=>({count:1,...s}));
    const blank=source.flatMap(s=>Array.from({length:s.count||1},()=>({count:1,reps:'',load:'',loadUnit:s.loadUnit||'lbs',rpe:'',distanceUnit:s.distanceUnit||'mi',completed:false})));
    const prescribed=target?.setBlocks?.length?target.setBlocks:target?.sets&&profile==='strength'?[target]:null;
    const blocks=prescribed?prescribed.flatMap(b=>Array.from({length:b.sets??b.count??1},()=>({count:1,reps:b.reps??'',load:b.load??'',loadUnit:b.loadUnit||'lbs',rpe:b.rpe??'',completed:false}))):blank;
    return {exerciseId:e.exerciseId,blockType:e.blockType||(profile==='strength'?'Strength':'Cardio'),...(target?{target}:{}),setBlocks:blocks,sets:profile==='strength'?blocks:target?initialCardioActuals(target):blank,complex:structuredClone(e.complex||[]),intervals:structuredClone(target?.intervals||e.intervals||[]),notes:''};
  });
  return {repeatOfLogId:log.id,repeatAttemptId:crypto.randomUUID(),...(log.benchmarkId?{benchmarkId:log.benchmarkId}:{}),sessionName:log.sessionName,workoutDate:localDateString(),exercises:entries,blocks:structuredClone(log.blocks||[]),blockResults:(log.blockResults||[]).map(r=>({blockId:r.blockId,metcon:structuredClone(r.metcon),score:{rx:'RX',loadUnit:r.score?.loadUnit||'lbs',notes:''}}))};
}
export function benchmarkWorkoutDraft(definition,exercises){
  const draft=repeatWorkoutDraft({id:`benchmark:${definition.id}`,sessionName:definition.session.name,exercises:definition.session.exercises.map(target=>({exerciseId:target.exerciseId,target,sets:[]})),blocks:definition.session.blocks||[],blockResults:(definition.session.blocks||[]).filter(b=>b.type==='Metcon').map(b=>({blockId:b.id,metcon:b.metcon}))},exercises);
  delete draft.repeatOfLogId;delete draft.repeatAttemptId;
  return {...draft,benchmarkId:definition.id,benchmarkAttemptId:crypto.randomUUID(),...(definition.scoring.protocol==='six_minute_max_run'?{assessmentProtocol:'six_minute_max_run'}:{})};
}

export function repeatWorkoutProgramDraft(log){
  if(!log?.id||!Array.isArray(log.exercises)||log.exercises.some(entry=>!entry.target))throw Error('This workout has no complete saved prescription. Repeat it as an athlete workout instead.');
  const date=log.workoutDate||log.createdAt?.slice(0,10);
  const day=date?new Date(`${date}T12:00:00Z`).getUTCDay():1;
  const blocks=log.blocks?.length?structuredClone(log.blocks):[
    ...(log.exercises.length?[{id:'repeat-exercises',type:'Strength',exerciseIndexes:log.exercises.map((_,i)=>i)}]:[]),
    ...(log.blockResults||[]).map((row,i)=>({id:row.blockId||`repeat-metcon-${i}`,type:'Metcon',metcon:structuredClone(row.metcon)}))
  ];
  return {name:`${log.sessionName} (repeat)`,goal:'General performance',weeks:1,description:'New program draft based on a prior workout prescription. Review and assign it explicitly.',sessions:[{name:log.sessionName,day,exercises:log.exercises.map(entry=>structuredClone(entry.target)),...(blocks.length?{blocks}:{})}]};
}

export function benchmarkDefinitions(programs=[],assignments=[]){
  const rows=[];
  const add=(program,source)=>{
    const weeks=program.plan||[{week:1,sessions:program.sessions||[]}];
    for(const w of weeks)for(const [sessionIndex,s] of w.sessions.entries()){
      const sourceId=source==='assignment'?program.id:undefined;
      if(program.benchmarkType&&program.benchmarkType!=='none')rows.push({id:`${source}:${program.id}:${w.week}:${sessionIndex}`,name:s.name,category:program.benchmarkType,programId:source==='program'?program.id:program.programId,assignmentId:sourceId,source,week:w.week,session:sessionIndex,exercises:structuredClone(s.exercises||[]),blocks:structuredClone(s.blocks||[])});
      for(const [blockIndex,b] of (s.blocks||[]).entries())if(b.type==='Metcon'&&b.metcon?.benchmark)rows.push({id:`${source}:${program.id}:${w.week}:${sessionIndex}:m${blockIndex}`,name:b.metcon.name,category:'benchmark',programId:source==='program'?program.id:program.programId,assignmentId:sourceId,source,week:w.week,session:sessionIndex,metcon:structuredClone(b.metcon)});
    }
  };
  programs.forEach(p=>add(p,'program'));
  assignments.forEach(a=>add(a,'assignment'));
  return [...new Map(rows.map(r=>[JSON.stringify([r.source,r.assignmentId||r.programId,r.category,r.metcon?.name||r.name,r.metcon||r.exercises]),r])).values()];
}

function evidenceFromQuestion(question,logs,library,timeZone,now,assignments=[]){
  const q=norm(question),zone=validZone(timeZone),owned=logs.filter(l=>l.status!=='skipped'),evidence=[];
  const dateRange=dateWindow(question,zone,now),allDated=owned.map(l=>({log:l,date:dayKey(dateFor(l),zone)})).sort((a,b)=>a.date.localeCompare(b.date)||String(a.log.createdAt||a.log.id).localeCompare(String(b.log.createdAt||b.log.id)));
  const dated=dateRange?allDated.filter(x=>x.date>=dateRange.start&&x.date<dateRange.end):allDated;
  const exercise=findExercise(question,library),repCount=exactRepCount(question),distance=requestedDistance(question);
  const noMatch=(details={})=>evidence.push({id:'no-match',kind:'insufficient_data',message:details.message||'I could not find a matching completed result in saved actual workout history, so I cannot give a reliable number yet.',...details});
  const explicit=mentionedExercises(question,library);
  const family=q.match(/\b(squats?|lunges?|deadlifts?|presses|rows?|pull ups?|push ups?)\b/);
  const named=explicit.length?explicit:family?library.filter(e=>(' '+normalizedExerciseName(e.name)+' ').includes(' '+normalizedExerciseName(family[1])+' ')):[];
  const historyQuery=(/\b(?:workouts?|sessions?|history|logged|trained|performed)\b/.test(q)&&/\b(?:all|show|list|which|what|find|history|workouts|sessions)\b/.test(q)||named.length>0&&/\b(?:show|list|find)\b/.test(q))&&! /\b(?:heaviest|fastest|longest|best|volume|benchmark|assessment|repeat|focus|frequency|how often|how many|last week|last workout|latest|most recent|progress|trend|changed)\b/.test(q);
  const generalHistory=/\b(?:workout history|training history|(?:all|my|saved|completed) (?:workouts|sessions)|(?:show|list) (?:workouts|sessions))\b/.test(q);
  if(historyQuery&&(named.length||generalHistory)){
    const ids=new Set(named.map(e=>e.id));
    const sessions=dated.flatMap(({log,date})=>{
      if(log.status&&log.status!=='completed')return [];
      const exercises=(log.exercises||[]).filter(e=>e.status!=='skipped'&&(!ids.size||ids.has(e.exerciseId))).flatMap(e=>{
        const sets=(e.sets||[]).filter(s=>s.completed!==false).map(s=>({reps:s.reps,load:s.load,loadUnit:s.loadUnit||'lbs',rpe:s.rpe,durationSeconds:s.durationSeconds,distance:s.distance,distanceUnit:s.distanceUnit,paceSeconds:s.paceSeconds}));
        const intervals=(e.intervals||[]).map(b=>({rounds:b.rounds,work:b.work,segments:b.segments,recovery:b.recovery}));
        return sets.length?[{exercise:library.find(x=>x.id===e.exerciseId)?.name||e.exerciseId,exerciseId:e.exerciseId,sets,...(intervals.length?{intervals}:{})}]:[];
      });
      if(!exercises.length&&ids.size)return [];
      const metcons=(log.blockResults||[]).filter(r=>r.status!=='skipped').map(r=>({name:r.metcon?.name,score:r.score}));
      return exercises.length||metcons.length?[{id:log.id,date,name:log.sessionName,source:log.source==='tracker'?'journal':'assigned',exercises,metcons}]:[];
    });
    if(sessions.length)evidence.push({id:'workout-history',kind:'sessions',sessions,dateRange});
    else noMatch({message:'No matching completed workout results were found in your saved assigned or journal history'+(dateRange?` for ${dateRange.label}`:'')+'.',dateRange});
  } else if(historyQuery&&!named.length&&!generalHistory){
    noMatch({message:'I could not match the requested exercise to the library. Try its saved exercise name.'});
  } else if(/focus|together|strength and endurance|what areas/.test(q)){
    const today=dayKey(now,zone),cutoffDate=new Date(`${today}T12:00:00Z`);cutoffDate.setUTCDate(cutoffDate.getUTCDate()-42);const cutoff=cutoffDate.toISOString().slice(0,10),recent=dated.filter(x=>x.date>=cutoff),strength=recent.flatMap(({log})=>(log.exercises||[]).filter(e=>e.status!=='skipped'&&trackingProfile(library.find(v=>v.id===e.exerciseId))==='strength').flatMap(e=>(e.sets||[]).filter(s=>s.completed!==false&&s.reps>0))),endurance=recent.flatMap(({log})=>(log.exercises||[]).filter(e=>e.status!=='skipped'&&trackingProfile(library.find(v=>v.id===e.exerciseId))!=='strength').flatMap(e=>(e.sets||[]).filter(s=>s.completed!==false&&(s.distance!=null||s.durationSeconds!=null))));
    evidence.push({id:'training-focus',kind:'training_summary',period:{start:cutoff,end:today},sessions:recent.length,strengthSets:strength.length,enduranceRecords:endurance.length,skippedSessions:dated.filter(({log,date})=>date>=cutoff&&log.status==='skipped').length,source:'saved actual workout records only'});
  } else if(/repeat|previous program|program attempt|last program/.test(q)&&assignments.length){
    const pairs=assignments.filter(a=>a.repeatOfAssignmentId).map(a=>{const prior=assignments.find(p=>p.id===a.repeatOfAssignmentId);return prior?{original:{id:prior.id,name:prior.name,instanceNumber:prior.instanceNumber||1,startedAt:prior.startDate},repeat:{id:a.id,name:a.name,instanceNumber:a.instanceNumber||2,startedAt:a.startDate}}:null;}).filter(Boolean);evidence.push({id:'program-attempts',kind:pairs.length?'program_comparison':'insufficient_data',pairs});
  } else if(/benchmark|assessment|last time|previous time/.test(q)){
    const named=dated.flatMap(({log,date})=>(log.blockResults||[]).filter(r=>r.status!=='skipped'&&r.metcon?.benchmark).map(r=>({id:log.id,date,workout:log.sessionName,name:r.metcon.name,score:r.score})));const latest=named.at(-1);if(latest)evidence.push({...latest,id:'latest-benchmark',kind:'benchmark_result'});
  } else if(/how many times|frequency|how often/.test(q)&&/legs|lower body|leg/.test(q)){
    const today=dayKey(now,zone),month=today.slice(0,7),hits=dated.filter(({log,date})=>date.startsWith(month)&&log.exercises?.some(x=>x.status!=='skipped'&&['Lower body','Legs'].includes(library.find(e=>e.id===x.exerciseId)?.region)));
    evidence.push({id:'leg-frequency',kind:'count',value:hits.length,period:month,dates:hits.map(x=>x.date)});
  } else if(/last week/.test(q)&&!exercise){
    const today=dayKey(now,zone),dt=new Date(`${today}T12:00:00Z`),dow=(dt.getUTCDay()+6)%7;dt.setUTCDate(dt.getUTCDate()-dow-7);const start=dt.toISOString().slice(0,10);dt.setUTCDate(dt.getUTCDate()+7);const end=dt.toISOString().slice(0,10);
    const hits=dated.filter(x=>x.date>=start&&x.date<end);
    evidence.push({id:'last-week',kind:'sessions',period:{start,end},sessions:hits.map(({log,date})=>({date,name:log.sessionName,exercises:(log.exercises||[]).filter(x=>x.status!=='skipped').map(x=>({exercise:library.find(e=>e.id===x.exerciseId)?.name,sets:(x.sets||[]).filter(s=>s.completed!==false).map(s=>({reps:s.reps,load:s.load,loadUnit:s.loadUnit,rpe:s.rpe}))})),metcons:(log.blockResults||[]).filter(r=>r.status!=='skipped').map(r=>({name:r.metcon?.name,score:r.score}))}))});
  } else if(exercise&&(repCount!==null||runningProgressQuestion(q)||/heaviest|heavy|highest|best|fastest|longest|last|latest|recent|volume|improv|progress|chang|trend|reps|\b\d+\s*rm\b/.test(q))){
    const p=trackingProfile(exercise),matches=dated.flatMap(({log,date})=>(log.exercises||[]).filter(e=>e.exerciseId===exercise.id&&e.status!=='skipped').flatMap(e=>(e.sets||[]).filter(s=>s.completed!==false).map((s,index)=>({id:`${log.id}:${exercise.id}:${index}`,date,workout:log.sessionName,exercise:exercise.name,reps:s.reps,loadLb:s.load==null?null:round(convertWeight(s.load,s.loadUnit||'lbs','lbs')),actualLoad:s.load,loadUnit:s.loadUnit||'lbs',rpe:s.rpe,distance:s.distance,distanceUnit:s.distanceUnit,durationSeconds:s.durationSeconds,paceSeconds:s.paceSeconds,volume:s.load!=null&&s.reps!=null?round(convertWeight(s.load,s.loadUnit||'lbs','lbs')*s.reps):null,source:{type:'workout_log_set',workoutLogId:log.id,exerciseId:exercise.id,setIndex:index}}))));
    if(p==='strength'){
      if(/heaviest|heavy|highest|best/.test(q)||repCount!==null){const candidates=matches.filter(x=>x.actualLoad!=null&&(repCount==null||x.reps===repCount)).sort((a,b)=>b.loadLb-a.loadLb||b.date.localeCompare(a.date));const best=candidates[0];if(best)evidence.push({...best,id:'best-actual-load',kind:'actual_set',estimated1RM:false,requestedRepCount:repCount,dateRange});else noMatch({exercise:exercise.name,requestedRepCount:repCount,dateRange,message:repCount?`I could not find a completed ${exercise.name} set with exactly ${repCount} reps${dateRange?` during ${dateRange.label}`:''} in saved workout history.`:`I could not find a matching completed result for ${exercise.name}${dateRange?` during ${dateRange.label}`:''} in saved workout history.`});}
      else if(/volume/.test(q)){const totals=dated.flatMap(({log,date})=>{const rows=(log.exercises||[]).filter(e=>e.exerciseId===exercise.id&&e.status!=='skipped').flatMap(e=>(e.sets||[]).filter(s=>s.completed!==false&&s.load!=null&&s.reps!=null).map(s=>convertWeight(s.load,s.loadUnit||'lbs','lbs')*s.reps));return rows.length?[{id:log.id,date,workout:log.sessionName,volumeLb:round(rows.reduce((a,b)=>a+b,0))}]:[];}).sort((a,b)=>b.volumeLb-a.volumeLb);if(totals[0])evidence.push({id:'highest-session-volume',kind:'actual_volume',exercise:exercise.name,...totals[0]});}
      else if(/last\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)/.test(q)){const dayName=q.match(/last\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)/)[1],today=dayKey(now,zone),dt=new Date(`${today}T12:00:00Z`),day=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'].indexOf(dayName),delta=(dt.getUTCDay()-day+7)%7||7;dt.setUTCDate(dt.getUTCDate()-delta);const date=dt.toISOString().slice(0,10),found=matches.filter(m=>m.date===date);evidence.push({id:'exercise-day',kind:found.length?'actual_sets':'insufficient_data',exercise:exercise.name,date,records:found});}
      else if(/last week/.test(q)){const week=evidenceFromQuestion('logged workouts last week',logs,library,timeZone,now,assignments).evidence[0],records=matches.filter(m=>week.period&&m.date>=week.period.start&&m.date<week.period.end);if(records.length)evidence.push({id:'exercise-last-week',kind:'actual_sets',exercise:exercise.name,period:week.period,records,dateRange});else noMatch({exercise:exercise.name,dateRange,message:`I could not find a matching completed ${exercise.name} result during last week in saved workout history.`});}
      else if(/last|latest|recent/.test(q)&&/workout|session/.test(q)){const latestLog=dated.filter(({log})=>(log.exercises||[]).some(e=>e.exerciseId===exercise.id&&e.status!=='skipped'&&(e.sets||[]).some(s=>s.completed!==false))).at(-1);if(latestLog){const records=matches.filter(m=>m.id.startsWith(`${latestLog.log.id}:${exercise.id}:`));evidence.push({id:'latest-exercise-workout',kind:'actual_sets',exercise:exercise.name,date:latestLog.date,workout:latestLog.log.sessionName,records});}}
      else if(/last|latest|recent/.test(q)){const latest=matches.at(-1);if(latest)evidence.push({...latest,id:'latest-actual-set',kind:'actual_set',estimated1RM:false});}
      else if(matches.length){const first=matches[0],latest=matches.at(-1);evidence.push({id:'exercise-history',kind:'actual_sets',exercise:exercise.name,records:matches.slice(-30),...(first.loadLb!=null&&latest.loadLb!=null?{baselineLoadLb:first.loadLb,latestLoadLb:latest.loadLb,changeLb:round(latest.loadLb-first.loadLb)}:{}),trend:'Compare actual matching sets only; estimated one-rep max is not an actual lift.'});}
    } else if(p==='running'||p==='treadmill'){
      const runningLibrary=library.filter(item=>['running','treadmill'].includes(trackingProfile(item))),explicitRunning=runningLibrary.filter(item=>q.includes('outdoor')?norm(item.name).includes('outdoor'):q.includes('treadmill')?norm(item.name).includes('treadmill'):false),runIds=new Set((explicitRunning.length?explicitRunning:runningLibrary).map(item=>item.id));
      const runs=dated.flatMap(({log,date})=>{
        const groups=new Map();
        (log.exercises||[]).forEach((entry,entryIndex)=>{
          if(!runIds.has(entry.exerciseId)||entry.status==='skipped')return;
          const actual=groups.get(entry.exerciseId)||[];
          (entry.sets||[]).forEach((set,setIndex)=>{
            if(set.completed===false)return;
            const metric=cardioMetrics(set,trackingProfile(library.find(item=>item.id===entry.exerciseId)));
            if(metric.meters||metric.seconds)actual.push({metric,entryIndex,setIndex});
          });
          groups.set(entry.exerciseId,actual);
        });
        return [...groups].flatMap(([exerciseId,actual])=>{
          if(!actual.length)return [];
          const meters=actual.every(x=>x.metric.meters)?actual.reduce((n,x)=>n+x.metric.meters,0):null;
          const seconds=actual.every(x=>x.metric.seconds)?actual.reduce((n,x)=>n+x.metric.seconds,0):null;
          return [{id:log.id,date,workout:log.sessionName,exerciseName:library.find(item=>item.id===exerciseId)?.name||'run',meters:meters==null?null:round(meters,1),seconds,paceSecondsPerMile:meters&&seconds?round(seconds/(meters/1609.344),1):null,distanceDerived:actual.some(x=>x.metric.distanceDerived),requestedDistance:distance?.label,source:{type:'workout_log',workoutLogId:log.id,exerciseId,setIndexes:actual.map(x=>x.setIndex),entryIndexes:actual.map(x=>x.entryIndex)}}];
        });
      });
      const comparable=distance?runs.filter(r=>r.meters&&Math.round((r.meters/distance.unitMeters)*100)/100===Math.round(distance.value*100)/100):runs;
      if(/\blongest\b/.test(q)){const longest=[...comparable].filter(r=>r.meters).sort((a,b)=>b.meters-a.meters||b.date.localeCompare(a.date))[0];if(longest)evidence.push({...longest,id:'longest-run',kind:'actual_run',dateRange});else noMatch({exercise:explicitRunning[0]?.name||'run',message:'I found completed running workouts, but none has enough actual distance or actual time and pace to establish the longest run.'});}
      else if(/\b(?:last|latest|recent)\b/.test(q)&&!/\b(?:fastest|best)\b|last week/.test(q)&&!runningProgressQuestion(q)){const latest=comparable.at(-1);if(latest)evidence.push({...latest,id:'latest-run',kind:'actual_run',dateRange});else noMatch({exercise:explicitRunning[0]?.name||'run',message:'I could not find a matching completed running workout in saved workout history.'});}
      else if(runningProgressQuestion(q)&&comparable.filter(r=>r.seconds&&r.meters).length>1){const ordered=[...comparable].filter(r=>r.seconds&&r.meters).sort((a,b)=>a.date.localeCompare(b.date)),first=ordered[0],latest=ordered.at(-1),metric=distance?'time':'pace',firstValue=distance?first.seconds:first.paceSecondsPerMile,latestValue=distance?latest.seconds:latest.paceSecondsPerMile;evidence.push({id:'running-trend',kind:'actual_run_trend',metric,exercise:exercise.name,distance:distance?.label||'average pace per mile',first:{...first,seconds:firstValue},latest:{...latest,seconds:latestValue},changeSeconds:latestValue-firstValue,dateRange,sourceRecords:ordered.map(x=>x.source)});}
      else {const best=[...comparable].filter(r=>r.seconds&&r.meters).sort((a,b)=>(distance?a.seconds:a.paceSecondsPerMile)-(distance?b.seconds:b.paceSecondsPerMile)||a.date.localeCompare(b.date))[0];if(best)evidence.push({...best,seconds:distance?best.seconds:best.paceSecondsPerMile,metric:distance?'time':'pace',exercise:explicitRunning.length?explicitRunning[0].name:'run',id:'fastest-run',kind:'actual_run',requestedDistanceMeters:distance?.meters||null,requestedDistance:distance?.label||null,dateRange});else noMatch({exercise:explicitRunning[0]?.name||'run',requestedDistance:distance?.label||null,dateRange,message:`I could not find a completed ${explicitRunning[0]?.name||'run'}${distance?` recorded at exactly ${distance.label}`:''}${dateRange?`${dateRange.start===moveDate(dateRange.end,-1)?' on':' during'} ${dateRange.label}`:''} in saved workout history.`});}
    }
  }
  if(!evidence.length)noMatch();
  const deterministic=evidence.some(e=>e.id==='workout-history')||historyQuery&&evidence.some(e=>e.kind==='insufficient_data')||!!(exercise&&(repCount!==null||runningProgressQuestion(q)||/\b(?:heaviest|heavy|highest|best|fastest|longest|last|latest|recent|recorded|what weight|what load|what reps|how much|how many reps|time changed|performance changed|trend|progress|getting better|getting faster|how has my)\b/.test(q)));
  return {evidence,athleteTimezone:zone,deterministic};
}

export function answerFromEvidence(question,evidence){
  const row=evidence.find(x=>x.kind!=='insufficient_data');
  if(!row)return evidence.find(x=>x.kind==='insufficient_data')?.message||'I could not find a matching completed result in your saved training history, so I cannot give a reliable number yet.';
  if(row.id==='workout-history')return row.sessions.map(s=>`${s.date} · ${s.name} (${s.source}): ${[...s.exercises.map(e=>`${e.exercise}: ${e.sets.map(v=>[v.load!=null?`${v.load} ${v.loadUnit}`:null,v.reps!=null?`${v.reps} reps`:null,v.distance!=null?`${v.distance} ${v.distanceUnit||''}`:null,v.durationSeconds!=null?`${v.durationSeconds} seconds`:null,v.paceSeconds!=null?`pace ${v.paceSeconds} s`:null].filter(Boolean).join(' × ')||'Recorded set').join(', ')}`),...s.metcons.map(m=>`${m.name}: ${scoreText(m.score||{})}`)].join(' | ')}`).join('\n');
  if(row.id==='best-actual-load')return `${row.requestedRepCount?`Your heaviest recorded ${row.requestedRepCount}-rep ${row.exercise} set was`:`Your heaviest recorded ${row.exercise} set was`} ${row.actualLoad} ${row.loadUnit} for ${row.reps} reps on ${row.date} (${row.workout}). This is an actual lifted load, not an estimated 1RM.`;
  if(row.id==='fastest-run'){const time=`${Math.floor(row.seconds/60)}:${String(row.seconds%60).padStart(2,'0')}`;return row.metric==='pace'?`Your fastest normalized running pace was ${time} per mile on ${row.date} (${row.workout}, ${round(row.meters/1609.344,2)} miles).`:`Your fastest matching recorded ${row.exercise||'run'} was ${time} over ${row.requestedDistance||`${round(row.meters/1609.344,2)} miles`} on ${row.date} (${row.workout}).`;}
  if(row.id==='longest-run')return `Your longest recorded run was ${round(row.meters/1609.344,2)} miles on ${row.date} (${row.workout}${row.exerciseName?`, ${row.exerciseName}`:''}).${row.distanceDerived?' Distance was calculated from your logged work-interval times and actual paces.':''}`;
  if(row.id==='latest-run')return `Your last recorded run workout was ${row.date} (${row.workout}${row.exerciseName?`, ${row.exerciseName}`:''})${row.meters?`, ${round(row.meters/1609.344,2)} miles`:''}${row.seconds?`, ${Math.floor(row.seconds/60)}:${String(row.seconds%60).padStart(2,'0')} of recorded work`:''}.`;
  if(row.id==='running-trend'){const time=x=>`${Math.floor(x.seconds/60)}:${String(x.seconds%60).padStart(2,'0')}`,faster=row.changeSeconds<0;if(row.metric==='pace')return `Your average recorded running pace changed from ${time(row.first)} per mile on ${row.first.date} to ${time(row.latest)} per mile on ${row.latest.date}${row.changeSeconds===0?'; it was unchanged':`; ${Math.abs(row.changeSeconds)} seconds per mile ${faster?'faster':'slower'}`}.`;return `Your recorded ${row.distance} time changed from ${time(row.first)} on ${row.first.date} to ${time(row.latest)} on ${row.latest.date}${row.changeSeconds===0?'; it was unchanged':`; ${Math.abs(row.changeSeconds)} seconds ${faster?'faster':'slower'}`}.`;}
  if(row.id==='leg-frequency')return `You logged ${row.value} lower-body training session${row.value===1?'':'s'} in ${row.period}.`;
  if(row.id==='last-week')return row.sessions.length?`From ${row.period.start} through ${row.period.end} (your local calendar week), you logged ${row.sessions.length} workout${row.sessions.length===1?'':'s'}: ${row.sessions.map(s=>`${s.name} on ${s.date}`).join('; ')}.`:'I found no saved workouts for your local calendar week last week.';
  if(row.id==='latest-actual-set')return `Your latest recorded ${row.exercise} set was ${row.actualLoad} ${row.loadUnit} × ${row.reps} reps on ${row.date} (${row.workout}).`;
  if(row.id==='latest-exercise-workout')return `Your most recent ${row.exercise} workout was ${row.date} (${row.workout}): ${row.records.map(r=>`${r.actualLoad??'bodyweight'} ${r.loadUnit||''} × ${r.reps??'—'} reps`).join('; ')}.`;
  if(row.id==='exercise-day')return row.records?.length?`On ${row.date}, you logged ${row.exercise}: ${row.records.map(r=>`${r.actualLoad??'bodyweight'} ${r.loadUnit||''} × ${r.reps??'—'} reps`).join('; ')}.`:`I found no saved ${row.exercise} set for ${row.date}.`;
  if(row.id==='exercise-last-week')return `Last week you recorded ${row.records.map(r=>`${r.actualLoad??'bodyweight'} ${r.loadUnit||''} × ${r.reps??'—'} ${r.exercise} reps on ${r.date}`).join('; ')}.`;
  if(row.id==='training-focus')return `In the last six weeks, your saved history includes ${row.sessions} workout sessions, ${row.strengthSets} completed strength sets, and ${row.enduranceRecords} endurance records${row.skippedSessions?`, plus ${row.skippedSessions} skipped workouts`:''}. This describes activity only; it does not establish strength or endurance improvement by itself.`;
  if(row.id==='latest-benchmark')return `The latest saved ${row.name} benchmark result was ${scoreText(row.score)} on ${row.date}.`;
  if(row.id==='program-attempts')return `I found ${row.pairs.length} repeated program attempt${row.pairs.length===1?'':'s'}. Each repeat has its own saved workout history; compare the original and repeat attempts separately.`;
  if(row.id==='highest-session-volume')return `Your highest recorded ${row.exercise} session volume was ${row.volumeLb} lb × reps on ${row.date} (${row.workout}), calculated from actual completed sets.`;
  const records=Array.isArray(row.records)?row.records:[];
  return records.length?`I found ${records.length} actual ${row.exercise} training sets in your saved history${row.changeLb!=null?`; recorded load changed by ${row.changeLb>=0?'+':''}${row.changeLb} lb between the first and latest matching sets`:''}. These are recorded performances; estimated max values are separate.`:'I could not find a matching completed actual performance in your saved history, so I cannot give a reliable number yet.';
}

export function analyzeTrainingQuestion({question,logs,library,assignments=[],timeZone='UTC',now=new Date()}){
  if(typeof question!=='string'||question.trim().length<3||question.length>500)throw Error('Ask a question between 3 and 500 characters.');
  const {evidence,athleteTimezone,deterministic}=evidenceFromQuestion(question,logs,library,timeZone,now,assignments);
  return {answer:answerFromEvidence(question,evidence),evidence,athleteTimezone,deterministic};
}
