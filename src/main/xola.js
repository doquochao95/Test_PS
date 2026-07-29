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
        this.npcSequence = null;
        this.bossMode = false;
        this.npcCooldowns = [0, 3, 4, 3];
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

    parsePlayerHealth(text) {
        let m = text.match(/Trạng Thái(.+?)\s+(\d+)\s*\/\s*(\d+)/);
        if (m) return { name: m[1].trim(), level: '?', hp: parseInt(m[2]), maxHp: parseInt(m[3]) };
        m = text.match(/\n\s*(.+?)\s*Lv\.(\d+)\s*\n\s*(\d+)\s*\/\s*(\d+)/);
        if (m) return { name: m[1].trim(), level: m[2], hp: parseInt(m[3]), maxHp: parseInt(m[4]) };
        return null;
    }

    renderHealthBar(hp, maxHp) {
        const total = 8;
        const filled = maxHp > 0 ? Math.floor(total * hp / maxHp) : 0;
        const empty = total - filled;
        return '🟩'.repeat(filled) + '⬜'.repeat(empty);
    }

    logInitialHealth(embed) {
        const info = this.parsePlayerHealth(embed?.full || '');
        if (!info || !info.maxHp) return;
        const bar = this.renderHealthBar(info.hp, info.maxHp);
        this.log(`💪 ${info.name} Lv.${info.level}`);
        this.log(`❤️ ${info.hp}/${info.maxHp} ${bar}`);
    }

    logHealthUpdate(info) {
        if (!info || !info.maxHp) return;
        const pct = Math.floor(100 * info.hp / info.maxHp);
        const bar = this.renderHealthBar(info.hp, info.maxHp);
        this.log(`${info.name} ${info.hp}/${info.maxHp} (${pct}%)`);
        this.log(bar);
    }

    parseNpcSequence(input) {
        if (!input) return null;
        const seq = input.match(/(\d+)\((\d+)\)/g);
        if (seq) return seq.map(s => { const [, i, c] = s.match(/(\d+)\((\d+)\)/); return { npcId: parseInt(i), count: parseInt(c) }; });
        const n = parseInt(input);
        if (!isNaN(n)) return [{ npcId: n, count: Infinity }];
        return null;
    }

    async clickNpcButton(needHeal) {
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
        const needHealFlag = !!needHeal;
        const cdValues = JSON.stringify(this.npcCooldowns);
        return this.exec(`(() => {
            const msgs = document.querySelectorAll('[role="article"]');
            const msg = msgs[msgs.length - 1];
            if (!msg) return null;
            const allBtns = msg.querySelectorAll('button');
            if (allBtns.length < 3) return null;
            if (!msg._npcCds) msg._npcCds = [0, 0, 0, 0];
            const cds = msg._npcCds;
            const needHeal = ${needHealFlag};
            const order = needHeal && allBtns.length >= 4 ? [3, 2, 1, 0] : [2, 1, 0];
            const cdValues = ${cdValues};
            for (const idx of order) {
                if (idx !== 3 && allBtns[idx].disabled) return -1;
                if (allBtns[idx]?.disabled) continue;
                if (cds[idx] > 0) continue;
                allBtns[idx].click();
                cds[idx] = cdValues[idx];
                for (let i = 0; i < cds.length; i++) {
                    if (cds[i] > 0) cds[i] = Math.max(0, cds[i] - 1);
                }
                return idx;
            }
            return -1;
        })()`);
    }

    async _singleNpcBattle(npcId) {
        this.log(`[NPC] 🤺 !npc ${npcId}`);
        const cmd = `!npc ${npcId}`;
        if (!this.state.autoNpc) return 'paused';
        await this.clearAndType(cmd);
        if (!this.state.autoNpc || this.state.paused) return 'paused';
        const maxCycles = this.rand(40, 80);
        let embed = null;
        for (let i = 0; i < maxCycles; i++) {
            if (!this.state.autoNpc) { this._battleHpInit = false; return 'paused'; }
            if (this.state.paused) { this._battleHpInit = false; return 'paused'; }
            if (i > 0 && i % 15 === 0) await this.delay(this.rand(1500, 4000));
            await this.delay(this.rand(400, 700));
            embed = await this.getLastEmbed();
            if (embed) break;
            if (await this.handleRateLimit('[NPC]', cmd)) continue;
        }
        if (!embed) {
            this.log(`[NPC] ⚠️ Bot không phản hồi kịp thời.`);
            this._battleHpInit = false;
            return 'timeout';
        }
        this.log(`[NPC] ✅ Đã tìm thấy embed, bắt đầu click...`);
        await this.exec(`(() => {
            const msgs = document.querySelectorAll('[role="article"]');
            const msg = msgs[msgs.length - 1];
            if (msg) { msg._npcCds = [0, 0, 0, 0]; msg._bossCds = [0, 0, 0]; }
        })()`);
        const battleTimeout = 120000;
        const startTime = Date.now();
        const btnNames = ['1', '2', '3', '4'];
        let lastInfo = null;
        let result = null;
        while (Date.now() - startTime < battleTimeout) {
            if (this.state.paused) { this._battleHpInit = false; return 'paused'; }
            const embed = await this.getLastEmbed();
            const text = embed?.full || '';
            if (/thắng\s*NPC/i.test(text)) {
                this.log(`[NPC] 🏆 Chiến thắng!`);
                result = 'win';
                break;
            }
            if (/thua\s*NPC/i.test(text)) {
                this.log(`[NPC] ❌ Thất bại!`);
                result = 'lose';
                break;
            }
            const info = this.parsePlayerHealth(text);
            if (info && info.maxHp > 0) {
                lastInfo = info;
                if (!this._battleHpInit) {
                    this._battleHpInit = true;
                    this.logInitialHealth(embed);
                }
            }
            const needHeal = lastInfo && (lastInfo.hp / lastInfo.maxHp) < 0.6;
            const clicked = await this.clickNpcButton(needHeal);
            await this.delay(this.rand(500, 1000));
            if (clicked === null || clicked === -1)
                continue;
            this.log(`[NPC] ✅ Click button ${btnNames[clicked]}`);
            if (lastInfo) {
                const freshEmbed = await this.getLastEmbed();
                const freshInfo = this.parsePlayerHealth(freshEmbed?.full || '');
                if (freshInfo && freshInfo.maxHp > 0) lastInfo = freshInfo;
                this.logHealthUpdate(lastInfo);
            }
        }
        this._battleHpInit = false;
        return result || 'timeout';
    }

    async execNpc() {
        if (this.state.autoBoss) {
            await this.execBoss();
            return;
        }
        if (!this.npcSequence || this.npcSequence.length === 0) return;
        const entries = [...this.npcSequence];
        const infinite = entries.some(e => e.count === Infinity);
        for (let ei = 0; ei < entries.length; ei++) {
            const entry = entries[ei];
            let remaining = entry.count;
            while (remaining > 0) {
                if (!this.state.autoNpc) return;
                const tag = remaining < Infinity ? ` (còn ${remaining})` : '';
                this.log(`[NPC] 🤺 NPC ${entry.npcId}${tag}`);
                const res = await this._singleNpcBattle(entry.npcId);
                if (res === 'paused') return;
                if (res === 'timeout') break;
                if (infinite) break;
                remaining--;
                if (remaining > 0) {
                    await this.safeDelay(this.rand(110000, 130000));
                    if (!this.state.autoNpc) return;
                }
            }
            if (infinite) break;
            if (ei < entries.length - 1) {
                await this.safeDelay(this.rand(110000, 130000));
                if (!this.state.autoNpc) return;
            }
        }
        if (!infinite) {
            this.log(`[NPC] ✅ Hoàn thành sequence!`);
            this.state.autoNpc = false;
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
            if (/thắng\s*NPC/i.test(text)) {
                this.log(`[BOSS] 🏆 Chiến thắng!`);
                break;
            }
            if (/thua\s*NPC/i.test(text)) {
                this.log(`[BOSS] ❌ Thất bại!`);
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
        if (target) {
            const seq = this.parseNpcSequence(target);
            if (!seq) return 'ignored';
            this.npcSequence = seq;
            const detail = seq.map(e => e.count === Infinity ? `${e.npcId}` : `${e.npcId}(${e.count})`).join(',');
            this.log(`[NPC] Sequence: ${detail}`);
        }
        if (!this.npcSequence) return 'ignored';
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

    updateNpcCooldowns(arr) {
        if (!Array.isArray(arr) || arr.length < 4) return;
        this.npcCooldowns = arr.map(v => Math.max(0, Math.floor(Number(v) || 0)));
        this.log(`[NPC] Cooldowns: ${this.npcCooldowns.join(', ')}`);
    }

    async startGiftDetector() {
        return this.exec(`(() => {
            if (window._giftDetector) return false;
            window.__giftLog = window.__giftLog || [];
            const glog = (...args) => window.__giftLog.push(args.join(' '));
            const processedKeys = new Set();
            const tryClaim = (msg) => {
                if (!msg || msg.nodeType !== 1) return false;
                if (!/rơi trang bị/i.test(msg.textContent || '')) return false;
                const embed = msg.querySelector('article[class*="embedFull"]');
                if (!embed) return false;
                const key = msg.getAttribute('data-list-item-id') || msg.textContent?.slice(0, 200) || '';
                if (processedKeys.has(key)) return true;
                const buttons = msg.querySelectorAll('button');
                if (buttons.length === 0) return false;
                const btn = buttons[0];
                processedKeys.add(key);
                glog('Phát hiện gift, đang click...');
                btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
                btn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 }));
                btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
                btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
                btn.click();
                const spam = setInterval(() => {
                    const text = btn.textContent?.trim() || '';
                    const match = text.match(/lụm bởi\s*(.+)/i);
                    if (match) {
                        clearInterval(spam);
                        glog('Gift đã được lụm bởi ' + match[1].trim());
                        return;
                    }
                    if (!document.contains(btn)) { clearInterval(spam); return; }
                    btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
                    btn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 }));
                    btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
                    btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
                    btn.click();
                }, 5);
                return true;
            };
            window._giftObserver = new MutationObserver((mutations) => {
                for (const mut of mutations) {
                    for (const node of mut.addedNodes) {
                        if (node.nodeType === 1) {
                            const article = (node.matches?.('[role="article"]') ? node : null)
                                || (node.closest ? node.closest('[role="article"]') : null)
                                || (node.querySelector ? node.querySelector('[role="article"]') : null);
                            if (article) tryClaim(article);
                        }
                    }
                }
            });
            window._giftObserver.observe(document.body, { childList: true, subtree: true });
            document.querySelectorAll('[role="article"]').forEach(tryClaim);
            window._giftPoll = setInterval(() => {
                document.querySelectorAll('[role="article"]').forEach(tryClaim);
            }, 50);
            window._giftDetector = true;
            return true;
        })()`);
    }

    async stopGiftDetector() {
        return this.exec(`(() => {
            if (window._giftPoll) { clearInterval(window._giftPoll); window._giftPoll = null; }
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
                if (this.state.autoGift && now - this._lastGiftCheck >= 500) {
                    this._lastGiftCheck = now;
                    const logs = await this.exec(`(() => {
                        const q = window.__giftLog || [];
                        window.__giftLog = [];
                        return q.join('\\n');
                    })()`);
                    if (logs) for (const line of logs.split('\n')) this.log('[GIFT] ' + line);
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
                if (this.state.autoNpc && !this.state.isRunning && this.npcSequence) {
                    const npcCooldown = 120000;
                    if (now - this.state.lastNpc >= npcCooldown) {
                        this.state.isRunning = true;
                        this.state.currentAction = 'npc';
                        try {
                            await this.execNpc();
                            if (!this.state.paused) this.state.lastNpc = Date.now();
                        } finally { this.state.isRunning = false; this.state.currentAction = ''; }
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
            this.savedPauseState = { autoNpc: this.state.autoNpc, autoBoss: this.state.autoBoss, autoGift: this.state.autoGift, npcSequence: this.npcSequence ? [...this.npcSequence] : null };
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
            this.npcSequence = this.savedPauseState.npcSequence ? [...this.savedPauseState.npcSequence] : null;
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