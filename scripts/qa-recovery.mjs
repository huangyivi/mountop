import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import assert from 'node:assert/strict';
import { fixture, modules, withLocalModel } from './runtime-kit.mjs';

const stage = process.argv[2];
if (stage === 'pause' || stage === 'resume' || stage === 'interrupt') {
  const { AgentRun, NativeProvider, Workspace, openDatabase, Journal } = await modules();
  const [, , , root, port, checkpointId] = process.argv;
  const store = join(root, 'work');
  const out = resolve('docs/execution/phase4');
  const settings = {
    employee: { id: 'dev', role: 'backend', name: 'Morgan', systemPrompt: 'Work on small JavaScript modules.' },
    projectId: 'lab',
    model: new NativeProvider({ baseUrl: `http://127.0.0.1:${Number(port)}`, apiKey: '', model: 'local-qwen3' }),
    goal: 'Read the JavaScript implementation and write a short Markdown usage guide README.md documenting the existing add function with a real example. Do not edit any code.',
    criteria: ['Check the existing tests still pass.'],
    policy: { write: true, execute: true, scope: ['README.md'] },
    requiredFiles: ['README.md'],
    requireTest: true,
    requireChanges: true,
    only: ['list_directory', 'read_file', 'create_file', 'replace_file', 'run_tests'],
  };
  let agent;
  const journal = new Journal(openDatabase(join(root, 'state.db')), (event) => {
    if (event.type !== 'agent.tool.completed' || event.payload.access !== 'write') return;
    if (stage === 'pause') agent.pause();
    if (stage === 'interrupt') process.kill(process.pid, 'SIGKILL');
  });
  if (stage !== 'resume') {
    const workspace = await Workspace.snapshot(join(root, 'sample'), store);
    agent = new AgentRun({ ...settings, workspace }, journal);
    await agent.start();
    assert.equal(agent.run.state, 'PAUSED');
    console.log(JSON.stringify({ id: agent.run.id, pid: process.pid, round: agent.run.round }));
  } else {
    journal.recover();
    const previous = journal.get(checkpointId);
    agent = await AgentRun.restore(checkpointId, settings, store, journal);
    assert.equal(agent.run.round, previous.round);
    const answer = await agent.start();
    assert.equal(answer.tests.exitCode, 0);
    assert.equal(agent.run.state, 'REVIEWING');
    const events = journal.events(checkpointId);
    assert.equal(events.filter(e => e.type === 'agent.resumed').length, 1);
    assert.equal(events.filter(e => e.type === 'agent.tool.completed' && e.payload.access === 'write').length, 1);
    journal.remember(agent.run, 'employee', checkpointId, 'Read-only test evidence: ' + answer.tests.id);
    assert.equal(journal.recall('lab', 'dev').length, 1);
    assert.equal(journal.recall('other', 'dev').length, 0);
    assert.equal(journal.recall('lab', 'peer').length, 0);
    await mkdir(out, { recursive: true });
    await writeFile(join(out, 'resume.json'), JSON.stringify({ model: settings.model.model, checkpointRound: previous.round, resumedPid: process.pid, events, changes: answer.changes, test: answer.tests, usage: journal.db.all('select * from agent_usage'), memory: journal.recall('lab', 'dev') }, null, 2).replaceAll(root, '<lab>') + '\n');
    console.log(JSON.stringify({ id: agent.run.id, pid: process.pid, round: agent.run.round, exitCode: answer.tests.exitCode }));
  }
} else {
  const { root } = await fixture();
  await withLocalModel(async config => {
    const run = promisify(execFile);
    const file = fileURLToPath(import.meta.url);
    const port = new URL(config.baseUrl).port;
    const step = async (name, ...args) => JSON.parse((await run(process.execPath, [file, name, root, port, ...args], { timeout: 100000 })).stdout);
    const paused = await step('pause');
    const resumed = await step('resume', paused.id);
    assert.notEqual(paused.pid, resumed.pid);
    assert.equal(paused.id, resumed.id);
    assert(resumed.round > paused.round);
    await writeFile(resolve('docs/execution/phase4/processes.json'), JSON.stringify({ paused, resumed }, null, 2) + '\n');
    console.log('PASS: separate processes, one verified write, restored model context and exit code 0');
    const interrupted = await fixture();
    await assert.rejects(run(process.execPath, [file, 'interrupt', interrupted.root, port], { timeout: 100000 }), { signal: 'SIGKILL' });
    const { openDatabase, Journal } = await modules();
    const db = openDatabase(join(interrupted.root, 'state.db'));
    const journal = new Journal(db);
    const before = db.get('SELECT * FROM agent_runs');
    assert.equal(before.state, 'RUNNING');
    const partial = await readFile(join(before.root, 'README.md'), 'utf8');
    assert.match(partial, /add/);
    const requests = journal.events(before.id).filter(e=>e.type==='agent.model.requested').length;
    journal.recover();
    const after = journal.get(before.id);
    assert.equal(after.state, 'BLOCKED');
    assert.equal(await readFile(join(after.root, 'README.md'), 'utf8'), partial);
    const events = journal.events(after.id);
    assert.equal(events.filter(e=>e.type==='agent.model.requested').length, requests);
    await writeFile(resolve('docs/execution/phase4/interrupted.json'), JSON.stringify({ termination:'SIGKILL', before:before.state, after, events }, null, 2).replaceAll(interrupted.root, '<lab>')+'\n');
    console.log('PASS: actual abrupt process exit became BLOCKED; written snapshot preserved without replay');
  });
}
