const { chromium } = require('playwright');
const readline = require('readline');

async function tryCatch(page, maxBall) {
    const hierarchy = ['pokeball', 'greatball', 'ultraball', 'premierball', 'masterball'];
    const maxIdx = hierarchy.indexOf(maxBall);
    const allowed = hierarchy.slice(0, maxIdx + 1).reverse();
    for (const ball of allowed) {
        const btn = page.locator(`button:not([disabled]):has(img[alt*="${ball}"])`).last();
        if (await btn.count() > 0) {
            try {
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
            await btn.click({ timeout: 3000 });
            return true;
        } catch { }
    }
    return false;
}

async function waitPokemon(page, autoCatch) {
    for (let j = 0; j < 30; j++) {
        await new Promise(r => setTimeout(r, 500));
        const poke = await checkEmbed(page);
        if (poke && poke.author) {
            if (poke.full.toLowerCase().includes('got away')) {
                console.log('[F] 😞 Pokémon đã thoát!');
                return true;
            }
            if (poke.footer && poke.footer.includes('Balls left') && poke.pokeName && poke.author.toLowerCase().includes('wild')) {
                console.log(`[F] 🐟 ${poke.pokeName} xuất hiện!`);
                if (autoCatch) {
                    await new Promise(r => setTimeout(r, 3000));
                    const used = await tryCatch(page, 'pokeball');
                    if (used) {
                        await checkCatchResult(page, '[F]');
                    } else {
                        console.log(`[F] ⚠️ Không click được nút bắt`);
                    }
                } else {
                    console.log(`[F] ${poke.pokeName} -> [AUTO-CATCH OFF]`);
                }
                return true;
            }
        }
    }
    console.log('[F] ⚠️ Pokémon không xuất hiện kịp thời.');
    return false;
}

async function checkCatchResult(page, label) {
    for (let j = 0; j < 50; j++) {
        await new Promise(r => setTimeout(r, 500));
        const data = await checkEmbed(page);
        if (data) {
            const full = data.full;
            if (full.includes('Great work') || full.includes('You caught a')) {
                console.log(`${label} ✅ Bắt thành công ${data.pokeName}!`);
                return true;
            }
            if (full.includes('broke out') || full.includes('got away')) {
                console.log(`${label} ❌ ${data.pokeName} đã thoát!`);
                return false;
            }
        }
    }
    console.log(`${label} ⚠️ Không xác định được kết quả bắt.`);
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
const SPAWN_COMMAND = ';p'; 
const FISH_COMMAND = ';f';

let state = { autoSpawn: true, autoCatch: true, autoFish: false, turn: 'fish', lastSpawn: Date.now(), lastFish: Date.now() };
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

    console.log('\n--- Pokemeow GLOBAL-AUTO (NO FILTERS) ---');
    console.log('LỆNH: "s" (spawn) | "c" (catch) | "f" (fish) | "i" (info) | "e" (exit)');
    console.log(`Trạng thái: Spawn [${state.autoSpawn}] | Catch [${state.autoCatch}] | Fish [${state.autoFish}]\n`);

    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: false });
    rl.on('line', (line) => {
        const cmd = line.trim().toLowerCase();
        if (cmd === 's') { state.autoSpawn = !state.autoSpawn; console.log(`\n[SETTING] Auto Spawn: ${state.autoSpawn ? 'ON' : 'OFF'}`); }
        else if (cmd === 'c') { state.autoCatch = !state.autoCatch; console.log(`\n[SETTING] Auto Catch: ${state.autoCatch ? 'ON' : 'OFF'}`); }
        else if (cmd === 'f') { state.autoFish = !state.autoFish; console.log(`\n[SETTING] Auto Fish: ${state.autoFish ? 'ON' : 'OFF'}`); }
        else if (cmd === 'i') { console.log(`\n[STATUS] Auto Spawn: ${state.autoSpawn} | Auto Catch: ${state.autoCatch} | Auto Fish: ${state.autoFish}`); }
        else if (cmd === 'e') { process.exit(); }
    });

    const inputSelector = '[role="textbox"]';

    while (true) {
        try {
            let isFishTurn = false;
            if (state.autoFish && state.autoSpawn) {
                isFishTurn = state.turn === 'fish';
                state.turn = state.turn === 'fish' ? 'spawn' : 'fish';
            } else if (state.autoFish) {
                isFishTurn = true;
            }

            if (isFishTurn) {
                const elapsed = Date.now() - state.lastFish;
                const waitFish = Math.max(0, COOLDOWN.fish - elapsed + Math.floor(Math.random() * 5000));
                if (waitFish > 500) {
                    console.log(`[F] ⏳ Chờ ${(waitFish / 1000).toFixed(0)}s...`);
                    await new Promise(r => setTimeout(r, waitFish));
                }
                console.log('[F] 🎣 Đang câu cá...');
                await page.locator(inputSelector).click();
                await page.keyboard.press('Control+a');
                await page.keyboard.press('Delete');
                await page.keyboard.type(FISH_COMMAND, { delay: 60 });
                await page.keyboard.press('Enter');

                let found = false;
                for (let i = 0; i < 30; i++) {
                    await new Promise(r => setTimeout(r, 500));
                    const data = await checkEmbed(page);

                    if (data && (data.full.toLowerCase().includes('captcha') || data.author.toLowerCase().includes('captcha'))) {
                        savedState = { autoSpawn: state.autoSpawn, autoCatch: state.autoCatch, autoFish: state.autoFish };
                        state.autoSpawn = false;
                        state.autoCatch = false;
                        state.autoFish = false;
                        console.log('\n🚨 CAPTCHA DETECTED! All auto modes OFF.\n');
                        console.log('👉 Hãy nhập captcha thủ công, sau đó gõ "spawn" để bật lại.\n');
                        found = true;
                        break;
                    }

                    const rodClicked = await clickRod(page);
                    if (rodClicked) {
                        console.log('[F] 🎣 Cá cắn câu! Đã giựt cần!');
                        found = await waitPokemon(page, state.autoCatch);
                        break;
                    }

                    if (data && data.content && data.content.toLowerCase().includes('nibble')) {
                        console.log('[F] 😴 Không có cá cắn câu.');
                        found = true;
                        break;
                    }

                    if (data && data.author && data.author.toLowerCase().includes('ocean')) {
                        for (let r = 0; r < 10; r++) {
                            await new Promise(r2 => setTimeout(r2, 500));
                            const rClicked = await clickRod(page);
                            if (rClicked) {
                                console.log('[F] 🎣 Cá cắn câu! Đã giựt cần!');
                                found = await waitPokemon(page, state.autoCatch);
                                break;
                            }
                        }
                        if (!found) {
                            console.log('[F] 😴 Không có cá cắn câu.');
                            found = true;
                        }
                        break;
                    }
                }
                state.lastFish = Date.now();
                if (!found) console.log('[F] ⚠️ Bot không phản hồi kịp thời.');
            } else if (state.autoSpawn) {
                const elapsed = Date.now() - state.lastSpawn;
                const waitSpawn = Math.max(0, COOLDOWN.spawn - elapsed + Math.floor(Math.random() * 5000));
                if (waitSpawn > 500) {
                    console.log(`[S] ⏳ Chờ ${(waitSpawn / 1000).toFixed(0)}s...`);
                    await new Promise(r => setTimeout(r, waitSpawn));
                }
                console.log(`[S] Sending spawn command...`);
                await page.locator(inputSelector).click();
                await page.keyboard.press('Control+a');
                await page.keyboard.press('Delete');
                await page.keyboard.type(SPAWN_COMMAND, { delay: 60 });
                await page.keyboard.press('Enter');

                let foundAnyReply = false;
                for (let i = 0; i < 30; i++) {
                    await new Promise(r => setTimeout(r, 500));
                    const data = await checkEmbed(page);

                    if (data && (data.full.toLowerCase().includes('captcha') || data.author.toLowerCase().includes('captcha'))) {
                        savedState = { autoSpawn: state.autoSpawn, autoCatch: state.autoCatch, autoFish: state.autoFish };
                        state.autoSpawn = false;
                        state.autoCatch = false;
                        console.log('\n🚨 CAPTCHA DETECTED! Auto-Spawn & Auto-Catch OFF.\n');
                        console.log('👉 Hãy nhập captcha thủ công, sau đó gõ "spawn" để bật lại.\n');
                        foundAnyReply = true;
                        break;
                    }

                    if (data && data.pokeName) {
                        const firstLine = data.footer.split('\n')[0].trim();
                        const logStr = `Hiện: ${data.pokeName} - ${firstLine}`;
                        console.log(`[S] ${logStr}`);

                        if (state.autoCatch) {
                            await new Promise(r => setTimeout(r, 3000));
                            let maxBall = 'masterball';
                            const low = firstLine.toLowerCase();
                            if (low.includes('common') || low.includes('uncommon')) maxBall = 'pokeball';
                            else if (low.includes('super')) maxBall = 'ultraball';
                            else if (low.includes('rare') && !low.includes('ultra')) maxBall = 'greatball';

                            const used = await tryCatch(page, maxBall);
                            if (used) {
                                await checkCatchResult(page, '[S]');
                            } else {
                                console.log(`[S] ⚠️ Không click được nút`);
                            }
                        } else {
                            console.log(`[S] ${logStr} -> [AUTO-CATCH OFF]`);
                        }
                        foundAnyReply = true;
                        break;
                    }
                }
                state.lastSpawn = Date.now();
                if (!foundAnyReply) console.log('[S] ⚠️ Bot không phản hồi kịp thời.');
            } else {
                const solved = await page.evaluate(() => {
                    const msgs = document.querySelectorAll('[role="article"]');
                    const msg = msgs.length > 0 ? msgs[msgs.length - 1] : null;
                    if (!msg) return false;
                    const c = msg.querySelector('[class*="messageContent"]')?.textContent || '';
                    return c.includes('Thank you') && c.includes('continue playing');
                });
                if (solved) {
                    if (savedState) {
                        state.autoSpawn = savedState.autoSpawn;
                        state.autoCatch = savedState.autoCatch;
                        state.autoFish = savedState.autoFish;
                        console.log('\n✅ CAPTCHA SOLVED! Restored previous state.\n');
                        console.log(`[STATUS] Auto Spawn: ${state.autoSpawn} | Auto Catch: ${state.autoCatch} | Auto Fish: ${state.autoFish}\n`);
                        savedState = null;
                    }
                }

                const data = await checkEmbed(page);

                if (data && (data.full.toLowerCase().includes('captcha') || data.author.toLowerCase().includes('captcha'))) {
                    state.autoSpawn = false;
                    state.autoCatch = false;
                    console.log('\n🚨 CAPTCHA DETECTED! Auto-Spawn & Auto-Catch OFF.\n');
                    console.log('👉 Hãy nhập captcha thủ công, tự động resume sau khi có tin "Thank you"...\n');
                } else if (data && data.pokeName) {
                        const firstLine = data.footer.split('\n')[0].trim();
                        const logStr = `Hiện: ${data.pokeName} - ${firstLine}`;
                        console.log(`[S] ${logStr}`);
                    if (state.autoCatch) {
                        await new Promise(r => setTimeout(r, 3000));
                        let maxBall = 'masterball';
                        const low = firstLine.toLowerCase();
                        if (low.includes('common') || low.includes('uncommon')) maxBall = 'pokeball';
                        else if (low.includes('super')) maxBall = 'ultraball';
                        else if (low.includes('rare') && !low.includes('ultra')) maxBall = 'greatball';

                        const used = await tryCatch(page, maxBall);
                        if (used) {
                            await checkCatchResult(page, '[S]');
                        } else {
                            console.log(`[S] ⚠️ Không click được nút`);
                        }
                    } else {
                        console.log(`[S] ${logStr} -> [AUTO-CATCH OFF]`);
                    }
                }
            }
        } catch (err) { console.error('Lỗi:', err.message); }
        await new Promise(r => setTimeout(r, Math.floor(Math.random() * 1000) + 500));
    }
}

startAutoPokemeow().catch(console.error);
