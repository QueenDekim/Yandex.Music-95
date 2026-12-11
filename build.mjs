import { copyFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const windows = process.platform === 'win32';
const workspacePython = resolve(windows ? '.venv/Scripts/python.exe' : '.venv/bin/python');
const python = process.env.Y95_PYTHON || (existsSync(workspacePython) ? workspacePython : windows ? 'python' : 'python3');

for (const filename of ['manifest.json', 'icon.png']) copyFileSync(`player/${filename}`, `build/player/${filename}`);
const result = spawnSync(python, ['-m', 'PyInstaller', '--noconfirm', '--onefile', '--name', 'yandex-music-api',
  '--paths', 'server', '--distpath', 'build/helper', '--workpath', 'build/pyinstaller', '--specpath', 'build', 'backend.py'],
{ stdio: 'inherit' });
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
