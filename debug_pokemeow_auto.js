const { chromium } = require('playwright');
const readline = require('readline');

function ts() {
    return new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}
function log(...args) {
    console.log(`[${ts()}]`, ...args);
}
const rand = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
const delay = (ms) => new Promise(r => setTimeout(r, ms));
let catchCount = 0;
let restThreshold = rand(30, 60);
const humanType = async (page, text) => {
    for (const ch of text) {
        await page.keyboard.type(ch, { delay: rand(200, 600) });
    }
};
const humanMove = async (page, locator) => {
    try {
        const box = await locator.boundingBox();
        if (box) {
            await page.mouse.move(box.x + rand(5, box.width - 5), box.y + rand(5, box.height - 5), { steps: rand(8, 20) });
            await delay(rand(200, 600));
        }
    } catch { }
};
const R = (t, r, g, b) => `\x1b[38;2;${r};${g};${b}m${t}\x1b[0m`;
const PC = (n, r) => {
    const m = [['legendary',160,7,248],['shiny',255,153,204],['super rare',248,244,7],['rare',251,138,8],['uncommon',19,181,231],['common',8,85,251]];
    const l = (r||'').toLowerCase();
    for (const [k,...c] of m) if (l.includes(k)) return R(n,...c);
    return R(n,234,37,11);
};
async function showCaptchaAlert(page) {
    const { execSync } = require('child_process');
    const path = require('path');
    const userDataDir = path.resolve(USER_DATA_DIR);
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
            "🚨 CAPTCHA DETECTED!\nBot đã tự động tắt hết auto mode.\nVui lòng giải captcha trong Discord ngay!",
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
async function getLastMessages(page, n) {
    return await page.evaluate((count) => {
        return Array.from(document.querySelectorAll('[role="article"]'))
            .slice(-count)
            .map(a => a.textContent?.trim() || '')
            .join('\n---\n');
    }, n);
}
async function hasTextInMessages(page, text, n) {
    const msgs = await getLastMessages(page, n);
    return msgs.toLowerCase().includes(text.toLowerCase());
}

async function tryCatch(page, maxBall) {
    const hierarchy = ['pokeball', 'greatball', 'ultraball', 'premierball', 'masterball'];
    const maxIdx = hierarchy.indexOf(maxBall);
    const allowed = hierarchy.slice(0, maxIdx + 1).reverse();
    for (const ball of allowed) {
        const btn = page.locator(`button:not([disabled]):has(img[alt*="${ball}"])`).last();
        if (await btn.count() > 0) {
            try {
                await humanMove(page, btn);
                await btn.click({ timeout: 3000 });
                return ball;
            } catch { }
        }
    }
    return null;
}

async function clickRod(page) {
    const msg = page.locator('[role="article"]').last();
    const btn = msg.locator('button:not([disabled])').last();
    if (await btn.count() > 0) {
        try {
            await humanMove(page, btn);
            await btn.click({ timeout: 3000 });
            return true;
        } catch { }
    }
    return false;
}

async function waitPokemon(page, autoCatch) {
    for (let j = 0; j < 30; j++) {
        await delay(rand(400, 700));
        const poke = await checkEmbed(page);
        if (poke && poke.author) {
            if (poke.full.toLowerCase().includes('got away')) {
                log('[F] 😞 Pokémon đã thoát!');
                return true;
            }
            if (poke.footer && poke.footer.includes('Balls left') && poke.pokeName && poke.author.toLowerCase().includes('wild')) {
                log(`[F] 🐟 ${PC(poke.pokeName, poke.footer)} xuất hiện!`);
                if (autoCatch) {
                    await delay(rand(1000, 2000));
                    const used = await tryCatch(page, 'pokeball');
                    if (used) {
                        await checkCatchResult(page, '[F]');
                    } else {
                        log(`[F] ⚠️ Không click được nút bắt`);
                    }
                } else {
                    log(`[F] ${PC(poke.pokeName, poke.footer)} -> [AUTO-CATCH OFF]`);
                }
                return true;
            }
        }
    }
    log('[F] ⚠️ Pokémon không xuất hiện kịp thời.');
    return false;
}

async function checkCatchResult(page, label) {
    for (let j = 0; j < 50; j++) {
        await delay(rand(400, 700));
        const data = await checkEmbed(page);
        if (data) {
            const full = data.full;
            if (full.includes('Great work') || full.includes('You caught a')) {
                log(`${label} ✅ Bắt thành công ${PC(data.pokeName, data.footer)}!`);
                catchCount++;
                if (catchCount >= restThreshold) {
                    const restSec = rand(120, 240);
                    log(`[REST] 😴 Đã bắt ${catchCount} con, nghỉ ${restSec}s...`);
                    await delay(restSec * 1000);
                    catchCount = 0;
                    restThreshold = rand(30, 60);
                }
                return true;
            }
            if (full.includes('broke out') || full.includes('got away')) {
                log(`${label} ❌ ${PC(data.pokeName, data.footer)} đã thoát!`);
                return false;
            }
        }
    }
    log(`${label} ⚠️ Không xác định được kết quả bắt.`);
    return null;
}

async function checkEmbed(page) {
    return await page.evaluate(() => {
        const msgs = document.querySelectorAll('[role="article"]');
        const msg = msgs.length > 0 ? msgs[msgs.length - 1] : null;
        if (!msg) return null;
        const embed = msg.querySelector('article[class*="embedFull"]');
        if (!embed) return null;
        const desc = embed.querySelector('[class*="embedDescription"]');
        const author = embed.querySelector('[class*="embedAuthorName"]');
        const footer = embed.querySelector('[class*="embedFooterText"]');
        const nameEl = desc?.querySelector('strong:last-of-type');
        return {
            content: desc?.textContent || '',
            footer: footer?.textContent || '',
            full: embed.textContent,
            author: author?.textContent || '',
            pokeName: nameEl?.textContent?.trim() || ''
        };
    });
}

const USER_DATA_DIR = './pokemeow_user_data';
const TARGET_URL = 'https://discord.com/channels/@me';
const SPAWN_COMMAND = ';p o k e m o n';
const FISH_COMMAND = ';f i s h i n g';

let state = { autoSpawn: true, autoCatch: true, autoFish: false, isRunning: false, lastSpawn: Date.now(), lastFish: Date.now() };
let savedState = null;
const COOLDOWN = { spawn: 10000, fish: 25000 };

async function startAutoPokemeow() {
    const context = await chromium.launchPersistentContext(USER_DATA_DIR, {
        headless: false,
        channel: 'chrome',
        args: ['--start-maximized']
    });

    const page = await context.newPage();
    await page.goto(TARGET_URL);

    log('\n--- Pokemeow GLOBAL-AUTO (NO FILTERS) ---');
    log('LỆNH: "s" (spawn) | "c" (catch) | "f" (fish) | "i" (info) | "e" (exit)');
    log(`Trạng thái: Spawn [${state.autoSpawn}] | Catch [${state.autoCatch}] | Fish [${state.autoFish}]\n`);

    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: false });
    rl.on('line', (line) => {
        const cmd = line.trim().toLowerCase();
        if (cmd === 's') { state.autoSpawn = !state.autoSpawn; log(`\n[SETTING] Auto Spawn: ${state.autoSpawn ? 'ON' : 'OFF'}`); }
        else if (cmd === 'c') { state.autoCatch = !state.autoCatch; log(`\n[SETTING] Auto Catch: ${state.autoCatch ? 'ON' : 'OFF'}`); }
        else if (cmd === 'f') { state.autoFish = !state.autoFish; log(`\n[SETTING] Auto Fish: ${state.autoFish ? 'ON' : 'OFF'}`); }
        else if (cmd === 'i') { log(`\n[STATUS] Auto Spawn: ${state.autoSpawn} | Auto Catch: ${state.autoCatch} | Auto Fish: ${state.autoFish}`); }
        else if (cmd === 'e') { process.exit(); }
    });

    const inputSelector = '[role="textbox"]';

    const getBanWait = async () => {
        const text = await getLastMessages(page, 1);
        if (!text) return null;
        if (text.includes('You can now catch')) return 0;
        const m = text.match(/until\s+(.+?)\s+to catch/);
        if (!m) return null;
        const banUntil = new Date(m[1].replace(' at ', ' '));
        const wait = banUntil.getTime() - Date.now();
        return wait > 0 ? wait : 0;
    };

    const execFish = async () => {
        log('[F] 🎣 Đang câu cá...');
        await delay(rand(500, 1500));
        await page.locator(inputSelector).click();
        await delay(rand(200, 600));
        await page.keyboard.press('Control+a');
        await delay(rand(400, 1200));
        await page.keyboard.press('Delete');
        await delay(rand(300, 900));
        await humanType(page, FISH_COMMAND);
        await delay(rand(400, 1200));
        await page.keyboard.press('Enter');

        let found = false;
        for (let i = 0; i < 30; i++) {
            await delay(rand(400, 700));
            const data = await checkEmbed(page);

            if (data && (data.full.toLowerCase().includes('captcha') || data.author.toLowerCase().includes('captcha'))) {
                savedState = { autoSpawn: state.autoSpawn, autoCatch: state.autoCatch, autoFish: state.autoFish };
                state.autoSpawn = false;
                state.autoCatch = false;
                state.autoFish = false;
                log('\n🚨 CAPTCHA DETECTED! All auto modes OFF.\n');
                log('⏳ Đợi captcha được giải, sẽ tự động resume...\n');
                showCaptchaAlert(page);
                found = true;
                break;
            }

            const banWait = await getBanWait();
            if (banWait === 0) {
                log('[F] ✅ Ban đã hết, tiếp tục...');
                found = true;
                break;
            } else if (banWait) {
                log('[F] ⛔ Đang bị ban, chờ ' + Math.ceil(banWait / 1000) + 's...');
                await new Promise(r => setTimeout(r, banWait + 2000));
                found = true;
                break;
            }

            const rodClicked = await clickRod(page);
            if (rodClicked) {
                log('[F] 🎣 Cá cắn câu! Đã giựt cần!');
                found = await waitPokemon(page, state.autoCatch);
                break;
            }

            if (data && data.content && data.content.toLowerCase().includes('nibble')) {
                log('[F] 😴 Không có cá cắn câu.');
                found = true;
                break;
            }

            if (data && data.author && data.author.toLowerCase().includes('ocean')) {
                for (let r = 0; r < 10; r++) {
                    await delay(rand(400, 700));
                    const rClicked = await clickRod(page);
                    if (rClicked) {
                        log('[F] 🎣 Cá cắn câu! Đã giựt cần!');
                        found = await waitPokemon(page, state.autoCatch);
                        break;
                    }
                }
                if (!found) {
                    log('[F] 😴 Không có cá cắn câu.');
                    found = true;
                }
                break;
            }
        }
        if (!found) log('[F] ⚠️ Bot không phản hồi kịp thời.');
    };

    const execSpawn = async () => {
        log('[S] 🌿 Đang săn Pokémon...');
        await delay(rand(500, 1500));
        await page.locator(inputSelector).click();
        await delay(rand(200, 500));
        await page.keyboard.press('Control+a');
        await delay(rand(100, 300));
        await page.keyboard.press('Delete');
        await delay(rand(200, 400));
        await humanType(page, SPAWN_COMMAND);
        await delay(rand(200, 500));
        await page.keyboard.press('Enter');

        let foundAnyReply = false;
        for (let i = 0; i < 30; i++) {
            await delay(rand(400, 700));
            const data = await checkEmbed(page);

            if (data && (data.full.toLowerCase().includes('captcha') || data.author.toLowerCase().includes('captcha'))) {
                savedState = { autoSpawn: state.autoSpawn, autoCatch: state.autoCatch, autoFish: state.autoFish };
                state.autoSpawn = false;
                state.autoCatch = false;
                state.autoFish = false;
                log('\n🚨 CAPTCHA DETECTED! All auto modes OFF.\n');
                log('⏳ Đợi captcha được giải, sẽ tự động resume...\n');
                showCaptchaAlert(page);
                foundAnyReply = true;
                break;
            }

            const banWait = await getBanWait();
            if (banWait === 0) {
                log('[S] ✅ Ban đã hết, tiếp tục...');
                foundAnyReply = true;
                break;
            } else if (banWait) {
                log('[S] ⛔ Đang bị ban, chờ ' + Math.ceil(banWait / 1000) + 's...');
                await new Promise(r => setTimeout(r, banWait + 2000));
                foundAnyReply = true;
                break;
            }

            if (data && data.pokeName) {
                const firstLine = data.footer.split('\n')[0].trim();
                const logStr = `🐾 Phát hiện: ${PC(`${data.pokeName} - ${firstLine}`, data.footer)}`;
                log(`[S] ${logStr}`);

                if (state.autoCatch) {
                    await delay(rand(1000, 2000));
                    let maxBall = 'masterball';
                    const low = firstLine.toLowerCase();
                    if (low.includes('common') || low.includes('uncommon')) maxBall = 'pokeball';
                    else if (low.includes('super')) maxBall = 'ultraball';
                    else if (low.includes('rare') && !low.includes('ultra')) maxBall = 'greatball';

                    const used = await tryCatch(page, maxBall);
                    if (used) {
                        await checkCatchResult(page, '[S]');
                    } else {
                        log(`[S] ⚠️ Không click được nút`);
                    }
                } else {
                    log(`[S] ${logStr} -> [AUTO-CATCH OFF]`);
                }
                foundAnyReply = true;
                break;
            }
        }
        if (!foundAnyReply) log('[S] ⚠️ Bot không phản hồi kịp thời.');
    };

    while (true) {
        try {
            const now = Date.now();

            if (!state.autoSpawn && !state.autoFish) {
                const solved = await hasTextInMessages(page, 'Thank you', 5);
                if (savedState && solved) {
                    state.autoSpawn = savedState.autoSpawn;
                    state.autoCatch = savedState.autoCatch;
                    state.autoFish = savedState.autoFish;
                    log('\n✅ CAPTCHA SOLVED! Restored previous state.\n');
                    log(`[STATUS] Auto Spawn: ${state.autoSpawn} | Auto Catch: ${state.autoCatch} | Auto Fish: ${state.autoFish}\n`);
                    savedState = null;
                }

                const banned = await hasTextInMessages(page, 'temporarily banned', 1);
                if (savedState && banned) {
                    log('\n❌ CAPTCHA FAILED! Đã bị ban tạm thời.\n');
                    log('⏳ Chờ 900s để tự động resume...\n');
                    await new Promise(r => setTimeout(r, 900000));
                    state.autoSpawn = savedState.autoSpawn;
                    state.autoCatch = savedState.autoCatch;
                    state.autoFish = savedState.autoFish;
                    log('\n✅ Đã hết ban, restored previous state.\n');
                    log(`[STATUS] Auto Spawn: ${state.autoSpawn} | Auto Catch: ${state.autoCatch} | Auto Fish: ${state.autoFish}\n`);
                    state.banServedAt = Date.now();
                    savedState = null;
                }

                const data = await checkEmbed(page);
                if (data && (data.full.toLowerCase().includes('captcha') || data.author.toLowerCase().includes('captcha'))) {
                    if (state.banServedAt && Date.now() - state.banServedAt < 10000) {
                        // skip stale captcha embed right after ban
                    } else if (!savedState) {
                        savedState = { autoSpawn: state.autoSpawn, autoCatch: state.autoCatch, autoFish: state.autoFish };
                        state.autoSpawn = false;
                        state.autoCatch = false;
                        state.autoFish = false;
                        log('\n🚨 CAPTCHA DETECTED! All auto modes OFF.\n');
                        log('⏳ Đợi captcha được giải, sẽ tự động resume...\n');
                        showCaptchaAlert();
                    }
                } else if (data && data.pokeName) {
                    const firstLine = data.footer.split('\n')[0].trim();
                    const logStr = `🐾 Phát hiện: ${PC(`${data.pokeName} - ${firstLine}`, data.footer)}`;
                    log(`[S] ${logStr}`);
                    if (state.autoCatch) {
                        await delay(rand(1000, 2000));
                        let maxBall = 'masterball';
                        const low = firstLine.toLowerCase();
                        if (low.includes('common') || low.includes('uncommon')) maxBall = 'pokeball';
                        else if (low.includes('super')) maxBall = 'ultraball';
                        else if (low.includes('rare') && !low.includes('ultra')) maxBall = 'greatball';
                        const used = await tryCatch(page, maxBall);
                        if (used) {
                            await checkCatchResult(page, '[S]');
                        } else {
                            log(`[S] ⚠️ Không click được nút`);
                        }
                    } else {
                        log(`[S] ${logStr} -> [AUTO-CATCH OFF]`);
                    }
                }

                await delay(rand(800, 1500));
                continue;
            }

            if (state.autoSpawn && !state.isRunning) {
                const elapsed = now - state.lastSpawn;
                if (elapsed >= COOLDOWN.spawn + rand(1000, 8000)) {
                    state.isRunning = true;
                    await execSpawn();
                    state.lastSpawn = Date.now();
                    state.isRunning = false;
                    if (Math.random() < 0.15) await delay(rand(3000, 8000));
                    continue;
                }
            }

            if (state.autoFish && !state.isRunning) {
                const elapsed = now - state.lastFish;
                if (elapsed >= COOLDOWN.fish + rand(1000, 8000)) {
                    state.isRunning = true;
                    await execFish();
                    state.lastFish = Date.now();
                    state.isRunning = false;
                    if (Math.random() < 0.15) await delay(rand(3000, 8000));
                    continue;
                }
            }

            await delay(rand(400, 900));
        } catch (err) { console.error('Lỗi:', err.message); }
    }
}

startAutoPokemeow().catch(console.error);
