const { chromium } = require('playwright');
const readline = require('readline');
const { CONFIG, getMaxBall, colorByRarity } = require('./config');
const Stats = require('./stats');
const { log, rand, delay, humanType, randomScroll, naturalPause } = require('./human-behavior');
const {
    checkEmbed, tryCatch, clickRod, checkCatchResult,
    checkForCaptcha, checkForBan, readRarityFromEmbed,
    hasTextInMessages,
} = require('./page-helper');
const { showCaptchaAlert, sendWebhook } = require('./notifier');

async function startAutoPokemeow() {
    const context = await chromium.launchPersistentContext(CONFIG.USER_DATA_DIR, {
        headless: false,
        channel: 'chrome',
        args: ['--start-maximized'],
    });

    const page = await context.newPage();
    await page.goto(CONFIG.TARGET_URL);

    const state = {
        autoSpawn: true,
        autoCatch: true,
        autoFish: false,
        isRunning: false,
        lastSpawn: 0,
        lastFish: 0,
        banServedAt: 0,
        cooldownMultiplier: 1,
        sessionStart: Date.now(),
    };
    let savedState = null;
    let catchCount = 0;
    let restThreshold = rand(CONFIG.CATCH_REST.thresholdMin, CONFIG.CATCH_REST.thresholdMax);
    const messageChanged = { flag: false };
    const stats = new Stats();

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
            autoCatch: state.autoCatch,
            autoFish: state.autoFish,
        };
        state.autoSpawn = false;
        state.autoCatch = false;
        state.autoFish = false;
        log('\n🚨 CAPTCHA DETECTED! All auto modes OFF.\n');
        log('⏳ Đợi captcha được giải, sẽ tự động resume...\n');
        showCaptchaAlert(page);
        sendWebhook('🚨 **CAPTCHA DETECTED!** Bot đã tắt hết auto mode. Vui lòng giải captcha!');
    }

    async function maybeRest() {
        if (catchCount < restThreshold) return;
        const restSec = rand(CONFIG.CATCH_REST.durationMin, CONFIG.CATCH_REST.durationMax);
        log(`[REST] 😴 Đã bắt ${catchCount} con, nghỉ ${restSec}s...`);
        await delay(restSec * 1000);
        catchCount = 0;
        restThreshold = rand(CONFIG.CATCH_REST.thresholdMin, CONFIG.CATCH_REST.thresholdMax);
    }

    async function handleCatchResult(label, data, rarity) {
        if (!state.autoCatch) {
            log(`${label} ${colorByRarity(data.pokeName || '', rarity)} -> [AUTO-CATCH OFF]`);
            return;
        }
        await delay(rand(1000, 2000));
        const used = await tryCatch(page, rarity);
        if (used) {
            const result = await checkCatchResult(page, label, stats);
            if (result === true) {
                catchCount++;
                await maybeRest();
            }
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
                for (let j = 0; j < 30; j++) {
                    if (messageChanged.flag) messageChanged.flag = false;
                    await delay(rand(400, 700));
                    const poke = await checkEmbed(page);
                    if (!poke || !poke.author) continue;
                    if (poke.full.toLowerCase().includes('got away')) {
                        log('[F] 😞 Pokémon đã thoát!');
                        found = true;
                        break;
                    }
                    if (poke.footer && poke.footer.includes('Balls left') && poke.pokeName && poke.author.toLowerCase().includes('wild')) {
                        const rarity = await readRarityFromEmbed(poke);
                        log(`[F] 🐟 ${colorByRarity(poke.pokeName, rarity)} xuất hiện!`);
                        await handleCatchResult('[F]', poke, rarity);
                        found = true;
                        break;
                    }
                }
                if (!found) {
                    log('[F] ⚠️ Pokémon không xuất hiện kịp thời.');
                    found = true;
                }
                break;
            }

            if (data.author && data.author.toLowerCase().includes('ocean')) {
                for (let r = 0; r < 10; r++) {
                    await delay(rand(400, 700));
                    if (await clickRod(page)) {
                        log('[F] 🎣 Cá cắn câu! Đã giựt cần!');
                        for (let j = 0; j < 30; j++) {
                            if (messageChanged.flag) messageChanged.flag = false;
                            await delay(rand(400, 700));
                            const poke = await checkEmbed(page);
                            if (!poke || !poke.author) continue;
                            if (poke.full.toLowerCase().includes('got away')) {
                                log('[F] 😞 Pokémon đã thoát!');
                                found = true;
                                break;
                            }
                            if (poke.footer && poke.footer.includes('Balls left') && poke.pokeName && poke.author.toLowerCase().includes('wild')) {
                                const rarity = await readRarityFromEmbed(poke);
                                log(`[F] 🐟 ${colorByRarity(poke.pokeName, rarity)} xuất hiện!`);
                                await handleCatchResult('[F]', poke, rarity);
                                found = true;
                                break;
                            }
                        }
                        if (!found) log('[F] ⚠️ Pokémon không xuất hiện kịp thời.');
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
            log(`\n[SETTING] Auto Spawn: ${state.autoSpawn ? 'ON' : 'OFF'}`);
        } else if (cmd === 'c') {
            state.autoCatch = !state.autoCatch;
            log(`\n[SETTING] Auto Catch: ${state.autoCatch ? 'ON' : 'OFF'}`);
        } else if (cmd === 'f') {
            state.autoFish = !state.autoFish;
            log(`\n[SETTING] Auto Fish: ${state.autoFish ? 'ON' : 'OFF'}`);
        } else if (cmd === 'i') {
            log(`\n[STATUS] Auto Spawn: ${state.autoSpawn} | Auto Catch: ${state.autoCatch} | Auto Fish: ${state.autoFish}`);
            log(stats.getSummary());
        } else if (cmd === 'e') {
            log('👋 Thoát...');
            stats.save();
            process.exit();
        }
    });

    log('\n--- Pokemeow GLOBAL-AUTO (NO FILTERS) ---');
    log('LỆNH: "s" (spawn) | "c" (catch) | "f" (fish) | "i" (info) | "e" (exit)');
    log(`Trạng thái: Spawn [${state.autoSpawn}] | Catch [${state.autoCatch}] | Fish [${state.autoFish}]\n`);

    process.on('SIGINT', async () => {
        log('\n👋 Graceful shutdown...');
        stats.save();
        await context.close().catch(() => {});
        process.exit();
    });

    async function idleHandler() {
        const solved = await hasTextInMessages(page, 'Thank you', 5);
        if (savedState && solved) {
            state.autoSpawn = savedState.autoSpawn;
            state.autoCatch = savedState.autoCatch;
            state.autoFish = savedState.autoFish;
            log('\n✅ CAPTCHA SOLVED! Restored previous state.\n');
            log(`[STATUS] Auto Spawn: ${state.autoSpawn} | Auto Catch: ${state.autoCatch} | Auto Fish: ${state.autoFish}\n`);
            if (CONFIG.WEBHOOK_URL) sendWebhook('✅ Captcha solved, bot resumed!');
            savedState = null;
        }

        const banned = await hasTextInMessages(page, 'temporarily banned', 1);
        if (savedState && banned) {
            log('\n❌ CAPTCHA FAILED! Đã bị ban tạm thời.\n');
            log('⏳ Chờ 900s để tự động resume...\n');
            if (CONFIG.WEBHOOK_URL) sendWebhook('❌ Captcha failed, banned for 15min');
            await delay(CONFIG.CAPTCHA_BAN_WAIT_MS);
            state.autoSpawn = savedState.autoSpawn;
            state.autoCatch = savedState.autoCatch;
            state.autoFish = savedState.autoFish;
            log('\n✅ Đã hết ban, restored previous state.\n');
            log(`[STATUS] Auto Spawn: ${state.autoSpawn} | Auto Catch: ${state.autoCatch} | Auto Fish: ${state.autoFish}\n`);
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

        const data = await checkEmbed(page);
        if (data && data.pokeName && state.autoCatch) {
            const rarity = await readRarityFromEmbed(data);
            log(`[S] 🐾 Phát hiện: ${colorByRarity(`${data.pokeName} - ${rarity}`, rarity)}`);
            log(`[S] (idle catch)`);
            await delay(rand(1000, 2000));
            const used = await tryCatch(page, rarity);
            if (used) {
                const result = await checkCatchResult(page, '[S]', stats);
                if (result === true) {
                    catchCount++;
                    await maybeRest();
                }
            } else {
                log('[S] ⚠️ Không click được nút');
            }
        }
    }

    function getDynamicCooldown(base) {
        const variance = CONFIG.COOLDOWN_VARIANCE_MIN + Math.random() * (CONFIG.COOLDOWN_VARIANCE_MAX - CONFIG.COOLDOWN_VARIANCE_MIN);
        state.cooldownMultiplier += (Math.random() - 0.48) * 0.05;
        state.cooldownMultiplier = Math.max(0.6, Math.min(2.0, state.cooldownMultiplier));
        return Math.round(base * variance * state.cooldownMultiplier);
    }

    while (true) {
        try {
            const now = Date.now();

            const sessionElapsed = now - state.sessionStart;
            if (sessionElapsed > rand(CONFIG.SESSION_BREAK_MIN, CONFIG.SESSION_BREAK_MAX)) {
                const breakMs = rand(CONFIG.SESSION_BREAK_DURATION_MIN, CONFIG.SESSION_BREAK_DURATION_MAX);
                log(`[BREAK] 😴 Nghỉ giải lao ${(breakMs / 1000).toFixed(0)}s...`);
                await delay(breakMs);
                state.sessionStart = Date.now();
                state.cooldownMultiplier = 1;
                continue;
            }

            if (!state.autoSpawn && !state.autoFish) {
                await idleHandler();
                await delay(rand(800, 1500));
                continue;
            }

            if (state.autoSpawn && !state.isRunning) {
                if (now - state.lastSpawn >= getDynamicCooldown(CONFIG.COOLDOWN.spawn)) {
                    if (Math.random() < CONFIG.SKIP_CYCLE_CHANCE) {
                        state.lastSpawn = now;
                        await delay(rand(3000, 8000));
                        continue;
                    }
                    state.isRunning = true;
                    await naturalPause();
                    await execSpawn();
                    state.lastSpawn = Date.now();
                    state.isRunning = false;
                    await naturalPause();
                    continue;
                }
            }

            if (state.autoFish && !state.isRunning) {
                if (now - state.lastFish >= getDynamicCooldown(CONFIG.COOLDOWN.fish)) {
                    if (Math.random() < CONFIG.SKIP_CYCLE_CHANCE) {
                        state.lastFish = now;
                        await delay(rand(3000, 8000));
                        continue;
                    }
                    state.isRunning = true;
                    await naturalPause();
                    await execFish();
                    state.lastFish = Date.now();
                    state.isRunning = false;
                    await naturalPause();
                    continue;
                }
            }

            await delay(rand(800, 2000));
        } catch (err) {
            console.error('Lỗi:', err.message);
        }
    }
}

startAutoPokemeow().catch(console.error);
