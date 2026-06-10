const { getMaxBall, colorByRarity } = require('./config');
const { log, logConsole, rand, delay, humanMove } = require('./human-behavior');
const { sendCatchWebhook, sendTelegramCatch } = require('./notifier');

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
            pokeName: nameEl?.textContent?.trim() || '',
        };
    });
}

async function tryCatch(page, rarity, isFishing) {
    const hierarchy = ['pokeball', 'greatball', 'ultraball', 'premierball', 'diveball', 'masterball'];

    let allowed;
    if (isFishing) {
        allowed = ['pokeball'];
    } else {
        const maxIdx = hierarchy.indexOf(getMaxBall(rarity));
        allowed = hierarchy.slice(0, maxIdx + 1).reverse();
    }

    const lastMsg = page.locator('[role="article"]').last();

    async function findAndClick(balls) {
        for (const ball of balls) {
            const btn = lastMsg.locator(`button:not([disabled]):has(img[alt*="${ball}" i])`);
            if (await btn.count() > 0) {
                try {
                    await humanMove(page, btn);
                    await btn.click({ timeout: 2000 });
                    return ball;
                } catch { }
            }
        }
        return null;
    }

    const result = await findAndClick(allowed);
    if (result) return result;

    for (let retry = 0; retry < 4; retry++) {
        await delay(600);
        const r = await findAndClick(allowed);
        if (r) return r;
    }
    return null;
}

async function clickRod(page) {
    const msg = page.locator('[role="article"]').last();
    for (let retry = 0; retry < 6; retry++) {
        const btn = msg.locator('button:not([disabled])').last();
        if (await btn.count() > 0) {
            try {
                await humanMove(page, btn);
                await btn.click({ timeout: 2000 });
                return true;
            } catch { }
        }
        await delay(500);
    }
    return false;
}

async function checkCatchResult(page, label, stats) {
    for (let j = 0; j < 50; j++) {
        await delay(rand(400, 700));
        const data = await checkEmbed(page);
        if (!data) continue;
        const full = data.full;
        if (full.includes('Great work') || full.includes('You caught a')) {
            const pokeName = data.pokeName || '';
            const rarity = data.footer || '';
            const low = rarity.toLowerCase();
            if (low.includes('legendary') || low.includes('shiny') || low.includes('ultra rare') || low.includes('super rare')) {
                log(`${label} ✅ Bắt thành công ${colorByRarity(pokeName, rarity)}!`);
            } else {
                logConsole(`${label} ✅ Bắt thành công ${colorByRarity(pokeName, rarity)}!`);
            }
            stats.recordCatch(pokeName, rarity, true);
            if (low.includes('legendary') || low.includes('shiny') || low.includes('ultra rare') || low.includes('super rare')) {
                await sendCatchWebhook(pokeName, rarity, true);
                await sendTelegramCatch(pokeName, rarity, true);
            }
            return true;
        }
        if (full.includes('broke out') || full.includes('got away')) {
            const pokeName = data.pokeName || '';
            const rarity = data.footer || '';
            const low = rarity.toLowerCase();
            if (low.includes('legendary') || low.includes('shiny') || low.includes('ultra rare') || low.includes('super rare')) {
                log(`${label} ❌ ${colorByRarity(pokeName, rarity)} đã thoát!`);
            } else {
                logConsole(`${label} ❌ ${colorByRarity(pokeName, rarity)} đã thoát!`);
            }
            stats.recordCatch(pokeName, rarity, false);
            if (low.includes('legendary') || low.includes('shiny') || low.includes('ultra rare') || low.includes('super rare')) {
                await sendCatchWebhook(pokeName, rarity, false);
                await sendTelegramCatch(pokeName, rarity, false);
            }
            return false;
        }
    }
    log(`${label} ⚠️ Không xác định được kết quả bắt.`);
    return null;
}

async function checkForCaptcha(page) {
    const data = await checkEmbed(page);
    if (data && (data.full.toLowerCase().includes('captcha') || data.author.toLowerCase().includes('captcha'))) {
        return data;
    }
    return null;
}

async function checkForBan(page) {
    const text = await getLastMessages(page, 1);
    if (!text) return null;
    if (text.includes('You can now catch')) return 0;
    const m = text.match(/until\s+(.+?)\s+to catch/);
    if (!m) return null;
    const banUntil = new Date(m[1].replace(' at ', ' '));
    const wait = banUntil.getTime() - Date.now();
    return wait > 0 ? wait : 0;
}

async function readRarityFromEmbed(data) {
    if (!data || !data.footer) return '';
    return data.footer.split('\n')[0].trim();
}

async function waitForFishPokemon(page) {
    const maxCycles = rand(30, 50);
    for (let j = 0; j < maxCycles; j++) {
        await delay(rand(400, 700));
        const poke = await checkEmbed(page);
        if (!poke || !poke.author) continue;
        if (poke.full.toLowerCase().includes('got away')) {
            return { type: 'gone' };
        }
        if (poke.footer && poke.footer.includes('Balls left') && poke.pokeName && poke.author.toLowerCase().includes('wild')) {
            return { type: 'pokemon', pokeName: poke.pokeName, footer: poke.footer, data: poke };
        }
    }
    return { type: 'timeout' };
}

module.exports = {
    getLastMessages,
    hasTextInMessages,
    checkEmbed,
    tryCatch,
    clickRod,
    checkCatchResult,
    checkForCaptcha,
    checkForBan,
    readRarityFromEmbed,
    waitForFishPokemon,
};
