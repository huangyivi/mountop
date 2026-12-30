const { app, dialog, session } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const assert = require('node:assert/strict');
const { MT_STEP: step, MT_PROOF: out } = process.env;
assert(path.basename(__dirname).startsWith('mounttop-workspace-') && ['exercise', 'restart'].includes(step));
app.setPath('userData', __dirname);
app.commandLine.appendSwitch('disable-background-networking');
app
  .whenReady()
  .then(() =>
    session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_, cb) =>
      cb({ cancel: true }),
    ),
  );
const results = path.join(out, 'results.json');
const report =
  step === 'exercise' ? { checks: [], screens: {}, models: [] } : JSON.parse(fs.readFileSync(results));
const check = (title) => {
  report.checks.push(title);
  console.log('PASS', title);
};
const people = [
  'Robin Example',
  'Avery Example',
  'Morgan Example',
  'Taylor Example',
  'Casey Example',
  'Jordan Example',
  'Riley Example',
  'Cameron Example',
  'Alexandria Sample-Long-Name',
  'Skyler Example',
  'Finley Example',
];
const roles = [
  'owner',
  'frontend',
  'backend',
  'backend',
  'backend',
  'qa',
  'qa',
  'qa',
  'client',
  'frontend',
  'qa',
];
const assets = JSON.parse(fs.readFileSync(path.join(__dirname, 'dist-web/art/r1/catalog.json')));
const file = path.join(__dirname, 'data/mounttop.db');
const projectName = '原目录协作验收';
if (step === 'exercise') {
  const db = new DatabaseSync(file);
  db.exec(
    `CREATE TABLE employees(id TEXT PRIMARY KEY,name TEXT,role TEXT,appearance_seed INTEGER,hired_at TEXT,fired_at TEXT,persona TEXT,style TEXT,system_prompt TEXT,agent_kind TEXT,background TEXT,strengths TEXT)`,
  );
  for (let i = 0; i < people.length; i++) {
    const preset = Object.entries(assets.cast.presetBySeed).find(([, v]) => v === `${i + 1}${i + 1}`);
    db.prepare(`INSERT INTO employees VALUES(?,?,?,?,?,NULL,?,?,?,'chat',?,?)`).run(
      `e${i}`,
      people[i],
      roles[i],
      Number(preset?.[0] ?? 100 + i),
      new Date(1700000000000 + 1000 * i).toISOString(),
      '先给结论，再说取舍。',
      '用例子说明需求。',
      '离线验收测试角色',
      '长履历用于窗口滚动测试。'.repeat(90),
      '["方案评审","交互设计"]',
    );
  }
  db.exec('CREATE TABLE local_agent_settings (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL)');
  db.prepare('INSERT INTO local_agent_settings VALUES(1,?)').run(JSON.stringify({
    owner:{kind:'codex',model:''},staff:{kind:'codex',model:''},executables:{codex:path.join(__dirname,'codex-fixture')},
  }));
  db.close();
}
dialog.showOpenDialog = async () => ({
  canceled: false,
  filePaths: ['/isolated/' + 'workspace-segment/'.repeat(14) + 'mounttop'],
});
const nativeFolder = path.join(__dirname,'native-sample');
const nativeFile = path.join(nativeFolder,'probe.txt');
let nativeLaunches=0, approvals=0, permitNative=false;
dialog.showMessageBox=async(_win,options)=>{
  assert(options.detail.includes(nativeFolder));approvals++;
  return {response:permitNative?1:0};
};
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
require('node:child_process').spawn = (_cmd, args, options) => {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  const finish = (code) => { child.stdout.end(); child.stderr.end(); child.emit('close', code); };
  child.kill = () => finish(null);
  if(args[0]==='app-server'){
    require('node:readline').createInterface({input:child.stdin}).on('line',line=>{
      const {id,method}=JSON.parse(line);
      if(method==='initialize')child.stdout.write(JSON.stringify({id,result:{}})+'\n');
      if(method==='model/list')child.stdout.write(JSON.stringify({id,result:{data:[
        {model:'gpt-6.3-astra',displayName:'GPT 6.3 Astra'}, {model:'gpt-6.2-sol',displayName:'GPT 6.2 Sol'},
      ]}})+'\n');
    });
    child.kill=()=>{child.stdin.end();finish(null);};
    return child;
  }
  let input = '';
  child.stdin.on('data', chunk => { input += chunk; });
  child.stdin.on('end', () => {
    nativeLaunches++;
    const sandbox=args[args.indexOf('--sandbox')+1];
    const model=args[args.indexOf('--model')+1];
    assert.equal(options.cwd,nativeFolder);
    report.models.push(model);
    let text;
    if(input.includes('Split the user')){
      assert.equal(sandbox,'read-only');assert.equal(model,'gpt-6.3-astra');
      text=JSON.stringify({tasks:[{employeeId:'e1',title:'修改样例',goal:'Update probe file'},{employeeId:'e5',title:'检查样例',goal:'Verify probe file'}]});
    }else if(input.includes('Owner assignment:')){
      assert.equal(sandbox,'danger-full-access');assert.equal(model,'gpt-6.2-sol');
      if(input.includes('Owner assignment: Update probe file')){
        fs.appendFileSync(nativeFile,'\nworker write');text='Changed probe.txt';
      }else{assert.match(fs.readFileSync(nativeFile,'utf8'),/worker write/);text='Verified probe.txt';}
    }else{
      assert.equal(sandbox,'read-only');assert.equal(model,'gpt-6.3-astra');assert(input.includes('Verified probe.txt'));
      text='## 最终结论\n\n已由员工更新并复核 **probe.txt**。';
    }
    child.stdout.write(JSON.stringify({type:'item.completed',item:{type:'command_execution',id:'fixture',command:'probe fixture',exit_code:0,aggregated_output:text}})+'\n');
    child.stdout.write(JSON.stringify({type:'item.completed',item:{type:'agent_message',text}})+'\n');
    child.stdout.write('{"type":"turn.completed"}\n');finish(0);
  });
  return child;
};
app.on('browser-window-created', (_, win) => {
  const w = win.webContents;
  w.setBackgroundThrottling(false);
  const js = (expr) => w.executeJavaScript(expr);
  const wait = (expr) =>
    js(
      `(async()=>{const end=performance.now()+8000;while(!(${expr})){if(performance.now()>end)throw Error('UI timeout: '+document.body.innerText.slice(0,400));await new Promise(requestAnimationFrame)}return true})()`,
    ).catch((e) => {
      throw new Error(expr + ' ' + e.message);
    });
  const settle = () =>
    js(
      `(async()=>{await new Promise(requestAnimationFrame);await Promise.allSettled(document.getAnimations().filter(a=>a.effect.getTiming().iterations<Infinity).map(a=>a.finished));await new Promise(requestAnimationFrame);return true})()`,
    );
  const mouse = (pt) => {
    for (const type of ['mouseDown', 'mouseUp'])
      w.sendInputEvent({ type, button: 'left', clickCount: 1, ...pt });
  };
  async function button(selector, text = '') {
    const expr = `[...document.querySelectorAll('${selector}')].find(e=>e.innerText.includes(${JSON.stringify(text)})&&e.getClientRects().length&&!e.disabled)`;
    await wait(expr);
    await settle();
    const pt = await js(
      `(()=>{const el=${expr};el.scrollIntoView({block:'center',behavior:'instant'});const r=el.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`,
    );
    mouse(pt);
  }
  const setText = async (selector, value) => {
    await wait(`document.querySelector('${selector}')?.getClientRects().length && !document.querySelector('${selector}').disabled`);
    await js(
      `(()=>{const el=document.querySelector('${selector}');Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));})()`,
    );
  };
  async function shot(id) {
    await settle();
    const img = await w.capturePage();
    fs.writeFileSync(path.join(out, id + '.png'), img.toPNG());
    report.screens[id] = await js('[innerWidth,innerHeight,devicePixelRatio]');
  }
  async function resize(x, y) {
    win.setContentSize(x, y);
    await wait(`innerWidth===${x}&&innerHeight===${y}`);
    await settle();
  }
  const point = async (x, y) =>
    js(
      `(()=>{const r=document.querySelector('.world').getBoundingClientRect();return {x:Math.round(r.x+r.width*${x}/640),y:Math.round(r.y+r.height*${y}/400)}})()`,
    );
  const canvas = `document.querySelector('.world')`;
  const xy = `${canvas}.dataset.boss.split(',').map(Number)`;
  const key = (keyCode, down) => w.sendInputEvent({ type: down ? 'keyDown' : 'keyUp', keyCode });
  const phase = (id, stage) =>
    wait(
      `document.querySelector('.work-status')?.dataset.phase==='${stage}'&&document.querySelector('.work-status').innerText.includes('${id}')`,
    );
  const clickAt = async (x, y) => mouse(await point(x, y));
  async function go(x, y) {
    await clickAt(x, y);
    await wait(
      `(()=>{const [x,y]=${xy};return Math.hypot(x-${x},y-${y})<3&&${canvas}.dataset.motion.startsWith('idle')})()`,
    );
  }
  const pixels = (x, y, w, h) =>
    js(`Array.from(${canvas}.getContext('2d').getImageData(${x},${y},${w},${h}).data)`);
  const messages = () =>
    js(
      `window.mounttop.projects().then(ps=>window.mounttop.messages(ps.find(p=>p.name==='${projectName}').id))`,
    );
  const close = async () => {
    await button('.dock button', '关闭');
    await wait(`!document.querySelector('.dock').getClientRects().length`);
  };
  const layoutCheck = async () => {
    const overflow = await js(
      `[...document.querySelectorAll('.dock,.thread,.turn,.project-row,.dock form,.hud,.toolbar,.context,.sheet,.roster')].filter(e=>e.getClientRects().length).filter(el=>{const r=el.getBoundingClientRect();return el.scrollWidth>el.clientWidth+1||r.x< -1||r.right>innerWidth+1||(!el.closest('.thread, .roster')&&(r.y< -1||r.bottom>innerHeight+1))}).map(el=>el.className||el.tagName)`,
    );
    assert.deepEqual(overflow, [], 'overflow: ' + overflow);
  };
  async function run() {
    await wait(`${canvas}?.dataset.boss`);
    assert.equal(await js('document.title'), 'Mountop · 高峰');
    assert.equal(win.getTitle(), 'Mountop · 高峰');
    assert.match(await js('document.querySelector(".hud > b").textContent'), /^Mountop\b/);
    win.focus();
    async function submit(text){await setText('textarea',text);await button('.dock form button[type=submit]','交给 Owner');}
    if(step==='restart'){
      await button('.toolbar button','交代任务');
      await wait(`document.querySelector('.conversation-tools').textContent.includes('项目已授权')`);
      await submit('冷启动后的任务');
      await wait(`document.querySelector('.conversation-turn:last-child .report h2')?.textContent==='最终结论' && !document.querySelector('textarea').disabled`);
      assert.equal(approvals,0);
      await button('.conversation-tools button','撤回授权');
      await wait(`document.querySelector('.conversation-tools').textContent.includes('首次提交需授权')`);
      await submit('撤回后的任务');
      await wait(`document.querySelector('.work-note')?.textContent.includes('已拒绝')`);
      assert.equal(approvals,1);
      check('Project trust persisted after cold restart; revocation required new authorization');
      fs.writeFileSync(results,JSON.stringify(report,null,2)+'\n');return;
    }
    await shot('01-office');
    await button('.hud .agent-settings-link');
    await wait(`document.querySelector('.agent-role-grid select')?.options.length===27`);
    await wait(`document.querySelectorAll('.agent-model-select option[value="gpt-6.3-astra"]').length===2`);
    await button('.agent-settings button','查看全部 27 款');
    await wait(`document.querySelectorAll('.agent-detection-row').length===27`);
    await resize(980,610);
    const settingsLayout=await js(`(()=>{const header=document.querySelector('.agent-settings .bar');const body=document.querySelector('.agent-settings-scroll');body.scrollTop=0;const h=header.getBoundingClientRect();const role=document.querySelector('.agent-role-grid fieldset').getBoundingClientRect();body.scrollTop=body.scrollHeight;const footer=document.querySelector('.agent-settings-actions').getBoundingClientRect();const result={roleStartsBelowHeader:role.top>=h.bottom-.5,bodyCanScroll:body.scrollTop>0,bodyEndsAboveFooter:body.getBoundingClientRect().bottom<=footer.top+.5,headerStaysPut:Math.abs(header.getBoundingClientRect().top-h.top)<.5};body.scrollTop=0;return result;})()`);
    assert.deepEqual(settingsLayout,{roleStartsBelowHeader:true,bodyCanScroll:true,bodyEndsAboveFooter:true,headerStaysPut:true});
    await resize(1180,728);
    await button('.agent-settings button','收起未安装');
    await js(`(()=>{const fields=document.querySelectorAll('.agent-model-select');for(const [i,value] of ['gpt-6.3-astra','gpt-6.2-sol'].entries()){fields[i].value=value;fields[i].dispatchEvent(new Event('change',{bubbles:true}));}})()`);
    await shot('13-agent-settings');
    await button('.agent-settings button','保存');
    await wait(`!document.querySelector('.agent-settings')`);
    check('Settings saved local CLI model overrides without an API key');
    // Optional live capture of the Electron content area only. Never record the desktop.
    let capture,
      count = 0,
      inflight;
    if (process.env.MT_RECORD === '1') {
      capture = setInterval(() => {
        if (inflight) return;
        inflight = w
          .capturePage()
          .then((img) => {
            fs.writeFileSync(
              path.join(__dirname, `walk-${String(count++).padStart(4, '0')}.png`),
              img.resize({ width: 960 }).toPNG(),
            );
          })
          .finally(() => (inflight = undefined));
      }, 100);
    }
    await js(`window.mounttop.createProject('独立项目','/isolated/other')`);
    for (const [code, dir] of [
      ['Right', 'east'],
      ['Down', 'south'],
      ['Left', 'west'],
      ['Up', 'north'],
    ]) {
      key(code, true);
      await wait(`${canvas}.dataset.motion==='walk.${dir}'`);
      key(code, false);
      await wait(`${canvas}.dataset.motion==='idle.${dir}'`);
    }
    check('Four key directions, walk and idle facing');
    const fixed = await pixels(68, 127, 8, 6);
    await go(74, 132);
    assert.deepEqual(await pixels(68, 127, 8, 6), fixed);
    await shot('02-behind');
    const front = await pixels(68, 150, 12, 16);
    await go(74, 185);
    assert.notDeepEqual(await pixels(68, 150, 12, 16), front);
    await shot('03-front');
    check('Routed around desk; rear shoes hidden, front actor occludes desk pixels');
    await go(209, 227);
    if (capture) {
      clearInterval(capture);
      await inflight;
      report.recordedFrames = count;
    }
    for (const [width, height, index] of [
      [980, 610, 7],
      [1350, 700, 6],
      [1180, 728, 0],
    ]) {
      await resize(width, height);
      const [, x, y] = assets.layout.stations[index + 1];
      await clickAt(x - 11, y - 46);
      await wait(`document.querySelector('.context b')?.textContent==='${people[index]}'`);
      await layoutCheck();
      if (!index) {
        await wait(`Math.abs(${xy}[1]-192)<4`);
        key('Space', true);
        key('Space', false);
        await wait(`document.querySelector('.speech')`);
        await shot('04-selected');
      } else {
        await shot(`04-hit-${width}`);
        key('Escape', true);
        key('Escape', false);
        await wait(`!document.querySelector('.context')`);
      }
    }
    check('Hit employee after resizing at 980x610, 1350x700, 1180x728; Space talk');
    await button('.team-link');
    await wait(`document.querySelectorAll('.roster button').length===11`);
    for (const [i, name] of people.entries()) {
      if (i) await button('.team-link');
      await button('.roster button', name);
      await wait(`document.querySelector('.bio h2')?.innerText==='${name}'`);
      if (i === 8) {
        await button('.bio summary', '工作履历');
        await layoutCheck();
        await shot('05-long-profile');
      }
      await button('.profile button', '定位工位');
      await wait(`document.querySelector('.context b')?.textContent==='${name}'`);
      assert.equal(await js(`!!document.querySelector('.context .primary')`), !i);
      await layoutCheck();
    }
    check('All 11 profiles and locations across 2 floors, only Owner has formal action');
    fs.mkdirSync(nativeFolder);
    fs.writeFileSync(nativeFile,'original sample');
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[nativeFolder]});
    await button('.toolbar button','交代任务');
    await button('.dock button','新项目');
    await setText('.new-project input',projectName);
    await button('.new-project button','选本地');await button('.new-project button','建好');
    assert.equal(await js(`document.querySelector('.execution-mode')`),null);
    await submit('原目录团队验收');
    await wait(`document.querySelector('.work-note')?.textContent.includes('已拒绝')`);
    assert.equal(nativeLaunches,0);
    permitNative=true;
    await button('.dock form button[type=submit]','交给 Owner');
    await wait(`document.querySelector('.conversation-turn:last-child .report h2')?.textContent==='最终结论' && !document.querySelector('textarea').disabled`);
    assert.equal(approvals,2);
    assert.deepEqual(report.models,['gpt-6.3-astra','gpt-6.2-sol','gpt-6.2-sol','gpt-6.3-astra']);
    assert.match(fs.readFileSync(nativeFile,'utf8'),/worker write/);
    const db=new DatabaseSync(file,{readOnly:true});
    assert.deepEqual(db.prepare('select employeeId from agent_tasks order by rowid').all().map(row=>row.employeeId),['e1','e5']);
    assert.equal(db.prepare('select count(*) n from project_trust').get().n,1);db.close();
    assert.equal(await js(`document.querySelector('.conversation-thread .execution')`),null);
    assert(await js(`document.querySelector('.conversation-user')?.textContent.includes('原目录团队验收')`));
    await shot('14-team-conclusion');
    await button('.conversation-details-toggle','执行详情');
    await wait(`document.querySelector('.conversation-thread .execution')?.textContent.includes('执行证据')`);
    await button('.conversation-details-toggle','执行详情');
    await submit('同项目再次任务');
    await wait(`document.querySelector('.conversation-turn:last-child .report h2')?.textContent==='最终结论'&&!document.querySelector('textarea').disabled`);
    assert.equal(approvals,2);
    assert.equal(await js(`document.querySelectorAll('.conversation-turn .conversation-user').length`),2);
    check('Single workflow: Owner plans, separate staff CLI writes and verifies, Owner concludes, no repeated approval');
    fs.writeFileSync(results,JSON.stringify(report,null,2)+'\n');
  }
  w.once('did-finish-load', () =>
    run()
      .then(() => app.exit(0))
      .catch(async (e) => {
        console.error(
          e.message.slice(0, 480),
          e.stack
            ?.split('\n')
            .filter((l) => l.includes('at '))
            .slice(0, 3),
          await js('document.querySelector(".world")?.dataset.boss'),
        );
        await shot('debug');
        app.exit(1);
      }),
  );
});
require('./dist-electron/main.cjs');
