import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');

test('390px rolling program window and Back retain context and guard workout edits',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'ih-nav-')),base='http://127.0.0.1:4332';
 const server=spawn(process.execPath,['server/index.mjs','--test-server'],{env:{...process.env,PORT:'4332',HOST:'127.0.0.1',DEMO_MODE:'true',AI_ENABLED:'false',IH_UI_TEST_SERVER:'true',IH_TEST_VISIBILITY_NOW:'2026-12-20T18:00:00Z',DB_PATH:join(dir,'test.sqlite')},stdio:['ignore','pipe','pipe']});
 let output='',browser;server.stdout.on('data',c=>output+=c);server.stderr.on('data',c=>output+=c);
 t.after(async()=>{await browser?.close();if(server.exitCode===null){const done=once(server,'exit');server.kill();await done;}await rm(dir,{recursive:true,force:true});});
 for(let i=0;i<150&&!output.includes('Iron Heart Strength:');i++)await new Promise(r=>setTimeout(r,50));
 assert.match(output,/Iron Heart Strength:/);
 browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE});
 const context=await browser.newContext({viewport:{width:390,height:844},timezoneId:'America/Chicago'}),page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const coach=await context.request.post(base+'/api/demo',{data:{role:'coach',native:true}}),token=(await coach.json()).token;
 const request=async(path,data)=>{const r=await context.request.post(base+'/api/'+path,{headers:{Authorization:'Bearer '+token},data});assert.equal(r.status(),200,await r.text());return r.json();};
 const data=await(await context.request.get(base+'/api/data',{headers:{Authorization:'Bearer '+token}})).json();
 const original=data.programs[0],program=await request('programs',{...original,id:undefined,name:'Window test',weeks:6,visibilityWeeks:2,plan:Array.from({length:6},(_,i)=>({week:i+1,sessions:structuredClone(original.sessions)}))});
 await request('assign',{programId:program.id,athleteId:'jordan',startDate:'2026-12-14'});
 await context.request.post(base+'/api/demo',{data:{role:'athlete'}});
 await page.goto(base);
 await page.getByRole('button',{name:'My Programs & Discover'}).click();
 await page.locator('article').filter({hasText:'Window test'}).getByRole('button',{name:'Open training'}).click();
 await page.getByRole('button',{name:'Week 1',exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Week 2',exact:true}).count(),1);
 assert.equal(await page.getByRole('button',{name:'Week 3',exact:true}).count(),0);
 await page.getByRole('button',{name:'Back',exact:true}).click();
 await page.getByRole('heading',{name:'Programs',exact:true}).waitFor();
 await page.getByRole('navigation',{name:'Athlete navigation'}).getByRole('button',{name:'Log',exact:true}).click();
 await page.getByRole('heading',{name:'Workout Tracker'}).waitFor();
 await page.getByLabel('Workout name').fill('Unsaved test');
 await page.getByRole('button',{name:'+ Add Exercise',exact:true}).click();
 await page.getByRole('region',{name:'Exercise library selector'}).waitFor();
 await page.goBack();
 await page.getByRole('region',{name:'Exercise library selector'}).waitFor({state:'hidden'});
 assert.equal(await page.getByLabel('Workout name').inputValue(),'Unsaved test');
 const canceled=page.waitForEvent('dialog').then(async dialog=>{assert.match(dialog.message(),/Unsaved changes/);await dialog.dismiss();});
 await Promise.all([page.goBack(),canceled]);
 assert.equal(await page.getByLabel('Workout name').inputValue(),'Unsaved test');
 let dismissed=false;page.once('dialog',async dialog=>{dismissed=true;await dialog.dismiss();});
 await page.getByRole('navigation',{name:'Athlete navigation'}).getByRole('button',{name:'Home',exact:true}).click();
 assert.equal(dismissed,true);assert.equal(await page.getByLabel('Workout name').inputValue(),'Unsaved test');
 page.once('dialog',dialog=>dialog.accept());
 await page.getByRole('navigation',{name:'Athlete navigation'}).getByRole('button',{name:'Progress',exact:true}).click();
 await page.getByRole('button',{name:'5RM',exact:true}).click();
 await page.getByRole('button',{name:'Cardio & Hybrid',exact:true}).click();
 await page.getByRole('button',{name:'Back',exact:true}).click();
 assert.equal(await page.getByRole('button',{name:'5RM',exact:true}).getAttribute('aria-pressed'),'true');
 await page.getByRole('navigation',{name:'Athlete navigation'}).getByRole('button',{name:'More',exact:true}).click();
 await page.getByRole('button',{name:'Workout history',exact:true}).click();
 await page.getByLabel('Search workouts').fill('Bench');
 await page.getByLabel('Workout category').selectOption('Strength');
 await page.goBack();
 await page.getByRole('heading',{name:'More',exact:true}).waitFor();
 await page.getByRole('button',{name:'Workout history',exact:true}).click();
 assert.equal(await page.getByLabel('Search workouts').inputValue(),'Bench');
 assert.equal(await page.getByLabel('Workout category').inputValue(),'Strength');
 // Exercise the real Capacitor listener in a separate WebView-like context.
 const native=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const phone=await native.newPage();
 phone.on('pageerror',e=>errors.push(e.message));
 await phone.addInitScript(()=>{
  window.androidBridge={};
  window.listeners={};
  window.Capacitor={
   PluginHeaders:[{name:'App',methods:[{name:'addListener'},{name:'removeListener'},{name:'minimizeApp',rtype:'promise'}]}],
   nativeCallback(plugin,method,{eventName},callback){
    if(method==='addListener')window.listeners[eventName]=callback;
    else if(window.listeners[eventName]===callback)delete window.listeners[eventName];
    return eventName;
   },
   async nativePromise(plugin,method){if(method==='minimizeApp')window.minimized=true;}
  };
 });
 await phone.goto(base);
 await phone.getByRole('button',{name:'Athlete view',exact:true}).click();
 await phone.getByRole('button',{name:'My Programs & Discover'}).click();
 await phone.getByRole('heading',{name:'Programs',exact:true}).waitFor();
 const nativeBack=()=>phone.evaluate(()=>window.listeners.backButton({canGoBack:false}));
 await nativeBack();
 await phone.getByRole('button',{name:'My Programs & Discover'}).waitFor();
 await phone.getByRole('navigation',{name:'Athlete navigation'}).getByRole('button',{name:'Log',exact:true}).click();
 await phone.getByLabel('Workout name').fill('Keep this workout');
 const keep=phone.waitForEvent('dialog').then(async dialog=>{assert.match(dialog.message(),/Unsaved changes/);await dialog.dismiss();});
 await Promise.all([nativeBack(),keep]);
 assert.equal(await phone.getByLabel('Workout name').inputValue(),'Keep this workout');
 assert.equal(await phone.evaluate(()=>!!window.minimized),false);
 await native.close();
 assert.deepEqual(errors,[]);
});
