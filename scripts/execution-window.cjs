const { app, dialog, shell, session } = require('electron');
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const proof = process.env.MT_PROOF;
const reopen = process.env.MT_REOPEN === '1';
assert(path.basename(__dirname).startsWith('mounttop-lab-') && proof);
app.setPath('userData', __dirname);
app.commandLine.appendSwitch('disable-background-networking');
app
  .whenReady()
  .then(() =>
    session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_, cb) =>
      cb({ cancel: true }),
    ),
  );
const source = path.join(__dirname, 'sample');
const goal = '请检查这个项目，增加一个简单的新功能，补充测试，确保测试通过，并向我汇报实际修改内容。';
fs.mkdirSync(path.join(__dirname, 'data'), { recursive: true });
const db = new DatabaseSync(path.join(__dirname, 'data', 'mounttop.db'));
if (!reopen) {
db.exec(
  `CREATE TABLE employees(id TEXT PRIMARY KEY,name TEXT,role TEXT,appearance_seed INTEGER,hired_at TEXT,fired_at TEXT,persona TEXT,style TEXT,system_prompt TEXT,agent_kind TEXT,background TEXT,strengths TEXT)`,
);
for (const [id, name, role, seed] of [
  ['lead', 'Robin', 'owner', 10001],
  ['dev', 'Morgan', 'backend', 10003],
  ['qa', 'Jordan', 'qa', 10006],
]) {
  db.prepare(`INSERT INTO employees VALUES(?,?,?,?,?,NULL,?,?,?,'chat',?,?)`).run(
    id,
    name,
    role,
    seed,
    new Date().toISOString(),
    'Careful',
    'Review changes',
    `You are a ${role} in a small JavaScript team.`,
    'Test staff',
    '[]',
  );
}
}
let approvals = 0;
dialog.showMessageBox = async (_win, options) => {
  assert(options.detail.includes('sample'));
  return { response: approvals++ === 0 ? 0 : 1 };
};
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [source] });
let revealed = '';
shell.showItemInFolder = (f) => {
  revealed = f;
};
if (reopen) require('node:child_process').spawn = () => { throw Error('Cold start must not launch Codex'); };
function exportEvidence(passed) {
  const data = {
    passed,
    pid: process.pid,
    model: 'Local Codex CLI configuration',
    goal,
    approvals: db.prepare('select * from agent_approvals').all(),
    runs: db.prepare('select * from agent_runs').all(),
    tasks: db.prepare('select * from agent_tasks').all(),
    usage: db.prepare('select * from agent_usage').all(),
    messages: db.prepare('select * from agent_messages').all(),
    events: db
      .prepare('select * from agent_events order by rowid')
      .all()
      .map((e) => ({ ...e, payload: JSON.parse(e.payload) })),
    artifacts: db.prepare('select * from agent_artifacts').all(),
  };
  fs.writeFileSync(
    path.join(proof, passed ? 'events.json' : `failed-${Date.now()}.json`),
    JSON.stringify(data, null, 2).replaceAll(__dirname, '<lab>') + '\n',
  );
}
app.on('browser-window-created', (_, win) => {
  const w = win.webContents;
  w.setBackgroundThrottling(false);
  const js = (expr) => w.executeJavaScript(expr);
  const wait = (expr) =>
    js(
      `(async()=>{const end=performance.now()+480000;while(!(${expr})){if(performance.now()>end)throw Error('UI timeout');await new Promise(requestAnimationFrame)}return true})()`,
    );
  async function click(selector) {
    await wait(`document.querySelector('${selector}')&&!document.querySelector('${selector}').disabled`);
    await js(`document.querySelector('${selector}').click()`);
  }
  async function input(selector, value) {
    await wait(`document.querySelector('${selector}')`);
    await js(
      `(()=>{const el=document.querySelector('${selector}');Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));})()`,
    );
  }
  async function shot(name) {
    await js(
      `(async()=>{await new Promise(requestAnimationFrame);await Promise.allSettled(document.getAnimations().filter(a=>Number.isFinite(a.effect.getComputedTiming().endTime)).map(a=>a.finished));await new Promise(requestAnimationFrame)})()`,
    );
    fs.writeFileSync(path.join(proof, name + '.png'), (await w.capturePage()).toPNG());
  }
  async function run() {
    await wait(`document.querySelector('.world')?.dataset.boss`);
    await click('.toolbar .primary');
    if (reopen) {
      await js(`(()=>{const el=document.querySelector('.execution-mode');el.value='team';el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await wait('document.querySelector(".execution .report")');
      const prior = JSON.parse(fs.readFileSync(path.join(proof, 'events.json'), 'utf8'));
      const current = db.prepare('select id,state from agent_runs order by rowid limit 1').get();
      assert.equal(current.id, prior.runs[0].id);
      assert.equal(current.state, 'COMPLETED');
      assert.equal(db.prepare('select count(*) as count from agent_usage').get().count, prior.usage.length);
      assert.equal(db.prepare('select count(*) as count from agent_approvals').get().count, prior.approvals.length);
      await shot('05-reopened');
      fs.writeFileSync(path.join(proof, 'reopened.json'), JSON.stringify({ pid: process.pid, run:current, modelRequests:prior.usage.length, duplicateRequests:0 },null,2)+'\n');
      console.log('PASS: cold Electron process recovered saved Owner report, no request replay');
      return;
    }
    await click('.project-row button');
    await input('.new-project input', 'Summit Utils · 隔离项目');
    await click('.new-project button');
    await click('.new-project .primary');
    await wait(`!document.querySelector('textarea').disabled`);
    await js(`(()=>{const el=document.querySelector('.execution-mode');el.value='team';el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await input('textarea', goal);
    await click('.dock form button');
    await wait(`document.querySelector('.work-note').innerText.includes('拒绝')`);
    assert.equal(db.prepare('select count(*) as n from agent_runs').get().n, 0);
    await shot('01-denied');
    await click('.dock form button');
    await wait(`document.querySelector('.execution h3')||document.querySelector('.work-note .error')`);
    await shot('02-running');
    await click('.dock .bar button');
    const canvas = 'JSON.parse(document.querySelector(".world").dataset.work || "{}")';
    const frames = {};
    await js(`window.qaExecutionEnded = false;
      const inspectEnd = async () => { if (!(await window.mounttop.execution()).active) { window.qaExecutionEnded = true; offEnd(); } };
      const offEnd = window.mounttop.onExecution(inspectEnd);
      inspectEnd(); void 0;`);
    for (const who of ['dev', 'qa']) {
      await wait(`window.qaExecutionEnded || ["request", "reviewing", "testing", "tool"].includes((${canvas})[${JSON.stringify(who)}]?.stage)`);
      frames[who] = await js(canvas);
      assert(['think', 'work'].includes(frames[who][who]?.pose), `Missing live office pose for ${who}`);
      assert(db.prepare("select 1 from agent_events where agentId like ? and type='agent.model.requested'").get('%/'+who));
      await shot('office-' + who);
    }
    fs.writeFileSync(path.join(proof, 'office-frames.json'), JSON.stringify(frames, null, 2) + '\n');
    const done = await js(
      `new Promise(resolve=>{const test=async()=>{const s=await window.mounttop.execution();if(!s.active){off();resolve(s.runs[0]?.state)}};const off=window.mounttop.onExecution(test);test()})`,
    );
    await click('.toolbar .primary');
    await wait(`document.querySelector('.execution h3')`);
    await shot('03-report');
    console.log('Team terminal state:', done);
    if (done !== 'COMPLETED') {
      console.log(
        db
          .prepare(
            "select type,substr(payload,1,155) p from agent_events where type in ('task.failed','agent.tool.failed','agent.model.received') order by rowid desc limit 9",
          )
          .all(),
      );
      throw Error('Team failed');
    }
    const latest = await js('window.mounttop.execution()');
    const report = JSON.parse(latest.artifacts.find((a) => a.kind === 'report').body);
    assert.equal(report.root, undefined);
    const snapshot = db.prepare('select root from agent_runs where id=?').get(latest.id).root;
    assert(report.qa?.accepted);
    assert.equal(report.tests.exitCode, 0);
    assert(report.files.includes('math.js') && report.files.includes('multiply.test.js'));
    const files = latest.artifacts.filter((a) => a.kind === 'source');
    await click('.source-result summary');
    await wait(`document.querySelector('.source-result').open`);
    await click('.source-result button');
    for (let frame = 0; frame < 120 && !revealed; frame++) {
      await js('new Promise(requestAnimationFrame)');
    }
    assert(revealed && fs.existsSync(revealed));
    await js(`document.querySelector('.source-result').scrollIntoView()`);
    await shot('04-artifact');
    for (const a of files) {
      const actual = fs.readFileSync(path.join(snapshot, a.path), 'utf8');
      assert.equal(actual, a.body);
      if (['math.js', 'multiply.test.js'].includes(a.path))
        fs.writeFileSync(path.join(proof, a.path), actual);
    }
    assert.match(fs.readFileSync(path.join(proof, 'multiply.test.js'), 'utf8'), /multiply\s*\(/);
    fs.writeFileSync(path.join(proof, 'tests.tap'), report.tests.stdout);
    fs.writeFileSync(
      path.join(proof, 'changes.diff'),
      latest.artifacts
        .filter((a) => a.kind === 'diff' && a.taskId === latest.id)
        .map((a) => a.body)
        .join('\n'),
    );
    assert(latest.runs.every(run => run.model === 'Codex CLI 默认模型'));
    console.log('PASS: real Electron → local Codex CLI → worker → QA → Owner → file preview');
  }
  w.once('did-finish-load', () =>
    run()
      .then(() => {
        if (!reopen) exportEvidence(true);
        app.exit(0);
      })
      .catch(async (e) => {
        console.error(e.message.slice(0, 400));
        if (!reopen) exportEvidence(false);
        app.exit(1);
      }),
  );
});
require('./dist-electron/main.cjs');
