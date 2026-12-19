import {useEffect} from 'react';
import './mobile-keyboard.css';

export default function MobileKeyboard(){
 useEffect(()=>{
  const viewport=window.visualViewport,root=document.documentElement;
  const editable=el=>el?.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]),textarea,select');
  let frame=0,baseline=window.innerHeight;
  const reveal=()=>{
   cancelAnimationFrame(frame);
   frame=requestAnimationFrame(()=>{
    const el=document.activeElement;if(!window.matchMedia('(max-width: 900px)').matches)return;
    if(!editable(el)){baseline=window.innerHeight;root.classList.remove('keyboard-open');return;}
    const top=viewport?.offsetTop||0,height=viewport?.height||window.innerHeight;
    const keyboard=Math.max(0,baseline-height-top,window.innerHeight-height-top);
    root.classList.toggle('keyboard-open',keyboard>120);
    root.style.setProperty('--keyboard-inset',keyboard+'px');
    const rect=el.getBoundingClientRect(),bottom=top+height-18;
    if(keyboard>120&&(rect.bottom>bottom||rect.top<top+12))el.scrollIntoView({block:'center',behavior:'instant'});
   });
  };
  const reset=()=>{requestAnimationFrame(()=>{if(!editable(document.activeElement)){root.style.removeProperty('--keyboard-inset');root.classList.remove('keyboard-open');baseline=window.innerHeight;}});};
  // Focusing a button on pointer down can scroll the page before pointer up,
  // causing the tap to land on a different element as the keyboard closes.
  const holdFocus=e=>{
   if(!window.matchMedia('(max-width: 900px)').matches)return;
   const button=e.target.closest?.('button');
   if(button&&document.activeElement?.matches('textarea'))e.preventDefault();
  };
  const releaseFocus=e=>{const previous=document.activeElement;if(e.target.closest?.('button')&&editable(previous))requestAnimationFrame(()=>{if(document.activeElement===previous)previous.blur();});};
  document.addEventListener('pointerdown',holdFocus,true);document.addEventListener('click',releaseFocus,true);
  document.addEventListener('focusin',reveal);document.addEventListener('focusout',reset);
  viewport?.addEventListener('resize',reveal);viewport?.addEventListener('scroll',reveal);window.addEventListener('resize',reveal);
  return()=>{cancelAnimationFrame(frame);document.removeEventListener('pointerdown',holdFocus,true);document.removeEventListener('click',releaseFocus,true);document.removeEventListener('focusin',reveal);document.removeEventListener('focusout',reset);viewport?.removeEventListener('resize',reveal);viewport?.removeEventListener('scroll',reveal);window.removeEventListener('resize',reveal);root.style.removeProperty('--keyboard-inset');root.classList.remove('keyboard-open');};
 },[]);
 return null;
}
