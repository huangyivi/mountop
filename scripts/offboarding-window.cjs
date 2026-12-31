const {app,dialog,session}=require('electron');
const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs');
const {basename,join}=require('node:path');
const assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
const {execFileSync}=require('node:child_process');
const stage=process.argv.at(-1);
assert(basename(__dirname).startsWith('mounttop-offboarding-'));
app.setPath('userData',join(__dirname,'profile'));
app.commandLine.appendSwitch('disable-background-networking');
const source=join(__dirname,`sample-${stage==='restart'?'owner':stage}`);
fs.mkdirSync(source,{recursive:true});
fs.mkdirSync(join(__dirname,'data'),{recursive:true});
const db=new DatabaseSync(join(__dirname,'data','mounttop.db'));
const events=[];
let shortDeadline=false;
const timer=global.setTimeout;
global.setTimeout=(fn,ms,...args)=>timer(fn,shortDeadline&&ms===20000?65:ms,...args);
dialog.showMessageBox=async()=>({response:1});
void app.whenReady().then(()=>session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_,callback)=>callback({cancel:true})));

function exists(name){return fs.existsSync(join(source,name));}
function text(name){return fs.readFileSync(join(source,name),'utf8');}
function alive(pid){
  try{return !/^Z/.test(execFileSync('/bin/ps',['-p',pid,'-o','stat='],{encoding:'utf8'}).trim());}
  catch{return false;}
}
async function until(predicate){for(let i=0;i<160;i++){if(await predicate())return;await delay(35);}throw Error('fixture condition timed out');}
function counts(id){return db.prepare("SELECT count(*) n FROM departure_events WHERE employeeId=? AND type='employee.terminated'").get(id).n;}

app.on('browser-window-created',(_,win)=>win.webContents.once('did-finish-load',()=>{
  const js=code=>win.webContents.executeJavaScript(code);
  const api=(method,...args)=>js(`window.mounttop[${JSON.stringify(method)}](...${JSON.stringify(args)})`);
  const terminate=(id,retry=false)=>api('confirmDeparture',{id,kind:'NORMAL',reason:'isolated fixture',retry});
  const fire=async()=>{
    if(stage==='visual'||stage==='visual-restart')return require('./offboarding-visual.cjs')(win,db,__dirname,stage==='visual-restart');
    if(stage==='restart'){
      const row=await api('departurePreview','dev');
      assert.equal(row.departure.status,'FAILED');assert.equal(row.employee.firedAt,null);
      await assert.rejects(terminate('dev'),/重试/);
      assert.equal((await terminate('dev',true)).status,'TERMINATED');
      assert.equal(counts('dev'),1);
      return [{restart:'PENDING → FAILED; explicit retry completed once'}];
    }
    if(stage==='owner'){
      // Reset only fixture identities so the Owner scenario starts with two eligible employees.
      db.prepare("DELETE FROM departures WHERE employeeId='dev'").run();
      db.prepare("DELETE FROM departure_events WHERE employeeId='dev'").run();
      db.prepare("UPDATE employees SET fired_at=NULL WHERE id='dev'").run();
    }
    for(const [id,name,role] of [['lead','Fixture Owner','owner'],['dev','Fixture Developer','backend'],['peer','Fixture Colleague','qa']]){
      const part=role==='owner'?1:id==='dev'?2:3;
      const look=JSON.stringify({version:3,detailId:0,hairId:part,topId:part,pantsId:2,hair:part,skin:part,fabric:part});
      db.prepare(`INSERT OR IGNORE INTO employees (id,name,role,persona,style,system_prompt,appearance_seed,appearance,hired_at) VALUES(?,?,?,'fixture','fixture','fixture',0,?,?)`).run(id,name,role,look,new Date().toISOString());
    }
    const choice={kind:'codex',model:'fixture'};
    await api('saveAgentSettings',{owner:choice,staff:choice,executables:{codex:join(__dirname,'fixture-agent')}});
    const project=await api('createProject',`Fixture ${stage}`,source);
    const dirty=text('tracked.txt');
    assert.equal(dirty,'uncommitted owner edit\n');
    const execution=api('execute',project.id,stage==='owner'?'延迟退出':'普通取消').catch(error=>String(error));
    await until(()=>exists('leaders')&&exists('children')&&exists('writes'));
    const pids=[Number(text('leaders').trim()),Number(text('children').trim())];
    assert(pids.every(alive));
    const target=stage==='owner'?'lead':'dev';
    assert.equal((await api('departurePreview',target)).running,true);
    assert.equal(counts(target),0);
    if(stage==='owner'){
      shortDeadline=true;
      await assert.rejects(terminate(target),/未核实/);
      shortDeadline=false;
      assert.equal((await api('departurePreview',target)).departure.status,'FAILED');
      assert.equal(counts(target),0);
      assert(pids.some(alive));
      await execution;
      await assert.rejects(api('execute',project.id,'仍须暂停'),/招聘技术负责人/);
    }
    const done=await terminate(target,stage==='owner');
    assert.equal(done.status,'TERMINATED');
    assert.equal((await terminate(target,true)).id,done.id);assert.equal(counts(target),1);
    await execution;
    assert(pids.every(pid=>!alive(pid)));
    const saved=text('writes');await delay(170);assert.equal(text('writes'),saved);
    assert.equal(text('tracked.txt'),dirty);
    assert.equal(execFileSync('git',['status','--short','--','tracked.txt'],{cwd:source,encoding:'utf8'}).trim(),'M tracked.txt');
    events.push({stage,cliExited:true,childExited:true,writesAfterStop:0,terminationEvents:counts(target),dirtyFilePreserved:true});
    if(stage==='worker'){
      assert.equal(text('peer').trim(),'ran');
      assert.equal(db.prepare("SELECT state FROM agent_tasks WHERE projectId=? AND employeeId='dev'").get(project.id).state,'BLOCKED');
      events.push({colleague:'completed',departedTask:'BLOCKED'});
    }
    if(stage==='owner'){
      await assert.rejects(api('execute',project.id,'未招聘不可派工'),/招聘技术负责人/);
      const candidate={name:'Fixture Replacement',gender:'未注明',persona:'fixture',style:'fixture',background:'fixture',strengths:[],systemPrompt:'fixture',appearanceSeed:123,appearance:{version:3,detailId:1,hairId:1,topId:1,pantsId:1,hair:1,skin:1,fabric:1}};
      const replacement=await api('hire',candidate,'owner');
      const runId=await api('execute',project.id,'交接重派');
      assert.equal(text('handoff').trim(),'received');
      assert.equal(db.prepare('SELECT employeeId,state FROM agent_runs WHERE id=?').get(runId).employeeId,replacement.id);
      assert.equal(db.prepare('SELECT state FROM agent_runs WHERE id=?').get(runId).state,'COMPLETED');
      const old=db.prepare("SELECT state FROM agent_tasks WHERE projectId=? AND employeeId='dev'").get(project.id);
      assert.equal(old.state,'BLOCKED');
      assert.equal(db.prepare("SELECT employeeId FROM agent_tasks WHERE teamId=?").get(runId).employeeId,'peer');
      events.push({timeout:'blocked with process still alive',dispatchPaused:true,newOwnerReceivedHandoff:true,reassignedTo:'fixture colleague'});
      // Simulate an interrupted transaction on the fixture database before actual cold launch.
      db.prepare('INSERT INTO departures VALUES(?,?,?,?,?,?,?)').run('fixture-interrupted','dev','NORMAL','fixture','PENDING',new Date().toISOString(),'');
    }
    return events;
  };
  fire().then(result=>{
    fs.writeFileSync(join(__dirname,`${stage}.json`),JSON.stringify(result,null,2)+'\n');
    console.log('PASS',stage,JSON.stringify(result));app.exit(0);
  }).catch(error=>{console.error(String(error),error.stack?.split('\n').slice(1,4).join('\n'));app.exit(1);});
}));
require('./dist-electron/main.cjs');
