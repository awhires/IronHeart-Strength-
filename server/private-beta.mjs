import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {hashPassword} from './store.mjs';

const digest=code=>createHash('sha256').update(code).digest('hex');
const reject=(status,message)=>{throw Object.assign(new Error(message),{status});};
function emailOf(value){
 const email=typeof value==='string'?value.trim().toLowerCase():'';
 if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))reject(400,'Enter a valid email address.');
 return email;
}

export function privateBeta(db){
 db.exec(`CREATE TABLE IF NOT EXISTS beta_members(
  athlete TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  coach TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT);
 CREATE TABLE IF NOT EXISTS beta_invites(
  token TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,
  coach TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires INTEGER NOT NULL);`);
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
 function invite(coach,address){
  const email=emailOf(address);
  return atomic(()=>{
   db.prepare('DELETE FROM beta_invites WHERE expires<=?').run(Date.now());
   if(db.prepare('SELECT 1 FROM users WHERE email=?').get(email))reject(409,'This address is unavailable. Check your roster.');
   const seats=db.prepare('SELECT (SELECT count(*) FROM beta_members)+(SELECT count(*) FROM beta_invites WHERE email<>?) AS n').get(email);
   if(seats.n>=5)reject(409,'All five places are reserved. Wait for an invitation to expire or reissue it to the same address.');
   const code=randomBytes(24).toString('hex'),expires=Date.now()+7*86400000;
   db.prepare('INSERT INTO beta_invites VALUES(?,?,?,?) ON CONFLICT(email) DO UPDATE SET token=excluded.token,expires=excluded.expires').run(digest(code),email,coach,expires);
   return {code,expires};
  });
 }
 function register(input){
  if(!input||Object.keys(input).some(k=>!['username','password','email','code'].includes(k)))reject(400,'Only athlete sign-up fields are accepted.');
  const {password,code}=input,email=emailOf(input.email);
  const username=typeof input.username==='string'?input.username.trim():'';
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,29}$/.test(username))reject(400,'Choose 3–30 letters, digits, dots, dashes or underscores. Start with a letter or digit.');
  if(typeof password!=='string'||password.trim().length<12||password.length>200)reject(400,'Choose a password of 12–200 characters.');
  const token=digest(typeof code==='string'?code.trim():'');
  return atomic(()=>{
   const row=db.prepare("SELECT i.coach FROM beta_invites i JOIN users u ON u.id=i.coach WHERE u.role='coach' AND i.token=? AND i.email=? AND i.expires>?").get(token,email,Date.now());
   if(!row)reject(400,'Check the invited email and code, or ask your coach for a fresh invitation.');
   if(db.prepare('SELECT 1 FROM users WHERE email=?').get(email)||db.prepare('SELECT 1 FROM beta_members WHERE username=?').get(username))reject(409,'Username or email unavailable. Try another username or contact your coach.');
   const id=randomUUID();
   db.prepare("INSERT INTO users(id,email,name,role,password) VALUES(?,?,?,'athlete',?)").run(id,email,username,hashPassword(password));
   db.prepare('INSERT INTO beta_members VALUES(?,?,?)').run(id,username,row.coach);
   db.prepare('DELETE FROM beta_invites WHERE token=?').run(token);
   return db.prepare('SELECT * FROM users WHERE id=?').get(id);
  });
 }
 return {invite,register,permits,isMember:id=>!!owner.get(id)};
}
