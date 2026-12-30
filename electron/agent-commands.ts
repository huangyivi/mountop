import type { AgentKind } from '../server/agent-settings.js';

// Local launch only: do not use ACPX's npx/uvx package-exec fallbacks.
type Definition = { commands: string[]; acp?: string[] };
export const agentCommands: Record<AgentKind, Definition> = {
  codex: { commands:['codex'] }, claude: { commands:['claude'] }, opencode: { commands:['opencode'] },
  pi: { commands:['pi-acp'], acp:[] },
  openclaw: { commands:['openclaw'], acp:['acp'] },
  gemini: { commands:['gemini'], acp:['--acp'] },
  cursor: { commands:['cursor-agent','agent'], acp:['acp'] },
  copilot: { commands:['copilot'], acp:['--acp','--stdio'] },
  antigravity: process.platform==='win32' ? {commands:['agy_acp_server.exe'],acp:[]} : {commands:['agy_acp_server.par'],acp:process.platform==='linux'?['--uid=']:[]},
  devin: { commands:['devin'], acp:['acp'] },
  droid: { commands:['droid'], acp:['exec','--output-format','acp'] },
  'fast-agent': { commands:['fast-agent-mcp'], acp:['acp'] },
  fx: { commands:['fx'], acp:['acp'] },
  'grok-build': { commands:['grok'], acp:['agent','stdio'] },
  iflow: { commands:['iflow'], acp:['--experimental-acp'] },
  junie: { commands:['junie'], acp:['--acp=true'] },
  kilocode: { commands:['kilo','kilocode'], acp:['acp'] },
  kimi: { commands:['kimi'], acp:['acp'] },
  kiro: { commands:['kiro-cli-chat'], acp:['acp'] },
  mcode: { commands:['mcode'], acp:['acp'] },
  mux: { commands:['mux'], acp:['acp'] },
  octomind: { commands:['octomind'], acp:['acp','developer:general'] },
  pool: { commands:['pool'], acp:['acp'] },
  qoder: { commands:['qodercli'], acp:['--acp'] },
  qwen: { commands:['qwen'], acp:['--acp'] },
  trae: { commands:['traecli'], acp:['acp','serve'] },
  zeroclaw: { commands:['zeroclaw'], acp:['acp'] },
};
