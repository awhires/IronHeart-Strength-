import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {hashPassword} from './store.mjs';

// Issued codes contain exactly 24 random bytes in hex. Ignore only copy/paste formatting.
export function invitationToken(value){
 const code=typeof value==='string'?value.replace(/[\s\u200b\u200e\u200f]/gu,''):'';
 return /^[a-fA-F0-9]{48}$/.test(code)?digest(code.toLowerCase()):null;
}
const digest=code=>createHash('sha256').update(code).digest('hex');
const reject=(status,message)=>{throw Object.assign(new Error(message),{status});};
function emailOf(value){
 const email=typeof value==='string'?value.trim().toLowerCase():'';
 if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))reject(400,'Enter a valid email address.');
 return email;
}

const lifetime=7*86400000;
export function privateBeta(db,configured=process.env.PRIVATE_BETA_LIMIT){
 const capacity=/^[1-9]\d*$/.test(configured)&&Number.isSafeInteger(Number(configured))?Number(configured):5;
 db.exec(`CREATE TABLE IF NOT EXISTS beta_members(
  athlete TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  coach TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT);
 CREATE TABLE IF NOT EXISTS beta_invites(
  token TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,
  coach TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS beta_links(
  id TEXT PRIMARY KEY,token_hash TEXT NOT NULL UNIQUE,email TEXT NOT NULL,
  coach TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created INTEGER NOT NULL,expires INTEGER NOT NULL,used INTEGER,revoked INTEGER,
  CHECK(used IS NULL OR revoked IS NULL));
 CREATE INDEX IF NOT EXISTS beta_links_owner ON beta_links(coach,created);`);
 const owner=db.prepare('SELECT coach FROM beta_members WHERE athlete=?');
 function permits(coach,id){
  if(typeof id!=='string')return false;
  const member=owner.get(id);
  return !member||member.coach===coach;
 }
 function atomic(fn){
  db.exec('BEGIN IMMEDIATE');
  try{const value=fn();db.exec('COMMIT');return value;}
  catch(e){db.exec('ROLLBACK');throw e;}
 }
 function members(){
  return db.prepare('SELECT count(*) AS n FROM beta_members').get().n;
 }
 function invite(coach,address,link=false){
  const email=emailOf(address);
  return atomic(()=>{
   const now=Date.now(),expires=now+lifetime;
   if(db.prepare('SELECT 1 FROM users WHERE email=?').get(email))reject(409,'This address is unavailable. Check your roster.');
   const legacy=db.prepare('SELECT count(*) AS n FROM beta_invites WHERE expires>? AND email<>?').get(now,email);
   const pending=db.prepare('SELECT count(*) AS n FROM beta_links WHERE used IS NULL AND revoked IS NULL AND expires>? AND email<>?').get(now,email);
   if(members()+legacy.n+pending.n>=capacity)reject(409,'All beta places are reserved. Revoke a pending link or wait for one to expire.');
   db.prepare('UPDATE beta_links SET revoked=? WHERE email=? AND used IS NULL AND revoked IS NULL AND expires>?').run(now,email,now);
   db.prepare('DELETE FROM beta_invites WHERE email=? OR expires<=?').run(email,now);
   if(link){
    const id=randomUUID(),token=randomBytes(32).toString('base64url');
    db.prepare('INSERT INTO beta_links(id,token_hash,email,coach,created,expires) VALUES(?,?,?,?,?,?)').run(id,digest(token),email,coach,now,expires);
    return {id,inviteToken:token,expires};
   }
   const code=randomBytes(24).toString('hex');
   db.prepare('INSERT INTO beta_invites VALUES(?,?,?,?)').run(invitationToken(code),email,coach,expires);
   return {code,expires};
  });
 }
 function list(coach){
  return {capacity,links:db.prepare(`SELECT id,email,created,expires,
   CASE WHEN used IS NOT NULL THEN 'Used' WHEN revoked IS NOT NULL THEN 'Revoked'
   WHEN expires<=? THEN 'Expired' ELSE 'Pending' END AS status
   FROM beta_links WHERE coach=? ORDER BY created DESC,rowid DESC`).all(Date.now(),coach)};
 }
 function revoke(coach,id){
  const now=Date.now();
  if(typeof id!=='string'||!db.prepare('UPDATE beta_links SET revoked=? WHERE coach=? AND id=? AND expires>? AND used IS NULL AND revoked IS NULL').run(now,coach,id,now).changes)
   reject(409,'This invitation is no longer pending.');
  return {ok:true};
 }
 function validLink(value){
  if(typeof value!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(value))reject(400,'Invalid invitation link. Ask your coach for a new link.');
  const row=db.prepare("SELECT i.* FROM beta_links i JOIN users u ON u.id=i.coach WHERE u.role='coach' AND i.token_hash=?").get(digest(value));
  if(!row)reject(400,'Invalid invitation link. Ask your coach for a new link.');
  if(row.used!==null)reject(410,'Invitation already used. Sign in with your existing account.');
  if(row.revoked!==null)reject(410,'Invitation revoked. Use the newest link from your coach.');
  if(row.expires<=Date.now())reject(410,'Invitation expired. Ask your coach for a new link.');
  return row;
 }
 function register(input){
  if(!input||Object.hasOwn(input,'token')===Object.hasOwn(input,'code')||Object.keys(input).some(k=>!['username','password','email','code','token'].includes(k)))reject(400,'Only athlete sign-up fields are accepted.');
  const {password,code}=input,email=emailOf(input.email);
  const username=typeof input.username==='string'?input.username.trim():'';
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,29}$/.test(username))reject(400,'Choose 3–30 letters, digits, dots, dashes or underscores. Start with a letter or digit.');
  if(typeof password!=='string'||password.trim().length<12||password.length>200)reject(400,'Choose a password of 12–200 characters.');
  const token=invitationToken(code);
  return atomic(()=>{
   const link=Object.hasOwn(input,'token')?validLink(input.token):null;
   if(link&&email!==link.email)reject(400,'Enter the email address your coach invited.');
   const row=link||db.prepare("SELECT i.coach FROM beta_invites i JOIN users u ON u.id=i.coach WHERE u.role='coach' AND i.token=? AND i.email=? AND i.expires>?").get(token,email,Date.now());
   if(!row)reject(400,'Use the latest unused code and the exact email your coach invited. Codes expire after 7 days.');
   if(db.prepare('SELECT 1 FROM users WHERE email=?').get(email)||db.prepare('SELECT 1 FROM beta_members WHERE username=?').get(username))reject(409,'Username or email unavailable. Try another username or contact your coach.');
   if(members()>=capacity)reject(409,'All beta places are filled. Contact your coach.');
   const id=randomUUID();
   db.prepare("INSERT INTO users(id,email,name,role,password) VALUES(?,?,?,'athlete',?)").run(id,email,username,hashPassword(password));
   db.prepare('INSERT INTO beta_members VALUES(?,?,?)').run(id,username,row.coach);
   if(link){
    const now=Date.now();
    if(!db.prepare('UPDATE beta_links SET used=? WHERE id=? AND used IS NULL AND revoked IS NULL AND expires>?').run(now,link.id,now).changes)
     reject(410,'Invitation no longer available.');
   }else db.prepare('DELETE FROM beta_invites WHERE token=?').run(token);
   return db.prepare('SELECT * FROM users WHERE id=?').get(id);
  });
 }
 function active(token){
  return !!token&&!!db.prepare('SELECT 1 FROM beta_invites WHERE token=? AND expires>?').get(token,Date.now());
 }
 return {invite,register,permits,active,list,revoke,preview:value=>({expires:validLink(value).expires}),isMember:id=>!!owner.get(id)};
}
