const { app, BrowserWindow, ipcMain, screen: electronScreen, webContents } = require('electron');
const path = require('path');
const fs = require('fs');
const { getIcon } = require('./icon');
const { validateToken, isDev } = require('./token');
const aiWorker = require('./ai-worker');

const PROFILES_FILE = isDev() ? 'profiles.Development.json' : 'profiles.json';
let PROFILES_PATH;
if (isDev()) {
    PROFILES_PATH = path.join(__dirname, '..', '..', PROFILES_FILE);
} else {
    PROFILES_PATH = path.join(process.resourcesPath, 'app.asar.unpacked', 'profiles.json');
}

async function extractUsernameFromWebview(wc) {
    try {
        const result = await wc.executeJavaScript(`
            (() => {
                const el = document.querySelector('[class*="nameTag"] [class*="panelTitleContainer"]');
                if (el) {
                    const text = el.textContent.trim();
                    return { status: 1, body: text };
                }
                return { status: 0, body: '' };
            })()
        `);
        if (result.status === 1 && result.body) return result.body.trim();
        return null;
    } catch {
        return null;
    }
}

let profiles = JSON.parse(fs.readFileSync(PROFILES_PATH, 'utf8')).map(p => ({
    discordUserId: p.discordUserId,
    name: p.discordUserId,
    botType: p.botType || 'poke',
}));
let profilesFetchPromise = Promise.resolve();

const userIdToIdx = new Map();
function rebuildUserIdToIdx() {
    userIdToIdx.clear();
    profiles.forEach((p, i) => userIdToIdx.set(p.discordUserId, i));
}
rebuildUserIdToIdx();

function saveProfiles() {
    const clean = profiles.map(p => ({ discordUserId: p.discordUserId, botType: p.botType || 'poke' }));
    fs.writeFileSync(PROFILES_PATH, JSON.stringify(clean, null, 4), 'utf8');
}

app.commandLine.appendSwitch('disable-site-isolation-trials');
const { PokeBotInstance } = require('./poke');
const { XolaBotInstance } = require('./xola');

const globalLogBuffer = [];

let mainWin = null;
let loginWin = null;
const botMap = {}; // idx → { bot: PokeBotInstance | XolaBotInstance }

// Ctrl + mouse scroll để phóng to / thu nhỏ giao diện.
// Lưu ý: before-input-event chỉ nhận keyboard — wheel phải inject vào trang và poll.
function attachZoomControl(wc) {
    if (!wc || wc.__zoomCtrlAttached) return;
    wc.__zoomCtrlAttached = true;

    function injectZoomWheel() {
        try {
            wc.executeJavaScript(`(() => {
                if (window.__zoomCtrlInjected) return;
                window.__zoomCtrlInjected = true;
                window.__zoomPending = 0;
                window.addEventListener('wheel', (e) => {
                    if (!e.ctrlKey) return;
                    e.preventDefault();
                    window.__zoomPending += (e.deltaY < 0 ? 1 : -1);
                }, { passive: false });
            })()`).catch(() => {});
        } catch {}
    }
    injectZoomWheel();
    wc.on('did-finish-load', injectZoomWheel);
    wc.on('did-navigate', injectZoomWheel);

    // Keyboard zoom (Ctrl+=, Ctrl+-, Ctrl+0) — before-input-event hoạt động cho keyboard
    wc.on('before-input-event', (event, input) => {
        if (input.type === 'keyDown' && input.control) {
            if (input.key === '0') { event.preventDefault(); wc.setZoomFactor(1); }
            if (input.key === '=' || input.key === '-') {
                event.preventDefault();
                let factor = wc.getZoomFactor();
                factor = input.key === '=' ? Math.min(5, factor * 1.1) : Math.max(0.2, factor / 1.1);
                wc.setZoomFactor(factor);
            }
        }
    });

    // Poll biến pending trên trang rồi áp zoom — wheel không thể gửi trực tiếp lên main
    if (!wc.__zoomPollTimer) {
        wc.__zoomPollTimer = setInterval(() => {
            wc.executeJavaScript('window.__zoomPending || 0').then(p => {
                if (!p) return;
                wc.executeJavaScript('window.__zoomPending = 0').catch(() => {});
                let factor = wc.getZoomFactor();
                factor = p > 0 ? Math.min(5, factor * 1.1) : Math.max(0.2, factor / 1.1);
                wc.setZoomFactor(factor);
            }).catch(() => {});
        }, 120);
    }
    wc.on('destroyed', () => {
        if (wc.__zoomPollTimer) { clearInterval(wc.__zoomPollTimer); wc.__zoomPollTimer = null; }
    });
}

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
    attachZoomControl(mainWin.webContents);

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

ipcMain.handle('get-profiles', async () => {
    await profilesFetchPromise;
    return profiles;
});

ipcMain.handle('add-profile', (e, profile) => {
    const newProfile = { name: profile.discordUserId, discordUserId: profile.discordUserId, botType: 'poke' };
    profiles.push(newProfile);
    saveProfiles();
    rebuildUserIdToIdx();
    return profiles;
});

ipcMain.handle('update-profile', (e, idx, profile) => {
    if (profiles[idx]) {
        profiles[idx].discordUserId = profile.discordUserId;
        profiles[idx].name = profile.discordUserId;
        saveProfiles();
        rebuildUserIdToIdx();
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
        rebuildUserIdToIdx();
    }
    return profiles;
});

ipcMain.handle('set-battle-config', (e, idx, battleType, battleTarget) => {
    if (profiles[idx] && profiles[idx].botType === 'xola') return;
    if (profiles[idx]) {
        profiles[idx].battleType = battleType;
        profiles[idx].battleTarget = battleTarget;
    }
});

ipcMain.handle('update-bot-type', (e, idx, botType) => {
    if (profiles[idx]) {
        profiles[idx].botType = botType;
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
    attachZoomControl(wc);
    const profile = profiles[idx];
    if (!profile) {
        console.log(`[MAIN] register-webview(${idx}): profile not found`);
        return;
    }

    const isXola = profile.botType === 'xola';
    console.log(`[MAIN] register-webview(${idx}): creating ${isXola ? 'XolaBotInstance' : 'PokeBotInstance'} for ${profile.name}`);
    const bot = isXola ? new XolaBotInstance(wc, profile) : new PokeBotInstance(wc, profile);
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
        try { bot._logStream.write(msg + '\n'); } catch {}
    };
    globalLogBuffer.push(`[${bot.ts()}] [MAIN] [${profile.name}] Registered webview`);

    let foundName = false;
    let nameAttempts = 0;
    const tryExtractName = async () => {
        if (foundName) return true;
        const name = await extractUsernameFromWebview(wc);
        if (name && name !== profile.name) {
            profile.name = name;
            if (mainWin) mainWin.webContents.send('profiles-updated', profiles);
            foundName = true;
            return true;
        }
        return false;
    };
    let pollTimer = null;
    const pollName = () => {
        if (foundName || nameAttempts >= 15) return;
        nameAttempts++;
        tryExtractName().then(done => { if (!done) pollTimer = setTimeout(pollName, 3000); });
    };
    pollName();
    wc.on('did-navigate', () => { if (!foundName) { nameAttempts = 0; pollName(); } });
    wc.on('did-navigate-in-page', () => { if (!foundName && nameAttempts > 3) { nameAttempts = 0; pollName(); } });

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
    if (entry && entry.bot.toggleSpawn) entry.bot.toggleSpawn(val);
});

ipcMain.handle('bot-toggle-fish', (e, idx, val) => {
    const entry = botMap[idx];
    if (entry && entry.bot.toggleFish) entry.bot.toggleFish(val);
});

ipcMain.handle('bot-toggle-battle', (e, idx, val) => {
    const entry = botMap[idx];
    if (entry && entry.bot.toggleBattle) entry.bot.toggleBattle(val);
});

ipcMain.handle('bot-toggle-npc', (e, idx, target) => {
    const entry = botMap[idx];
    if (entry && entry.bot && entry.bot.toggleAutoNpc) return entry.bot.toggleAutoNpc(target);
    return 'ignored';
});

ipcMain.handle('bot-toggle-gift', (e, idx) => {
    const entry = botMap[idx];
    if (entry && entry.bot && entry.bot.toggleAutoGift) return entry.bot.toggleAutoGift();
    return 'ignored';
});

ipcMain.handle('bot-toggle-quiz', (e, idx) => {
    const entry = botMap[idx];
    if (entry && entry.bot && entry.bot.toggleAutoQuiz) return entry.bot.toggleAutoQuiz();
    return 'ignored';
});

ipcMain.handle('bot-toggle-dragon', (e, idx) => {
    const entry = botMap[idx];
    if (entry && entry.bot && entry.bot.toggleAutoDragon) return entry.bot.toggleAutoDragon();
    return 'ignored';
});

ipcMain.handle('bot-toggle-boss', (e, idx) => {
    const entry = botMap[idx];
    if (entry && entry.bot && entry.bot.toggleBossMode) return entry.bot.toggleBossMode();
    return 'ignored';
});

ipcMain.handle('bot-npc-delay', (e, idx, sec) => {
    const entry = botMap[idx];
    if (entry && entry.bot && entry.bot.updateNpcDelay) entry.bot.updateNpcDelay(sec);
});

ipcMain.handle('bot-boss-cooldowns', (e, idx, arr) => {
    const entry = botMap[idx];
    if (entry && entry.bot && entry.bot.updateBossCooldowns) entry.bot.updateBossCooldowns(arr);
});

ipcMain.handle('bot-toggle-tower', (e, idx) => {
    const entry = botMap[idx];
    if (entry && entry.bot && entry.bot.toggleTowerMode) return entry.bot.toggleTowerMode();
    return 'ignored';
});

ipcMain.handle('bot-tower-max-stage', (e, idx, value) => {
    const entry = botMap[idx];
    if (entry && entry.bot && entry.bot.updateTowerMaxStage) entry.bot.updateTowerMaxStage(value);
});

ipcMain.handle('bot-tower-cooldowns', (e, idx, arr) => {
    const entry = botMap[idx];
    if (entry && entry.bot && entry.bot.updateTowerCooldowns) entry.bot.updateTowerCooldowns(arr);
});

ipcMain.handle('bot-auto-click-cooldowns', (e, idx, arr) => {
    const entry = botMap[idx];
    if (entry && entry.bot && entry.bot.updateAutoClickCooldowns) entry.bot.updateAutoClickCooldowns(arr);
});

ipcMain.handle('bot-toggle-auto', (e, idx) => {
    const entry = botMap[idx];
    if (entry && entry.bot && entry.bot.toggleAuto) return entry.bot.toggleAuto();
    return 'ignored';
});

ipcMain.handle('bot-update-npc-target', (e, idx, name) => {
    const entry = botMap[idx];
    if (entry && entry.bot) entry.bot.npcTarget = name;
});

ipcMain.handle('bot-command', (e, idx, cmd) => {
    const entry = botMap[idx];
    if (entry && entry.bot && entry.bot.enqueueCommand) return entry.bot.enqueueCommand(cmd);
    return 'ignored';
});

ipcMain.handle('bot-toggle-shop-buy', (e, idx, ballId, qty) => {
    const entry = botMap[idx];
    if (entry && entry.bot && entry.bot.toggleShopBuy) {
        entry.bot.shopQty[ballId] = qty;
        return entry.bot.toggleShopBuy(ballId, qty);
    }
    return 'ignored';
});

ipcMain.handle('update-shop-qty', (e, idx, ballId, qty) => {
    const entry = botMap[idx];
    if (entry && entry.bot && entry.bot.shopQty) entry.bot.shopQty[ballId] = qty;
});

ipcMain.handle('bot-swap-batch', (e, idx, entries) => {
    const entry = botMap[idx];
    if (entry && entry.bot && entry.bot.toggleSwap) {
        entry.bot.state.swapBatchEntries = entries;
        entry.bot._swapCount = 0;
        entry.bot._swapTotal = 0;
        return 'set';
    }
    return 'ignored';
});

ipcMain.handle('bot-toggle-swap', (e, idx, val) => {
    const entry = botMap[idx];
    if (entry && entry.bot && entry.bot.toggleSwap) {
        entry.bot.toggleSwap(val);
        return entry.bot.state.autoSwap ? 'added' : 'removed';
    }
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
        const base = { hasView: !!entry, name: p.name, battleType: p.battleType || 'user', battleTarget: p.battleTarget || '' };
        if (entry) return { ...entry.bot.getStatus(), ...base };
        return { ...base, autoSpawn: false, autoFish: false, running: false, elapsed: 0, spawns: 0, fish: 0, caught: 0 };
    });
});

ipcMain.handle('bot-wake', (e, idx) => {
    const entry = botMap[idx];
    if (entry && entry.bot.wake) entry.bot.wake();
});

ipcMain.handle('bot-break', (e, idx) => {
    const entry = botMap[idx];
    if (entry && entry.bot.break) entry.bot.break();
});

ipcMain.handle('inject-sidebar', (e, idx) => {
    const entry = botMap[idx];
    if (entry && entry.bot.injectSidebarCollapse) entry.bot.injectSidebarCollapse();
});

ipcMain.handle('log-message', (e, profileName, message) => {
    const ts = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const m = message.match(/^(\[[\w\s]+\])\s*/);
    const tag = m ? m[1] + ' ' : '';
    const rest = m ? message.slice(m[0].length) : message;
    const msg = `[${ts}] ${tag}[${profileName}] ${rest}`;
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

ipcMain.handle('devtools-main', () => {
    if (mainWin) mainWin.webContents.openDevTools({ mode: 'detach' });
});

// ── Settings ────────────────────────────────────────────────────────────

const SETTING_KEYS = [
    // String
    'webhookUrl', 'telegramBotToken', 'telegramChatId', 'battleMoveSelection',
    // Number
    'spawnCooldown', 'fishCooldown', 'battleCooldown', 'swapCooldown',
    'autoSolveCaptchaDelay',
    'humanTypeMean', 'humanTypeStd', 'humanTypeMin', 'humanTypeMax',
    'humanMoveStepsMin', 'humanMoveStepsMax',
    'typoChance', 'skipCycleChance', 'naturalPauseChance',
    'naturalPauseMin', 'naturalPauseMax',
    'cooldownVarianceMin', 'cooldownVarianceMax',
    'sessionBreakMin', 'sessionBreakMax',
    'sessionBreakDurationMin', 'sessionBreakDurationMax',
    'captchaBanWaitMs', 'staleCaptchaSkipMs',
    // Boolean
    'lockScreenEnabled', 'discordNotify', 'telegramNotify', 'autoBreak', 'battleAutoHeal',
    'autoCaptcha', 'autoCaptchaMaxAttempts',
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
        // String
        webhookUrl: '', telegramBotToken: '', telegramChatId: '',
        battleMoveSelection: 'first',
        // Number
        spawnCooldown: 10000,
        fishCooldown: 25000,
        battleCooldown: 30000,
        swapCooldown: 3000,
        humanTypeMean: 350,
        humanTypeStd: 120,
        humanTypeMin: 150,
        humanTypeMax: 700,
        humanMoveStepsMin: 10,
        humanMoveStepsMax: 25,
        typoChance: 0.04,
        skipCycleChance: 0.12,
        naturalPauseChance: 0.25,
        naturalPauseMin: 2000,
        naturalPauseMax: 10000,
        cooldownVarianceMin: 0.5,
        cooldownVarianceMax: 2.0,
        sessionBreakMin: 600000,
        sessionBreakMax: 1800000,
        sessionBreakDurationMin: 120000,
        sessionBreakDurationMax: 600000,
        captchaBanWaitMs: 900000,
        staleCaptchaSkipMs: 10000,
        autoSolveCaptchaDelay: 5000,
        // Boolean
        lockScreenEnabled: true,
        discordNotify: true, telegramNotify: true,
        autoBreak: true,
        battleAutoHeal: true,
        autoCaptcha: true,
    };
    settingsOverrides = { ...defaults, ...settingsOverrides };
    // Xoá keys không còn trong SETTING_KEYS (tránh ghi lại file cũ)
    for (const k of Object.keys(settingsOverrides)) {
        if (k === 'lockScreenEnabled') continue;
        if (!SETTING_KEYS.includes(k)) delete settingsOverrides[k];
    }
    lockScreenEnabled = settingsOverrides.lockScreenEnabled;
    settingsOverrides.autoBreak = settingsOverrides.autoBreak !== undefined ? settingsOverrides.autoBreak : true;
}
loadSettings();

function saveSettingsFile() {
    try {
        const toWrite = {};
        for (const k of SETTING_KEYS) {
            if (settingsOverrides[k] !== undefined) toWrite[k] = settingsOverrides[k];
        }
        fs.writeFileSync(SETTINGS_FILE, JSON.stringify(toWrite, null, 4), 'utf8');
        console.log('[SETTINGS] Đã lưu tại:', SETTINGS_FILE);
    } catch (e) { console.error('[SETTINGS] Lỗi save:', e.message); }
}

function applySettings() {
    const { CONFIG } = require('./config');
    for (const k of SETTING_KEYS) {
        if (settingsOverrides[k] === undefined) continue;
        if (k === 'spawnCooldown') CONFIG.COOLDOWN.spawn = settingsOverrides[k];
        else if (k === 'fishCooldown') CONFIG.COOLDOWN.fish = settingsOverrides[k];
        else if (k === 'battleCooldown') CONFIG.COOLDOWN.battle = settingsOverrides[k];
        else if (k === 'swapCooldown') CONFIG.COOLDOWN.swap = settingsOverrides[k];
        else if (k === 'battleMoveSelection') CONFIG.BATTLE_MOVE_SELECTION = settingsOverrides[k];
        else if (k === 'battleAutoHeal') CONFIG.BATTLE_AUTO_HEAL = settingsOverrides[k];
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

const BOOL_KEYS = new Set(['discordNotify', 'telegramNotify', 'lockScreenEnabled', 'autoBreak', 'battleAutoHeal', 'autoCaptcha']);

ipcMain.handle('save-settings', (e, s) => {
    const oldToken = settingsOverrides.telegramBotToken;
    const oldChatId = settingsOverrides.telegramChatId;
    for (const k of SETTING_KEYS) {
        if (s[k] !== undefined) settingsOverrides[k] = BOOL_KEYS.has(k) ? !!s[k] : s[k];
    }
    settingsOverrides.lockScreenEnabled = !!s.lockScreenEnabled;
    const tokenChanged = oldToken !== settingsOverrides.telegramBotToken || oldChatId !== settingsOverrides.telegramChatId;
    saveSettingsFile();
    applySettings();
    stopCaptchaPolling();
    initTelegramPolling(tokenChanged);
    logAiStatus();
    return true;
});

const { testDiscord, testTelegram, testTelegramCaptcha, sendWebhook, sendTelegram, startCaptchaPolling, stopCaptchaPolling, sendCaptchaToTelegram, setLogBuffer } = require('./notifier');
setLogBuffer(globalLogBuffer);

ipcMain.handle('test-discord', async (e, opts) => {
    return await testDiscord(opts);
});

ipcMain.handle('test-telegram', async (e, opts) => {
    return await testTelegram(opts);
});

ipcMain.handle('test-telegram-captcha', async (e, opts) => {
    return await testTelegramCaptcha({ botToken: opts.botToken, chatId: opts.chatId, profileName: opts.profileName, discordUserId: opts.discordUserId });
});

ipcMain.handle('check-ai-server', async () => {
    return aiWorker.isAlive();
});

function initTelegramPolling(resetOffset) {
    const hasDiscord = !!settingsOverrides.webhookUrl;
    const hasTelegram = settingsOverrides.telegramBotToken && settingsOverrides.telegramChatId;
    const canDiscordNotify = hasDiscord && settingsOverrides.discordNotify !== false;
    const canTelegramNotify = hasTelegram && settingsOverrides.telegramNotify !== false;
    const ts = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const notifyDiscord = `[${ts}] [MAIN] Discord Webhook: ${hasDiscord ? (canDiscordNotify ? '✅' : '⚠️ disabled') : '❌ not configured'}`;
    const notifyTelegram = `[${ts}] [MAIN] Telegram Captcha: ${hasTelegram ? (canTelegramNotify ? '✅' : '⚠️ disabled') : '❌ not configured'}`;
    console.log(notifyDiscord);
    console.log(notifyTelegram);
    globalLogBuffer.push(notifyDiscord, notifyTelegram);
    if (globalLogBuffer.length > 500) globalLogBuffer.splice(0, globalLogBuffer.length - 500);
    if (!hasTelegram) return;
    startCaptchaPolling(
        (discordUserId, code) => {
            const idx = userIdToIdx.get(discordUserId);
            if (idx === undefined) { console.log('[CAPTCHA] discordUserId not in userIdToIdx:', discordUserId); return; }
            const entry = botMap[idx];
            if (!entry || !entry.bot) { console.log('[CAPTCHA] Bot not found for idx:', idx, 'uid:', discordUserId); return; }
            if (typeof entry.bot.typeCode !== 'function') { console.log('[CAPTCHA] Bot has no typeCode for uid:', discordUserId); return; }
            console.log('[CAPTCHA] Typing code for', entry.bot.profile?.name || idx, ':', code);
            return entry.bot.typeCode(code);
        },
        async (text, discordUserId, profileName) => {
            const ts = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            const tag = profileName ? `[${profileName}]` : (discordUserId ? `[${discordUserId}]` : '[Global]');
            const msg = `[${ts}] [Telegram] ${tag} ${text}`;
            console.log(msg);
            globalLogBuffer.push(msg);
            if (globalLogBuffer.length > 500) globalLogBuffer.splice(0, globalLogBuffer.length - 500);

            if (!discordUserId && !profileName && text.startsWith('/')) {
                const cmd = text.toLowerCase().split(/\s+/)[0];
                if (cmd === '/pause' || cmd === '/resume') {
                    for (const key of Object.keys(botMap)) {
                        if (cmd === '/pause') botMap[key].bot.handlePause();
                        else if (botMap[key]) botMap[key].bot.handleResume();
                    }
                    const count = profiles.length;
                    const discordMentions = profiles.map(p => `<@${p.discordUserId}>`).join(' ');
                    const teleNames = profiles.map(p => p.name).join(', ');
                    const action = cmd === '/pause' ? '⏸️ **Pause**' : '▶️ **Resume**';
                    sendWebhook(`${action} · ${count} profile\n${discordMentions}`);
                    sendTelegram(`${action.replace(/\*\*/g, '')} — ${count} profile\n👤 ${teleNames}`);
                    console.log(`[${ts}] [Telegram] ${action}`);
                    globalLogBuffer.push(`[${ts}] [Telegram] ${action}`);
                }
                if (globalLogBuffer.length > 500) globalLogBuffer.splice(0, globalLogBuffer.length - 500);
            }
        },
        resetOffset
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
        tray.setToolTip('Poke Bot');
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
    if (process.platform === 'win32') app.setAppUserModelId('PokeBot');
    aiWorker.start();
    if (isDev()) {
        createMainWindow();
        createTray();
        if (lockScreenEnabled) startLockMonitor();
        initTelegramPolling();
        logAiStatus();
    } else {
        showLoginWindow();
    }
});

function logAiStatus() {
    const ts = () => new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    if (settingsOverrides.autoCaptcha === false) {
        console.log(`[${ts()}] [MAIN] AI Worker: ⚠️ disabled`);
        globalLogBuffer.push(`[${ts()}] [MAIN] AI Worker: ⚠️ disabled`);
        return;
    }
    const alive = aiWorker.isAlive();
    if (alive) {
        console.log(`[${ts()}] [MAIN] AI Worker: ✅`);
        globalLogBuffer.push(`[${ts()}] [MAIN] AI Worker: ✅`);
    } else {
        console.log(`[${ts()}] [MAIN] AI Worker: ❌`);
        globalLogBuffer.push(`[${ts()}] [MAIN] AI Worker: ❌`);
    }
}
app.on('window-all-closed', () => {
    aiWorker.stop();
    app.quit();
});
