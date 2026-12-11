import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';

const data = await mkdtemp(join(tmpdir(), 'yandex-music-95-smoke-'));
const secret = randomBytes(32).toString('hex');
const executable = process.platform === 'win32' ? 'yandex-music-api.exe' : 'yandex-music-api';
const service = spawn(resolve('build/helper', executable), [], {
  stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true,
  env: { ...process.env, Y95_DESKTOP_KEY: secret, Y95_DESKTOP_DATA: data,
    Y95_DESKTOP_PLAYER: resolve('build/player'), Y95_DESKTOP_SHELL: resolve('shell') },
});
const exited = once(service, 'exit');
const lines = createInterface({ input: service.stdout });
const controller = new AbortController();
const timer = setTimeout(() => controller.abort(), 20000);
try {
  const [line] = await Promise.race([
    once(lines, 'line', { signal: controller.signal }),
    exited.then(([code]) => { throw new Error(`Music service exited with ${code}`); }),
  ]);
  const { port } = JSON.parse(line);
  const origin = `http://127.0.0.1:${port}`;
  const path = await (await fetch(origin + '/player-path')).json();
  const player = await fetch(origin + path);
  assert.equal(player.status, 200);
  assert.match(await player.text(), /Yandex\.Music/);
  const command = origin + '/music-command';
  const body = JSON.stringify({ action: 'status' });
  assert.equal((await fetch(command, { method: 'POST', body })).status, 403);
  const response = await fetch(command, {
    method: 'POST', body, headers: { 'X-Desktop-Key': secret, 'Content-Type': 'application/json' },
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).connected, false);
  console.log('Standalone backend and player bundle verified');
} finally {
  clearTimeout(timer);
  lines.close();
  service.stdin.end();
  await exited;
  await rm(data, { recursive: true, force: true });
}
