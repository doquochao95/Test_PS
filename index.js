const { chromium } = require('playwright');
const readline = require('readline');
const path = require('path');
const fs = require('fs');
const { CONFIG, getMaxBall, colorByRarity } = require('./config');
const Stats = require('./stats');
const { setProfile, log, rand, delay, humanType, randomScroll, naturalPause } = require('./human-behavior');
const {
    checkEmbed, tryCatch, clickRod, checkCatchResult,
    checkForCaptcha, checkForBan, readRarityFromEmbed,
    getLastMessages, waitForFishPokemon, injectSidebarCollapse,
} = require('./page-helper');
const { showCaptchaAlert, sendWebhook, sendTelegram } = require('./notifier');

const PROFILE = process.argv.find(a => a.startsWith('--profile='))?.split('=')[1]
    || process.argv[process.argv.indexOf('--profile') + 1]
    || 'default';

const DISPLAY_NAME = PROFILE.includes('@') ? PROFILE.split('@')[0] : PROFILE;

setProfile(PROFILE);

const USER_DATA_DIR = path.resolve(`./pokemeow_user_data/${PROFILE}`);
fs.mkdirSync(USER_DATA_DIR, { recursive: true });

async function startAutoPokemeow() {
    const context = await chromium.launchPersistentContext(USER_DATA_DIR, {
        headless: false,
        channel: 'chrome',
        args: [
            `--app=${CONFIG.TARGET_URL}`,
            '--test-type', '--disable-infobars',
            ...(process.env.WINDOW_X ? [`--window-position=${process.env.WINDOW_X},${process.env.WINDOW_Y}`] : []),
            ...(process.env.WINDOW_W ? [`--window-size=${process.env.WINDOW_W},${process.env.WINDOW_H}`] : ['--start-maximized']),
        ],
        viewport: null,
    });

    const page = context.pages()[0];
    if (!page) { log('⚠️ Không thể mở trang app mode'); return; }

    const state = {
        autoSpawn: false,
        autoFish: false,
        isRunning: false,
        lastSpawn: 0,
        lastFish: 0,
        banServedAt: 0,
        cooldownMultiplier: 1,
        sessionStart: Date.now(),
        breakCancelled: false,
        inBreak: false,
        browserClosed: false,
    };
    let savedState = null;
    let savedLockState = null;
    const messageChanged = { flag: false };
    const stats = new Stats(PROFILE);

    await page.exposeFunction('__onDiscordMutation', () => { messageChanged.flag = true; });
    await page.evaluate(() => {
        const target = document.querySelector('[class*="chat"]') || document.querySelector('[role="application"]');
        if (target) {
            const obs = new MutationObserver(() => window.__onDiscordMutation());
            obs.observe(target, { childList: true, subtree: true, characterData: true });
        }
    });

    const inputSelector = '[role="textbox"]';

    async function clearAndType(text) {
        await page.locator(inputSelector).click();
        await delay(rand(200, 600));
        await page.keyboard.press('Control+a');
        await delay(rand(100, 300));
        await page.keyboard.press('Delete');
        await delay(rand(200, 400));
        await humanType(page, text);
        await delay(rand(200, 500));
        await page.keyboard.press('Enter');
    }

    async function handleCaptcha() {
        if (savedState) return;
        savedState = {
            autoSpawn: state.autoSpawn,
            autoFish: state.autoFish,
        };
        state.autoSpawn = false;
        state.autoFish = false;
        log('🚨 CAPTCHA DETECTED! All auto modes OFF.');
        log('⏳ Đợi captcha được giải, sẽ tự động resume...');
        await sendWebhook('🚨 **CAPTCHA DETECTED!** Bot đã tắt hết auto mode. Vui lòng giải captcha!');
        await sendTelegram('🚨 CAPTCHA DETECTED! Giải captcha trong Discord ngay!');
        showCaptchaAlert(page, DISPLAY_NAME, USER_DATA_DIR);
    }

    async function handleCatchResult(label, data, rarity) {
        const isFishing = label === '[F]';
        await delay(rand(500, 1000));
        const used = await tryCatch(page, rarity, isFishing);
        if (used) {
            await checkCatchResult(page, label, stats);
        } else {
            log(`${label} ⚠️ Không click được nút bắt`);
        }
    }

    async function execSpawn() {
        log('[S] 🌿 Đang săn Pokémon...');
        stats.recordSpawn();
        await clearAndType(CONFIG.SPAWN_COMMAND);
        await randomScroll(page);

        const maxCycles = rand(40, 80);
        let found = false;
        for (let i = 0; i < maxCycles; i++) {
            if (messageChanged.flag) messageChanged.flag = false;
            if (i > 0 && i % 15 === 0) await delay(rand(1500, 4000));
            await delay(rand(400, 700));

            const data = await checkEmbed(page);
            if (!data) continue;

            if (data.full.toLowerCase().includes('captcha') || data.author.toLowerCase().includes('captcha')) {
                await handleCaptcha();
                found = true;
                break;
            }

            const banWait = await checkForBan(page);
            if (banWait === 0) {
                log('[S] ✅ Ban đã hết, tiếp tục...');
                found = true;
                break;
            } else if (banWait) {
                log('[S] ⛔ Đang bị ban, chờ ' + Math.ceil(banWait / 1000) + 's...');
                await delay(banWait + 2000);
                found = true;
                break;
            }

            if (data.pokeName) {
                const rarity = await readRarityFromEmbed(data);
                log(`[S] 🐾 Phát hiện: ${colorByRarity(`${data.pokeName} - ${rarity}`, rarity)}`);
                await handleCatchResult('[S]', data, rarity);
                found = true;
                break;
            }
        }
        if (!found) log('[S] ⚠️ Bot không phản hồi kịp thời.');
    }

    async function execFish() {
        log('[F] 🎣 Đang câu cá...');
        stats.recordFish();
        await clearAndType(CONFIG.FISH_COMMAND);
        await randomScroll(page);

        const maxCycles = rand(40, 80);
        let found = false;
        for (let i = 0; i < maxCycles; i++) {
            if (messageChanged.flag) messageChanged.flag = false;
            if (i > 0 && i % 15 === 0) await delay(rand(1500, 4000));
            await delay(rand(400, 700));

            const data = await checkEmbed(page);
            if (!data) continue;

            if (data.full.toLowerCase().includes('captcha') || data.author.toLowerCase().includes('captcha')) {
                await handleCaptcha();
                found = true;
                break;
            }

            const banWait = await checkForBan(page);
            if (banWait === 0) {
                log('[F] ✅ Ban đã hết, tiếp tục...');
                found = true;
                break;
            } else if (banWait) {
                log('[F] ⛔ Đang bị ban, chờ ' + Math.ceil(banWait / 1000) + 's...');
                await delay(banWait + 2000);
                found = true;
                break;
            }

            const rodClicked = await clickRod(page);
            if (rodClicked) {
                log('[F] 🎣 Cá cắn câu! Đã giựt cần!');
                const fishResult = await waitForFishPokemon(page);
                if (fishResult.type === 'gone') {
                    log('[F] 😞 Pokémon đã thoát!');
                } else if (fishResult.type === 'pokemon') {
                    const { pokeName, footer } = fishResult;
                    log(`[F] 🐟 ${colorByRarity(pokeName, footer)} xuất hiện!`);
                    await handleCatchResult('[F]', fishResult.data, footer);
                } else {
                    log('[F] ⚠️ Pokémon không xuất hiện kịp thời.');
                }
                found = true;
                break;
            }

            if (data.author && data.author.toLowerCase().includes('ocean')) {
                for (let r = 0; r < 10; r++) {
                    await delay(rand(400, 700));
                    if (await clickRod(page)) {
                        log('[F] 🎣 Cá cắn câu! Đã giựt cần!');
                        const fishResult = await waitForFishPokemon(page);
                        if (fishResult.type === 'gone') {
                            log('[F] 😞 Pokémon đã thoát!');
                        } else if (fishResult.type === 'pokemon') {
                            const { pokeName, footer } = fishResult;
                            log(`[F] 🐟 ${colorByRarity(pokeName, footer)} xuất hiện!`);
                            await handleCatchResult('[F]', fishResult.data, footer);
                        } else {
                            log('[F] ⚠️ Pokémon không xuất hiện kịp thời.');
                        }
                        found = true;
                        break;
                    }
                }
                if (!found) {
                    log('[F] 😴 Không có cá cắn câu.');
                    found = true;
                }
                break;
            }

            if (data.content && data.content.toLowerCase().includes('nibble')) {
                log('[F] 😴 Không có cá cắn câu.');
                found = true;
                break;
            }
        }
        if (!found) log('[F] ⚠️ Bot không phản hồi kịp thời.');
    }

    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: false });
    rl.on('line', (line) => {
        const cmd = line.trim().toLowerCase();
        if (cmd === 's') {
            state.autoSpawn = !state.autoSpawn;
            log(`[SETTING] Auto Spawn: ${state.autoSpawn ? 'ON' : 'OFF'}`);
            process.send?.({ type: 'state', autoSpawn: state.autoSpawn, autoFish: state.autoFish });
        } else if (cmd === 'f') {
            state.autoFish = !state.autoFish;
            log(`[SETTING] Auto Fish: ${state.autoFish ? 'ON' : 'OFF'}`);
            process.send?.({ type: 'state', autoSpawn: state.autoSpawn, autoFish: state.autoFish });
        } else if (cmd === 'i') {
            log(`[STATUS] Auto Spawn: ${state.autoSpawn} | Auto Fish: ${state.autoFish}`);
            log(stats.getSummary());
        } else if (cmd === 'c') {
            state.breakCancelled = true;
            if (state.inBreak) log('⏭️ Bỏ qua break, tiếp tục...');
        } else if (cmd === 'e') {
            log('👋 Thoát...');
            stats.save();
            process.exit();
        } else if (cmd === 'h') {
            log('LỆNH:');
            log('  s  — Bật/tắt spawn');
            log('  f  — Bật/tắt fish');
            log('  c  — Thoát break sớm');
            log('  i  — Thông tin & thống kê');
            log('  e  — Thoát');
            log('  h  — Help');
        }
    });

    log('⏳ Đang chờ đăng nhập Discord...');
    try {
        await page.waitForSelector('[role="textbox"]', { timeout: 300000 });
        log('✅ Đã đăng nhập! Bắt đầu tự động.');
        await injectSidebarCollapse(page);
    } catch {
        log('⚠️ Không phát hiện ô chat, kiểm tra lại đăng nhập.');
    }
    log(`Trạng thái: Spawn [${state.autoSpawn}] | Fish [${state.autoFish}]`);
    process.on('SIGINT', async () => {
        log('👋 Graceful shutdown...');
        state.browserClosed = true;
        stats.save();
        await context.close().catch(() => {});
        process.exit();
    });

    process.on('message', async (msg) => {
        if (msg === 'lock') {
            savedLockState = { autoSpawn: state.autoSpawn, autoFish: state.autoFish };
            state.autoSpawn = false;
            state.autoFish = false;
            process.send?.({ type: 'state', autoSpawn: false, autoFish: false });
        } else if (msg && msg.type === 'restoreState') {
            if (savedLockState) {
                state.autoSpawn = savedLockState.autoSpawn;
                state.autoFish = savedLockState.autoFish;
                log(`🔓 Đã restore: Spawn ${state.autoSpawn ? 'ON' : 'OFF'} | Fish ${state.autoFish ? 'ON' : 'OFF'}`);
            }
            savedLockState = null;
            process.send?.({ type: 'state', autoSpawn: state.autoSpawn, autoFish: state.autoFish });
        } else if (msg && msg.type === 'setSpawn') {
            state.autoSpawn = msg.value;
            process.send?.({ type: 'state', autoSpawn: state.autoSpawn, autoFish: state.autoFish });
            log(`[SETTING] Auto Spawn: ${state.autoSpawn ? 'ON' : 'OFF'}`);
        } else if (msg && msg.type === 'setFish') {
            state.autoFish = msg.value;
            process.send?.({ type: 'state', autoSpawn: state.autoSpawn, autoFish: state.autoFish });
            log(`[SETTING] Auto Fish: ${state.autoFish ? 'ON' : 'OFF'}`);
        }
    });

    async function idleHandler() {
        const recentText = await getLastMessages(page, 5);
        const lowerRecent = recentText.toLowerCase();

        if (savedState && lowerRecent.includes('thank you')) {
            state.autoSpawn = savedState.autoSpawn;
            state.autoFish = savedState.autoFish;
            log('✅ CAPTCHA SOLVED! Restored previous state.');
            log(`[STATUS] Auto Spawn: ${state.autoSpawn} | Auto Fish: ${state.autoFish}`);
            if (CONFIG.WEBHOOK_URL) await sendWebhook('✅ Captcha solved, bot resumed!');
            await sendTelegram('✅ Captcha solved! Bot tiếp tục tự động.');
            savedState = null;
        }

        if (savedState && lowerRecent.includes('temporarily banned')) {
            log('❌ CAPTCHA FAILED! Đã bị ban tạm thời.');
            log('⏳ Chờ 900s để tự động resume...');
            if (CONFIG.WEBHOOK_URL) await sendWebhook('❌ Captcha failed, banned for 15min');
            await sendTelegram('❌ Captcha sai! Bị ban 15 phút. Đang chờ tự động resume...');
            await delay(CONFIG.CAPTCHA_BAN_WAIT_MS);
            state.autoSpawn = savedState.autoSpawn;
            state.autoFish = savedState.autoFish;
            log('✅ Đã hết ban, restored previous state.');
            log(`[STATUS] Auto Spawn: ${state.autoSpawn} | Auto Fish: ${state.autoFish}`);
            state.banServedAt = Date.now();
            savedState = null;
        }

        const captcha = await checkForCaptcha(page);
        if (captcha) {
            if (state.banServedAt && Date.now() - state.banServedAt < CONFIG.STALE_CAPTCHA_SKIP_MS) {
                return;
            }
            if (!savedState) await handleCaptcha();
            return;
        }

    }

    function getDynamicCooldown(base) {
        const variance = CONFIG.COOLDOWN_VARIANCE_MIN + Math.random() * (CONFIG.COOLDOWN_VARIANCE_MAX - CONFIG.COOLDOWN_VARIANCE_MIN);
        state.cooldownMultiplier += (Math.random() - 0.48) * 0.05;
        state.cooldownMultiplier = Math.max(0.6, Math.min(2.0, state.cooldownMultiplier));
        return Math.round(base * variance * state.cooldownMultiplier);
    }

    async function safeDelay(ms) {
        const step = 500;
        for (let passed = 0; passed < ms; passed += step) {
            if (state.browserClosed) return;
            if (page.isClosed()) { state.browserClosed = true; return; }
            await delay(Math.min(step, ms - passed));
        }
    }

    while (true) {
        if (state.browserClosed) break;
        try {
            const now = Date.now();

            const sessionElapsed = now - state.sessionStart;
            if (sessionElapsed > rand(CONFIG.SESSION_BREAK_MIN, CONFIG.SESSION_BREAK_MAX)) {
                const breakMs = rand(CONFIG.SESSION_BREAK_DURATION_MIN, CONFIG.SESSION_BREAK_DURATION_MAX);
                log(`[BREAK] 😴 Nghỉ giải lao ${(breakMs / 1000).toFixed(0)}s (gõ c để thoát sớm)...`);
                state.breakCancelled = false;
                state.inBreak = true;
                const checkInterval = 1000;
                for (let elapsed = 0; elapsed < breakMs; elapsed += checkInterval) {
                    if (state.breakCancelled || state.browserClosed) break;
                    await delay(checkInterval);
                }
                state.inBreak = false;
                state.sessionStart = Date.now();
                state.cooldownMultiplier = 1;
                continue;
            }

            if (!state.autoSpawn && !state.autoFish) {
                await idleHandler();
                await safeDelay(rand(800, 1500));
                continue;
            }

            if (state.autoSpawn && !state.isRunning) {
                if (now - state.lastSpawn >= getDynamicCooldown(CONFIG.COOLDOWN.spawn)) {
                    if (Math.random() < CONFIG.SKIP_CYCLE_CHANCE) {
                        state.lastSpawn = now;
                        await safeDelay(rand(3000, 8000));
                        continue;
                    }
                    state.isRunning = true;
                    try {
                        await naturalPause();
                        await execSpawn();
                        state.lastSpawn = Date.now();
                    } finally {
                        state.isRunning = false;
                    }
                    await naturalPause();
                    continue;
                }
            }

            if (state.autoFish && !state.isRunning) {
                if (now - state.lastFish >= getDynamicCooldown(CONFIG.COOLDOWN.fish)) {
                    if (Math.random() < CONFIG.SKIP_CYCLE_CHANCE) {
                        state.lastFish = now;
                        await safeDelay(rand(3000, 8000));
                        continue;
                    }
                    state.isRunning = true;
                    try {
                        await naturalPause();
                        await execFish();
                        state.lastFish = Date.now();
                    } finally {
                        state.isRunning = false;
                    }
                    await naturalPause();
                    continue;
                }
            }

            await safeDelay(rand(500, 1000));
        } catch (err) {
            if (state.browserClosed || err.message?.includes('closed') || err.message?.includes('detached')) {
                state.browserClosed = true;
                log('🛑 Browser đã đóng, thoát...');
                break;
            }
            console.error('Lỗi:', err.message);
        }
    }

    stats.save();
    await context.close().catch(() => {});
    process.exit();
}

startAutoPokemeow().catch(console.error);
