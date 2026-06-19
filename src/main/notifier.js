const { execSync } = require('child_process');
const { CONFIG } = require('./config');
const { log } = require('./human-behavior');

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
    try {
        execSync(script, { shell: 'powershell', timeout: 0 });
    } catch (e) {
        log('[ALERT] Không thể hiện popup:', e.message);
    }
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

async function sendTelegram(message) {
    if (CONFIG.TELEGRAM_NOTIFY === false) return;
    const botToken = CONFIG.TELEGRAM_BOT_TOKEN;
    const chatId = CONFIG.TELEGRAM_CHAT_ID;
    if (!botToken || !chatId) return;
    try {
        await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: chatId, text: message }),
        });
    } catch { }
}

async function sendTelegramCatch(pokeName, rarity, success) {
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
        ``,
        `📊 Độ hiếm: <i>${rarityText || 'unknown'}</i>`,
        `📌 ${statusText}`,
        ``,
        `<code>🕐 ${timeStr}</code>`,
    ].join('\n');

    try {
        await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_id: chatId,
                photo: gifUrl,
                caption,
                parse_mode: 'HTML',
            }),
        });
    } catch { }
}

module.exports = { showCaptchaAlert, sendWebhook, sendCatchWebhook, sendTelegram, sendTelegramCatch };
