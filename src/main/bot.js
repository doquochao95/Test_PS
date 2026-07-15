const path = require('path');
const fs = require('fs');
const { CONFIG, getMaxBall, getMaxBallByBorderColor, colorByBorder } = require('./config');
const Stats = require('./stats');
const { rand, delay } = require('./human-behavior');
const { sendCatchWebhook, sendTelegramCatch, sendWebhook, sendTelegram, sendCaptchaToTelegram } = require('./notifier');
const { isDev } = require('./token');
const aiWorker = require('./ai-worker');

const FISHES_PATH = isDev()
    ? path.join(__dirname, '..', '..', 'fishes.json')
    : path.join(process.resourcesPath, 'app.asar.unpacked', 'fishes.json');
const fishes = JSON.parse(fs.readFileSync(FISHES_PATH, 'utf-8'));

class BotInstance {
    constructor(wc, profile) {
        this.wc = wc;
        this.profile = profile;
        this.state = {
            autoSpawn: false, autoFish: false, autoBattle: false, autoSwap: false, isRunning: false,
            lastSpawn: 0, lastFish: 0, lastBattle: 0, lastSwap: 0, banServedAt: 0,
            cooldownMultiplier: 1, sessionStart: Date.now(),
            breakCancelled: false, inBreak: false, breakUntil: 0, browserClosed: false, currentAction: '',
            sidebarReady: false, sidebarCollapsed: false,
            battleInProgress: false, paused: false,
        };
        const tag = profile.discordUserId;
        this.stats = new Stats(tag);
        this.loopRunning = false;
        this.messageChanged = false;
        this.savedState = null;
        this.savedPauseState = null;
        this._cmdCache = {};
        this.onCaptcha = null;
        this.lastCaptchaImageUrl = null;
        this._pendingRemaining = null;
        this.aiCaptchaAttempts = 0;
        this._solvedByAI = false;
        this.commandQueue = [];
        this.state.swapBatchEntries = null;
        this._swapCount = 0;
        this._swapTotal = 0;
        this.shopQty = { 1: 100, 2: 50, 3: 10, 4: 1 };

        const logDir = path.dirname(CONFIG.LOG_FILE);
        fs.mkdirSync(logDir, { recursive: true });
        const logFile = path.resolve(logDir, `poke_${tag}.log`);
        this._logStream = fs.createWriteStream(logFile, { flags: 'a' });
    }

    ts() {
        return new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }

    log(...args) {
        const text = args.join(' ');
        const m = text.match(/^(\[[\w\s]+\])\s*/);
        const tag = m ? m[1] + ' ' : '';
        const rest = m ? text.slice(m[0].length) : text;
        const msg = `[${this.ts()}] ${tag}[${this.profile.name}] ${rest}`;
        console.log(msg);
        try { this._logStream.write(msg + '\n'); } catch { }
    }

    async exec(code) {
        try {
            return await this.wc.executeJavaScript(code);
        } catch { return null; }
    }

    async click(selector) {
        return this.exec(`document.querySelector(${JSON.stringify(selector)})?.click()`);
    }

    async waitForSelector(selector, timeout = 10000) {
        const start = Date.now();
        while (Date.now() - start < timeout) {
            if (await this.exec(`!!document.querySelector(${JSON.stringify(selector)})`)) return true;
            await delay(200);
        }
        return false;
    }

    // ── Human behavior ──────────────────────────────────────────────────

    gaussianRandom(mean, std, min, max) {
        let u = 0, v = 0;
        while (u === 0) u = Math.random();
        while (v === 0) v = Math.random();
        const val = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v) * std + mean;
        return Math.max(min || 50, Math.min(max || 1000, Math.round(val)));
    }

    async humanType(text) {
        for (let i = 0; i < text.length; i++) {
            if (this.state.paused) {
                return;
            }
            const ch = text[i];
            if (Math.random() < CONFIG.TYPO_CHANCE) {
                const typo = 'abcdefghijklmnopqrstuvwxyz0123456789'[rand(0, 35)];
                await this.exec(`(() => {
                    const el = document.querySelector('[role="textbox"]');
                    if (!el) return;
                    el.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(typo)}, code: 'Key${typo.toUpperCase()}', bubbles: true }));
                    el.dispatchEvent(new KeyboardEvent('keypress', { key: ${JSON.stringify(typo)}, code: 'Key${typo.toUpperCase()}', bubbles: true }));
                    el.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ${JSON.stringify(typo)}, bubbles: true, cancelable: true }));
                    el.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: ${JSON.stringify(typo)}, bubbles: true, cancelable: true }));
                    el.dispatchEvent(new KeyboardEvent('keyup', { key: ${JSON.stringify(typo)}, code: 'Key${typo.toUpperCase()}', bubbles: true }));
                })()`);
                await delay(this.gaussianRandom(CONFIG.HUMAN_TYPE_MEAN, CONFIG.HUMAN_TYPE_STD, CONFIG.HUMAN_TYPE_MIN, CONFIG.HUMAN_TYPE_MAX));
                await delay(rand(200, 500));
                await this.exec(`(() => {
                    const el = document.querySelector('[role="textbox"]');
                    if (!el) return;
                    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', code: 'Backspace', keyCode: 8, which: 8, bubbles: true }));
                    el.dispatchEvent(new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true }));
                    el.dispatchEvent(new InputEvent('input', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true }));
                    el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Backspace', code: 'Backspace', keyCode: 8, which: 8, bubbles: true }));
                })()`);
                await delay(rand(100, 300));
            }
            await this.exec(`(() => {
                const el = document.querySelector('[role="textbox"]');
                if (!el) return;
                el.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(ch)}, code: 'Key${ch.toUpperCase()}', bubbles: true }));
                el.dispatchEvent(new KeyboardEvent('keypress', { key: ${JSON.stringify(ch)}, code: 'Key${ch.toUpperCase()}', bubbles: true }));
                el.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ${JSON.stringify(ch)}, bubbles: true, cancelable: true }));
                el.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: ${JSON.stringify(ch)}, bubbles: true, cancelable: true }));
                el.dispatchEvent(new KeyboardEvent('keyup', { key: ${JSON.stringify(ch)}, code: 'Key${ch.toUpperCase()}', bubbles: true }));
            })()`);
            await delay(this.gaussianRandom(CONFIG.HUMAN_TYPE_MEAN, CONFIG.HUMAN_TYPE_STD, CONFIG.HUMAN_TYPE_MIN, CONFIG.HUMAN_TYPE_MAX));
        }
    }

    async randomScroll() {
        if (Math.random() > 0.3) return;
        await this.exec(`(() => {
            const c = document.querySelector('[class*="scroller"]');
            if (c) c.scrollBy(0, (Math.random() - 0.5) * 100);
        })()`);
        await delay(rand(200, 500));
    }

    async humanMouseClick(rect, ball) {
        if (!rect) return false;
        const tx = Math.round(rect.x + rand(5, Math.max(10, rect.w - 5)));
        const ty = Math.round(rect.y + rand(5, Math.max(10, rect.h - 5)));
        await this.exec(`(() => {
            const el = document.elementFromPoint(${tx}, ${ty});
            if (!el) return false;
            el.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: ${tx}, clientY: ${ty} }));
            return true;
        })()`);
        await delay(rand(200, 800));
        await this.exec(`(() => {
            const el = document.elementFromPoint(${tx}, ${ty});
            if (!el) return false;
            el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: ${tx}, clientY: ${ty}, button: 0, buttons: 1 }));
            return true;
        })()`);
        await delay(rand(30, 80));
        await this.exec(`(() => {
            const el = document.elementFromPoint(${tx}, ${ty});
            if (!el) return false;
            el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: ${tx}, clientY: ${ty}, button: 0 }));
            return true;
        })()`);
        await delay(rand(50, 150));
        if (ball) {
            await this.exec(`(() => {
                const msgs = document.querySelectorAll('[role="article"]');
                const msg = msgs[msgs.length - 1];
                if (!msg) return false;
                const btn = msg.querySelector('button:not([disabled]) img[alt*="${ball}" i]')?.closest('button');
                if (btn) btn.click();
                return !!btn;
            })()`);
        }
        return true;
    }

    async naturalPause() {
        if (Math.random() > CONFIG.NATURAL_PAUSE_CHANCE) return;
        const duration = rand(CONFIG.NATURAL_PAUSE_MIN, CONFIG.NATURAL_PAUSE_MAX);
        this.log(`[BREAK] ⏸️ Tạm dừng ${(duration / 1000).toFixed(0)}s (hành vi tự nhiên)...`);
        await delay(duration);
    }

    // ── Discord DOM helpers ─────────────────────────────────────────────

    async getLastEmbed() {
        return this.exec(`(() => {
            const msgs = document.querySelectorAll('[role="article"]');
            const msg = msgs[msgs.length - 1];
            if (!msg) return null;
            const embed = msg.querySelector('article[class*="embedFull"]');
            if (!embed) return null;
            const desc = embed.querySelector('[class*="embedDescription"]');
            const author = embed.querySelector('[class*="embedAuthorName"]');
            const footer = embed.querySelector('[class*="embedFooterText"]');
            const nameEl = desc?.querySelector('strong:last-of-type');
            let imageUrl = embed.querySelector('a[class*="originalLink"]')?.href || '';
            if (!imageUrl) {
                const img = embed.querySelector('[class*="embedMedia"] img');
                if (img) imageUrl = img.src;
            }
            const computed = window.getComputedStyle(embed);
            return {
                content: desc?.textContent || '',
                footer: footer?.textContent || '',
                full: embed.textContent,
                author: author?.textContent || '',
                pokeName: nameEl?.textContent?.trim() || '',
                imageUrl,
                borderLeftColor: computed.borderLeftColor || '',
            };
        })()`);
    }

    async getLastEmbedSkipNonEmbed() {
        return this.exec(`(() => {
            const msgs = document.querySelectorAll('[role="article"]');
            for (let i = msgs.length - 1; i >= 0; i--) {
                const msg = msgs[i];
                const embed = msg.querySelector('article[class*="embedFull"]');
                if (!embed) continue;
                const desc = embed.querySelector('[class*="embedDescription"]');
                const author = embed.querySelector('[class*="embedAuthorName"]');
                const footer = embed.querySelector('[class*="embedFooterText"]');
                const nameEl = desc?.querySelector('strong:last-of-type');
                let imageUrl = embed.querySelector('a[class*="originalLink"]')?.href || '';
                if (!imageUrl) {
                    const img = embed.querySelector('[class*="embedMedia"] img');
                    if (img) imageUrl = img.src;
                }
                const computed = window.getComputedStyle(embed);
                return {
                    content: desc?.textContent || '',
                    footer: footer?.textContent || '',
                    full: embed.textContent,
                    author: author?.textContent || '',
                    pokeName: nameEl?.textContent?.trim() || '',
                    imageUrl,
                    borderLeftColor: computed.borderLeftColor || '',
                };
            }
            return null;
        })()`);
    }

    async getLastMessageText() {
        return this.exec(`(() => {
            const msgs = document.querySelectorAll('[role="article"]');
            const msg = msgs[msgs.length - 1];
            return msg?.textContent?.trim() || '';
        })()`);
    }

    async getLastMessages(n) {
        return this.exec(`(() => {
            return Array.from(document.querySelectorAll('[role="article"]'))
                .slice(-${n})
                .map(a => a.textContent?.trim() || '')
                .join('\\n---\\n');
        })()`);
    }

    async hasTextInMessages(text, n = 5) {
        const msgs = await this.getLastMessages(n);
        return msgs && msgs.toLowerCase().includes(text.toLowerCase());
    }

    // ── Ban / Captcha detection ─────────────────────────────────────────

    async checkForBan() {
        const text = await this.getLastMessages(1);
        if (!text) return null;
        if (text.includes('You can now catch')) return 0;
        const m = text.match(/until\s+(.+?)\s+to catch/);
        if (!m) return null;
        const banUntil = new Date(m[1].replace(' at ', ' '));
        const wait = banUntil.getTime() - Date.now();
        return wait > 0 ? wait : 0;
    }

    async checkCaptcha() {
        if (this.savedState) return;
        if (this.state.banServedAt && Date.now() - this.state.banServedAt < CONFIG.STALE_CAPTCHA_SKIP_MS) return;
        const url = await this.getCaptchaImageUrl();
        if (url) {
            this.lastCaptchaImageUrl = url;
            await this.handleCaptcha();
        }
    }

    async getCaptchaImageUrl() {
        return this.exec(`(() => {
            const msgs = document.querySelectorAll('[role="article"]');
            const recent = Array.from(msgs).slice(-5);
            for (const msg of recent.reverse()) {
                if (!msg.textContent.toLowerCase().includes('captcha')) continue;
                const embed = msg.querySelector('article[class*="embedFull"], [class*="embedWrapper"], [class*="embed_"]');
                if (!embed) continue;
                const link = embed.querySelector('a[class*="originalLink"], a[href*="cdn.discordapp"][href$=".png"], a[href*="cdn.discordapp"][href$=".jpg"], a[href*="cdn.discordapp"][href$=".webp"]');
                if (link && link.href) return link.href;
                const img = embed.querySelector('img[src*="cdn.discordapp"], [class*="imageContent"] img, [class*="embedMedia"] img, [class*="embedImage"] img');
                if (img && img.src) return img.src;
                const bg = embed.querySelector('[style*="background-image"]');
                if (bg) {
                    const m = bg.style.backgroundImage.match(/url\\(["']?([^"')]+)["']?\\)/);
                    if (m && m[1]) return m[1];
                }
            }
            const allImgs = document.querySelectorAll('img[src*="cdn.discordapp"][alt*="captcha" i], img[src*="cdn.discordapp"][alt*="verify" i]');
            for (const img of allImgs) {
                if (img.src && img.closest('[role="article"]')) return img.src;
            }
            return null;
        })()`);
    }

    async readRarityFromEmbed(data) {
        if (!data || !data.footer) return '';
        return data.footer.split('\n')[0].trim();
    }

    // ── Rate limit ──────────────────────────────────────────────────────

    async handleRateLimit(label, command) {
        const lastText = await this.getLastMessageText();
        if (!lastText || !/please wait/i.test(lastText)) return false;
        const m = lastText.match(/please wait.*?(\d+)\s*seconds?/i);
        const sec = m ? parseInt(m[1], 10) : 4;
        this.log(`${label} ⏳ Rate limit, chờ ${sec}s rồi gửi lại...`);
        await delay((sec + 0.5) * 1000);
        await this.clearAndType(command);
        return true;
    }

    // ── Catching ────────────────────────────────────────────────────────

    async getBtnRect(ball) {
        return this.exec(`(() => {
            const msgs = document.querySelectorAll('[role="article"]');
            const msg = msgs[msgs.length - 1];
            if (!msg) return null;
            const btn = msg.querySelector('button:not([disabled]) img[alt*="${ball}" i]')?.closest('button');
            if (!btn) return null;
            const r = btn.getBoundingClientRect();
            return { x: r.x, y: r.y, w: r.width, h: r.height };
        })()`);
    }

    async findAndClickBall(allowed) {
        for (const ball of allowed) {
            const rect = await this.getBtnRect(ball);
            if (rect && await this.humanMouseClick(rect, ball)) return ball;
        }
        return null;
    }

    async tryCatch(rarity, isFishing, pokeName, borderLeftColor) {
        const hierarchy = ['pokeball', 'greatball', 'ultraball', 'premierball', 'diveball', 'masterball'];
        let allowed;
        if (isFishing) {
            const fishRarity = fishes[(pokeName).trim()];
            const maxBall = fishRarity ? getMaxBall(fishRarity) : 'masterball';
            const maxIdx = hierarchy.indexOf(maxBall);
            allowed = hierarchy.slice(0, maxIdx + 1).reverse();
        } else {
            const maxIdx = hierarchy.indexOf(getMaxBallByBorderColor(borderLeftColor));
            allowed = hierarchy.slice(0, maxIdx + 1).reverse();
        }
        let result = await this.findAndClickBall(allowed);
        if (result) return result;
        for (let retry = 0; retry < 4; retry++) {
            await delay(600);
            result = await this.findAndClickBall(allowed);
            if (result) return result;
        }
        return null;
    }

    async clickRod() {
        for (let retry = 0; retry < 6; retry++) {
            const data = await this.exec(`(() => {
                const msgs = document.querySelectorAll('[role="article"]');
                const msg = msgs[msgs.length - 1];
                if (!msg) return null;
                const btns = msg.querySelectorAll('button:not([disabled])');
                const btn = btns[btns.length - 1];
                if (!btn) return null;
                btn.click();
                const r = btn.getBoundingClientRect();
                return { x: r.x, y: r.y, w: r.width, h: r.height };
            })()`);
            if (data) {
                await this.humanMouseClick(data);
                return true;
            }
            await delay(500);
        }
        return false;
    }

    async waitForFishPoke() {
        const maxCycles = rand(30, 50);
        for (let j = 0; j < maxCycles; j++) {
            await delay(rand(400, 700));
            const poke = await this.getLastEmbedSkipNonEmbed();
            if (!poke || !poke.author) continue;
            if (poke.full.toLowerCase().includes('got away')) return { type: 'gone' };
            if (poke.footer && poke.footer.includes('Balls left') && poke.pokeName && poke.author.toLowerCase().includes('wild')) {
                return { type: 'poke', pokeName: poke.pokeName, footer: poke.footer, data: poke };
            }
        }
        return { type: 'timeout' };
    }

    async checkCatchResult(label, isFishing, borderLeftColor) {
        for (let j = 0; j < 20; j++) {
            await delay(rand(400, 700));
            const data = await this.getLastEmbedSkipNonEmbed();
            if (!data) continue;
            const full = data.full;
            if (full.includes('Great work') || full.includes('You caught a')) {
                const pokeName = data.pokeName || '';
                const rarity = data.footer || '';
                this.log(`${label} ✅ Bắt thành công ${colorByBorder(pokeName, borderLeftColor)}!`);
                this.stats.recordCatch(pokeName, rarity, true);
                const ball = getMaxBallByBorderColor(borderLeftColor);
                const fishRarity = fishes[(pokeName).trim()];
                const maxBall = fishRarity ? getMaxBall(fishRarity) : 'masterball';
                const shouldNotify = isFishing ? maxBall === 'masterball' : ball === 'masterball';
                if (shouldNotify) {
                    await sendCatchWebhook(pokeName, rarity, true, this.profile.discordUserId, data.imageUrl, borderLeftColor, !isFishing);
                    await sendTelegramCatch(pokeName, rarity, true, this.profile.name, data.imageUrl, !isFishing);
                }
                await this.checkAutoBuy(data);
                return true;
            }
            if (full.includes('broke out') || full.includes('got away') || full.includes('ran away')) {
                const pokeName = data.pokeName || '';
                const rarity = data.footer || '';
                this.log(`${label} ❌ ${colorByBorder(pokeName, borderLeftColor)} đã thoát!`);
                this.stats.recordCatch(pokeName, rarity, false);
                const ball = getMaxBallByBorderColor(borderLeftColor);
                const fishRarity = fishes[(pokeName).trim()];
                const maxBall = fishRarity ? getMaxBall(fishRarity) : 'masterball';
                const shouldNotify = isFishing ? maxBall === 'masterball' : ball === 'masterball';
                if (shouldNotify) {
                    await sendCatchWebhook(pokeName, rarity, false, this.profile.discordUserId, data.imageUrl, borderLeftColor, !isFishing);
                    await sendTelegramCatch(pokeName, rarity, false, this.profile.name, data.imageUrl, !isFishing);
                }
                await this.checkAutoBuy(data);
                return false;
            }
            if (full.includes('captcha')) { await this.handleCaptcha(); return null; }
            if (j > 3) {
                const lastText = await this.getLastMessageText();
                if (lastText.toLowerCase().includes('this interaction failed')) {
                    this.log(`${label} ⚠️ This interaction failed, bỏ qua...`);
                    return null;
                }
            }
            if (j > 5) {
                const hasEnabled = await this.exec(`document.querySelector('[role="article"]:last-child button:not([disabled])')`);
                if (!hasEnabled) {
                    this.log(`${label} ⚠️ Nút catch bị disabled, bỏ qua...`);
                    return null;
                }
            }
        }
        this.log(`${label} ⚠️ Không xác định được kết quả bắt.`);
        return null;
    }

    async checkAutoBuy(data) {
        const text = data?.footer || data?.content || data?.full || '';
        if (!text.includes('Pokeballs')) return;
        const m = text.match(/Pokeballs:\s*([\d,]+)\s*[•|]\s*Greatballs:\s*([\d,]+)[\s\S]*?Ultraballs:\s*([\d,]+)\s*[•|]\s*Masterballs:\s*([\d,]+)/i);
        if (!m) return;
        const parse = (s) => parseInt(s.replace(/,/g, ''), 10);
        const entries = [
            { id: 1, name: 'Pokeballs', count: parse(m[1]) },
            { id: 2, name: 'Greatballs', count: parse(m[2]) },
            { id: 3, name: 'Ultraballs', count: parse(m[3]) },
            { id: 4, name: 'Masterballs', count: parse(m[4]) },
        ];
        for (const b of entries) {
            if (b.count === 0) {
                const qty = this.shopQty[b.id] || 1;
                this.log(`[AUTO BUY] ⛽ ${b.name} hết, tự động mua ${qty} cái`);
                this.toggleShopBuy(b.id, qty);
            }
        }
    }

    async checkEggReady() {
        const text = await this.getLastMessageText();
        if (!text) return;
        if (!text.toLowerCase().includes('your egg is ready to hatch')) return;

        const hatch = ';egg hatch';

        if (this.commandQueue.includes(hatch) || this.state.pendingCommand === hatch) return;

        this.commandQueue = this.commandQueue.filter(c => c !== hatch && c !== ';egg hold');
        this.commandQueue.unshift(hatch);

        this.log('[EGG] 🥚 Trứng sẵn sàng! Tự động xếp lệnh hatch');
        if (!this.loopRunning) this.startBot();
    }

    async checkEggHatchResult() {
        const text = await this.getLastMessageText();
        if (!text) return;
        const match = text.match(/You have (\d+) eggs? left/i);
        if (!match) return;
        const eggsLeft = parseInt(match[1], 10);
        if (eggsLeft > 0) {
            const hold = ';egg hold';
            if (!this.commandQueue.includes(hold) && this.state.pendingCommand !== hold) {
                this.commandQueue.unshift(hold);
                this.log(`[EGG] 🥚 Còn ${eggsLeft} trứng, tự động xếp lệnh hold`);
            }
        } else {
            this.log('[EGG] ✅ Đã hết trứng!');
        }
    }

    // ── Battle ──────────────────────────────────────────────────────────

    async isBattleActive() {
        return this.exec(`(() => {
            const msgs = document.querySelectorAll('[role="article"]');
            const msg = msgs[msgs.length - 1];
            if (!msg) return false;
            const txt = (msg.textContent || '').toLowerCase();
            if (txt.includes('captcha')) return 'captcha';
            const embed = msg.querySelector('article[class*="embedFull"]');
            if (!embed) {
                if (txt.includes('won the battle') || txt.includes('lost the battle')) return 'ended';
                return false;
            }
            const author = embed.querySelector('[class*="embedAuthorName"]');
            const title = embed.querySelector('[class*="embedTitle"]');
            const footer = embed.querySelector('[class*="embedFooterText"]');
            const text = (embed.textContent || '').toLowerCase();
            if (author && author.textContent.toLowerCase().includes('battle')) return true;
            if (text.includes('wild') && text.includes('battle')) return true;
            if (title && title.textContent.includes('\u2694\uFE0F')) {
                if (text.includes('won the battle') || text.includes('lost the battle')) return 'ended';
                return true;
            }
            if (footer && (footer.textContent.includes('Moves taken') || footer.textContent.includes('Enemy ID'))) return true;
            if (text.includes('click your move selection')) return true;
            return false;
        })()`);
    }

    async getBattleButtons() {
        return this.exec(`(() => {
            const msgs = document.querySelectorAll('[role="article"]');
            const msg = msgs[msgs.length - 1];
            if (!msg) return null;
            const buttons = msg.querySelectorAll('button:not([disabled])');
            return Array.from(buttons).map(b => ({
                text: b.textContent.trim(),
                html: b.outerHTML,
                isPoke: !!b.querySelector('[class*="statusDot"]')
            }));
        })()`);
    }

    async getBattleHP() {
        return this.exec(`(() => {
            const msgs = document.querySelectorAll('[role="article"]');
            const msg = msgs[msgs.length - 1];
            if (!msg) return null;
            const embed = msg.querySelector('article[class*="embedFull"]');
            if (!embed) return null;
            const fields = embed.querySelectorAll('.embedField__623de');
            if (!fields || fields.length === 0) return null;
            return Array.from(fields).map(f => {
                const name = (f.querySelector('.embedFieldName__623de')?.textContent || '').trim();
                const value = f.querySelector('.embedFieldValue__623de');
                if (!value) return { team: name, poke: [] };
                const lines = value.textContent.split('\\n').filter(l => l.trim());
                const poke = lines.map(l => {
                    const m = l.match(/^(?:.+?\\s+)?(.+?)\\s+HP\\s+(\\d+)\\/(\\d+)/i);
                    if (!m) return null;
                    return {
                        name: m[1].trim(),
                        hp: parseInt(m[2], 10),
                        maxHp: parseInt(m[3], 10),
                        fainted: l.includes(':fnt:') || parseInt(m[2], 10) === 0
                    };
                }).filter(Boolean);
                return { team: name, poke };
            });
        })()`);
    }

    formatBattleHP(data) {
        if (!data || data.length === 0) return '';
        return data.map(t => {
            const pokes = t.poke.map(p => {
                const hpBar = p.fainted ? '\u2620' : this._hpBar(p.hp, p.maxHp);
                return p.name + ' ' + hpBar + ' ' + p.hp + '/' + p.maxHp;
            }).join(' | ');
            return t.team + ': ' + pokes;
        }).join('\n');
    }

    _hpBar(hp, max) {
        const pct = max > 0 ? hp / max : 0;
        if (pct > 0.5) return '\uD83D\uDFE2';
        if (pct > 0.25) return '\uD83D\uDFE0';
        return '\uD83D\uDD34';
    }

    async clickBattleButton(matcher) {
        // Check captcha trước khi click
        const captchaText = await this.getLastMessageText();
        if (captchaText && captchaText.toLowerCase().includes('captcha')) {
            await this.handleCaptcha();
            return false;
        }
        return this.exec(`(() => {
            const msgs = document.querySelectorAll('[role="article"]');
            const msg = msgs[msgs.length - 1];
            if (!msg) return false;
            const buttons = msg.querySelectorAll('button:not([disabled])');
            for (const btn of buttons) {
                const txt = btn.textContent.trim().toLowerCase();
                if (txt.includes(${JSON.stringify(matcher.toLowerCase())})) {
                    btn.click();
                    return txt;
                }
            }
            return false;
        })()`);
    }

    async waitBattleEnd() {
        for (let i = 0; i < 120; i++) {
            await delay(rand(800, 1200));
            const text = await this.getLastMessageText();
            if (!text) continue;
            const lower = text.toLowerCase();
            if (lower.includes('won the battle') || lower.includes('you won') || lower.includes('victory')) {
                return 'won';
            }
            if (lower.includes('lost the battle') || lower.includes('you lost') || lower.includes('you were defeated')) {
                return 'lost';
            }
            if (lower.includes('too many moves') || lower.includes('ended in a draw')) {
                return 'draw';
            }
            if (lower.includes('captcha')) { await this.handleCaptcha(); return 'captcha'; }
        }
        return 'timeout';
    }

    async execBattle() {
        this.log('[B] ⚔️ Đang battle...');

        const lastText = await this.getLastMessageText();
        if (lastText && lastText.includes('Took too long to use a move')) {
            this.log('[B] ⏰ Battle timeout từ lần trước, bỏ qua cycle này');
            return;
        }

        const cmd = this.getBattleFullCommand();
        if (!cmd) { this.log('[B] ⚠️ Chưa cấu hình battle target (Settings > Battle)'); return; }

        this.stats.recordBattle();

        this.state.battleInProgress = true;
        this._lastHpLog = '';

        await this.clearAndType(cmd);
        if (this.state.paused) {
            this.state.battleInProgress = false;
            return;
        }
        for (let r = 0; r < 6; r++) {
            await delay(500);
            if (await this.handleRateLimit('[B]', cmd)) break;
            if (await this.getLastEmbed()) break;
        }
        await delay(rand(2000, 4000));

        for (let cycle = 0; cycle < 60; cycle++) {
            if (this.state.paused) break;
            await delay(rand(800, 1200));
            if (this.state.paused) break;

            const battleStatus = await this.isBattleActive();
            if (battleStatus === 'captcha') { this.state.battleInProgress = false; return; }
            if (battleStatus === 'ended') {
                this.log(`[B] ✅ Battle kết thúc!`);
                this.state.battleInProgress = false;
                return;
            }

            const text = await this.getLastMessageText();
            if (!text) continue;
            const lower = text.toLowerCase();

            if (lower.includes('captcha')) { await this.handleCaptcha(); this.state.battleInProgress = false; return; }

            if (lower.includes('no npc found') || lower.includes('no user found')) {
                this.log(`[B] ⚠️ ${text}`);
                this.state.battleInProgress = false;
                return;
            }

            if (lower.includes('won the battle') || lower.includes('you won') || lower.includes('victory')) {
                this.log(`[B] ✅ Chiến thắng!`);
                this.stats.recordBattleResult(true);
                this.state.battleInProgress = false;
                return;
            }

            if (lower.includes('lost the battle') || lower.includes('you lost') || lower.includes('you were defeated')) {
                this.log(`[B] ❌ Thua cuộc!`);
                this.stats.recordBattleResult(false);
                this.state.battleInProgress = false;
                return;
            }

            if (lower.includes('too many moves') || lower.includes('ended in a draw')) {
                this.log(`[B] 🤝 Hòa!`);
                this.stats.recordBattleDraw();
                this.state.battleInProgress = false;
                return;
            }

            const buttons = await this.getBattleButtons();
            if (!buttons || buttons.length === 0) continue;

            const btnTexts = buttons.map(b => b.text.toLowerCase());

            const hasFight = btnTexts.some(t => t === 'fight');
            const hasNumberedMoves = btnTexts.some(t => /^[1-4]$/.test(t));
            const hasBack = btnTexts.some(t => t === 'back');
            const hasRun = btnTexts.some(t => t === 'run');
            const hasForfeit = btnTexts.some(t => t === 'forfeit');

            const namedMoveButtons = buttons.filter(b => {
                const t = b.text.toLowerCase();
                return !['fight', 'poke', 'run', 'back', 'forfeit', 'catch'].includes(t) && !b.isPoke;
            });

            const hasFaintedText = lower.includes('fainted') || lower.includes('cannot battle');
            const hasFaintedPoke = hasFaintedText && await this.exec(`(() => {
                const msgs = document.querySelectorAll('[role="article"]');
                const msg = msgs[msgs.length - 1];
                if (!msg) return false;
                return Array.from(msg.querySelectorAll('button[disabled]'))
                    .some(b => b.querySelector('[class*="statusDot"]'));
            })()`);
            const needsSwitch = hasFaintedPoke;

            // Log HP status when data changes
            let hpData = null;
            if (!hasFight && !hasRun) {
                hpData = await this.getBattleHP();
                if (hpData) {
                    const hpStr = this.formatBattleHP(hpData);
                    if (hpStr !== this._lastHpLog) {
                        this._lastHpLog = hpStr;
                        this.log(`[B] 📊 HP:\n${hpStr}`);
                    }
                }
            }

            if (hasFight) {
                await delay(rand(500, 1000));
                const clicked = await this.clickBattleButton('Fight');
                if (clicked) this.log(`[B] 👊 Chọn Fight`);
                continue;
            }

            if (hasNumberedMoves) {
                const strategy = CONFIG.BATTLE_MOVE_SELECTION;
                const moveBtns = buttons.filter(b => /^[1-4]$/.test(b.text.trim()));
                let moveIdx;
                if (strategy === 'first') moveIdx = 0;
                else if (strategy === 'last') moveIdx = moveBtns.length - 1;
                else moveIdx = rand(0, moveBtns.length - 1);

                if (moveBtns[moveIdx]) {
                    await delay(rand(500, 1000));
                    const clicked = await this.clickBattleButton(moveBtns[moveIdx].text.trim());
                    if (clicked) this.log(`[B] ⚡ Dùng move ${moveBtns[moveIdx].text.trim()}`);
                    await delay(rand(2000, 4000));
                }
                continue;
            }

            if (needsSwitch) {
                const switchable = buttons.filter(b => b.isPoke);
                if (switchable.length > 0) {
                    await delay(rand(500, 1000));
                    const clicked = await this.clickBattleButton(switchable[0].text.trim());
                    if (clicked) this.log(`[B] 🔄 Đã switch Pokémon`);
                }
                continue;
            }

            if (hasBack) {
                await delay(rand(300, 800));
                await this.clickBattleButton('Back');
                continue;
            }

            if (namedMoveButtons.length > 0) {
                let moveIdx;
                const needsHeal = CONFIG.BATTLE_AUTO_HEAL && hpData && hpData[0] && hpData[0].poke.some(p => p.hp / p.maxHp < 0.5);
                if (needsHeal) {
                    const healIdx = namedMoveButtons.findIndex(b => b.text.toLowerCase() === 'recover');
                    if (healIdx !== -1) {
                        moveIdx = healIdx;
                        this.log(`[B] 💚 HP thấp, chọn Recover`);
                    }
                }
                if (moveIdx === undefined) {
                    const strategy = CONFIG.BATTLE_MOVE_SELECTION;
                    if (strategy === 'first') moveIdx = 0;
                    else if (strategy === 'last') moveIdx = namedMoveButtons.length - 1;
                    else moveIdx = rand(0, namedMoveButtons.length - 1);
                }

                await delay(rand(500, 1000));
                const clicked = await this.clickBattleButton(namedMoveButtons[moveIdx].text.trim());
                if (clicked) this.log(`[B] ⚡ Dùng move ${namedMoveButtons[moveIdx].text.trim()}`);
                await delay(rand(2000, 4000));
                continue;
            }

            if (hasRun || hasForfeit) {
                continue;
            }
        }

        if (this.state.paused) {
            this.state.battleInProgress = false;
            return;
        }
        const result = await this.waitBattleEnd();
        if (result === 'won') {
            this.log(`[B] ✅ Chiến thắng!`);
            this.stats.recordBattleResult(true);
        } else if (result === 'lost') {
            this.log(`[B] ❌ Thua cuộc!`);
            this.stats.recordBattleResult(false);
        } else if (result === 'draw') {
            this.log(`[B] 🤝 Hòa!`);
            this.stats.recordBattleDraw();
        } else if (result === 'timeout') {
            this.log('[B] ⚠️ Battle timeout');
        }
        this.state.battleInProgress = false;
    }

    getBattleFullCommand() {
        const target = (this.profile.battleTarget || '').trim();
        if (!target) return '';
        return `;battle ${this.profile.battleType || 'user'} ${target}`;
    }

    // ── Input ───────────────────────────────────────────────────────────

    async clearTextbox() {
        const len = await this.exec(`document.querySelector('[role="textbox"]')?.textContent?.length || 0`);
        for (let i = 0; i < len; i++) {
            await this.exec(`(() => {
                const el = document.querySelector('[role="textbox"]');
                if (!el) return;
                el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', code: 'Backspace', keyCode: 8, which: 8, bubbles: true }));
                el.dispatchEvent(new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true }));
                el.dispatchEvent(new InputEvent('input', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true }));
                el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Backspace', code: 'Backspace', keyCode: 8, which: 8, bubbles: true }));
            })()`);
            await delay(rand(40, 80));
        }
    }

    async clearAndType(text) {
        this._pendingRemaining = null;
        await this.exec(`document.querySelector('[role="textbox"]')?.click()`);
        await delay(rand(200, 600));
        for (let attempt = 0; attempt < 3; attempt++) {
            if (this.state.paused) return;
            await this.clearTextbox();
            if (this.state.paused) return;
            await this.humanType(text);
            if (this.state.paused) return;
            await delay(rand(200, 500));
            const got = await this.exec(`document.querySelector('[role="textbox"]')?.textContent?.trim() || ''`);
            if (got === text) break;
        }
        if (this.state.paused) return;
        await this.exec(`(() => {
            const el = document.querySelector('[role="textbox"]');
            if (!el) return;
            el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
            el.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
            el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
        })()`);
    }

    async typeInChat(text) {
        await this.exec(`document.querySelector('[role="textbox"]')?.click()`);
        await delay(rand(200, 600));
        for (let attempt = 0; attempt < 3; attempt++) {
            await this.clearTextbox();
            await this.humanType(text);
            await delay(rand(200, 600));
            const got = await this.exec(`document.querySelector('[role="textbox"]')?.textContent?.trim() || ''`);
            if (got === text) break;
        }
        await this.exec(`(() => {
            const el = document.querySelector('[role="textbox"]');
            if (!el) return;
            el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
            el.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
            el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
        })()`);
    }

    // ── Captcha ─────────────────────────────────────────────────────────

    _saveFailedCaptcha() {
        if (!this._lastAiCaptchaBuf) return;
        const dir = path.join(__dirname, '..', '..', '.temp', 'captcha');
        fs.mkdirSync(dir, { recursive: true });
        const filename = `${this.profile.name}_${this._lastAiPrediction || 'unknown'}_${Date.now()}.png`;
        fs.writeFileSync(path.join(dir, filename), this._lastAiCaptchaBuf);
        this.log(`[CAPTCHA] 💾 Đã lưu captcha sai vào .temp/captcha/${filename}`);
        this._lastAiCaptchaBuf = null;
        this._lastAiPrediction = null;
    }

    async captureScreenshot() {
        try {
            await delay(500);
            const image = await this.wc.capturePage();
            return image.toPNG();
        } catch (e) {
            this.log('[SCREENSHOT] Lỗi chụp:', e.message);
            return null;
        }
    }

    async typeCode(code, source = 'Telegram') {
        await this.clearAndType(code);
        this.log(`[CAPTCHA] ✅ Đã gõ mã captcha từ ${source}`);
    }

    async handleCaptcha() {
        if (this.savedState) return;
        this.savedState = { autoSpawn: this.state.autoSpawn, autoFish: this.state.autoFish, autoBattle: this.state.autoBattle, autoSwap: this.state.autoSwap, swapBatchEntries: this.state.swapBatchEntries };
        this.state.autoSpawn = false;
        this.state.autoFish = false;
        this.state.autoBattle = false;
        this.state.autoSwap = false;
        this.captchaStartedAt = Date.now();
        this._lastCaptchaNotify = Date.now();
        this.log('🚨 CAPTCHA DETECTED! All auto modes OFF.');
        this.log('⏳ Đợi captcha được giải, sẽ tự động resume...');
        this.lastCaptchaImageUrl = await this.getCaptchaImageUrl();
        if (!this.lastCaptchaImageUrl) this.log('[CAPTCHA] Không tìm thấy URL ảnh captcha từ Discord embed, fallback screenshot...');
        const buf = await this.fetchCaptchaImage(this.lastCaptchaImageUrl);
        if (buf && this.aiCaptchaAttempts < CONFIG.AUTO_CAPTCHA_MAX_ATTEMPTS) {
            if (await this.runAiCaptcha(buf)) return;
        }

        // AI thất bại (hết lượt hoặc lỗi) → mới gửi thông báo
        if (this.aiCaptchaAttempts >= CONFIG.AUTO_CAPTCHA_MAX_ATTEMPTS) {
            await sendWebhook('🚨 **CAPTCHA DETECTED!** Bot đã tắt hết auto mode. Vui lòng giải captcha!', this.profile.discordUserId);
            if (this.onCaptcha) this.onCaptcha();
            if (CONFIG.TELEGRAM_NOTIFY && CONFIG.TELEGRAM_BOT_TOKEN && CONFIG.TELEGRAM_CHAT_ID) {
                if (buf) {
                    await sendCaptchaToTelegram(buf, this.profile.name, this.profile.discordUserId);
                } else {
                    this.log('[CAPTCHA] ⚠️ Không có ảnh captcha (cả URL và screenshot đều fail), gửi text fallback');
                    await sendTelegram('🚨 CAPTCHA DETECTED! Reply mã captcha vào đây!', this.profile.name);
                }
            } else {
                this.log('[CAPTCHA] ⚠️ Telegram notify disabled hoặc thiếu token/chatId, gửi text fallback...');
                await sendTelegram('🚨 CAPTCHA DETECTED! Giải captcha trong Discord ngay!', this.profile.name);
            }
        }
    }

    // ── Sidebar collapse ────────────────────────────────────────────────

    async injectSidebarCollapse() {
        const result = await this.exec(`(() => {
            if (!document.querySelector('.sdc-style')) {
                const style = document.createElement('style');
                style.className = 'sdc-style';
                style.textContent = '.sdc-sidebar{transition:width .3s ease,min-width .3s ease,flex-basis .3s ease!important;overflow:hidden!important}.sdc-sidebar.sdc-collapsed{width:0!important;min-width:0!important;flex-basis:0!important;padding:0!important}';
                document.head.appendChild(style);
            }

            let elements = document.querySelectorAll('.sdc-sidebar');
            if (elements.length === 0) {
                const sidebar = document.querySelector('nav[class*="sidebar_"], aside[class*="sidebar_"], div[class*="sidebar_"]');
                if (!sidebar) return 'no-sidebar';

                const wrapper = sidebar.querySelector('[class*="wrapper_"]');
                const sidebarList = sidebar.querySelector('[class*="sidebarList_"]');
                const panels = sidebar.querySelector('[class*="panels_"]');
                const sep = document.querySelector('div[role="separator"][aria-orientation="vertical"][aria-label="Resize Sidebar"]');
                elements = [wrapper, sidebarList, panels, sep].filter(Boolean);
                elements.forEach(el => el.classList.add('sdc-sidebar'));
            }

            const collapsed = elements[0].classList.contains('sdc-collapsed');
            elements.forEach(el => el.classList.toggle('sdc-collapsed', !collapsed));
            return collapsed ? 'expanded' : 'collapsed';
        })()`);
        if (result === 'collapsed' || result === 'expanded') {
            this.state.sidebarCollapsed = result === 'collapsed';
        }
    }

    // ── Core action loops ───────────────────────────────────────────────

    getDynamicCooldown(base) {
        const variance = CONFIG.COOLDOWN_VARIANCE_MIN + Math.random() * (CONFIG.COOLDOWN_VARIANCE_MAX - CONFIG.COOLDOWN_VARIANCE_MIN);
        this.state.cooldownMultiplier += (Math.random() - 0.48) * 0.05;
        this.state.cooldownMultiplier = Math.max(0.6, Math.min(2.0, this.state.cooldownMultiplier));
        return Math.round(base * variance * this.state.cooldownMultiplier);
    }

    async safeDelay(ms) {
        const step = 500;
        for (let passed = 0; passed < ms; passed += step) {
            if (this.state.browserClosed) return;
            await delay(Math.min(step, ms - passed));
        }
    }

    async idleHandler(restoreState = true) {
        const recentText = await this.getLastMessages(5);
        const lowerRecent = (recentText || '').toLowerCase();
        const saved = !!this.savedState;
        const hasThank = lowerRecent.includes('thank you') || lowerRecent.includes('you can now catch');
        if (saved && hasThank) {
            if (restoreState) {
                this.state.autoSpawn = this.savedState.autoSpawn;
                this.state.autoFish = this.savedState.autoFish;
                this.state.autoBattle = this.savedState.autoBattle;
                this.state.autoSwap = this.savedState.autoSwap || false;
                this.state.swapBatchEntries = this.savedState.swapBatchEntries || null;
            }
            this.log(restoreState ? '✅ CAPTCHA SOLVED! Restored previous state.' : '✅ CAPTCHA SOLVED! (giữ nguyên pause)');
            this.log(`[STATUS] Auto Spawn: ${this.state.autoSpawn} | Auto Fish: ${this.state.autoFish} | Auto Battle: ${this.state.autoBattle} | Auto Swap: ${this.state.autoSwap}`);
            if (!this._solvedByAI) {
                if (CONFIG.WEBHOOK_URL) await sendWebhook('✅ Captcha solved, bot resumed!', this.profile.discordUserId);
                await sendTelegram('✅ Captcha solved! Bot tiếp tục tự động.', this.profile.name);
            }
            this._solvedByAI = false;
            this.aiCaptchaAttempts = 0;
            this._lastAiCaptchaBuf = null;
            this._lastAiPrediction = null;
            this.savedState = null;
        }

        if (this.savedState && lowerRecent.includes('temporarily banned')) {
            this.log('❌ CAPTCHA FAILED! Đã bị ban tạm thời.');
            if (CONFIG.WEBHOOK_URL) await sendWebhook(restoreState ? '❌ Captcha failed, banned for 15min' : '❌ Captcha failed, banned (paused)', this.profile.discordUserId);
            await sendTelegram(restoreState ? '❌ Captcha sai! Bị ban 15 phút. Đang chờ tự động resume...' : '❌ Captcha sai! Bị ban 15 phút (bot đang pause).', this.profile.name);
            this.log(`⏳ Chờ ${CONFIG.CAPTCHA_BAN_WAIT_MS / 1000}s để hết ban...`);
            const prevSaved = this.savedState;
            this.savedState = null;
            await delay(CONFIG.CAPTCHA_BAN_WAIT_MS);
            if (restoreState) {
                this.state.autoSpawn = prevSaved.autoSpawn;
                this.state.autoFish = prevSaved.autoFish;
                this.state.autoBattle = prevSaved.autoBattle;
                this.state.autoSwap = prevSaved.autoSwap || false;
                this.state.swapBatchEntries = prevSaved.swapBatchEntries || null;
                this.log('✅ Đã hết ban, restored previous state.');
            } else {
                this.log('✅ Đã hết ban, vẫn giữ nguyên pause.');
            }
            this._saveFailedCaptcha();
            this.state.banServedAt = Date.now();
            this.lastCaptchaImageUrl = null;
            this.aiCaptchaAttempts++;
        }

        if (this.state.banServedAt && Date.now() - this.state.banServedAt < CONFIG.STALE_CAPTCHA_SKIP_MS) return;
        if (!this.savedState) { await this.checkCaptcha(); return; }
        const newUrl = await this.getCaptchaImageUrl();
        if (!newUrl) {
            if (Date.now() - this.captchaStartedAt > 90 * 1000) {
                if (restoreState) {
                    this.log('[CAPTCHA] ⏰ Hết thời gian chờ captcha, tự động resume...');
                    this.state.autoSpawn = this.savedState.autoSpawn;
                    this.state.autoFish = this.savedState.autoFish;
                    this.state.autoBattle = this.savedState.autoBattle;
                    this.state.autoSwap = this.savedState.autoSwap || false;
                    this.state.swapBatchEntries = this.savedState.swapBatchEntries || null;
                    this._solvedByAI = false;
                    this.aiCaptchaAttempts = 0;
                    this._lastAiCaptchaBuf = null;
                    this._lastAiPrediction = null;
                    this.savedState = null;
                }
            }
            return;
        }
        const urlChanged = newUrl !== this.lastCaptchaImageUrl;
        const shouldNotify = urlChanged || !this._lastCaptchaNotify || Date.now() - this._lastCaptchaNotify > 12000;
        if (urlChanged) {
            this.lastCaptchaImageUrl = newUrl;
            this._solvedByAI = false;
            this.aiCaptchaAttempts++;
            this._saveFailedCaptcha();
            const remaining = CONFIG.AUTO_CAPTCHA_MAX_ATTEMPTS - this.aiCaptchaAttempts;
            if (remaining > 0) {
                this.log(`[AI] ❌ AI nhập sai, còn ${remaining} lượt thử...`);
                const buf = await this.fetchCaptchaImage(newUrl);
                await this.runAiCaptcha(buf);
                return;
            } else {
                this.log('[AI] ❌ AI hết lượt thử, chuyển sang chế độ manual.');
            }
        }
        if (shouldNotify && this.aiCaptchaAttempts >= CONFIG.AUTO_CAPTCHA_MAX_ATTEMPTS) {
            this._lastCaptchaNotify = Date.now();
            if (urlChanged) {
                this.log('[CAPTCHA] Captcha mới xuất hiện, gửi lại ảnh lên Telegram...');
                await sendTelegram('❌ Captcha sai! Nhập mã captcha mới bên dưới:', this.profile.name);
            }
            let buf = null;
            try {
                const res = await fetch(newUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } });
                buf = Buffer.from(await res.arrayBuffer());
            } catch (e) {
                this.log('[CAPTCHA] Lỗi tải ảnh URL, fallback screenshot:', e.message);
            }
            if (!buf) buf = await this.captureScreenshot();
            if (buf) await sendCaptchaToTelegram(buf, this.profile.name, this.profile.discordUserId);
        }
    }

    async handleCatchResult(label, data, rarity) {
        const isFishing = label === '[F]';
        await delay(rand(500, 1000));
        const used = await this.tryCatch(rarity, isFishing, data?.pokeName, data?.borderLeftColor);
        if (used) {
            await this.checkCatchResult(label, isFishing, data?.borderLeftColor);
        } else {
            this.log(`${label} ⚠️ Không click được nút bắt`);
        }
    }

    _cmd(arr, key) {
        if (!Array.isArray(arr)) return arr;
        const cache = this._cmdCache[key] || (this._cmdCache[key] = {});
        if (!cache.cmd || cache.uses >= cache.limit) {
            cache.cmd = arr[rand(0, arr.length - 1)];
            cache.limit = rand(20, 40);
            cache.uses = 0;
        }
        cache.uses++;
        return cache.cmd;
    }

    async fetchCaptchaImage(url) {
        let buf = null;
        try {
            const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
            buf = Buffer.from(await res.arrayBuffer());
        } catch (e) {
            this.log('[CAPTCHA] Lỗi tải ảnh URL, fallback screenshot:', e.message);
        }
        if (!buf) buf = await this.captureScreenshot();
        return buf;
    }

    async runAiCaptcha(buf) {
        if (!buf || !CONFIG.AUTO_CAPTCHA) return false;
        try {
            const b64 = buf.toString('base64');
            const data = await aiWorker.predict(b64);
            if (data && data.predicted) {
                this.log(`[AI] Dự đoán CAPTCHA là: ${data.predicted}`);
                this._lastAiCaptchaBuf = buf;
                this._lastAiPrediction = data.predicted;
                const variance = CONFIG.COOLDOWN_VARIANCE_MIN + Math.random() * (CONFIG.COOLDOWN_VARIANCE_MAX - CONFIG.COOLDOWN_VARIANCE_MIN);
                const delayMs = Math.round(CONFIG.AUTO_SOLVE_CAPTCHA_DELAY * variance);
                await delay(delayMs);
                this._solvedByAI = true;
                await this.typeCode(data.predicted, 'AI');
                return true;
            }
        } catch (e) {
            this.log(`[AI] Lỗi AI worker: ${e.message}`);
        }
        return false;
    }

    async execSpawn() {
        this.log('[S] 🌿 Đang săn Pokémon...');
        this.stats.recordSpawn();
        const spawnCmd = this._cmd(CONFIG.SPAWN_COMMAND, 'spawn');
        await this.clearAndType(spawnCmd);
        if (this.state.paused) return;
        await this.randomScroll();

        const maxCycles = rand(40, 80);
        let found = false;
        for (let i = 0; i < maxCycles; i++) {
            if (i > 0 && i % 15 === 0) await delay(rand(1500, 4000));
            await delay(rand(400, 700));
            const data = await this.getLastEmbed();
            if (!data) {
                if (await this.handleRateLimit('[S]', spawnCmd)) {
                    await this.randomScroll();
                }
                continue;
            }
            if (data.full.toLowerCase().includes('captcha') || data.author.toLowerCase().includes('captcha')) {
                await this.handleCaptcha(); found = true; break;
            }
            const banWait = await this.checkForBan();
            if (banWait === 0) { this.log('[S] ✅ Ban đã hết, tiếp tục...'); found = true; break; }
            if (banWait) { this.log('[S] ⛔ Đang bị ban, chờ ' + Math.ceil(banWait / 1000) + 's...'); await delay(banWait + 2000); found = true; break; }
            if (data.full.toLowerCase().includes('daily catch limit')) {
                this.log('[S] ⛔ Đã đạt giới hạn bắt trong ngày, tắt spawn...');
                this.state.autoSpawn = false;
                found = true; break;
            }
            if (data.pokeName) {
                const rarity = await this.readRarityFromEmbed(data);
                this.log(`[S] 🐾 Phát hiện: ${colorByBorder(`${data.pokeName} - ${rarity}`, data.borderLeftColor)}`);
                await this.handleCatchResult('[S]', data, rarity);
                found = true; break;
            }
        }
        if (!found) this.log('[S] ⚠️ Bot không phản hồi kịp thời.');
        await this.checkEggReady();
    }

    async execFish() {
        this.log('[F] 🎣 Đang câu cá...');
        this.stats.recordFish();
        const fishCmd = this._cmd(CONFIG.FISH_COMMAND, 'fish');
        await this.clearAndType(fishCmd);
        if (this.state.paused) return;
        await this.randomScroll();

        const maxCycles = rand(40, 80);
        let found = false;
        for (let i = 0; i < maxCycles; i++) {
            if (i > 0 && i % 15 === 0) await delay(rand(1500, 4000));
            await delay(rand(400, 700));
            const data = await this.getLastEmbed();
            if (!data) {
                if (await this.handleRateLimit('[F]', fishCmd)) {
                    await this.randomScroll();
                }
                continue;
            }
            if (data.full.toLowerCase().includes('captcha') || data.author.toLowerCase().includes('captcha')) {
                await this.handleCaptcha(); found = true; break;
            }
            const banWait = await this.checkForBan();
            if (banWait === 0) { this.log('[F] ✅ Ban đã hết, tiếp tục...'); found = true; break; }
            if (banWait) { this.log('[F] ⛔ Đang bị ban, chờ ' + Math.ceil(banWait / 1000) + 's...'); await delay(banWait + 2000); found = true; break; }

            if (data.full.toLowerCase().includes('got away')) {
                this.log('[F] 😞 Pokémon đã thoát!');
                found = true; break;
            }
            if (data.content && (data.content.toLowerCase().includes('not even a nibble'))) {
                this.log('[F] 😴 Không có cá cắn câu.');
                found = true; break;
            }
            const rodClicked = await this.clickRod();
            if (rodClicked) {
                this.log('[F] 🎣 Cá cắn câu! Đã giựt cần!');
                const fishResult = await this.waitForFishPoke();
                if (fishResult.type === 'gone') {
                    this.log('[F] 😞 Pokémon đã thoát!');
                } else if (fishResult.type === 'poke') {
                    const { pokeName, footer } = fishResult;
                    this.log(`[F] 🐟 ${colorByBorder(pokeName, fishResult.data.borderLeftColor)} xuất hiện!`);
                    await this.handleCatchResult('[F]', fishResult.data, footer);
                } else {
                    this.log('[F] ⚠️ Pokémon không xuất hiện kịp thời.');
                }
                found = true; break;
            }
        }
        if (!found) this.log('[F] ⚠️ Bot không phản hồi kịp thời.');
        await this.checkEggReady();
    }

    // ── Swap ────────────────────────────────────────────────────────────

    async execSwap() {
        const entries = this.state.swapBatchEntries;
        if (!entries || entries.length === 0) {
            this.state.autoSwap = false;
            this.state.swapBatchEntries = null;
            if (this._swapTotal > 0) this.log(`[SWAP] ✅ Hoàn thành swap (${this._swapCount}/${this._swapTotal})`);
            this._swapCount = 0;
            this._swapTotal = 0;
            return;
        }

        if (this._swapTotal === 0) {
            this._swapTotal = entries.reduce((sum, e) => sum + e.count, 0);
            const detail = entries.map(e => `${e.id}x${e.count}`).join(', ');
            this.log(`[SWAP] 📋 Danh sách swap: ${detail} (tổng ${this._swapTotal} lần)`);
        }

        const entry = entries[0];
        const cmd = `;swap ${entry.id}`;
        this._swapCount++;
        this.log(`[SWAP] 🔄 [${this._swapCount}/${this._swapTotal}] ${cmd}`);
        this.stats.recordSpawn();

        await this.clearAndType(cmd);
        if (this.state.paused) return;
        await this.randomScroll();

        const maxCycles = rand(40, 80);
        let found = false;
        for (let i = 0; i < maxCycles; i++) {
            if (i > 0 && i % 15 === 0) await delay(rand(1500, 4000));
            await delay(rand(400, 700));

            const data = await this.getLastEmbed();
            if (!data) {
                if (await this.handleRateLimit('[SWAP]', cmd)) {
                    await this.randomScroll();
                }
                continue;
            }

            if (data.full.toLowerCase().includes('captcha') || data.author.toLowerCase().includes('captcha')) {
                await this.handleCaptcha(); found = true; break;
            }

            const banWait = await this.checkForBan();
            if (banWait === 0) { this.log('[SWAP] ✅ Ban đã hết, tiếp tục...'); found = true; break; }
            if (banWait) { this.log('[SWAP] ⛔ Đang bị ban, chờ ' + Math.ceil(banWait / 1000) + 's...'); await delay(banWait + 2000); found = true; break; }

            if (/do not own|you don't have/i.test(data.full)) {
                this.log(`[SWAP] ⛔ Không sở hữu ${entry.id}, bỏ qua...`);
                entries.shift();
                if (entries.length === 0) this.state.autoSwap = false;
                found = true; break;
            }

            if (data.pokeName) {
                const ball = getMaxBallByBorderColor(data.borderLeftColor);
                const footer = data.footer || '';
                this.log(`[SWAP] 🎁 Nhận: ${colorByBorder(data.pokeName + ' - ' + footer, data.borderLeftColor)}`);
                if (ball === 'masterball') {
                    await sendCatchWebhook(data.pokeName, footer, true, this.profile.discordUserId, data.imageUrl, data.borderLeftColor);
                    await sendTelegramCatch(data.pokeName, footer, true, this.profile.name, data.imageUrl);
                }
                entry.count--;
                if (entry.count <= 0) entries.shift();
                if (entries.length === 0) this.state.autoSwap = false;
                found = true; break;
            }
        }
        if (!found) this.log('[SWAP] ⚠️ Bot không phản hồi kịp thời.');
    }

    toggleSwap(val) {
        this.state.autoSwap = val ?? !this.state.autoSwap;
        this.state.inBreak = false;
        if (this.state.autoSwap && !this.loopRunning) this.startBot();
        if (!this.state.autoSwap && !this.state.autoSpawn && !this.state.autoFish && !this.state.autoBattle && this.loopRunning) this.stop();
    }

    // ── Main loop ───────────────────────────────────────────────────────

    async processCommandQueue() {
        if (this.state.isRunning || !this.commandQueue.length) return;
        const cmd = this.commandQueue.shift();
        this.state.pendingCommand = cmd;
        this.log(`[CMD] Đang gửi lệnh: ${cmd}`);

        await this.clearAndType(cmd);
        if (this.state.paused) {
            this.commandQueue.unshift(cmd);
            this.state.pendingCommand = null;
            return;
        }
        for (let r = 0; r < 6; r++) {
            await delay(500);
            if (await this.handleRateLimit('[CMD]', cmd)) break;
            if (await this.getLastEmbed()) break;
        }
        await delay(rand(3000, 6000));
        if (cmd === ';egg hatch') {
            await this.checkEggHatchResult();
        }
        this.state.pendingCommand = null;
    }

    async runBot() {
        this.state.sessionStart = Date.now();

        while (true) {
            if (this.state.browserClosed) break;
            try {
                const now = Date.now();

                if (this.state.paused) {
                    await this.idleHandler(false);
                    await this.safeDelay(1000);
                    continue;
                }

                // Nếu có action bị gián đoạn bởi pause, chạy lại action đó trước
                if (this._interruptedAction) {
                    const action = this._interruptedAction;
                    this._interruptedAction = null;
                    this.state.isRunning = true;
                    this.state.currentAction = action;
                    try {
                        await this.naturalPause();
                        if (action === 'spawn' && this.state.autoSpawn) { await this.execSpawn(); this.state.lastSpawn = Date.now(); }
                        else if (action === 'fish' && this.state.autoFish) { await this.execFish(); this.state.lastFish = Date.now(); }
                        else if (action === 'battle' && this.state.autoBattle) { await this.execBattle(); this.state.lastBattle = Date.now(); }
                        else if (action === 'swap' && this.state.autoSwap) { await this.execSwap(); this.state.lastSwap = Date.now(); }
                    } finally { this.state.isRunning = false; this.state.currentAction = ''; }
                    await this.naturalPause();
                    continue;
                }

                if (this.state.inBreak) {
                    if (this.state.breakCancelled || this.state.browserClosed || (this.state.breakUntil > 0 && Date.now() >= this.state.breakUntil)) {
                        this.state.inBreak = false;
                        this.state.breakUntil = 0;
                        this.state.sessionStart = Date.now();
                        this.state.cooldownMultiplier = 1;
                        this.state.breakCancelled = false;
                    } else {
                        await delay(1000);
                    }
                    continue;
                }

                const sessionElapsed = now - this.state.sessionStart;
                if (CONFIG.AUTO_BREAK && sessionElapsed > rand(CONFIG.SESSION_BREAK_MIN, CONFIG.SESSION_BREAK_MAX)) {
                    const breakMs = rand(CONFIG.SESSION_BREAK_DURATION_MIN, CONFIG.SESSION_BREAK_DURATION_MAX);
                    this.log(`[BREAK] 😴 Nghỉ giải lao ${(breakMs / 1000).toFixed(0)}s...`);
                    this.state.breakCancelled = false;
                    this.state.breakUntil = Date.now() + breakMs;
                    this.state.inBreak = true;
                    continue;
                }

                if (this.commandQueue.length && !this.state.isRunning) {
                    await this.processCommandQueue();
                    continue;
                }

                if (this.state.autoSwap && !this.state.isRunning) {
                    if (!this.state.swapBatchEntries || this.state.swapBatchEntries.length === 0) {
                        this.state.autoSwap = false;
                        continue;
                    }
                    if (now - this.state.lastSwap >= this.getDynamicCooldown(CONFIG.COOLDOWN.swap)) {
                        if (Math.random() < CONFIG.SKIP_CYCLE_CHANCE) {
                            this.state.lastSwap = now;
                            await this.safeDelay(rand(3000, 8000));
                            continue;
                        }
                        this.state.isRunning = true;
                        this.state.currentAction = 'swap';
                        try {
                            await this.naturalPause();
                            await this.execSwap();
                            if (!this.state.paused) this.state.lastSwap = Date.now();
                        } finally { this.state.isRunning = false; this.state.currentAction = ''; }
                        await this.naturalPause();
                        continue;
                    }
                }

                if (!this.state.autoSpawn && !this.state.autoFish && !this.state.autoBattle && !this.state.autoSwap) {
                    await this.idleHandler();
                    await this.safeDelay(rand(800, 1500));
                    continue;
                }
                if (this.state.autoSpawn && !this.state.isRunning) {
                    if (now - this.state.lastSpawn >= this.getDynamicCooldown(CONFIG.COOLDOWN.spawn)) {
                        if (Math.random() < CONFIG.SKIP_CYCLE_CHANCE) {
                            this.state.lastSpawn = now;
                            await this.safeDelay(rand(3000, 8000));
                            continue;
                        }
                        this.state.isRunning = true;
                        this.state.currentAction = 'spawn';
                        try {
                            await this.naturalPause();
                            await this.execSpawn();
                            if (!this.state.paused) this.state.lastSpawn = Date.now();
                        } finally { this.state.isRunning = false; this.state.currentAction = ''; }
                        await this.naturalPause();
                        continue;
                    }
                }

                if (this.state.autoFish && !this.state.isRunning) {
                    if (now - this.state.lastFish >= this.getDynamicCooldown(CONFIG.COOLDOWN.fish)) {
                        if (Math.random() < CONFIG.SKIP_CYCLE_CHANCE) {
                            this.state.lastFish = now;
                            await this.safeDelay(rand(3000, 8000));
                            continue;
                        }
                        this.state.isRunning = true;
                        this.state.currentAction = 'fish';
                        try {
                            await this.naturalPause();
                            await this.execFish();
                            if (!this.state.paused) this.state.lastFish = Date.now();
                        } finally { this.state.isRunning = false; this.state.currentAction = ''; }
                        await this.naturalPause();
                        continue;
                    }
                }

                if (this.state.autoBattle && !this.state.isRunning) {
                    if (now - this.state.lastBattle >= this.getDynamicCooldown(CONFIG.COOLDOWN.battle)) {
                        if (Math.random() < CONFIG.SKIP_CYCLE_CHANCE) {
                            this.state.lastBattle = now;
                            await this.safeDelay(rand(3000, 8000));
                            continue;
                        }
                        this.state.isRunning = true;
                        this.state.currentAction = 'battle';
                        try {
                            await this.naturalPause();
                            await this.execBattle();
                            if (!this.state.paused) this.state.lastBattle = Date.now();
                        } finally { this.state.isRunning = false; this.state.currentAction = ''; }
                        await this.naturalPause();
                        continue;
                    }
                }

                await this.checkCaptcha();
                await this.safeDelay(rand(500, 1000));
            } catch (err) {
                if (this.state.browserClosed) break;
                console.error(`[${this.profile.name}] Lỗi:`, err.message);
            }
        }
        this.loopRunning = false;
    }

    async startBot() {
        if (this.loopRunning) return;
        this.loopRunning = true;
        this.state.sessionStart = Date.now();
        this.runBot();
    }

    startSidebarCheck() {
        if (this._sidebarCheck) return;
        this._sidebarCheck = setInterval(async () => {
            try {
                this.state.sidebarReady = !!(await this.exec(`(() => {
                    if (document.querySelector('.sdc-sidebar')) return true;
                    return !!(document.querySelector('nav[class*="sidebar_"], aside[class*="sidebar_"], div[class*="sidebar_"]'));
                })()`));
            } catch { }
        }, 5000);
    }

    stopSidebarCheck() {
        clearInterval(this._sidebarCheck);
        this._sidebarCheck = null;
    }

    break() {
        if (this.state.inBreak) return;
        const breakMs = rand(CONFIG.SESSION_BREAK_DURATION_MIN, CONFIG.SESSION_BREAK_DURATION_MAX);
        this.log(`[BREAK] 😴 Nghỉ giải lao thủ công ${(breakMs / 1000).toFixed(0)}s...`);
        this.state.breakCancelled = false;
        this.state.breakUntil = Date.now() + breakMs;
        this.state.inBreak = true;
    }

    wake() {
        this.state.breakCancelled = true;
        this.state.inBreak = false;
        this.state.breakUntil = 0;
        this.state.sessionStart = Date.now();
        this.state.cooldownMultiplier = 1;
        this.log('[BREAK] ☕ Đã thoát break sớm!');
    }

    enqueueCommand(cmd) {
        if (!cmd || !cmd.trim()) return 'ignored';
        const trimmed = cmd.trim();
        const idx = this.commandQueue.indexOf(trimmed);
        if (idx !== -1) {
            this.commandQueue.splice(idx, 1);
            this.log(`[CMD] Đã xoá lệnh "${trimmed}" khỏi hàng chờ`);
            return 'removed';
        }
        if (this.state.pendingCommand === trimmed) return 'executing';
        this.commandQueue.push(trimmed);
        this.log(`[CMD] Đã xếp lệnh "${trimmed}" vào hàng chờ`);
        if (!this.loopRunning) this.startBot();
        return 'added';
    }

    toggleShopBuy(ballId, qty) {
        const prefix = `;shop buy ${ballId} `;
        const existing = this.commandQueue.filter(c => c.startsWith(prefix));
        if (existing.length > 0) {
            this.commandQueue = this.commandQueue.filter(c => !c.startsWith(prefix));
            this.log(`[CMD] Đã xoá lệnh "${prefix}..." khỏi hàng chờ`);
            return 'removed';
        }
        if (this.state.pendingCommand && this.state.pendingCommand.startsWith(prefix)) return 'executing';
        const cmd = `${prefix}${qty}`;
        this.commandQueue.push(cmd);
        this.log(`[CMD] Đã xếp lệnh "${cmd}" vào hàng chờ`);
        if (!this.loopRunning) this.startBot();
        return 'added';
    }

    stop() {
        this.stopSidebarCheck();
        this.state.autoSpawn = false;
        this.state.autoFish = false;
        this.state.autoBattle = false;
        this.state.autoSwap = false;
        this.state.swapBatchEntries = null;
        this.state.breakCancelled = true;
        this.state.paused = false;
        this.savedPauseState = null;
        this._pendingRemaining = null;
    }

    toggleBattle(val) {
        this.state.autoBattle = val ?? !this.state.autoBattle;
        this.state.inBreak = false;
        if (this.state.autoBattle && !this.loopRunning) this.startBot();
        if (!this.state.autoBattle && !this.state.autoSpawn && !this.state.autoFish && !this.state.autoSwap && this.loopRunning) this.stop();
    }

    toggleSpawn(val) {
        this.state.autoSpawn = val ?? !this.state.autoSpawn;
        this.state.inBreak = false;
        if (this.state.autoSpawn && !this.loopRunning) this.startBot();
        if (!this.state.autoSpawn && !this.state.autoFish && !this.state.autoBattle && !this.state.autoSwap && this.loopRunning) this.stop();
    }

    toggleFish(val) {
        this.state.autoFish = val ?? !this.state.autoFish;
        this.state.inBreak = false;
        if (this.state.autoFish && !this.loopRunning) this.startBot();
        if (!this.state.autoSpawn && !this.state.autoFish && !this.state.autoBattle && !this.state.autoSwap && this.loopRunning) this.stop();
    }

    handlePause() {
        if (!this.savedPauseState) {
            this.savedPauseState = { autoSpawn: this.state.autoSpawn, autoFish: this.state.autoFish, autoBattle: this.state.autoBattle, autoSwap: this.state.autoSwap, swapBatchEntries: this.state.swapBatchEntries };
        }
        // Lưu action đang chạy dở để resume tiếp tục
        if (this.state.currentAction && !this._interruptedAction) {
            this._interruptedAction = this.state.currentAction;
        }
        this.state.autoSpawn = false;
        this.state.autoFish = false;
        this.state.autoBattle = false;
        this.state.autoSwap = false;
        this.state.inBreak = false;
        this.state.breakUntil = 0;
        this.state.breakCancelled = true;
        this.state.paused = true;
        this.log(`[PAUSE] ⏸ Paused: Spawn OFF | Fish OFF | Battle OFF | Swap OFF`);
    }

    handleResume() {
        if (this.state.banServedAt && Date.now() - this.state.banServedAt < CONFIG.STALE_CAPTCHA_SKIP_MS) {
            const remain = Math.ceil((CONFIG.STALE_CAPTCHA_SKIP_MS - (Date.now() - this.state.banServedAt)) / 1000);
            this.log(`[PAUSE] ⛔ Đang trong thời gian chờ ban, còn ${remain}s, chưa thể resume!`);
            return;
        }
        this._pendingRemaining = null;
        if (this.savedPauseState) {
            this.state.autoSpawn = this.savedPauseState.autoSpawn;
            this.state.autoFish = this.savedPauseState.autoFish;
            this.state.autoBattle = this.savedPauseState.autoBattle;
            this.state.autoSwap = this.savedPauseState.autoSwap || false;
            this.state.swapBatchEntries = this.savedPauseState.swapBatchEntries || null;
            this.state.paused = false;
            const resumeAction = this._interruptedAction || '';
            this.log(`[PAUSE] ▶ Resumed: Spawn ${this.state.autoSpawn ? 'ON' : 'OFF'} | Fish ${this.state.autoFish ? 'ON' : 'OFF'} | Battle ${this.state.autoBattle ? 'ON' : 'OFF'} | Swap ${this.state.autoSwap ? 'ON' : 'OFF'}${resumeAction ? ` (tiếp tục ${resumeAction})` : ''}`);
            if ((this.state.autoSpawn || this.state.autoFish || this.state.autoBattle || this.state.autoSwap) && !this.loopRunning) this.startBot();
        }
        this.savedPauseState = null;
    }

    getStatus() {
        return {
            name: this.profile.name,
            autoSpawn: this.state.autoSpawn,
            autoFish: this.state.autoFish,
            autoBattle: this.state.autoBattle,
            autoSwap: this.state.autoSwap,
            running: this.loopRunning,
            inBreak: this.state.inBreak || false,
            currentAction: this.state.currentAction,
            commandQueue: this.commandQueue.slice(),
            pendingCommand: this.state.pendingCommand || null,
            elapsed: Math.floor((Date.now() - this.state.sessionStart) / 1000),
            paused: this.state.paused,
            spawns: this.stats.spawnCount,
            fish: this.stats.fishCount,
            caught: this.stats.catchCount,
            battles: this.stats.battleCount,
            battleWins: this.stats.battleWinCount,
            battleDraws: this.stats.battleDrawCount,
            sidebarReady: this.state.sidebarReady || false,
            sidebarCollapsed: this.state.sidebarCollapsed || false,
        };
    }
}

module.exports = { BotInstance };
