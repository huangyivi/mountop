import { spawn, type ChildProcess } from 'node:child_process';
import {realpath} from 'node:fs/promises';
import {join,relative,resolve} from 'node:path';
import {makeId} from '../ids.js';
import {publicText,type Workspace} from './workspace.js';

export type ProcessRecord={id:string;command:string;cwd:string;running:boolean;exitCode:number|null;stdout:string;stderr:string;reason?:string};
type Job={child:ChildProcess;record:ProcessRecord;finished:Promise<ProcessRecord>};
type Log=(type:string,payload:unknown)=>void;

// macOS only. Never invoke a shell, project-defined script or a tool discovered on the user's PATH.
// The spawned program can read the private snapshot and runtime libraries, but cannot write or network.
function profile(root:string,node:string){
  const quote=(value:string)=>JSON.stringify(value);
  return `(version 1)(deny default)
  (allow process-exec (literal ${quote(node)}))
  (allow file-read* (subpath ${quote(root)}) (literal ${quote(node)})
    (subpath "/System/Library") (subpath "/usr/lib") (subpath "/private/var/db/dyld")
    (regex #"^/opt/homebrew/Cellar/[^/]+/[^/]+/lib/.*[.]dylib$")
    (subpath "/Library/Apple") (literal "/") (literal "/dev/urandom") (literal "/dev/random") (literal "/dev/null"))
  (allow file-read-metadata)(allow file-map-executable)(allow sysctl-read)(allow signal (target self))`;
}

export class Processes{
  private jobs=new Map<string,Job>();
  get(id:string){const job=this.jobs.get(id);if(!job)throw Error('此任务没有该进程');return job.record;}
  stop(id:string,reason='terminated'){
    const job=this.jobs.get(id);if(!job)throw Error('此任务没有该进程');
    if(job.record.running){job.record.reason=reason;job.child.kill('SIGKILL');}
    return job.finished;
  }
  async close(){await Promise.all([...this.jobs.keys()].map(id=>this.stop(id,'cancelled')));}
  async start(ws:Workspace,command:'node-test'|'node-check'|'node-version',folder:string,file:string|undefined,wait:boolean,timeout:number,signal:AbortSignal,log:Log){
    if(process.platform!=='darwin')throw Error('无受支持的系统沙箱，拒绝执行');
    if([...this.jobs.values()].some(j=>j.record.running))throw Error('同一任务限一个进程');
    const node=await realpath('/opt/homebrew/bin/node');
    if(!node.startsWith('/opt/homebrew/Cellar/node/'))throw Error('未找到受信任的 Node 可执行文件');
    const cwd=await ws.directory(folder);
    const files=file?[file]:(await ws.stack()).tests;
    const args:string[]=[];
    if(command==='node-version')args.push('--version');
    else{
      if(command==='node-check'&&!file)throw Error('需要指定文件');
      if(!files.length||files.length>64)throw Error('没有可运行的测试，或测试目标超过 64 个');
      if(command==='node-test')args.push('--test','--test-isolation=none','--test-reporter=tap');
      else args.push('--check');
      for(const f of files){
        if(!/\.[cm]?js$/.test(f)||!ws.files.has(f))throw Error('仅支持快照中的 JS 文件');
        const target=join(ws.root,f);
        if(relative(cwd,target).startsWith('..')||await realpath(target)!==target)throw Error('拒绝越界的运行目标');
        args.push(target);
      }
    }
    signal.throwIfAborted();
    const id=makeId('proc');
    const record:ProcessRecord={id,command:'node '+args.map(a=>a.replace(ws.root+'/','')).join(' '),cwd:folder,running:true,exitCode:null,stdout:'',stderr:''};
    const child=spawn('/usr/bin/sandbox-exec',['-p',profile(ws.root,node),node,...args],{
      cwd,env:{PATH:'/usr/bin:/bin',HOME:ws.root,OPENSSL_CONF:'/dev/null',LANG:'en_US.UTF-8'},stdio:['ignore','pipe','pipe'],shell:false,
    });
    const abort=()=>{record.reason='cancelled';child.kill('SIGKILL');};
    signal.addEventListener('abort',abort,{once:true});
    const timer=setTimeout(()=>{record.reason='timeout';child.kill('SIGKILL');},timeout);
    let total=0;
    for(const stream of ['stdout','stderr'] as const){
      child[stream].setEncoding('utf8');child[stream].on('data',(s:string)=>{
        total+=s.length;
        if(total>48000){record.reason='output_limit';child.kill('SIGKILL');return;}
        record[stream]=publicText((record[stream]+s).replaceAll(resolve(ws.root),'[workspace]'),24000);
        log('process.output',{id,stream,bytes:Buffer.byteLength(s)});
      });
    }
    const finished=new Promise<ProcessRecord>(resolve=>{
      child.on('error',()=>{record.reason='spawn_error';});
      child.once('close',(code,termination)=>{
        clearTimeout(timer);signal.removeEventListener('abort',abort);record.running=false;record.exitCode=code;
        if(termination&&!record.reason)record.reason=termination;
        log('process.closed',record);resolve({...record});
      });
    });
    this.jobs.set(id,{child,record,finished});log('process.started',{id,command:record.command,cwd:folder});
    return wait?finished:{...record};
  }
}
