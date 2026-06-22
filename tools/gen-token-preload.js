const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
    generateToken: (hours) => ipcRenderer.invoke('gen-token', hours),
});
