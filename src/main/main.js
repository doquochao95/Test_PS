const { app, BrowserWindow, ipcMain, screen: electronScreen, webContents } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { getIcon } = require('./icon');
const { validateToken, isDev } = require('./token');

const PROFILES_FILE = isDev() ? 'profiles.Development.json' : 'profiles.json';
let PROFILES_PATH;
if (isDev()) {
    PROFILES_PATH = path.join(__dirname, '..', '..', PROFILES_FILE);
} else {
    PROFILES_PATH = path.join(process.resourcesPath, 'app.asar.unpacked', 'profiles.json');
}
let profiles = JSON.parse(fs.readFileSync(PROFILES_PATH, 'utf8'));
for (const p of profiles) {
    p.guid = genId();
}

const guidToIdx = new Map();
function rebuildGuidToIdx() {
    guidToIdx.clear();
    profiles.forEach((p, i) => guidToIdx.set(p.guid, i));
}
rebuildGuidToIdx();

function genId() {
    return crypto.randomBytes(4).toString('hex');
}

function saveProfiles() {
    const clean = profiles.map(p => ({ id: p.id, name: p.name, discordUserId: p.discordUserId }));
    fs.writeFileSync(PROFILES_PATH, JSON.stringify(clean, null, 4), 'utf8');
}

app.commandLine.appendSwitch('disable-site-isolation-trials');
const { BotInstance } = require('./bot');

const globalLogBuffer = [];

let mainWin = null;
let loginWin = null;
const botMap = {}; // idx → { bot: BotInstance }

function createMainWindow() {
    mainWin = new BrowserWindow({
        frame: false,
        transparent: false,
        icon: getIcon(32),
        webPreferences: {
            preload: path.join(__dirname, '..', 'renderer', 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            webviewTag: true,
        },
    });
    mainWin.maximize();
    mainWin.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

    mainWin.on('maximize', () => mainWin.webContents.send('maximize-change', true));
    mainWin.on('unmaximize', () => mainWin.webContents.send('maximize-change', false));
    mainWin.webContents.on('did-finish-load', () => {
        mainWin.webContents.send('maximize-change', mainWin.isMaximized());
    });
}

function showLoginWindow() {
    loginWin = new BrowserWindow({
        width: 480,
        height: 340,
        resizable: false,
        frame: true,
        title: 'Xác thực',
        webPreferences: {
            preload: path.join(__dirname, '..', 'renderer', 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
        },
    });
    loginWin.loadFile(path.join(__dirname, '..', 'renderer', 'login.html'));
    loginWin.setMenu(null);
    loginWin.on('closed', () => {
        loginWin = null;
        if (!mainWin) app.quit();
    });
}

// ── IPC handlers ────────────────────────────────────────────────────────

ipcMain.handle('get-profiles', () => profiles);

ipcMain.handle('add-profile', (e, profile) => {
    const maxId = profiles.reduce((m, p) => Math.max(m, p.id || 0), 0);
    const newProfile = { guid: genId(), id: maxId + 1, name: profile.name, discordUserId: profile.discordUserId };
    profiles.push(newProfile);
    saveProfiles();
    rebuildGuidToIdx();
    return profiles;
});

ipcMain.handle('update-profile', (e, idx, profile) => {
    if (profiles[idx]) {
        profiles[idx].name = profile.name;
        profiles[idx].discordUserId = profile.discordUserId;
        if (!profiles[idx].guid) profiles[idx].guid = genId();
        saveProfiles();
        rebuildGuidToIdx();
    }
    return profiles;
});

ipcMain.handle('delete-profile', (e, idx) => {
    if (idx >= 0 && idx < profiles.length) {
        if (botMap[idx]) {
            botMap[idx].bot.stop();
            botMap[idx].bot.state.browserClosed = true;
            delete botMap[idx];
        }
        profiles.splice(idx, 1);
        saveProfiles();
    }
    return profiles;
});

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
    const bot = new BotInstance(wc, profile);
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

    bot.startSidebarCheck();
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

ipcMain.handle('bot-command', (e, idx, cmd) => {
    const entry = botMap[idx];
    if (entry && entry.bot) return entry.bot.enqueueCommand(cmd);
    return 'ignored';
});

ipcMain.handle('bot-toggle-shop-buy', (e, idx, ballId, qty) => {
    const entry = botMap[idx];
    if (entry && entry.bot) return entry.bot.toggleShopBuy(ballId, qty);
    return 'ignored';
});

ipcMain.handle('bot-stop', (e, idx) => {
    const entry = botMap[idx];
    if (entry) entry.bot.stop();
});

ipcMain.handle('bot-pause-all', () => {
    for (const key of Object.keys(botMap)) {
        botMap[key].bot.handlePause();
    }
});

ipcMain.handle('bot-resume-all', () => {
    for (const key of Object.keys(botMap)) {
        if (botMap[key]) botMap[key].bot.handleResume();
    }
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

ipcMain.handle('bot-wake', (e, idx) => {
    const entry = botMap[idx];
    if (entry) entry.bot.wake();
});

ipcMain.handle('bot-break', (e, idx) => {
    const entry = botMap[idx];
    if (entry) entry.bot.break();
});

ipcMain.handle('inject-sidebar', (e, idx) => {
    const entry = botMap[idx];
    if (entry) entry.bot.injectSidebarCollapse();
});

ipcMain.handle('log-message', (e, profileName, message) => {
    const ts = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const msg = `[${ts}] [${profileName}] ${message}`;
    console.log(msg);
    globalLogBuffer.push(msg);
    if (globalLogBuffer.length > 500) globalLogBuffer.splice(0, globalLogBuffer.length - 500);
});

ipcMain.handle('get-logs', () => globalLogBuffer);

ipcMain.handle('window-minimize', () => { if (mainWin) mainWin.minimize(); });
ipcMain.handle('window-maximize', () => {
    if (mainWin) mainWin.isMaximized() ? mainWin.unmaximize() : mainWin.maximize();
});
ipcMain.handle('window-hide', () => { if (mainWin) mainWin.hide(); });
ipcMain.handle('window-show', () => { if (mainWin) { mainWin.show(); mainWin.focus(); } });

ipcMain.handle('get-lock-screen', () => lockScreenEnabled);
ipcMain.handle('set-lock-screen', (e, val) => {
    lockScreenEnabled = !!val;
    settingsOverrides.lockScreenEnabled = lockScreenEnabled;
    saveSettingsFile();
    if (!lockScreenEnabled && lockMonitor) {
        lockMonitor.kill();
        lockMonitor = null;
        screenLocked = false;
    } else if (lockScreenEnabled && !lockMonitor) {
        startLockMonitor();
    }
    return lockScreenEnabled;
});

ipcMain.handle('devtools-view', (e, idx) => {
    const entry = botMap[idx];
    if (entry) entry.bot.wc.openDevTools({ mode: 'detach' });
});

// ── Settings ────────────────────────────────────────────────────────────

const SETTING_KEYS = [
    'webhookUrl', 'telegramBotToken', 'telegramChatId',
        'discordNotify', 'telegramNotify',
    'spawnCooldown', 'fishCooldown',
    'typoChance', 'skipCycleChance', 'naturalPauseChance',
    'naturalPauseMin', 'naturalPauseMax',
    'cooldownVarianceMin', 'cooldownVarianceMax',
    'autoBreak',
    'sessionBreakMin', 'sessionBreakMax',
    'sessionBreakDurationMin', 'sessionBreakDurationMax',
    'humanTypeMean', 'humanTypeStd', 'humanTypeMin', 'humanTypeMax',
    'humanMoveStepsMin', 'humanMoveStepsMax',
    'captchaBanWaitMs', 'staleCaptchaSkipMs',
];

let lockScreenEnabled = true;
let settingsOverrides = {};
const SETTINGS_FILE = isDev()
    ? path.join(__dirname, '..', '..', 'settings.Development.json')
    : path.join(process.resourcesPath, 'app.asar.unpacked', 'settings.json');

function loadSettings() {
    try {
        if (fs.existsSync(SETTINGS_FILE)) {
            settingsOverrides = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
        }
    } catch (e) { console.error('[SETTINGS] Lỗi load:', e.message); }
    const defaults = {
        // Discord / Telegram
        webhookUrl: '', telegramBotToken: '', telegramChatId: '',
        discordNotify: true, telegramNotify: true,
        autoBreak: true,
        lockScreenEnabled: true,
        spawnCooldown: 10000,   // Thời gian chờ spawn (ms)
        fishCooldown: 25000,    // Thời gian chờ fish (ms)
        typoChance: 0.04,       // Xác suất gõ sai
        skipCycleChance: 0.12,  // Xác suất bỏ qua 1 chu kỳ
        naturalPauseChance: 0.25, // Xác suất tạm dừng tự nhiên
        naturalPauseMin: 2000,  // Pause min (ms)
        naturalPauseMax: 10000, // Pause max (ms)
        cooldownVarianceMin: 0.5,  // Hệ số biến động cooldown min
        cooldownVarianceMax: 2.5,  // Hệ số biến động cooldown max
        sessionBreakMin: 600000,    // Thời gian chạy min trước khi nghỉ (ms)
        sessionBreakMax: 1800000,   // Thời gian chạy max trước khi nghỉ (ms)
        sessionBreakDurationMin: 120000, // Thời gian nghỉ min (ms)
        sessionBreakDurationMax: 600000, // Thời gian nghỉ max (ms)
        humanTypeMean: 350,     // Tốc độ gõ trung bình (ms)
        humanTypeStd: 120,      // Độ lệch chuẩn tốc độ gõ (ms)
        humanTypeMin: 150,      // Tốc độ gõ tối thiểu (ms)
        humanTypeMax: 700,      // Tốc độ gõ tối đa (ms)
        humanMoveStepsMin: 10,  // Số bước di chuột min khi click
        humanMoveStepsMax: 25,  // Số bước di chuột max khi click
        captchaBanWaitMs: 900000,  // Thời gian chờ khi bị ban captcha (ms)
        staleCaptchaSkipMs: 10000, // Bỏ qua captcha cũ sau khi hết ban (ms)
    };
    settingsOverrides = { ...defaults, ...settingsOverrides };
    lockScreenEnabled = settingsOverrides.lockScreenEnabled;
    settingsOverrides.autoBreak = settingsOverrides.autoBreak !== undefined ? settingsOverrides.autoBreak : true;
}
loadSettings();

function saveSettingsFile() {
    try {
        fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settingsOverrides, null, 4), 'utf8');
        console.log('[SETTINGS] Đã lưu tại:', SETTINGS_FILE);
    } catch (e) { console.error('[SETTINGS] Lỗi save:', e.message); }
}

function applySettings() {
    const { CONFIG } = require('./config');
    for (const k of SETTING_KEYS) {
        if (settingsOverrides[k] === undefined) continue;
        if (k === 'spawnCooldown') CONFIG.COOLDOWN.spawn = settingsOverrides[k];
        else if (k === 'fishCooldown') CONFIG.COOLDOWN.fish = settingsOverrides[k];
        else CONFIG[k.replace(/[A-Z]/g, c => '_' + c).toUpperCase()] = settingsOverrides[k];
    }
}
applySettings();

ipcMain.handle('get-settings', () => {
    const s = {};
    for (const k of SETTING_KEYS) {
        s[k] = settingsOverrides[k] !== undefined ? settingsOverrides[k] : null;
    }
    s.lockScreenEnabled = !!lockScreenEnabled;
    s.canDiscord = !!settingsOverrides.webhookUrl;
    s.canTelegram = !!settingsOverrides.telegramBotToken && !!settingsOverrides.telegramChatId;
    return s;
});

const BOOL_KEYS = new Set(['discordNotify', 'telegramNotify', 'lockScreenEnabled', 'autoBreak']);

ipcMain.handle('save-settings', (e, s) => {
    for (const k of SETTING_KEYS) {
        if (s[k] !== undefined) settingsOverrides[k] = BOOL_KEYS.has(k) ? !!s[k] : s[k];
    }
    settingsOverrides.lockScreenEnabled = !!s.lockScreenEnabled;
    saveSettingsFile();
    applySettings();
    stopCaptchaPolling();
    initTelegramPolling();
    return true;
});

const { testDiscord, testTelegram, testTelegramCaptcha, startCaptchaPolling, stopCaptchaPolling, sendCaptchaToTelegram } = require('./notifier');

ipcMain.handle('test-discord', async (e, opts) => {
    return await testDiscord(opts);
});

ipcMain.handle('test-telegram', async (e, opts) => {
    return await testTelegram(opts);
});

ipcMain.handle('test-telegram-captcha', async (e, opts) => {
    return await testTelegramCaptcha({ botToken: opts.botToken, chatId: opts.chatId, profileName: opts.profileName, guid: opts.guid });
});

function initTelegramPolling() {
    const hasTelegram = settingsOverrides.telegramBotToken && settingsOverrides.telegramChatId;
    if (!hasTelegram) return;
    startCaptchaPolling(
        (guid, code) => {
            const idx = guidToIdx.get(guid);
            const entry = idx != null ? botMap[idx] : null;
            if (entry && entry.bot && typeof entry.bot.typeCode === 'function') {
                entry.bot.typeCode(code);
            }
        },
        (text, guid, profileName) => {
            const ts = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            const tag = profileName ? `[${profileName}]` : (guid ? `[?]` : '[Global]');
            const guidTag = guid ? ` [${guid}]` : '';
            const msg = `[${ts}] [Telegram] ${tag}${guidTag} ${text}`;
            console.log(msg);
            globalLogBuffer.push(msg);
            if (globalLogBuffer.length > 500) globalLogBuffer.splice(0, globalLogBuffer.length - 500);
        }
    );
}

// ── Token IPC ───────────────────────────────────────────────────────────

let savedToken = null;
let tokenTimer = null;

function startTokenTimer() {
    if (tokenTimer) clearInterval(tokenTimer);
    tokenTimer = setInterval(() => {
        if (!savedToken || !validateToken(savedToken)) {
            clearInterval(tokenTimer);
            tokenTimer = null;
            savedToken = null;
            if (tray) { tray.destroy(); tray = null; }
            if (mainWin) { mainWin.close(); mainWin = null; }
            if (lockMonitor) { lockMonitor.kill(); lockMonitor = null; }
            Object.keys(botMap).forEach(k => {
                if (botMap[k]) { botMap[k].bot.stop(); delete botMap[k]; }
            });
            showLoginWindow();
        }
    }, 30000);
}

ipcMain.handle('validate-token', (e, token) => {
    return validateToken(token);
});

ipcMain.handle('token-valid', (e, token) => {
    savedToken = token;
    if (loginWin) {
        loginWin.close();
        loginWin = null;
    }
    createMainWindow();
    createTray();
    if (lockScreenEnabled) startLockMonitor();
    startTokenTimer();
});

let tray = null;

function createTray() {
    const { Tray, Menu } = require('electron');
    try {
        tray = new Tray(getIcon(16));
        tray.setToolTip('PokeMeow Bot');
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
let screenLocked = false;
let lastUnlockTime = 0;

function startLockMonitor() {
    const { spawn } = require('child_process');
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
        if (!lockScreenEnabled) return;
        const lines = data.toString().split('\n').filter(Boolean);
        for (const line of lines) {
            const t = line.trim();
            if (t === 'LOCK' && !screenLocked) {
                screenLocked = true;
                console.log('[LOCK] 🚨 Màn hình bị khóa, tắt auto modes...');
                for (const key of Object.keys(botMap)) {
                    botMap[key].bot.handlePause();
                }
            } else if (t === 'UNLOCK' && screenLocked && Date.now() - lastUnlockTime > 5000) {
                screenLocked = false;
                lastUnlockTime = Date.now();
                console.log('[LOCK] 🔓 Màn hình đã mở khóa!');
                const { exec } = require('child_process');
                exec(`
                    Add-Type -AssemblyName System.Windows.Forms;
                    [System.Windows.Forms.MessageBox]::Show(
                        "Man hinh da mo khoa! Click OK de resume auto modes.",
                        "🔓 Unlocked",
                        [System.Windows.Forms.MessageBoxButtons]::OK,
                        [System.Windows.Forms.MessageBoxIcon]::Information,
                        [System.Windows.Forms.MessageBoxDefaultButton]::Button1,
                        [System.Windows.Forms.MessageBoxOptions]::DefaultDesktopOnly
                    );
                `, { shell: 'powershell' }, () => {
                    for (const key of Object.keys(botMap)) {
                        if (botMap[key]) botMap[key].bot.handleResume();
                    }
                });
            }
        }
    });
    lockMonitor.on('exit', (code) => {
        if (code !== 0 && lockMonitor && lockScreenEnabled) {
            console.log(`[LOCK] Monitor chết (code ${code}), restart...`);
            lockMonitor = null;
            startLockMonitor();
        }
    });
}

app.whenReady().then(() => {
    if (process.platform === 'win32') app.setAppUserModelId('PokemeowBot');
    if (isDev()) {
        createMainWindow();
        createTray();
        if (lockScreenEnabled) startLockMonitor();
        initTelegramPolling();
    } else {
        showLoginWindow();
    }
});
app.on('window-all-closed', () => {
    app.quit();
});
