import {fixture,modules,withLocalModel} from './runtime-kit.mjs';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';

const {Workspace,NativeProvider,openDatabase,Journal,AgentRun,ToolRegistry}=await modules();
const {root,source}=await fixture();
const workspace=await Workspace.snapshot(source,join(root,'work'));
const db=openDatabase(join(root,'lab.db'));
const journal=new Journal(db,event=>{
  if(['agent.tool.completed','agent.tool.failed','task.failed','agent.model.received'].includes(event.type))console.log(event.type,JSON.stringify(event.payload).slice(0,330));
});
const out=resolve('docs/execution/phase1');await mkdir(out,{recursive:true});
const before=await readFile(join(source,'math.js'),'utf8');
console.log('Temporary project',root);
async function verify(config){
  const agent=new AgentRun({projectId:'synthetic-project',employee:{id:'dev',role:'backend',name:'Morgan',systemPrompt:'Solve small Node.js development tasks and verify them.'},model:new NativeProvider(config),workspace,
    goal:'Add a named export multiply(a, b) to the existing JavaScript project. Keep add intact. Add a new Node test file multiply.test.js that tests multiplication including a negative input.',
    criteria:['Existing and new tests must pass using run_tests.','Use named ESM exports and import test from "node:test"; import assert from "node:assert/strict"; import the new function from ./math.js and assert on actual calls. Follow math.test.js style. Do not change the existing tests.'],
    policy:{write:true,execute:true,scope:['math.js','multiply.test.js']},requiredFiles:['math.js','multiply.test.js'],only:['list_directory','read_file','replace_file','create_file','run_tests'],requireChanges:true,requireTest:true},journal);
  try{
    const result=await agent.start();assert.equal(agent.run.state,'REVIEWING');
    assert.equal(await readFile(join(source,'math.js'),'utf8'),before);
    assert.deepEqual(result.changes.map(c=>c.path).sort(),['math.js','multiply.test.js']);
    assert.equal(result.tests.exitCode,0);
    assert.match(result.tests.stdout,/# pass [2-9]/);
    const content=await workspace.read('math.js');
    const test=await workspace.read('multiply.test.js');
    assert.match(test,/multiply/);assert.match(test,/-\s*\d/);
    const check=await Workspace.snapshot(workspace.root,join(root,'verification'));
    await check.write('independent.test.js',`import test from 'node:test';import assert from 'node:assert/strict';import {multiply,add} from './math.js';test('independent cases',()=>{assert.equal(multiply(4,-3),-12);assert.equal(multiply(0,7),0);assert.equal(multiply(2.5,4),10);assert.equal(add(3,5),8)});`,true);
    const qa=new ToolRegistry(check,{role:'qa',write:false,execute:true},()=>{});
    const independent=await qa.execute({id:'lab-qa',name:'run_tests',input:{}},new AbortController().signal);
    assert(independent.ok);assert.match(qa.lastTest.stdout,/# pass [3-9]/);
    await writeFile(join(out,'math.js'),content);await writeFile(join(out,'multiply.test.js'),test);
    await writeFile(join(out,'changes.diff'),result.changes.map(c=>c.diff).join('\n'));
    await writeFile(join(out,'tests.tap'),qa.lastTest.stdout);
    console.log('PASS: native model → private snapshot → actual edits → sandbox tests → independent check');
  }finally{
    const log={model:'Qwen3-4B Q4_K_M / llama.cpp (loopback)',run:agent.run,usage:db.all('select * from agent_usage'),events:journal.events(agent.run.id),artifacts:journal.artifacts(agent.run.id)};
    await writeFile(join(out,agent.run.state==='REVIEWING'?'events.json':'failed-'+agent.run.id+'.json'),JSON.stringify(log,null,2).replaceAll(root,'<lab>')+'\n');
  }
  const slow=await Workspace.snapshot(source,join(root,'cancel'));
  await slow.write('slow.test.js','setInterval(() => {}, 1000);',true);
  const denied=[];
  const registry=new ToolRegistry(slow,{role:'backend',write:true,execute:true,scope:['math.js']},(type,payload)=>denied.push({type,payload}));
  for(const [name,input] of [
    ['read_file',{path:'../lab.db'}],
    ['replace_file',{path:'math.test.js',content:'unauthorized'}],
    ['execute_command',{command:'bash'}],
  ]) assert.equal((await registry.execute({id:`permission-${name}`,name,input},new AbortController().signal)).ok,false);
  const cancellation=new Journal(db,event=>{
    if(event.type==='process.started') queueMicrotask(()=>cancelled.cancel());
  });
  const cancelled=new AgentRun({projectId:'synthetic-project',employee:agent.job.employee,model:new NativeProvider(config),workspace:slow,
    goal:'Read math.js and run the existing Node tests without editing anything.',criteria:['Use run_tests.'],
    policy:{write:false,execute:true},only:['read_file','list_directory','run_tests'],requireTest:true},cancellation);
  await assert.rejects(cancelled.start(),/取消/);
  assert.equal(cancelled.run.state,'CANCELLED');
  const events=cancellation.events(cancelled.run.id);
  const closed=events.find(e=>e.type==='process.closed');
  assert.equal(closed?.payload.reason,'cancelled');
  assert.equal(closed.payload.running,false);
  assert.equal(closed.payload.exitCode,null);
  assert.deepEqual(await slow.changes().then(changes=>changes.map(c=>c.path)),['slow.test.js']);
  await writeFile(join(out,'cancel-and-permissions.json'),JSON.stringify({model:config.model,run:cancellation.get(cancelled.run.id),events,denied},null,2).replaceAll(root,'<lab>')+'\n');
  console.log('PASS: actual model invoked Node tests; cancellation stopped the child; all three denied calls stayed blocked');
}
await withLocalModel(verify).catch(e=>{console.error('FAILED',e.message.slice(0,320));process.exitCode=1});
