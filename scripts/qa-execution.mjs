import { fixture, withLocalModel } from './runtime-kit.mjs';
import { cpSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import electron from 'electron';
import assert from 'node:assert/strict';
const { root, source } = await fixture();
const out = resolve('docs/execution/phase5');
mkdirSync(out, { recursive: true });
for (const path of ['dist-web', 'dist-electron', 'scripts/execution-window.cjs'])
  cpSync(path, join(root, path.split('/').at(-1)), { recursive: true });
writeFileSync(
  join(source, 'README.md'),
  '# Summit Utils\nSmall JavaScript ESM library using node:test. Next backlog item: add a named export multiply(a,b) alongside add in math.js. Add multiply.test.js. Use top-level imports, node:test and node:assert/strict. Check positive and negative numbers. Do not change math.test.js.',
);
const snapshot = () => readdirSync(source).sort().map(name => [name,readFileSync(join(source,name),'utf8')]);
const before = snapshot();
await withLocalModel(async (config) => {
  async function launch(reopen) {
    const child = spawn(electron, [join(root, 'execution-window.cjs')], {
      stdio: 'inherit',
      env: {
        HOME: root,
        PATH: '/usr/bin:/bin:/opt/homebrew/bin',
        MT_PROOF: out,
        MT_REOPEN: reopen ? '1' : '0',
        MOUNTTOP_LOCAL_PORT: new URL(config.baseUrl).port,
      },
      timeout: 165000,
    });
    const code = await new Promise((resolve,reject) => { child.once('error',reject); child.once('exit',resolve); });
    assert.deepEqual(snapshot(), before);
    assert.equal(code, 0);
  }
  await launch(false);
  await launch(true);
});
