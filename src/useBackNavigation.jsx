import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Capacitor} from '@capacitor/core';
import {App} from '@capacitor/app';

// A single browser history entry catches browser and Android WebView Back.
// Screen state stays in the app so modal dismissal and unsaved guards agree.
export function useBackNavigation(onBack){
 const latest=useRef(onBack);latest.current=onBack;
 useEffect(()=>{
  if(Capacitor.getPlatform()==='android'&&Capacitor.isPluginAvailable('App')){
   const listener=App.addListener('backButton',()=>{if(!latest.current())App.minimizeApp();});
   return()=>{Promise.resolve(listener).then(handle=>handle.remove());};
  }
  const previousRestoration=window.history.scrollRestoration;window.history.scrollRestoration='manual';
  const arm=()=>window.history.pushState({...window.history.state,ironHeartBack:true},'',window.location.href);
  if(!window.history.state?.ironHeartBack)arm();
  // Opening a signup fragment in an existing tab also fires popstate in WebKit.
  const pop=()=>{if(window.location.hash.startsWith('#invite='))return;if(latest.current()){arm();}else{window.history.back();}};
  window.addEventListener('popstate',pop);
  return()=>{window.removeEventListener('popstate',pop);window.history.scrollRestoration=previousRestoration;};
 },[]);
}

export function useScrollRestore(){
 const position=useRef(null);
 const capture=useCallback(()=>window.scrollY,[]);
 const restore=useCallback(y=>{position.current=y;},[]);
 useLayoutEffect(()=>{
  if(position.current===null)return;
  const y=position.current;position.current=null;
  window.scrollTo(0,y);
 });
 return {capture,restore};
}

// Keep view-only controls when a screen is unmounted and revisited with Back.
export function useSavedViewState(view,defaults){
 const [state,setState]=useState(()=>({...defaults,...view?.current}));
 const latest=useRef(state);latest.current=state;
 const update=(key,value)=>{
  const next={...latest.current,[key]:typeof value==='function'?value(latest.current[key]):value};
  latest.current=next;if(view)view.current=next;setState(next);
 };
 return [state,update];
}
