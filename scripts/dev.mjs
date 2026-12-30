import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import * as esbuild from 'esbuild';
import { createServer } from 'vite';

if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (!process.env[key]) process.env[key] = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
  }
}

const shared = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  external: ['electron'],
  sourcemap: true,
  logLevel: 'silent'
};

await esbuild.build({ ...shared, entryPoints: ['electron/preload.ts'], outfile: 'dist-electron/preload.cjs' });
await esbuild.build({ ...shared, entryPoints: ['electron/main.ts'], outfile: 'dist-electron/main.cjs' });

const vite = await createServer({ server: { host: '127.0.0.1', port: 5179, strictPort: true } });
await vite.listen();

const child = spawn('pnpm', ['exec', 'electron', 'dist-electron/main.cjs'], {
  stdio: 'inherit',
  env: { ...process.env, MOUNTOP_DEV: '1' }
});

const shutdown = () => {
  child.kill();
  vite.close();
};
child.on('exit', () => {
  vite.close().finally(() => process.exit(0));
});
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
