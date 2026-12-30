import { execFile } from 'node:child_process';
import { access, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { delimiter, isAbsolute, join } from 'node:path';
import { homedir } from 'node:os';
import { promisify } from 'node:util';
import { z } from 'zod';
import { agentKinds, agentNames, type AgentDetection, type AgentKind, type AgentSettings } from '../server/agent-settings.js';
import type { Role } from '../server/types.js';
import type { SqlDatabase } from '../server/db.js';
import { LocalAgentProvider } from '../server/runtime/local-agent.js';
import { agentCommands } from './agent-commands.js';

const executable = z.string().trim().max(1000).refine(path => !path || isAbsolute(path), 'CLI 路径必须是绝对路径');
const agentKind = z.enum(agentKinds);
const choice = z.strictObject({ kind: agentKind, model: z.string().trim().max(160).regex(/^[\w./:#-]*$/) });
const schema = z.strictObject({ owner: choice, staff: choice, executables: z.partialRecord(agentKind, executable) });
const defaults: AgentSettings = { owner: { kind: 'codex', model: '' }, staff: { kind: 'codex', model: '' }, executables: {} };
const run = promisify(execFile);

export class LocalAgents {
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

  async provider(role: Role, settings = this.get()) {
    const choice = role === 'owner' ? settings.owner : settings.staff;
    const path = await this.resolve(choice.kind, settings.executables[choice.kind]);
    if (!path) throw Error(`找不到 ${agentNames[choice.kind]}（${agentCommands[choice.kind].commands.join(' / ')}）。请在「设置 → 本地 Agent」中选择已安装的 CLI。`);
    const env = {...this.env, PATH:this.directories().join(delimiter)};
    return new LocalAgentProvider({ ...choice, executable:path, env, acp:agentCommands[choice.kind].acp });
  }
}
