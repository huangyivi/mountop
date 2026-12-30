import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { AgentModel } from '../server/agent-settings.js';

export async function codexModels(binary:string,cwd:string,env:NodeJS.ProcessEnv):Promise<AgentModel[]> {
  const child=spawn(binary,['app-server','--listen','stdio://'],{cwd,env,stdio:['pipe','pipe','pipe']});
  child.stderr.resume();
  child.stdin.on('error',()=>{});
  const closed=new Promise<void>(resolve=>{
    child.once('error',()=>{});
    child.once('close',()=>resolve());
  });
  const timer=setTimeout(()=>child.kill('SIGKILL'),7000);
  const lines=createInterface({input:child.stdout,crlfDelay:Infinity});
  let bytes=0;
  child.stdout.on('data',data=>{bytes+=data.length;if(bytes>2*1024*1024)child.kill('SIGKILL');});
  const send=(message:unknown)=>child.stdin.write(JSON.stringify(message)+'\n');
  try{
    const replies=lines[Symbol.asyncIterator]();
    send({id:1,method:'initialize',params:{clientInfo:{name:'mountop',version:'0.1.0'}}});
    for await(const line of replies){
      const response=JSON.parse(line);
      if(response.id===1){
        if(response.error)return [];
        send({method:'initialized'});
        send({id:2,method:'model/list',params:{includeHidden:false,limit:100}});
      }
      if(response.id===2){
        const items=response.result?.data;
        return Array.isArray(items)?items.flatMap(model=>typeof model.model==='string'? [{id:model.model,name:typeof model.displayName==='string'?model.displayName:model.model}]:[]):[];
      }
    }
    return [];
  }finally{
    clearTimeout(timer);
    lines.close();
    child.kill('SIGKILL');
    await closed;
  }
}
