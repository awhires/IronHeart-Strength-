import React,{useEffect,useRef,useState} from 'react';

// Fragments never enter the HTTP request path. Remove them before loading account data.
export function takeInvitation(){
 if(!location.hash.startsWith('#invite='))return null;
 const value=location.hash.slice(8);
 history.replaceState(history.state,'',location.pathname+location.search);
 return value;
}

export function BetaLinks({api,origin}){
 const [history,setHistory]=useState(null),[latest,setLatest]=useState(null);
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const sequence=useRef(0),input=useRef(null);
 async function refresh(){
  const n=++sequence.current;
  try{
   const response=await api('beta/links');
   if(n!==sequence.current)return;
   setHistory(response);
   setLatest(old=>response.links.some(l=>l.id===old?.id&&l.status==='Pending')?old:null);
  }catch(e){setMessage(e.message);}
 }
 useEffect(()=>{
  refresh();
  window.addEventListener('focus',refresh);
  const timer=setInterval(refresh,60000);
  return ()=>{window.removeEventListener('focus',refresh);clearInterval(timer);};
 },[]);
 async function update(path,body){
  setMessage('');setBusy(true);sequence.current++;
  try{
   const result=await api(path,'POST',body);
   if(result.inviteToken){
    const url=new URL('/',origin);
    url.hash='invite='+result.inviteToken;
    setLatest({id:result.id,url:url.href});
   }else if(latest?.id===body.id)setLatest(null);
   await refresh();
  }catch(e){setMessage(e.message);}
  finally{setBusy(false);}
 }
 async function copy(){
  try{await navigator.clipboard.writeText(latest.url);setMessage('Link copied. Send it privately to the invited athlete.');}
  catch{input.current?.select();setMessage('Select and copy the invitation link above.');}
 }
 return <section className="panel" aria-label="Private invitations" style={{padding:16,marginBottom:16,minWidth:0}}>
  <form onSubmit={e=>{e.preventDefault();if(!busy)update('beta/links',{email:new FormData(e.currentTarget).get('email')});}}>
   <div className="row" style={{flexWrap:'wrap',alignItems:'end'}}>
    <label className="field" style={{flex:'1 1 220px',minWidth:0}}>Athlete email<input name="email" required type="email" autoComplete="off"/></label>
    <button className="btn" disabled={busy}>Generate Invite Link</button>
   </div>
   <p>One use within 7 days. A new link replaces any pending invitation for that email.</p>
  </form>
  {latest&&<div className="row" style={{flexWrap:'wrap'}}>
   <input aria-label="Private signup link" ref={input} readOnly value={latest.url} style={{minWidth:0,flex:'1 1 180px'}} onFocus={e=>e.target.select()}/>
   <button className="btn secondary" disabled={busy} onClick={copy}>Copy Link</button>
  </div>}
  {message&&<p role="status">{message}</p>}
  {history&&<details open={history.links.length>0}>
   <summary>Invitation history ({history.links.length}) · {history.capacity} beta places</summary>
   <small>Copy each link when created. Only its status is saved here.</small>
   {history.links.map(link=><div className="row spread" key={link.id} style={{paddingBlock:8,flexWrap:'wrap',borderTop:'1px solid #ffffff20'}}>
    <div style={{overflowWrap:'anywhere',minWidth:0}}>{link.email}<br/><small>{new Date(link.created).toLocaleString()} · <strong>{link.status}</strong></small></div>
    {link.status==='Pending'&&<button className="btn secondary" disabled={busy} onClick={()=>update('beta/revoke',{id:link.id})}>Revoke</button>}
   </div>)}
  </details>}
 </section>;
}

export function LinkRegistration({api,invitation,close,onLogin}){
 const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  let active=true;
  api('beta/validate','POST',{token:invitation}).then(()=>{if(active)setReady(true);})
   .catch(e=>{if(active)setError(e.status===401?'Registration is closed. Contact your coach.':e.message);});
  return ()=>{active=false;};
 },[invitation]);
 async function submit(e){
  e.preventDefault();if(busy)return;
  setBusy(true);setError('');
  try{
   await api('beta/signup','POST',{token:invitation,...Object.fromEntries(new FormData(e.currentTarget))});
   close();
   await onLogin();
  }catch(e){setError(e.message);if(e.status===410)setReady(false);}
  finally{setBusy(false);}
 }
 return <div className="login-page" style={{display:'grid',gridTemplateColumns:'1fr'}}><div className="login-form-panel">
  <img src="/iron-heart-logo.png" alt="Iron Heart Strength" width="88"/>
  <h2>Join Iron Heart</h2>
  {error&&<p role="alert" className="error">{error}</p>}
  {!ready&&!error&&<p>Checking your invitation…</p>}
  {ready&&<form onSubmit={submit}>
   <p>Use the email your coach invited. Joining adds you to their roster.</p>
   <label className="field">Username<input required name="username" maxLength={30} autoComplete="username" autoCapitalize="none" autoCorrect="off"/></label>
   <label className="field">Recovery email<input required name="email" type="email" autoComplete="email" autoCapitalize="none"/></label>
   <label className="field">Create password (12+ characters)<input required name="password" type="password" minLength={12} maxLength={200} autoComplete="new-password"/></label>
   <button className="btn" disabled={busy}>Create athlete account</button>
  </form>}
  <button className="text-button" disabled={busy} onClick={close}>Back to sign in</button>
 </div></div>;
}
