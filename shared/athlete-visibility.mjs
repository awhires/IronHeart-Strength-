import {validDate,programProgress} from './program-schedule.mjs';
import {completedProgram} from './phase3.mjs';
const dayMs=86400000;
const date=d=>new Date(d+'T12:00:00Z');
export function safeTimeZone(zone){
 try{if(typeof zone!=='string'||zone.length>100)throw Error();new Intl.DateTimeFormat('en-US',{timeZone:zone}).format();return zone;}catch{return 'UTC';}
}
export function calendarDay(now=new Date(),zone='UTC'){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:safeTimeZone(zone),year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const get=k=>parts.find(p=>p.type===k).value;
 return get('year')+'-'+get('month')+'-'+get('day');
}
export function visibilityWeeks(value){return Number.isInteger(value)&&value>=1&&value<=12?value:2;}
export function currentProgramWeek(a,today){
 if(a.enrollment?.status==='pending')return 1;
 const start=a.schedule?.startDate||a.startDate;
 if(!validDate(start)||!validDate(today))return 1;
 const anchor=date(start);
 // Existing schedules without an explicit start use Monday-based weeks.
 if(!a.schedule?.startDate)anchor.setUTCDate(anchor.getUTCDate()-(anchor.getUTCDay()+6)%7);
 return Math.max(1,Math.floor((date(today)-anchor)/dayMs/7)+1);
}
export function visibleProgramWeeks(a,today){
 const first=currentProgramWeek(a,today),count=visibilityWeeks(a.visibilityWeeks);
 return (a.plan||[]).filter(w=>w.week>=first&&w.week<first+count);
}
// Athletes may set up a schedule once, but cannot use a new start to unlock later weeks.
export function validateAthleteStart(a,startDate,today){
 if(!validDate(startDate)||!validDate(today))throw Error('Choose a valid start date.');
 if(a&&(a.schedule||a.enrollment?.status==='active'||currentProgramWeek(a,today)>1))
  throw Error('Your program has started. Move individual workouts instead.');
 if(a&&startDate<a.startDate)throw Error('Choose a date on or after the assigned start.');
 if(date(today)-date(startDate)>=7*dayMs)throw Error('Choose a start date within the last six days or later.');
}
export function visibleSchedule(a,schedule,today){
 const visibleWeeks=visibleProgramWeeks({...a,schedule},today).map(w=>w.week);
 const dates=Object.fromEntries(Object.entries(schedule.dates).filter(([key])=>visibleWeeks.includes(Number(key.split(':')[0]))));
 return {...schedule,dates,visibleWeeks};
}
export function canViewWeek(a,week,today){
 return visibleProgramWeeks(a,today).some(w=>w.week===week);
}
export function canUseBenchmark(a,benchmark,today,logs=[]){
 return a.programId===benchmark.programId&&(canViewWeek(a,benchmark.week,today)||benchmark.week<currentProgramWeek(a,today)&&logs.some(l=>l.athleteId===a.athleteId&&l.benchmarkId===benchmark.id));
}
export function assignmentDay(a,now=new Date(),fallback='UTC'){
 return calendarDay(now,safeTimeZone(a.timeZone||fallback));
}
export function athleteAssignmentView(a,today,logs=[]){
 const allowed=new Set(visibleProgramWeeks(a,today).map(w=>w.week));
 const plan=(a.plan||[]).map(w=>allowed.has(w.week)?w:{week:w.week,sessions:[]});
 const dates=Object.fromEntries(Object.entries(a.schedule?.dates||{}).filter(([key])=>allowed.has(Number(key.split(':')[0]))));
 const {recommendations,...rest}=removePrivatePlanMetadata(a);
 const visibleRecommendations=Object.fromEntries(Object.entries(recommendations||{}).filter(([key])=>allowed.has(Number(key.split(':')[0]))));
 return {...rest,plan,...(recommendations?{recommendations:visibleRecommendations}:{}),...(a.schedule?{schedule:{...a.schedule,dates}}:{}),progress:programProgress(a,logs,today),completed:completedProgram(a,logs),currentWeek:currentProgramWeek(a,today),visibleWeeks:[...allowed]};
}
export function discoverProgramView(p){
 const first=p.plan?.[0]?.sessions||p.sessions||[];
 const sessions=first.map(({name,day,scheduleRole,minRecoveryHours})=>({name,day,scheduleRole,minRecoveryHours,exercises:[]}));
 return {id:p.id,name:p.name,goal:p.goal,description:p.description,weeks:p.weeks,modality:p.modality,level:p.level,sessions};
}
export function removePrivatePlanMetadata(a){
 const {progressionOptions,progressionInstructions,aiProvenance,coachNotes,sessions,...safe}=a;
 return safe;
}
