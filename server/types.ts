export const roles = ['owner', 'frontend', 'backend', 'client', 'qa'] as const;
export type Role = (typeof roles)[number];

export const roleLabel: Record<Role, string> = {
  owner: '技术负责人',
  frontend: '前端',
  backend: '后端',
  client: '客户端',
  qa: '测试',
};

export interface Appearance {
  version: 3;
  detailId: number;
  hairId: number;
  topId: number;
  pantsId: number;
  hair: number;
  skin: number;
  fabric: number;
}

export interface CandidateProfile {
  name: string;
  gender?: string;
  persona: string;
  style: string;
  background: string;
  strengths: string[];
  systemPrompt: string;
  appearanceSeed: number;
}

export interface Candidate extends CandidateProfile {
  gender: string;
  appearance: Appearance;
}

export type IdentitySettings = Pick<Candidate, 'gender' | 'appearance'>;
export const genders = ['女', '男', '非二元', '未注明'];

export interface Employee extends Candidate {
  id: string;
  role: Role;
  agentKind: 'chat';
  hiredAt: string;
  firedAt: string | null;
  projectName: string | null;
  lastActiveAt: string;
}

export interface Project {
  id: string;
  name: string;
  brief: string;
  folder: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  projectId: string;
  employeeId: string;
  role: 'boss' | 'owner' | 'employee' | 'owner_final';
  body: string;
  createdAt: string;
  attachments?: Attachment[];
}

export type Attachment = { id:string; name:string; mime:string; size:number };
export const attachmentLimits = { count:8, bytes:20*1024*1024, total:50*1024*1024 } as const;

export interface Studio {
  peak: number;
}

// Only observable lifecycle transitions. A reply is not a verified delivery.
export const phaseLabels = {
  request: '请求中',
  stream: '生成中',
  queued: '等待回复',
  replied: '回复完成',
  error: '请求失败',
  tool:'执行工具',
  testing:'执行测试',
  reviewing:'验收中',
  approval:'等待授权',
  paused:'暂停中',
  verified:'复核通过',
} as const;
export type WorkPhase = keyof typeof phaseLabels;
export interface Activity {
  projectId: string;
  employeeId: string;
  phase: Exclude<WorkPhase, 'queued'>;
  queued: string[];
  revision: number;
  error?: string;
  agents?:Record<string,WorkPhase>;
}
export const isActive = (a: Activity | null) => a?.phase === 'request' || a?.phase === 'stream';
export function phaseFor(a: Activity | null, id: string): WorkPhase | undefined {
  if(a?.agents)return a.agents[id];
  if (a?.employeeId === id) return a.phase;
  if (a?.queued.includes(id)) return 'queued';
}

export type StreamEvent =
  | { type: 'delta'; employeeId: string; text: string }
  | { type: 'done'; message: ChatMessage; peakGain: number; peak: number }
  | { type: 'error'; message: string };
