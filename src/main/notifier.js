const { exec } = require('child_process');
const { BrowserWindow } = require('electron');
const { CONFIG } = require('./config');
const { log } = require('./human-behavior');

let sharedLogBuffer = null;
function setLogBuffer(buf) { sharedLogBuffer = buf; }

const captchaAlertProcesses = new Map();

function logMsg(...args) {
    const msg = `[${new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}] ${args.join(' ')}`;
    console.log(msg);
    if (sharedLogBuffer) {
        sharedLogBuffer.push(msg);
        if (sharedLogBuffer.length > 500) sharedLogBuffer.splice(0, sharedLogBuffer.length - 500);
    }
}

async function showCaptchaAlert(page, profile = '', userDataDir = '') {
    const dir = userDataDir;
    let hintPid = 0;
    try {
        const browser = page.context().browser();
        if (browser && browser.process) hintPid = (browser.process()?.pid) || 0;
    } catch { }

    const escapedDir = dir.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    let electronHwnd = 0;
    try {
        const wins = BrowserWindow.getAllWindows();
        if (wins.length > 0) {
            const buf = wins[0].getNativeWindowHandle();
            if (buf && buf.length > 0) electronHwnd = buf.readUInt32LE(0);
        }
    } catch {}
    const script = `
        Add-Type -AssemblyName System.Windows.Forms;
        Add-Type -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h, int s);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern void SwitchToThisWindow(IntPtr h, bool a);
'@ -Name "W" -Namespace W -PassThru | Out-Null;
        function Activate($h) {
            if ($h -eq [IntPtr]::Zero) { return $false }
            [W.W]::ShowWindowAsync($h, 5) | Out-Null;
            [W.W]::SwitchToThisWindow($h, $true) | Out-Null;
            [W.W]::SetForegroundWindow($h) | Out-Null;
            return $true
        }
        try { [System.Media.SystemSounds]::Beep.Play() } catch {}
        [System.Windows.Forms.MessageBox]::Show(
            "🚨 CAPTCHA - ${profile} ! Giai captcha trong Discord!",
            "🚨 CAPTCHA: ${profile}",
            [System.Windows.Forms.MessageBoxButtons]::OK,
            [System.Windows.Forms.MessageBoxIcon]::Warning,
            [System.Windows.Forms.MessageBoxDefaultButton]::Button1,
            [System.Windows.Forms.MessageBoxOptions]::DefaultDesktopOnly
        );
        $wshell = New-Object -ComObject WScript.Shell;
        $wshell.SendKeys("%");
        Start-Sleep -Milliseconds 200;
        $ok = $false;
        try { $ok = Activate([IntPtr]${electronHwnd}) } catch {}
        if (-not $ok) { try { $ok = Activate((Get-Process -Id ${hintPid}).MainWindowHandle) } catch {} }
        if (-not $ok) {
            Get-CimInstance Win32_Process -Filter "name='chrome.exe'" | Where-Object { $_.CommandLine -match [regex]::Escape('${escapedDir}') } | Select-Object -First 1 | ForEach-Object {
                $ok = Activate((Get-Process -Id $_.ProcessId).MainWindowHandle)
            }
        }
        if (-not $ok) { $wshell.AppActivate("Discord") }
        if (-not $ok) { $wshell.AppActivate("Chrome") }
    `;
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    const child = exec(`powershell.exe -NoProfile -ExecutionPolicy Bypass -EncodedCommand ${encoded}`, (e) => {
        if (e) log('[ALERT] Không thể hiện popup:', e.message);
        if (profile) captchaAlertProcesses.delete(profile);
        try {
            const wins = BrowserWindow.getAllWindows();
            if (wins.length > 0) {
                const w = wins[0];
                w.show();
                w.focus();
                if (w.webContents) w.webContents.focus();
            }
        } catch {}
    });
    if (profile) captchaAlertProcesses.set(profile, child);
}

async function closeCaptchaAlert(profileName) {
    if (!profileName) return;
    const child = captchaAlertProcesses.get(profileName);
    if (child) {
        try { child.kill(); } catch { }
        captchaAlertProcesses.delete(profileName);
    }
    const script = `
        try {
            $wshell = New-Object -ComObject WScript.Shell;
            $wshell.AppActivate("🚨 CAPTCHA: ${profileName}");
            Start-Sleep -Milliseconds 300;
            $wshell.SendKeys("{ENTER}");
        } catch { }
    `;
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    exec(`powershell.exe -NoProfile -ExecutionPolicy Bypass -EncodedCommand ${encoded}`);
}

const POKEMON_GIF_BASE = 'https://play.pokemonshowdown.com/sprites/ani';

function getPokemonGifUrl(name, embedUrl) {
    if (embedUrl) return embedUrl;
    const normalized = (name || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s'-]/g, '')
        .replace(/\s+/g, '-')
        .replace(/'/g, '')
        .replace(/-+$/, '');
    return `${POKEMON_GIF_BASE}/${normalized}.gif`;
}

function getColorByRarity(rarity) {
    const low = (rarity || '').toLowerCase();
    if (low.includes('legendary') || low.includes('shiny')) return 0xA007F8;
    if (low.includes('super rare')) return 0xF8F407;
    if (low.includes('rare')) return 0xFB8A08;
    if (low.includes('uncommon')) return 0x13B5E7;
    if (low.includes('common')) return 0x0855FB;
    return 0xEA250B;
}

async function sendWebhook(message, discordUserId) {
    if (!CONFIG.WEBHOOK_URL || CONFIG.DISCORD_NOTIFY === false) return;
    const content = discordUserId ? `<@${discordUserId}> ${message}` : message;
    try {
        await fetch(CONFIG.WEBHOOK_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content }),
        });
    } catch { }
}

async function sendCatchWebhook(pokeName, rarity, success, discordUserId, imageUrl) {
    if (!CONFIG.WEBHOOK_URL || CONFIG.DISCORD_NOTIFY === false) return;
    const gifUrl = getPokemonGifUrl(pokeName, imageUrl);
    const color = success ? getColorByRarity(rarity) : 0xFF0000;
    const mention = discordUserId ? `<@${discordUserId}>` : '';
    const rarityText = (rarity?.split('\n')[0] || '').toLowerCase();

    const successTitle = [
        `Chúc mừng đã kết duyên cùng **${pokeName}**! 💕`,
        `Hạnh phúc lứa đôi × **${pokeName}** 💍`,
        `Ơn giời, **${pokeName}** đã về tay chủ mới! 🎉`,
        `Vừa chốt đơn thành công **${pokeName}** 📦✅`,
        `Tình yêu sét đánh 💘 **${pokeName}**`,
        `**${pokeName}** đã xiêu lòng! 🥰`,
    ];
    const failTitle = [
        `Đã tìm được tình yêu **${pokeName}**, nhưng **${pokeName}** đã bỏ đi... 💔`,
        `Định mệnh chưa se duyên với **${pokeName}** 😭`,
        `**${pokeName}** đã lướt qua như một cơn gió... 💨`,
        `Tình yêu chớm nở × **${pokeName}**... nhưng không thể đến được với nhau 💔`,
        `Vừa bị **${pokeName}** đá! 😢`,
        `**${pokeName}** đã từ chối lời tỏ tình... 👋`,
    ];

    const titles = success ? successTitle : failTitle;
    const embedTitle = titles[Math.floor(Math.random() * titles.length)];
    const now = new Date();

    try {
        await fetch(CONFIG.WEBHOOK_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                content: mention || undefined,
                embeds: [{
                    title: embedTitle,
                    description: `Độ hiếm: **${rarityText || 'unknown'}**`,
                    color,
                    thumbnail: { url: gifUrl },
                    footer: { text: `🕐 ${now.toLocaleTimeString('vi-VN')} • ${now.toLocaleDateString('vi-VN')}` },
                }],
            }),
        });
    } catch { }
}

async function sendTelegram(message, profileName) {
    if (CONFIG.TELEGRAM_NOTIFY === false) return;
    const botToken = CONFIG.TELEGRAM_BOT_TOKEN;
    const chatId = CONFIG.TELEGRAM_CHAT_ID;
    if (!botToken || !chatId) return;
    const text = profileName ? `👤 ${profileName}\n${message}` : message;
    try {
        const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: chatId, text }),
        });
        if (!res.ok) console.error('[TELEGRAM] Lỗi gửi:', res.status, await res.text());
    } catch (e) { console.error('[TELEGRAM] Lỗi:', e.message); }
}

async function sendTelegramCatch(pokeName, rarity, success, profileName, imageUrl) {
    if (CONFIG.TELEGRAM_NOTIFY === false) return;
    const botToken = CONFIG.TELEGRAM_BOT_TOKEN;
    const chatId = CONFIG.TELEGRAM_CHAT_ID;
    if (!botToken || !chatId) return;

    const gifUrl = getPokemonGifUrl(pokeName, imageUrl);
    const rarityText = (rarity?.split('\n')[0] || '').toLowerCase();
    const timeStr = new Date().toLocaleTimeString('vi-VN');

    const statusIcon = success ? '✅' : '❌';
    const statusText = success ? 'Bắt thành công' : 'Đã thoát';
    const colorHex = success ? getColorByRarity(rarity).toString(16).padStart(6, '0') : 'ff0000';

    const caption = [
        `<b>${statusIcon} ${pokeName}</b>`,
        profileName ? `👤 ${profileName}` : '',
        ``,
        `📊 Độ hiếm: <i>${rarityText || 'unknown'}</i>`,
        `📌 ${statusText}`,
        ``,
        `<code>🕐 ${timeStr}</code>`,
    ].join('\n');

    try {
        const res = await fetch(`https://api.telegram.org/bot${botToken}/sendAnimation`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_id: chatId,
                animation: gifUrl,
                caption,
                parse_mode: 'HTML',
            }),
        });
        if (!res.ok) console.error('[TELEGRAM] Lỗi sendAnimation:', res.status, await res.text());
    } catch (e) { console.error('[TELEGRAM] Lỗi sendAnimation:', e.message); }
}

async function testDiscord(opts) {
    const webhookUrl = opts?.webhookUrl || CONFIG.WEBHOOK_URL;
    if (!webhookUrl) return { success: false, error: 'Webhook URL chưa được cấu hình' };
    try {
        const res = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content: '🧪 Test notification from PokeMeow Bot!' }),
        });
        if (!res.ok) {
            const text = await res.text();
            return { success: false, error: `HTTP ${res.status}: ${text.slice(0, 200)}` };
        }
        return { success: true };
    } catch (e) {
        return { success: false, error: e.message };
    }
}

async function testTelegram(opts) {
    const botToken = opts?.botToken || CONFIG.TELEGRAM_BOT_TOKEN;
    const chatId = opts?.chatId || CONFIG.TELEGRAM_CHAT_ID;
    if (!botToken || !chatId) {
        return { success: false, error: 'Telegram Bot Token hoặc Chat ID chưa được cấu hình' };
    }
    try {
        const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: chatId, text: '🧪 Test notification from PokeMeow Bot!' }),
        });
        if (!res.ok) {
            const text = await res.text();
            return { success: false, error: `HTTP ${res.status}: ${text.slice(0, 200)}` };
        }
        return { success: true };
    } catch (e) {
        return { success: false, error: e.message };
    }
}

// ── Captcha auto-fill via Telegram ──────────────────────────────────────

const CAPTCHA_MARKER = '🤖';
let captchaPollInterval = null;
let captchaPollTimeout = null;
let lastUpdateId = 0;
let onCaptchaReply = null;
let onTelegramMessage = null;
let pollGen = 0;
let pollAbortController = null;

async function sendCaptchaToTelegram(imageUrl, profileName, discordUserId) {
    if (CONFIG.TELEGRAM_NOTIFY === false) return;
    const botToken = CONFIG.TELEGRAM_BOT_TOKEN;
    const chatId = CONFIG.TELEGRAM_CHAT_ID;
    if (!botToken || !chatId || !imageUrl) return;
    try {
        const res = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_id: chatId,
                photo: imageUrl,
                caption: `🔴 CAPTCHA\n👤 ${profileName}\n${CAPTCHA_MARKER} ${discordUserId}\nReply tin nhắn này với mã captcha để tự động nhập.`,
            }),
        });
        if (!res.ok) {
            const errText = await res.text().catch(() => '');
            console.error(`[TELEGRAM] sendCaptchaToTelegram thất bại HTTP ${res.status}: ${errText.slice(0, 200)}`);
        }
    } catch (e) { console.error('[TELEGRAM] Lỗi sendCaptchaToTelegram:', e.message); }
}

function parseCaptchaReply(msg) {
    if (!msg || !msg.reply_to_message) return null;
    const caption = msg.reply_to_message.caption || '';
    const i = caption.indexOf(CAPTCHA_MARKER);
    if (i === -1) return null;
    const discordUserId = caption.substring(i + CAPTCHA_MARKER.length).trim().split(/\s+/)[0];
    if (!discordUserId) return null;
    const nameMatch = caption.match(/^👤\s*(.+)/m);
    const profileName = nameMatch ? nameMatch[1].trim() : null;
    return { discordUserId, profileName };
}

let pollFailCount = 0;

const POLL_GAP = 2000;
const CONFLICT_BACKOFF_MS = 3000;
const CONFLICT_BACKOFF_MAX = 15000;

async function pollLoop(gen) {
    if (gen !== pollGen) return;
    pollAbortController = new AbortController();
    const signal = pollAbortController.signal;
    try {
        const botToken = CONFIG.TELEGRAM_BOT_TOKEN;
        if (!botToken) { return; }
        const url = `https://api.telegram.org/bot${botToken}/getUpdates?offset=${lastUpdateId}&timeout=0`;
        const res = await fetch(url, { signal, headers: { 'Connection': 'close' } });
        const data = await res.json();
        if (!data.ok || !data.result) {
            const desc = data?.description || '';
            if (desc.includes('Conflict')) {
                pollFailCount++;
            } else {
                logMsg('[TELEGRAM] Poll fail (' + res.status + '): ' + desc);
            }
            return;
        }
        pollFailCount = 0;
        if (!pollConnected) { pollConnected = true; logMsg('[TELEGRAM] Connected'); }
        if (data.result.length === 0) return;
        let maxOffset = lastUpdateId;
        for (const update of data.result) {
            try {
                const nextOffset = update.update_id + 1;
                if (nextOffset > maxOffset) maxOffset = nextOffset;
                const msg = update.message || update.channel_post;
                if (!msg || !msg.text) continue;
                const text = msg.text.trim();
                if (!text) continue;

                const entry = parseCaptchaReply(msg);
                if (entry) {
                    if (onCaptchaReply) {
                        const p = onCaptchaReply(entry.discordUserId, text);
                        if (p && typeof p.then === 'function') await p;
                    }
                    if (onTelegramMessage) onTelegramMessage(text, entry.discordUserId, entry.profileName);
                } else {
                    if (onTelegramMessage) onTelegramMessage(text, null, null);
                }
            } catch (e) {
                logMsg('[TELEGRAM] Update error: ' + update.update_id + ' ' + e.message);
            }
        }
        lastUpdateId = maxOffset;
    } catch (e) { /* network */ }
    finally {
        if (gen === pollGen) {
            let delay = POLL_GAP;
            if (pollFailCount > 0) {
                delay = Math.min(CONFLICT_BACKOFF_MS * pollFailCount, CONFLICT_BACKOFF_MAX);
            }
            captchaPollTimeout = setTimeout(() => pollLoop(gen), delay);
        }
    }
}

let pollConnected = false;

const POLL_RESTART_DELAY = 2000;

function startCaptchaPolling(captchaHandler, messageHandler, resetOffset = false) {
    onCaptchaReply = captchaHandler;
    onTelegramMessage = messageHandler;
    if (captchaPollInterval) return;
    pollConnected = false;
    pollGen++;
    if (resetOffset) lastUpdateId = 0;
    captchaPollInterval = true;
    if (captchaPollTimeout) clearTimeout(captchaPollTimeout);
    const gen = pollGen;
    const needsDelay = !resetOffset && lastUpdateId > 0;
    const token = CONFIG.TELEGRAM_BOT_TOKEN;
    const masked = token ? token.slice(0, 8) + '...' + token.slice(-4) : 'none';
    logMsg(`[TELEGRAM] Polling starting (gen ${gen}) bot: ${masked} delay: ${needsDelay ? POLL_RESTART_DELAY + 'ms' : 'none'}`);
    captchaPollTimeout = setTimeout(() => pollLoop(gen), needsDelay ? POLL_RESTART_DELAY : 0);
}

function stopCaptchaPolling() {
    captchaPollInterval = null;
    pollGen++;
    if (captchaPollTimeout) {
        clearTimeout(captchaPollTimeout);
        captchaPollTimeout = null;
    }
    if (pollAbortController) {
        pollAbortController.abort();
        pollAbortController = null;
    }
}

async function testTelegramCaptcha(opts) {
    const botToken = opts?.botToken || CONFIG.TELEGRAM_BOT_TOKEN;
    const chatId = opts?.chatId || CONFIG.TELEGRAM_CHAT_ID;
    const profileName = opts?.profileName || 'TestProfile';
    const discordUserId = opts?.discordUserId || 'test';
    if (!botToken || !chatId) {
        return { success: false, error: 'Telegram Bot Token hoặc Chat ID chưa được cấu hình' };
    }
    try {
        const photo = 'https://cdn.discordapp.com/attachments/1106449447933710448/1520322799367880824/1226836177167.png?ex=6a42c0b1&is=6a416f31&hm=6fa47c046683f09cbc69bfaa5a30997edebfa910b52d4fafd679cd571064853b&';
        const res = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_id: chatId,
                photo,
                caption: `🔴 CAPTCHA\n👤 ${profileName}\n${CAPTCHA_MARKER} ${discordUserId}\nReply tin nhắn này với mã captcha để tự động nhập.`,
            }),
        });
        const data = await res.json();
        if (data.ok) return { success: true };
        return { success: false, error: `HTTP ${res.status}: ${JSON.stringify(data).slice(0, 200)}` };
    } catch (e) {
        return { success: false, error: e.message };
    }
}

// ── Zalo Bot (Zalo Bot Platform API) ─────────────────────────────────────

const ZALO_API_BASE = 'https://bot-api.zaloplatforms.com';

async function sendZalo(message, profileName) {
    if (CONFIG.ZALO_NOTIFY === false) return;
    const botToken = CONFIG.ZALO_BOT_TOKEN;
    const userId = CONFIG.ZALO_CHAT_ID;
    if (!botToken || !userId) return;
    const text = profileName ? `👤 ${profileName}\n${message}` : message;
    try {
        const res = await fetch(`${ZALO_API_BASE}/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: userId, text }),
        });
        if (!res.ok) console.error('[ZALO] Lỗi gửi:', res.status, await res.text().catch(() => ''));
    } catch (e) { console.error('[ZALO] Lỗi:', e.message); }
}

async function sendZaloCatch(pokeName, rarity, success, profileName, imageUrl) {
    if (CONFIG.ZALO_NOTIFY === false) return;
    const botToken = CONFIG.ZALO_BOT_TOKEN;
    const userId = CONFIG.ZALO_CHAT_ID;
    if (!botToken || !userId) return;
    const statusIcon = success ? '✅' : '❌';
    const statusText = success ? 'Bắt thành công' : 'Đã thoát';
    const rarityText = (rarity?.split('\n')[0] || '').toLowerCase();
    const timeStr = new Date().toLocaleTimeString('vi-VN');
    const text = [
        `${statusIcon} ${pokeName}`,
        profileName ? `👤 ${profileName}` : '',
        ``,
        `📊 Độ hiếm: ${rarityText || 'unknown'}`,
        `📌 ${statusText}`,
        ``,
        `🕐 ${timeStr}`,
    ].join('\n');
    try {
        const res = await fetch(`${ZALO_API_BASE}/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: userId, text }),
        });
        if (!res.ok) console.error('[ZALO] Lỗi gửi catch:', res.status, await res.text().catch(() => ''));
    } catch (e) { console.error('[ZALO] Lỗi:', e.message); }
}

async function testZalo(opts) {
    const botToken = opts?.botToken || CONFIG.ZALO_BOT_TOKEN;
    const userId = opts?.userId || CONFIG.ZALO_CHAT_ID;
    if (!botToken || !userId) {
        return { success: false, error: 'Zalo Bot Token hoặc User ID chưa được cấu hình' };
    }
    try {
        const res = await fetch(`${ZALO_API_BASE}/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: userId, text: '🧪 Test từ PokeMeow Bot!' }),
        });
        const data = await res.json();
        if (data.error) {
            return { success: false, error: `Zalo API lỗi: ${data.error} - ${data.message || ''}` };
        }
        if (res.ok) return { success: true };
        return { success: false, error: `HTTP ${res.status}: ${JSON.stringify(data).slice(0, 200)}` };
    } catch (e) {
        return { success: false, error: e.message };
    }
}

async function sendCaptchaToZalo(imageUrl, profileName, discordUserId) {
    if (CONFIG.ZALO_NOTIFY === false) return;
    const botToken = CONFIG.ZALO_BOT_TOKEN;
    const chatId = CONFIG.ZALO_CHAT_ID;
    if (!botToken || !chatId || !imageUrl) return;
    try {
        const caption = [
            `🔴 CAPTCHA`,
            `👤 ${profileName}`,
            `${CAPTCHA_MARKER} ${discordUserId}`,
        ].join('\n');
        const res = await fetch(`${ZALO_API_BASE}/bot${botToken}/sendPhoto`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: chatId, photo: imageUrl, caption }),
        });
        if (!res.ok) {
            console.error('[ZALO] Lỗi gửi captcha photo:', res.status, await res.text().catch(() => ''));
        }
    } catch (e) { console.error('[ZALO] Lỗi sendCaptchaToZalo:', e.message); }
}

async function testZaloCaptcha(opts) {
    const botToken = opts?.botToken || CONFIG.ZALO_BOT_TOKEN;
    const chatId = opts?.chatId || CONFIG.ZALO_CHAT_ID;
    const profileName = opts?.profileName || 'TestProfile';
    const discordUserId = opts?.discordUserId || 'test';
    if (!botToken || !chatId) {
        return { success: false, error: 'Zalo Bot Token hoặc Chat ID chưa được cấu hình' };
    }
    try {
        const caption = [
            `🔴 CAPTCHA`,
            `👤 ${profileName}`,
            `${CAPTCHA_MARKER} ${discordUserId}`,
        ].join('\n');
        const photo = 'https://cdn.discordapp.com/attachments/1106449447933710448/1520322799367880824/1226836177167.png?ex=6a42c0b1&is=6a416f31&hm=6fa47c046683f09cbc69bfaa5a30997edebfa910b52d4fafd679cd571064853b&';
        const res = await fetch(`${ZALO_API_BASE}/bot${botToken}/sendPhoto`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: chatId, photo, caption }),
        });
        const data = await res.json();
        if (res.ok && !data.error) return { success: true };
        return { success: false, error: `HTTP ${res.status}: ${JSON.stringify(data).slice(0, 200)}` };
    } catch (e) {
        return { success: false, error: e.message };
    }
}

// ── Zalo Bot Polling ─────────────────────────────────────────────────────

let zaloPollInterval = null;
let zaloPollTimeout = null;
let zaloOnMessage = null;
let zaloPollGen = 0;
let zaloSeenIds = new Set();

const ZALO_POLL_GAP = 2000;

async function zaloPollLoop(gen) {
    if (gen !== zaloPollGen) return;
    const botToken = CONFIG.ZALO_BOT_TOKEN;
    if (!botToken) return;
    try {
        const res = await fetch(`${ZALO_API_BASE}/bot${botToken}/getUpdates`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ timeout: 10 }),
        });
        const data = await res.json();
        if (data.ok && data.result) {
            if (zaloSeenIds.size > 2000) {
                const arr = Array.from(zaloSeenIds);
                zaloSeenIds = new Set(arr.slice(arr.length - 1000));
            }
            const list = Array.isArray(data.result) ? data.result : [data.result];
            for (const item of list) {
                if (!item.message) continue;
                const msg = item.message;
                const msgId = msg.message_id;
                if (!msgId || zaloSeenIds.has(msgId)) continue;
                zaloSeenIds.add(msgId);
                const chatId = msg.chat?.id;
                const text = msg.text || '';
                if (!chatId) continue;

                const entry = parseCaptchaReply(msg);
                if (entry && onCaptchaReply) {
                    const p = onCaptchaReply(entry.discordUserId, text);
                    if (p && typeof p.then === 'function') await p;
                }

                if (zaloOnMessage) {
                    const fromName = msg.from?.display_name || msg.from?.name || '';
                    zaloOnMessage({ chatId, text, fromName, raw: item });
                }
            }
        }
    } catch (e) { /* network */ }
    finally {
        if (gen === zaloPollGen) {
            zaloPollTimeout = setTimeout(() => zaloPollLoop(gen), ZALO_POLL_GAP);
        }
    }
}

function startZaloPolling(messageHandler) {
    zaloOnMessage = messageHandler;
    if (zaloPollInterval) return;
    zaloPollGen++;
    zaloSeenIds = new Set();
    zaloPollInterval = true;
    if (zaloPollTimeout) clearTimeout(zaloPollTimeout);
    const gen = zaloPollGen;
    if (CONFIG.ZALO_BOT_TOKEN) {
        logMsg('[ZALO] Polling started');
        zaloPollTimeout = setTimeout(() => zaloPollLoop(gen), 1000);
    }
}

function stopZaloPolling() {
    zaloPollInterval = null;
    zaloPollGen++;
    if (zaloPollTimeout) {
        clearTimeout(zaloPollTimeout);
        zaloPollTimeout = null;
    }
}

module.exports = { showCaptchaAlert, closeCaptchaAlert, sendWebhook, sendCatchWebhook, sendTelegram, sendTelegramCatch, testDiscord, testTelegram, testTelegramCaptcha, sendCaptchaToTelegram, startCaptchaPolling, stopCaptchaPolling, setLogBuffer, sendZalo, sendZaloCatch, sendCaptchaToZalo, testZalo, testZaloCaptcha, startZaloPolling, stopZaloPolling };
