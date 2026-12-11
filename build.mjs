import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const windows = process.platform === 'win32';
const workspacePython = resolve(windows ? '.venv/Scripts/python.exe' : '.venv/bin/python');
const python = process.env.Y95_PYTHON || (existsSync(workspacePython) ? workspacePython : windows ? 'python' : 'python3');

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const manifest = JSON.parse(readFileSync('player/manifest.json', 'utf8'));
if (version !== manifest.version) throw new Error('Sync the desktop version from the CLD/OS web app manifest');

for (const filename of ['manifest.json', 'icon.png']) copyFileSync(`player/${filename}`, `build/player/${filename}`);
const result = spawnSync(python, ['-m', 'PyInstaller', '--noconfirm', '--onefile', '--name', 'yandex-music-api',
  '--paths', 'server', '--distpath', 'build/helper', '--workpath', 'build/pyinstaller', '--specpath', 'build', 'backend.py'],
{ stdio: 'inherit' });
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
