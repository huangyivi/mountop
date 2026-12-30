// A clean, disposable Electron installation. No user DB, .env, external model or desktop interaction.
import electron from 'electron';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const root = mkdtempSync(join(tmpdir(), 'mounttop-workspace-'));
const proof = resolve(process.env.MT_PROOF ?? 'design/workspace-qa');
try {
  mkdirSync(proof, { recursive: true });
  mkdirSync(join(root, 'data'));
  writeFileSync(join(root,'codex-fixture'), '#!/bin/sh\nprintf "codex-cli offline-fixture\\n"\n', {mode:0o700});
  for (const part of ['dist-web', 'dist-electron', 'scripts/workspace-window.cjs'])
    cpSync(part, join(root, part.split('/').at(-1)), { recursive: true });
  spawnSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=blue:s=64x48:r=10:d=1','-c:v','libvpx','-pix_fmt','yuv420p',join(root,'preview.webm')],{stdio:'ignore'});
  spawnSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=teal:s=64x48:r=10:d=1','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',join(root,'preview.mp4')],{stdio:'ignore'});
  for (const step of ['exercise', 'restart']) {
    const run = spawnSync(electron, [join(root, 'workspace-window.cjs')], {
      stdio: 'inherit',
      timeout: 90000,
      env: {
        ...process.env,
        MT_STEP: step,
        MT_PROOF: proof,
        MOUNTOP_DEV: '0',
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
