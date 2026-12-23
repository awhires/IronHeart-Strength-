import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {openStore,verifyPassword} from '../server/store.mjs';
import {privateBeta} from '../server/private-beta.mjs';

const secret=()=>randomBytes(20).toString('hex');
async function setup(t,enabled=true){
 const dir=await mkdtemp(join(tmpdir(),'ih-beta-api-')),path=join(dir,'beta.sqlite');
 const pw=secret(),port=enabled?4373:4374,base='http://127.0.0.1:'+port;
 const server=spawn(process.execPath,['server/index.mjs','--production'],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1',DEMO_MODE:'false',COACH_EMAIL:'head@example.test',COACH_PASSWORD:pw,AI_ENABLED:'false',PRIVATE_BETA_LIMIT:'5',PRIVATE_IPHONE_BETA:String(enabled),DB_PATH:path},stdio:['ignore','pipe','pipe']});
 let output='',store;server.stdout.on('data',c=>output+=c);server.stderr.on('data',c=>output+=c);
 t.after(async()=>{store?.db.close();if(server.exitCode===null){const done=once(server,'exit');server.kill();await done;}await rm(dir,{recursive:true,force:true});});
 for(let i=0;i<150&&!output.includes('Iron Heart Strength:');i++)await new Promise(r=>setTimeout(r,50));
 assert.match(output,/Iron Heart Strength:/);
 store=openStore(path);
 const request=async(route,data,cookie='',status=200,headers={})=>{
  const resp=await fetch(base+'/api/'+route,{method:data?'POST':'GET',headers:{cookie,'content-type':'application/json','x-forwarded-proto':'https',origin:base.replace('http:','https:'),...headers},body:data?JSON.stringify(data):undefined});
  assert.equal(resp.status,status,route+' '+resp.status);
  if(status!==200)return resp.json().catch(()=>null);
  assert.equal(resp.headers.get('cache-control'),'no-store');
  assert.match(resp.headers.get('strict-transport-security'),/max-age/);
  const set=resp.headers.get('set-cookie'),value=await resp.json();
  if(set){assert.match(set,/HttpOnly; SameSite=Strict; Path=\/; Max-Age=604800; Secure/);assert.equal(value.token,undefined);value.cookie=set.split(';')[0];}
  return value;
 };
 const coach=await request('login',{email:'head@example.test',password:pw});
 return {request,store,coach:coach.cookie};
}

test('beta defaults closed, production requires secure proxy and same origin for registration',async t=>{
 const {request,coach}=await setup(t,false);
 assert.ok(!(await request('config')).privateBeta);
 await request('beta/invite',{},coach,403);
 await request('beta/links',{},coach,403);
 await request('beta/validate',{},'',401);
 await request('beta/signup',{},'',401);
 await request('data',null,coach,403,{'x-forwarded-proto':'http'});
 await request('me',null,coach,401,{'sec-fetch-site':'cross-site',origin:''});
 await request('me',null,coach,401,{origin:'https://localhost'});
 await request('data',null,coach,403,{origin:'https://unrelated.example'});
});

test('private signup binds a unique athlete to one coach and isolates histories, assignments and resets',async t=>{
 const {request,coach,store}=await setup(t);
 const password=secret(),email='one@example.test';
 store.addUser('second','other@example.test','Other','coach',password);
 const other=(await request('login',{email:'other@example.test',password})).cookie;
 const invite=async email=>(await request('beta/invite',{email},coach)).code;
 await request('beta/invite',{email},'',401);await request('beta/invite',{email},other,403);
 const body={email,password,username:'Runner',code:await invite(email)};
 const signup=(data,status)=>request('beta/signup',data,'',status);
 await signup({...body,role:'coach'},400);await signup({...body,email:'two@example.test'},400);
 await signup({...body,password:'short'},400);await signup({...body,username:'@bad'},400);
 const first=await signup(body);assert.equal(first.user.role,'athlete');const athleteId=first.user.id;
 await signup(body,400);await request('beta/invite',{email},coach,409);
 await request('beta/invite',{email},first.cookie,403);
 const row=store.db.prepare('SELECT password FROM users WHERE id=?').get(athleteId);
 assert.notEqual(row.password,password);assert.ok(verifyPassword(password,row.password));
 const secondEmail='two@example.test',two={email:secondEmail,password,username:'RUNNER',code:await invite(secondEmail)};
 await signup(two,409);const second=await signup({...two,username:'Runner2'});
 const program=(await request('data',null,coach)).programs[0];
 const assign={programId:program.id,athleteId,startDate:'2026-01-05'};
 await request('assign',assign,other,403);await request('assign',assign,second.cookie,403);
 const a=await request('assign',assign,coach);
 assert.equal((await request('data',null,first.cookie)).assignments[0].id,a.id);
 store.put('log',{id:'isolated-log',athleteId,sessionName:'Private check',exercises:[],date:'2026-01-05'},athleteId);
 for(const cookie of [second.cookie,other]){
  const data=await request('data',null,cookie);
  assert.ok(!JSON.stringify(data).includes(athleteId));assert.equal(data.logs.length,0);
  await request('invite',{athleteId},cookie,403);
  await request('delete',{kind:'athlete',id:athleteId},cookie,403);
  await request('move-workout',{id:a.id},cookie,403);
 }
 await request('ask-ai',{athleteId,question:'Last workout?'},other,403);
 const login=await request('login',{email:'runner',password});
 const reset=await request('invite',{athleteId},coach),next=secret();
 await request('redeem',{code:reset.code,password:next});
 await request('redeem',{code:reset.code,password:next},'',400);
 for(const cookie of [first.cookie,login.cookie])await request('data',null,cookie,401);
 await request('login',{email,password},'',401);
 assert.equal((await request('login',{email,password:next})).user.id,athleteId);
 privateBeta(store.db);
 assert.equal(store.get('log','isolated-log').athleteId,athleteId);
 assert.equal(store.get('assignment',a.id).athleteId,athleteId);
});

test('five places, rotated and expired invites, registration throttle independent of sign-in',async t=>{
 const {request,store,coach}=await setup(t);
 const email='0@example.test',invite=async email=>(await request('beta/invite',{email},coach)).code;
 const old=await invite(email),code=await invite(email);
 assert.notEqual(old,code);
 for(let i=1;i<5;i++)await invite(i+'@example.test');
 await request('beta/invite',{email:'extra@example.test'},coach,409);
 const body={username:'runner',password:secret(),email,code};
 await request('beta/signup',{...body,code:old},'',400);
 store.db.prepare('UPDATE beta_invites SET expires=0 WHERE email=?').run(email);
 await request('beta/signup',body,'',400);
 await invite('extra@example.test');
 for(let i=2;i<30;i++)await request('beta/signup',body,'',400);
 await request('beta/signup',body,'',429);
 await request('login',{email,password:body.password},'',401);
});

test('legacy beta codes guide reset users to signup and survive wrong email and copy formatting',async t=>{
 const {request,coach}=await setup(t);
 const email='test@example.test',password=secret();
 const {code}=await request('beta/invite',{email},coach);
 const body={code:code.toUpperCase().replace(/.{8}/g,'$& '),email,password,username:'BetaRun'};
 const hint=await request('redeem',{code:body.code,password},'',400);
 assert.equal(hint.code,'BETA_SIGNUP_REQUIRED');
 await request('beta/signup',{...body,email:'other@example.test'},'',400);
 assert.equal((await request('beta/signup',body)).user.role,'athlete');
 await request('beta/signup',body,'',400);
});

test('link validation is read-only, email-specific and single use even for competing signup requests',async t=>{
 const {request,coach,store}=await setup(t);
 const email='runner@example.test',password=secret();

 const {inviteToken:token,expires,id}=await request('beta/links',{email:' Runner@EXAMPLE.TEST '},coach);
 const timing=store.db.prepare('SELECT created,expires FROM beta_links WHERE id=?').get(id);
 assert.equal(expires,timing.expires);
 assert.equal(expires-timing.created,604800000);
 assert.ok(!JSON.stringify(store.db.prepare('select * from beta_links').all()).includes(token));
 const validate=()=>request('beta/validate',{token});
 for(let i=0;i<2;i++)assert.deepEqual(await validate(),{expires});
 await request('beta/validate',{token:'invalid'},'',400);
 await request('beta/validate',{token:'a'.repeat(43)},'',400);
 const body={token,email,username:'Owner',password};
 for(const fields of [{email:'incorrect@example.test'},{role:'coach'},{coach:'other'},{code:secret()},{token:'bad'},{password:'short'}])
  await request('beta/signup',{...body,...fields},'',400);
 const list=await request('beta/links',null,coach);
 assert.equal(list.links[0].status,'Pending');
 assert.deepEqual(Object.keys(list.links[0]).sort(),['created','email','expires','id','status']);
 assert.ok(!JSON.stringify(list).includes(token));
 const signup=()=>fetch('http://127.0.0.1:4373/api/beta/signup',{method:'POST',headers:{'Content-Type':'application/json','x-forwarded-proto':'https'},body:JSON.stringify(body)});
 const results=await Promise.all([signup(),signup()]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,410]);
 const {user}=await results.find(r=>r.ok).json();
 assert.equal(user.role,'athlete');
 assert.equal(store.db.prepare('SELECT coach FROM beta_members WHERE athlete=?').get(user.id).coach,'coach');
 assert.equal((await request('beta/links',null,coach)).links[0].status,'Used');
 await request('beta/revoke',{id},coach,409);
 await request('beta/validate',{token},'',410);
 await request('beta/signup',body,'',410);
});

test('scoped link management, reissue, revocation, expiry and shared five-seat limit',async t=>{
 const {request,coach,store}=await setup(t);
 const email='member@example.test',password=secret();
 store.addUser('other','other@example.test','Other','coach',password);
 const other=(await request('login',{email:'other@example.test',password})).cookie;
 const issue=email=>request('beta/links',{email},coach);
 const first=await issue(email),second=await issue(email.toUpperCase());
 assert.ok(first.inviteToken!==second.inviteToken);
 const body={email,password,username:'Member'};
 await request('beta/signup',{...body,token:first.inviteToken},'',410);
 const member=await request('beta/signup',{...body,token:second.inviteToken});
 const pending=await issue('new@example.test');
 for(const cookie of ['',other,member.cookie]){
  for(const [path,data] of [['links',null],['links',{email}],['revoke',{id:pending.id}]])
   await request('beta/'+path,data,cookie,cookie?403:401);
 }
 await request('beta/invite',{email:'old@example.test'},coach);
 const expired=await issue('expire@example.test');await issue('last@example.test');
 await request('beta/links',{email:'six@example.test'},coach,409);
 await request('beta/invite',{email:'six@example.test'},coach,409);
 await request('beta/revoke',{id:pending.id},coach);
 await request('beta/validate',{token:pending.inviteToken},'',410);
 await request('beta/signup',{...body,email:'new@example.test',token:pending.inviteToken},'',410);
 await issue('six@example.test');
 store.db.prepare('UPDATE beta_links SET expires=? WHERE id=?').run(expired.expires-604800001,expired.id);
 await request('beta/validate',{token:expired.inviteToken},'',410);
 await request('beta/signup',{...body,email:'expire@example.test',token:expired.inviteToken},'',410);
 const {links}=await request('beta/links',null,coach);
 assert.deepEqual([...new Set(links.map(l=>l.status))].sort(),['Expired','Pending','Revoked','Used']);
 await issue('replacement@example.test');
});

test('file-backed invites survive restart and failed registration rolls back before retry',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'beta-restart-')),path=join(dir,'local.sqlite');
 let store=openStore(path,true);
 t.after(async()=>{store.db.close();await rm(dir,{recursive:true,force:true});});
 let service=privateBeta(store.db,'1');
 const email='persist@example.test',body={email,password:secret(),username:'Reopened',token:service.invite('coach',email,true).inviteToken};
 store.db.close();store=openStore(path,true);service=privateBeta(store.db,'1');
 assert.equal(service.list('coach').links[0].status,'Pending');
 assert.throws(()=>service.invite('coach','another@example.test',true),e=>e.status===409);
 store.db.exec("CREATE TEMP TRIGGER simulated_failure BEFORE INSERT ON beta_members BEGIN SELECT RAISE(ABORT,'test failure'); END;");
 assert.throws(()=>service.register(body),/test failure/);
 assert.ok(!store.db.prepare('SELECT id FROM users WHERE email=?').get(email));
 assert.equal(service.list('coach').links[0].status,'Pending');
 store.db.exec('DROP TRIGGER simulated_failure');
 assert.equal(service.register(body).role,'athlete');
 store.db.close();store=openStore(path,true);service=privateBeta(store.db,'1');
 assert.equal(service.list('coach').links[0].status,'Used');
 assert.throws(()=>service.register(body),e=>e.status===410);
 assert.equal(privateBeta(store.db,'10').list('coach').capacity,10);
 assert.equal(privateBeta(store.db,'bad').list('coach').capacity,5);
});
