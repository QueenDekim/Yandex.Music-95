import { readFileSync, writeFileSync } from 'node:fs';

const source = process.argv[2];
if (!source) throw new Error('Provide the path to the CLD/OS Yandex.Music 95 manifest');

const read = path => JSON.parse(readFileSync(path, 'utf8'));
const web = read(source);
const paths = ['package.json', 'package-lock.json', 'player/manifest.json'];
const [desktop, lock, player] = paths.map(read);
if (web.id !== player.id || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(web.version)) {
  throw new Error('Expected the Yandex.Music 95 web app manifest with a stable version');
}

desktop.version = lock.version = lock.packages[''].version = player.version = web.version;
for (const [index, document] of [desktop, lock, player].entries()) {
  writeFileSync(paths[index], JSON.stringify(document, null, 2) + '\n');
}
console.log(`Synchronized desktop and web app version ${web.version}`);
