const path = require('path');
const fs = require('fs');
const { CONFIG, getMaxBall, getMaxBallByBorderColor, colorByRarity } = require('./config');
const Stats = require('./stats');
const { rand, delay } = require('./human-behavior');
const { sendCatchWebhook, sendTelegramCatch, sendWebhook, sendTelegram, showCaptchaAlert, closeCaptchaAlert, sendCaptchaToTelegram } = require('./notifier');

class BotInstance {
    constructor(idx, wc, profile) {
        this.idx = idx;
        this.wc = wc;
        this.profile = profile;
        this.state = {
            autoSpawn: false, autoFish: false, isRunning: false,
            lastSpawn: 0, lastFish: 0, banServedAt: 0,
            cooldownMultiplier: 1, sessionStart: Date.now(),
            breakCancelled: false, inBreak: false, breakUntil: 0, browserClosed: false, currentAction: '',
        };
        this.stats = new Stats(profile.name);
        this.loopRunning = false;
        this.messageChanged = false;
        this.savedState = null;
        this.savedPauseState = null;
        this.onCaptcha = null;
        this.lastCaptchaImageUrl = null;
        this.commandQueue = [];

        const logDir = path.dirname(CONFIG.LOG_FILE);
        fs.mkdirSync(logDir, { recursive: true });
        const logFile = path.resolve(logDir, `pokemeow_${profile.name}.log`);
        this._logStream = fs.createWriteStream(logFile, { flags: 'a' });
    }

    ts() {
        return new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }

    log(...args) {
        const msg = `[${this.ts()}] [${this.profile.name}] ${args.join(' ')}`;
        console.log(msg);
        try { this._logStream.write(msg + '\n'); } catch {}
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
        for (const ch of text) {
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
                const btn = document.querySelector('button:not([disabled]) img[alt*="${ball}" i]')?.closest('button');
                if (btn) btn.click();
                return !!btn;
            })()`);
        }
        return true;
    }

    async naturalPause() {
        if (Math.random() > CONFIG.NATURAL_PAUSE_CHANCE) return;
        const duration = rand(CONFIG.NATURAL_PAUSE_MIN, CONFIG.NATURAL_PAUSE_MAX);
        this.log(`⏸️  Tạm dừng ${(duration / 1000).toFixed(0)}s (hành vi tự nhiên)...`);
        await delay(duration);
    }

    // ── Discord DOM helpers ─────────────────────────────────────────────

    async getLastEmbed(offset = 0) {
        return this.exec(`(() => {
            const msgs = document.querySelectorAll('[role="article"]');
            const msg = msgs[msgs.length - 1 - ${offset}];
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
            const style = embed.getAttribute('style') || '';
            const colorMatch = style.match(/border-left-color:\s*([^;]+)/i);
            return {
                content: desc?.textContent || '',
                footer: footer?.textContent || '',
                full: embed.textContent,
                author: author?.textContent || '',
                pokeName: nameEl?.textContent?.trim() || '',
                imageUrl,
                borderLeftColor: colorMatch ? colorMatch[1].trim() : '',
            };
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

    async getCaptchaImageUrl() {
        return this.exec(`(() => {
            const msgs = document.querySelectorAll('[role="article"]');
            const recent = Array.from(msgs).slice(-5);
            for (const msg of recent.reverse()) {
                const embed = msg.querySelector('article[class*="embedFull"]');
                if (!embed) continue;
                if (!embed.textContent.toLowerCase().includes('captcha')) continue;
                const link = embed.querySelector('a[class*="originalLink"]');
                if (link && link.href) return link.href;
                const img = embed.querySelector('[class*="imageContent"] img, [class*="embedMedia"] img');
                if (img && img.src) return img.src;
            }
            return null;
        })()`);
    }

    async readRarityFromEmbed(data) {
        if (!data || !data.footer) return '';
        return data.footer.split('\n')[0].trim();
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
            const dashIdx = pokeName ? pokeName.lastIndexOf('-') : -1;
            const hasLongSuffix = dashIdx !== -1 && pokeName.length - dashIdx - 1 > 3;
            const specialName = pokeName && (pokeName.startsWith('Shiny') || pokeName.startsWith('Golden'));
            allowed = (hasLongSuffix || specialName) ? ['masterball'] : ['pokeball'];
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

    async waitForFishPokemon() {
        const maxCycles = rand(30, 50);
        for (let j = 0; j < maxCycles; j++) {
            await delay(rand(400, 700));
            const poke = await this.getLastEmbed();
            if (!poke || !poke.author) continue;
            if (poke.full.toLowerCase().includes('got away')) return { type: 'gone' };
            if (poke.full.toLowerCase().includes('your egg is ready to hatch')) return { type: 'timeout' };
            if (poke.footer && poke.footer.includes('Balls left') && poke.pokeName && poke.author.toLowerCase().includes('wild')) {
                return { type: 'pokemon', pokeName: poke.pokeName, footer: poke.footer, data: poke };
            }
        }
        return { type: 'timeout' };
    }

    async checkCatchResult(label, isFishing, borderLeftColor) {
        for (let j = 0; j < 50; j++) {
            await delay(rand(400, 700));
            let data = await this.getLastEmbed();
            if (!data) continue;
            let full = data.full;

            if (full.toLowerCase().includes('your egg is ready to hatch')) {
                data = await this.getLastEmbed(1);
                if (!data) continue;
                full = data.full;
            }
            if (full.includes('Great work') || full.includes('You caught a')) {
                const pokeName = data.pokeName || '';
                const rarity = data.footer || '';
                this.log(`${label} ✅ Bắt thành công ${colorByRarity(pokeName, rarity)}!`);
                this.stats.recordCatch(pokeName, rarity, true);
                const ball = getMaxBallByBorderColor(borderLeftColor);
                const shouldNotify = isFishing
                    ? (() => { const d = pokeName.lastIndexOf('-'); return (d !== -1 && pokeName.length - d - 1 > 3) || pokeName.startsWith('Shiny') || pokeName.startsWith('Golden'); })()
                    : ball === 'masterball' || ball === 'ultraball';
                if (shouldNotify) {
                    await sendCatchWebhook(pokeName, rarity, true, this.profile.discordUserId, data.imageUrl);
                    await sendTelegramCatch(pokeName, rarity, true, this.profile.name, data.imageUrl);
                }
                return true;
            }
            if (full.includes('broke out') || full.includes('got away')) {
                const pokeName = data.pokeName || '';
                const rarity = data.footer || '';
                this.log(`${label} ❌ ${colorByRarity(pokeName, rarity)} đã thoát!`);
                this.stats.recordCatch(pokeName, rarity, false);
                const ball = getMaxBallByBorderColor(borderLeftColor);
                const shouldNotify = isFishing
                    ? (() => { const d = pokeName.lastIndexOf('-'); return (d !== -1 && pokeName.length - d - 1 > 3) || pokeName.startsWith('Shiny') || pokeName.startsWith('Golden'); })()
                    : ball === 'masterball' || ball === 'ultraball';
                if (shouldNotify) {
                    await sendCatchWebhook(pokeName, rarity, false, this.profile.discordUserId, data.imageUrl);
                    await sendTelegramCatch(pokeName, rarity, false, this.profile.name, data.imageUrl);
                }
                return false;
            }
            if (full.includes('captcha')) { await this.handleCaptcha(); return null; }
        }
        this.log(`${label} ⚠️ Không xác định được kết quả bắt.`);
        return null;
    }

    async checkEggReady() {
        const data = await this.getLastEmbed();
        if (!data) return;
        if (!data.full.toLowerCase().includes('your egg is ready to hatch')) return;

        const hatch = ';egg hatch';
        const hold = ';egg hold';

        if (this.commandQueue.includes(hatch) || this.state.pendingCommand === hatch) return;
        if (this.commandQueue.includes(hold) || this.state.pendingCommand === hold) return;

        this.commandQueue = this.commandQueue.filter(c => c !== hatch && c !== hold);
        this.commandQueue.unshift(hold);
        this.commandQueue.unshift(hatch);

        this.log('[EGG] 🥚 Trứng sẵn sàng! Tự động xếp lệnh hatch → hold');
        if (!this.loopRunning) this.startBot();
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
        await this.exec(`document.querySelector('[role="textbox"]')?.click()`);
        await delay(rand(200, 600));
        for (let attempt = 0; attempt < 3; attempt++) {
            await this.clearTextbox();
            await this.humanType(text);
            await delay(rand(200, 500));
            const got = await this.exec(`document.querySelector('[role="textbox"]')?.textContent?.trim() || ''`);
            if (got === text) break;
            this.log(`[DEBUG] Lệnh sai (được: "${got}", mong muốn: "${text}"), gõ lại...`);
        }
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
            this.log(`[DEBUG] Lệnh sai (được: "${got}", mong muốn: "${text}"), gõ lại...`);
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

    async typeCode(code) {
        await delay(rand(200, 500));
        await this.exec(`document.querySelector('[role="textbox"]')?.click()`);
        await delay(rand(200, 400));
        for (const ch of code) {
            const upper = ch.toUpperCase();
            const isLetter = /[a-zA-Z]/.test(ch);
            const codeStr = isLetter ? `'Key${upper}'` : null;
            await this.exec(`(() => {
                const el = document.querySelector('[role="textbox"]');
                if (!el) return;
                el.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(ch)}, code: ${codeStr || JSON.stringify('Digit' + ch)}, bubbles: true }));
                el.dispatchEvent(new KeyboardEvent('keypress', { key: ${JSON.stringify(ch)}, code: ${codeStr || JSON.stringify('Digit' + ch)}, bubbles: true }));
                el.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ${JSON.stringify(ch)}, bubbles: true, cancelable: true }));
                el.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: ${JSON.stringify(ch)}, bubbles: true, cancelable: true }));
                el.dispatchEvent(new KeyboardEvent('keyup', { key: ${JSON.stringify(ch)}, code: ${codeStr || JSON.stringify('Digit' + ch)}, bubbles: true }));
            })()`);
            await delay(rand(40, 100));
        }
        await delay(rand(100, 300));
        await this.exec(`(() => {
            const el = document.querySelector('[role="textbox"]');
            if (!el) return;
            el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
            el.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
            el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
        })()`);
        this.log('[CAPTCHA] ✅ Đã gõ mã captcha từ Telegram');
    }

    async handleCaptcha() {
        if (this.savedState) return;
        this.savedState = { autoSpawn: this.state.autoSpawn, autoFish: this.state.autoFish };
        this.state.autoSpawn = false;
        this.state.autoFish = false;
        this.captchaStartedAt = Date.now();
        this.log('🚨 CAPTCHA DETECTED! All auto modes OFF.');
        this.log('⏳ Đợi captcha được giải, sẽ tự động resume...');
        await sendWebhook('🚨 **CAPTCHA DETECTED!** Bot đã tắt hết auto mode. Vui lòng giải captcha!', this.profile.discordUserId);
        if (CONFIG.TELEGRAM_NOTIFY && CONFIG.TELEGRAM_BOT_TOKEN && CONFIG.TELEGRAM_CHAT_ID) {
            let buf = null;
            this.lastCaptchaImageUrl = await this.getCaptchaImageUrl();
            if (this.lastCaptchaImageUrl) {
                try {
                    const res = await fetch(this.lastCaptchaImageUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } });
                    buf = Buffer.from(await res.arrayBuffer());
                    this.log('[CAPTCHA] Đã tải ảnh từ URL:', this.lastCaptchaImageUrl.slice(0, 60) + '...');
                } catch (e) {
                    this.log('[CAPTCHA] Lỗi tải ảnh từ URL, fallback screenshot:', e.message);
                }
            }
            if (!buf) buf = await this.captureScreenshot();
            if (buf) {
                await sendCaptchaToTelegram(buf, this.profile.name, this.idx);
            } else {
                await sendTelegram('🚨 CAPTCHA DETECTED! Reply mã captcha vào đây!', this.profile.name);
            }
        } else {
            await sendTelegram('🚨 CAPTCHA DETECTED! Giải captcha trong Discord ngay!', this.profile.name);
        }
        showCaptchaAlert(null, this.profile.name);
        if (this.onCaptcha) this.onCaptcha();
    }

    // ── Sidebar collapse ────────────────────────────────────────────────

    async injectSidebarCollapse() {
        const result = await this.exec(`(() => {
            const existing = document.querySelector('.sdc-btn');
            if (existing) { existing.click(); return 'toggled'; }

            if (!document.querySelector('.sdc-style')) {
                const style = document.createElement('style');
                style.className = 'sdc-style';
                style.textContent = '.sdc-btn{width:32px!important;height:24px!important;border:none!important;border-radius:4px!important;background:transparent!important;color:#949ba4!important;cursor:pointer!important;display:flex!important;align-items:center!important;justify-content:center!important;flex-shrink:0!important;padding:0!important;transition:color .15s,background .15s!important;line-height:0!important}.sdc-btn:hover{background:#1e1f22!important;color:#dbdee1!important}.sdc-btn svg{width:20px;height:20px}.sdc-sidebar{transition:width .3s ease,min-width .3s ease,flex-basis .3s ease!important;overflow:hidden!important}.sdc-sidebar.sdc-collapsed{width:0!important;min-width:0!important;flex-basis:0!important;padding:0!important}.sdc-hover-zone{position:fixed!important;left:0!important;top:48px!important;bottom:0!important;width:5px!important;z-index:999!important;cursor:default!important;display:none!important}.sdc-hover-zone.sdc-visible{display:block!important}';
                document.head.appendChild(style);
            }

            const chevronLeft = '<svg viewBox="0 0 24 24" fill="none"><path d="M15.3 5.3a1 1 0 0 1 0 1.4L10.42 12l4.89 5.3a1 1 0 0 1-1.42 1.4l-5.5-6a1 1 0 0 1 0-1.4l5.5-6a1 1 0 0 1 1.42 0Z" fill="currentColor"/></svg>';
            const chevronRight = '<svg viewBox="0 0 24 24" fill="none"><path d="M8.7 5.3a1 1 0 0 0 0 1.4l4.88 5.3-4.89 5.3a1 1 0 1 0 1.42 1.4l5.5-6a1 1 0 0 0 0-1.4l-5.5-6a1 1 0 0 0-1.42 0Z" fill="currentColor"/></svg>';

            function tryInject() {
                if (!location.pathname.startsWith('/channels/')) return false;
                if (document.querySelector('.sdc-btn')) return true;
                const toolbar = document.querySelector('.toolbar__9293f, [class*="toolbar_"]');
                if (!toolbar) return false;
                const sidebar = document.querySelector('[data-collapsed]') || document.querySelector('nav[class*="sidebar_"]');
                if (!sidebar) return false;

                const wrapper = sidebar.querySelector('[class*="wrapper_"]');
                const sidebarList = sidebar.querySelector('[class*="sidebarList_"]');
                const panels = sidebar.querySelector('[class*="panels_"]');
                const sep = document.querySelector('div[role="separator"][aria-orientation="vertical"][aria-label="Resize Sidebar"]');
                const elements = [wrapper, sidebarList, panels, sep].filter(Boolean);
                elements.forEach(el => el.classList.add('sdc-sidebar'));

                const strip = document.createElement('div');
                strip.className = 'sdc-hover-zone';
                document.body.appendChild(strip);

                let isCollapsed = false;
                let hovered = false, hoverTimer = null;
                strip.addEventListener('mouseenter', () => {
                    if (!isCollapsed) return;
                    clearTimeout(hoverTimer);
                    hoverTimer = setTimeout(() => { elements.forEach(el => el.classList.remove('sdc-collapsed')); hovered = true; }, 250);
                });
                strip.addEventListener('mouseleave', () => { clearTimeout(hoverTimer); });
                sidebar.addEventListener('mouseleave', () => {
                    if (isCollapsed && hovered) { elements.forEach(el => el.classList.add('sdc-collapsed')); hovered = false; }
                });

                function updateAllBtns() {
                    document.querySelectorAll('.sdc-btn').forEach(b => {
                        b.innerHTML = isCollapsed ? chevronRight : chevronLeft;
                        b.title = isCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên';
                    });
                }

                const newBtn = document.createElement('button');
                newBtn.className = 'sdc-btn';
                newBtn.innerHTML = chevronLeft;
                newBtn.title = 'Thu gọn thanh bên';
                newBtn.addEventListener('click', () => {
                    isCollapsed = !isCollapsed;
                    elements.forEach(el => el.classList.toggle('sdc-collapsed', isCollapsed));
                    strip.classList.toggle('sdc-visible', isCollapsed);
                    if (!isCollapsed) hovered = false;
                    updateAllBtns();
                });
                toolbar.insertBefore(newBtn, toolbar.firstChild);
                return true;
            }

            if (tryInject()) return 'ok';

            new MutationObserver(() => {
                tryInject();
            }).observe(document.body, { childList: true, subtree: true });

            return 'watching';
        })()`);
        this.log(`[Sidebar] ${result}`);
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

    async idleHandler() {
        const recentText = await this.getLastMessages(5);
        const lowerRecent = (recentText || '').toLowerCase();
        const saved = !!this.savedState;
        const hasThank = lowerRecent.includes('thank you');
        if (saved && hasThank) {
            this.state.autoSpawn = this.savedState.autoSpawn;
            this.state.autoFish = this.savedState.autoFish;
            this.log('✅ CAPTCHA SOLVED! Restored previous state.');
            this.log(`[STATUS] Auto Spawn: ${this.state.autoSpawn} | Auto Fish: ${this.state.autoFish}`);
            if (CONFIG.WEBHOOK_URL) await sendWebhook('✅ Captcha solved, bot resumed!', this.profile.discordUserId);
            await sendTelegram('✅ Captcha solved! Bot tiếp tục tự động.', this.profile.name);
            closeCaptchaAlert(this.profile.name);
            this.savedState = null;
        }

        if (this.savedState && lowerRecent.includes('temporarily banned')) {
            this.log('❌ CAPTCHA FAILED! Đã bị ban tạm thời.');
            this.log('⏳ Chờ 900s để tự động resume...');
            if (CONFIG.WEBHOOK_URL) await sendWebhook('❌ Captcha failed, banned for 15min', this.profile.discordUserId);
            await sendTelegram('❌ Captcha sai! Bị ban 15 phút. Đang chờ tự động resume...', this.profile.name);
            await delay(CONFIG.CAPTCHA_BAN_WAIT_MS);
            this.state.autoSpawn = this.savedState.autoSpawn;
            this.state.autoFish = this.savedState.autoFish;
            this.log('✅ Đã hết ban, restored previous state.');
            this.state.banServedAt = Date.now();
            this.savedState = null;
        }

        if (this.state.banServedAt && Date.now() - this.state.banServedAt < CONFIG.STALE_CAPTCHA_SKIP_MS) return;
        if (!this.savedState) {
            const url = await this.getCaptchaImageUrl();
            if (url) {
                this.lastCaptchaImageUrl = url;
                await this.handleCaptcha();
            }
            return;
        }
        const newUrl = await this.getCaptchaImageUrl();
        if (!newUrl) {
            if (Date.now() - this.captchaStartedAt > 5 * 60 * 1000) {
                this.log('[CAPTCHA] ⏰ Hết thời gian chờ captcha, tự động resume...');
                this.state.autoSpawn = this.savedState.autoSpawn;
                this.state.autoFish = this.savedState.autoFish;
                closeCaptchaAlert(this.profile.name);
                this.savedState = null;
            }
            return;
        }
        if (newUrl !== this.lastCaptchaImageUrl) {
            this.lastCaptchaImageUrl = newUrl;
            this.log('[CAPTCHA] Captcha mới xuất hiện, gửi lại ảnh lên Telegram...');
            await sendTelegram('❌ Captcha sai! Nhập mã captcha mới bên dưới:', this.profile.name);
            let buf = null;
            try {
                const res = await fetch(newUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } });
                buf = Buffer.from(await res.arrayBuffer());
            } catch (e) {
                this.log('[CAPTCHA] Lỗi tải ảnh URL mới, fallback screenshot:', e.message);
            }
            if (!buf) buf = await this.captureScreenshot();
            if (buf) await sendCaptchaToTelegram(buf, this.profile.name, this.idx);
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

    async execSpawn() {
        this.log('[S] 🌿 Đang săn Pokémon...');
        this.stats.recordSpawn();
        await this.clearAndType(CONFIG.SPAWN_COMMAND);
        await this.randomScroll();

        const maxCycles = rand(40, 80);
        let found = false;
        for (let i = 0; i < maxCycles; i++) {
            if (i > 0 && i % 15 === 0) await delay(rand(1500, 4000));
            await delay(rand(400, 700));

            const data = await this.getLastEmbed();
            if (!data) continue;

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
                this.log(`[S] 🐾 Phát hiện: ${colorByRarity(`${data.pokeName} - ${rarity}`, rarity)}`);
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
        await this.clearAndType(CONFIG.FISH_COMMAND);
        await this.randomScroll();

        const maxCycles = rand(40, 80);
        let found = false;
        for (let i = 0; i < maxCycles; i++) {
            if (i > 0 && i % 15 === 0) await delay(rand(1500, 4000));
            await delay(rand(400, 700));

            const data = await this.getLastEmbed();
            if (!data) continue;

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

            const rodClicked = await this.clickRod();
            if (rodClicked) {
                this.log('[F] 🎣 Cá cắn câu! Đã giựt cần!');
                const fishResult = await this.waitForFishPokemon();
                if (fishResult.type === 'gone') {
                    this.log('[F] 😞 Pokémon đã thoát!');
                } else if (fishResult.type === 'pokemon') {
                    const { pokeName, footer } = fishResult;
                    this.log(`[F] 🐟 ${colorByRarity(pokeName, footer)} xuất hiện!`);
                    await this.handleCatchResult('[F]', fishResult.data, footer);
                } else {
                    this.log('[F] ⚠️ Pokémon không xuất hiện kịp thời.');
                }
                found = true; break;
            }

            if (data.full.toLowerCase().includes('got away')) {
                this.log('[F] 😞 Pokémon đã thoát!');
                found = true; break;
            }

            if (data.author && data.author.toLowerCase().includes('ocean')) {
                for (let r = 0; r < 10; r++) {
                    await delay(rand(400, 700));
                    const subData = await this.getLastEmbed();
                    if (subData && subData.full.toLowerCase().includes('got away')) {
                        this.log('[F] 😞 Pokémon đã thoát!');
                        found = true; break;
                    }
                    if (await this.clickRod()) {
                        this.log('[F] 🎣 Cá cắn câu! Đã giựt cần!');
                        const fishResult = await this.waitForFishPokemon();
                        if (fishResult.type === 'gone') {
                            this.log('[F] 😞 Pokémon đã thoát!');
                        } else if (fishResult.type === 'pokemon') {
                            const { pokeName, footer } = fishResult;
                            this.log(`[F] 🐟 ${colorByRarity(pokeName, footer)} xuất hiện!`);
                            await this.handleCatchResult('[F]', fishResult.data, footer);
                        } else {
                            this.log('[F] ⚠️ Pokémon không xuất hiện kịp thời.');
                        }
                        found = true; break;
                    }
                }
                if (!found) { this.log('[F] 😴 Không có cá cắn câu.'); found = true; }
                break;
            }

            if (data.content && data.content.toLowerCase().includes('nibble')) {
                this.log('[F] 😴 Không có cá cắn câu.');
                found = true; break;
            }
        }
        if (!found) this.log('[F] ⚠️ Bot không phản hồi kịp thời.');
        await this.checkEggReady();
    }

    // ── Main loop ───────────────────────────────────────────────────────

    async processCommandQueue() {
        if (this.state.isRunning || !this.commandQueue.length) return;
        const cmd = this.commandQueue.shift();
        this.state.pendingCommand = cmd;
        this.log(`[CMD] Đang gửi lệnh: ${cmd}`);
        await this.clearAndType(cmd);
        await delay(rand(3000, 6000));
        this.state.pendingCommand = null;
    }

    async runBot() {
        this.state.sessionStart = Date.now();

        while (true) {
            if (this.state.browserClosed) break;
            try {
                const now = Date.now();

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

                if (!this.state.autoSpawn && !this.state.autoFish) {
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
                            this.state.lastSpawn = Date.now();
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
                            this.state.lastFish = Date.now();
                        } finally { this.state.isRunning = false; this.state.currentAction = ''; }
                        await this.naturalPause();
                        continue;
                    }
                }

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
        this.log('☕ Đã thoát break sớm!');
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
        this.state.autoSpawn = false;
        this.state.autoFish = false;
        this.state.breakCancelled = true;
    }

    toggleSpawn(val) {
        this.state.autoSpawn = val ?? !this.state.autoSpawn;
        this.state.inBreak = false;
        if (this.state.autoSpawn && !this.loopRunning) this.startBot();
        if (!this.state.autoSpawn && !this.state.autoFish && this.loopRunning) this.stop();
    }

    toggleFish(val) {
        this.state.autoFish = val ?? !this.state.autoFish;
        this.state.inBreak = false;
        if (this.state.autoFish && !this.loopRunning) this.startBot();
        if (!this.state.autoSpawn && !this.state.autoFish && this.loopRunning) this.stop();
    }

    handlePause() {
        if (!this.savedPauseState) {
            this.savedPauseState = { autoSpawn: this.state.autoSpawn, autoFish: this.state.autoFish };
        }
        this.state.autoSpawn = false;
        this.state.autoFish = false;
        this.log(`⏸ Paused: Spawn OFF | Fish OFF`);
    }

    handleResume() {
        if (this.savedPauseState) {
            this.state.autoSpawn = this.savedPauseState.autoSpawn;
            this.state.autoFish = this.savedPauseState.autoFish;
            this.log(`▶ Resumed: Spawn ${this.state.autoSpawn ? 'ON' : 'OFF'} | Fish ${this.state.autoFish ? 'ON' : 'OFF'}`);
            if ((this.state.autoSpawn || this.state.autoFish) && !this.loopRunning) this.startBot();
        }
        this.savedPauseState = null;
    }

    getStatus() {
        return {
            name: this.profile.name,
            autoSpawn: this.state.autoSpawn,
            autoFish: this.state.autoFish,
            running: this.loopRunning,
            inBreak: this.state.inBreak || false,
            currentAction: this.state.currentAction,
            commandQueue: this.commandQueue.slice(),
            pendingCommand: this.state.pendingCommand || null,
            elapsed: Math.floor((Date.now() - this.state.sessionStart) / 1000),
            paused: this.savedPauseState !== null,
            spawns: this.stats.spawnCount,
            fish: this.stats.fishCount,
            caught: this.stats.catchCount,
        };
    }
}

module.exports = { BotInstance };
