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
const projectName = '订阅体验 · 离线验收';
const prompt = '请给出月付和年付订阅的文字方案。\n重点说明用户切换方案时的确认步骤。';
const response =
  '先明确切换时点，再让用户确认费用。\n\n建议保留当前套餐至本期结束，下一期开始按新套餐计费。前端梳理确认页，测试整理边界条件。\n\n本轮只讨论方案，不涉及文件变更。';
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
let gates = [];
function queue(label, produce) {
  return new Promise((resolve) => gates.push({ label, release: () => resolve(produce()) }));
}
async function release(name) {
  const end = Date.now() + 8000;
  while (!gates.length && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 20));
  const gate = gates.shift();
  assert.equal(gate?.label, name);
  gate.release();
}
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
require('node:child_process').spawn = (_cmd, args, options) => {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  const finish = (code) => { child.stdout.end(); child.stderr.end(); child.emit('close', code); };
  child.kill = () => finish(null);
  let input = '';
  child.stdin.on('data', chunk => { input += chunk; });
  child.stdin.on('end', () => {
    const n = report.models.length;
    const model = args[args.indexOf('--model') + 1];
    assert.equal(model, [0, 3, 4, 5].includes(n) ? 'gpt-6.3-astra' : 'gpt-6.2-sol');
    assert(!args.some(arg=>arg.includes('model_provider=')));
    assert.equal(options.env.HOME,process.env.HOME);
    assert(!input.includes('/isolated/'));
    report.models.push(model);
    const history = JSON.parse(input.slice(input.indexOf('\n') + 1));
    if (n === 0) assert.equal(history.at(-1).content, prompt);
    if (n === 1 || n === 2) assert.equal(history.at(-1).content, n === 1 ? '确认页布局' : '整理边界');
    const label = ['owner', 'worker1', 'worker2', 'long', 'broken', 'dispatch', 'worker-error'][n];
    const text = [
      response + '\n```json\n[{"employeeId":"e1","task":"确认页布局"},{"employeeId":"e5","task":"整理边界"}]\n```',
      '确认页并排展示当前套餐与新套餐。', '覆盖跨月、退款与重复点击。',
      '长文本阅读测试。\n' + '按时间顺序列出续订条件。\n'.repeat(90) + 'X'.repeat(700) + '\n最后一行。\n[]',
      '半截回复不可结算', '请前端先整理确认页。\n[{"employeeId":"e1","task":"整理确认页"}]', '未完成的内部回复',
    ][n];
    queue(label, () => {
      child.stdout.write(JSON.stringify({type:'item.completed',item:{type:'agent_message',text}}) + '\n');
      if (n !== 4 && n !== 6) child.stdout.write('{"type":"turn.completed"}\n');
      finish(n === 6 ? 1 : 0);
    });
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
  async function submit(text) {
    await setText('textarea', text);
    await button('.dock form button', '交代');
    await phase('Robin', 'request');
  }
  async function run() {
    await wait(`${canvas}?.dataset.boss`);
    assert.equal(await js('document.title'), 'mountop · 高峰');
    assert.equal(win.getTitle(), 'mountop · 高峰');
    assert.match(await js('document.querySelector(".hud > b").textContent'), /^mountop\b/);
    win.focus();
    if (step === 'restart') {
      await button('.toolbar button', '项目');
      await wait(`document.querySelector('.thread').innerText.includes('最后一行')`);
      assert.equal(
        await js(`document.querySelector('.project-row select').selectedOptions[0].innerText`),
        projectName,
      );
      assert.equal((await messages()).length, 12);
      assert.equal(await js('window.mounttop.studio().then(s=>s.peak)'), report.peak);
      assert.equal(await js('window.mounttop.employees().then(es=>es.length)'), 11);
      const settings = await js('window.mounttop.agentSettings()');
      assert.equal(settings.owner.model,'gpt-6.3-astra');
      assert.equal(settings.staff.model,'gpt-6.2-sol');
      await shot('12-restored');
      check('Cold restart restored selected project, 12 persisted messages, peak and 11 staff');
      fs.writeFileSync(results, JSON.stringify(report, null, 2) + '\n');
      return;
    }
    await shot('01-office');
    await button('.hud .agent-settings-link');
    await wait(`document.querySelector('.agent-role-grid select')?.options.length===27`);
    await button('.agent-settings button','查看全部 27 款');
    await wait(`document.querySelectorAll('.agent-detection-row').length===27`);
    await button('.agent-settings button','收起未安装');
    await button('.agent-settings button','填入 Codex');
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
    await button('.paging button', '‹');
    await wait(`document.querySelector('.paging').innerText.includes('1 /')`);
    await clickAt(215, 130);
    await button('.context button', '交代');
    await button('.dock button', '新项目');
    await setText('.new-project input', projectName);
    await button('.new-project button', '选本地');
    await button('.new-project button', '建好');
    await wait(`!document.querySelector('textarea').disabled`);
    const before = await js(`${canvas}.dataset.boss`);
    await submit(prompt);
    await close();
    await shot('06-request');
    assert.equal(await js(`${canvas}.dataset.boss`), before);
    await release('owner');
    await phase('Avery', 'request');
    assert.deepEqual(await js('window.mounttop.activity().then(a=>a.queued)'), ['e5']);
    await shot('07-stream');
    await release('worker1');
    await phase('Jordan', 'request');
    const reload = new Promise((resolve) => w.once('did-finish-load', resolve));
    w.reload();
    await reload;
    await phase('Jordan', 'request');
    await shot('07b-active-reload');
    await release('worker2');
    await phase('Jordan', 'replied');
    check('Renderer reload during Codex request recovered active identity and terminal state');
    await button('.toolbar button', '交代任务');
    await wait(`document.querySelectorAll('.records p').length===4`);
    assert(!(await js(`document.querySelector('.records').open`)));
    await shot('08-brief');
    await button('.records summary');
    await wait(
      `document.querySelector('.records').open&&document.querySelector('.records p:last-child').getBoundingClientRect().bottom<=document.querySelector('.thread').getBoundingClientRect().bottom+1`,
    );
    await shot('09-internal');
    const stored = await messages();
    assert.deepEqual(
      stored.map((m) => m.role),
      ['boss', 'owner', 'owner', 'employee', 'owner', 'employee'],
    );
    assert.equal(stored[1].body, response);
    check(
      'Codex JSONL fixture → Owner → 2 staff → SQLite, private dispatch hidden',
    );
    await resize(980, 610);
    await submit('长文本与 URL 换行测试');
    await release('long');
    await wait(
      `document.querySelectorAll('.turn').length===2&&document.querySelector('.thread').innerText.includes('最后一行')`,
    );
    await layoutCheck();
    await shot('10-long');
    assert(
      await js(
        `document.querySelector('.thread').scrollHeight>document.querySelector('.thread').clientHeight*3`,
      ),
    );
    check('Long path, 90 lines + 700 consecutive characters, no horizontal overflow at minimum size');
    report.peak = await js('window.mounttop.studio().then(s=>s.peak)');
    await submit('演示连接中断后的恢复');
    await release('broken');
    await phase('Robin', 'error');
    await wait(`document.querySelector('textarea').value.includes('演示连接中断')`);
    await shot('11-failure');
    assert.equal(await js('window.mounttop.studio().then(s=>s.peak)'), report.peak);
    assert.equal((await messages()).length, 9);
    check('Unexpected EOF: failure, retained draft, no partial reply and no peak increment');
    await close();
    assert(!(await js(`document.querySelector('.toast')!==null`)));
    await shot('11b-blocked');
    await button('.work-status');
    await submit('请前端整理确认页');
    await release('dispatch');
    await phase('Avery', 'request');
    await release('worker-error');
    await phase('Avery', 'error');
    await wait(
      `document.querySelector('.work-note').innerText.includes('Codex CLI 请求失败')&&document.querySelector('textarea').value==='请前端整理确认页'`,
    );
    const failed = await messages();
    assert.equal(failed.length, 12);
    assert.equal(failed.at(-1).body, '整理确认页');
    assert.equal(await js('window.mounttop.studio().then(s=>s.peak)'), report.peak);
    await shot('11c-worker-failure');
    check('Worker error retains Owner plan and assignment; no partial worker reply, no extra peak');
    fs.writeFileSync(results, JSON.stringify(report, null, 2) + '\n');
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
