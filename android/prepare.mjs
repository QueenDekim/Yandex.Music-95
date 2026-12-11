import { copyFileSync, cpSync, mkdirSync, readFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync('player/manifest.json', 'utf8'));
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
if (version !== manifest.version) throw new Error('Sync the Android version from the CLD/OS web app manifest');
const assets = 'android/app/build/mobile-assets/music';
const python = 'android/app/build/mobile-python';
const icon = 'android/app/build/mobile-res/drawable-nodpi';
mkdirSync(assets, { recursive: true });
mkdirSync(python, { recursive: true });
mkdirSync(icon, { recursive: true });
cpSync('build/player', assets + '/player', { recursive: true });
cpSync('shell', assets + '/shell', { recursive: true });
for (const file of ['backend.py', 'android/runtime.py', 'server/yandex_music_service.py',
  'server/yandex_device_login.py', 'server/yandex_originals.py']) {
  copyFileSync(file, python + '/' + file.split('/').at(-1));
}
copyFileSync('player/manifest.json', assets + '/player/manifest.json');
copyFileSync('player/icon.png', assets + '/player/icon.png');
copyFileSync('player/installer-icon.png', icon + '/yandex_icon.png');
