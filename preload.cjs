const { contextBridge, ipcRenderer } = require('electron');

if (process.isMainFrame) {
  contextBridge.exposeInMainWorld('musicDesktop', {
    command: payload => ipcRenderer.invoke('music:command', payload),
    readSetting: key => ipcRenderer.invoke('music:read-setting', key),
    writeSetting: (key, value) => ipcRenderer.invoke('music:write-setting', key, value),
    getWindowState: () => ipcRenderer.invoke('window:state'),
    onWindowState: callback => {
      ipcRenderer.on('window:state', (_event, state) => callback(state));
    },
    windowAction: action => ipcRenderer.send('window:action', action),
  });
}
