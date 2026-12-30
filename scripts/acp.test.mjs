import test from 'node:test';
import assert from 'node:assert/strict';
import { realpath, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { fixture, modules } from './runtime-kit.mjs';

test('local agent catalog covers every built-in ACPX agent and never falls back to package launchers', async () => {
  const resolve = createRequire(import.meta.url).resolve;
  const { AGENT_ARGV_REGISTRY } = await import(pathToFileURL(resolve('acpx/agent-registry')).href);
  const { agentKinds, agentCommands } = await modules();
  assert.deepEqual([...agentKinds].sort(), Object.keys(AGENT_ARGV_REGISTRY).sort());
  assert(Object.values(agentCommands).every(definition => definition.commands.every(command => !['npx','npm','uvx'].includes(command))));
});

test('real ACPX exchanges prompts and tool events with a local ACP process, without a model request', {skip:process.platform==='win32'}, async t => {
  const { LocalAgents, openDatabase } = await modules();
  const { root, source } = await fixture();
  t.after(() => rm(root, {recursive:true,force:true}));
  const binary = join(root,'gemini');
  await writeFile(binary, String.raw`#!${process.execPath}
const assert=require('node:assert/strict');
const readline=require('node:readline');
const fs=require('node:fs');
const path=require('node:path');
if(process.argv[2]==='--version'){console.log('fixture 1.0');process.exit(0);}
assert.equal(process.argv[2],'--acp');
let dir, caps;
const send=event=>console.log(JSON.stringify({jsonrpc:'2.0',...event}));
const update=update=>send({method:'session/update',params:{sessionId:'fixture-session',update}});
readline.createInterface({input:process.stdin}).on('line',line=>{
  const {id,method,params}=JSON.parse(line);
  if(method==='initialize'){
    caps=params.clientCapabilities;
    return send({id,result:{protocolVersion:1,agentCapabilities:{},authMethods:[]}});
  }
  if(method==='session/new'){
    dir=params.cwd;
    return send({id,result:{sessionId:'fixture-session'}});
  }
  if(method==='session/prompt'){
    const prompt=params.prompt.map(part=>part.text).join('\n');
    let text='Local ACP fixture';
    if(prompt.startsWith('Inspect')){
      assert(!caps.fs?.writeTextFile);
      text=fs.readFileSync(path.join(dir,'math.js'),'utf8');
      if(process.platform==='darwin')assert.throws(()=>fs.writeFileSync(path.join(dir,'blocked.txt'),'no'));
      update({sessionUpdate:'tool_call',toolCallId:'read',kind:'read',title:'Read math.js',status:'completed',locations:[{path:'math.js'}]});
    } else if(prompt.startsWith('Work on')){
      assert(caps.fs?.writeTextFile);
      fs.writeFileSync(path.join(dir,'marker.txt'),'verified');
    }
    update({sessionUpdate:'agent_thought_chunk',content:{type:'text',text:'fixture-thought'}});
    update({sessionUpdate:'agent_message_chunk',content:{type:'text',text}});
    return send({id,result:{stopReason:'end_turn'}});
  }
  if(id!=null)send({id,error:{code:-32601,message:'unsupported'}});
});
`, {mode:0o700});
  const agents = new LocalAgents(openDatabase(join(root,'acp.db')),{HOME:root,PATH:process.env.PATH});
  agents.save({owner:{kind:'gemini',model:''},staff:{kind:'gemini',model:''},executables:{gemini:binary}});
  assert.equal((await agents.detect()).find(row=>row.kind==='gemini').version,'fixture 1.0');
  const provider=await agents.provider('owner');
  assert.equal(await provider.text([{role:'user',content:'Ping'}]),'Local ACP fixture');
  const events=[];
  const opts={directory:await realpath(source),event:(type,payload)=>events.push({type,payload})};
  const read=await provider.runProject('Read math.js',AbortSignal.timeout(10000),{...opts,fullAccess:false});
  assert.match(read.text,/export function add/);
  assert(events.some(row=>row.type==='agent.tool.completed'&&row.payload.path==='math.js'));
  await provider.runProject('Write marker.txt',AbortSignal.timeout(10000),{...opts,fullAccess:true});
  assert.equal(await readFile(join(source,'marker.txt'),'utf8'),'verified');
});
