const pending = new Map();
let sequence = 0;
let onMediaAction;
androidBridge.onmessage = ({ data }) => {
  const { id, value, error, event, action, time } = JSON.parse(data);
  if (event === 'media-action') { onMediaAction?.(action, time); return; }
  const callback = pending.get(id);
  if (!callback) return;
  pending.delete(id);
  clearTimeout(callback.timer);
  if (error) callback.reject(new Error(error));
  else callback.resolve(value);
};

function call(action, data) {
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error('Music service timed out'));
    }, 26000);
    pending.set(id, { resolve, reject, timer });
    androidBridge.postMessage(JSON.stringify({ id, action, ...data }));
  });
}

window.musicDesktop = {
  async command(payload) {
    try { return { value: await call('command', { payload }) }; }
    catch (error) { return { error: error.message }; }
  },
  readSetting: key => call('read-setting', { key }),
  writeSetting: (key, value) => call('write-setting', { key, value }),
  onWindowState: () => {},
  getWindowState: async () => undefined,
  updateMedia: media => androidBridge.postMessage(JSON.stringify({ action: 'media-state', media })),
  onMediaAction: callback => { onMediaAction = callback; },
  copyDeviceCode: code => call('copy-device-code', { code }),
  saveDownload: (path, name) => call('save-download', { path, name }),
};
