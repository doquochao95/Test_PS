const { getMaxBall, colorByRarity } = require('./config');
const { log, rand, delay, humanMove } = require('./human-behavior');
const { sendWebhook } = require('./notifier');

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

async function tryCatch(page, rarity) {
    const maxBall = getMaxBall(rarity);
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

async function checkCatchResult(page, label, stats) {
    for (let j = 0; j < 50; j++) {
        await delay(rand(400, 700));
        const data = await checkEmbed(page);
        if (!data) continue;
        const full = data.full;
        if (full.includes('Great work') || full.includes('You caught a')) {
            const pokeName = data.pokeName || '';
            const rarity = data.footer || '';
            log(`${label} ✅ Bắt thành công ${colorByRarity(pokeName, rarity)}!`);
            stats.recordCatch(pokeName, rarity, true);
            const low = rarity.toLowerCase();
            if (low.includes('legendary') || low.includes('shiny') || low.includes('ultra rare')) {
                sendWebhook(`🎉 **${pokeName}** caught! (${rarity.split('\n')[0]})`);
            }
            return true;
        }
        if (full.includes('broke out') || full.includes('got away')) {
            log(`${label} ❌ ${colorByRarity(data.pokeName || '', data.footer)} đã thoát!`);
            stats.recordCatch(data.pokeName, data.footer, false);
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

async function waitForNewMessage(page, messageChanged, cycles) {
    for (let i = 0; i < (cycles || 60); i++) {
        if (messageChanged.flag) {
            messageChanged.flag = false;
            const data = await checkEmbed(page);
            if (data) return data;
        }
        await delay(200);
    }
    return null;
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
    waitForNewMessage,
};
