const startup = document.getElementById('startup');
const player = document.getElementById('player');
const language = navigator.language.startsWith('ru') ? 'ru' : 'en';
const desktop = window.musicDesktop;
const systemColors = matchMedia('(prefers-color-scheme: dark)');
let themeChoice = 'system';
let nativeDark;
let sendSettings = () => {};
const controls = document.querySelectorAll('[data-window-action]');
const maximize = document.querySelector('[data-window-action="maximize"]');
const labels = language === 'ru'
  ? { minimize: 'Свернуть', maximize: 'Развернуть', restore: 'Восстановить', close: 'Закрыть' }
  : { minimize: 'Minimize', maximize: 'Maximize', restore: 'Restore', close: 'Close' };

function labelButton(button, key) {
  button.title = labels[key];
  button.setAttribute('aria-label', labels[key]);
}

for (const button of controls) {
  const action = button.dataset.windowAction;
  labelButton(button, action);
  button.addEventListener('click', () => desktop.windowAction(action));
}

function updateWindowState(state) {
  if (!state) return;
  document.body.classList.toggle('maximized', state.maximized);
  document.body.classList.toggle('inactive', !state.focused);
  labelButton(maximize, state.maximized ? 'restore' : 'maximize');
  if (nativeDark !== state.dark) {
    nativeDark = state.dark;
    updateTheme();
    sendSettings();
  }
}

const hostTheme = () => (nativeDark ?? systemColors.matches) ? 'dark' : 'light';
function updateTheme(choice = themeChoice) {
  themeChoice = choice === 'light' || choice === 'dark' ? choice : 'system';
  document.documentElement.dataset.theme = themeChoice === 'system' ? hostTheme() : themeChoice;
}

document.documentElement.lang = language;
desktop.onWindowState(updateWindowState);
void desktop.getWindowState().then(updateWindowState);
updateTheme();
systemColors.addEventListener('change', () => updateTheme());
void desktop.readSetting('ym-theme').then(updateTheme).catch(() => {});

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
    sendSettings = () => port.postMessage({
      kind: 'cld:settings', language, theme: hostTheme(), audio: { volume: 100, muted: false },
      deviceClipboard: typeof desktop.copyDeviceCode === 'function',
    });
    systemColors.addEventListener('change', () => { if (nativeDark === undefined) sendSettings(); });
    desktop.onMediaAction?.((action, time) => port.postMessage({ kind: 'cld:media-action', action, time }));
    port.onmessage = async ({ data }) => {
      if (data?.kind === 'cld:ready') {
        sendSettings();
      } else if (data?.kind === 'cld:yandex-music') {
        const result = await (data.payload?.action === 'save-download'
          ? saveDownload(data.payload) : desktop.command(data.payload).catch(() => ({ error: 'Music service is unavailable' })))
          .catch(() => ({ error: language === 'ru' ? 'Не удалось сохранить трек' : 'Could not save the track' }));
        port.postMessage({ kind: 'cld:yandex-music-result', id: data.id, ...result });
      } else if (data?.kind === 'cld:load-state') {
        const value = await window.musicDesktop.readSetting(data.key).catch(() => undefined);
        port.postMessage({ kind: 'cld:load-state', key: data.key, value });
      } else if (data?.kind === 'cld:save-state') {
        await window.musicDesktop.writeSetting(data.key, data.value).catch(() => {});
        if (data.key === 'ym-theme') updateTheme(data.value);
      } else if (data?.kind === 'cld:media-state') {
        desktop.updateMedia?.(data.media);
      } else if (data?.kind === 'cld:copy-device-code' && desktop.copyDeviceCode
        && typeof data.id === 'string' && typeof data.code === 'string' && /^[A-Za-z0-9-]{1,24}$/.test(data.code)) {
        const copied = await desktop.copyDeviceCode(data.code).catch(() => false);
        port.postMessage({ kind: 'cld:device-clipboard-result', id: data.id, copied });
      }
    };
  });
  player.append(frame);
} catch (error) {
  startup.textContent = error.message;
}

async function saveDownload({ path, name }) {
  if (typeof path !== 'string' || !/^\/api\/store\/yandex-music\/audio\/[A-Za-z0-9_-]{32}$/.test(path)
    || typeof name !== 'string' || !/^[^<>:"/\\|?*\p{Cc}]{1,100}\.mp3$/u.test(name)) {
    throw new Error('Invalid track download');
  }
  if (desktop.saveDownload) await desktop.saveDownload(path, name);
  else {
    const link = document.createElement('a');
    link.href = path;
    link.download = name;
    link.click();
  }
  return { value: true };
}
