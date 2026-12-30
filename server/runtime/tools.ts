import {z} from 'zod';
import {Processes,type ProcessRecord} from './process.js';
import {Workspace, publicText,digest} from './workspace.js';
import {dirname} from 'node:path';
import type {ToolSpec,Call} from './model.js';
import type {Role} from '../types.js';

type Permission='read'|'write'|'execute';
export interface Policy {role:Role; write:boolean; execute:boolean; scope?:string[]}
type Log=(name:string,payload:unknown)=>void;
type Tool = ToolSpec & {access:Permission;sideEffect:boolean; timeoutMs:number;run:(input:unknown,signal:AbortSignal)=>Promise<unknown>};
const path=z.string().min(1).max(400);
const text=z.string().max(48000);
const empty=z.strictObject({});
const file=z.strictObject({path});
const proc=z.strictObject({id:z.string().max(80)});
const page=z.number().int().min(0).max(1000000).optional();

export class ToolRegistry {
  readonly processes=new Processes();
  private tools=new Map<string,Tool>();
  private readonly ws:Workspace;
  private readonly policy:Policy;
  private readonly emit:Log;
  lastTest?:ProcessRecord;
  testedState?:string;
  validationError?:string;
  constructor(ws:Workspace,policy:Policy,emit:Log){
    this.ws=ws;this.policy=policy;this.emit=emit;
    const list=()=>Array.from(ws.files).sort();
    const slice=(data:string[],offset=0)=>({total:data.length,items:data.slice(offset,offset+50)});
    this.add('list_directory','List project files recursively. Start here.',z.strictObject({offset:page}),'read',({offset})=>slice(list(),offset));
    this.add('read_file','Read a UTF-8 source file. offset is a character index.',z.strictObject({path,offset:page,limit:z.number().int().positive().max(6000).optional()}),'read',async({path,offset=0,limit=4000})=>{
      const body=await ws.read(path);return {path,length:body.length,text:body.slice(offset,offset+limit)};
    });
    this.add('get_file_info','Return length and SHA256 digest.',file,'read',async({path})=>{const body=await ws.read(path);return {path,bytes:Buffer.byteLength(body),digest:digest(body)};});
    for(const name of ['search_files','search_content'])this.add(name,'Literal substring search over file names or text.',z.strictObject({query:z.string().min(1).max(160),offset:page}),'read',async({query,offset},signal)=>{
      if(name==='search_files')return slice(list().filter(f=>f.includes(query)),offset);
      const hits:string[]=[];
      for(const f of list()){
        signal.throwIfAborted();const lines=(await ws.read(f)).split('\n');
        for(let i=0;i<lines.length;i++)if(lines[i].includes(query)){
          hits.push(`${f}:${i+1}:${lines[i].slice(0,160)}`);if(hits.length===250)return slice(hits,offset);
        }
      }return slice(hits,offset);
    });
    this.add('create_file','Create a new UTF-8 file. Never overwrites an existing path.',z.strictObject({path,content:text}),'write',({path,content})=>ws.write(path,content,true));
    this.add('replace_file','Rewrite a previously read small file with its entire updated source, preserving all existing exports.',z.strictObject({path,content:text.min(1)}),'write',async({path,content})=>{
      const current=await ws.read(path);if(current.length>4000||current===content)throw Error('Use edit_file for long files, and provide a real change');
      return ws.write(path,content,false);
    });
    this.add('edit_file','Replace an exact, unique literal in one existing file. Read the file first.',z.strictObject({path,oldText:text.min(1),newText:text}),'write',async({path,oldText,newText})=>{
      const body=await ws.read(path);if(body.split(oldText).length!==2||oldText===newText)throw Error('Match must be unique and replacement must differ. Current content: '+body.slice(0,320));
      return ws.write(path,body.replace(oldText,()=>newText),false);
    });
    this.add('apply_patch','Apply one unified diff with exact context.',z.strictObject({path,patch:text}),'write',({path,patch})=>ws.patch(path,patch));
    for(const name of ['detect_project_stack','inspect_dependencies','inspect_project_config','analyze_project_structure']){
      this.add(name,'Inspect available source, package metadata and supported tests.',empty,'read',async()=>{
        const stack=await ws.stack();return name==='inspect_dependencies'?stack.dependencies:name==='inspect_project_config'?stack.config:stack;
      });
    }
    this.add('workspace_diff','Review actual changes against the original snapshot.',empty,'read',()=>ws.changes());
    this.add('execute_command','Run a predefined Node command in the sandbox. No shell. Paths relative to project root.',z.strictObject({command:z.enum(['node-check','node-version','node-test']),path:path.optional(),cwd:path.optional(),background:z.boolean().optional()}),'execute',({command,path,cwd,background},signal)=>this.processes.start(ws,command,cwd??'.',path,!background,15000,signal,emit));
    this.add('run_tests','Run all discovered Node tests now. Check exitCode and TAP output.',empty,'execute',async(_,signal)=>{
      const state=await this.fingerprint();
      const result=await this.processes.start(ws,'node-test','.',undefined,true,15000,signal,emit);
      this.lastTest=result;this.testedState=state;this.validationError=undefined;
      if(result.exitCode===0&&this.policy.write){
        this.validationError=await this.checkExports(signal);
        if(this.validationError)throw Error(this.validationError);
      }
      return result;
    });
    this.add('collect_test_results','Return the last real run_tests result.',empty,'read',()=>this.lastTest??{status:'not_run'});
    this.add('collect_diagnostics','Run the Node syntax checker for one JS file.',file,'execute',({path},signal)=>this.processes.start(ws,'node-check','.',path,true,12000,signal,emit));
    this.add('get_process_status','Read status and exit code of a process started by this agent.',proc,'read',({id})=>{const {running,exitCode,reason}=this.processes.get(id);return {id,running,exitCode,reason};});
    this.add('read_process_output','Read captured stdout and stderr.',proc,'read',({id})=>this.processes.get(id));
    this.add('terminate_process','Terminate a process owned by this agent.',proc,'execute',({id})=>this.processes.stop(id));
  }
  private async checkExports(signal:AbortSignal){
    const changes=await this.ws.changes();
    const tests=changes.filter(c=>/\.test\.[cm]?js$/.test(c.path));
    if(!tests.length)return;
    let probes=0;
    for(const change of changes.filter(c=>/\.[cm]?js$/.test(c.path)&&!tests.includes(c))){
      const body=await this.ws.read(change.path);
      for(const match of body.matchAll(/^export\s+(?:async\s+)?function\s+(\w+)\s*\([^(){}]*\)\s*\{/gm)){
        const name=match[1];
        if(this.ws.baseline.get(change.path)?.includes('function '+name+'('))continue;
        if(++probes>6)return 'Too many new exports for the independent check';
        const probe=await Workspace.snapshot(this.ws.root,dirname(this.ws.root),signal);
        const marker='MT_PROBE_'+name;
        const offset=match.index+match[0].length;
        await probe.write(change.path,body.slice(0,offset)+`throw Error('${marker}');`+body.slice(offset),false);
        let detected=false;
        for(const file of tests){
          const result=await this.processes.start(probe,'node-test','.',file.path,true,5000,signal,this.emit);
          if(result.exitCode===1&&result.stdout.includes(marker)&&result.stdout.includes('not ok')){detected=true;break;}
        }
        this.emit('verification.probe',{name,detected,path:change.path});
        if(!detected)return `New tests do NOT exercise ${name}. Import { ${name} } from './${change.path}' at the top and assert on ${name}(...) calls in ${tests[0].path}. Replace the test before submitting.`;
      }
    }
  }
  private add<T extends z.ZodObject>(name:string,description:string,schema:T,access:Permission,fn:(args:z.infer<T>,signal:AbortSignal)=>unknown){
    const parameters=z.toJSONSchema(schema,{target:'draft-7'});delete parameters.$schema;
    this.tools.set(name,{name,description,parameters,access,timeoutMs:access==='execute'?18000:8000,sideEffect:access!=='read',run:async(input,signal)=>{
      const parsed=schema.safeParse(input);if(!parsed.success)throw Error('参数错误：'+parsed.error.issues.map(i=>i.path.join('.')+': '+i.code).join(', '));
      const target=parsed.data.path;
      if(access==='write'&&this.policy.scope&&!this.policy.scope.includes(String(target)))throw Error('不允许修改任务范围外文件');
      signal.throwIfAborted();return await fn(parsed.data,signal);
    }});
  }
  private allowed(tool:Tool){return tool.access==='read'||(tool.access==='write'?this.policy.write&&this.policy.role!=='qa':this.policy.execute);}
  specs(only?:string[]):ToolSpec[]{return [...this.tools.values()].filter(t=>this.allowed(t)&&(!only||only.includes(t.name))).map(({name,description,parameters})=>({name,description,parameters}));}
  async fingerprint(){return digest(JSON.stringify((await this.ws.changes()).map(c=>[c.path,c.after]).sort()));}
  async hasTestResult(){return !!this.lastTest&&this.lastTest.exitCode!==null&&!this.lastTest.reason&&this.testedState===await this.fingerprint();}
  async tested(){const r=this.lastTest;return !this.validationError&&!!r&&r.exitCode===0&&/# pass [1-9]/.test(r.stdout)&&/# fail 0\b/.test(r.stdout)&&await this.hasTestResult();}
  async execute(call:Call,signal:AbortSignal){
    const tool=this.tools.get(call.name);
    const trace={id:call.id,name:call.name,access:tool?.access,path:(call.input as {path?:string})?.path};
    this.emit('agent.tool.requested',trace);
    try{
      if(!tool||!this.allowed(tool))throw Error('权限不足或未知工具');
      const deadline=AbortSignal.any([signal,AbortSignal.timeout(tool.timeoutMs)]);
      this.emit('agent.tool.started',trace);
      const result=await tool.run(call.input,deadline);
      deadline.throwIfAborted();
      const output=publicText(JSON.stringify(result),7000);
      const failed=typeof result==='object'&&result!==null&&'running' in result&&!result.running&&'exitCode' in result&&result.exitCode!==0;
      this.emit(failed?'agent.tool.failed':'agent.tool.completed',{...trace,output});
      return {ok:!failed,output};
    }catch(error){
      const output=publicText(error instanceof Error?error.message:'工具执行失败',500);
      this.emit('agent.tool.failed',{...trace,output});signal.throwIfAborted();return {ok:false,output};
    }
  }
}
