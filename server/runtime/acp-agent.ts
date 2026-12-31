import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { AcpRuntimeHandle, AcpRuntimeTurn, AcpSessionRecord } from 'acpx/runtime';
import { publicText } from './workspace.js';
import { ProcessCustody,ProcessUnconfirmed } from './process-custody.js';

type AcpRun = {
  argv: string[];
  directory: string;
  env: NodeJS.ProcessEnv;
  model: string;
  mode: 'text' | 'read' | 'full';
  event?: (type: string, payload: unknown) => void;
  images?:{path:string;mime:string}[];
};

export function loadAcpRuntime() {
  const requireLocal = createRequire(typeof __filename === 'string' ? __filename : join(process.cwd(), 'package.json'));
  return import(pathToFileURL(requireLocal.resolve('acpx/runtime')).href) as Promise<typeof import('acpx/runtime')>;
}

export async function runAcp(prompt: string, signal: AbortSignal, input: AcpRun) {
  signal.throwIfAborted();
  const { createAcpRuntime } = await loadAcpRuntime();
  signal.throwIfAborted();
  const records = new Map<string, AcpSessionRecord>();
  const full = input.mode === 'full';
  const custody=new ProcessCustody();
  let cleanup:Promise<void>|undefined;
  const stop=()=>cleanup??=custody.drain();
  let argv = input.argv;
  // The ACP host permission policy does not constrain direct I/O by the agent process.
  if (input.mode === 'read' && process.platform === 'darwin') {
    argv = ['/usr/bin/sandbox-exec', '-p', `(version 1)(allow default)(deny file-write* (subpath ${JSON.stringify(input.directory)}))`, ...argv];
  }
  const runtime = createAcpRuntime({
    cwd:input.directory,
    agentProcessEnv:Object.fromEntries(Object.entries(input.env).filter((pair):pair is [string,string]=>typeof pair[1]==='string')),
    agentRegistry:{list:()=>['local'],resolve:()=>argv},
    sessionStore:{load:async id=>records.get(id),save:async record=>{records.set(record.acpxRecordId,record);}},
    permissionMode:full?'approve-all':input.mode==='read'?'approve-reads':'deny-all',
    nonInteractivePermissions:'deny', fs:full, terminal:full, timeoutMs:15000,
    processLifecycle:{onBeforeSpawn:()=>signal.throwIfAborted(),onSpawned:({pid})=>custody.own(pid,false),onExit:({pid})=>custody.exited(pid)},
  });
  let handle: AcpRuntimeHandle | undefined;
  let turn: AcpRuntimeTurn | undefined;
  const abort = () => { if (turn) { void turn.cancel({reason:'MountTop cancellation'}).catch(()=>{}); void stop().catch(()=>{}); } };
  signal.addEventListener('abort',abort,{once:true});
  try {
    handle = await runtime.ensureSession({sessionKey:randomUUID(),agent:'local',mode:'oneshot',cwd:input.directory,
      sessionOptions:{...(input.model ? {model:input.model} : {}), ...(input.mode==='text' ? {allowedTools:[]} : {})},
    });
    signal.throwIfAborted();
    const attachments=await Promise.all((input.images??[]).map(async file=>({mediaType:file.mime,data:(await readFile(file.path)).toString('base64')})));
    turn = runtime.startTurn({handle,text:prompt,mode:'prompt',requestId:randomUUID(),signal,timeoutMs:360000,attachments});
    let text = '';
    let usage: {input:number;output:number} | undefined;
    for await (const event of turn.events) {
      if (event.type==='text_delta' && event.stream!=='thought') {
        text += event.text;
        if (text.length>512000) { await turn.cancel({reason:'MountTop output limit'}); throw Error('ACP 结果超过长度限制'); }
      }
      if (event.type==='status' && event.tag==='usage_update') {
        const {inputTokens,outputTokens}=event.breakdown ?? {};
        if (typeof inputTokens==='number' && typeof outputTokens==='number') usage={input:inputTokens,output:outputTokens};
      }
      if (event.type==='tool_call') {
        if (input.mode==='text') { await turn.cancel({reason:'Tools unavailable in text mode'}); throw Error('ACP Agent 尝试使用未授权工具'); }
        const phase = event.status==='completed' ? 'completed' : event.status==='failed' ? 'failed' : 'started';
        input.event?.(`agent.tool.${phase}`,{id:event.toolCallId,name:publicText(event.title??'acp.tool',250),access:full?'write':'read',
          path:publicText(event.locations?.[0]?.path??'',500),output:publicText(JSON.stringify(event.rawOutput??event.content??''),8000),
        });
      }
    }
    const result = await turn.result;
    signal.throwIfAborted();
    if (result.status!=='completed' || result.stopReason!=='end_turn' || (input.mode==='text'&&!text.trim())) throw Error('ACP Agent 未完成回复');
    return {text,usage};
  } finally {
    signal.removeEventListener('abort',abort);
    try {
      await stop();
      // These are in-memory one-shot sessions; no backend session/close support is required.
      await runtime.shutdown();
    }catch(error){throw new ProcessUnconfirmed({cause:error});}
  }
}
