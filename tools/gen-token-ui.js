const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { generateToken } = require('./generate-token');

function createWindow() {
    const win = new BrowserWindow({
        width: 420,
        height: 340,
        resizable: false,
        title: 'Generate Token',
        webPreferences: {
            preload: path.join(__dirname, 'gen-token-preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
        },
    });
    win.loadFile(path.join(__dirname, 'gen-token.html'));
    win.setMenu(null);
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());

ipcMain.handle('gen-token', (e, hours) => {
    try {
        const token = generateToken(hours || 24);
        const exp = JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString()).exp;
        return { token, exp };
    } catch (err) {
        return { error: err.message };
    }
});
