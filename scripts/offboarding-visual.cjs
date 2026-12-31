const fs=require('node:fs');
const {join}=require('node:path');
const assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');

module.exports=async function visual(win,db,lab,restart){
  const w=win.webContents;w.setBackgroundThrottling(false);
  const js=code=>w.executeJavaScript(code,true);
  const check=async(condition)=>{
    for(let i=0;i<180;i++){if(await js(condition))return;await delay(35);}
    throw Error('Visual fixture timed out: '+condition);
  };
  const click=async(selector,label)=>{
    const find=`[...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>e.getClientRects().length&&!e.disabled&&e.textContent.trim().includes(${JSON.stringify(label)}))`;
    await check(`Boolean(${find})`);await js(`${find}.click();void 0`);
  };
  const results=[];
  const state=id=>db.prepare('SELECT fired_at FROM employees WHERE id=?').get(id).fired_at;
  const events=(id,type)=>db.prepare('SELECT count(*) n FROM departure_events WHERE employeeId=? AND type=?').get(id,type).n;
  const shot=async name=>{
    if(name!=='departure-action')await js(`Promise.allSettled(document.getAnimations().filter(a=>a.effect.getTiming().iterations<Infinity).map(a=>a.finished))`);
    fs.writeFileSync(join(lab,name+'.png'),(await w.capturePage()).toPNG());
  };
  await check(`Boolean(document.querySelector('.world')?.dataset.boss)`);
  if(restart){
    assert(state('vis-close'));assert.equal(events('vis-close','employee.terminated'),1);
    assert.equal(events('vis-close','office.execution.animation.completed'),0);
    assert.equal(await js(`Boolean(document.querySelector('.departure-scene'))`),false);
    await click('.team-link','在职');
    await click('.departure-archive > summary','离职档案');
    await check(`document.querySelector('.departure-archive').textContent.includes('Fixture Close')`);
    await shot('reopened-archive');
    return [{closedDuringAnimation:true,coldRestartArchived:true,visualNotReplayed:true}];
  }
  const effectsSource=join(lab,'sample-owner','tracked.txt');
  const dirtyBefore=fs.readFileSync(effectsSource,'utf8');
  const name=id=>({full:'Full',short:'Short',normal:'Normal',close:'Close',none:'None'})[id];
  const open=async(id,special=true)=>{
    await click('.team-link','在职');await click('.roster button',`Fixture ${name(id)}`);
    await click('.profile details summary','离职管理');
    await click('.profile button',special?'处决':'解除雇佣');
    await check(`document.querySelector('.departure-dialog').textContent.includes('未完成任务：0')`);
  };
  await js(`(()=>{
    const Original=window.AudioContext;
    const connect=AudioNode.prototype.connect;
    window.qaTones=0;
    window.AudioContext=class extends Original {
      constructor(...args){super(...args);window.qaAudio=this;this.qaSink=this.createMediaStreamDestination();}
      createOscillator(){window.qaTones++;return super.createOscillator();}
    };
    AudioNode.prototype.connect=function(...args){if(args[0]===this.context.destination&&this.context.qaSink)connect.call(this,this.context.qaSink);return connect.apply(this,args);};
  })()`);
  await click('.sound','');
  await click('.team-link','在职');await click('.roster button','Fixture Replacement');
  await click('.profile details summary','离职管理');await click('.profile button','解除雇佣');
  await check(`document.querySelector('.departure-dialog .departure-warning')?.textContent.includes('暂停新派工')`);
  await click('.departure-dialog button','取消');
  await click('.team-link','在职');await click('.roster button','Fixture Full');
  await click('.profile footer button','定位工位');
  await check(`Boolean(document.querySelector('.context .departure-menu'))`);
  assert.equal(events('vis-full','employee.termination.confirmed'),0);
  await click('.departure-menu summary','离职');await click('.departure-menu button','处决');
  await check(`document.querySelector('.departure-dialog')?.textContent.includes('未完成任务：0')`);
  await shot('departure-confirmation');
  const occupied=await js(`JSON.parse(document.querySelector('.world').dataset.seats)`);
  await click('.departure-dialog button','取消');
  assert.equal(state('vis-full'),null);assert.equal(events('vis-full','employee.termination.confirmed'),0);
  results.push({cancelLeavesEmployeeAndEventsUnchanged:true,ownerLossWarningShown:true});
  await open('normal',false);
  db.exec("CREATE TRIGGER force_fixture_departure_failure BEFORE UPDATE OF fired_at ON employees WHEN NEW.id='vis-normal' BEGIN SELECT RAISE(ABORT,'fixture forced write failure'); END;");
  await click('.departure-dialog button','确认解除雇佣');
  await check(`Boolean(document.querySelector('.departure-dialog .error'))`);
  assert.equal(state('vis-normal'),null);
  assert.equal(events('vis-normal','employee.terminated'),0);
  await check(`Boolean(document.querySelector('.departure-dialog input[type=checkbox]'))`);
  db.exec('DROP TRIGGER force_fixture_departure_failure');
  await js(`document.querySelector('.departure-dialog input[type=checkbox]').click();void 0`);
  await click('.departure-dialog button','确认解除雇佣');
  await check(`!document.querySelector('.departure-dialog')`);
  assert(state('vis-normal'));assert.equal(events('vis-normal','employee.terminated'),1);
  assert.equal(await js(`Boolean(document.querySelector('.departure-scene'))`),false);
  results.push({databaseFailurePreservedEmployee:true,explicitRetryCompletedOnce:true,normalWithoutAnimation:true});

  const recordings=[];let recording=true;
  const tonesBefore=await js(`window.qaTones`);
  await js(`(async()=>{
    await window.qaAudio.resume();
    const recorder=new MediaRecorder(window.qaAudio.qaSink.stream);const chunks=[];
    recorder.ondataavailable=event=>chunks.push(event.data);
    window.qaAudioCapture=()=>new Promise(resolve=>{recorder.onstop=async()=>resolve(Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer())));recorder.stop();});
    recorder.start();
  })()`);
  const capture=(async()=>{
    while(recording){
      const path=join(lab,`frame-${recordings.length}.png`);
      fs.writeFileSync(path,(await w.capturePage()).toPNG());recordings.push({path,time:performance.now()});await delay(72);
    }
  })();
  await open('full');
  await js(`(()=>{const b=[...document.querySelectorAll('.departure-dialog button')].find(e=>e.textContent==='确认处决并离职');b.click();b.click();})()`);
  const phases=new Set();
  let action=false;
  for(let i=0;i<100;i++){
    const phase=await js(`document.querySelector('.departure-scene')?.dataset.phase`);
    if(phase){phases.add(phase);if(phase==='EXECUTION_ANIMATION'&&!action){action=true;await shot('departure-action');}}
    if(!phase&&phases.size)break;
    await delay(48);
  }
  await check(`!document.querySelector('.departure-scene')&&Boolean(document.querySelector('.toast'))`);
  await check(`!Object.hasOwn(JSON.parse(document.querySelector('.world').dataset.seats),'vis-full')`);
  const remaining=await js(`JSON.parse(document.querySelector('.world').dataset.seats)`);
  assert(!Object.values(remaining).includes(occupied['vis-full']));
  await shot('departure-result');await delay(400);recording=false;await capture;
  const sound=await js(`window.qaAudioCapture()`);
  assert(sound.length>1000);
  assert((await js('window.qaTones'))>=tonesBefore+6);
  fs.writeFileSync(join(lab,'departure-audio.webm'),Buffer.from(sound));
  fs.writeFileSync(join(lab,'frames.txt'),recordings.map((frame,i)=>`file '${frame.path}'\nduration ${((recordings[i+1]?.time??frame.time+100)-frame.time)/1000}\n`).join('')+`file '${recordings.at(-1).path}'\n`);
  assert.deepEqual([...phases],['PREPARING','DIALOGUE','EXECUTION_ANIMATION','TARGET_EXIT','RECOVERY']);
  assert.equal(events('vis-full','employee.terminated'),1);
  assert.equal(events('vis-full','office.execution.animation.completed'),1);
  results.push({phases:[...phases],capturedFrames:recordings.length,repeatedClickTerminationEvents:1,vacantDesk:true,recordedWebAudioBytes:sound.length});

  await click('.agent-settings-link','设置');
  await js(`(()=>{const e=document.querySelector('[aria-label="演出强度"]');e.value='short';e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await click('.agent-settings .bar button','关闭');
  await click('.sound','');
  const silentStart=await js('window.qaTones');
  win.setContentSize(980,610);
  await check('innerWidth===980 && innerHeight===610');
  await open('short');await click('.departure-dialog button','确认处决并离职');
  await click('.departure-scene button','跳过演出');
  await check(`!document.querySelector('.departure-scene')`);
  assert(state('vis-short'));assert.equal(events('vis-short','employee.terminated'),1);
  assert.equal(await js('window.qaTones'),silentStart);
  assert.equal(fs.readFileSync(effectsSource,'utf8'),dirtyBefore);
  results.push({shortCanSkip:true,window:'980x610',mutedOscillators:0,uncommittedTrackedFileUnchanged:true});

  await click('.agent-settings-link','设置');
  await js(`(()=>{const e=document.querySelector('[aria-label="演出强度"]');e.value='none';e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await click('.agent-settings .bar button','关闭');
  await open('none');await click('.departure-dialog button','确认处决并离职');
  await check(`!document.querySelector('.departure-dialog')`);
  assert(state('vis-none'));assert.equal(events('vis-none','office.execution.animation.started'),0);
  assert.equal(await js(`Boolean(document.querySelector('.departure-scene'))`),false);
  results.push({specialWithoutVisualStillTerminated:true});

  await click('.agent-settings-link','设置');
  await js(`(()=>{const e=document.querySelector('[aria-label="演出强度"]');e.value='full';e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await click('.agent-settings .bar button','关闭');

  await open('close');await click('.departure-dialog button','确认处决并离职');
  await check(`Boolean(document.querySelector('.departure-scene'))`);
  assert(state('vis-close'));assert.equal(events('vis-close','office.execution.animation.completed'),0);
  results.push({persistedBeforeAnimationEnds:true});
  return results;
};
