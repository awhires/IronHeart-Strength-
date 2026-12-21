import React,{useState,useEffect,useRef} from 'react';
import {exerciseCategory} from '../shared/tracking.mjs';
export default function ExercisePicker({exercises,onSelect,onClose}){
 const ref=useRef();useEffect(()=>{const prior=document.activeElement;return()=>prior?.focus?.();},[]);
 useEffect(()=>{
  const close=event=>{event.preventDefault();onClose();};
  window.addEventListener('ironheart:back',close);
  return()=>window.removeEventListener('ironheart:back',close);
 },[onClose]);
 const [search,setSearch]=useState(''),[category,setCategory]=useState('');
 return <div className="journal-picker-backdrop" onClick={e=>{if(e.target===e.currentTarget)onClose();}}><section ref={ref} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();onClose();}if(e.key==='Tab'){const controls=[...ref.current.querySelectorAll('button,input,select')].filter(x=>!x.disabled),first=controls[0],last=controls.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}}} className="panel journal-picker" role="region" aria-label="Exercise library selector"><div className="row spread"><h3>Exercise library</h3><button type="button" className="btn secondary" onClick={onClose}>Close library</button></div><div className="form-grid"><label className="field"><span>Search exercises</span><input autoFocus type="search" value={search} onChange={e=>setSearch(e.target.value)}/></label><label className="field"><span>Category</span><select aria-label="Category" value={category} onChange={e=>setCategory(e.target.value)}><option value="">All categories</option>{[...new Set(exercises.map(exerciseCategory))].sort().map(c=><option key={c}>{c}</option>)}</select></label></div><div className="journal-results">{exercises.filter(e=>(!category||exerciseCategory(e)===category)&&`${e.name} ${e.equipment}`.toLowerCase().includes(search.toLowerCase())).map(e=><button className="journal-result" type="button" key={e.id} onClick={()=>onSelect(e)}><span><strong>{e.name}</strong><small>{exerciseCategory(e)} · {e.equipment}</small></span><span>+ Add</span></button>)}</div></section></div>;
}
