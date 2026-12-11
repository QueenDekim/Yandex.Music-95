const startup = document.getElementById('startup');
const language = navigator.language.startsWith('ru') ? 'ru' : 'en';

try {
  const response = await fetch('/player-path');
  if (!response.ok) throw new Error('Player package is unavailable');
  const path = await response.json();
  if (!/^\/store-apps\/yandex-music-95\/[0-9.]+\/index\.html$/.test(path)) throw new Error('Invalid player package');
  const key = crypto.randomUUID();
  const frame = document.createElement('iframe');
  frame.title = 'Yandex.Music ’95';
  frame.sandbox = 'allow-scripts allow-popups allow-popups-to-escape-sandbox';
  frame.src = `${path}?shell=${encodeURIComponent(location.origin)}#${key}`;
  window.addEventListener('message', function receive(event) {
    if (event.source !== frame.contentWindow || event.origin !== 'null'
      || event.data?.kind !== 'cld:connect' || event.data.key !== key || event.ports.length !== 1) return;
    window.removeEventListener('message', receive);
    const port = event.ports[0];
    port.onmessage = async ({ data }) => {
      if (data?.kind === 'cld:ready') {
        port.postMessage({ kind: 'cld:settings', language, theme: 'light', audio: { volume: 100, muted: false } });
      } else if (data?.kind === 'cld:yandex-music') {
        const result = await window.musicDesktop.command(data.payload).catch(() => ({ error: 'Music service is unavailable' }));
        port.postMessage({ kind: 'cld:yandex-music-result', id: data.id, ...result });
      } else if (data?.kind === 'cld:load-state') {
        const value = await window.musicDesktop.readSetting(data.key).catch(() => undefined);
        port.postMessage({ kind: 'cld:load-state', key: data.key, value });
      } else if (data?.kind === 'cld:save-state') {
        await window.musicDesktop.writeSetting(data.key, data.value).catch(() => {});
      }
    };
  });
  document.body.append(frame);
} catch (error) {
  startup.textContent = error.message;
}
