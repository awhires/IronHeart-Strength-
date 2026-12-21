import React,{useMemo,useState} from 'react';
import {ChevronRight} from 'lucide-react';
import {workoutDate} from '../shared/volume-stats.mjs';
import {trackingProfile,CARDIO_TYPES} from '../shared/tracking.mjs';
import './workout-history.css';

export function historyCategories(log,library){
 const types=new Set();
 for(const e of log.exercises||[]){
  const type=e.trackingType||trackingProfile(library.find(x=>x.id===e.exerciseId));
  types.add(CARDIO_TYPES.includes(type)?'Cardio':type==='strength'?'Strength':'Mobility / holds');
 }
 if(log.blockResults?.length||log.blocks?.some(b=>b.type==='Metcon'))types.add('Metcon');
 return [...types];
}
export default function WorkoutHistory({logs,exercises,onOpen,viewState}){
 const [search,setSearch]=useState(viewState?.current?.search||''),[from,setFrom]=useState(viewState?.current?.from||''),[to,setTo]=useState(viewState?.current?.to||''),[category,setCategory]=useState(viewState?.current?.category||'All');
 if(viewState)viewState.current={search,from,to,category};
 const groups=useMemo(()=>{
  const rows=logs.map(log=>({log,date:workoutDate(log),categories:historyCategories(log,exercises)}))
   .filter(({log,date,categories})=>(!from||date&&date>=from)&&(!to||date&&date<=to)&&(category==='All'||categories.includes(category))&&
    [log.sessionName,log.source==='tracker'?'Journal':'Assigned',...categories,...(log.exercises||[]).map(e=>exercises.find(x=>x.id===e.exerciseId)?.name),...(log.blockResults||[]).map(b=>b.metcon?.name)].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
   .sort((a,b)=>(b.date||'').localeCompare(a.date||'')||String(b.log.createdAt||'').localeCompare(String(a.log.createdAt||'')));
  const months=new Map();for(const row of rows){const key=row.date?.slice(0,7)||'unknown';if(!months.has(key))months.set(key,[]);months.get(key).push(row);}
  return [...months];
 },[logs,exercises,search,from,to,category]);
 return <section className="workout-history">
  <div className="panel history-filters">
   <label className="field"><span>Search workouts</span><input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Workout or exercise name"/></label>
   <div className="history-filter-grid">
    <label className="field"><span>From date</span><input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
    <label className="field"><span>To date</span><input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>
   </div>
   <label className="field"><span>Workout category</span><select value={category} onChange={e=>setCategory(e.target.value)}>{['All','Strength','Cardio','Metcon','Mobility / holds'].map(c=><option key={c}>{c}</option>)}</select></label>
   {(search||from||to||category!=='All')&&<button type="button" className="text-button" onClick={()=>{setSearch('');setFrom('');setTo('');setCategory('All');}}>Clear filters</button>}
  </div>
  {!groups.length&&<p className="panel">No workouts match these filters.</p>}
  {groups.map(([month,rows],i)=><details className="panel history-month" key={month} open={i===0||undefined}>
   <summary>{month==='unknown'?'Date unavailable':new Date(month+'-15T12:00:00').toLocaleDateString('en-US',{month:'long',year:'numeric'})} <small>{rows.length} workouts</small></summary>
   {rows.map(({log:l,date})=><button type="button" className="history-row" key={l.id} onClick={()=>onOpen(l)}><div className="rec-icon">✓</div><div><strong>{l.sessionName}</strong><small>{l.source==='tracker'?'Journal workout':`Week ${l.week??'—'}`} · {date||'Date unavailable'}</small></div><span>{l.status==='skipped'?'Skipped':l.status==='partially_completed'?'Partially Completed':'Completed'}</span><ChevronRight size={20}/></button>)}
  </details>)}
 </section>;
}
