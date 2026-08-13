const path = require('path');
const fs = require('fs');
const { CONFIG } = require('./config');

class DiscordBotBase {
    constructor(wc, profile, logPrefix) {
        this.wc = wc;
        this.profile = profile;
        this.loopRunning = false;
        this._sidebarCheck = null;

        const logDir = path.dirname(CONFIG.LOG_FILE);
        fs.mkdirSync(logDir, { recursive: true });
        const logFile = path.resolve(logDir, `${logPrefix}_${profile.discordUserId}.log`);
        this._logStream = fs.createWriteStream(logFile, { flags: 'a' });
        this.rand = DiscordBotBase.rand;
        this.delay = DiscordBotBase.delay;
    }

    ts() {
        return new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }

    async exec(code) {
        try {
            return await this.wc.executeJavaScript(code);
        } catch { return null; }
    }

    async safeDelay(ms) {
        const step = 500;
        for (let passed = 0; passed < ms; passed += step) {
            if (this.state.browserClosed) return;
            await this.delay(Math.min(step, ms - passed));
            if (this.state.paused) return;
        }
    }

    async naturalPause() {
        if (Math.random() > CONFIG.NATURAL_PAUSE_CHANCE) return;
        const duration = this.rand(CONFIG.NATURAL_PAUSE_MIN, CONFIG.NATURAL_PAUSE_MAX);
        this.log(`[BREAK] ⏸️ Tạm dừng ${(duration / 1000).toFixed(0)}s (hành vi tự nhiên)...`);
        await this.delay(duration);
    }

    gaussianRandom(mean, std, min, max) {
        let u = 0, v = 0;
        while (u === 0) u = Math.random();
        while (v === 0) v = Math.random();
        const val = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v) * std + mean;
        return Math.max(min || 50, Math.min(max || 1000, Math.round(val)));
    }

    async humanType(text) {
        for (let i = 0; i < text.length; i++) {
            if (this.state.paused) return;
            const ch = text[i];
            if (Math.random() < CONFIG.TYPO_CHANCE) {
                const typo = 'abcdefghijklmnopqrstuvwxyz0123456789'[this.rand(0, 35)];
                await this.exec(`(() => {
                    const el = document.querySelector('[role="textbox"]');
                    if (!el) return;
                    el.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(typo)}, code: 'Key${typo.toUpperCase()}', bubbles: true }));
                    el.dispatchEvent(new KeyboardEvent('keypress', { key: ${JSON.stringify(typo)}, code: 'Key${typo.toUpperCase()}', bubbles: true }));
                    el.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ${JSON.stringify(typo)}, bubbles: true, cancelable: true }));
                    el.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: ${JSON.stringify(typo)}, bubbles: true, cancelable: true }));
                    el.dispatchEvent(new KeyboardEvent('keyup', { key: ${JSON.stringify(typo)}, code: 'Key${typo.toUpperCase()}', bubbles: true }));
                })()`);
                await this.delay(this.gaussianRandom(CONFIG.HUMAN_TYPE_MEAN, CONFIG.HUMAN_TYPE_STD, CONFIG.HUMAN_TYPE_MIN, CONFIG.HUMAN_TYPE_MAX));
                await this.delay(this.rand(200, 500));
                await this.exec(`(() => {
                    const el = document.querySelector('[role="textbox"]');
                    if (!el) return;
                    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', code: 'Backspace', keyCode: 8, which: 8, bubbles: true }));
                    el.dispatchEvent(new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true }));
                    el.dispatchEvent(new InputEvent('input', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true }));
                    el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Backspace', code: 'Backspace', keyCode: 8, which: 8, bubbles: true }));
                })()`);
                await this.delay(this.rand(100, 300));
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
            await this.delay(this.gaussianRandom(CONFIG.HUMAN_TYPE_MEAN, CONFIG.HUMAN_TYPE_STD, CONFIG.HUMAN_TYPE_MIN, CONFIG.HUMAN_TYPE_MAX));
        }
    }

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
            await this.delay(this.rand(40, 80));
        }
    }

    async clearAndType(text) {
        this._pendingRemaining = null;
        await this.exec(`document.querySelector('[role="textbox"]')?.click()`);
        await this.delay(this.rand(200, 600));
        for (let attempt = 0; attempt < 3; attempt++) {
            if (this.state.paused) return;
            await this.clearTextbox();
            if (this.state.paused) return;
            await this.humanType(text);
            if (this.state.paused) return;
            await this.delay(this.rand(200, 500));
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

    async getLastMessageText() {
        return this.exec(`(() => {
            const msgs = document.querySelectorAll('[role="article"]');
            const msg = msgs[msgs.length - 1];
            return msg?.textContent?.trim() || '';
        })()`);
    }

    async getLastEmbed(mid) {
        const uuid = JSON.stringify(mid || '');
        return this.exec(`(() => {
            function textWithAlt(root) {
                // Emoji Discord render bằng <img alt="..."> — textContent sẽ bỏ hết emoji, nên gom alt + text node + <br>
                let out = '';
                (function walk(n) {
                    if (!n) return;
                    if (n.nodeType === 3) { out += n.nodeValue; return; }
                    if (n.nodeType !== 1) return;
                    const tag = n.tagName;
                    if (tag === 'IMG') { out += n.getAttribute('alt') || ''; return; }
                    if (tag === 'BR') { out += '\\n'; return; }
                    const cc = n.childNodes;
                    for (let c = 0; c < cc.length; c++) walk(cc[c]);
                })(root);
                return out;
            }
            const msgs = document.querySelectorAll('[role="article"]');
            let msg = null;
            if (${uuid}) {
                for (let i = msgs.length - 1; i >= 0; i--) {
                    const did = msgs[i].getAttribute('data-list-item-id') || '';
                    if (did.indexOf(${uuid}) >= 0) { msg = msgs[i]; break; }
                }
            }
            if (!msg) {
                // Message bound (mid) không còn trong DOM — thường do đổi kênh/server. Đừng fallback sang embed
                // cuối của kênh mới (bắt nhầm), dùng WS queue lưu theo message id (luôn đúng channel).
                if (${uuid}) {
                    const parts = String(${uuid}).split('-');
                    const q = window._xolaQueue || {};
                    let e = q[${uuid}];
                    if (!e && parts.length > 1 && q[parts[parts.length - 1]]) e = q[parts[parts.length - 1]];
                    if (e) {
                        return { mid: ${uuid}, content: e.content || '', footer: '', full: e.full || '', author: '', pokeName: '', imageUrl: '', borderLeftColor: '' };
                    }
                    return null;
                }
                // Không có mid — bắt embed cuối trong DOM (kênh đang xem), dùng cho bước tìm embed ban đầu
                msg = msgs[msgs.length - 1];
            }
            if (!msg) return null;
            const embed = msg.querySelector('article[class*="embedFull"]');
            if (!embed) return null;
            const mid = msg.getAttribute('data-list-item-id') || '';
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
                mid,
                content: desc ? textWithAlt(desc) : '',
                footer: footer ? textWithAlt(footer) : '',
                full: textWithAlt(embed),
                author: author ? textWithAlt(author) : '',
                pokeName: nameEl ? textWithAlt(nameEl).trim() : '',
                imageUrl,
                borderLeftColor: computed.borderLeftColor || '',
            };
        })()`);
    }

    async handleRateLimit(label, command) {
        const lastText = await this.getLastMessageText();
        if (!lastText) return false;
        let sec = 0;
        const enMatch = lastText.match(/please wait.*?(\d+)\s*seconds?/i);
        if (enMatch) {
            sec = parseInt(enMatch[1], 10);
        } else {
            const viMatch = lastText.match(/hồi chiêu.*?còn\s*(?:(\d+)p)?\s*(\d+)s\s*nữa/i);
            if (viMatch) {
                const min = viMatch[1] ? parseInt(viMatch[1], 10) : 0;
                sec = parseInt(viMatch[2], 10) + min * 60;
            }
        }
        if (!sec) return false;
        this.log(`${label} ⏳ Rate limit, chờ ${sec}s rồi gửi lại...`);
        await this.delay((sec + 0.5) * 1000);
        await this.clearAndType(command);
        return true;
    }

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
        if (this._sidebarCheck) {
            clearInterval(this._sidebarCheck);
            this._sidebarCheck = null;
        }
    }

    async startBot() {
        if (this.loopRunning) return;
        this.loopRunning = true;
        this.state.sessionStart = Date.now();
        this.runBot();
    }

    static rand(a, b) {
        return Math.floor(Math.random() * (b - a + 1)) + a;
    }

    static delay(ms) {
        return new Promise(r => setTimeout(r, ms));
    }
}

module.exports = { DiscordBotBase };
