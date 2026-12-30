import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {rm,symlink,writeFile,readFile} from 'node:fs/promises';
import {modules,fixture} from './runtime-kit.mjs';
const {Workspace,ToolRegistry,AgentRun,Journal,openDatabase,decodeModel,integrate,validatePlan,readyBatch}=await modules();

async function lab(t){
  const {root,source}=await fixture();t.after(()=>rm(root,{recursive:true,force:true}));
  await writeFile(join(source,'.env'),'DEMO=excluded');
  await writeFile(join(source,'private.js'),'const password="dummy-private-value"');
  await symlink(join(source,'private.js'),join(source,'alias.js'));
  const workspace=await Workspace.snapshot(source,join(root,'work'));
  const journal=new Journal(openDatabase(join(root,'test.db')));
  const job={projectId:'demo',goal:'fixture',criteria:[],employee:{id:'a',name:'Alice',role:'frontend',systemPrompt:'test'},policy:{write:true,execute:true},workspace};
  return {job,journal,workspace,source};
}
test('private snapshot, path policy and QA write denial',async t=>{
  const {workspace,source}=await lab(t);
  assert.deepEqual([...workspace.files].sort(),['math.js','math.test.js','package.json']);
  await assert.rejects(workspace.write('../outside.js','test',true));
  await assert.rejects(workspace.write('/outside.js','test',true));
  await symlink(source,join(workspace.root,'external'));
  await assert.rejects(workspace.write('external/file.js','test',true));
  const qa=new ToolRegistry(workspace,{role:'qa',write:true,execute:true},()=>{});
  for(const input of [{name:'edit_file',input:{path:'math.js',oldText:'add',newText:'multiply'}},{name:'execute_command',input:{command:'unregistered'}},{name:'read_file',input:{path:'math.js',extra:true}}]){
    assert.equal((await qa.execute({id:'denied',...input},new AbortController().signal)).ok,false);
  }
  assert.equal(await workspace.read('math.js'),await readFile(join(source,'math.js'),'utf8'));
});
test('macOS real subprocess: denied network, host reads, writes, and inherited credentials; timeout and cancel', {skip:process.platform!=='darwin'},async t=>{
  const {workspace,source}=await lab(t);
  const body=`import {readFileSync,writeFileSync} from 'node:fs';import {createServer} from 'node:net';import test from 'node:test';import assert from 'node:assert/strict';
  test('read fence',()=>assert.throws(()=>readFileSync(${JSON.stringify(join(source,'math.js'))}),{code:'EPERM'}));
  test('write fence',()=>assert.throws(()=>writeFileSync('tmp.txt','x'),{code:'EPERM'}));
  test('no model key',()=>assert.equal(process.env.VECTORROUTER_API_KEY,undefined));
  test('network fence',()=>new Promise((done,fail)=>{const net=createServer();net.on('error',error=>error.code==='EPERM'?done():fail(error));net.listen(0,'127.0.0.1',()=>{net.close();fail(Error('network enabled'))})}));`;
  await workspace.write('fence.test.js',body,true);
  const reg=new ToolRegistry(workspace,{role:'qa',write:false,execute:true},()=>{});
  const signal=new AbortController();
  const result=await reg.execute({name:'run_tests',id:'verify',input:{}},signal.signal);
  assert(result.ok,result.output);assert.match(reg.lastTest.stdout,/# pass 5/);
  await workspace.write('slow.test.js',`setInterval(()=>{},1000);`,true);
  const start=wait=>reg.processes.start(workspace,'node-test','.','slow.test.js',wait,wait?250:5000,signal.signal,()=>{});
  const timed=await start(true);assert.equal(timed.reason,'timeout');
  const job=await start(false);signal.abort();assert.equal((await reg.processes.stop(job.id,'cancelled')).reason,'cancelled');
});
test('failed test → subsequent real edit → rerun → reviewing; mock decisions only', {skip:process.platform!=='darwin'},async t=>{
  const {job,journal,workspace}=await lab(t);
  await workspace.write('math.js','export function add(a,b){return a-b}',false);
  const actions=[['read_file',{path:'math.js'}],['run_tests',{}],['submit_result',{summary:'not yet'}],['edit_file',{path:'math.js',oldText:'a-b',newText:'a + b'}],['run_tests',{}],['submit_result',{summary:'fixed'}]];
  let seq=0;
  const model={model:'fixture',async predict(history){
    if(seq===2)assert.match(history.at(-1).text,/TEST FAILURE/);
    if(seq===3)assert.match(history.at(-1).text,/fix failures/);
    const [name,input]=actions[seq++];return {text:'',calls:[{name,input,id:String(seq)}]};
  }};
  const agent=new AgentRun({...job,model,requireTest:true,requireChanges:true},journal);
  const result=await agent.start();assert.equal(agent.run.state,'REVIEWING');assert.equal(result.tests.exitCode,0);
  assert.equal(journal.artifacts(agent.run.id).length,2);
});
test('cancellation, provider timeout, duplicate call ID, interrupted task recovery',async t=>{
  const {job,journal}=await lab(t);
  const model={model:'fixture',async predict(_turns,_tools,signal){return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))}};
  const agent=new AgentRun({...job,model},journal);const running=agent.start();agent.cancel();
  await assert.rejects(running,/取消/);assert.equal(agent.run.state,'CANCELLED');
  const slow=new AgentRun({...job,model,limits:{modelMs:30}},journal);
  const keepAlive=setTimeout(()=>{},1000);await assert.rejects(slow.start(),/timeout/i);clearTimeout(keepAlive);
  const duplicate=new AgentRun({...job,model:{model:'fixture',async predict(){return {text:'',calls:[{id:'repeat',name:'list_directory',input:{}}]}}}},journal);
  await assert.rejects(duplicate.start(),/重复/);
  const interrupted=new AgentRun({...job,model},journal);journal.state(interrupted.run,'RUNNING');journal.recover();
  assert.equal(journal.get(interrupted.run.id).state,'BLOCKED');
});
test('both native tool event protocols reassemble arguments and usage',async()=>{
  const sse=chunks=>new Response(chunks.map(c=>'data: '+JSON.stringify(c)+'\n\n').join(''),{headers:{'content-type':'text/event-stream'}});
  const a=await decodeModel(sse([{choices:[{delta:{tool_calls:[{index:0,id:'c',function:{name:'read_file',arguments:'{"path":'}}]}}]},{choices:[{delta:{tool_calls:[{index:0,function:{arguments:'"math.js"}'}}]},finish_reason:'tool_calls'}]},{usage:{prompt_tokens:10,completion_tokens:11}}]),false);
  const b=await decodeModel(sse([{type:'message_start',message:{usage:{input_tokens:10}}},{type:'content_block_start',index:1,content_block:{type:'tool_use',id:'c',name:'read_file'}},{type:'content_block_delta',index:1,delta:{type:'input_json_delta',partial_json:'{"path":"math.js"}'}},{type:'message_delta',delta:{stop_reason:'tool_use'},usage:{output_tokens:11}},{type:'message_stop'}]),true);
  assert.deepEqual(a,b);assert.equal(a.calls[0].input.path,'math.js');assert.equal(a.usage.output,11);
});
test('dependency barrier, priority and conflicting concurrent snapshots',async t=>{
  const {workspace,job}=await lab(t);
  const workers=[job.employee,{...job.employee,id:'b'}];
  const task={id:'first',employeeId:'a',files:['math.js'],title:'first task',acceptance:'test pass',dependsOn:[]};
  const next={...task,id:'second',employeeId:'b',priority:5};
  assert.throws(()=>validatePlan({tasks:[task,{...next,dependsOn:['second']}]},workers,workspace),/cycle/);
  const plan=validatePlan({tasks:[task,next,{...task,id:'third',dependsOn:['second']}]},workers,workspace);
  assert.deepEqual(readyBatch(plan,new Map(),2).map(t=>t.id),['second','first']);
  const sets=[];
  for(const n of [1,2]){
    const ws=await Workspace.snapshot(workspace.root,join(workspace.root,'isolated'));
    await ws.write('math.js','export const value='+n,false);sets.push({ws,result:{changes:await ws.changes()}});
  }
  await assert.rejects(integrate(workspace,sets),/冲突/);
  assert.deepEqual(await workspace.changes(),[]);
});
test('paused checkpoint rejects changed files, rejected approval cannot be replayed',async t=>{
  const {job,journal,workspace}=await lab(t);
  const id=journal.approval(job.projectId,'preview');journal.decide(id,false);
  assert.throws(()=>journal.decide(id,true),/已处理/);
  const model={model:'fixture',async predict(){agent.pause();return {text:'',calls:[{name:'read_file',input:{path:'math.js'},id:'first'}]};}};
  const agent=new AgentRun({...job,model},journal);await agent.start();assert.equal(agent.run.state,'PAUSED');
  await workspace.write('math.js','changed',false);
  await assert.rejects(AgentRun.restore(agent.run.id,{...job,model},join(workspace.root,'..'),journal),/不符/);
});
