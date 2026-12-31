import { execFile } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';

const exec = promisify(execFile);
type ProcessRow = { pid:number; parent:number; group:number; state:string };

export class ProcessCustody {
  private readonly groups = new Set<number>();
  private readonly roots = new Set<number>();
  private observed = false;
  private readonly descendants = new Set<number>();

  own(pid:number|undefined, group:boolean) {
    if(!pid)return;
    this.observed=true;
    this.roots.add(pid);
    if(group)this.groups.add(pid);
  }
  exited(pid:number|undefined) { if(pid)this.roots.delete(pid); }

  private async live() {
    const {stdout}=await exec('/bin/ps',['-ax','-o','pid=,ppid=,pgid=,stat='],{timeout:1200,maxBuffer:2*1024*1024});
    const rows=stdout.trim().split('\n').map(line=>{
      const [pid,parent,group,state]=line.trim().split(/\s+/);
      return {pid:Number(pid),parent:Number(parent),group:Number(group),state};
    });
    const owned=new Set([...this.roots,...this.descendants]);
    for(const row of rows)if(this.groups.has(row.group))owned.add(row.pid);
    let size=0;
    while(size!==owned.size){
      size=owned.size;
      for(const row of rows)if(owned.has(row.parent))owned.add(row.pid);
    }
    return rows.filter(row=>owned.has(row.pid)&&row.state&&!row.state.startsWith('Z'));
  }
  private send(rows:ProcessRow[],signal:NodeJS.Signals) {
    for(const {pid} of rows){
      if(!this.roots.has(pid))this.descendants.add(pid);
      try { process.kill(pid,signal); }
      catch(error){if((error as NodeJS.ErrnoException).code!=='ESRCH')throw error;}
    }
  }
  async drain(waitMs=1100) {
    if(!this.observed)return;
    try {
      this.send(await this.live(),'SIGTERM');
      const until=Date.now()+waitMs+700;
      let escalateAt=until-700;
      while(Date.now()<until){
        const rows=await this.live();
        if(!rows.length)return;
        if(Date.now()>=escalateAt){this.send(rows,'SIGKILL');escalateAt=Date.now()+100;}
        await delay(30);
      }
    }catch(error){throw new ProcessUnconfirmed({cause:error});}
    throw new ProcessUnconfirmed();
  }
}

export class ProcessUnconfirmed extends Error {
  constructor(options?:ErrorOptions){super('未核实受管 CLI 及子进程退出，请检查后重试',options);}
}
