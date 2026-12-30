import { execFile } from 'node:child_process';
import { access, mkdtemp, rm, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { delimiter, isAbsolute, join } from 'node:path';
import { homedir,tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { z } from 'zod';
import { agentKinds, agentNames, type AgentDetection, type AgentKind, type AgentModel, type AgentSettings } from '../server/agent-settings.js';
import type { Role } from '../server/types.js';
import type { SqlDatabase } from '../server/db.js';
import { LocalAgentProvider } from '../server/runtime/local-agent.js';
import { agentCommands } from './agent-commands.js';
import { codexModels } from './agent-models.js';
import { loadAcpRuntime } from '../server/runtime/acp-agent.js';

const executable = z.string().trim().max(1000).refine(path => !path || isAbsolute(path), 'CLI 路径必须是绝对路径');
const agentKind = z.enum(agentKinds);
const choice = z.strictObject({ kind: agentKind, model: z.string().trim().max(160).regex(/^[\w./:#-]*$/) });
const schema = z.strictObject({ owner: choice, staff: choice, executables: z.partialRecord(agentKind, executable) });
const defaults: AgentSettings = { owner: { kind: 'codex', model: '' }, staff: { kind: 'codex', model: '' }, executables: {} };
const run = promisify(execFile);

export class LocalAgents {
  private readonly pickedExecutables=new Set<string>();
  constructor(private readonly db: SqlDatabase, private readonly env: NodeJS.ProcessEnv = process.env) {
    db.exec('CREATE TABLE IF NOT EXISTS local_agent_settings (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL)');
  }

  get(): AgentSettings {
    const row = this.db.get<{ body: string }>('SELECT body FROM local_agent_settings WHERE id=1');
    return row ? schema.parse(JSON.parse(row.body)) : defaults;
  }

  save(input: unknown) {
    const settings = schema.parse(input);
    this.db.run('INSERT INTO local_agent_settings VALUES(1,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body', JSON.stringify(settings));
    return settings;
  }

  allowModelProbe(path:string) { this.pickedExecutables.add(path); }

  private directories() {
    const home = this.env.HOME || homedir();
    return [...new Set([...(this.env.PATH ?? '').split(delimiter), join(home,'.local/bin'), join(home,'.npm-global/bin'),
      join(home,'.opencode/bin'), join(home,'.local/share/pnpm'), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin'].filter(isAbsolute))];
  }

  private async resolve(kind: AgentKind, override?: string) {
    const binaries = agentCommands[kind].commands.map(cmd => process.platform === 'win32' && !cmd.endsWith('.exe') ? `${cmd}.exe` : cmd);
    const paths = override ? [override] : this.directories().flatMap(directory => binaries.map(binary => join(directory,binary)));
    for (const path of paths) {
      try {
        if (!(await stat(path)).isFile()) continue;
        await access(path, constants.X_OK);
        return path;
      } catch { /* try the next location */ }
    }
  }

  async detect(): Promise<AgentDetection[]> {
    const { executables } = this.get();
    return Promise.all(agentKinds.map(async kind => {
      const { commands } = agentCommands[kind];
      const path = await this.resolve(kind, executables[kind]);
      if (!path) return { kind, commands };
      try {
        const { stdout } = await run(path, ['--version'], { env: {...this.env, PATH:this.directories().join(delimiter)}, timeout:4000,maxBuffer:4096 });
        return { kind, commands, path, version: stdout.trim().split(/\r?\n/)[0]?.slice(0, 100) || undefined };
      } catch { return { kind, commands, path }; }
    }));
  }

  async models(input:unknown):Promise<AgentModel[]> {
    const {kind,override}=z.strictObject({kind:agentKind,override:executable.optional()}).parse(input);
    const saved=this.get().executables[kind];
    if(override&&override!==saved&&!this.pickedExecutables.has(override))throw Error('请先通过文件选择器选定 CLI');
    const path=await this.resolve(kind,override ?? saved);
    if(!path)return [];
    if(kind==='claude')return [{id:'sonnet',name:'Claude Sonnet'},{id:'opus',name:'Claude Opus'},{id:'haiku',name:'Claude Haiku'}];
    const cwd=await mkdtemp(join(tmpdir(),'mountop-models-'));
    const env={...this.env,PATH:this.directories().join(delimiter)};
    try {
      if(kind==='codex')return await codexModels(path,cwd,env);
      if(kind==='opencode'){
        const {stdout}=await run(path,['--standalone','models'],{cwd,env,timeout:9000,maxBuffer:512000});
        return stdout.split(/\r?\n/).map(line=>line.trim()).filter(id=>/^[\w.-]+\/[\w./:#-]+$/.test(id)).map(id=>({id,name:id}));
      }
      const args=agentCommands[kind].acp;
      if(!args)return [];
      const {inspectAgentModels}=await loadAcpRuntime();
      const result=await inspectAgentModels({cwd,agentCommand:[path,...args],timeoutMs:9000,
        agentProcessEnv:Object.fromEntries(Object.entries(env).filter((pair):pair is [string,string]=>typeof pair[1]==='string'))});
      return (result?.availableModels??result?.availableModelIds.map(id=>({modelId:id,name:id}))??[]).map(model=>({id:model.modelId,name:model.name}));
    } finally { await rm(cwd,{recursive:true,force:true}); }
  }

  async provider(role: Role, settings = this.get()) {
    const choice = role === 'owner' ? settings.owner : settings.staff;
    const path = await this.resolve(choice.kind, settings.executables[choice.kind]);
    if (!path) throw Error(`找不到 ${agentNames[choice.kind]}（${agentCommands[choice.kind].commands.join(' / ')}）。请在「设置 → 本地 Agent」中选择已安装的 CLI。`);
    const env = {...this.env, PATH:this.directories().join(delimiter)};
    return new LocalAgentProvider({ ...choice, executable:path, env, acp:agentCommands[choice.kind].acp });
  }
}
