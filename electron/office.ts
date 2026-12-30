import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { SqlDatabase } from '../server/db.js';
import { openDatabase, transaction } from '../server/db.js';
import { styleCandidates } from '../server/appearance.js';
import { parseAssignments } from '../server/assign.js';
import { editIdentity, fireEmployee, hireEmployee, listEmployees } from '../server/employees.js';
import { parseCandidates } from '../server/parse.js';
import { hireSystemPrompt, hireUserPrompt, workSystemPrompt } from '../server/prompts.js';
import {
  createProject,
  insertMessage,
  listMessages,
  listProjects,
  recentThread,
} from '../server/projects.js';
import { climb, peakGainFor, readStudio } from '../server/studio.js';
import type {
  Activity,
  Candidate,
  ChatMessage,
  Employee,
  IdentitySettings,
  Project,
  Role,
  Studio,
} from '../server/types.js';
import {
  completeText,
  missingRouterMessage,
  readRouterConfig,
  streamText,
  type RouterConfig,
} from './vectorrouter.js';

export class Office {
  readonly db: SqlDatabase;
  private readonly busy = new Set<string>();
  activity: Activity | null = null;

  constructor(
    private readonly databasePath: string,
    private readonly env: NodeJS.ProcessEnv = process.env,
    private readonly publish: (state: Activity) => void = () => {},
  ) {
    this.db = openDatabase(databasePath);
  }

  employees(): Employee[] {
    return listEmployees(this.db);
  }

  editIdentity(id: string, settings: IdentitySettings): Employee {
    return transaction(this.db, () => editIdentity(this.db, id, settings));
  }

  studio(): Studio {
    return readStudio(this.db);
  }

  projects(): Project[] {
    return listProjects(this.db);
  }

  messages(projectId: string): ChatMessage[] {
    return listMessages(this.db, projectId);
  }

  hire(candidate: Candidate, role: Role): Employee {
    return transaction(this.db, () => hireEmployee(this.db, candidate, role));
  }

  hireAll(candidates: Candidate[], role: Role): Employee[] {
    if (role === 'owner' || candidates.length !== 3) throw new Error('批量录用仅适用于三位普通员工');
    return transaction(this.db, () => candidates.map((candidate) => hireEmployee(this.db, candidate, role)));
  }

  fire(id: string): Employee | undefined {
    if (this.busy.size) throw new Error('请先等待当前请求结束');
    return fireEmployee(this.db, id);
  }

  createProject(name: string, folder: string, brief = ''): Project {
    return createProject(this.db, name, folder, brief);
  }

  isBusy(id: string): boolean {
    return this.busy.has(id);
  }

  async rollCandidates(role: Role): Promise<Candidate[]> {
    const config = this.router();
    let last = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      const taken = listEmployees(this.db).map((employee) => employee.name);
      last = await completeText(
        config,
        [
          { role: 'system', content: hireSystemPrompt },
          { role: 'user', content: hireUserPrompt(role, taken) },
        ],
        0.9,
        this.modelFor(role, config),
      );
      try {
        return styleCandidates(parseCandidates(last), role, listEmployees(this.db));
      } catch (error) {
        if (attempt === 1) throw new Error(error instanceof Error ? error.message : '候选人解析失败');
      }
    }
    throw new Error('候选人解析失败');
  }

  async send(
    projectId: string,
    body: string,
    onDelta: (employeeId: string, text: string) => void,
  ): Promise<{ message: ChatMessage; peakGain: number; peak: number }> {
    const owner = listEmployees(this.db).find((employee) => employee.role === 'owner');
    if (!owner) throw new Error('先招一位技术 owner。高峰只跟他对接。');
    const project = listProjects(this.db).find((item) => item.id === projectId);
    if (!project?.folder) throw new Error('这个项目还没选本地文件夹');
    const text = body.trim();
    if (!text) throw new Error('先写一句要做的事');
    if (this.busy.has(owner.id)) throw new Error(`${owner.name}正在安排`);
    const staff = listEmployees(this.db).filter((employee) => employee.role !== 'owner');
    let current = owner.id;
    let queued: string[] = [];
    const update = (phase: Activity['phase'], error?: string) => {
      this.activity = {
        projectId,
        employeeId: current,
        phase,
        queued,
        error,
        revision: (this.activity?.revision ?? 0) + 1,
      };
      this.publish(this.activity);
    };
    const delta = (chunk: string) => {
      if (this.activity?.phase === 'request') update('stream');
      onDelta(current, chunk);
    };
    this.busy.add(owner.id);
    try {
      const config = this.router();
      insertMessage(this.db, { projectId, employeeId: owner.id, role: 'boss', body: text });
      update('request');
      const history = recentThread(this.db, projectId, owner.id).map((message) => ({
        role:
          message.role === 'employee' || message.role === 'owner'
            ? ('assistant' as const)
            : ('user' as const),
        content: message.body,
      }));
      const roster = staff.map((employee) => `${employee.name}（${employee.id}，${employee.role}）`);
      const reply = await streamText(
        config,
        [{ role: 'system', content: workSystemPrompt(owner, roster) }, ...history],
        0.7,
        delta,
        this.modelFor('owner', config),
      );
      const { spoken, assignments } = parseAssignments(reply, staff);
      const message = insertMessage(this.db, {
        projectId,
        employeeId: owner.id,
        role: 'owner',
        body: spoken,
      });
      let total = spoken;
      queued = assignments.map((item) => item.employeeId);
      for (const assignment of assignments) {
        const worker = staff.find((employee) => employee.id === assignment.employeeId);
        if (!worker || this.busy.has(worker.id)) continue;
        this.busy.add(worker.id);
        try {
          current = worker.id;
          queued = queued.slice(1);
          insertMessage(this.db, { projectId, employeeId: worker.id, role: 'owner', body: assignment.task });
          update('request');
          const workerReply = await streamText(
            config,
            [
              { role: 'system', content: workSystemPrompt(worker, []) },
              { role: 'user', content: assignment.task },
            ],
            0.7,
            delta,
            this.modelFor(worker.role, config),
          );
          insertMessage(this.db, {
            projectId,
            employeeId: worker.id,
            role: 'employee',
            body: workerReply.trim(),
          });
          total += workerReply;
        } finally {
          this.busy.delete(worker.id);
        }
      }
      const peakGain = peakGainFor(total);
      const studio = climb(this.db, peakGain);
      update('replied');
      return { message, peakGain, peak: studio.peak };
    } catch (error) {
      queued = [];
      update('error', error instanceof Error ? error.message : '请求失败');
      throw error;
    } finally {
      this.busy.delete(owner.id);
    }
  }

  private router(): RouterConfig {
    const config = readRouterConfig(this.env);
    if (!config) throw new Error(missingRouterMessage());
    return config;
  }

  private modelFor(role: Role, config: RouterConfig): string {
    const override = role === 'owner' ? this.env.VECTORROUTER_OWNER_MODEL : this.env.VECTORROUTER_WORKER_MODEL;
    return override?.trim() || config.model;
  }
}

export function loadEnvFile(root: string): void {
  const path = join(root, '.env');
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed
      .slice(eq + 1)
      .trim()
      .replace(/^['"]|['"]$/g, '');
    if (!process.env[key]) process.env[key] = value;
  }
}

export function appRoot(): string {
  return dirname(__dirname);
}
