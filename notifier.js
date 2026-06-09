const { execSync } = require('child_process');
const { CONFIG } = require('./config');
const { log } = require('./human-behavior');

async function showCaptchaAlert(page) {
    const userDataDir = CONFIG.USER_DATA_DIR;
    let hintPid = 0;
    try {
        const browser = page.context().browser();
        if (browser && browser.process) hintPid = (browser.process()?.pid) || 0;
    } catch { }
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
            "🚨 CAPTCHA DETECTED!\\nBot đã tự động tắt hết auto mode.\\nVui lòng giải captcha trong Discord ngay!",
            "🚨 CAPTCHA ALERT",
            [System.Windows.Forms.MessageBoxButtons]::OK,
            [System.Windows.Forms.MessageBoxIcon]::Warning,
            [System.Windows.Forms.MessageBoxDefaultButton]::Button1,
            [System.Windows.Forms.MessageBoxOptions]::DefaultDesktopOnly
        );
        Start-Sleep -Milliseconds 300;
        $wshell = New-Object -ComObject WScript.Shell;
        $wshell.SendKeys("%");
        Start-Sleep -Milliseconds 200;
        $ok = $false;
        if (${hintPid} -ne 0) { try { $ok = Activate((Get-Process -Id ${hintPid}).MainWindowHandle) } catch {} }
        if (-not $ok) {
            Get-WmiObject Win32_Process -Filter "name='chrome.exe'" | Where-Object { $_.CommandLine -match [regex]::Escape('${userDataDir}') } | Select-Object -First 1 | ForEach-Object {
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

async function sendWebhook(message) {
    if (!CONFIG.WEBHOOK_URL) return;
    let content = message;
    if (CONFIG.DISCORD_USER_ID) {
        content = `<@${CONFIG.DISCORD_USER_ID}> ${message}`;
    }
    try {
        await fetch(CONFIG.WEBHOOK_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content }),
        });
    } catch { }
}

module.exports = { showCaptchaAlert, sendWebhook };
