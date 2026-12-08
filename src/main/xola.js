const { DiscordBotBase } = require('./bot-base');
const { net } = require('electron');
const path = require('path');
const fs = require('fs');
const { isDev } = require('./token');

const QUIZ_PATH = isDev()
    ? path.join(__dirname, '..', '..', 'quiz.json')
    : path.join(process.resourcesPath, 'app.asar.unpacked', 'quiz.json');

const DRAGON_IMG_DIR = isDev()
    ? path.join(__dirname, '..', '..', 'dragon_images')
    : path.join(path.dirname(process.execPath), 'dragon_images');

function loadQuizDB() {
    try { return JSON.parse(fs.readFileSync(QUIZ_PATH, 'utf8')); } catch { return {}; }
}

class XolaBotInstance extends DiscordBotBase {
    constructor(wc, profile) {
        super(wc, profile, 'xola');
        this.state = {
            autoNpc: false, autoBoss: false, autoGift: false, autoTower: false, autoClick: false, autoQuiz: false, autoDragon: false,
            isRunning: false, lastNpc: 0,
            paused: false, browserClosed: false, inBreak: false,
            sessionStart: Date.now(), breakUntil: 0,
            sidebarReady: false, sidebarCollapsed: false,
            currentAction: '',
        };
        this.npcSequence = null;
        this.bossMode = false;
        this.bossCooldowns = [0, 9, 12, null, null, null, null, null];
        this.towerCooldowns = [null, null, null, null, null, null, null, null];
        this.autoClickCooldowns = [null, null, null, null, null, null, null, null];
        this.towerMaxStage = 20;
        this.npcDelay = 60;
        this.towerSkill1Delay = 700;
        this._towerCds = new Array(8).fill(0);
        this._towerLastSkill = -1;
        this._npcLastSkill = -1;
        this.onCaptcha = null;
        this._interruptedAction = null;
        this.savedPauseState = null;
        this.savedState = null;
        this._lastGiftCheck = 0;
        this._towerBossWait = false;
        this._towerMsgId = null;
        this._npcMsgId = null;
        this._npcLastText = '';
        this._lastStatusText = '';
        this._npcRejected = [];
        this._quizPending = {};
        this._lastQuizCheck = 0;
        this._lastDragonCheck = 0;
        this._quizDB = loadQuizDB();
    }

    log(...args) {
        const text = args.join(' ');
        const msg = `[${this.ts()}] [XOLA] [${this.profile.name}] ${text}`;
        console.log(msg);
        try { this._logStream.write(msg + '\n'); } catch { }
    }

    _normalizeQuiz(s) {
        return String(s || '')
            .replace(/\*\*/g, '').replace(/`/g, '')
            .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{20E3}\u{1F1E6}-\u{1F1FF}]/gu, '')
            .toLowerCase().replace(/\s+/g, ' ').trim();
    }

    _reloadQuizDB() {
        try {
            const fresh = JSON.parse(fs.readFileSync(QUIZ_PATH, 'utf8'));
            if (fresh && typeof fresh === 'object') this._quizDB = fresh;
        } catch { }
    }

    getQuizAnswer(question) {
        this._reloadQuizDB();
        const q = String(question || '').trim();
        if (!q) return null;
        if (this._quizDB[q]) return this._quizDB[q];
        const nq = this._normalizeQuiz(q);
        for (const k in this._quizDB) {
            if (this._normalizeQuiz(k) === nq) return this._quizDB[k];
        }
        return null;
    }

    saveQuizAnswer(question, answer) {
        const q = String(question || '').trim();
        const a = String(answer || '').trim();
        if (!q || !a) return false;
        this._reloadQuizDB();
        let key = q;
        const nq = this._normalizeQuiz(q);
        for (const k in this._quizDB) {
            if (this._normalizeQuiz(k) === nq) { key = k; break; }
        }
        if (this._quizDB[key] === a) return false;
        this._quizDB[key] = a;
        try {
            fs.writeFileSync(QUIZ_PATH, JSON.stringify(this._quizDB, null, 4), 'utf8');
        } catch (e) {
            this.log(`[QUIZ] ⚠️ Không ghi CSDL quiz: ${e.message}`);
        }
        return true;
    }

    _towerCleanText(text) {
        // WS payload đưa field value dưới dạng markdown: "**Thích Độ Kiếp** `10654/11497` (92%)"
        // → backtick/bold quanh HP phá regex \d+/\d+; DOM path đã sạch sẵn nên hàm này là no-op ở đó
        if (!text) return '';
        return String(text)
            .replace(/\*\*([\s\S]*?)\*\*/g, '$1')
            .replace(/`([\s\S]*?)`/g, '$1')
            .replace(/\r/g, '');
    }

    parsePlayerHealth(text) {
        text = this._towerCleanText(text);
        // Embed real: "📊 Trạng Thái" trên 1 dòng, "Tên 5112/5112 (100%)" ở dòng kế → dùng [\s\S]+? để qua newline
        let m = text.match(/Trạng Thái([\s\S]+?)\s+(\d+)\s*\/\s*(\d+)/);
        if (m) return { name: m[1].trim(), level: '?', hp: parseInt(m[2]), maxHp: parseInt(m[3]) };
        m = text.match(/\n\s*(.+?)\s*Lv\.(\d+)\s*\n\s*(\d+)\s*\/\s*(\d+)/);
        if (m) return { name: m[1].trim(), level: m[2], hp: parseInt(m[3]), maxHp: parseInt(m[4]) };
        return null;
    }

    renderHealthBar(hp, maxHp) {
        const total = 8;
        let filled = 0;
        if (maxHp > 0 && hp > 0) filled = Math.floor(total * hp / maxHp);
        filled = Math.max(0, Math.min(total, filled));
        const empty = total - filled;
        return '▰'.repeat(filled) + '▱'.repeat(empty);
    }

    _towerParseCdStatus(text) {
        if (!text) return '';
        text = this._towerCleanText(text);
        // Dòng status thật của player nằm ngay sau dòng HP "hp/max (xx%)" trong field "Trạng Thái":
        // "🟩...  🗡️✅ 🌊⏳2 🔥✅" — bắt cặp icon+trạng thái bất kể skill nào, giữ icon đi kèm
        const m = text.match(/Trạng Thái[\s\S]*?\d+\s*\/\s*\d+(?:\s*\([^)]*\))?[^\S\r\n]*\r?\n[\s]*(?:[🟢🟡🔴][\s]*)?((?:🟩|⬜|▰|▱)+)[^\S\r\n]*([^\r\n]*)/u);
        if (!m) return '';
        const line = m[2].replace(/\s+/g, '');
        const pairs = [];
        const re = /([^✅❌🔒⏳0-9]+?)((?:⏳[0-9]+)|✅|❌|🔒)/gu;
        let mm;
        while ((mm = re.exec(line)) !== null) pairs.push(mm[1] + mm[2]);
        return pairs.join(' ');
    }

    _towerRealCdsFromText(text) {
        // Parse CD thật từ dòng status embed: "🟩... 🗡️⏳2 ☠️✅ 🔮✅"
        // Spec: idx0 = Kiếm Cơ Bản (luôn 0), idx1+ map THEO THỨ TỰ status 🗡️→1, ☠️→2, 🔮→3...
        text = this._towerCleanText(text);
        const m = text.match(/Trạng Thái[\s\S]*?\d+\s*\/\s*\d+(?:\s*\([^)]*\))?[^\S\r\n]*\r?\n[\s]*(?:[🟢🟡🔴][\s]*)?((?:🟩|⬜|▰|▱)+)[^\S\r\n]*([^\r\n]*)/u);
        const out = [0];
        if (m) {
            const line = m[2].replace(/\s+/g, '');
            const re = /([^✅❌🔒⏳0-9]+?)((?:⏳[0-9]+)|✅|❌|🔒)/gu;
            let mm;
            while ((mm = re.exec(line)) !== null) {
                out.push(/⏳[0-9]+/.test(mm[2]) ? parseInt(mm[2].replace('⏳', '')) : 0);
            }
        }
        return out;
    }

    logStatus(embed, srcTag) {
        const text = embed?.full || '';
        const info = this.parsePlayerHealth(text);
        if (!info || !info.maxHp) return;
        const bar = this.renderHealthBar(info.hp, info.maxHp);
        const cdStatus = this._towerParseCdStatus(text);
        const line = `❤️ ${info.hp}/${info.maxHp} ${bar}${cdStatus ? ' ' + cdStatus : ''}${srcTag ? ' [' + srcTag + ']' : ''}`;
        // Dedupe theo dòng status ĐÃ RENDER — 2 embed khác text nhưng render giống (turn/footer đổi, status không đổi) → không in lại
        if (line === this._lastStatusLine) return;
        this._lastStatusLine = line;
        this.log(line);
    }

    parseNpcSequence(input) {
        if (!input) return null;
        const seq = input.match(/(\d+)\((\d+)\)/g);
        if (seq) return seq.map(s => { const [, i, c] = s.match(/(\d+)\((\d+)\)/); return { npcId: parseInt(i), count: parseInt(c) }; });
        const n = parseInt(input);
        if (!isNaN(n)) return [{ npcId: n, count: Infinity }];
        return null;
    }

    async clickNpcButton(needHeal, cdsArray) {
        if (this.state.autoBoss) {
            const bossCds = JSON.stringify(this.bossCooldowns);
            return this.exec(`(() => {
                if (!window.__xolaBossSkill) {
                    window.__xolaBossSkill = {
                        bySeconds: function(allBtns, order, state, cdSecs) {
                            var now = Date.now();
                            for (var i = 0; i < order.length; i++) {
                                var idx = order[i];
                                if (cdSecs[idx] == null) continue;
                                if (!allBtns[idx]) continue;
                                if (allBtns[idx].disabled) return -1;
                                if (now - state[idx] < cdSecs[idx] * 1000) continue;
                                allBtns[idx].click();
                                state[idx] = now;
                                return idx;
                            }
                            return -1;
                        },
                        byCooldown: function(allBtns, order, cds, cdValues, healIdx) {
                            var hi = healIdx == null ? -1 : healIdx;
                            for (var i = 0; i < order.length; i++) {
                                var idx = order[i];
                                if (cdValues[idx] == null) continue;
                                if (!allBtns[idx]) continue;
                                if (idx !== hi && allBtns[idx].disabled) return -1;
                                if (allBtns[idx].disabled) continue;
                                if (cds[idx] > 0) continue;
                                allBtns[idx].click();
                                cds[idx] = cdValues[idx];
                                for (var j = 0; j < cds.length; j++) if (cds[j] > 0) cds[j] = Math.max(0, cds[j] - 1);
                                return idx;
                            }
                            return -1;
                        }
                    };
                }
                const msgs = document.querySelectorAll('[role="article"]');
                const msg = msgs[msgs.length - 1];
                if (!msg) return null;
                const allBtns = msg.querySelectorAll('button');
                const cdSecs = ${bossCds};
                if (!msg._bossCds || msg._bossCds.length < cdSecs.length) msg._bossCds = new Array(cdSecs.length).fill(0);
                const order = [];
                for (let oi = cdSecs.length - 1; oi >= 0; oi--) order.push(oi);
                return window.__xolaBossSkill.bySeconds(allBtns, order, msg._bossCds, cdSecs);
            })()`);
        }
        
        const needHealFlag = !!needHeal;
        const cdsState = JSON.stringify(cdsArray || new Array(4).fill(0));
        const targetMid = JSON.stringify(this._npcMsgId || '');
        
        return this.exec(`(async () => {
            if (!window.__xolaNpcSkill) {
                window.__xolaNpcSkill = {
                    byCooldownStatic: async function(allBtns, order, cds, cdValues, healIdx, skipIdx) {
                        var hi = healIdx == null ? -1 : healIdx;
                        var fallback = -1;
                        for (var i = 0; i < order.length; i++) {
                            var idx = order[i];
                            if (cdValues[idx] == null) continue;
                            if (!allBtns[idx]) continue;
                            if (allBtns[idx].disabled) continue;
                            if (cds[idx] > 0) continue;
                            if (idx === skipIdx) { fallback = idx; continue; }
                            allBtns[idx].click();
                            cds[idx] = cdValues[idx];
                            return idx;
                        }
                        if (fallback >= 0) {
                            allBtns[fallback].click();
                            cds[fallback] = cdValues[fallback];
                            return fallback;
                        }
                        return -1;
                    }
                };
            }
            
            const msg0 = window.__xolaFindMsg ? window.__xolaFindMsg(${targetMid}) : (() => { const m = document.querySelectorAll('[role="article"]'); return m[m.length - 1] || null; })();
            let msg = null;
            // STRICT BINDING: msg0 được tìm theo ĐÚNG mid đã bind (battle của mình). Nếu nó còn button → click.
            // Không bắt buộc embed match regex — game có thể đổi cấu trúc/ngôn ngữ embed giữa trận.
            // (Khi không có mid thì mới fallback article cuối + kiểm tra embed battle.)
            const msg0Did = msg0 ? (msg0.getAttribute('data-list-item-id') || '') : '';
            window.__xolaNpcClickDbg = { target: ${targetMid}, found: msg0Did || '' };
            if (msg0) {
                if (msg0.querySelector('button')) {
                    msg = msg0;
                } else if (${JSON.stringify(this._npcMsgId || '')}) {
                    const be = msg0.querySelector('article[class*="embedFull"]');
                    const cmdRef = window._npcCmdId || '';
                    const isReplyToCmd = cmdRef ? !!msg0.querySelector('a[href*="' + cmdRef + '"]') : false;
                    if ((be && /NPC:|▰▰▰|đi trước/.test(be.textContent || '')) || isReplyToCmd) msg = msg0;
                }
            }
            if (!msg) return null;
            const allBtns = msg.querySelectorAll('button');
            const needHeal = ${needHealFlag};
            const cds = ${cdsState};
            const cdValues = [0, 0, 0, 0]; 
            // We pass real cds state into cds array. 
            // In __xolaNpcSkill we use cdValues just for checking if it's not null, 
            // because real CD management is done externally via WS parser.
            
            const healIdx = allBtns.length >= 4 ? 3 : -1;
            const order = [];
            if (needHeal && healIdx >= 0) order.push(healIdx);
            for (let oi = 3; oi >= 0; oi--) if (oi !== healIdx) order.push(oi);
            
            const idx = await window.__xolaNpcSkill.byCooldownStatic(allBtns, order, cds, cdValues, healIdx, ${JSON.stringify(this._npcLastSkill == null ? -1 : this._npcLastSkill)});
            return { idx: idx, cds: cds };
        })()`);
    }

    async _singleNpcBattle(npcId) {
        this.log(`[NPC] 🤺 !npc ${npcId}`);
        const cmd = `!npc ${npcId}`;
        if (!this.state.autoNpc) return 'paused';
        
        this._npcMsgId = null;
        await this.exec(`(() => { window._npcCmdId = null;
            window._npcChannelId = null;
            window._npcGuildId = null;
            window._npcBoundMid = null; return true; })()`);
        
        await this.clearAndType(cmd);
        if (!this.state.autoNpc || this.state.paused) return 'paused';
        
        await this.exec(`(() => { window._npcAnchorIndex = -1; return true; })()`);
        for (let ai = 0; ai < 15; ai++) {
            if (!this.state.autoNpc || this.state.paused) return 'paused';
            await this.delay(this.rand(200, 400));
            const anchorIdx = await this.exec(`(() => {
                function bareId(did) {
                    var p = String(did || '').split('-');
                    return p.length ? p[p.length - 1] : '';
                }
                const all = document.querySelectorAll('[role="article"]');
                for (let i = all.length - 1; i >= 0; i--) {
                    const mc = all[i].querySelector('[class*="messageContent"]');
                    if (!mc) continue;
                    const t = (mc.textContent || '').trim();
                    if (t === '${cmd}') { window._npcAnchorIndex = i; window._npcCmdId = bareId(all[i].getAttribute('data-list-item-id')) || ''; return i; }
                }
                return -1;
            })()`);
            if (anchorIdx >= 0) break;
        }

        let embed = null;
        let embedText = '';
        let msgText = '';
        
        for (let i = 0; i < 60; i++) {
            if (!this.state.autoNpc || this.state.paused) { this._battleHpInit = false; return 'paused'; }
            await this.delay(this.rand(250, 450));
            
            // CHỈ DOM: bắt embed battle/result mới nhất SAU anchor (tin của chính mình, không bao giờ nhảy
            // sang embed người khác — anchor là lệnh !npc của mình).
            const dl = await this._npcDomLatest();
            if (dl) {
                embed = { full: dl.full, mid: dl.mid };
                embedText = dl.full;
                msgText = dl.content || '';
            } else {
                const be = await this.getLastEmbed();
                // Chỉ chấp nhận embed BATTLE thật — tin /stats, /profile... không có "Trạng Thái"
                embed = (be && /NPC:|▰▰▰|đi trước|KẾT QUẢ TRẬN|thắng\s*NPC|thua\s*NPC/i.test(be.full || '')) ? be : null;
                embedText = embed?.full || '';
                msgText = embed ? (await this.getLastMessageText() || '') : '';
            }
            
            if (embed) break;
            if (await this.handleRateLimit('[NPC]', cmd)) continue;
        }
        
        if (!embed) {
            this.log(`[NPC] ⚠️ Bot không phản hồi kịp thời.`);
            this._battleHpInit = false;
            this.state.lastNpc = Date.now();
            return 'timeout';
        }
        
        this._lastStatusText = '';
        this.log(`[NPC] ✅ Đã tìm thấy embed, bắt đầu click...`);
        
        this._npcCds = new Array(4).fill(0);
        this._npcLastSkill = -1;
        
        const battleTimeout = 240000;
        const startTime = Date.now();
        const btnNames = ['1', '2', '3', '4'];
        let lastInfo = null;
        let result = null;
        let lastIterClicked = false;
        
        // Bind msg battle từ DOM (embed đã bắt được ở vòng chờ). _npcMsgId là message ta đang thao tác.
        let battleMid = embed && embed.mid ? String(embed.mid) : '';
        const parts = battleMid ? battleMid.split('-') : [];
        const bareMid = parts.length ? parts[parts.length - 1] : battleMid;
        if (bareMid) {
            this._npcMsgId = bareMid;
            await this.exec(`(() => { window._npcBoundMid = ${JSON.stringify(bareMid)}; return true; })()`);
            this.log(`[NPC] Bind battle msg (DOM): ${bareMid}`);
        } else {
            battleMid = await this._npcBindFromDom();
            if (battleMid) this.log(`[NPC] Bind battle msg (DOM): ${battleMid}`);
        }

        while (Date.now() - startTime < battleTimeout) {
            if (this.state.paused) { this._battleHpInit = false; return 'paused'; }
            if (!this.state.autoNpc) { this._battleHpInit = false; return 'paused'; }
            
            await this.delay(this.rand(500, 1000));
            
            const bLatest = await this._npcBattleState();
            const bSrc = 'DOM';
            // STRICT BINDING: CHỈ đọc embed của ĐÚNG message đang chiến (_npcMsgId). Không bao giờ
            // quét _npcDomLatest() giữa trận — nó có thể bắt battle NPC của người khác trong cùng channel.
            const npcDomFallback = this._npcMsgId ? (await this.getLastEmbed(this._npcMsgId)) : null;
            let bText = bLatest ? (bLatest.full || '') : (npcDomFallback?.full || '');
            // bMsgText: đọc từ chính article đã bind (không phải article cuối)
            let bMsgText = bLatest ? (bLatest.content || '') : (await this._npcBoundMsgText());
            const bDomMsgText = await this._npcBoundMsgText();
            if (/thắng\s*NPC|thua\s*NPC/i.test(bDomMsgText)) bMsgText = bDomMsgText;
            const bEmbed = bText ? { full: bText } : null;

            // KẾT QUẢ TRẬN (rule của user): chỉ cần có "✅ Thắng" → THẮNG, ngược lại → THUA.
            // Kích hoạt khi: battle msg cập nhật thành embed kết quả, hoặc battle msg không còn trong DOM
            // → quét embed kết quả sau anchor.
            const winMark = '✅ Thắng';
            let allText = [bMsgText, bText].filter(t => t && String(t).length > 0).map(t => String(t)).join('\n');
            let isWin = false;
            let isLose = false;
            if (/✅\s*Thắng|KẾT QUẢ TRẬN|thắng\s*NPC|thua\s*NPC/i.test(allText)) {
                if (allText.indexOf(winMark) >= 0) isWin = true;
                else isLose = true;
            } else if (!bText) {
                // Battle message không còn trong DOM — quét embed kết quả sau anchor.
                const resScan = await this.exec(`(() => {
                    function tw(r) { var o=''; (function w(n){ if(!n)return; if(n.nodeType===3){o+=n.nodeValue;return;} if(n.nodeType!==1)return; var t=n.tagName; if(t==='IMG'){o+=n.getAttribute('alt')||'';return;} if(t==='BR'){o+='\\n';return;} var c=n.childNodes; for(var k=0;k<c.length;k++) w(c[k]); })(r); return o; }
                    const anchor = window._npcAnchorIndex || -1;
                    const msgs = document.querySelectorAll('[role="article"]');
                    const out = { full: '', content: '' };
                    for (let i = msgs.length - 1; i >= 0; i--) {
                        if (anchor >= 0 && i <= anchor) continue;
                        const el = msgs[i];
                        const emb = el.querySelector('article[class*="embedFull"]');
                        if (!emb) continue;
                        const full = tw(emb);
                        out.full = full;
                        out.content = el.textContent ? el.textContent.trim() : '';
                        if (/✅\s*Thắng|KẾT QUẢ TRẬN|thắng\s*NPC|thua\s*NPC/i.test(full)) break;
                    }
                    return out;
                })()`);
                const resAll = [resScan?.full || '', resScan?.content || ''].filter(t => t).join('\n');
                if (resAll && /✅\s*Thắng|KẾT QUẢ TRẬN|thắng\s*NPC|thua\s*NPC/i.test(resAll)) {
                    if (resAll.indexOf(winMark) >= 0) isWin = true;
                    else isLose = true;
                }
            }
            
            if (isWin) {
                this.log(`[NPC] 🏆 Chiến thắng!`);
                result = 'win';
                break;
            }
            if (isLose) {
                this.log(`[NPC] ❌ Thất bại!`);
                result = 'lose';
                break;
            }
            
            // Battle msg đang thao tác không còn trong DOM nhưng chưa phải kết quả (vd game delete+create
            // sang embed trạng thái mới) → rebind bám embed battle mới nhất sau anchor để tiếp tục click.
            if (!bText) {
                const rebindMid = await this._npcBindFromDom();
                if (rebindMid) {
                    this.log(`[NPC] Re-bind battle msg (DOM): ${rebindMid}`);
                    continue;
                }
            }
            
            let clicked = -1;

            if (lastIterClicked) {
                for (let j = 0; j < this._npcCds.length; j++) if (this._npcCds[j] > 0) this._npcCds[j] = Math.max(0, this._npcCds[j] - 1);
            } else {
                // Không click được gì vòng trước (mọi skill đang hồi) → vẫn tick CD để thoát kẹt dần
                for (let j = 0; j < this._npcCds.length; j++) if (this._npcCds[j] > 0) this._npcCds[j] = Math.max(0, this._npcCds[j] - 1);
            }
            
            const realCds = this._towerRealCdsFromText(bText);
            if (Array.isArray(realCds)) {
                for (let ci = 0; ci < this._npcCds.length; ci++) {
                    if (realCds[ci] !== undefined && realCds[ci] >= 0) this._npcCds[ci] = realCds[ci];
                }
            }
            
            const info = this.parsePlayerHealth(bText);
            if (info && info.maxHp > 0) {
                lastInfo = info;
            }
            
            this.logStatus(bEmbed, bSrc);
            const needHeal = lastInfo && (lastInfo.hp / lastInfo.maxHp) < 0.5;
            this._npcLastText = bText;
            
            const clickRes = await this.clickNpcButton(needHeal, this._npcCds);
            const dbg = await this.exec(`(() => window.__xolaNpcClickDbg || null)()`);
            this.log(`[NPC] 🎯 DBG click: target=${this._npcMsgId} found=${dbg ? dbg.found : 'null'} | bText=${bText ? bText.length : 0}`);
            
            if (clickRes && typeof clickRes === 'object') {
                clicked = clickRes.idx;
                if (Array.isArray(clickRes.cds)) this._npcCds = clickRes.cds;
            } else if (clickRes !== null && typeof clickRes === 'number') {
                clicked = clickRes;
            } else if (clickRes === null) {
                // Không tìm thấy msg/button trong msg ĐANG BIND. Game thường chỉ UPDATE embed cùng mid
                // (lượt đối thủ thì bỏ button, lượt mình button xuất hiện lại) — GIỮ NGUYÊN mid, retry click
                // vài lần rồi để loop poll tiếp. KHÔNG nhảy sang tin mới khác.
                let reboundOk = false;
                for (let rb = 0; rb < 3 && !reboundOk; rb++) {
                    const clickRes2 = await this.clickNpcButton(needHeal, this._npcCds);
                    if (clickRes2 && typeof clickRes2 === 'object') {
                        clicked = clickRes2.idx;
                        if (Array.isArray(clickRes2.cds)) this._npcCds = clickRes2.cds;
                        reboundOk = true;
                    } else if (clickRes2 !== null && typeof clickRes2 === 'number') {
                        clicked = clickRes2;
                        reboundOk = true;
                    } else {
                        await this.delay(this.rand(300, 600));
                    }
                }
                // Msg đang bind KHÔNG còn trong DOM (game delete+create thật) → phải bám embed mới.
                if (!reboundOk && !bText) {
                    const rebind = await this._npcBindFromDom();
                    if (rebind && !(rebind === this._npcMsgId || String(this._npcMsgId || '').indexOf(rebind) >= 0 || String(rebind).indexOf(this._npcMsgId || '') >= 0)) {
                        this.log(`[NPC] 🔄 Re-bind battle msg (DOM): ${rebind}`);
                        this._npcMsgId = rebind;
                        await this.exec(`(() => { window._npcBoundMid = ${JSON.stringify(rebind)}; return true; })()`);
                    }
                }
            }
            
            // Check echo to see if there's any interaction failure
            const echoHits = await this._checkNpcEcho();
            for (const c of echoHits) {
                if (/đang hồi|Còn\s*\d+\s*turn|chưa sẵn sàng|chưa hết/i.test(c)) {
                    this.log(`[NPC] ⏳ Lỗi CD ảo, khôi phục CD...`);
                    lastIterClicked = false;
                }
            }
            await this._dismissEphemerals();

            await this.delay(this.rand(2500, 4000));
            
            if (clicked !== null && clicked !== -1) {
                this.log(`[NPC] ✅ Click button ${btnNames[clicked]}`);
                this._npcLastSkill = clicked;
                const fresh = await this._npcBattleState();
                const freshFull = fresh ? (fresh.full || '') : '';
                const freshInfo = this.parsePlayerHealth(freshFull);
                if (freshInfo && freshInfo.maxHp > 0) lastInfo = freshInfo;
            }
            lastIterClicked = (clicked !== null && clicked !== -1);
        }
        
        this._battleHpInit = false;
        // Đếm thời gian từ lúc TRẬN KẾT THÚC để tiến hành vòng mới (không tính từ lúc bắt đầu trận)
        this.state.lastNpc = Date.now();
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
                    await this.safeDelay(this.npcDelay * 1000);
                    if (!this.state.autoNpc) return;
                }
            }
            if (infinite) break;
            if (ei < entries.length - 1) {
                await this.safeDelay(this.npcDelay * 1000);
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
            if (msg) { msg._npcCds = new Array(8).fill(0); msg._bossCds = new Array(8).fill(0); }
        })()`);
        const battleTimeout = 120000;
        const startTime = Date.now();
        const btnNames = ['1', '2', '3'];
        while (Date.now() - startTime < battleTimeout) {
            if (this.state.paused) break;
            if (!this.state.autoBoss) break;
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

    async toggleAutoNpc(target) {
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
        if (this.state.autoNpc) {
            await this.startNpcDetector();
            this._npcMsgId = null;
            this._npcLastText = '';
            if (!this.loopRunning) this.startBot();
        } else {
            await this.stopNpcDetector();
            if (!this.state.autoTower && !this.state.autoBoss && !this.state.autoGift && !this.state.autoQuiz && !this.state.autoDragon && this.loopRunning) this.stop();
        }
        return this.state.autoNpc ? 'added' : 'removed';
    }

    toggleBossMode() {
        this.state.autoBoss = !this.state.autoBoss;
        this.state.inBreak = false;
        this.log(`[BOSS] Auto Boss: ${this.state.autoBoss ? 'BẬT' : 'TẮT'}`);
        if (this.state.autoBoss && !this.loopRunning) this.startBot();
        if (!this.state.autoBoss && !this.state.autoNpc && !this.state.autoGift && !this.state.autoTower && !this.state.autoQuiz && !this.state.autoDragon && this.loopRunning) this.stop();
        return this.state.autoBoss ? 'boss-on' : 'boss-off';
    }

    updateNpcDelay(sec) {
        const n = Number(sec);
        const v = Number.isFinite(n) && n >= 0 ? Math.floor(n) : 60;
        this.npcDelay = v;
        this.log(`[NPC] Delay giữa các lần: ${v}s`);
    }

    updateBossCooldowns(arr) {
        if (!Array.isArray(arr)) return;
        const out = [];
        for (let i = 0; i < 8; i++) {
            const v = arr[i];
            if (v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v))) out.push(null);
            else out.push(Math.max(0, Math.floor(Number(v) || 0)));
        }
        this.bossCooldowns = out;
        this.log(`[BOSS] Cooldowns: ${this.bossCooldowns.map(v => v === null ? '-' : v).join(', ')}`);
    }

    updateTowerMaxStage(value) {
        let v = parseInt(value, 10);
        if (Number.isNaN(v) || v <= 0) v = 20;
        if (v % 10 !== 0) v = Math.max(10, Math.round(v / 10) * 10);
        this.towerMaxStage = v;
        this.log(`[TOWER] maxStage (tầng tối đa): ${this.towerMaxStage}`);
    }

    updateTowerCooldowns(arr) {
        if (!Array.isArray(arr) || arr.length !== 4) return;
        const userCds = arr.map((v, i) => {
            const n = parseInt(v, 10);
            if (Number.isNaN(n)) return null;
            if (n < 0) return null;
            return n;
        });
        this.towerCooldowns = [null, null, null, null, ...userCds];
        this.log(`[TOWER] CD input (skill 5-8): ${userCds.map(v => v === null ? '-' : v).join(', ')}`);
    }

    updateAutoClickCooldowns(arr) {
        if (!Array.isArray(arr) || arr.length !== 4) return;
        this.autoClickCooldowns = arr.map((v, i) => {
            const n = parseInt(v, 10);
            if (Number.isNaN(n)) return null;
            if (n < 0) return null;
            return n;
        });
        this.log(`[AUTO-CD] CD input (skill 5-8): ${this.autoClickCooldowns.map(v => v === null ? '-' : v).join(', ')}`);
    }

    async toggleAuto() {
        this.state.autoClick = !this.state.autoClick;
        this.log(`[TOWER] Auto CD Mode: ${this.state.autoClick ? 'BẬT' : 'TẮT'}`);
        if (this.state.autoClick && !this.loopRunning) this.startBot();
        return this.state.autoClick ? 'tower-auto-on' : 'tower-auto-off';
    }

    _towerParseFloor(text) {
        if (!text) return 0;
        const m = text.match(/Tầng\s*(\d+)/i);
        return m ? parseInt(m[1], 10) : 0;
    }

    async toggleTowerMode() {
        this.state.autoTower = !this.state.autoTower;
        this.state.inBreak = false;
        this._towerBossWait = false;
        this.log(`[TOWER] Auto Tower: ${this.state.autoTower ? 'BẬT' : 'TẮT'}`);
        if (this.state.autoTower) {
            await this.startTowerDetector();
            this._towerMsgId = null;
            this._npcMsgId = null;
            this._npcLastText = '';
            if (!this.loopRunning) this.startBot();
        } else {
            await this.stopTowerDetector();
            if (!this.state.autoNpc && !this.state.autoBoss && !this.state.autoGift && !this.state.autoQuiz && !this.state.autoDragon && this.loopRunning) this.stop();
        }
        return this.state.autoTower ? 'tower-on' : 'tower-off';
    }

    async clickTowerButton(needHeal, realCdsFromEmbed = null) {
        // Build cdValues: first 4 from embed (realCdsFromEmbed), last 4 from user input
        const userCds = this.towerCooldowns.slice(4);
        const baseCdValues = [];
        for (let i = 0; i < 8; i++) {
            if (i < 4 && realCdsFromEmbed && realCdsFromEmbed[i] !== undefined && realCdsFromEmbed[i] >= 0) {
                baseCdValues[i] = realCdsFromEmbed[i];
            } else if (i >= 4 && userCds[i - 4] !== null && userCds[i - 4] !== undefined) {
                baseCdValues[i] = userCds[i - 4];
            } else {
                baseCdValues[i] = null;
            }
        }
        const cdValues = JSON.stringify(baseCdValues);
        const cdsState = JSON.stringify(this._towerCds || new Array(8).fill(0));
        const needHealFlag = !!needHeal;
        const targetMid = JSON.stringify(this._towerMsgId || '');
        return this.exec(`(async () => {
            if (!window.__xolaSkill) {
                window.__xolaSkill = {
                    bySeconds: function(allBtns, order, state, cdSecs) {
                        var now = Date.now();
                        for (var i = 0; i < order.length; i++) {
                            var idx = order[i];
                            if (cdSecs[idx] == null) continue;
                            if (!allBtns[idx]) continue;
                            if (allBtns[idx].disabled) return -1;
                            if (now - state[idx] < cdSecs[idx] * 1000) continue;
                            allBtns[idx].click();
                            state[idx] = now;
                            return idx;
                        }
                        return -1;
                    },
                    byCooldown: function(allBtns, order, cds, cdValues, healIdx) {
                        var hi = healIdx == null ? -1 : healIdx;
                        for (var i = 0; i < order.length; i++) {
                            var idx = order[i];
                            if (cdValues[idx] == null) continue;
                            if (!allBtns[idx]) continue;
                            if (idx !== hi && allBtns[idx].disabled) return -1;
                            if (allBtns[idx].disabled) continue;
                            if (cds[idx] > 0) continue;
                            allBtns[idx].click();
                            cds[idx] = cdValues[idx];
                            for (var j = 0; j < cds.length; j++) if (cds[j] > 0) cds[j] = Math.max(0, cds[j] - 1);
                            return idx;
                        }
                        return -1;
                    },
                    byCooldownStatic: async function(allBtns, order, cds, cdValues, healIdx, skipIdx) {
                        var hi = healIdx == null ? -1 : healIdx;
                        var fallback = -1;
                        for (var i = 0; i < order.length; i++) {
                            var idx = order[i];
                            if (cdValues[idx] == null) continue;
                            if (!allBtns[idx]) continue;
                            if (idx !== hi && allBtns[idx].disabled) return -1;
                            if (allBtns[idx].disabled) continue;
                            if (cds[idx] > 0) continue;
                            if (idx === skipIdx) { fallback = idx; continue; }
                            if (idx === 1) await new Promise(r => setTimeout(r, ${this.towerSkill1Delay}));
                            allBtns[idx].click();
                            cds[idx] = cdValues[idx];
                            return idx;
                        }
                        if (fallback >= 0) {
                            if (fallback === 1) await new Promise(r => setTimeout(r, ${this.towerSkill1Delay}));
                            allBtns[fallback].click();
                            cds[fallback] = cdValues[fallback];
                            return fallback;
                        }
                        return -1;
                    }
                };
            }
            if (!window.__xolaSkill.byCooldownStatic) {
                window.__xolaSkill.byCooldownStatic = async function(allBtns, order, cds, cdValues, healIdx, skipIdx) {
                    var hi = healIdx == null ? -1 : healIdx;
                    var fallback = -1;
                    for (var i = 0; i < order.length; i++) {
                        var idx = order[i];
                        if (cdValues[idx] == null) continue;
                        if (!allBtns[idx]) continue;
                        if (idx !== hi && allBtns[idx].disabled) return -1;
                        if (allBtns[idx].disabled) continue;
                        if (cds[idx] > 0) continue;
                        if (idx === skipIdx) { fallback = idx; continue; }
                        allBtns[idx].click();
                        cds[idx] = cdValues[idx];
                        return idx;
                    }
                    if (fallback >= 0) {
                        allBtns[fallback].click();
                        cds[fallback] = cdValues[fallback];
                        return fallback;
                    }
                    return -1;
                };
            }
            const msg0 = window.__xolaFindMsg ? window.__xolaFindMsg(${targetMid}) : (() => { const m = document.querySelectorAll('[role="article"]'); return m[m.length - 1] || null; })();
            if (!msg0) return null;
            // Battle thật: phải có button VÀ embed "Trạng Thái" — tin /stats... có button nhưng không phải battle
            const battleEmbed0 = msg0.querySelector('article[class*="embedFull"]');
            if (!msg0.querySelector('button') || !battleEmbed0 || !/Trạng Thái/.test(battleEmbed0.textContent || '')) return null;
            const msg = msg0;
            // Battle quái thường: luôn bỏ button đầu tiên, CD input tương ứng từ button thứ 2
            const allPhysicalBtns = msg.querySelectorAll('button');
            const allBtns = [];
            for (let bi = 1; bi < allPhysicalBtns.length; bi++) allBtns.push(allPhysicalBtns[bi]);
            const needHeal = ${needHealFlag};
            const cdValues = ${cdValues};
            const cds = ${cdsState};
            // Hộ Thuẫn (index 3) chỉ dùng khi HP thấp — loại khỏi vòng xoay khi HP đầy
            const healIdx = allBtns.length >= 4 ? 3 : -1;
            const order = [];
            if (needHeal && healIdx >= 0) order.push(healIdx);
            for (let oi = cdValues.length - 1; oi >= 1; oi--) if (oi !== healIdx) order.push(oi);
            const idx = await window.__xolaSkill.byCooldownStatic(allBtns, order, cds, cdValues, healIdx, ${JSON.stringify(this._towerLastSkill == null ? -1 : this._towerLastSkill)});
            return { idx: idx, cds: cds };
        })()`);
    }

    async clickTowerBossButton(needHeal, realCdsFromEmbed = null) {
        if (!this.state.autoTower) return -1;
        // Build cdValues: first 4 from embed (realCdsFromEmbed), last 4 from user input
        const userCds = this.towerCooldowns.slice(4);
        const baseCdValues = [];
        for (let i = 0; i < 8; i++) {
            if (i < 4 && realCdsFromEmbed && realCdsFromEmbed[i] !== undefined && realCdsFromEmbed[i] >= 0) {
                baseCdValues[i] = realCdsFromEmbed[i];
            } else if (i >= 4 && userCds[i - 4] !== null && userCds[i - 4] !== undefined) {
                baseCdValues[i] = userCds[i - 4];
            } else {
                baseCdValues[i] = null;
            }
        }
        const cdValues = JSON.stringify(baseCdValues);
        const cdsState = JSON.stringify(this._towerCds || new Array(8).fill(0));
        const needHealFlag = needHeal ? 'true' : 'false';
        const targetMid = JSON.stringify(this._towerMsgId || '');
        return this.exec(`(async () => {
            const msg0 = window.__xolaFindMsg ? window.__xolaFindMsg(${targetMid}) : (() => { const m = document.querySelectorAll('[role="article"]'); return m[m.length - 1] || null; })();
            if (!msg0) return -1;
            // Boss battle thật: phải có button VÀ embed "Trạng Thái" — tin /stats... có button nhưng không phải battle
            const battleEmbed0 = msg0.querySelector('article[class*="embedFull"]');
            if (!msg0.querySelector('button') || !battleEmbed0 || !/Trạng Thái/.test(battleEmbed0.textContent || '')) return -1;
            const msg = msg0;
            const allPhysicalBtns = msg.querySelectorAll('button');
            if (allPhysicalBtns.length === 0) return -1;
            
            // Battle boss: luôn bỏ 2 button đầu tiên, CD input tương ứng từ button thứ 3
            const allBtns = [];
            for (var bi = 2; bi < allPhysicalBtns.length; bi++) {
                allBtns.push(allPhysicalBtns[bi]);
            }
            const needHeal = ${needHealFlag};
            const cdValues = ${cdValues};
            const cds = ${cdsState};
            // Hộ Thuẫn (index 3) chỉ dùng khi HP thấp — loại khỏi vòng xoay khi HP đầy
            const healIdx = allBtns.length >= 4 ? 3 : -1;
            const order = [];
            if (needHeal && healIdx >= 0) order.push(healIdx);
            for (let oi = cdValues.length - 1; oi >= 1; oi--) if (oi !== healIdx) order.push(oi);
            if (!window.__xolaSkill.byCooldownStatic) {
                window.__xolaSkill.byCooldownStatic = async function(allBtns, order, cds, cdValues, healIdx, skipIdx) {
                    var hi = healIdx == null ? -1 : healIdx;
                    var fallback = -1;
                    for (var i = 0; i < order.length; i++) {
                        var idx = order[i];
                        if (cdValues[idx] == null) continue;
                        if (!allBtns[idx]) continue;
                        if (idx !== hi && allBtns[idx].disabled) return -1;
                        if (allBtns[idx].disabled) continue;
                        if (cds[idx] > 0) continue;
                        if (idx === skipIdx) { fallback = idx; continue; }
                        allBtns[idx].click();
                        cds[idx] = cdValues[idx];
                        return idx;
                    }
                    if (fallback >= 0) {
                        allBtns[fallback].click();
                        cds[fallback] = cdValues[fallback];
                        return fallback;
                    }
                    return -1;
                };
            }
            const idx = await window.__xolaSkill.byCooldownStatic(allBtns, order, cds, cdValues, healIdx, ${JSON.stringify(this._towerLastSkill == null ? -1 : this._towerLastSkill)});
            return { idx: idx, cds: cds };
        })()`);
    }

    _towerTickAll() {
        for (let j = 0; j < this._towerCds.length; j++) if (this._towerCds[j] > 0) this._towerCds[j] = Math.max(0, this._towerCds[j] - 1);
    }

    async _towerSelectBuff(needHeal) {
        const targetMid = JSON.stringify(this._towerMsgId || '');
        const healFlag = needHeal ? 'true' : 'false';
        const result = await this.exec(`(() => {
            const msg = window.__xolaFindMsg ? window.__xolaFindMsg(${targetMid}) : (() => { const m = document.querySelectorAll('[role="article"]'); return m[m.length - 1] || null; })();
            if (!msg) return null;
            const btns = msg.querySelectorAll('button');
            if (btns.length < 1) return null;

            // Màn chọn buff rarity: các button có emoji màu hiếm (🟢🔵🟣🟡)
            // Màn chọn skill: button là tên skill — ưu tiên THEO VỊ TRÍ như battle, không hardcode tên
            // Detect bằng emoji màu — skill "Kiếm Khí Xung Thiên" chứa "Thiên" nên KHÔNG dùng keyword chữ để phân biệt
            const buttons = [];
            for (let i = 0; i < btns.length; i++) {
                if (btns[i].disabled) continue;
                buttons.push({ index: i, text: (btns[i].textContent || '').trim() });
            }
            if (buttons.length === 0) return null;
            const isRarity = buttons.some(b => /🟢|🔵|🟣|🟡/.test(b.text));
            const mode = isRarity ? 'rarity' : 'skill';
            if (isRarity) {
                // 🟢 Phàm < 🔵 Linh < 🟣 Huyền < 🟡 Thiên
                const rarityOrder = [
                    { re: /🟡/, score: 100 },
                    { re: /🟣/, score: 90 },
                    { re: /🔵/, score: 80 },
                    { re: /🟢/, score: 70 }
                ];
                let bestScore = -1;
                let bestBtnIndex = -1;
                for (const b of buttons) {
                    let score = 0;
                    for (const p of rarityOrder) if (p.re.test(b.text)) score = Math.max(score, p.score);
                    if (score > bestScore) { bestScore = score; bestBtnIndex = b.index; }
                }
                if (bestBtnIndex >= 0) {
                    btns[bestBtnIndex].click();
                    return { index: bestBtnIndex, text: buttons.find(b => b.index === bestBtnIndex)?.text || String(bestBtnIndex), available: buttons, mode };
                }
                return null;
            }

            // Chọn skill: bỏ button đầu, còn lại skill 0 1 2 3... như battle:
            // máu <80% chọn skill 3 (Hộ Thuẫn), còn không ưu tiên 2 → 1 → 0
            const skillBtns = buttons.slice(1);
            if (skillBtns.length === 0) return null;
            const order = [];
            if (${healFlag} && skillBtns[3]) order.push(3);
            for (let oi = 2; oi >= 0; oi--) if (skillBtns[oi]) order.push(oi);
            let bestBtnIndex = -1;
            for (const oi of order) {
                if (skillBtns[oi]) { bestBtnIndex = skillBtns[oi].index; break; }
            }
            // Fallback: nếu không có skill nào trong 0-3, chọn button đầu còn lại
            if (bestBtnIndex < 0) bestBtnIndex = skillBtns[0].index;
            btns[bestBtnIndex].click();
            return { index: bestBtnIndex, text: buttons.find(b => b.index === bestBtnIndex)?.text || String(bestBtnIndex), available: buttons, mode };
        })()`);
        return result;
    }

    async _towerClickContinueOrEnd(choice) {
        // choice: 'continue' = click nút đầu (Tiếp tục), 'end' = click nút cuối (Kết thúc / Rút lui)
        const pickFirst = choice === 'continue';
        const targetMid = JSON.stringify(this._towerMsgId || '');
        return this.exec(`(() => {
            const msg = window.__xolaFindMsg ? window.__xolaFindMsg(${targetMid}) : (() => { const m = document.querySelectorAll('[role="article"]'); return m[m.length - 1] || null; })();
            if (!msg) return null;
            const btns = msg.querySelectorAll('button');
            if (btns.length < 2) return null;
            const target = ${pickFirst} ? btns[0] : btns[btns.length - 1];
            if (target && !target.disabled) { target.click(); return true; }
            return false;
        })()`);
    }

    _towerDetectPhase(text) {
        if (!text) return 'unknown';
        if (/Kết Thúc Luân Hồi Tháp/i.test(text)) return 'tower-end-win';
        if (/Ngã Xuống Luân Hồi Tháp/i.test(text)) return 'tower-end-lose';
        if (/Hạ Gục Boss/i.test(text)) return 'boss-defeated';
        if (/Đánh Cược Độ Khó/i.test(text) || /Chọn 1 trong 4 hướng/i.test(text) || /Rút Lui/i.test(text)) return 'boss-gamble';
        if (/Chọn độ khó/i.test(text)) return 'difficulty-select';
        // Battle = có "📊 Trạng Thái" + HP dạng 100/100. Buff embed có "❤️ 5112/5112" nhưng KHÔNG có "Trạng Thái".
        const hasHp = /Trạng Thái/i.test(text) && /\d+\s*\/\s*\d+/.test(text);
        // Boss battle: tiêu đề "💀 BOSS Luân Hồi Tháp" hoặc quái "BOSS T10 - ..." (tránh nhầm với dòng "Thắng boss = ..." trong battle thường)
        if (hasHp && /💀\s*BOSS|BOSS\s*T\d+/i.test(text)) return 'boss-battle';
        if (hasHp) return 'battle';
        if (/Chọn 1 cổng|Càng hiếm buff càng mạnh|Buffs:|Phàm|Huyền/i.test(text)) return 'buff';
        return 'unknown';
    }

// Auto CD Mode: DOM-only clicker, không gửi lệnh.
    // - Lấy article cuối DOM có embed + button và click skill theo CD input.
    async execAutoClick() {
        this.log(`[AUTO-CD] ⚡ Bắt đầu Auto CD clicker...`);

        while (this.state.autoClick && !this.state.paused && !this.state.browserClosed) {
            // Tìm embed cuối có button và click skill ngay trong browser
            const clickRes = await this.exec(`(async () => {
                const msgs = document.querySelectorAll('[role="article"]');
                if (!msgs.length) return { status: 'no-msgs' };
                
                // Tìm embed có button từ cuối lên
                let msg0 = null;
                for (let i = msgs.length - 1; i >= 0; i--) {
                    const embed = msgs[i].querySelector('article[class*="embedFull"]');
                    if (!embed) continue;
                    if (!msgs[i].querySelector('button')) continue;
                    msg0 = msgs[i];
                    break;
                }
                if (!msg0) return { status: 'no-embed-with-buttons' };
                
                const buttons = msg0.querySelectorAll('button');
                console.log('[AUTO-CD] Buttons found:', buttons.length);
                if (buttons.length === 0) return { status: 'no-buttons' };
                
                // Parse user CD inputs (skills 5-8 = last 4 buttons)
                const userCds = ${JSON.stringify(this.autoClickCooldowns || [null, null, null, null])};
                const skillBtnCount = Math.min(8, buttons.length);
                const allBtns = Array.from(buttons).slice(-skillBtnCount);
                
                // Build cdValues: first 4 from embed status, last 4 from user input
                const cdValues = new Array(skillBtnCount).fill(null);
                
                // Parse embed text for real CD (skills 1-4)
                const embed = msg0.querySelector('article[class*="embedFull"]');
                if (embed) {
                    const text = embed.textContent || '';
                    const hpMatch = text.match(/(\\d+\\s*\\/\\s*\\d+)/);
                    if (hpMatch) {
                        const afterHp = text.slice(hpMatch.index + hpMatch[0].length).replace(/\\s+/g, ' ');
                        const re = /([^✅❌🔒⏳0-9]+?)((?:⏳[0-9]+)|✅|❌|🔒)/gu;
                        let mm;
                        let idx = 0;
                        while ((mm = re.exec(afterHp)) !== null && idx < 4) {
                            const cd = /⏳[0-9]+/.test(mm[2]) ? parseInt(mm[2].replace('⏳', '')) : 0;
                            if (idx < skillBtnCount) cdValues[idx] = cd;
                            idx++;
                        }
                    }
                }
                
                // User's 4 inputs -> last 4 skill buttons
                const userCount = Math.min(4, skillBtnCount);
                for (let i = 0; i < userCount; i++) {
                    const btnIdx = skillBtnCount - 4 + i;
                    const userVal = userCds[i];
                    if (userVal !== null && userVal !== undefined) cdValues[btnIdx] = userVal;
                }
                
                // CD state persist in window
                if (!window._autoClickCds) window._autoClickCds = new Array(8).fill(0);
                const cds = window._autoClickCds;
                for (let ti = 0; ti < cds.length; ti++) if (cds[ti] > 0) cds[ti] = Math.max(0, cds[ti] - 1);
                
                // Order: skills with CD > 0 first (high index first), then no-CD skills
                const order = [];
                for (let i = skillBtnCount - 1; i >= 0; i--) {
                    if (cdValues[i] != null && cdValues[i] >= 0) order.push(i);
                }
                for (let i = skillBtnCount - 1; i >= 0; i--) {
                    if (cdValues[i] == null) order.push(i);
                }
                
                for (const idx of order) {
                    if (!allBtns[idx]) continue;
                    if (allBtns[idx].disabled) continue;
                    const cd = cdValues[idx];
                    if (cd == null) { allBtns[idx].click(); console.log('[AUTO-CD] Clicked skill', idx, '(no CD)'); return { status: 'clicked', skill: idx }; }
                    if (cd === 0) { allBtns[idx].click(); cds[idx] = 1; console.log('[AUTO-CD] Clicked skill', idx, '(cd=0)'); return { status: 'clicked', skill: idx }; }
                    if (cds[idx] <= 0) { allBtns[idx].click(); cds[idx] = cd; console.log('[AUTO-CD] Clicked skill', idx, '(cd='+cd+')'); return { status: 'clicked', skill: idx }; }
                }
                return { status: 'no-ready-skills' };
            })()`);
            
            if (!clickRes) {
                this.log(`[AUTO-CD] ⚠️ Exec returned null`);
            } else if (clickRes.status === 'clicked') {
                this.log(`[AUTO-CD] ✅ Clicked skill ${clickRes.skill}`);
            } else if (clickRes.status === 'no-ready-skills') {
                // No skills ready
            } else if (clickRes.status === 'no-embed-with-buttons') {
                this.log(`[AUTO-CD] ⏳ Không tìm thấy embed có button, chờ...`);
                await this.delay(this.rand(1000, 2000));
            }
            
            await this.delay(this.rand(1250, 2000));
        }
        this.log(`[AUTO-CD] 🛑 Dừng Auto CD clicker.`);
    }

    async execTower() {
        this.log(`[TOWER] 🏰 Bắt đầu Luân Hồi Tháp...`);
        this._towerBossWait = false;
        await this.startTowerDetector();
        this._towerMsgId = null;
        // Cờ: chỉ nhận "Kết Thúc/Ngã Xuống" sau khi đã thực sự bắt được embed trận NÀY đang thao tác.
        // Chặn nhầm embed kết quả trận TRƯỚC còn sót trong DOM → tưởng đã kết thúc, gửi lại lệnh mới.
        this._towerSawBattle = false;
        await this.exec(`(() => { window._towerCmdId = null; window._towerChannelId = null; window._towerGuildId = null; window._towerBoundMid = null; return true; })()`);

        // Gõ !luanhoi để bắt đầu
        if (!this.state.autoTower) return;
        await this.clearAndType('!luanhoi');
        if (!this.state.autoTower || this.state.paused) return;

        // ANCHOR: tìm article của lệnh !luanhoi VỪA GÕ (mới nhất) → mọi embed phản hồi phải nằm SAU nó.
        // Chặn bắt nhầm embed KẾT QUẢ của lần chạy trước còn sót trong DOM.
        await this.exec(`(() => { window._towerAnchorIndex = -1; return true; })()`);
        for (let ai = 0; ai < 15; ai++) {
            if (!this.state.autoTower || this.state.paused) return;
            await this.delay(this.rand(200, 400));
            const anchorIdx = await this.exec(`(() => {
                function bareId(did) {
                    var p = String(did || '').split('-');
                    return p.length ? p[p.length - 1] : '';
                }
                const all = document.querySelectorAll('[role="article"]');
                // Tìm bài lệnh !luanhoi MỚI NHẤT (mình gõ) — dùng messageContent element vì textContent
                // article bắt đầu bằng tên người gửi + timestamp nên không match đầu chuỗi
                for (let i = all.length - 1; i >= 0; i--) {
                    const mc = all[i].querySelector('[class*="messageContent"]');
                    if (!mc) continue;
                    const t = (mc.textContent || '').trim();
                    if (t === '!luanhoi') { window._towerAnchorIndex = i; window._towerCmdId = bareId(all[i].getAttribute('data-list-item-id')) || ''; return i; }
                }
                return -1;
            })()`);
            if (anchorIdx >= 0) break;
        }

        // Đợi embed phản hồi
        let embed = null;
        let embedText = '';
        let msgText = '';
        for (let i = 0; i < 60; i++) {
            if (!this.state.autoTower || this.state.paused) return;
            await this.delay(this.rand(400, 700));
            // CHỈ DOM: bắt embed tower mới nhất SAU anchor (reply lệnh !luanhoi của mình) — không bao giờ
            // nhảy sang embed người khác (anchor là lệnh của mình).
            const dl = await this._towerDomLatest();
            if (dl) {
                embed = { full: dl.full, mid: dl.mid };
                embedText = dl.full;
                msgText = '';
            } else {
                const be = await this.getLastEmbed();
                // Chỉ chấp nhận embed TOWER thật — tin /stats, /profile... không có nội dung tháp
                const beFull = be?.full || '';
                if (be && /Luân Hồi Tháp|Trạng Thái|Hạ Gục Boss|Đánh Cược Độ Khó|Chọn 1 trong 4 hướng|Chọn 1 cổng|Chọn độ khó|Rút Lui/i.test(beFull)) {
                    embed = be;
                    embedText = beFull;
                    msgText = await this.getLastMessageText() || '';
                } else {
                    embed = null;
                    embedText = '';
                    msgText = '';
                }
            }
            // Bind message đang xử lý từ DOM — khóa _towerMsgId vào embed tower mới nhất SAU anchor
            if (dl && dl.mid) {
                this._towerMsgId = dl.mid;
                await this.exec(`(() => { window._towerBoundMid = ${JSON.stringify(dl.mid)}; return true; })()`);
            }
            if (/hết stamina|!luanhoi_stamina/i.test(embedText + ' ' + msgText)) {
                this.log(`[TOWER] ⚡ Hết stamina! Dừng Luân Hồi Tháp.`);
                this.state.autoTower = false;
                return;
            }
            if (embed) {
                // CHỈ nhận embed trận ĐANG HOẠT ĐỘNG (battle/buff/boss) — bỏ qua embed kết quả trận TRƯỚC
                // (tower-end-win/lose) còn sót trong DOM, tránh bind nhầm rồi thao tác lên embed đã kết thúc.
                const waitPhase = this._towerDetectPhase(embedText);
                if (waitPhase === 'battle' || waitPhase === 'boss-battle' || waitPhase === 'buff' || waitPhase === 'boss-defeated' || waitPhase === 'boss-gamble' || waitPhase === 'difficulty-select') {
                    this._towerSawBattle = true;
                    break;
                }
                embed = null;
                embedText = '';
                msgText = '';
            }
            if (await this.handleRateLimit('[TOWER]', '!luanhoi')) continue;
        }
        if (!embed) {
            const dbg = await this.exec(`(() => {
                const all = document.querySelectorAll('[role="article"]');
                const last = all.length ? all[all.length - 1] : null;
                return { cmdId: window._towerCmdId || '', bound: ${JSON.stringify(this._towerMsgId || '')}, articles: all.length, lastText: last ? (last.textContent || '').slice(0, 80) : '' };
            })()`);
            this.log(`[TOWER] ⚠️ Bot không phản hồi kịp thời. DBG ${JSON.stringify(dbg)}`);
            return;
        }
        this.log(`[TOWER] ✅ Đã nhận embed, bắt đầu vòng lặp tháp...`);
        // Khởi tạo cooldown rảnh (0) — không reset giữa chừng, CD chỉ theo cdValues input và tick như NPC
        this._towerCds = new Array(8).fill(0);
        this.log(`[TOWER] Cooldowns state: ${this._towerCds.join(',')}`);

        // Main tower loop
        const towerTimeout = 3600000; // 1 hour max
        const towerStart = Date.now();
        let lastBuffSig = '';

        while (Date.now() - towerStart < towerTimeout) {
            if (!this.state.autoTower || this.state.paused) return;

            await this.delay(this.rand(500, 1000));

            // Nếu game reply "Hết stamina" (text riêng) → dừng ngay, không đọc nhầm embed lần chạy trước
            const domLastCheck = await this.getLastMessageText() || '';
            if (/hết stamina|!luanhoi_stamina/i.test(domLastCheck)) {
                this.log(`[TOWER] ⚡ Hết stamina! Dừng Luân Hồi Tháp.`);
                this.state.autoTower = false;
                return;
            }

            // CHỈ DOM: đọc embed tower mới nhất SAU anchor (reply lệnh !luanhoi của mình).
            // _towerDomLatest ưu tiên article reply lệnh mình (refSel cmdId) nên không bắt nhầm tower người khác.
            const domLatest = await this._towerDomLatest();
            // Bind message 1 lần duy nhất ở start. Không re-bind giữa chừng.
            const embedText = domLatest ? (domLatest.full || '') : (await this._towerFallbackEmbed());
            const phaseChk = this._towerDetectPhase(embedText);
            // Đã bắt được embed trận đang thao tác (battle/buff/boss/...) → cho phép nhận kết thúc trận này
            if (phaseChk === 'battle' || phaseChk === 'boss-battle' || phaseChk === 'buff' || phaseChk === 'boss-defeated' || phaseChk === 'boss-gamble' || phaseChk === 'difficulty-select') {
                this._towerSawBattle = true;
            }
            // Check text của ĐÚNG msg đang bind (_towerMsgId) — KHÔNG dùng getLastMessageText() (article cuối DOM)
            // vì có thể bắt nhầm embed/text kết quả trận TRƯỚC còn sót → tưởng đã kết thúc, gửi lại lệnh mới.
            let msgText = await this._towerBoundMsgText() || '';
            const domMsgText = await this._towerBoundMsgText() || '';
            if (/Kết Thúc Luân Hồi|Ngã Xuống Luân Hồi/i.test(domMsgText)) msgText = domMsgText;

            // Check non-embed messages first (tower end results)
            const msgPhase = this._towerDetectPhase(msgText);
            // CHỈ chấp nhận "kết thúc" khi đã thực sự thao tác trận này (_towerSawBattle) — nếu chưa thì đó là
            // embed kết quả trận TRƯỚC còn sót trong DOM → bỏ qua, tiếp tục chờ embed trận mới.
            if (this._towerSawBattle && msgPhase === 'tower-end-win') {
                this.log(`[TOWER] 🏆 Kết Thúc Luân Hồi Tháp! Nhận thưởng.`);
                // Extract reward info from message
                const rewardLines = msgText.split('\n').filter(l => /💰|💎|⭐/.test(l));
                rewardLines.forEach(l => this.log(`[TOWER] ${l.trim()}`));
                return;
            }
            if (this._towerSawBattle && msgPhase === 'tower-end-lose') {
                this.log(`[TOWER] 💀 Ngã Xuống Luân Hồi Tháp!`);
                const rewardLines = msgText.split('\n').filter(l => /💰|💎|⭐/.test(l));
                rewardLines.forEach(l => this.log(`[TOWER] ${l.trim()}`));
                return;
            }

            const phase = this._towerDetectPhase(embedText);

            // Kết quả thắng/thua của tháp là EDIT chính embed battle (cùng message_id) — content rỗng nên msgText
            // không bắt được; phase (từ embed full) mới là nguồn đúng. Xử lý cả 2 nhánh để không phải chờ timeout.
            if (this._towerSawBattle && phase === 'tower-end-win') {
                this.log(`[TOWER] 🏆 Kết Thúc Luân Hồi Tháp! Nhận thưởng.`);
                const rewardLines = embedText.split('\n').filter(l => /💰|💎|⭐/.test(l));
                rewardLines.forEach(l => this.log(`[TOWER] ${l.trim()}`));
                return;
            }
            if (this._towerSawBattle && phase === 'tower-end-lose') {
                this.log(`[TOWER] 💀 Ngã Xuống Luân Hồi Tháp!`);
                const rewardLines = embedText.split('\n').filter(l => /💰|💎|⭐/.test(l));
                rewardLines.forEach(l => this.log(`[TOWER] ${l.trim()}`));
                return;
            }

            if (phase === 'buff') {
                // GATE: chỉ xử lý khi embed buff MỚI (message_id/version khác màn vừa click) — nếu game chưa đổi
                // màn (embed vẫn cũ) thì chờ, KHÔNG click buff lại (tránh click liên tục trên cùng màn)
                const buffSig = domLatest ? `${domLatest.mid || ''}:${embedText}` : embedText;
                if (buffSig && buffSig === lastBuffSig) {
                    await this.delay(this.rand(800, 1500));
                    continue;
                }
                // Chọn buff - ưu tiên phải → trái
                this.log(`[TOWER] 🌀 Chọn buff...`);
                const buffInfo = this.parsePlayerHealth(embedText);
                const buffNeedHeal = !!(buffInfo && buffInfo.maxHp > 0 && (buffInfo.hp / buffInfo.maxHp) < 0.8);
                const buffResult = await this._towerSelectBuff(buffNeedHeal);
                if (buffResult && Array.isArray(buffResult.available)) {
                    const buffNames = buffResult.available.map(b => b.text).join(' | ');
                    const stepLabel = buffResult.mode === 'rarity' ? 'Chọn buff' : 'Chọn skill';
                    this.log(`[TOWER] 🌀 ${stepLabel} (${buffResult.mode || '?'}): ${buffNames}`);
                }
                if (buffResult && buffResult.index >= 0) {
                    const stepLabel = buffResult.mode === 'rarity' ? 'buff' : 'skill';
                    this.log(`[TOWER] ✅ Đã chọn ${stepLabel}: ${buffResult.text || buffResult.index}`);
                    lastBuffSig = buffSig;
                } else {
                    this.log(`[TOWER] ⚠️ Chọn buff thất bại — thử lại...`);
                }
                await this.delay(this.rand(1250, 2000));
                continue;
            }

            if (phase === 'battle' || phase === 'boss-battle') {
                const isBoss = phase === 'boss-battle';
                const tag = isBoss ? '💀 BOSS' : '⚔️';
                this.log(`[TOWER] ${tag} Bắt đầu battle...`);

                // Bind chỉ 1 lần ở đầu tower (đã bind ở startTowerDetector). Không re-bind giữa chừng.
                // Reset 4 skill cuối (indices 4-7) về sẵn sàng khi chuyển trận mới
                if (this._towerCds && this._towerCds.length >= 8) {
                    for (let ri = 4; ri < 8; ri++) this._towerCds[ri] = 0;
                    this.log(`[TOWER] 🔄 Reset skill 5-8 CD về 0 cho trận mới`);
                }

                // Không reset cooldown giữa các tầng — chỉ khởi tạo CD ở start !luanhoi, CD giữ nguyên qua mọi battle

                const battleTimeout = 180000; // 3 min per battle
                const battleStart = Date.now();
                let lastInfo = null;
                let lastIterClicked = false;
                let turn = 0;
                this._towerLastSkill = -1;

                while (Date.now() - battleStart < battleTimeout) {
                    if (!this.state.autoTower || this.state.paused) return;

                    const bSrc = 'DOM';
                    // STRICT BINDING: CHỈ đọc embed của ĐÚNG message đang chiến (_towerMsgId). Không bao giờ
                    // quét _towerDomLatest() giữa trận — nó có thể bắt tower của người khác trong cùng channel.
                    const bText = this._towerMsgId ? ((await this.getLastEmbed(this._towerMsgId))?.full || '') : '';
                    // Msg đang bind KHÔNG còn embed trong DOM (game delete+create thật) — trong Tower message ID không đổi, không re-bind
                    // if (!bText && this._towerMsgId) { ... }
                    let bMsgText = await this._towerBoundMsgText();
                    const bDomMsgText = await this._towerBoundMsgText();
                    if (/Kết Thúc Luân Hồi|Ngã Xuống Luân Hồi/i.test(bDomMsgText)) bMsgText = bDomMsgText;
                    const bEmbed = bText ? { full: bText } : null;

                    await this._dismissEphemerals();

                    // DBG: mid đang đọc, số article DOM — xem có nhảy sang tin mới không
                    const dbg = await this.exec(`(() => {
                        const all = document.querySelectorAll('[role="article"]');
                        const lastMid = all.length ? (all[all.length - 1].getAttribute('data-list-item-id') || '') : '';
                        return JSON.stringify({ bound: ${JSON.stringify(this._towerMsgId || '')}, src: ${JSON.stringify(bSrc)}, articles: all.length, lastMid });
                    })()`);
                    this.log(`[TOWER] DBG ${dbg}`);

                    // Check if battle ended — embed battle EDIT thành kết quả (cùng message_id) nên bText bắt được.
                    // bMsgText (content/DOM text của đúng message bind) bổ sung tin "Ngã Xuống/Kết Thúc" nếu là text riêng.
                    const endText = bText;
                    const endContent = bMsgText;
                    const bPhase = this._towerDetectPhase(endText);
                    const bMsgPhase = this._towerDetectPhase(endContent);

                    // Dứt điểm: NPC/Boss chết ở lượt trước → KHÔNG tick CD (game giữ nguyên CD qua battle kế).
                    // Kết quả = EDIT embed battle (cùng message_id) thành "KẾT QUẢ/💀 Ngã Xuống" → bPhase bắt được,
                    // còn bMsgPhase (content/DOM text) rỗng nên KHÔNG đủ → phải xét cả bPhase.
                    const battleEnded = bMsgPhase === 'tower-end-win' || bMsgPhase === 'tower-end-lose'
                        || bPhase === 'tower-end-win' || bPhase === 'tower-end-lose';
                    if (battleEnded || bPhase === 'buff' || bPhase === 'boss-defeated') {
                        this.log(`[TOWER] ${isBoss ? 'Boss' : 'NPC'} đã bị dứt điểm`);
                        if (battleEnded) break;
                        if (bPhase === 'buff') {
                            this.log(`[TOWER] ${tag} 🏆 Chiến thắng! Chuyển sang chọn buff.`);
                        } else {
                            this.log(`[TOWER] ${tag} 🎉 Hạ gục Boss!`);
                        }
                        break;
                    }
                    // NPC/Boss vẫn còn sống sau lượt trước → tick CD toàn bộ skill 1 lần (chỉ khi lượt trước thật sự click = game đã tiêu tốn 1 round)
                    if (lastIterClicked) {
                        this._towerTickAll();
                    }
                    // CD THẬT lấy từ embed ngay trước khi click — cùng snapshot bText (game là nguồn chân lý)
                    // Chỉ cập nhật 4 skill đầu (indices 0-3) từ embed, 4 skill cuối (4-7) dùng input user + auto-reset
                    const realCds = this._towerRealCdsFromText(bText);
                    if (Array.isArray(realCds)) {
                        for (let ci = 0; ci < 4 && ci < this._towerCds.length; ci++) {
                            if (realCds[ci] !== undefined && realCds[ci] >= 0) this._towerCds[ci] = realCds[ci];
                        }
                    }
                    // Difficulty select (after continue)
                    if (bPhase === 'difficulty-select') {
                        this.log(`[TOWER] Chọn độ khó...`);
                        break;
                    }

                    // Parse health for heal decision
                    const info = this.parsePlayerHealth(bText);
                    if (info && info.maxHp > 0) {
                        lastInfo = info;
                        if (!this._towerHpInit) this._towerHpInit = true;
                    }
                    // Log status HIỆN TẠI TRƯỚC khi click — logStatus dedupe nếu không đổi, đúng timeline (status trước, click sau)
                    this.logStatus(bEmbed, bSrc);

                    const needHeal = lastInfo && (lastInfo.hp / lastInfo.maxHp) < 0.8;

                    // Click skill button
                    let clicked = -1;
                    const clickRes = isBoss
                        ? await this.clickTowerBossButton(needHeal, realCds)
                        : await this.clickTowerButton(needHeal, realCds);
                    if (clickRes && typeof clickRes === 'object') {
                        clicked = clickRes.idx;
                        if (Array.isArray(clickRes.cds)) this._towerCds = clickRes.cds;
                    } else if (clickRes !== null && typeof clickRes === 'number') {
                        clicked = clickRes;
                    }

                    await this.delay(this.rand(1250, 2000));

                    if (clicked !== null && clicked !== -1) {
                        turn++;
                        this.log(`[TOWER] Turn ${turn}: ✅ Click skill ${clicked}`);
                        this._towerLastSkill = clicked;
                        // Cập nhật lastInfo từ bản mới (không log — vòng kế log status trước click)
                        const freshFull = this._towerMsgId ? ((await this.getLastEmbed(this._towerMsgId))?.full || '') : '';
                        const freshInfo = this.parsePlayerHealth(freshFull);
                        if (freshInfo && freshInfo.maxHp > 0) lastInfo = freshInfo;
                    }
                    lastIterClicked = (clicked !== null && clicked !== -1);
                }
                this._towerHpInit = false;
                continue;
            }

            if (phase === 'boss-defeated' || phase === 'boss-gamble') {
                this._towerBossWait = true;
                // Extract tích lũy info
                const rewardLines = embedText.split('\n').filter(l => /💰|💎|🧩/.test(l));
                rewardLines.forEach(l => this.log(`[TOWER] ${l.trim()}`));

                const floor = this._towerParseFloor(embedText);
                const maxStage = this.towerMaxStage || 20;

                // Chờ embed ổn định rồi tự quyết định — không cần user
                await this.delay(this.rand(1200, 2000));

                if (phase === 'boss-defeated') {
                    if (maxStage > 0 && floor >= maxStage) {
                        this.log(`[TOWER] 🏁 Đạt tầng ${floor} >= maxStage ${maxStage} — tự động Rút lui nhận FULL thưởng!`);
                        await this._towerClickContinueOrEnd('end');
                    } else {
                        this.log(`[TOWER] ⏭️ Hạ boss tầng ${floor} (maxStage ${maxStage}) — tự động Tiếp Tục.`);
                        await this._towerClickContinueOrEnd('continue');
                    }
                } else if (phase === 'boss-gamble') {
                    // Chọn cửa cược — click nút đầu tiên (⬆️) để tiếp tục leo
                    this.log(`[TOWER] 🎲 Đánh cược độ khó — tự chọn cửa đầu tiên.`);
                    await this._towerClickContinueOrEnd('continue');
                    await this.delay(this.rand(1250, 2000));
                    continue;
                }

                // Chờ game phản hồi sau khi click
                const waitStart = Date.now();
                const waitTimeout = 20000;
                while (Date.now() - waitStart < waitTimeout) {
                    if (!this.state.autoTower || this.state.paused) return;
                    await this.delay(this.rand(1000, 2000));
                    const newDom = await this._towerDomLatest();
                    const newText = newDom ? (newDom.full || '') : ((await this.getLastEmbed())?.full || '');
                    let newMsgText = await this.getLastMessageText() || '';
                    const newDomMsgText = await this.getLastMessageText() || '';
                    if (/Kết Thúc Luân Hồi|Ngã Xuống Luân Hồi/i.test(newDomMsgText)) newMsgText = newDomMsgText;
                    const newPhase = this._towerDetectPhase(newText);
                    const newMsgPhase = this._towerDetectPhase(newMsgText);
                    if (newMsgPhase === 'tower-end-win' || newMsgPhase === 'tower-end-lose') {
                        this._towerBossWait = false;
                        break;
                    }
                    if (newPhase !== phase) {
                        // Tower: message ID KHÔNG ĐỔI suốt quá trình — không re-bind khi phase đổi
                        this._towerBossWait = false;
                        break;
                    }
                }
                this._towerBossWait = false;
                continue;
            }

            if (phase === 'difficulty-select') {
                // Embed chọn độ khó sau khi tiếp tục — click nút cuối (buff mạnh nhất)
                this.log(`[TOWER] 🎯 Chọn độ khó...`);
                const diffResult = await this._towerSelectBuff();
                if (diffResult && diffResult.index >= 0) {
                    this.log(`[TOWER] ✅ Đã chọn độ khó: ${diffResult.text || diffResult.index}`);
                }
                await this.delay(this.rand(1250, 2000));
                continue;
            }

            // Unknown phase — wait and retry
        }

        this.log(`[TOWER] ⏰ Tower timeout — kết thúc.`);
    }
    async startGiftDetector() {
        return this.exec(`(() => {
            if (window._giftDetector) return false;
            var _wsClaimed = new Set();
            var _pending = {};
            var _pendingCount = 0;
            function log(m) {
                var arr = window._giftLogs || (window._giftLogs = []);
                arr.push(m);
                console.log('[GIFT]', m);
            }
            var _ms = null, _cs = null, _ch = null, _gu = null, _token = '', _sid = '', _superProps = '', _appId = '';
            var _ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) poke-bot/1.0.0 Chrome/146.0.7680.216 Electron/41.8.0 Safari/537.36';
            var _cachedHeaders = null;
            var _dispatcher = null;
            try {
                if (typeof webpackChunkdiscord_app != 'undefined') {
                    var a = [];
                    webpackChunkdiscord_app.push([[Math.random()], {}, function(e){ for (var id in e.c) a.push(e.c[id].exports); }]);
                    for (var i = 0; i < a.length; i++) { var o = a[i]; var d = (o||{}).default || (o||{}).Z || o;
                        if (d && typeof d == 'object') {
                            try {
                                var dn = d.constructor && d.constructor.displayName;
                                if (dn === 'MessageStore') _ms = d;
                                if (dn === 'ChannelStore') _cs = d;
                            } catch(e){}
                            if (!_ms && typeof d.getMessage == 'function' && typeof d.getMessages == 'function' && typeof d.acknowledgeMessage == 'function') _ms = d;
                            if (!_cs && typeof d.getChannel == 'function' && typeof d.getDMChannel == 'function') _cs = d;
                            if (!_sid) { try { if (typeof d.getSessionId == 'function') { var s = d.getSessionId(); if (typeof s == 'string' && s.length > 10) _sid = s; } } catch(e){} }
                            if (!_sid) { try { if (d.sessionId && d.sessionId.length > 10) _sid = d.sessionId; } catch(e){} }
                            if (!_token && typeof d.getToken == 'function') { try { var t = d.getToken(); if (t && t.length > 20) _token = t; } catch(e){} }
                        } else if (typeof d == 'string' && d.indexOf('MTA') === 0 && d.length > 20 && !_token) {
                            _token = d;
                        }
                    }
                    if (!_dispatcher && _ms) {
                        if (_ms._dispatcher) _dispatcher = _ms._dispatcher;
                        else if (_ms.dispatcher) _dispatcher = _ms.dispatcher;
                        else {
                            for (var k in _ms) {
                                if (_ms[k] && typeof _ms[k] == 'object' && typeof _ms[k].dispatch == 'function' && typeof _ms[k].subscribe == 'function') {
                                    _dispatcher = _ms[k]; break;
                                }
                            }
                        }
                    }
                    if (!_dispatcher && _cs) {
                        if (_cs._dispatcher) _dispatcher = _cs._dispatcher;
                        else if (_cs.dispatcher) _dispatcher = _cs.dispatcher;
                        else {
                            for (var k in _cs) {
                                if (_cs[k] && typeof _cs[k] == 'object' && typeof _cs[k].dispatch == 'function' && typeof _cs[k].subscribe == 'function') {
                                    _dispatcher = _cs[k]; break;
                                }
                            }
                        }
                    }
                    log('Dispatcher: ' + !!_dispatcher);
                    var p = window.location.pathname.split('/'); _ch = p[p.length - 1]; _gu = p[2] == '@me' ? null : p[2];
                }
                try { var lt = window.localStorage.getItem('token'); if (lt && lt.length > 20) _token = lt; } catch(e){}
                _superProps = btoa(JSON.stringify({ os: 'Windows', browser: 'Chrome', device: '', system_locale: 'en-US', browser_user_agent: _ua, browser_version: '41.8.0', os_version: '10', referrer: '', referring_domain: '', referrer_current: '', referring_domain_current: '', release_channel: 'stable', client_build_number: 345551, client_event_source: null }));
                if (_token) {
                    _cachedHeaders = { 'authorization': _token, 'content-type': 'application/json', 'x-super-properties': _superProps, 'x-discord-locale': 'en-US', 'x-debug-options': 'bugReporterEnabled', 'user-agent': _ua };
                }
                log('Init: ms=' + !!_ms + ' cs=' + !!_cs + ' tok=' + (_token ? 'Y' : 'N') + ' sid=' + (_sid || 'N'));
            } catch(e){ log('InitErr: ' + e.message); }

            function buildBody(payload) {
                var nonce = String((Date.now() - 1420070400000) * 4194304 + Math.floor(Math.random() * 4194304));
                var b = {
                    type: 3,
                    nonce: nonce,
                    channel_id: payload.channel_id,
                    message_flags: 0,
                    message_id: payload.message_id,
                    application_id: payload.application_id || _appId,
                    session_id: _sid,
                    data: {
                        component_type: 2,
                        custom_id: payload.custom_id
                    }
                };
                if (payload.guild_id) b.guild_id = payload.guild_id;
                return JSON.stringify(b);
            }

            function fireXHR(bodyStr, src) {
                try {
                    var xhr = new XMLHttpRequest();
                    xhr.open('POST', 'https://discord.com/api/v9/interactions', true);
                    xhr.setRequestHeader('authorization', _token);
                    xhr.setRequestHeader('content-type', 'application/json');
                    xhr.setRequestHeader('x-super-properties', _superProps);
                    xhr.setRequestHeader('x-discord-locale', 'en-US');
                    xhr.setRequestHeader('x-debug-options', 'bugReporterEnabled');
                    xhr.onload = function() { if (xhr.status !== 204) log('[' + src + '] XHR s=' + xhr.status); else log('[' + src + '] ✅ XHR 204'); };
                    xhr.onerror = function() { log('[' + src + '] XHR err'); };
                    xhr.send(bodyStr);
                } catch(e) { log('[' + src + '] XHR ex: ' + e.message); }
            }

            function fireFetch(bodyStr, src) {
                fetch('https://discord.com/api/v9/interactions', { method: 'POST', headers: _cachedHeaders, body: bodyStr, credentials: 'include' }).then(function(r){
                    if (r.status !== 204) r.text().then(function(t){ log('[' + src + '] Fetch s=' + r.status + ' ' + t.slice(0,80)); });
                    else log('[' + src + '] ✅ Fetch 204');
                }).catch(function(e){ log('[' + src + '] Fetch err: ' + e.message); });
            }

            function fetchInt(payload, src) {
                if (!_token || !_sid) return false;
                if (!_cachedHeaders) _cachedHeaders = { 'authorization': _token, 'content-type': 'application/json', 'x-super-properties': _superProps, 'x-discord-locale': 'en-US', 'x-debug-options': 'bugReporterEnabled', 'user-agent': _ua };
                var bodyStr = buildBody(payload);
                fireXHR(bodyStr, src || '?');
                return true;
            }

            function tripleFire(payload, src) {
                if (!_token || !_sid) return;
                if (!_cachedHeaders) _cachedHeaders = { 'authorization': _token, 'content-type': 'application/json', 'x-super-properties': _superProps, 'x-discord-locale': 'en-US', 'x-debug-options': 'bugReporterEnabled', 'user-agent': _ua };
                var b1 = buildBody(payload);
                fireXHR(b1, src + '#1');
                queueMicrotask(function() {
                    var b2 = buildBody(payload);
                    fireFetch(b2, src + '#2');
                });
                setTimeout(function() {
                    var b3 = buildBody(payload);
                    fireXHR(b3, src + '#3');
                }, 30);
            }

            function onDispatchMsg(evt) { if (evt && evt.message) handleWSMsg(evt.message); }
            function onDispatchUpd(evt) { if (evt && evt.message) { handleWSMsg(evt.message); handleWSUpd(evt.message); } }

            if (_dispatcher && !_dispatcher._giftHooked) {
                _dispatcher._giftHooked = true;
                _dispatcher.subscribe('MESSAGE_CREATE', onDispatchMsg);
                _dispatcher.subscribe('MESSAGE_UPDATE', onDispatchUpd);
                log('Dispatcher Hooked!');
            }

            function chainInstall(key, handler) {
                if (!window.__jp) {
                    window.__jp = { orig: JSON.parse, handlers: {} };
                    JSON.parse = function() {
                        var obj = window.__jp.orig.apply(this, arguments);
                        for (var k in window.__jp.handlers) { try { window.__jp.handlers[k](obj); } catch(e){} }
                        return obj;
                    };
                }
                window.__jp.handlers[key] = handler;
            }
            chainInstall('gift', function(obj) {
                if (!obj || !window._giftDetector || typeof obj !== 'object') return;
                if (obj.t === 'MESSAGE_CREATE' || obj.t === 'MESSAGE_UPDATE') {
                    try {
                        if (obj.t === 'MESSAGE_CREATE') handleWSMsg(obj.d);
                        else { handleWSMsg(obj.d); handleWSUpd(obj.d); }
                    } catch(e) {}
                }
            });
            log('JSON.parse Hooked!');

            function handleWSMsg(msg) {
                if (!msg || !msg.embeds || _wsClaimed.has(msg.id)) return;
                var embedStr = JSON.stringify(msg.embeds);
                var hasGift = embedStr.indexOf('rơi trang bị') >= 0 || embedStr.indexOf('RƠI TRANG BỊ') >= 0 || embedStr.indexOf('r\\u01a1i trang b\\u1ecb') >= 0;
                if (!hasGift) return;
                // Nhấn hết tất cả nút trong tin nhắn (quét mọi action row) — mỗi nút xử lí như logic 1 nút ban đầu
                var btns = [];
                var _rows = msg.components || [];
                for (var ri = 0; ri < _rows.length; ri++) {
                    var _comps = _rows[ri].components || [];
                    for (var ci = 0; ci < _comps.length; ci++) {
                        var b = _comps[ci];
                        if (b && b.custom_id && b.type !== 3) btns.push(b);
                    }
                }
                if (!btns.length) return;
                _wsClaimed.add(msg.id);
                var aid = msg.application_id || msg.author.id || '';
                var pendBtns = [];
                for (var bi = 0; bi < btns.length; bi++) {
                    var btn = btns[bi];
                    log('⚡ WS GIFT: mid=' + msg.id + ' btn=' + btn.custom_id + (btn.disabled ? ' [DISABLED]' : ' [ENABLED]'));
                    if (!btn.disabled) {
                        tripleFire({ message_id: msg.id, channel_id: msg.channel_id, guild_id: msg.guild_id || '', application_id: aid, custom_id: btn.custom_id }, 'WS#' + bi);
                    } else {
                        pendBtns.push(btn.custom_id);
                    }
                }
                if (pendBtns.length) {
                    _pending[msg.id] = { cid: msg.channel_id, gid: msg.guild_id || '', aid: aid, btns: pendBtns };
                    _pendingCount++;
                    for (var pi = 0; pi < pendBtns.length; pi++) {
                        (function(cid) {
                            var bp = function(idx) {
                                if (!_pending[msg.id]) return;
                                if (!window._giftDetector) return;
                                fireXHR(buildBody({ message_id: msg.id, channel_id: msg.channel_id, guild_id: msg.guild_id || '', application_id: aid, custom_id: cid }), 'SPAM#' + idx);
                            };
                            setTimeout(function(){ bp(1); }, 1850);
                            setTimeout(function(){ bp(2); }, 1950);
                            setTimeout(function(){ bp(3); }, 2000);
                        })(pendBtns[pi]);
                    }
                }
            }
            function handleWSUpd(msg) {
                if (!msg || !msg.id) return;
                var p = _pending[msg.id];
                if (!p || !p.btns || !p.btns.length) return;
                var rows = msg.components || [];
                for (var ri = 0; ri < rows.length; ri++) {
                    var comps = rows[ri].components || [];
                    for (var ci = 0; ci < comps.length; ci++) {
                        var b = comps[ci];
                        if (!b || !b.custom_id || b.type === 3) continue;
                        var pi = p.btns.indexOf(b.custom_id);
                        if (pi === -1) continue;
                        if (!b.disabled) {
                            p.btns.splice(pi, 1);
                            log('⚡ WS UPDATE enabled: mid=' + msg.id + ' btn=' + b.custom_id);
                            tripleFire({ message_id: msg.id, channel_id: p.cid, guild_id: p.gid, application_id: p.aid, custom_id: b.custom_id }, 'WS-upd');
                        }
                    }
                }
                if (!p.btns.length) {
                    delete _pending[msg.id];
                    _pendingCount = Math.max(0, _pendingCount - 1);
                }
            }

            window._giftDetector = true;
            return true;
        })()`);
    }

    async stopGiftDetector() {
        return this.exec(`(() => {
            if (window.__jp && window.__jp.handlers) delete window.__jp.handlers.gift;
            if (window.__jp && Object.keys(window.__jp.handlers).length === 0 && window.__jp.orig) {
                JSON.parse = window.__jp.orig;
                delete window.__jp;
            }
            window._giftDetector = false;
            return true;
        })()`);
    }

    async startTowerDetector() {
        return this.exec(`(() => {
            if (window._towerDetector) return false;
            window._towerDetector = true;
            window._towerCmdId = null;
            window._towerChannelId = null;
            window._towerGuildId = null;
            // Lấy user id hiện tại (chính mình) để nhận diện tin !luanhoi mình gửi (chỉ debug, DOM là nguồn chính)
            try {
                if (typeof webpackChunkdiscord_app != 'undefined') {
                    var _mods = [];
                    webpackChunkdiscord_app.push([[Math.random()], {}, function(e){ for (var _id in e.c) _mods.push(e.c[_id].exports); }]);
                    for (var _i = 0; _i < _mods.length; _i++) {
                        var _o = _mods[_i] || {};
                        var _d = _o.default || _o.Z || _o;
                        if (_d && typeof _d.getCurrentUser === 'function' && _d.getCurrentUser && _d.getCurrentUser()) {
                            window._towerSelfId = _d.getCurrentUser().id;
                            break;
                        }
                    }
                }
            } catch(e) {}
            // Đảm bảo __xolaFindMsg tồn tại (dùng chung cho clickTowerButton/clickNpcButton/...).
            // Tìm article theo ĐÚNG mid đã bind — không bao giờ fallback article cuối (tin mới).
            window.__xolaFindMsg = window.__xolaFindMsg || function(mid) {
                var all = document.querySelectorAll('[role="article"]');
                if (mid) {
                    for (var i = all.length - 1; i >= 0; i--) {
                        var did = all[i].getAttribute('data-list-item-id') || '';
                        if (did.indexOf(mid) >= 0) return all[i];
                    }
                }
                // STRICT: chỉ trả về ĐÚNG message đã bind (mid). KHÔNG quét tìm embed battle/tower khác
                // (có thể là NPC của người khác hoặc tin mới xen vào). Không tìm thấy → null để caller
                // bỏ qua lượt này, battle loop tiếp tục đợi message của mình.
                return null;
            };
            return true;
        })()`);
    }

    async stopTowerDetector() {
        return this.exec(`(() => {
            if (window._towerDispatcher && window._towerDispatcher._towerHooked) {
                window._towerDispatcher._towerHooked = false;
            }
            window._towerDetector = false;
            window._towerQueue = [];
            window._towerCmdId = null;
            window._towerChannelId = null;
            window._towerGuildId = null;
            return true;
        })()`);
    }

    // BIND message đang chiến từ DOM — quét article từ cuối tìm embed có "Trạng Thái" rồi khóa vào data-list-item-id của nó.
    // Từ đó mọi đọc (getLastEmbed(mid)) và click (__xolaFindMsg(mid)) nhắm ĐÚNG message đang chiến,
    // không lệ thuộc "article cuối DOM" → tin nhắn khác xen vào không lạc mục tiêu.
    async _towerBindFromDom() {
        const mid = await this.exec(`(() => {
            const msgs = document.querySelectorAll('[role="article"]');
            const anchor = window._towerAnchorIndex || -1;
            const cmdId = window._towerCmdId || '';
            // Ưu tiên: article là REPLY lệnh !luanhoi của mình (chứa link message-reference tới cmdId)
            // và có embed battle "Trạng Thái" — chắc chắn là tower của mình, không phải người khác.
            const refSel = cmdId ? 'a[href*="' + cmdId + '"]' : '';
            if (refSel) {
                for (let r = msgs.length - 1; r >= 0; r--) {
                    if (anchor >= 0 && r <= anchor) continue;
                    const rd = msgs[r].getAttribute('data-list-item-id') || '';
                    if (!rd) continue;
                    const ref = msgs[r].querySelector(refSel);
                    const embed = msgs[r].querySelector('article[class*="embedFull"]');
                    if (ref && embed && /Trạng Thái/.test(embed.textContent || '')) {
                        window._towerBoundMid = rd;
                        return rd;
                    }
                }
            }
            // Fallback: article SAU anchor có embed "Trạng Thái" — bỏ qua battle trước còn sót
            for (let i = msgs.length - 1; i >= 0; i--) {
                // Chỉ bind article xuất hiện SAU lệnh !luanhoi vừa gõ — bỏ battle embed lần chạy trước còn sót
                if (anchor >= 0 && i <= anchor) continue;
                const did = msgs[i].getAttribute('data-list-item-id') || '';
                if (!did) continue;
                const embed = msgs[i].querySelector('article[class*="embedFull"]');
                if (!embed) continue;
                if (/Trạng Thái/.test(embed.textContent || '')) {
                    window._towerBoundMid = did;
                    return did;
                }
            }
            return '';
        })()`);
        if (!mid) { this._towerMsgId = ''; return null; }
        this._towerMsgId = mid;
        return mid;
    }

    // Đọc embed tower MỚI NHẤT từ DOM (quét article từ cuối, bỏ qua tin không phải tower).
    // Fallback khi _towerDomLatest không tìm thấy — thay vì lấy article cuối DOM (dễ đọc nhầm tin mới xen vào).
    async _towerFallbackEmbed() {
        const be = await this.getLastEmbed();
        const bf = be?.full || '';
        // Chỉ chấp nhận embed TOWER thật — tin /stats, /profile... có button nhưng không phải tháp
        return /Luân Hồi Tháp|Trạng Thái|Hạ Gục Boss|Đánh Cược Độ Khó|Chọn 1 trong 4 hướng|Chọn 1 cổng|Chọn độ khó|Rút Lui/i.test(bf) ? bf : '';
    }

    async _towerBoundMsgText() {
        const mid = this._towerMsgId || '';
        if (!mid) return '';
        return this.exec(`(() => {
            const msgs = document.querySelectorAll('[role="article"]');
            for (let i = msgs.length - 1; i >= 0; i--) {
                const did = msgs[i].getAttribute('data-list-item-id') || '';
                if (did.indexOf(${JSON.stringify(mid)}) >= 0) return msgs[i].textContent?.trim() || '';
            }
            return '';
        })()`);
    }

    // Tìm message battle MỚI nhất (có embed "Trạng Thái") xuất hiện SAU message hiện tại
    // Dùng khi chuyển từ boss-defeated/buff sang battle mới
    async _towerDomLatest() {
        return this.exec(`(() => {
            function textWithAlt(root) {
                var out = '';
                (function walk(n) {
                    if (!n) return;
                    if (n.nodeType === 3) { out += n.nodeValue; return; }
                    if (n.nodeType !== 1) return;
                    var tag = n.tagName;
                    if (tag === 'IMG') { out += n.getAttribute('alt') || ''; return; }
                    if (tag === 'BR') { out += '\\n'; return; }
                    var cc = n.childNodes;
                    for (var c = 0; c < cc.length; c++) walk(cc[c]);
                })(root);
                return out;
            }
            var msgs = document.querySelectorAll('[role="article"]');
            var towerRe = /Luân Hồi Tháp|Hạ Gục Boss|Đánh Cược Độ Khó|Chọn 1 trong 4 hướng|Chọn 1 cổng|Chọn độ khó|Rút Lui|Trạng Thái/i;
            var anchor = window._towerAnchorIndex || -1;
            var cmdId = window._towerCmdId || '';
            var refSel = cmdId ? 'a[href*="' + cmdId + '"]' : '';
            // Ưu tiên article REPLY lệnh !luanhoi của mình — chắc chắn là tower của mình
            if (refSel) {
                for (var ri = msgs.length - 1; ri >= 0; ri--) {
                    if (anchor >= 0 && ri <= anchor) continue;
                    var rel = msgs[ri];
                    var rembed = rel.querySelector('article[class*="embedFull"]');
                    if (!rembed) continue;
                    var rfull = textWithAlt(rembed);
                    if (!towerRe.test(rfull)) continue;
                    if (rel.querySelector(refSel)) return { mid: rel.getAttribute('data-list-item-id') || '', full: rfull };
                }
            }
            for (var i = msgs.length - 1; i >= 0; i--) {
                // Chỉ chấp nhận article xuất hiện SAU lệnh !luanhoi vừa gõ — bỏ embed lần chạy trước còn sót
                if (anchor >= 0 && i <= anchor) continue;
                var el = msgs[i];
                var embed = el.querySelector('article[class*="embedFull"]');
                if (!embed) continue;
                var full = textWithAlt(embed);
                if (!towerRe.test(full)) continue;
                return { mid: el.getAttribute('data-list-item-id') || '', full: full };
            }
            return null;
        })()`);
    }

    async startNpcDetector() {
        return this.exec(`(() => {
            if (window._npcDetector) return false;
            window._npcDetector = true;
            window._npcQueue = window._npcQueue || [];
            window._xolaEcho = window._xolaEcho || [];
            window._xolaEchoRead = window._xolaEchoRead || 0;
            window._npcCmdId = null;
            window._npcChannelId = null;
            window._npcGuildId = null;
            
            // Đảm bảo __xolaFindMsg tồn tại (dùng chung cho clickNpcButton/clickTowerButton).
            // Tìm article theo ĐÚNG mid đã bind — không bao giờ fallback article cuối (tin mới).
            window.__xolaFindMsg = window.__xolaFindMsg || function(mid) {
                var all = document.querySelectorAll('[role="article"]');
                if (mid) {
                    for (var i = all.length - 1; i >= 0; i--) {
                        var did = all[i].getAttribute('data-list-item-id') || '';
                        if (did.indexOf(mid) >= 0) return all[i];
                    }
                }
                return null;
            };
            
            try {
                if (typeof webpackChunkdiscord_app != 'undefined') {
                    var _mods = [];
                    webpackChunkdiscord_app.push([[Math.random()], {}, function(e){ for (var _id in e.c) _mods.push(e.c[_id].exports); }]);
                    for (var _i = 0; _i < _mods.length; _i++) {
                        var _o = _mods[_i] || {};
                        var _d = _o.default || _o.Z || _o;
                        if (_d && typeof _d.getCurrentUser === 'function' && _d.getCurrentUser && _d.getCurrentUser()) {
                            window._npcSelfId = _d.getCurrentUser().id;
                            break;
                        }
                    }
                }
            } catch(e) {}

            function npcMatch(msg) {
                if (!msg) return false;
                var text = '';
                if (msg.content) text += msg.content + ' ';
                if (msg.content && window._npcSelfId && msg.author && String(msg.author.id) === String(window._npcSelfId) && /^!npc/i.test(msg.content.trim())) {
                    window._npcCmdId = msg.id;
                    if (msg.channel_id != null) window._npcChannelId = String(msg.channel_id);
                    if (msg.guild_id != null) window._npcGuildId = String(msg.guild_id);
                    return false;
                }
                if (msg.embeds && msg.embeds.length) {
                    for (var i = 0; i < msg.embeds.length; i++) {
                        var e = msg.embeds[i] || {};
                        text += ((e.title || '') + ' ' + (e.description || '') + ' ' + ((e.footer && e.footer.text) || '') + ' ');
                        if (e.fields && e.fields.length) {
                            for (var fi = 0; fi < e.fields.length; fi++) {
                                var f = e.fields[fi] || {};
                                text += ((f.name || '') + ' ' + (f.value || '') + ' ');
                            }
                        }
                    }
                }
                return /NPC:|▰▰▰|đi trước|KẾT QUẢ TRẬN|thắng\s*NPC|thua\s*NPC/i.test(text);
            }

            function readCurrentChannel() {
                try {
                    var m = (window.location.pathname || '').match(/^\\/channels\\/([^/]+)\\/([^/]+)/);
                    if (m) {
                        var newCh = m[2];
                        var newG = m[1] !== '@me' ? m[1] : null;
                        if ((newCh && newCh !== window._npcChannelId) || (newG && newG !== window._npcGuildId)) {
                            window._npcQueue = [];
                            window._npcCmdId = null;
                            window._npcBoundMid = null;
                        }
                        window._npcChannelId = newCh;
                        window._npcGuildId = newG;
                    }
                } catch (e) {}
            }
            
            function echo(msg) {
                if (!msg || !msg.id) return;
                if (!(msg.content && String(msg.content).trim())) return;
                // Only consider as echo if it's not a command and not a result message
                if (/^!npc/i.test(msg.content.trim())) return;
                if (/thắng\s*NPC|thua\s*NPC/i.test(msg.content)) return;
                
                var seen = false;
                for (var i = 0; i < window._xolaEcho.length; i++) {
                    if (window._xolaEcho[i].id === msg.id) { seen = true; break; }
                }
                if (seen) return;
                window._xolaEcho.push({ id: msg.id, content: msg.content, ts: Date.now() });
                if (window._xolaEcho.length > 300) window._xolaEcho.splice(0, window._xolaEcho.length - 300);
            }

            function handleNpcMsg(msg, isUpdate) {
                if (!msg || !msg.id) return;
                readCurrentChannel();
                
                echo(msg);

                if (!window._npcChannelId) return;
                if (String(msg.channel_id || '') !== window._npcChannelId) return;
                if (window._npcGuildId && String(msg.guild_id || '') !== window._npcGuildId) return;

                // Nhận diện lệnh !npc của chính mình → anchor + nắm kênh/server
                if (msg.content && window._npcSelfId && msg.author && String(msg.author.id) === String(window._npcSelfId) && /^!npc/i.test(msg.content.trim())) {
                    window._npcCmdId = msg.id;
                    if (msg.channel_id != null) window._npcChannelId = String(msg.channel_id);
                    if (msg.guild_id != null) window._npcGuildId = String(msg.guild_id);
                    return;
                }
            }

            function onNpcCreate(evt) { if (evt && evt.message) handleNpcMsg(evt.message, false); }
            function onNpcUpdate(evt) { if (evt && evt.message) handleNpcMsg(evt.message, true); }

            var _d = window._npcDispatcher;
            if (!_d) {
                try {
                    if (typeof webpackChunkdiscord_app != 'undefined') {
                        var a = [];
                        webpackChunkdiscord_app.push([[Math.random()], {}, function(e){ for (var id in e.c) a.push(e.c[id].exports); }]);
                        for (var i = 0; i < a.length; i++) {
                            var o = a[i]; var d = (o||{}).default || (o||{}).Z || o;
                            if (d && typeof d == 'object') {
                                try { if (d._dispatcher && typeof d._dispatcher.subscribe == 'function') { _d = d._dispatcher; break; } } catch(e){}
                                if (!_d && typeof d.subscribe == 'function') _d = d;
                            }
                        }
                    }
                } catch(e) {}
                window._npcDispatcher = _d || null;
            }
            if (_d && !_d._npcHooked) {
                _d._npcHooked = true;
                _d.subscribe('MESSAGE_CREATE', onNpcCreate);
                _d.subscribe('MESSAGE_UPDATE', onNpcUpdate);
            }

            if (!window.__jp) {
                window.__jp = { orig: JSON.parse, handlers: {} };
                JSON.parse = function() {
                    var obj = window.__jp.orig.apply(this, arguments);
                    for (var k in window.__jp.handlers) { try { window.__jp.handlers[k](obj); } catch(e){} }
                    return obj;
                };
            }
            window.__jp.handlers.npc = function(obj) {
                if (!obj || !window._npcDetector || typeof obj !== 'object') return;
                if (obj.t === 'MESSAGE_CREATE') {
                    try { handleNpcMsg(obj.d, false); } catch(e) {}
                } else if (obj.t === 'MESSAGE_UPDATE') {
                    try { handleNpcMsg(obj.d, true); } catch(e) {}
                }
            };
            return true;
        })()`);
    }

    async stopNpcDetector() {
        return this.exec(`(() => {
            if (window.__jp && window.__jp.handlers) delete window.__jp.handlers.npc;
            if (window.__jp && Object.keys(window.__jp.handlers).length === 0 && window.__jp.orig) {
                JSON.parse = window.__jp.orig;
                delete window.__jp;
            }
            if (window._npcDispatcher && window._npcDispatcher._npcHooked) {
                window._npcDispatcher._npcHooked = false;
            }
            window._npcDetector = false;
            window._npcQueue = [];
            window._npcCmdId = null;
            window._npcChannelId = null;
            window._npcGuildId = null;
            return true;
        })()`);
    }

    async _npcBattleState() {
        // CHỈ DOM: đọc embed/status của ĐÚNG msg đã bind (_npcMsgId). Không dùng WS.
        const mid = this._npcMsgId || '';
        if (!mid) return null;
        const embed = await this.getLastEmbed(mid);
        if (!embed || !embed.full) return null;
        return { message_id: mid, full: embed.full, content: await this._npcBoundMsgText() };
    }

    async _npcBoundMsgText() {
        const mid = this._npcMsgId || '';
        if (!mid) return '';
        return this.exec(`(() => {
            const msgs = document.querySelectorAll('[role="article"]');
            for (let i = msgs.length - 1; i >= 0; i--) {
                const did = msgs[i].getAttribute('data-list-item-id') || '';
                if (did.indexOf(${JSON.stringify(mid)}) >= 0) return msgs[i].textContent?.trim() || '';
            }
            return '';
        })()`);
    }

    async _npcDomLatest() {
        return this.exec(`(() => {
            function textWithAlt(root) {
                var out = '';
                (function walk(n) {
                    if (!n) return;
                    if (n.nodeType === 3) { out += n.nodeValue; return; }
                    if (n.nodeType !== 1) return;
                    var tag = n.tagName;
                    if (tag === 'IMG') { out += n.getAttribute('alt') || ''; return; }
                    if (tag === 'BR') { out += '\\n'; return; }
                    var cc = n.childNodes;
                    for (var c = 0; c < cc.length; c++) walk(cc[c]);
                })(root);
                return out;
            }
            var msgs = document.querySelectorAll('[role="article"]');
            var npcRe = /NPC:|▰▰▰|đi trước|KẾT QUẢ TRẬN|thắng\s*NPC|thua\s*NPC/i;
            var anchor = window._npcAnchorIndex || -1;
            var cmdId = window._npcCmdId || '';
            var refSel = cmdId ? 'a[href*="' + cmdId + '"]' : '';
            // Ưu tiên article REPLY lệnh !npc của mình — chắc chắn là battle của mình
            if (refSel) {
                for (var ri = msgs.length - 1; ri >= 0; ri--) {
                    if (anchor >= 0 && ri <= anchor) continue;
                    var rel = msgs[ri];
                    var rembed = rel.querySelector('article[class*="embedFull"]');
                    if (!rembed) continue;
                    var rfull = textWithAlt(rembed);
                    if (!npcRe.test(rfull)) continue;
                    if (rel.querySelector(refSel)) return { mid: rel.getAttribute('data-list-item-id') || '', full: rfull, content: rel.textContent?.trim() || '' };
                }
            }
            for (var i = msgs.length - 1; i >= 0; i--) {
                if (anchor >= 0 && i <= anchor) continue;
                var el = msgs[i];
                var embed = el.querySelector('article[class*="embedFull"]');
                if (!embed) continue;
                var full = textWithAlt(embed);
                if (!npcRe.test(full)) continue;
                return { mid: el.getAttribute('data-list-item-id') || '', full: full, content: el.textContent?.trim() || '' };
            }
            return null;
        })()`);
    }

    async _npcBindFromDom() {
        const mid = await this.exec(`(() => {
            function bareId(did) {
                // did = "chat-messages___chat-messages-{channelId}-{messageId}" → bare = messageId (khớp msg.id WS)
                var p = String(did || '').split('-');
                return p.length ? p[p.length - 1] : '';
            }
            const msgs = document.querySelectorAll('[role="article"]');
            const anchor = window._npcAnchorIndex || -1;
            const cmdId = window._npcCmdId || '';
            // Ưu tiên: article là REPLY lệnh !npc của mình (chứa link message-reference tới cmdId)
            // và có embed battle "Trạng Thái" — đây chắc chắn là battle của mình, không phải NPC người khác.
            const refSel = cmdId ? 'a[href*="' + cmdId + '"]' : '';
            if (refSel) {
                for (let r = msgs.length - 1; r >= 0; r--) {
                    if (anchor >= 0 && r <= anchor) continue;
                    const rd = msgs[r].getAttribute('data-list-item-id') || '';
                    if (!rd) continue;
                    const ref = msgs[r].querySelector(refSel);
                    const embed = msgs[r].querySelector('article[class*="embedFull"]');
                    if (ref && embed && /NPC:|▰▰▰|đi trước/.test(embed.textContent || '')) {
                        window._npcBoundMid = bareId(rd);
                        return bareId(rd);
                    }
                }
            }
            // Fallback: article SAU anchor có embed "Trạng Thái" — bỏ qua tin trước lệnh của mình
            for (let i = msgs.length - 1; i >= 0; i--) {
                if (anchor >= 0 && i <= anchor) continue;
                const did = msgs[i].getAttribute('data-list-item-id') || '';
                if (!did) continue;
                const embed = msgs[i].querySelector('article[class*="embedFull"]');
                if (!embed) continue;
                if (/NPC:|▰▰▰|đi trước/.test(embed.textContent || '')) {
                    window._npcBoundMid = bareId(did);
                    return bareId(did);
                }
            }
            return '';
        })()`);
        if (!mid) { this._npcMsgId = ''; return null; }
        this._npcMsgId = mid;
        return mid;
    }

    // Click "Dismiss message" trên các tin ephemeral (VD "🔱 Tuyệt Sát đang hồi! Còn 2 turn.").
    // Ephemeral là article thật trong DOM — nếu ở vị trí cuối sẽ làm getLastMessageText/getLastEmbed đọc nhầm.
    async _dismissEphemerals() {
        return this.exec(`(() => {
            var done = 0;
            var links = document.querySelectorAll('a[role="link"]');
            for (var i = 0; i < links.length; i++) {
                if ((links[i].textContent || '').trim() === 'Dismiss message') {
                    try { links[i].click(); done++; } catch(e) {}
                }
            }
            return done;
        })()`);
    }

    // Đọc các tin nhắn echo mới (ephemeral như "đang hồi!") và log nếu có
    async _checkNpcEcho() {
        const items = await this.exec(`(() => {
            var a = window._xolaEcho || [];
            var from = window._xolaEchoRead || 0;
            var out = [];
            for (var i = from; i < a.length; i++) out.push(a[i].content);
            window._xolaEchoRead = a.length;
            return out;
        })()`);
        if (!Array.isArray(items)) return [];
        const hits = [];
        for (const c of items) {
            if (/đang hồi|Còn\s*\d+\s*turn|chưa sẵn sàng|chưa hết/i.test(c)) {
                this.log(`[NPC] ⏳ ${c}`);
                hits.push(c);
            }
        }
        return hits;
    }

    async startQuizDetector() {
        return this.exec(`(() => {
            if (window._quizDetector) return false;
            var _seenQ = new Set();
            var _seenR = new Set();
            function log(m) {
                var arr = window._quizLogs || (window._quizLogs = []);
                arr.push(m);
                console.log('[QUIZ]', m);
            }
            function pushEvent(ev) {
                var arr = window._quizEvents || (window._quizEvents = []);
                arr.push(ev);
            }
            var _ms = null, _cs = null, _token = '', _sid = '', _superProps = '', _cachedHeaders = null;
            var _ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) poke-bot/1.0.0 Chrome/146.0.7680.216 Electron/41.8.0 Safari/537.36';
            var _dispatcher = null;
            try {
                if (typeof webpackChunkdiscord_app != 'undefined') {
                    var a = [];
                    webpackChunkdiscord_app.push([[Math.random()], {}, function(e){ for (var id in e.c) a.push(e.c[id].exports); }]);
                    for (var i = 0; i < a.length; i++) { var o = a[i]; var d = (o||{}).default || (o||{}).Z || o;
                        if (d && typeof d == 'object') {
                            try {
                                var dn = d.constructor && d.constructor.displayName;
                                if (dn === 'MessageStore') _ms = d;
                                if (dn === 'ChannelStore') _cs = d;
                            } catch(e){}
                            if (!_ms && typeof d.getMessage == 'function' && typeof d.getMessages == 'function' && typeof d.acknowledgeMessage == 'function') _ms = d;
                            if (!_cs && typeof d.getChannel == 'function' && typeof d.getDMChannel == 'function') _cs = d;
                            if (!_sid) { try { if (typeof d.getSessionId == 'function') { var s = d.getSessionId(); if (typeof s == 'string' && s.length > 10) _sid = s; } } catch(e){} }
                            if (!_sid) { try { if (d.sessionId && d.sessionId.length > 10) _sid = d.sessionId; } catch(e){} }
                            if (!_token && typeof d.getToken == 'function') { try { var t = d.getToken(); if (t && t.length > 20) _token = t; } catch(e){} }
                        } else if (typeof d == 'string' && d.indexOf('MTA') === 0 && d.length > 20 && !_token) {
                            _token = d;
                        }
                    }
                    if (!_dispatcher && _ms) {
                        if (_ms._dispatcher) _dispatcher = _ms._dispatcher;
                        else if (_ms.dispatcher) _dispatcher = _ms.dispatcher;
                        else {
                            for (var k in _ms) {
                                if (_ms[k] && typeof _ms[k] == 'object' && typeof _ms[k].dispatch == 'function' && typeof _ms[k].subscribe == 'function') { _dispatcher = _ms[k]; break; }
                            }
                        }
                    }
                    if (!_dispatcher && _cs) {
                        if (_cs._dispatcher) _dispatcher = _cs._dispatcher;
                        else if (_cs.dispatcher) _dispatcher = _cs.dispatcher;
                        else {
                            for (var k in _cs) {
                                if (_cs[k] && typeof _cs[k] == 'object' && typeof _cs[k].dispatch == 'function' && typeof _cs[k].subscribe == 'function') { _dispatcher = _cs[k]; break; }
                            }
                        }
                    }
                }
                try { var lt = window.localStorage.getItem('token'); if (lt && lt.length > 20) _token = lt; } catch(e){}
                _superProps = btoa(JSON.stringify({ os: 'Windows', browser: 'Chrome', device: '', system_locale: 'en-US', browser_user_agent: _ua, browser_version: '41.8.0', os_version: '10', referrer: '', referring_domain: '', referrer_current: '', referring_domain_current: '', release_channel: 'stable', client_build_number: 345551, client_event_source: null }));
                if (_token) _cachedHeaders = { 'authorization': _token, 'content-type': 'application/json', 'x-super-properties': _superProps, 'x-discord-locale': 'en-US', 'x-debug-options': 'bugReporterEnabled', 'user-agent': _ua };
                log('Init: tok=' + (_token ? 'Y' : 'N') + ' sid=' + (_sid || 'N'));
            } catch(e){ log('InitErr: ' + e.message); }

            function embedText(msg) {
                var parts = [];
                var em = msg.embeds || [];
                for (var i = 0; i < em.length; i++) {
                    var e = em[i];
                    if (e.title) parts.push(e.title);
                    if (e.description) parts.push(e.description);
                    var flds = e.fields || [];
                    for (var j = 0; j < flds.length; j++) parts.push((flds[j].name || '') + '\\n' + (flds[j].value || ''));
                    if (e.footer && e.footer.text) parts.push(e.footer.text);
                    if (e.author && e.author.name) parts.push(e.author.name);
                }
                return parts.join('\\n');
            }
            function stripMd(s) {
                return String(s || '').replace(/\\*\\*/g, '').replace(/\`/g, '').trim();
            }
            var emojiRe = new RegExp('[\\u{1F000}-\\u{1FFFF}\\u{2600}-\\u{27BF}\\u{2B00}-\\u{2BFF}\\u{FE0F}\\u{200D}\\u{20E3}\\u{1F1E6}-\\u{1F1FF}]', 'gu');
            function extractQuestion(txt) {
                var t = String(txt || '').replace(/\\r/g, '');
                if (!/CÂU HỎI NHANH/i.test(t)) return '';
                t = t.replace(/CÂU HỎI NHANH[!\\s]*/gi, '\\n');
                var lines = t.split('\\n');
                var q = [];
                var started = false;
                for (var i = 0; i < lines.length; i++) {
                    var line = stripMd(lines[i]);
                    if (!line) {
                        if (started) break;
                        continue;
                    }
                    if (!/[0-9a-zA-ZÀ-ỹ]/i.test(line)) {
                        if (started) break;
                        continue;
                    }
                    if (/trả lời đúng đầu tiên|gõ đáp án|nhận thưởng|để trả lời|60s/i.test(line)) break;
                    started = true;
                    q.push(line);
                }
                return q.join(' ').replace(emojiRe, '').replace(/\\s+/g, ' ').trim();
            }
            function extractAnswer(txt) {
                var m = txt.match(/Đáp án:\\s*([^\\n]+)/);
                return m ? stripMd(m[1]) : '';
            }

            function handleQuizMsg(msg) {
                if (!msg || !window._quizDetector) return;
                if (!msg.embeds || !msg.embeds.length) return;
                var txt = embedText(msg);
                if (!/CÂU HỎI NHANH/i.test(txt)) {
                    if (/HẾT GIỜ|CHÍNH XÁC/i.test(txt)) {
                        var ans = extractAnswer(txt);
                        var kind = /CHÍNH XÁC/i.test(txt) ? 'correct' : 'timeout';
                        if (_seenR.has(msg.id)) return;
                        _seenR.add(msg.id);
                        log('📝 WS QUIZ-RESULT: mid=' + msg.id + ' kind=' + kind + ' ans=' + ans);
                        pushEvent({ type: 'result', mid: msg.id, channel_id: msg.channel_id, answer: ans, kind: kind });
                    }
                    return;
                }
                var q = extractQuestion(txt);
                if (!q) return;
                if (_seenQ.has(msg.id)) return;
                _seenQ.add(msg.id);
                log('❓ WS QUIZ: mid=' + msg.id + ' q=' + q);
                pushEvent({ type: 'question', mid: msg.id, channel_id: msg.channel_id, question: q });
            }
            function onDispatchMsg(evt) { if (evt && evt.message) handleQuizMsg(evt.message); }
            function onDispatchUpd(evt) { if (evt && evt.message) handleQuizMsg(evt.message); }
            if (_dispatcher && !_dispatcher._quizHooked) {
                _dispatcher._quizHooked = true;
                _dispatcher.subscribe('MESSAGE_CREATE', onDispatchMsg);
                _dispatcher.subscribe('MESSAGE_UPDATE', onDispatchUpd);
                log('Dispatcher Hooked!');
            }

            function chainInstall(key, handler) {
                if (!window.__jp) {
                    window.__jp = { orig: JSON.parse, handlers: {} };
                    JSON.parse = function() {
                        var obj = window.__jp.orig.apply(this, arguments);
                        for (var k in window.__jp.handlers) { try { window.__jp.handlers[k](obj); } catch(e){} }
                        return obj;
                    };
                }
                window.__jp.handlers[key] = handler;
            }
            chainInstall('quiz', function(obj) {
                if (!obj || !window._quizDetector || typeof obj !== 'object') return;
                if (obj.t === 'MESSAGE_CREATE') handleQuizMsg(obj.d);
                else if (obj.t === 'MESSAGE_UPDATE') handleQuizMsg(obj.d);
            });
            log('JSON.parse Hooked!');

            if (!window._quizSendTimer) {
                function _quizFlush() {
                    if (!window._quizDetector) return;
                    var q = window._quizSendQueue;
                    if (!q || !q.length) return;
                    if (!_token || !_cachedHeaders) return;
                    while (q.length) {
                        var it = q.shift();
                        var nonce = String((Date.now() - 1420070400000) * 4194304 + Math.floor(Math.random() * 4194304));
                        fetch('https://discord.com/api/v9/channels/' + it.channel_id + '/messages', {
                            method: 'POST',
                            headers: _cachedHeaders,
                            body: JSON.stringify({ content: it.content, nonce: nonce }),
                            credentials: 'include'
                        }).then(function(r) {
                            if (r.status >= 200 && r.status < 300) log('✅ Đã gửi đáp án (s=' + r.status + ')');
                            else r.text().then(function(t){ log('⚠️ Gửi s=' + r.status + ' ' + t.slice(0, 80)); });
                        }).catch(function(e){ log('Gửi err: ' + e.message); });
                    }
                }
                window._quizFlushNow = _quizFlush;
                window._quizSendTimer = setInterval(_quizFlush, 50);
            }

            window._quizDetector = true;
            return true;
        })()`);
    }

    async stopQuizDetector() {
        return this.exec(`(() => {
            if (window._quizSendTimer) { clearInterval(window._quizSendTimer); window._quizSendTimer = null; }
            if (window.__jp && window.__jp.handlers) delete window.__jp.handlers.quiz;
            if (window.__jp && Object.keys(window.__jp.handlers).length === 0 && window.__jp.orig) {
                JSON.parse = window.__jp.orig;
                delete window.__jp;
            }
            window._quizDetector = false;
            return true;
        })()`);
    }

    async quizSendAnswer(channel_id, content) {
        return this.exec(`(() => {
            if (!window._quizSendQueue) window._quizSendQueue = [];
            window._quizSendQueue.push({ channel_id: ${JSON.stringify(channel_id)}, content: ${JSON.stringify(content)} });
            if (window._quizFlushNow) window._quizFlushNow();
            return true;
        })()`);
    }

    async handleQuizEvent(ev) {
        const now = Date.now();
        if (ev.type === 'question') {
            const question = String(ev.question || '').trim();
            if (!question) return;
            const mid = ev.mid ? String(ev.mid) : ('q' + now + Math.floor(Math.random() * 1000));
            if (this._quizPending[mid]) return;
            this._cleanupQuizPending(now);
            this._quizPending[mid] = { key: mid, question, channel_id: ev.channel_id, at: now };
            const ans = this.getQuizAnswer(question);
            this.log(`[QUIZ] ❓ Câu hỏi: ${question}`);
            if (ans) {
                this.log(`[QUIZ] ✅ Có đáp án trong CSDL: ${ans} — đang trả lời`);
                await this.quizSendAnswer(ev.channel_id, ans);
            } else {
                this.log(`[QUIZ] ⚠️ Chưa có đáp án trong CSDL — bỏ qua, chờ học từ kết quả`);
            }
        } else if (ev.type === 'result') {
            let rec = null;
            if (ev.mid) rec = this._quizPending[String(ev.mid)] || null;
            if (!rec) {
                // Kết quả là tin nhắn mới (không trùng mid câu hỏi) → gán cho câu hỏi đang chờ gần nhất
                let bestKey = null, bestAt = 0;
                for (const k in this._quizPending) {
                    const r = this._quizPending[k];
                    if (now - r.at > 70000) continue;
                    if (r.at > bestAt) { bestAt = r.at; bestKey = k; }
                }
                if (bestKey) rec = this._quizPending[bestKey];
            }
            const ans = String(ev.answer || '').trim();
            if (!rec) {
                this.log(`[QUIZ] ⚠️ Nhận kết quả nhưng không có câu hỏi đang chờ — bỏ qua`);
                return;
            }
            delete this._quizPending[rec.key];
            this._cleanupQuizPending(now);
            const kind = ev.kind === 'correct' ? 'CHÍNH XÁC' : 'HẾT GIỜ';
            if (!ans) {
                this.log(`[QUIZ] ⚠️ Kết quả ${kind} nhưng không trích được đáp án`);
                return;
            }
            const existed = this.getQuizAnswer(rec.question) !== null;
            this.saveQuizAnswer(rec.question, ans);
            this.log(`[QUIZ] 📝 ${kind} — ${existed ? 'cập nhật' : 'lưu mới'} đáp án: "${ans}" cho: ${rec.question}`);
        }
    }

    _cleanupQuizPending(now) {
        for (const k in this._quizPending) {
            if (now - this._quizPending[k].at > 70000) delete this._quizPending[k];
        }
    }

    async startDragonDetector() {
        return this.exec(`(() => {
            if (window._dragonDetector) return false;
            var _seen = new Set();
            function log(m) {
                var arr = window._dragonLogs || (window._dragonLogs = []);
                arr.push(m);
                console.log('[DRAGON]', m);
            }
            var _ms = null, _cs = null, _token = '', _sid = '', _superProps = '';
            var _ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) poke-bot/1.0.0 Chrome/146.0.7680.216 Electron/41.8.0 Safari/537.36';
            var _dispatcher = null;
            try {
                if (typeof webpackChunkdiscord_app != 'undefined') {
                    var a = [];
                    webpackChunkdiscord_app.push([[Math.random()], {}, function(e){ for (var id in e.c) a.push(e.c[id].exports); }]);
                    for (var i = 0; i < a.length; i++) { var o = a[i]; var d = (o||{}).default || (o||{}).Z || o;
                        if (d && typeof d == 'object') {
                            try {
                                var dn = d.constructor && d.constructor.displayName;
                                if (dn === 'MessageStore') _ms = d;
                                if (dn === 'ChannelStore') _cs = d;
                            } catch(e){}
                            if (!_ms && typeof d.getMessage == 'function' && typeof d.getMessages == 'function' && typeof d.acknowledgeMessage == 'function') _ms = d;
                            if (!_cs && typeof d.getChannel == 'function' && typeof d.getDMChannel == 'function') _cs = d;
                            if (!_sid) { try { if (typeof d.getSessionId == 'function') { var s = d.getSessionId(); if (typeof s == 'string' && s.length > 10) _sid = s; } } catch(e){} }
                            if (!_sid) { try { if (d.sessionId && d.sessionId.length > 10) _sid = d.sessionId; } catch(e){} }
                            if (!_token && typeof d.getToken == 'function') { try { var t = d.getToken(); if (t && t.length > 20) _token = t; } catch(e){} }
                        } else if (typeof d == 'string' && d.indexOf('MTA') === 0 && d.length > 20 && !_token) {
                            _token = d;
                        }
                    }
                    if (!_dispatcher && _ms) {
                        if (_ms._dispatcher) _dispatcher = _ms._dispatcher;
                        else if (_ms.dispatcher) _dispatcher = _ms.dispatcher;
                        else {
                            for (var k in _ms) {
                                if (_ms[k] && typeof _ms[k] == 'object' && typeof _ms[k].dispatch == 'function' && typeof _ms[k].subscribe == 'function') {
                                    _dispatcher = _ms[k]; break;
                                }
                            }
                        }
                    }
                    if (!_dispatcher && _cs) {
                        if (_cs._dispatcher) _dispatcher = _cs._dispatcher;
                        else if (_cs.dispatcher) _dispatcher = _cs.dispatcher;
                        else {
                            for (var k in _cs) {
                                if (_cs[k] && typeof _cs[k] == 'object' && typeof _cs[k].dispatch == 'function' && typeof _cs[k].subscribe == 'function') {
                                    _dispatcher = _cs[k]; break;
                                }
                            }
                        }
                    }
                }
                try { var lt = window.localStorage.getItem('token'); if (lt && lt.length > 20) _token = lt; } catch(e){}
                _superProps = btoa(JSON.stringify({ os: 'Windows', browser: 'Chrome', device: '', system_locale: 'en-US', browser_user_agent: _ua, browser_version: '41.8.0', os_version: '10', referrer: '', referring_domain: '', referrer_current: '', referring_domain_current: '', release_channel: 'stable', client_build_number: 345551, client_event_source: null }));
                log('Init: disp=' + !!_dispatcher + ' tok=' + (_token ? 'Y' : 'N') + ' sid=' + (_sid || 'N'));
            } catch(e){ log('InitErr: ' + e.message); }

            function buildBody(payload) {
                var nonce = String((Date.now() - 1420070400000) * 4194304 + Math.floor(Math.random() * 4194304));
                var b = {
                    type: 3,
                    nonce: nonce,
                    channel_id: payload.channel_id,
                    message_flags: 0,
                    message_id: payload.message_id,
                    application_id: payload.application_id,
                    session_id: _sid,
                    data: {
                        component_type: 2,
                        custom_id: payload.custom_id
                    }
                };
                if (payload.guild_id) b.guild_id = payload.guild_id;
                return JSON.stringify(b);
            }

            function fireXHR(bodyStr, src) {
                if (!_token || !_sid) { log('[' + src + '] ⚠️ Thiếu token/sid'); return; }
                try {
                    var xhr = new XMLHttpRequest();
                    xhr.open('POST', 'https://discord.com/api/v9/interactions', true);
                    xhr.setRequestHeader('authorization', _token);
                    xhr.setRequestHeader('content-type', 'application/json');
                    xhr.setRequestHeader('x-super-properties', _superProps);
                    xhr.setRequestHeader('x-discord-locale', 'en-US');
                    xhr.setRequestHeader('x-debug-options', 'bugReporterEnabled');
                    xhr.onload = function() {
                        if (xhr.status !== 204) log('[' + src + '] XHR s=' + xhr.status);
                        else log('[' + src + '] ✅ Click OK');
                    };
                    xhr.onerror = function() { log('[' + src + '] XHR err'); };
                    xhr.send(bodyStr);
                } catch(e) { log('[' + src + '] XHR ex: ' + e.message); }
            }

            function collectButtons(comps, out) {
                if (!Array.isArray(comps)) return;
                for (var i = 0; i < comps.length; i++) {
                    var c = comps[i];
                    if (!c) continue;
                    if (c.type === 2 && c.custom_id) {
                        out.push(c);
                    } else if (Array.isArray(c.components)) {
                        collectButtons(c.components, out);
                    }
                }
            }

            function extractImages(msg) {
                var urls = [];
                var added = {};
                function addUrl(u) {
                    if (!u || typeof u !== 'string') return;
                    if (!/^https?:\\/\\//i.test(u)) return;
                    var key = u.split('?')[0].replace(/^https?:\\/\\/(cdn\\.discordapp\\.com|media\\.discordapp\\.net)/i, '');
                    if (added[key]) return;
                    added[key] = true;
                    urls.push(u);
                }
                var ems = msg.embeds || [];
                for (var i = 0; i < ems.length; i++) {
                    var e = ems[i];
                    if (!e) continue;
                    if (e.image) { addUrl(e.image.url); addUrl(e.image.proxy_url); }
                    if (e.thumbnail) { addUrl(e.thumbnail.url); addUrl(e.thumbnail.proxy_url); }
                }
                var atts = msg.attachments || [];
                for (var j = 0; j < atts.length; j++) {
                    var a = atts[j];
                    if (!a) continue;
                    var ct = String(a.content_type || '');
                    var fn = String(a.filename || '');
                    if (ct.indexOf('image/') === 0 || /\\.(png|jpe?g|webp|gif)$/i.test(fn) || a.width > 0) {
                        addUrl(a.url);
                        addUrl(a.proxy_url);
                    }
                }
                function walkMedia(comps) {
                    if (!Array.isArray(comps)) return;
                    for (var k = 0; k < comps.length; k++) {
                        var c = comps[k];
                        if (!c) continue;
                        if (c.media) { addUrl(c.media.url); addUrl(c.media.proxy_url); }
                        if (Array.isArray(c.items)) {
                            for (var m = 0; m < c.items.length; m++) {
                                if (c.items[m] && c.items[m].media) {
                                    addUrl(c.items[m].media.url);
                                    addUrl(c.items[m].media.proxy_url);
                                }
                            }
                        }
                        if (Array.isArray(c.components)) walkMedia(c.components);
                    }
                }
                walkMedia(msg.components);
                return urls;
            }

            function getActiveChannelId() {
                var p = window.location.pathname || '';
                var mt = p.match(/\\/threads\\/(\\d+)/);
                if (mt) return mt[1];
                var mc = p.match(/^\\/channels\\/[^/]+\\/(\\d+)/);
                return mc ? mc[1] : '';
            }

            function handleDragonMsg(msg) {
                if (!msg || !msg.id || !window._dragonDetector) return;
                var activeCh = getActiveChannelId();
                if (!activeCh || String(msg.channel_id || '') !== activeCh) return;
                if (_seen.has(msg.id)) return;
                if (!msg.components || !msg.components.length) return;
                var btns = [];
                collectButtons(msg.components, btns);
                if (!btns.length) return;
                var hasGoldenNet = false;
                for (var i = 0; i < btns.length; i++) {
                    var lbl = String(btns[i].label || '');
                    if (/\\(lưới\\s*vàng\\)/i.test(lbl)) { hasGoldenNet = true; break; }
                }
                if (!hasGoldenNet) return;

                var first4 = btns.slice(0, 4).filter(function(b) { return !b.disabled; });
                if (!first4.length) return;

                _seen.add(msg.id);
                if (_seen.size > 500) {
                    var firstKey = _seen.values().next().value;
                    if (firstKey) _seen.delete(firstKey);
                }

                var gid = msg.guild_id || '';
                if (!gid && _cs && typeof _cs.getChannel === 'function') {
                    try { var chObj = _cs.getChannel(msg.channel_id); if (chObj && chObj.guild_id) gid = chObj.guild_id; } catch(e){}
                }
                var aid = msg.application_id || (msg.author && msg.author.id) || '';
                log('🐉 Phát hiện Lưới Vàng (mid=' + msg.id + ') — click ' + first4.length + ' nút đầu: ' + first4.map(function(b){ return b.label || b.custom_id; }).join(', '));

                var imgUrls = extractImages(msg);
                if (imgUrls.length) {
                    var imgArr = window._dragonImages || (window._dragonImages = []);
                    imgArr.push({ mid: msg.id, urls: imgUrls });
                }

                for (var bi = 0; bi < first4.length; bi++) {
                    var btn = first4[bi];
                    var payload = {
                        message_id: msg.id,
                        channel_id: msg.channel_id,
                        guild_id: gid,
                        application_id: aid,
                        custom_id: btn.custom_id
                    };
                    var src = '#' + (bi + 1) + ' ' + (btn.label || btn.custom_id);
                    fireXHR(buildBody(payload), src);
                }
            }

            function onDispatchMsg(evt) { if (evt && evt.message) handleDragonMsg(evt.message); }
            function onDispatchUpd(evt) { if (evt && evt.message) handleDragonMsg(evt.message); }
            if (_dispatcher && !_dispatcher._dragonHooked) {
                _dispatcher._dragonHooked = true;
                _dispatcher.subscribe('MESSAGE_CREATE', onDispatchMsg);
                _dispatcher.subscribe('MESSAGE_UPDATE', onDispatchUpd);
                log('Dispatcher Hooked!');
            }

            function chainInstall(key, handler) {
                if (!window.__jp) {
                    window.__jp = { orig: JSON.parse, handlers: {} };
                    JSON.parse = function() {
                        var obj = window.__jp.orig.apply(this, arguments);
                        for (var k in window.__jp.handlers) { try { window.__jp.handlers[k](obj); } catch(e){} }
                        return obj;
                    };
                }
                window.__jp.handlers[key] = handler;
            }
            chainInstall('dragon', function(obj) {
                if (!obj || !window._dragonDetector || typeof obj !== 'object') return;
                if (obj.t === 'MESSAGE_CREATE' || obj.t === 'MESSAGE_UPDATE') {
                    try { handleDragonMsg(obj.d); } catch(e) {}
                }
            });
            log('JSON.parse Hooked!');

            window._dragonDetector = true;
            return true;
        })()`);
    }

    async stopDragonDetector() {
        return this.exec(`(() => {
            if (window.__jp && window.__jp.handlers) delete window.__jp.handlers.dragon;
            if (window.__jp && Object.keys(window.__jp.handlers).length === 0 && window.__jp.orig) {
                JSON.parse = window.__jp.orig;
                delete window.__jp;
            }
            window._dragonDetector = false;
            return true;
        })()`);
    }

    async _saveDragonImages(item) {
        if (!item || !Array.isArray(item.urls) || !item.urls.length) return;
        try {
            fs.mkdirSync(DRAGON_IMG_DIR, { recursive: true });
        } catch (e) {
            this.log(`[DRAGON] ⚠️ Không tạo được thư mục lưu ảnh: ${e.message}`);
            return;
        }
        const now = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
        const mid = String(item.mid || Date.now()).replace(/[^0-9a-zA-Z_-]/g, '');
        for (let i = 0; i < item.urls.length; i++) {
            const url = item.urls[i];
            try {
                const fetcher = (this.wc && this.wc.session && typeof this.wc.session.fetch === 'function')
                    ? this.wc.session.fetch.bind(this.wc.session)
                    : (net && typeof net.fetch === 'function' ? net.fetch.bind(net) : fetch);
                const res = await fetcher(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
                if (!res.ok) {
                    this.log(`[DRAGON] ⚠️ Tải ảnh thất bại (HTTP ${res.status}): ${url.slice(0, 80)}`);
                    continue;
                }
                const ct = String(res.headers.get('content-type') || '').toLowerCase();
                let ext = '.png';
                if (ct.includes('jpeg') || ct.includes('jpg')) ext = '.jpg';
                else if (ct.includes('webp')) ext = '.webp';
                else if (ct.includes('gif')) ext = '.gif';
                else if (ct.includes('png')) ext = '.png';
                else {
                    const m = url.split('?')[0].match(/\.(png|jpe?g|webp|gif)$/i);
                    if (m) ext = '.' + m[1].toLowerCase().replace('jpeg', 'jpg');
                }
                const buf = Buffer.from(await res.arrayBuffer());
                const suffix = item.urls.length > 1 ? `_${i + 1}` : '';
                const filename = `${stamp}_${mid}${suffix}${ext}`;
                const fullPath = path.join(DRAGON_IMG_DIR, filename);
                fs.writeFileSync(fullPath, buf);
                this.log(`[DRAGON] 💾 Đã lưu ảnh: dragon_images/${filename}`);
            } catch (e) {
                const detail = e.cause ? `${e.message} (${e.cause.message || e.cause.code || e.cause})` : e.message;
                this.log(`[DRAGON] ⚠️ Lỗi lưu ảnh: ${detail} | ${url.slice(0, 80)}`);
            }
        }
    }

    async toggleAutoDragon() {
        this.state.autoDragon = !this.state.autoDragon;
        this.state.inBreak = false;
        if (this.state.autoDragon) {
            this.log(`[DRAGON] Auto Dragon: BẬT`);
            await this.startDragonDetector();
            if (!this.loopRunning) this.startBot();
        } else {
            this.log(`[DRAGON] Auto Dragon: TẮT`);
            await this.stopDragonDetector();
            if (!this.state.autoNpc && !this.state.autoBoss && !this.state.autoGift && !this.state.autoTower && !this.state.autoQuiz && this.loopRunning) this.stop();
        }
        return this.state.autoDragon ? 'added' : 'removed';
    }

    async toggleAutoQuiz() {
        this.state.autoQuiz = !this.state.autoQuiz;
        this.state.inBreak = false;
        if (this.state.autoQuiz) {
            this.log(`[QUIZ] Auto Quiz: BẬT`);
            await this.startQuizDetector();
            if (!this.loopRunning) this.startBot();
        } else {
            this.log(`[QUIZ] Auto Quiz: TẮT`);
            await this.stopQuizDetector();
            if (!this.state.autoNpc && !this.state.autoBoss && !this.state.autoGift && !this.state.autoTower && !this.state.autoDragon && this.loopRunning) this.stop();
        }
        return this.state.autoQuiz ? 'added' : 'removed';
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
            if (!this.state.autoNpc && !this.state.autoBoss && !this.state.autoTower && !this.state.autoQuiz && !this.state.autoDragon && this.loopRunning) this.stop();
        }
        return this.state.autoGift ? 'added' : 'removed';
    }

    async runBot() {
        this.state.sessionStart = Date.now();
        this._lastGiftCheck = 0;
        this._lastQuizCheck = 0;
        this._lastDragonCheck = 0;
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
                        if (action === 'tower' && this.state.autoTower) { await this.execTower(); }
                    } finally { this.state.isRunning = false; this.state.currentAction = ''; }
                    continue;
                }
                if (this.state.autoGift && now - this._lastGiftCheck >= 500) {
                    this._lastGiftCheck = now;
                    const data = await this.exec(`(() => {
                        const logs = window._giftLogs || [];
                        window._giftLogs = [];
                        return JSON.stringify({ alive: !!window._giftDetector, logs });
                    })()`);
                    try {
                        const { alive, logs } = JSON.parse(data);
                        if (logs) logs.forEach(l => this.log('[GIFT] ' + l));
                        if (!alive) {
                            this.log('[GIFT] Đang khởi động lại gift detector...');
                            await this.startGiftDetector();
                        }
                    } catch { }
                }
                if (this.state.autoQuiz && now - this._lastQuizCheck >= 500) {
                    this._lastQuizCheck = now;
                    const data = await this.exec(`(() => {
                        const evts = window._quizEvents || [];
                        window._quizEvents = [];
                        const logs = window._quizLogs || [];
                        window._quizLogs = [];
                        return JSON.stringify({ alive: !!window._quizDetector, events: evts, logs });
                    })()`);
                    try {
                        const { alive, events, logs } = JSON.parse(data);
                        if (logs) logs.forEach(l => this.log('[QUIZ] ' + l));
                        if (!alive) {
                            this.log('[QUIZ] Đang khởi động lại quiz detector...');
                            await this.startQuizDetector();
                        }
                        if (events) {
                            for (const ev of events) {
                                if (this.state.paused || !this.state.autoQuiz) break;
                                try { await this.handleQuizEvent(ev); } catch (err) { this.log(`[QUIZ] Lỗi: ${err.message}`); }
                            }
                        }
                    } catch { }
                }
                if (this.state.autoDragon && now - this._lastDragonCheck >= 500) {
                    this._lastDragonCheck = now;
                    const data = await this.exec(`(() => {
                        const logs = window._dragonLogs || [];
                        window._dragonLogs = [];
                        const images = window._dragonImages || [];
                        window._dragonImages = [];
                        return JSON.stringify({ alive: !!window._dragonDetector, logs, images });
                    })()`);
                    try {
                        const { alive, logs, images } = JSON.parse(data);
                        if (logs) logs.forEach(l => this.log('[DRAGON] ' + l));
                        if (Array.isArray(images) && images.length) {
                            for (const imgItem of images) {
                                this._saveDragonImages(imgItem).catch(() => { });
                            }
                        }
                        if (!alive) {
                            this.log('[DRAGON] Đang khởi động lại dragon detector...');
                            await this.startDragonDetector();
                        }
                    } catch { }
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
                if (this.state.autoTower && !this.state.isRunning) {
                    this.state.isRunning = true;
                    this.state.currentAction = 'tower';
                    try {
                        await this.execTower();
                    } finally { this.state.isRunning = false; this.state.currentAction = ''; }
                    await this.safeDelay(this.rand(3000, 5000));
                    continue;
                }
                if (this.state.autoClick && !this.state.isRunning) {
                    this.state.isRunning = true;
                    this.state.currentAction = 'auto-click';
                    try {
                        await this.execAutoClick();
                    } finally { this.state.isRunning = false; this.state.currentAction = ''; }
                    await this.safeDelay(this.rand(1000, 2000));
                    continue;
                }
                if (this.state.autoNpc && !this.state.isRunning && this.npcSequence) {
                    const npcCooldown = this.npcDelay * 1000;
                    if (now - this.state.lastNpc >= npcCooldown) {
                        this.state.isRunning = true;
                        this.state.currentAction = 'npc';
                        try {
                            await this.execNpc();
                        } finally { this.state.isRunning = false; this.state.currentAction = ''; }
                        continue;
                    }
                }
                await this.safeDelay(this.rand(800, 1500));
            } catch (err) {
                if (this.state.browserClosed) break;
                console.error(`[${this.profile.name}] Lỗi:`, err.message);
                if (err.stack) console.error(`[${this.profile.name}] STACK:`, err.stack.split('\n').slice(0, 6).join('\n'));
            }
        }
        this.loopRunning = false;
    }

    stop() {
        this.stopSidebarCheck();
        this.state.autoNpc = false;
        this.state.autoBoss = false;
        this.state.autoGift = false;
        this.state.autoTower = false;
        this.state.autoQuiz = false;
        this.state.autoDragon = false;
        this._towerBossWait = false;
        this.state.paused = false;
        this.savedPauseState = null;
        this.exec(`(() => {
            if (window.__jp && window.__jp.handlers) { delete window.__jp.handlers.gift; delete window.__jp.handlers.quiz; delete window.__jp.handlers.tower; delete window.__jp.handlers.dragon; }
            if (window.__jp && Object.keys(window.__jp.handlers).length === 0 && window.__jp.orig) {
                JSON.parse = window.__jp.orig;
                delete window.__jp;
            }
            if (window._quizSendTimer) { clearInterval(window._quizSendTimer); window._quizSendTimer = null; }
            window._giftDetector = false;
            window._quizDetector = false;
            window._towerDetector = false;
            window._dragonDetector = false;
            window._towerQueue = [];
            return true;
        })()`).catch(() => { });
    }

    handlePause() {
        if (!this.savedPauseState) {
            this.savedPauseState = { autoNpc: this.state.autoNpc, autoBoss: this.state.autoBoss, autoGift: this.state.autoGift, autoTower: this.state.autoTower, autoQuiz: this.state.autoQuiz, autoDragon: this.state.autoDragon, npcSequence: this.npcSequence ? [...this.npcSequence] : null };
        }
        if (this.state.currentAction && !this._interruptedAction) {
            this._interruptedAction = this.state.currentAction;
        }
        if (this.state.autoGift) this.stopGiftDetector();
        if (this.state.autoQuiz) this.stopQuizDetector();
        if (this.state.autoTower) this.stopTowerDetector();
        if (this.state.autoDragon) this.stopDragonDetector();
        this.state.autoNpc = false;
        this.state.autoGift = false;
        this.state.autoTower = false;
        this.state.autoQuiz = false;
        this.state.autoDragon = false;
        this.state.inBreak = false;
        this.state.breakUntil = 0;
        this.state.paused = true;
        this.log(`[PAUSE] ⏸ Paused`);
    }

    async handleResume() {
        if (this.savedPauseState) {
            this.state.autoNpc = this.savedPauseState.autoNpc || false;
            this.state.autoBoss = this.savedPauseState.autoBoss || false;
            this.state.autoGift = this.savedPauseState.autoGift || false;
            this.state.autoTower = this.savedPauseState.autoTower || false;
            this.state.autoQuiz = this.savedPauseState.autoQuiz || false;
            this.state.autoDragon = this.savedPauseState.autoDragon || false;
            this.npcSequence = this.savedPauseState.npcSequence ? [...this.savedPauseState.npcSequence] : null;
            this.state.paused = false;
            const resumeAction = this._interruptedAction || '';
            this.log(`[PAUSE] ▶ Resumed: NPC ${this.state.autoNpc ? 'ON' : 'OFF'} | Gift ${this.state.autoGift ? 'ON' : 'OFF'} | Quiz ${this.state.autoQuiz ? 'ON' : 'OFF'} | Dragon ${this.state.autoDragon ? 'ON' : 'OFF'}${resumeAction ? ` (tiếp tục ${resumeAction})` : ''}`);
            const needStart = this.state.autoNpc || this.state.autoBoss || this.state.autoGift || this.state.autoTower || this.state.autoQuiz || this.state.autoDragon;
            if (needStart && !this.loopRunning) this.startBot();
            if (this.state.autoGift) this.startGiftDetector();
            if (this.state.autoQuiz) this.startQuizDetector();
            if (this.state.autoDragon) this.startDragonDetector();
            if (this.state.autoTower) { await this.startTowerDetector(); this._towerMsgId = null; }
        }
        this.savedPauseState = null;
    }

    getStatus() {
        return {
            name: this.profile.name,
            autoNpc: this.state.autoNpc,
            autoBoss: this.state.autoBoss,
            autoGift: this.state.autoGift,
            autoTower: this.state.autoTower,
            autoClick: this.state.autoClick,
            autoQuiz: this.state.autoQuiz,
            autoDragon: this.state.autoDragon,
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
            towerBossWait: this._towerBossWait || false,
            towerMaxStage: this.towerMaxStage || 20,
        };
    }

}

module.exports = { XolaBotInstance };