import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fixture, modules } from './runtime-kit.mjs';

const codex = process.env.MOUNTTOP_TEST_CODEX_BIN;
test('official Codex CLI / Responses / read-only project tool loop against a loopback fixture', { skip: !codex }, async t => {
  const { AgentRun, Workspace, LocalAgents, Journal, openDatabase } = await modules();
  const { root, source } = await fixture();
  const marker = join(source, 'codex-write-marker.txt');
  t.after(() => rm(root, { recursive: true, force: true }));
  const captured = [];
  const server = createServer(async (req, res) => {
    let payload = '';
    for await (const chunk of req) payload += chunk;
    const body = JSON.parse(payload);
    captured.push({ path: req.url, body, auth: req.headers.authorization });
    const call = (name, args) => ({ name, arguments_json: JSON.stringify(args) });
    const messages = [
      { text: '', calls: [call('read_file', { path: 'math.js' })] },
      { text: '', calls: [call('submit_result', { summary: 'math.js exports add.' })] },
    ];
    const n = captured.length;
    const text = n < 3 ? JSON.stringify(messages[n - 1]) : 'Native inspection complete.';
    let item = { id: 'msg_fixture', type: 'message', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text, annotations: [] }] };
    if (n === 3 || n === 5) {
      const cmd = n === 3 ? 'cat math.js' : 'printf verified > codex-write-marker.txt';
      const tool = body.tools.find(tool => ['exec_command', 'shell_command'].includes(tool.name));
      if (tool) item = { id:'fc_fixture', type:'function_call', status:'completed', call_id:'call_fixture', name:tool.name,
        arguments:JSON.stringify({ [tool.name==='exec_command'?'cmd':'command']:cmd, workdir:source }) };
    }
    const response = { id: 'resp_fixture', object: 'response', created_at: 0, status: 'completed', model: body.model, output: [item], usage: { input_tokens: 12, output_tokens: 7, total_tokens: 19, input_tokens_details: { cached_tokens: 0 }, output_tokens_details: { reasoning_tokens: 0 } } };
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const events = [
      { type: 'response.created', response: { ...response, status: 'in_progress', output: [] } },
      { type: 'response.output_item.added', output_index: 0, item: { ...item, status: 'in_progress', ...(item.type==='message'?{content:[]}:{arguments:''}) } },
      ...(item.type==='message'?[{ type: 'response.output_text.delta', item_id: item.id, output_index: 0, content_index: 0, delta: text }]:[]),
      { type: 'response.output_item.done', output_index: 0, item },
      { type: 'response.completed', response },
    ];
    for (const event of events) res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    res.end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const wrapper = join(root, 'codex-fixture');
  const endpoint = `model_providers.vectorouter.base_url="http://127.0.0.1:${server.address().port}/v1"`;
  await writeFile(wrapper, `#!${process.execPath}
const {spawnSync}=require('node:child_process');
const args=process.argv.slice(2);
args.splice(-1,0,'--ignore-user-config','--ignore-rules','-c','model_provider="vectorouter"','-c','model_providers.vectorouter.name="Fixture"','-c',${JSON.stringify(endpoint)},'-c','model_providers.vectorouter.env_key="FIXTURE_KEY"','-c','model_providers.vectorouter.wire_api="responses"');
const {status}=spawnSync(${JSON.stringify(codex)},args,{stdio:'inherit',timeout:15000});
process.exit(status??1);
`, { mode: 0o700 });
  const home = join(root,'cli-home');
  await mkdir(home);
  const file = join(root,'lab.db');
  const db = openDatabase(file);
  const agents = new LocalAgents(db,{FIXTURE_KEY:'offline-fixture',CODEX_HOME:home,HOME:root,PATH:process.env.PATH});
  assert.equal(agents.get().owner.model,'');
  const saved = {owner:{kind:'codex',model:'gpt-6.3-astra'},staff:{kind:'codex',model:'gpt-6.2-sol'},executables:{codex:wrapper}};
  agents.save(saved);
  assert.deepEqual(new LocalAgents(openDatabase(file)).get(),saved);
  assert.equal((await agents.provider('qa')).model,'gpt-6.2-sol');
  const journal = new Journal(db);
  const before = await readFile(join(source, 'math.js'), 'utf8');
  const workspace = await Workspace.snapshot(source, join(root, 'work'));
  const model = await agents.provider('owner');
  const agent = new AgentRun({ projectId:'sample', employee:{id:'owner',name:'Owner',role:'owner',systemPrompt:'Review project code.'}, workspace, model, goal:'Inspect math.js without changing it.', criteria:[], only:['read_file'], policy:{write:false,execute:false} }, journal);
  const result = await agent.start();
  assert.equal(agent.run.state, 'REVIEWING');
  assert.equal(result.summary, 'math.js exports add.');
  assert.deepEqual(await workspace.changes(), []);
  assert.equal(await readFile(join(source, 'math.js'), 'utf8'), before);
  assert.equal(captured.length, 2);
  for (const { path, body, auth } of captured) {
    assert.equal(path, '/v1/responses');
    assert.equal(auth, 'Bearer offline-fixture');
    assert.equal(body.model, 'gpt-6.3-astra');
    assert(!body.tools.some(tool => /shell|exec/.test(tool.name ?? tool.type)));
  }
  assert(JSON.stringify(captured[1].body.input).includes('export function add'));
  const nativeEvents=[];
  const event=(type,payload)=>nativeEvents.push({type,payload});
  await model.runProject('Read math.js.', AbortSignal.timeout(15000), {directory:source,fullAccess:false,event});
  assert(nativeEvents.some(row=>row.type==='agent.tool.completed'&&row.payload.output.includes('export function add')),
    JSON.stringify({nativeEvents,tools:captured[2].body.tools.map(tool=>tool.name??tool.type)}));
  await model.runProject('Create the test marker in the temporary sample.', AbortSignal.timeout(15000), {directory:source,fullAccess:true,event});
  assert.equal(await readFile(marker,'utf8'),'verified');
  assert.equal(captured.length,6);
});

test('settings route local Claude Code and OpenCode without app credentials', async t => {
  const { LocalAgents, openDatabase } = await modules();
  const { root, source } = await fixture();
  t.after(() => rm(root, { recursive:true, force:true }));
  const paths = {};
  for (const kind of ['claude','opencode']) {
    const path = paths[kind] = join(root,kind);
    await writeFile(path, `#!${process.execPath}
const assert=require('node:assert/strict');
const fs=require('node:fs');
const kind=${JSON.stringify(kind)};
const args=process.argv.slice(2);
if(args.includes('--version')){console.log(kind+' fixture-v1');process.exit(0);}
assert.equal(process.env.HOME,${JSON.stringify(root)});
assert(!process.env.VECTOROUTER_API_KEY);
const native=fs.readFileSync(0,'utf8').startsWith('Inspect the project');
if(native)assert(fs.existsSync('math.js'));
if(kind==='claude'){
  assert(!args.includes('--model'));
  assert(args.includes(native?'Read,Glob,Grep':''));
  console.log(JSON.stringify({type:'result',subtype:'success',result:'Claude fixture'}));
}else{
  assert.equal(args[args.indexOf('--model')+1],'fixture/gpt');
  assert.deepEqual(JSON.parse(process.env.OPENCODE_CONFIG_CONTENT).permissions[0],{action:'*',resource:'*',effect:'deny'});
  console.log(JSON.stringify({type:'text',part:{text:'OpenCode fixture'}}));
  console.log(JSON.stringify({type:'step_finish',part:{tokens:{input:4,output:2}}}));
}
`, {mode:0o700});
  }
  const agents=new LocalAgents(openDatabase(join(root,'settings.db')),{HOME:root,PATH:process.env.PATH});
  agents.save({owner:{kind:'claude',model:''},staff:{kind:'opencode',model:'fixture/gpt'},executables:paths});
  const detection=await agents.detect();
  assert.equal(detection.find(row=>row.kind==='claude').version,'claude fixture-v1');
  assert.equal(detection.find(row=>row.kind==='opencode').version,'opencode fixture-v1');
  const owner=await agents.provider('owner');
  const qa=await agents.provider('qa');
  assert.equal(owner.model,'Claude Code 默认模型');
  assert.equal(qa.model,'fixture/gpt');
  assert.equal(await owner.text([{role:'user',content:'hello'}]),'Claude fixture');
  assert.equal(await qa.text([{role:'user',content:'hello'}]),'OpenCode fixture');
  const native={directory:source,fullAccess:false,event:()=>{}};
  assert.equal((await owner.runProject('Review math.js',AbortSignal.timeout(5000),native)).text,'Claude fixture');
  assert.equal((await qa.runProject('Review math.js',AbortSignal.timeout(5000),native)).usage.output,2);
});
