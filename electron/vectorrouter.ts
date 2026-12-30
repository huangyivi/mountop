export interface RouterConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface ChatTurn {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export function readRouterConfig(env: NodeJS.ProcessEnv = process.env): RouterConfig | undefined {
  const baseUrl = env.VECTORROUTER_BASE_URL?.trim().replace(/\/$/, '');
  const apiKey = env.VECTORROUTER_API_KEY?.trim();
  const model = env.VECTORROUTER_MODEL?.trim();
  if (!baseUrl || !apiKey || !model) return undefined;
  return { baseUrl, apiKey, model };
}

export function missingRouterMessage(): string {
  return '请先配置用于招聘和文字沟通的模型网关。';
}

function usesChat(model: string): boolean {
  return model.startsWith('gpt-');
}

function endpoint(config: RouterConfig, model: string): string {
  const root = config.baseUrl.replace(/\/v1(?:\/(messages|chat\/completions))?$/, '');
  return usesChat(model) ? `${root}/v1/chat/completions` : `${root}/v1/messages`;
}

function body(config: RouterConfig, messages: ChatTurn[], stream: boolean) {
  if (usesChat(config.model)) {
    return {
      model: config.model,
      max_tokens: 2200,
      stream,
      messages: messages.length ? messages : [{ role: 'user', content: '你好' }],
    };
  }
  const system = messages
    .filter((message) => message.role === 'system')
    .map((message) => message.content)
    .join('\n\n');
  const conversation = messages
    .filter((message) => message.role !== 'system')
    .map((message) => ({ role: message.role, content: message.content }));
  return {
    model: config.model,
    max_tokens: 2200,
    stream,
    ...(system ? { system } : {}),
    messages: conversation.length ? conversation : [{ role: 'user', content: '你好' }],
  };
}

function headers(config: RouterConfig): Record<string, string> {
  return {
    'content-type': 'application/json',
    'x-api-key': config.apiKey,
    authorization: `Bearer ${config.apiKey}`,
    'anthropic-version': '2023-06-01',
  };
}

function textOf(payload: unknown): string {
  const record = payload as
    | {
        content?: Array<{ text?: string }>;
        choices?: Array<{ message?: { content?: string } }>;
      }
    | undefined;
  return (
    record?.choices?.[0]?.message?.content || record?.content?.map((block) => block.text ?? '').join('') || ''
  );
}

export async function completeText(
  config: RouterConfig,
  messages: ChatTurn[],
  _temperature: number,
  model = config.model,
): Promise<string> {
  const response = await fetch(endpoint(config, model), {
    method: 'POST',
    redirect: 'error',
    headers: headers(config),
    body: JSON.stringify(body({ ...config, model }, messages, false)),
  });
  const payload = (await response.json().catch(() => undefined)) as
    { error?: { message?: string } } | undefined;
  if (!response.ok) throw new Error(payload?.error?.message || `VectorRouter ${response.status}`);
  const text = textOf(payload);
  if (!text.trim()) throw new Error('VectorRouter 没有返回正文');
  return text;
}

export async function streamText(
  config: RouterConfig,
  messages: ChatTurn[],
  _temperature: number,
  onDelta: (text: string) => void,
  model = config.model,
): Promise<string> {
  const response = await fetch(endpoint(config, model), {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(180_000),
    headers: headers(config),
    body: JSON.stringify(body({ ...config, model }, messages, true)),
  });
  if (!response.ok || !response.body) {
    const payload = (await response.json().catch(() => undefined)) as
      { error?: { message?: string } } | undefined;
    throw new Error(payload?.error?.message || `VectorRouter ${response.status}`);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let full = '';
  let finished = false;
  try {
    while (!finished) {
      const { value, done } = await reader.read();
      buffer += done ? decoder.decode() + '\n' : decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const data = trimmed.slice(5).trim();
        if (!data) continue;
        if (data === '[DONE]') {
          finished = true;
          break;
        }
        const payload = JSON.parse(data) as {
          type?: string;
          error?: { message?: string };
          delta?: { type?: string; text?: string; stop_reason?: string };
          choices?: Array<{ delta?: { content?: string }; finish_reason?: string }>;
        };
        if (payload.type === 'error' || payload.error)
          throw new Error(payload.error?.message || '上游中断了文字回复');
        const reason = payload.choices?.[0]?.finish_reason ?? payload.delta?.stop_reason;
        if (reason && !['stop', 'end_turn', 'stop_sequence'].includes(reason))
          throw new Error(`文字回复未完成（${reason}）`);
        if (payload.type === 'message_stop' || reason) finished = true;
        const delta =
          payload.choices?.[0]?.delta?.content ??
          (payload.type === 'content_block_delta' && payload.delta?.type === 'text_delta'
            ? payload.delta.text
            : undefined);
        if (!delta) continue;
        full += delta;
        onDelta(delta);
      }
      if (done) break;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  if (!finished) throw new Error('回复连接中断，未收到结束标记');
  if (!full.trim()) throw new Error('VectorRouter 没有返回正文');
  return full;
}
