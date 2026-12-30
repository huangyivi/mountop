import { spawn } from 'node:child_process';
import * as esbuild from 'esbuild';
import { createServer } from 'vite';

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
