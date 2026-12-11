const pending = new Map();
let sequence = 0;
androidBridge.onmessage = ({ data }) => {
  const { id, value, error } = JSON.parse(data);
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
  command: payload => call('command', { payload }),
  readSetting: key => call('read-setting', { key }),
  writeSetting: (key, value) => call('write-setting', { key, value }),
  onWindowState: () => {},
  getWindowState: async () => undefined,
};
