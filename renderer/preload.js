const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
    getProfiles: () => ipcRenderer.invoke('get-profiles'),
    registerWebview: (idx, wcId) => ipcRenderer.invoke('register-webview', idx, wcId),
    unregisterWebview: (idx) => ipcRenderer.invoke('unregister-webview', idx),
    botToggleSpawn: (idx, val) => ipcRenderer.invoke('bot-toggle-spawn', idx, val),
    botToggleFish: (idx, val) => ipcRenderer.invoke('bot-toggle-fish', idx, val),
    botStop: (idx) => ipcRenderer.invoke('bot-stop', idx),
    botResume: (idx) => ipcRenderer.invoke('bot-resume', idx),
    botResumeBreak: (idx) => ipcRenderer.invoke('bot-resume-break', idx),
    botStatus: () => ipcRenderer.invoke('bot-status'),
    injectSidebar: (idx) => ipcRenderer.invoke('inject-sidebar', idx),
    expandSidebar: (idx) => ipcRenderer.invoke('expand-sidebar', idx),
    minimize: () => ipcRenderer.invoke('window-minimize'),
    maximize: () => ipcRenderer.invoke('window-maximize'),
    hide: () => ipcRenderer.invoke('window-hide'),
    getLogs: () => ipcRenderer.invoke('get-logs'),
    devtoolsView: (idx) => ipcRenderer.invoke('devtools-view', idx),
    onCaptchaAlert: (cb) => ipcRenderer.on('captcha-alert', (e, idx) => cb(idx)),
});
