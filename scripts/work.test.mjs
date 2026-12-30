import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const { outputFiles } = await build({
  stdin: {
    contents: `export * from './electron/vectorrouter.ts';export * from './server/assign.ts'`,
    resolveDir: process.cwd(),
  },
  write: false,
  platform: 'node',
  bundle: true,
  format: 'esm',
});
const { streamText, ownerProse, parseAssignments } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`
);
test('Owner 正文中的链接不会吞掉派工，内部 JSON 不进入正式汇报', () => {
  const text = '请先看[方案](draft)\n优先确认范围。';
  const reply = text + '\n```json\n[\n{"employeeId":"e1","task":"列出边界"}\n]\n```';
  assert.deepEqual(parseAssignments(reply, [{ id: 'e1' }]), {
    spoken: text,
    assignments: [{ employeeId: 'e1', task: '列出边界' }],
  });
  for (let n = text.length; n <= reply.length; n++) assert.equal(ownerProse(reply.slice(0, n)), text);
  assert.throws(() => parseAssignments(reply, []), /派工/);
  assert.throws(() => parseAssignments('交代\n[{"employeeId":"e1"', []), /不完整/);
});
test('流式分片、末尾无换行、截断与中途错误', async (t) => {
  const start = 'data: {"choices":[{"delta":{"content":"高峰"}}]}\r\n\r\n';
  const run = async (suffix) => {
    const data = new TextEncoder().encode(start + suffix);
    const lines = [];
    t.mock.method(
      global,
      'fetch',
      async () =>
        new Response(
          new ReadableStream({
            start(c) {
              for (const byte of data) c.enqueue(Uint8Array.of(byte));
              c.close();
            },
          }),
        ),
    );
    try {
      return await streamText(
        { baseUrl: 'https://fixture.invalid/v1', model: 'gpt-test', apiKey: 'fixture' },
        [],
        0,
        (text) => lines.push(text),
      );
    } finally {
      t.mock.restoreAll();
      assert.deepEqual(lines, ['高峰']);
    }
  };
  assert.equal(await run('data: [DONE]'), '高峰');
  await assert.rejects(run(''), /中断/);
  await assert.rejects(run('data: {"type":"error","error":{"message":"中途失败"}}'), /中途失败/);
  await assert.rejects(run('data: {"choices":[{"finish_reason":"length"}]}'), /未完成/);
});
