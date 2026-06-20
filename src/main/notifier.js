const { exec } = require('child_process');
const { CONFIG } = require('./config');
const { log } = require('./human-behavior');

const captchaAlertProcesses = new Map();

async function showCaptchaAlert(page, profile = '', userDataDir = '') {
    const dir = userDataDir;
    let hintPid = 0;
    try {
        const browser = page.context().browser();
        if (browser && browser.process) hintPid = (browser.process()?.pid) || 0;
    } catch { }

    const escapedDir = dir.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const script = `
        Add-Type -AssemblyName System.Windows.Forms;
        Add-Type -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h, int s);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern void SwitchToThisWindow(IntPtr h, bool a);
'@ -Name "W" -Namespace W -PassThru | Out-Null;
        function Activate($h) {
            if ($h -eq [IntPtr]::Zero) { return $false }
            [W.W]::ShowWindowAsync($h, 9) | Out-Null;
            [W.W]::SwitchToThisWindow($h, $true) | Out-Null;
            [W.W]::SetForegroundWindow($h) | Out-Null;
            [W.W]::ShowWindowAsync($h, 3) | Out-Null;
            return $true
        }
        [System.Console]::Beep(800, 300);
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
        if (${hintPid} -ne 0) { try { $ok = Activate((Get-Process -Id ${hintPid}).MainWindowHandle) } catch {} }
        if (-not $ok) {
            Get-CimInstance Win32_Process -Filter "name='chrome.exe'" | Where-Object { $_.CommandLine -match [regex]::Escape('${escapedDir}') } | Select-Object -First 1 | ForEach-Object {
                $ok = Activate((Get-Process -Id $_.ProcessId).MainWindowHandle)
            }
        }
        if (-not $ok) { $wshell.AppActivate("Discord") }
        if (-not $ok) { $wshell.AppActivate("Chrome") }
    `;
    const child = exec(script, { shell: 'powershell' }, (e) => {
        if (e) log('[ALERT] Không thể hiện popup:', e.message);
        if (profile) captchaAlertProcesses.delete(profile);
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
        Add-Type @"
        using System;
        using System.Runtime.InteropServices;
        public class WA {
            [DllImport("user32.dll")] public static extern IntPtr FindWindow(string c, string w);
            [DllImport("user32.dll")] public static extern int SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
        }
"@
        $h = [WA]::FindWindow([System.DBNull]::Value, "🚨 CAPTCHA: ${profileName}");
        if ($h -ne [IntPtr]::Zero) { [WA]::SendMessage($h, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) }
    `;
    exec(script, { shell: 'powershell' });
}

const POKEMON_GIF_BASE = 'https://play.pokemonshowdown.com/sprites/ani';

function getPokemonGifUrl(name) {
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

async function sendCatchWebhook(pokeName, rarity, success, discordUserId) {
    if (!CONFIG.WEBHOOK_URL || CONFIG.DISCORD_NOTIFY === false) return;
    const gifUrl = getPokemonGifUrl(pokeName);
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

async function sendTelegramCatch(pokeName, rarity, success, profileName) {
    if (CONFIG.TELEGRAM_NOTIFY === false) return;
    const botToken = CONFIG.TELEGRAM_BOT_TOKEN;
    const chatId = CONFIG.TELEGRAM_CHAT_ID;
    if (!botToken || !chatId) return;

    const gifUrl = getPokemonGifUrl(pokeName);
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

const captchaMessageMap = new Map();
let captchaPollInterval = null;
let captchaPollTimeout = null;
let lastUpdateId = 0;
let onCaptchaReply = null;

async function sendCaptchaToTelegram(screenshotBuffer, profileName, idx) {
    if (CONFIG.TELEGRAM_NOTIFY === false) return;
    const botToken = CONFIG.TELEGRAM_BOT_TOKEN;
    const chatId = CONFIG.TELEGRAM_CHAT_ID;
    if (!botToken || !chatId) return;
    try {
        const formData = new FormData();
        formData.append('chat_id', chatId);
        const blob = new Blob([screenshotBuffer], { type: 'image/png' });
        formData.append('photo', blob, `captcha_${idx}_${Date.now()}.png`);
        formData.append('caption', `👤 ${profileName}\n🔴 CAPTCHA\nReply tin nhắn này với mã captcha để tự động nhập.`);
        const res = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
            method: 'POST', body: formData,
        });
        const data = await res.json();
        if (data.ok && data.result?.message_id) {
            captchaMessageMap.set(data.result.message_id, { idx, profileName, timestamp: Date.now() });
            for (const [mid, entry] of captchaMessageMap) {
                if (Date.now() - entry.timestamp > 600000) captchaMessageMap.delete(mid);
            }
        } else if (!data.ok) {
            console.error('[TELEGRAM] Lỗi sendCaptchaPhoto:', data);
        }
    } catch (e) { console.error('[TELEGRAM] Lỗi sendCaptchaToTelegram:', e.message); }
}

async function pollLoop() {
    try {
        const botToken = CONFIG.TELEGRAM_BOT_TOKEN;
        if (!botToken) return;
        const url = `https://api.telegram.org/bot${botToken}/getUpdates?offset=${lastUpdateId}&timeout=5`;
        const res = await fetch(url);
        const data = await res.json();
        if (!data.ok || !data.result) return;
        for (const update of data.result) {
            lastUpdateId = Math.max(lastUpdateId, update.update_id + 1);
            const msg = update.message || update.channel_post;
            if (!msg || !msg.text || !msg.reply_to_message) continue;
            const repliedId = msg.reply_to_message.message_id;
            const entry = captchaMessageMap.get(repliedId);
            if (!entry) continue;
            const code = msg.text.trim();
            if (!code) continue;
            if (onCaptchaReply) onCaptchaReply(entry.idx, code, entry.profileName);
            captchaMessageMap.delete(repliedId);
        }
    } catch (e) { console.error('[TELEGRAM] Polling error:', e.message); }
    captchaPollTimeout = setTimeout(pollLoop, 2000);
}

function startCaptchaPolling(handler) {
    onCaptchaReply = handler;
    if (captchaPollInterval) return;
    lastUpdateId = 0;
    captchaPollInterval = true;
    if (captchaPollTimeout) clearTimeout(captchaPollTimeout);
    captchaPollTimeout = setTimeout(pollLoop, 0);
}

function stopCaptchaPolling() {
    captchaPollInterval = null;
    if (captchaPollTimeout) {
        clearTimeout(captchaPollTimeout);
        captchaPollTimeout = null;
    }
}

module.exports = { showCaptchaAlert, closeCaptchaAlert, sendWebhook, sendCatchWebhook, sendTelegram, sendTelegramCatch, testDiscord, testTelegram, sendCaptchaToTelegram, startCaptchaPolling, stopCaptchaPolling };
