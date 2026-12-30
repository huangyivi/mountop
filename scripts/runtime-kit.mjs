import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export async function modules() {
  const result = await build({
    stdin: {
      contents: `export * from './server/db.ts';export * from './server/runtime/agent.ts';export * from './server/runtime/journal.ts';export * from './server/runtime/model.ts';export * from './server/runtime/tools.ts';export * from './server/runtime/workspace.ts';export * from './server/runtime/team.ts';export * from './server/runtime/local-agent.ts';export * from './server/agent-settings.ts';export * from './electron/agent-settings.ts';export * from './electron/agent-commands.ts';`,
      resolveDir: process.cwd(),
    },
    write: false,
    bundle: true,
    format: 'esm',
    platform: 'node',
  });
  return import(
    'data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64')
  );
}
export async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'mounttop-lab-'));
  const source = join(root, 'sample');
  await mkdir(source);
  await writeFile(
    join(source, 'package.json'),
    JSON.stringify({ name: 'summit-utils', type: 'module', scripts: { test: 'node --test' } }, null, 2) +
      '\n',
  );
  await writeFile(join(source, 'math.js'), 'export function add(a, b) { return a + b; }\n');
  await writeFile(
    join(source, 'math.test.js'),
    `import test from 'node:test';
import assert from 'node:assert/strict';
import { add } from './math.js';
test('addition', () => assert.equal(add(2,3),5));
`,
  );
  return { root, source };
}

// Test-only, loopback and local weights only. No gateway credentials or model-supplied executable.
export async function withLocalModel(run) {
  if (!process.env.MT_GGUF) throw Error('Set MT_GGUF to the path of a local Qwen3 GGUF');
  const port = 19000 + Math.floor(Math.random() * 10000);
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(
    '/opt/homebrew/bin/llama-server',
    [
      '--model',
      resolve(process.env.MT_GGUF),
      '--alias',
      'local-qwen3',
      '--host',
      '127.0.0.1',
      '--port',
      String(port),
      '--jinja',
      '--reasoning',
      'off',
      '--ctx-size',
      '16384',
      '--parallel',
      '2',
      '--no-webui',
      '--offline',
    ],
    {
      env: { PATH: '/usr/bin:/bin:/opt/homebrew/bin', HOME: process.env.HOME },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  const closed = new Promise((done) => child.once('close', done));
  try {
    await new Promise((done, fail) => {
      const timer = setTimeout(() => fail(Error('local startup timeout')), 90000);
      timer.unref();
      const output = (line) => {
        const text = line.toString();
        if (/listening on|server is listening|http server listening/i.test(text)) {
          clearTimeout(timer);
          done();
        }
        if (/error|listening on|model loaded/i.test(text)) console.log(text.trim().slice(0, 240));
      };
      child.stdout.on('data', output);
      child.stderr.on('data', output);
      child.on('error', fail);
      child.on('exit', (code) => fail(Error('llama-server exited ' + code)));
    });
    return await run({ baseUrl, apiKey: '', model: 'local-qwen3' });
  } finally {
    child.kill('SIGTERM');
    const force = setTimeout(() => child.kill('SIGKILL'), 5000);
    try {
      await closed;
    } finally {
      clearTimeout(force);
    }
  }
}
