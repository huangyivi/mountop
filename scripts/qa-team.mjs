import {fixture,modules,withLocalModel} from './runtime-kit.mjs';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
const {Team,NativeProvider,openDatabase,Journal}=await modules();
const {root,source}=await fixture();
const db=openDatabase(join(root,'lab.db'));
const journal=new Journal(db,event=>{
  if(event.type==='agent.model.received')console.log(event.agentId,event.payload.round,event.payload.tools.join(','));
  if(['agent.tool.failed','task.failed'].includes(event.type))console.log(event.agentId,event.type,event.payload.output?.slice(0,90)??event.payload.detail);
});
const parallel=process.argv.includes('--parallel');
const rework=process.argv.includes('--rework');
const staff=[['lead','owner','Robin'],['dev','backend','Morgan'],...(parallel?[['ui','frontend','Taylor']]:[]),...(parallel||rework?[['qa','qa','Jordan']]:[])].map(([id,role,name])=>({id,role,name,systemPrompt:`You are a ${role} in a small JavaScript team.`}));
const out=resolve('docs/execution',parallel?'phase3':'phase2');await mkdir(out,{recursive:true});
const before=await readFile(join(source,'math.js'),'utf8');
const goal='In math.js preserve add and add the named export multiply(a,b). Create multiply.test.js using import test from "node:test" and import assert from "node:assert/strict". Import multiply from ./math.js and test actual calls, including a negative number. Do not touch math.test.js.';
async function verify(config){
  const requiredFiles=['math.js','multiply.test.js',...(parallel?['usage.md']:[])];
  const team=new Team({project:{id:'lab',folder:source},staff,goal:parallel?goal+' Independent parallel work: dev owns math.js and multiply.test.js; ui owns ONLY usage.md documenting the same API with an example. Two tasks, no dependencies.':goal+(rework?' This is a staged QA drill. The first developer submission must include positive and negative tests only. On receiving REWORK_REQUEST, follow the specific feedback.':''),store:join(root,'work'),requiredFiles,parallelRequired:parallel,
    acceptanceCheck:rework?async workspace=>/assert\.equal\(\s*multiply\(\s*0\s*,\s*7\s*\)\s*,\s*0\s*\)/.test(await workspace.read('multiply.test.js'))?undefined:'multiply.test.js is missing zero coverage. Keep the existing tests and add assert.equal(multiply(0, 7), 0).':undefined,
    models:()=>new NativeProvider(config)},journal);
  let success=false;
  try{
    const {run,report,workspace}=await team.start();assert.equal(run.state,'COMPLETED');
    assert.equal(await readFile(join(source,'math.js'),'utf8'),before);
    assert.match(report.tests.stdout,/# pass [2-9]/);
    assert.deepEqual(report.files.sort(),requiredFiles.sort());
    const test=await workspace.read('multiply.test.js');assert.match(test,/multiply\s*\(/);assert.match(test,/-\d/);
    if(parallel){
      assert(report.qa.accepted);assert.match(await workspace.read('usage.md'),/multiply/);
      const wave=db.all("select agentId,type from agent_events where type in ('agent.started','agent.stopped') and agentId in ('lab/dev','lab/ui') order by rowid");
      assert.deepEqual(wave.slice(0,2).map(e=>e.type),['agent.started','agent.started']);
    }
    if(rework){
      assert(report.qa?.accepted);
      assert.match(test,/multiply\s*\(\s*0\s*,\s*7\s*\)/);
      const mail=db.all('select type,sender,recipient,payload from agent_messages order by rowid');
      const reviews=mail.filter(e=>e.type==='REVIEW_RESULT').map(e=>JSON.parse(e.payload));
      assert.deepEqual(reviews.map(e=>[e.accepted,e.exit]),[[false,0],[true,0]]);
      assert(mail.some(e=>e.type==='REWORK_REQUEST'&&e.sender==='lead'&&e.recipient==='dev'));
      assert.equal(db.get('select attempt from agent_tasks').attempt,2);
    }
    for(const f of report.files)await writeFile(join(out,f),await workspace.read(f));
    await writeFile(join(out,'changes.diff'),(await workspace.changes()).map(c=>c.diff).join('\n'));
    await writeFile(join(out,'tests.tap'),report.tests.stdout);success=true;console.log('Owner reviewed',report.summary);
  }finally{
    const evidence={model:'Qwen3-4B Q4_K_M / llama.cpp (loopback)',runs:db.all('select * from agent_runs'),tasks:db.all('select * from agent_tasks'),messages:db.all('select * from agent_messages'),usage:db.all('select * from agent_usage'),events:db.all('select * from agent_events order by rowid').map(e=>({...e,payload:JSON.parse(e.payload)})),artifacts:db.all('select * from agent_artifacts')};
    await writeFile(join(out,success?(rework?'rework-events.json':'events.json'):'failed-'+Date.now()+'.json'),JSON.stringify(evidence,null,2).replaceAll(root,'<lab>')+'\n');
  }
}
await withLocalModel(verify).catch(e=>{console.error('FAILED',e.message.slice(0,320));process.exitCode=1});
