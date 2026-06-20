let profiles = [];
let allLogs = [];
let logUserScrolled = false;

function gridForCount(n) {
    if (n <= 0) return { cols: 1, rows: 1 };
    const cols = Math.min(n, 4);
    const rows = Math.ceil(n / cols);
    return { cols, rows };
}

function updateGrid() {
    const content = document.getElementById('content');
    const n = content.querySelectorAll('webview').length;
    const { cols, rows } = gridForCount(n || 1);
    content.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    content.style.gridTemplateRows = `repeat(${rows}, 1fr)`;
}

async function init() {
    try {
        profiles = await window.api.getProfiles();
        buildProfileCards();
        updateGrid();
        setInterval(pollStatus, 1000);
        setInterval(pollLogs, 1000);
        pollStatus();
        pollLogs();

        const area = document.getElementById('log-area');
        if (area) {
            area.addEventListener('scroll', () => {
                const atBottom = area.scrollTop + area.clientHeight >= area.scrollHeight - 40;
                logUserScrolled = !atBottom;
            });
        }

        window.api.onCaptchaAlert((idx) => {
            const wv = document.getElementById(`wv-${idx}`);
            if (!wv) return;
            wv.classList.add('captcha-alert');
            setTimeout(() => wv.classList.remove('captcha-alert'), 12000);
        });
    } catch (err) {
        console.error('[RENDERER] init ERROR:', err);
    }
}

function buildProfileCards() {
    const row = document.getElementById('profiles-row');
    row.innerHTML = '';
    for (let i = 0; i < profiles.length; i++) {
        const p = profiles[i];
        const card = document.createElement('div');
        card.className = 'profile-card';
        card.id = `card-${i}`;
        card.innerHTML = `
            <div class="p-top">
                <span class="status-dot idle" id="dot-${i}"></span>
                <span class="p-name">${p.name}</span>
                <span class="p-info" id="stats-${i}">OFF</span>
            </div>
            <div class="p-btns">
                <div class="p-btns-row">
                    <button id="start-${i}" onclick="startProfile(${i})" title="Mở cửa sổ Discord">▶ Start</button>
                    <button id="stop-${i}" onclick="stopBot(${i})" title="Dừng bot" disabled>⏹ Stop</button>
                    <button id="restart-${i}" onclick="restartBot(${i})" title="Khởi động lại" disabled>🔄 Restart</button>
                    <button id="resume-${i}" onclick="resumeBreak(${i})" title="Thoát break sớm" disabled>☕ Resume</button>
                </div>
                <div class="p-btns-row">
                    <button id="spawn-${i}" onclick="toggleSpawn(${i})" title="Bật/tắt tự động Spawn" disabled>🌿 Spawn</button>
                    <button id="fish-${i}" onclick="toggleFish(${i})" title="Bật/tắt tự động Fish" disabled>🎣 Fish</button>
                </div>
                <div class="p-btns-row">
                    <button id="quest-${i}" onclick="sendQuest(${i})" title="Gửi lệnh ;quest" disabled>📋 Quest</button>
                    <button id="shop-${i}" onclick="sendShop(${i})" title="Gửi lệnh ;shop" disabled>🛒 Shop</button>
                    <button id="checklist-${i}" onclick="sendChecklist(${i})" title="Gửi lệnh ;checklist" disabled>✅ Checklist</button>
                    <button id="bag-${i}" onclick="sendBag(${i})" title="Gửi lệnh ;bag" disabled>🎒 Bag</button>
                    <button id="swap-${i}" onclick="sendSwap(${i})" title="Gửi lệnh ;swap" disabled>🔄 Swap</button>
                    <button id="box-${i}" onclick="sendBox(${i})" title="Gửi lệnh ;box" disabled>📦 Box</button>
                </div>
                <div class="p-btns-row">
                    <button id="daily-${i}" onclick="sendDaily(${i})" title="Gửi lệnh ;daily" disabled>📅 Daily</button>
                    <button id="hunt-${i}" onclick="sendHunt(${i})" title="Gửi lệnh ;hunt" disabled>🔫 Hunt</button>
                    <button id="egghold-${i}" onclick="sendEggHold(${i})" title="Gửi lệnh ;egg hold" disabled>🥚 Hold</button>
                    <button id="egghatch-${i}" onclick="sendEggHatch(${i})" title="Gửi lệnh ;egg hatch" disabled>🐣 Hatch</button>
                    <button id="grazzall-${i}" onclick="sendGrazzAll(${i})" title="Gửi lệnh ;grazz all" disabled>🍇 Grazz</button>
                    <button id="repelall-${i}" onclick="sendRepelAll(${i})" title="Gửi lệnh ;repel all" disabled>🧴 Repel</button>
                </div>
                <div class="p-btns-row" style="gap:2px">
                    <div style="display:flex;flex:1;gap:1px;align-items:stretch">
                        <input id="shopqty1-${i}" type="number" value="100" min="1" style="width:42px;flex-shrink:0;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;text-align:center;font-size:10px;border-radius:3px;outline:none;padding:1px">
                        <button id="shop1-${i}" onclick="sendShopBuy(${i},1)" title=";shop buy 1 sl" disabled style="flex:1;padding:2px 2px">Poké</button>
                    </div>
                    <div style="display:flex;flex:1;gap:1px;align-items:stretch">
                        <input id="shopqty2-${i}" type="number" value="50" min="1" style="width:42px;flex-shrink:0;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;text-align:center;font-size:10px;border-radius:3px;outline:none;padding:1px">
                        <button id="shop2-${i}" onclick="sendShopBuy(${i},2)" title=";shop buy 2 sl" disabled style="flex:1;padding:2px 2px">Great</button>
                    </div>
                    <div style="display:flex;flex:1;gap:1px;align-items:stretch">
                        <input id="shopqty3-${i}" type="number" value="10" min="1" style="width:42px;flex-shrink:0;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;text-align:center;font-size:10px;border-radius:3px;outline:none;padding:1px">
                        <button id="shop3-${i}" onclick="sendShopBuy(${i},3)" title=";shop buy 3 sl" disabled style="flex:1;padding:2px 2px">Ultra</button>
                    </div>
                    <div style="display:flex;flex:1;gap:1px;align-items:stretch">
                        <input id="shopqty4-${i}" type="number" value="1" min="1" style="width:42px;flex-shrink:0;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;text-align:center;font-size:10px;border-radius:3px;outline:none;padding:1px">
                        <button id="shop4-${i}" onclick="sendShopBuy(${i},4)" title=";shop buy 4 sl" disabled style="flex:1;padding:2px 2px">Master</button>
                    </div>
                </div>
                <div class="p-btns-row">
                    <button id="sidebar-${i}" onclick="injectSidebar(${i})" title="Thu gọn/mở sidebar Discord" disabled>⋮ Sidebar</button>
                    <button onclick="editProfile(${i})" style="background:#1a5a2e;border-color:#2a7a3e" title="Sửa">✎</button>
                    <button onclick="deleteProfile(${i})" style="background:#5a1a1a;border-color:#7a2a2a" title="Xoá">✕</button>
                </div>
            </div>
        `;
        row.appendChild(card);
    }
}

function createWebview(idx) {
    const wv = document.createElement('webview');
    wv.id = `wv-${idx}`;
    wv.setAttribute('partition', `persist:${profiles[idx].name}`);
    wv.setAttribute('src', 'https://discord.com/app');
    let registered = false;
    wv.addEventListener('dom-ready', () => {
        wv.focus();
        if (registered) return;
        registered = true;
        const wcId = wv.getWebContentsId();
        console.log(`[RENDERER] webview ${idx} dom-ready, wcId=${wcId}, calling registerWebview...`);
        window.api.registerWebview(idx, wcId).then(() => {
            console.log(`[RENDERER] registerWebview(${idx}) done`);
        }).catch(err => {
            console.error(`[RENDERER] registerWebview(${idx}) ERROR:`, err);
        });
    });
    const content = document.getElementById('content');
    const existing = content.querySelectorAll('webview');
    let inserted = false;
    for (const w of existing) {
        const wIdx = parseInt(w.id.replace('wv-', ''), 10);
        if (wIdx > idx) {
            content.insertBefore(wv, w);
            inserted = true;
            break;
        }
    }
    if (!inserted) content.appendChild(wv);
    setTimeout(() => wv.focus(), 1500);
    console.log(`[RENDERER] createWebview(${idx}) done`);
    updateGrid();
}

function removeWebview(idx) {
    const wv = document.getElementById(`wv-${idx}`);
    if (wv) wv.remove();
    updateGrid();
}

async function startProfile(idx) {
    if (document.getElementById(`wv-${idx}`)) return;
    window.api.logMessage(profiles[idx].name, 'Registering');
    createWebview(idx);
}

async function toggleSpawn(idx) {
    await window.api.botToggleSpawn(idx);
    pollStatus();
}

async function toggleFish(idx) {
    await window.api.botToggleFish(idx);
    pollStatus();
}

async function resumeBreak(idx) {
    await window.api.botResumeBreak(idx);
}

async function stopBot(idx) {
    await window.api.unregisterWebview(idx);
    removeWebview(idx);
    pollStatus();
}

async function restartBot(idx) {
    await window.api.unregisterWebview(idx);
    removeWebview(idx);
    setTimeout(() => createWebview(idx), 500);
}

function cmdBtnId(idx, cmd) {
    return `${cmd.replace(';', '').replace(/\s+/g, '')}-${idx}`;
}

function setCmdPending(idx, cmd) {
    const btn = document.getElementById(cmdBtnId(idx, cmd));
    if (btn) { btn.style.background = '#1a5a2e'; btn.style.borderColor = '#2a7a3e'; }
}

function setCmdNormal(idx, cmd) {
    const btn = document.getElementById(cmdBtnId(idx, cmd));
    if (btn) { btn.style.background = '#0f3460'; btn.style.borderColor = '#1a1a4e'; }
}

async function toggleCmd(idx, cmd) {
    const result = await window.api.botCommand(idx, cmd);
    if (result === 'added') setCmdPending(idx, cmd);
    else if (result === 'removed') setCmdNormal(idx, cmd);
}

async function sendQuest(idx) { toggleCmd(idx, ';quest'); }
async function sendShop(idx) { toggleCmd(idx, ';shop'); }
async function sendChecklist(idx) { toggleCmd(idx, ';checklist'); }
async function sendDaily(idx) { toggleCmd(idx, ';daily'); }
async function sendHunt(idx) { toggleCmd(idx, ';hunt'); }
async function sendSwap(idx) { toggleCmd(idx, ';swap'); }
async function sendEggHold(idx) { toggleCmd(idx, ';egg hold'); }
async function sendEggHatch(idx) { toggleCmd(idx, ';egg hatch'); }
async function sendBag(idx) { toggleCmd(idx, ';bag'); }
async function sendBox(idx) { toggleCmd(idx, ';box'); }
async function sendGrazzAll(idx) { toggleCmd(idx, ';grazz all'); }
async function sendRepelAll(idx) { toggleCmd(idx, ';repel all'); }

async function sendShopBuy(idx, ballId) {
    const input = document.getElementById(`shopqty${ballId}-${idx}`);
    const qty = input ? parseInt(input.value) || 1 : 1;
    const result = await window.api.botToggleShopBuy(idx, ballId, qty);
    const btn = document.getElementById(`shop${ballId}-${idx}`);
    if (result === 'added' && btn) { btn.style.background = '#1a5a2e'; btn.style.borderColor = '#2a7a3e'; }
    else if (result === 'removed' && btn) { btn.style.background = '#0f3460'; btn.style.borderColor = '#1a1a4e'; }
}

async function injectSidebar(idx) {
    await window.api.injectSidebar(idx);
}

async function allToggleSidebar() {
    profiles.forEach((_, i) => window.api.injectSidebar(i));
}

async function pollStatus() {
    const statuses = await window.api.botStatus();
    if (!statuses) return;
    let totalSpawn = 0, totalFish = 0, totalCaught = 0, running = 0, totalOn = 0;
    for (let i = 0; i < statuses.length; i++) {
        const s = statuses[i];
        const dot = document.getElementById(`dot-${i}`);
        const startBtn = document.getElementById(`start-${i}`);
        const stopBtn = document.getElementById(`stop-${i}`);
        const spawnBtn = document.getElementById(`spawn-${i}`);
        const fishBtn = document.getElementById(`fish-${i}`);
        const resumeBtn = document.getElementById(`resume-${i}`);
        const restartBtn = document.getElementById(`restart-${i}`);
        const questBtn = document.getElementById(`quest-${i}`);
        const shopBtn = document.getElementById(`shop-${i}`);
        const checklistBtn = document.getElementById(`checklist-${i}`);
        const dailyBtn = document.getElementById(`daily-${i}`);
        const huntBtn = document.getElementById(`hunt-${i}`);
        const swapBtn = document.getElementById(`swap-${i}`);
        const bagBtn = document.getElementById(`bag-${i}`);
        const boxBtn = document.getElementById(`box-${i}`);
        const shop1Btn = document.getElementById(`shop1-${i}`);
        const shop2Btn = document.getElementById(`shop2-${i}`);
        const shop3Btn = document.getElementById(`shop3-${i}`);
        const shop4Btn = document.getElementById(`shop4-${i}`);
        const eggholdBtn = document.getElementById(`egghold-${i}`);
        const egghatchBtn = document.getElementById(`egghatch-${i}`);
        const grazzallBtn = document.getElementById(`grazzall-${i}`);
        const repelallBtn = document.getElementById(`repelall-${i}`);
        const sidebarBtn = document.getElementById(`sidebar-${i}`);
        const statsEl = document.getElementById(`stats-${i}`);
        if (!dot) continue;

        if (!s.hasView) {
            if (dot) dot.className = 'status-dot idle';
            if (startBtn) startBtn.disabled = false;
            if (spawnBtn) { spawnBtn.disabled = true; spawnBtn.style.background = '#0f3460'; spawnBtn.style.borderColor = '#1a1a4e'; }
            if (fishBtn) { fishBtn.disabled = true; fishBtn.style.background = '#0f3460'; fishBtn.style.borderColor = '#1a1a4e'; }
            if (resumeBtn) resumeBtn.disabled = true;
            if (stopBtn) stopBtn.disabled = true;
            if (restartBtn) restartBtn.disabled = true;
            if (questBtn) questBtn.disabled = true;
            if (shopBtn) shopBtn.disabled = true;
            if (checklistBtn) checklistBtn.disabled = true;
            if (dailyBtn) dailyBtn.disabled = true;
            if (huntBtn) huntBtn.disabled = true;
            if (swapBtn) swapBtn.disabled = true;
            if (bagBtn) bagBtn.disabled = true;
            if (boxBtn) boxBtn.disabled = true;
            if (shop1Btn) shop1Btn.disabled = true;
            if (shop2Btn) shop2Btn.disabled = true;
            if (shop3Btn) shop3Btn.disabled = true;
            if (shop4Btn) shop4Btn.disabled = true;
            if (eggholdBtn) eggholdBtn.disabled = true;
            if (egghatchBtn) egghatchBtn.disabled = true;
            if (grazzallBtn) grazzallBtn.disabled = true;
            if (repelallBtn) repelallBtn.disabled = true;
            if (sidebarBtn) sidebarBtn.disabled = true;
            if (statsEl) statsEl.textContent = 'OFF';
            continue;
        }

        if (startBtn) startBtn.disabled = true;
        if (spawnBtn) spawnBtn.disabled = false;
        if (fishBtn) fishBtn.disabled = false;
        if (resumeBtn) resumeBtn.disabled = !s.inBreak;
        if (stopBtn) stopBtn.disabled = false;
        if (restartBtn) restartBtn.disabled = false;
        if (sidebarBtn) sidebarBtn.disabled = false;

        const cmdQueue = s.commandQueue || [];
        const pending = s.pendingCommand || '';
        function isCmdActive(cmd) { return cmdQueue.includes(cmd) || pending === cmd; }
        if (questBtn) { questBtn.disabled = false; questBtn.style.background = isCmdActive(';quest') ? '#1a5a2e' : '#0f3460'; questBtn.style.borderColor = isCmdActive(';quest') ? '#2a7a3e' : '#1a1a4e'; }
        if (shopBtn) { shopBtn.disabled = false; shopBtn.style.background = isCmdActive(';shop') ? '#1a5a2e' : '#0f3460'; shopBtn.style.borderColor = isCmdActive(';shop') ? '#2a7a3e' : '#1a1a4e'; }
        if (checklistBtn) { checklistBtn.disabled = false; checklistBtn.style.background = isCmdActive(';checklist') ? '#1a5a2e' : '#0f3460'; checklistBtn.style.borderColor = isCmdActive(';checklist') ? '#2a7a3e' : '#1a1a4e'; }
        if (dailyBtn) { dailyBtn.disabled = false; dailyBtn.style.background = isCmdActive(';daily') ? '#1a5a2e' : '#0f3460'; dailyBtn.style.borderColor = isCmdActive(';daily') ? '#2a7a3e' : '#1a1a4e'; }
        if (huntBtn) { huntBtn.disabled = false; huntBtn.style.background = isCmdActive(';hunt') ? '#1a5a2e' : '#0f3460'; huntBtn.style.borderColor = isCmdActive(';hunt') ? '#2a7a3e' : '#1a1a4e'; }
        if (swapBtn) { swapBtn.disabled = false; swapBtn.style.background = isCmdActive(';swap') ? '#1a5a2e' : '#0f3460'; swapBtn.style.borderColor = isCmdActive(';swap') ? '#2a7a3e' : '#1a1a4e'; }
        if (bagBtn) { bagBtn.disabled = false; bagBtn.style.background = isCmdActive(';bag') ? '#1a5a2e' : '#0f3460'; bagBtn.style.borderColor = isCmdActive(';bag') ? '#2a7a3e' : '#1a1a4e'; }
        if (boxBtn) { boxBtn.disabled = false; boxBtn.style.background = isCmdActive(';box') ? '#1a5a2e' : '#0f3460'; boxBtn.style.borderColor = isCmdActive(';box') ? '#2a7a3e' : '#1a1a4e'; }
        function isShopActive(id) { return cmdQueue.some(c => c.startsWith(`;shop buy ${id} `)) || pending.startsWith(`;shop buy ${id} `); }
        if (shop1Btn) { shop1Btn.disabled = false; shop1Btn.style.background = isShopActive(1) ? '#1a5a2e' : '#0f3460'; shop1Btn.style.borderColor = isShopActive(1) ? '#2a7a3e' : '#1a1a4e'; }
        if (shop2Btn) { shop2Btn.disabled = false; shop2Btn.style.background = isShopActive(2) ? '#1a5a2e' : '#0f3460'; shop2Btn.style.borderColor = isShopActive(2) ? '#2a7a3e' : '#1a1a4e'; }
        if (shop3Btn) { shop3Btn.disabled = false; shop3Btn.style.background = isShopActive(3) ? '#1a5a2e' : '#0f3460'; shop3Btn.style.borderColor = isShopActive(3) ? '#2a7a3e' : '#1a1a4e'; }
        if (shop4Btn) { shop4Btn.disabled = false; shop4Btn.style.background = isShopActive(4) ? '#1a5a2e' : '#0f3460'; shop4Btn.style.borderColor = isShopActive(4) ? '#2a7a3e' : '#1a1a4e'; }
        if (eggholdBtn) { eggholdBtn.disabled = false; eggholdBtn.style.background = isCmdActive(';egg hold') ? '#1a5a2e' : '#0f3460'; eggholdBtn.style.borderColor = isCmdActive(';egg hold') ? '#2a7a3e' : '#1a1a4e'; }
        if (egghatchBtn) { egghatchBtn.disabled = false; egghatchBtn.style.background = isCmdActive(';egg hatch') ? '#1a5a2e' : '#0f3460'; egghatchBtn.style.borderColor = isCmdActive(';egg hatch') ? '#2a7a3e' : '#1a1a4e'; }
        if (grazzallBtn) { grazzallBtn.disabled = false; grazzallBtn.style.background = isCmdActive(';grazz all') ? '#1a5a2e' : '#0f3460'; grazzallBtn.style.borderColor = isCmdActive(';grazz all') ? '#2a7a3e' : '#1a1a4e'; }
        if (repelallBtn) { repelallBtn.disabled = false; repelallBtn.style.background = isCmdActive(';repel all') ? '#1a5a2e' : '#0f3460'; repelallBtn.style.borderColor = isCmdActive(';repel all') ? '#2a7a3e' : '#1a1a4e'; }

        if (s.autoSpawn && s.autoFish) dot.className = 'status-dot both';
        else if (s.autoSpawn) dot.className = 'status-dot spawn';
        else if (s.autoFish) dot.className = 'status-dot fish';
        else dot.className = 'status-dot idle';

        if (spawnBtn) {
            spawnBtn.style.background = s.autoSpawn ? '#1a5a2e' : '#0f3460';
            spawnBtn.style.borderColor = s.autoSpawn ? '#2a7a3e' : '#1a1a4e';
        }
        if (fishBtn) {
            fishBtn.style.background = s.autoFish ? '#1a5a2e' : '#0f3460';
            fishBtn.style.borderColor = s.autoFish ? '#2a7a3e' : '#1a1a4e';
        }

        if (statsEl) {
            const min = Math.floor(s.elapsed / 60);
            statsEl.textContent = `${min}m ${s.caught}C`;
        }

        totalSpawn += s.spawns;
        totalFish += s.fish;
        totalCaught += s.caught;
        if (s.running) running++;
        if (s.autoSpawn || s.autoFish) totalOn++;
    }

    const summary = document.getElementById('bb-summary');
    if (summary) {
        summary.textContent = `🌿${totalSpawn} 🎣${totalFish} ✅${totalCaught} | ${running}/${totalOn} running`;
    }
}

function onLogSearch() {
    renderLogs();
}

async function pollLogs() {
    const logs = await window.api.getLogs();
    if (!logs) return;
    allLogs = logs;
    renderLogs();
}

function renderLogs() {
    const area = document.getElementById('log-area');
    if (!area) return;
    const q = document.getElementById('log-search')?.value?.trim().toLowerCase() || '';
    const filtered = q ? allLogs.filter(l => l.toLowerCase().includes(q)) : allLogs;
    const last = filtered.slice(-100);
    area.innerHTML = last.map(line => {
        const escaped = escapeHtml(line);
        const withColors = escaped.replace(/\x1b\[38;2;(\d+);(\d+);(\d+)m([^\x1b]*)\x1b\[0m/g,
            '<span style="color:rgb($1,$2,$3)">$4</span>');
        let cls = '';
        if (line.includes('CAPTCHA') || line.includes('captcha')) cls = 'l-captcha';
        else if (line.includes('✅') || line.includes('caught')) cls = 'l-catch';
        else if (line.includes('🎣') || line.includes('[F]')) cls = 'l-fish';
        else if (line.includes('🌿') || line.includes('[S]')) cls = 'l-spawn';
        else if (line.includes('ban') || line.includes('Ban') || line.includes('⛔')) cls = 'l-ban';
        else if (line.includes('BREAK') || line.includes('nghỉ')) cls = 'l-break';
        return `<span class="${cls}">${withColors}</span>\n`;
    }).join('');
    const count = document.getElementById('log-search-count');
    if (count) count.textContent = q ? `${filtered.length}/${allLogs.length}` : '';
    if (!logUserScrolled) {
        area.scrollTop = area.scrollHeight;
    }
}

function escapeHtml(text) {
    const d = document.createElement('div');
    d.textContent = text;
    return d.innerHTML;
}

let lockScreenEnabled = true;
let discordNotify = true;
let telegramNotify = true;


async function toggleLockScreen() {
    lockScreenEnabled = await window.api.setLockScreen(!lockScreenEnabled);
    updateLockScreenBtn();
}

function updateLockScreenBtn() {
    const btn = document.getElementById('btn-lock-screen');
    if (!btn) return;
    btn.textContent = lockScreenEnabled ? '🔒 Lock Screen: ON' : '🔓 Lock Screen: OFF';
    btn.style.background = lockScreenEnabled ? '#1a5a2e' : '#5a1a1a';
    btn.style.borderColor = lockScreenEnabled ? '#2a7a3e' : '#7a2a2a';
}

async function allStart() {
    profiles.forEach((_, i) => startProfile(i));
}

async function allSpawnOn() {
    profiles.forEach((_, i) => window.api.botToggleSpawn(i, true));
    setTimeout(pollStatus, 100);
}
async function allSpawnOff() {
    profiles.forEach((_, i) => window.api.botToggleSpawn(i, false));
    setTimeout(pollStatus, 100);
}

async function allFishOn() {
    profiles.forEach((_, i) => window.api.botToggleFish(i, true));
    setTimeout(pollStatus, 100);
}
async function allFishOff() {
    profiles.forEach((_, i) => window.api.botToggleFish(i, false));
    setTimeout(pollStatus, 100);
}

async function allStop() {
    profiles.forEach((_, i) => {
        window.api.unregisterWebview(i);
        removeWebview(i);
    });
    setTimeout(pollStatus, 100);
}

async function allResume() {
    profiles.forEach((_, i) => window.api.botResumeBreak(i));
}

async function allRestart() {
    for (let i = 0; i < profiles.length; i++) {
        await window.api.unregisterWebview(i);
        removeWebview(i);
    }
    setTimeout(() => profiles.forEach((_, i) => createWebview(i)), 500);
    setTimeout(pollStatus, 600);
}

function minimize() { window.api.minimize(); }
function maximize() { window.api.maximize(); }
function hideWin() { window.api.hide(); }

// ── Profile CRUD ──

let editingIdx = -1;

function showProfileModal(idx) {
    editingIdx = idx >= 0 ? idx : -1;
    document.getElementById('modal-title').textContent = editingIdx >= 0 ? 'Sửa Profile' : 'Thêm Profile';
    document.getElementById('modal-name').value = editingIdx >= 0 ? profiles[editingIdx].name : '';
    document.getElementById('modal-uid').value = editingIdx >= 0 ? profiles[editingIdx].discordUserId : '';
    document.getElementById('profile-modal').classList.add('show');
    document.getElementById('modal-save').onclick = saveProfile;
}

function closeProfileModal() {
    document.getElementById('profile-modal').classList.remove('show');
}

async function saveProfile() {
    const name = document.getElementById('modal-name').value.trim();
    const discordUserId = document.getElementById('modal-uid').value.trim();
    if (!name || !discordUserId) return;
    if (editingIdx >= 0) {
        profiles = await window.api.updateProfile(editingIdx, { name, discordUserId });
    } else {
        profiles = await window.api.addProfile({ name, discordUserId });
    }
    closeProfileModal();
    buildProfileCards();
}

async function editProfile(idx) {
    showProfileModal(idx);
}

async function deleteProfile(idx) {
    if (!confirm(`Xoá profile "${profiles[idx].name}"?`)) return;
    await window.api.deleteProfile(idx);
    profiles = await window.api.getProfiles();
    buildProfileCards();
}

// ── Settings Modal ──

const SETTINGS_KEYS = [
    'webhookUrl', 'telegramBotToken', 'telegramChatId',
    'spawnCooldown', 'fishCooldown',
    'typoChance', 'skipCycleChance', 'naturalPauseChance',
    'naturalPauseMin', 'naturalPauseMax',
    'cooldownVarianceMin', 'cooldownVarianceMax',
    'sessionBreakMin', 'sessionBreakMax', 'sessionBreakDurationMin', 'sessionBreakDurationMax',
    'humanTypeMean', 'humanTypeStd', 'humanTypeMin', 'humanTypeMax',
    'humanMoveStepsMin', 'humanMoveStepsMax',
    'captchaBanWaitMs', 'staleCaptchaSkipMs',
];

let settingsTab = 'basic';

function switchSettingsTab(tab) {
    settingsTab = tab;
    for (const t of ['basic', 'advanced']) {
        const btn = document.getElementById(`stab-${t}`);
        const content = document.getElementById(`stab-${t}-content`);
        if (t === tab) {
            btn.style.background = '#0f3460';
            btn.style.borderColor = '#1a1a4e';
            btn.style.color = '#fff';
            content.style.display = '';
        } else {
            btn.style.background = '#111a2e';
            btn.style.borderColor = '#1a2a4e';
            btn.style.color = '#888';
            content.style.display = 'none';
        }
    }
}

async function showSettingsModal() {
    const s = await window.api.getSettings();
    for (const k of SETTINGS_KEYS) {
        const el = document.getElementById(`set-${k}`);
        if (el) el.value = s[k] !== null && s[k] !== undefined ? s[k] : '';
    }
    lockScreenEnabled = !!s.lockScreenEnabled;
    discordNotify = !!s.discordNotify;
    telegramNotify = !!s.telegramNotify;
    updateLockScreenBtn();
    updateNotifyBtns();
    document.getElementById('settings-modal').classList.add('show');
}

function closeSettingsModal() {
    document.getElementById('settings-modal').classList.remove('show');
}

function updateNotifyBtns() {
    const hasWebhook = document.getElementById('set-webhookUrl')?.value.trim().length > 0;
    const hasTelegram = document.getElementById('set-telegramBotToken')?.value.trim().length > 0
        && document.getElementById('set-telegramChatId')?.value.trim().length > 0;
    for (const t of ['discord', 'telegram']) {
        const btn = document.getElementById(`btn-${t}-notify`);
        if (!btn) continue;
        const can = t === 'discord' ? hasWebhook : hasTelegram;
        const enabled = t === 'discord' ? discordNotify : telegramNotify;
        btn.disabled = !can;
        const label = t === 'discord' ? 'Discord' : 'Telegram';
        const icon = !can ? '⚫' : (enabled ? (t === 'discord' ? '🟣' : '🔵') : '⚫');
        btn.textContent = `${icon} ${label}: ${can ? (enabled ? 'ON' : 'OFF') : '---'}`;
        btn.style.background = !can ? '#333' : enabled ? '#1a5a2e' : '#5a1a1a';
    }
}

function toggleNotify(type) {
    const btn = document.getElementById(`btn-${type}-notify`);
    if (btn.disabled) return;
    const enabled = type === 'discord' ? !discordNotify : !telegramNotify;
    if (type === 'discord') discordNotify = enabled;
    else telegramNotify = enabled;
    const label = type === 'discord' ? 'Discord' : 'Telegram';
    const icon = enabled ? (type === 'discord' ? '🟣' : '🔵') : '⚫';
    btn.textContent = `${icon} ${label}: ${enabled ? 'ON' : 'OFF'}`;
    btn.style.background = enabled ? '#1a5a2e' : '#5a1a1a';
}

async function testDiscord() {
    const btn = document.getElementById('btn-test-discord');
    btn.textContent = '⏳...';
    btn.disabled = true;
    const result = await window.api.testDiscord();
    btn.textContent = '🧪 Test';
    btn.disabled = false;
    if (result.success) {
        alert('✅ Test Discord thành công!');
    } else {
        alert('❌ Discord thất bại:\n' + (result.error || 'Lỗi không xác định'));
    }
}

async function testTelegram() {
    const btn = document.getElementById('btn-test-telegram');
    btn.textContent = '⏳...';
    btn.disabled = true;
    const botToken = document.getElementById('set-telegramBotToken')?.value.trim();
    const chatId = document.getElementById('set-telegramChatId')?.value.trim();
    const result = await window.api.testTelegram({ botToken, chatId });
    btn.textContent = '🧪 Test';
    btn.disabled = false;
    if (result.success) {
        alert('✅ Test Telegram thành công!');
    } else {
        alert('❌ Telegram thất bại:\n' + (result.error || 'Lỗi không xác định'));
    }
}

async function saveSettings() {
    const data = {};
    for (const k of SETTINGS_KEYS) {
        const el = document.getElementById(`set-${k}`);
        if (!el) continue;
        const val = el.value;
        data[k] = el.type === 'number' ? (parseFloat(val) || 0) : val.trim();
    }
    data.discordNotify = discordNotify;
    data.telegramNotify = telegramNotify;
    data.lockScreenEnabled = lockScreenEnabled;
    await window.api.saveSettings(data);
    closeSettingsModal();
}

init();
