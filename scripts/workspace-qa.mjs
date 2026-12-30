// A clean, disposable Electron installation. No user DB, .env, external model or desktop interaction.
import electron from 'electron';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, cpSync, mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const root = mkdtempSync(join(tmpdir(), 'mounttop-workspace-'));
const proof = resolve('design/workspace-qa');
try {
  mkdirSync(proof, { recursive: true });
  mkdirSync(join(root, 'data'));
  for (const part of ['dist-web', 'dist-electron', 'scripts/workspace-window.cjs'])
    cpSync(part, join(root, part.split('/').at(-1)), { recursive: true });
  for (const step of ['exercise', 'restart']) {
    const run = spawnSync(electron, [join(root, 'workspace-window.cjs')], {
      stdio: 'inherit',
      timeout: 90000,
      env: {
        ...process.env,
        MT_STEP: step,
        MT_PROOF: proof,
        MOUNTOP_DEV: '0',
        VECTORROUTER_BASE_URL: 'https://fixture.invalid',
        VECTORROUTER_API_KEY: 'fixture-only',
        VECTORROUTER_MODEL: 'fixture',
        VECTORROUTER_OWNER_MODEL: 'gpt-fixture',
        VECTORROUTER_WORKER_MODEL: 'claude-fixture',
      },
    });
    if (run.status !== 0) throw new Error(`${step}: ${run.error ?? run.status}`);
  }
  if (process.env.MT_RECORD === '1') {
    const movie = spawnSync(
      'ffmpeg',
      [
        '-loglevel',
        'error',
        '-y',
        '-framerate',
        '10',
        '-i',
        join(root, 'walk-%04d.png'),
        '-vf',
        'scale=960:-2',
        '-codec:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        join(proof, 'walk.mp4'),
      ],
      { stdio: 'inherit' },
    );
    if (movie.status !== 0) throw new Error('Could not encode recording');
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
