export const agentNames = {
  codex: 'Codex CLI', claude: 'Claude Code', opencode: 'OpenCode',
  pi: 'Pi', openclaw: 'OpenClaw', gemini: 'Gemini CLI', cursor: 'Cursor Agent', copilot: 'GitHub Copilot',
  antigravity: 'Google Antigravity', devin: 'Devin', droid: 'Factory Droid', 'fast-agent': 'Fast Agent',
  fx: 'fx', 'grok-build': 'Grok Build', iflow: 'iFlow', junie: 'Junie', kilocode: 'Kilo Code', kimi: 'Kimi Code',
  kiro: 'Kiro', mcode: 'MiniMax Code', mux: 'Mux', octomind: 'Octomind', pool: 'Poolside', qoder: 'Qoder',
  qwen: 'Qwen Code', trae: 'Trae', zeroclaw: 'ZeroClaw',
} as const;
export type AgentKind = keyof typeof agentNames;
export const agentKinds = Object.keys(agentNames) as [AgentKind, ...AgentKind[]];
export type AgentChoice = { kind: AgentKind; model: string };
export type AgentSettings = { owner: AgentChoice; staff: AgentChoice; executables: Partial<Record<AgentKind, string>> };
export type AgentDetection = { kind: AgentKind; path?: string; version?: string; commands: string[] };
export type AgentModel = { id:string; name:string };
