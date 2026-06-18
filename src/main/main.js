const { app, BrowserWindow, ipcMain, screen: electronScreen, webContents } = require('electron');
const path = require('path');
const profiles = require('../../profiles.json');

app.commandLine.appendSwitch('disable-site-isolation-trials');
const { BotInstance } = require('./bot');

const globalLogBuffer = [];

let mainWin = null;
const botMap = {}; // idx → { bot: BotInstance }

function createWindow() {
    const primary = electronScreen.getPrimaryDisplay();
    const { width, height } = primary.size;

    mainWin = new BrowserWindow({
        x: 0, y: 0, width, height,
        frame: false,
        transparent: false,
        webPreferences: {
            preload: path.join(__dirname, '..', 'renderer', 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            webviewTag: true,
        },
    });
    mainWin.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
    mainWin.webContents.openDevTools({ mode: 'detach' });
}

// ── IPC handlers ────────────────────────────────────────────────────────

ipcMain.handle('get-profiles', () => profiles);

ipcMain.handle('register-webview', (e, idx, wcId) => {
    if (botMap[idx]) {
        console.log(`[MAIN] register-webview(${idx}): already registered`);
        return;
    }
    const wc = webContents.fromId(wcId);
    if (!wc) {
        console.log(`[MAIN] register-webview(${idx}): webContents.fromId(${wcId}) returned null`);
        return;
    }
    const profile = profiles[idx];
    if (!profile) {
        console.log(`[MAIN] register-webview(${idx}): profile not found`);
        return;
    }

    console.log(`[MAIN] register-webview(${idx}): creating BotInstance for ${profile.name}`);
    const bot = new BotInstance(idx, wc, profile);
    bot.onCaptcha = () => {
        if (mainWin) {
            mainWin.show();
            mainWin.focus();
            mainWin.setAlwaysOnTop(true);
            setTimeout(() => mainWin.setAlwaysOnTop(false), 2000);
            mainWin.webContents.send('captcha-alert', idx);
        }
    };
    bot.log = (...args) => {
        const msg = `[${bot.ts()}] [${bot.profile.name}] ${args.join(' ')}`;
        console.log(msg);
        globalLogBuffer.push(msg);
        if (globalLogBuffer.length > 500) globalLogBuffer.splice(0, globalLogBuffer.length - 500);
        try { bot._logStream.write(clean + '\n'); } catch {}
    };
    globalLogBuffer.push(`[${bot.ts()}] [${profile.name}] Registered webview`);

    let sidebarInjected = false;
    const tryInject = () => {
        if (sidebarInjected) return;
        const url = wc.getURL();
        if (url.includes('discord.com') || url.includes('discordapp.com')) {
            sidebarInjected = true;
            setTimeout(() => bot.injectSidebarCollapse(), 5000);
        }
    };
    wc.on('did-stop-loading', tryInject);
    setTimeout(tryInject, 10000);

    botMap[idx] = { bot };
});

ipcMain.handle('unregister-webview', (e, idx) => {
    const entry = botMap[idx];
    if (!entry) return;
    entry.bot.stop();
    entry.bot.state.browserClosed = true;
    delete botMap[idx];
});

ipcMain.handle('bot-toggle-spawn', (e, idx, val) => {
    const entry = botMap[idx];
    if (entry) entry.bot.toggleSpawn(val);
});

ipcMain.handle('bot-toggle-fish', (e, idx, val) => {
    const entry = botMap[idx];
    if (entry) entry.bot.toggleFish(val);
});

ipcMain.handle('bot-stop', (e, idx) => {
    const entry = botMap[idx];
    if (entry) entry.bot.stop();
});

ipcMain.handle('bot-status', () => {
    return profiles.map((p, i) => {
        const entry = botMap[i];
        const base = { hasView: !!entry, name: p.name };
        if (entry) return { ...entry.bot.getStatus(), ...base };
        return { ...base, autoSpawn: false, autoFish: false, running: false, elapsed: 0, spawns: 0, fish: 0, caught: 0 };
    });
});

ipcMain.handle('bot-resume', (e, idx) => {
    const entry = botMap[idx];
    if (entry && entry.bot.savedState) {
        entry.bot.state.autoSpawn = entry.bot.savedState.autoSpawn;
        entry.bot.state.autoFish = entry.bot.savedState.autoFish;
        entry.bot.savedState = null;
        entry.bot.log('✅ Captcha solved, resuming...');
        if (entry.bot.state.autoSpawn || entry.bot.state.autoFish) entry.bot.startBot();
    }
});

ipcMain.handle('bot-resume-break', (e, idx) => {
    const entry = botMap[idx];
    if (entry) entry.bot.resumeFromBreak();
});

ipcMain.handle('inject-sidebar', (e, idx) => {
    const entry = botMap[idx];
    if (entry) entry.bot.injectSidebarCollapse();
});

ipcMain.handle('get-logs', () => globalLogBuffer);

ipcMain.handle('window-minimize', () => { if (mainWin) mainWin.minimize(); });
ipcMain.handle('window-maximize', () => {
    if (mainWin) mainWin.isMaximized() ? mainWin.unmaximize() : mainWin.maximize();
});
ipcMain.handle('window-hide', () => { if (mainWin) mainWin.hide(); });
ipcMain.handle('window-show', () => { if (mainWin) { mainWin.show(); mainWin.focus(); } });

ipcMain.handle('devtools-view', (e, idx) => {
    const entry = botMap[idx];
    if (entry) entry.bot.wc.openDevTools({ mode: 'detach' });
});

let tray = null;

function createTray() {
    const { Tray, Menu, nativeImage } = require('electron');
    try {
        const size = 16;
        const buf = Buffer.alloc(size * size * 4);
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const i = (y * size + x) * 4;
                buf[i] = 0xe9; buf[i + 1] = 0x45; buf[i + 2] = 0x60; buf[i + 3] = 255;
            }
        }
        const icon = nativeImage.createFromBuffer(buf, { width: size, height: size });
        tray = new Tray(icon);
        tray.setToolTip('Bot Control');
        const ctx = Menu.buildFromTemplate([
            { label: 'Hiện cửa sổ', click: () => { if (mainWin) { mainWin.show(); mainWin.focus(); } } },
            { type: 'separator' },
            { label: 'Thoát', click: () => app.quit() },
        ]);
        tray.setContextMenu(ctx);
        tray.on('double-click', () => { if (mainWin) { mainWin.show(); mainWin.focus(); } });
    } catch {}
}

let lockMonitor = null;

function startLockMonitor() {
    const { spawn } = require('child_process');
    let lastLockTime = 0, lastUnlockTime = 0;
    const DEBOUNCE_MS = 3000;
    const script = `
Add-Type @'
    using System; using System.Runtime.InteropServices;
    public class LockCheck {
        [DllImport("user32.dll")] public static extern IntPtr OpenInputDesktop(uint f,bool i,uint a);
        [DllImport("user32.dll")] public static extern bool CloseDesktop(IntPtr h);
        public static bool IsLocked() {
            IntPtr d = OpenInputDesktop(0,false,0x0100);
            if(d==IntPtr.Zero) return true;
            CloseDesktop(d); return false;
        }
    }
'@
$p=$false; while(1){$c=[LockCheck]::IsLocked(); if($c-ne$p){if($c){'LOCK'}else{'UNLOCK'}} $p=$c; Start-Sleep 1}
    `.trim();
    lockMonitor = spawn('powershell', ['-NoProfile', '-Command', script], { stdio: 'pipe' });
    lockMonitor.stdout.on('data', (data) => {
        const lines = data.toString().split('\n').filter(Boolean);
        for (const line of lines) {
            const t = line.trim();
            const now = Date.now();
            if (t === 'LOCK' && now - lastLockTime > DEBOUNCE_MS) {
                lastLockTime = now;
                console.log('[LOCK] 🚨 Màn hình bị khóa, tắt auto modes...');
                for (const key of Object.keys(botMap)) {
                    botMap[key].bot.handleScreenLock();
                }
            } else if (t === 'UNLOCK' && now - lastUnlockTime > DEBOUNCE_MS) {
                lastUnlockTime = now;
                console.log('[LOCK] 🔓 Màn hình đã mở khóa!');
                try {
                    const { execSync } = require('child_process');
                    execSync(`
                        Add-Type -AssemblyName System.Windows.Forms;
                        [System.Windows.Forms.MessageBox]::Show(
                            "Man hinh da mo khoa! Click OK de restore auto modes.",
                            "🔓 Unlocked",
                            [System.Windows.Forms.MessageBoxButtons]::OK,
                            [System.Windows.Forms.MessageBoxIcon]::Information,
                            [System.Windows.Forms.MessageBoxDefaultButton]::Button1,
                            [System.Windows.Forms.MessageBoxOptions]::DefaultDesktopOnly
                        );
                    `, { shell: 'powershell', timeout: 0 });
                    for (const key of Object.keys(botMap)) {
                        botMap[key].bot.handleScreenUnlock();
                    }
                } catch {}
            }
        }
    });
    lockMonitor.on('exit', (code) => {
        if (code !== 0 && lockMonitor) {
            console.log(`[LOCK] Monitor chết (code ${code}), restart...`);
            lockMonitor = null;
            startLockMonitor();
        }
    });
}

app.whenReady().then(() => {
    createWindow();
    createTray();
    startLockMonitor();
});
app.on('window-all-closed', () => {
    app.quit();
});
