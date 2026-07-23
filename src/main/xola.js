const { DiscordBotBase } = require('./bot-base');

class XolaBotInstance extends DiscordBotBase {
    constructor(wc, profile) {
        super(wc, profile, 'xola');
        this.state = {
            autoNpc: false, autoBoss: false, autoGift: false, isRunning: false, lastNpc: 0,
            paused: false, browserClosed: false, inBreak: false,
            sessionStart: Date.now(), breakUntil: 0,
            sidebarReady: false, sidebarCollapsed: false,
            currentAction: '',
        };
        this.npcTarget = '';
        this.bossMode = false;
        this.onCaptcha = null;
        this._interruptedAction = null;
        this.savedPauseState = null;
        this.savedState = null;
        this._lastGiftCheck = 0;
    }

    log(...args) {
        const text = args.join(' ');
        const msg = `[${this.ts()}] [XOLA] [${this.profile.name}] ${text}`;
        console.log(msg);
        try { this._logStream.write(msg + '\n'); } catch { }
    }

    async clickNpcButton() {
        if (this.state.autoBoss) {
            return this.exec(`(() => {
                const msgs = document.querySelectorAll('[role="article"]');
                const msg = msgs[msgs.length - 1];
                if (!msg) return null;
                const allBtns = msg.querySelectorAll('button');
                if (allBtns.length < 3) return null;
                if (!msg._bossCds) msg._bossCds = [0, 0, 0];
                const order = [2, 1, 0];
                const cdSecs = [0, 9, 12];
                const now = Date.now();
                for (const idx of order) {
                    if (allBtns[idx].disabled) return -1;
                    if (now - msg._bossCds[idx] < cdSecs[idx] * 1000) continue;
                    allBtns[idx].click();
                    msg._bossCds[idx] = now;
                    return idx;
                }
                return -1;
            })()`);
        }
        const cdValues = [0, 3, 4];
        const cdJson = JSON.stringify(cdValues);
        return this.exec(`(() => {
            const msgs = document.querySelectorAll('[role="article"]');
            const msg = msgs[msgs.length - 1];
            if (!msg) return null;
            const allBtns = msg.querySelectorAll('button');
            if (allBtns.length < 3) return null;
            if (!msg._npcCds) msg._npcCds = [0, 0, 0];
            const cds = msg._npcCds;
            const order = [2, 1, 0];
            const cdValues = ${cdJson};
            for (const idx of order) {
                if (allBtns[idx].disabled) return -1;
                if (cds[idx] > 0) continue;
                allBtns[idx].click();
                cds[idx] = cdValues[idx];
                for (let i = 0; i < 3; i++) {
                    if (cds[i] > 0) cds[i] = Math.max(0, cds[i] - 1);
                }
                return idx;
            }
            return -1;
        })()`);
    }

    async execNpc() {
        if (this.state.autoBoss) {
            await this.execBoss();
            return;
        }
        if (!this.npcTarget) return;
        this.log(`[NPC] Đang gửi !npc ${this.npcTarget}`);
        const cmd = `!npc ${this.npcTarget}`;
        await this.clearAndType(cmd);
        if (this.state.paused) return;
        const maxCycles = this.rand(40, 80);
        let embed = null;
        for (let i = 0; i < maxCycles; i++) {
            if (this.state.paused) break;
            if (i > 0 && i % 15 === 0) await this.delay(this.rand(1500, 4000));
            await this.delay(this.rand(400, 700));
            embed = await this.getLastEmbed();
            if (embed) break;
            if (await this.handleRateLimit('[NPC]', cmd)) continue;
        }
        if (!embed) {
            this.log(`[NPC] ⚠️ Bot không phản hồi kịp thời.`);
            return;
        }
        this.log(`[NPC] ✅ Đã tìm thấy embed, bắt đầu click...`);
        await this.exec(`(() => {
            const msgs = document.querySelectorAll('[role="article"]');
            const msg = msgs[msgs.length - 1];
            if (msg) { msg._npcCds = [0, 0, 0]; msg._bossCds = [0, 0, 0]; }
        })()`);
        const battleTimeout = 120000;
        const startTime = Date.now();
        const btnNames = ['1', '2', '3'];
        while (Date.now() - startTime < battleTimeout) {
            if (this.state.paused) break;
            const embed = await this.getLastEmbed();
            const text = embed?.full || '';
            if (/💀\s*Thất\s*Bại/i.test(text)) {
                this.log(`[NPC] ❌ Thất bại!`);
                break;
            }
            if (/kẾt\s*quẢ\s*trẬn\s*ĐẤU/i.test(text)) {
                this.log(`[NPC] 🏆 Chiến thắng!`);
                break;
            }
            const clicked = await this.clickNpcButton();
            await this.delay(this.rand(500, 1000));
            if (clicked === null || clicked === -1)
                continue;
            this.log(`[NPC] ✅ Click button ${btnNames[clicked]}`);
        }
    }

    async execBoss() {
        this.log(`[BOSS] Bắt đầu click boss...`);
        if (!await this.getLastMessageText()) {
            this.log(`[BOSS] ⚠️ Không tìm thấy tin nhắn`);
            return;
        }
        this.log(`[BOSS] ✅ Đã tìm thấy embed, bắt đầu click...`);
        await this.exec(`(() => {
            const msgs = document.querySelectorAll('[role="article"]');
            const msg = msgs[msgs.length - 1];
            if (msg) { msg._npcCds = [0, 0, 0]; msg._bossCds = [0, 0, 0]; }
        })()`);
        const battleTimeout = 120000;
        const startTime = Date.now();
        const btnNames = ['1', '2', '3'];
        while (Date.now() - startTime < battleTimeout) {
            if (this.state.paused) break;
            const embed = await this.getLastEmbed();
            const text = embed?.full || '';
            if (/💀\s*Thất\s*Bại/i.test(text)) {
                this.log(`[BOSS] ❌ Thất bại!`);
                break;
            }
            if (/kẾt\s*quẢ\s*trẬn\s*ĐẤU/i.test(text)) {
                this.log(`[BOSS] 🏆 Chiến thắng!`);
                break;
            }
            const clicked = await this.clickNpcButton();
            await this.delay(this.rand(500, 1000));
            if (clicked === null || clicked === -1)
                continue;
            this.log(`[NPC] ✅ Click button ${btnNames[clicked]}`);
        }
    }

    toggleAutoNpc(target) {
        if (!target && !this.npcTarget) return 'ignored';
        if (target) this.npcTarget = target;
        this.state.autoNpc = !this.state.autoNpc;
        this.state.inBreak = false;
        this.log(`[NPC] Auto NPC: ${this.state.autoNpc ? 'BẬT' : 'TẮT'}`);
        if (this.state.autoNpc && !this.loopRunning) this.startBot();
        if (!this.state.autoNpc && !this.state.autoBoss && !this.state.autoGift && this.loopRunning) this.stop();
        return this.state.autoNpc ? 'added' : 'removed';
    }

    toggleBossMode() {
        this.state.autoBoss = !this.state.autoBoss;
        this.state.inBreak = false;
        this.log(`[BOSS] Auto Boss: ${this.state.autoBoss ? 'BẬT' : 'TẮT'}`);
        if (this.state.autoBoss && !this.loopRunning) this.startBot();
        if (!this.state.autoBoss && !this.state.autoNpc && !this.state.autoGift && this.loopRunning) this.stop();
        return this.state.autoBoss ? 'boss-on' : 'boss-off';
    }

    async startGiftDetector() {
        return this.exec(`(() => {
            if (window._giftDetector) return false;
            const processedKeys = new Set();
            const getKey = (msg) => msg.getAttribute('data-list-item-id') || msg.textContent?.slice(0, 200) || '';
            const tryProcess = (msg) => {
                if (!msg || msg.nodeType !== 1) return false;
                if (!/rơi trang bị/i.test(msg.textContent || '')) return false;
                const embed = msg.querySelector('article[class*="embedFull"]');
                if (!embed) return false;
                const key = getKey(msg);
                if (processedKeys.has(key)) return false;
                const buttons = msg.querySelectorAll('button');
                if (buttons.length === 0) return false;
                const btn = buttons[0];
                const btnText = btn.textContent?.trim() || '';
                if (/lụm bởi/i.test(btnText)) {
                    processedKeys.add(key);
                    return true;
                }
                btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
                btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
                btn.click();
                return true;
            };
            const scanAll = () => {
                const msgs = document.querySelectorAll('[role="article"]');
                for (const msg of msgs) tryProcess(msg);
            };
            window._giftObserver = new MutationObserver(() => {
                if (window._scanRaf) return;
                window._scanRaf = requestAnimationFrame(() => {
                    window._scanRaf = null;
                    scanAll();
                });
            });
            window._giftObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
            scanAll();
            window._giftInterval = setInterval(scanAll, 3000);
            window._giftDetector = true;
            return true;
        })()`);
    }

    async stopGiftDetector() {
        return this.exec(`(() => {
            if (window._giftInterval) { clearInterval(window._giftInterval); window._giftInterval = null; }
            if (window._scanRaf) { cancelAnimationFrame(window._scanRaf); window._scanRaf = null; }
            if (window._giftObserver) { window._giftObserver.disconnect(); window._giftObserver = null; }
            window._giftDetector = false;
            return true;
        })()`);
    }

    async toggleAutoGift() {
        this.state.autoGift = !this.state.autoGift;
        this.state.inBreak = false;
        if (this.state.autoGift) {
            this.log(`[GIFT] Gift detector: BẬT`);
            await this.startGiftDetector();
            if (!this.loopRunning) this.startBot();
        } else {
            this.log(`[GIFT] Gift detector: TẮT`);
            await this.stopGiftDetector();
            if (!this.state.autoNpc && this.loopRunning) this.stop();
        }
        return this.state.autoGift ? 'added' : 'removed';
    }

    async runBot() {
        this.state.sessionStart = Date.now();
        this._lastGiftCheck = 0;
        while (true) {
            if (this.state.browserClosed) break;
            try {
                const now = Date.now();
                if (this.state.paused) {
                    await this.safeDelay(1000);
                    continue;
                }
                if (this.state.inBreak) {
                    if (this.state.breakUntil > 0 && Date.now() >= this.state.breakUntil) {
                        this.state.inBreak = false;
                        this.state.breakUntil = 0;
                        this.state.sessionStart = Date.now();
                    } else {
                        await this.delay(1000);
                    }
                    continue;
                }
                if (this._interruptedAction) {
                    const action = this._interruptedAction;
                    this._interruptedAction = null;
                    this.state.isRunning = true;
                    this.state.currentAction = action;
                    try {
                        if (action === 'npc' && this.state.autoNpc) { await this.execNpc(); }
                        if (action === 'boss' && this.state.autoBoss) { await this.execBoss(); }
                    } finally { this.state.isRunning = false; this.state.currentAction = ''; }
                    continue;
                }
                if (this.state.autoGift && now - this._lastGiftCheck >= 10000) {
                    this._lastGiftCheck = now;
                    const hasDetector = await this.exec('!!window._giftDetector');
                    if (!hasDetector) {
                        this.log('[GIFT] Đang khởi động lại gift detector...');
                        await this.startGiftDetector();
                    }
                }
                if (this.state.autoBoss && !this.state.isRunning) {
                    this.state.isRunning = true;
                    this.state.currentAction = 'boss';
                    try {
                        await this.execBoss();
                    } finally { this.state.isRunning = false; this.state.currentAction = ''; }
                    await this.safeDelay(this.rand(3000, 5000));
                    continue;
                }
                if (this.state.autoNpc && !this.state.isRunning && this.npcTarget) {
                    const npcCooldown = 120000;
                    if (now - this.state.lastNpc >= npcCooldown) {
                        this.state.isRunning = true;
                        this.state.currentAction = 'npc';
                        try {
                            await this.naturalPause();
                            await this.execNpc();
                            if (!this.state.paused) this.state.lastNpc = Date.now();
                        } finally { this.state.isRunning = false; this.state.currentAction = ''; }
                        await this.naturalPause();
                        continue;
                    }
                }
                await this.safeDelay(this.rand(800, 1500));
            } catch (err) {
                if (this.state.browserClosed) break;
                console.error(`[${this.profile.name}] Lỗi:`, err.message);
            }
        }
        this.loopRunning = false;
    }

    stop() {
        this.stopSidebarCheck();
        this.state.autoNpc = false;
        this.state.autoBoss = false;
        this.state.autoGift = false;
        this.state.paused = false;
        this.savedPauseState = null;
        this.exec(`(() => {
            if (window._giftInterval) { clearInterval(window._giftInterval); window._giftInterval = null; }
            if (window._scanRaf) { cancelAnimationFrame(window._scanRaf); window._scanRaf = null; }
            if (window._giftObserver) { window._giftObserver.disconnect(); window._giftObserver = null; }
            window._giftDetector = false;
            return true;
        })()`).catch(() => { });
    }

    handlePause() {
        if (!this.savedPauseState) {
            this.savedPauseState = { autoNpc: this.state.autoNpc, autoBoss: this.state.autoBoss, autoGift: this.state.autoGift, npcTarget: this.npcTarget };
        }
        if (this.state.currentAction && !this._interruptedAction) {
            this._interruptedAction = this.state.currentAction;
        }
        if (this.state.autoGift) this.stopGiftDetector();
        this.state.autoNpc = false;
        this.state.autoGift = false;
        this.state.inBreak = false;
        this.state.breakUntil = 0;
        this.state.paused = true;
        this.log(`[PAUSE] ⏸ Paused`);
    }

    handleResume() {
        if (this.savedPauseState) {
            this.state.autoNpc = this.savedPauseState.autoNpc || false;
            this.state.autoBoss = this.savedPauseState.autoBoss || false;
            this.state.autoGift = this.savedPauseState.autoGift || false;
            this.npcTarget = this.savedPauseState.npcTarget || '';
            this.state.paused = false;
            const resumeAction = this._interruptedAction || '';
            this.log(`[PAUSE] ▶ Resumed: NPC ${this.state.autoNpc ? 'ON' : 'OFF'} | Gift ${this.state.autoGift ? 'ON' : 'OFF'}${resumeAction ? ` (tiếp tục ${resumeAction})` : ''}`);
            const needStart = this.state.autoNpc || this.state.autoBoss || this.state.autoGift;
            if (needStart && !this.loopRunning) this.startBot();
            if (this.state.autoGift) this.startGiftDetector();
        }
        this.savedPauseState = null;
    }

    getStatus() {
        return {
            name: this.profile.name,
            autoNpc: this.state.autoNpc,
            autoBoss: this.state.autoBoss,
            autoGift: this.state.autoGift,
            running: this.loopRunning,
            inBreak: this.state.inBreak || false,
            currentAction: this.state.currentAction,
            commandQueue: [],
            pendingCommand: null,
            elapsed: Math.floor((Date.now() - this.state.sessionStart) / 1000),
            paused: this.state.paused,
            spawns: 0, fish: 0, caught: 0, battles: 0, bossMode: this.bossMode,
            sidebarReady: this.state.sidebarReady || false,
            sidebarCollapsed: this.state.sidebarCollapsed || false,
            hasView: true,
        };
    }

}

module.exports = { XolaBotInstance };