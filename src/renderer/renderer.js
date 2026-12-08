let profiles = [];
let allLogs = [];
let logUserScrolled = false;
const hiddenWebviews = new Set();

function gridForCount(n) {
    if (n <= 0) return { cols: 1, rows: 1 };
    const cols = Math.min(n, 4);
    const rows = Math.ceil(n / cols);
    return { cols, rows };
}

function updateGrid() {
    const content = document.getElementById('content');
    const n = content.querySelectorAll('webview:not(.wv-hidden)').length;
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

        window.api.onProfilesUpdated((ps) => {
            const oldNames = profiles.map(p => p.name);
            profiles = ps;
            for (let i = 0; i < profiles.length; i++) {
                if (profiles[i].name !== oldNames[i]) {
                    const el = document.querySelector(`#card-${i} .p-name`);
                    if (el) el.textContent = profiles[i].name;
                }
            }
        });
        window.api.onCaptchaAlert((idx) => {
            const wv = document.getElementById(`wv-${idx}`);
            if (!wv) return;
            if (hiddenWebviews.has(idx)) {
                hiddenWebviews.delete(idx);
                wv.classList.remove('wv-hidden');
                updateGrid();
                pollStatus();
            }
            wv.classList.add('captcha-alert');
            setTimeout(() => wv.classList.remove('captcha-alert'), 12000);
        });
        window.api.onMaximizeChange((val) => {
            const btn = document.querySelector('.max-btn');
            if (btn) {
                btn.textContent = val ? '❐' : '☐';
                btn.title = val ? 'Khôi phục' : 'Phóng to';
            }
        });

        document.getElementById('set-lock-screen')?.addEventListener('change', async (e) => {
            lockScreenEnabled = await window.api.setLockScreen(e.target.checked);
            e.target.checked = lockScreenEnabled;
        });
        document.getElementById('set-auto-break')?.addEventListener('change', (e) => {
            autoBreak = e.target.checked;
        });
        document.getElementById('set-autoCaptcha')?.addEventListener('change', async (e) => {
            if (e.target.checked) {
                const ok = await window.api.checkAiServer();
                if (!ok) {
                    alert('❌ AI Server chưa chạy! Hãy khởi động server.py trước.');
                    e.target.checked = false;
                }
            }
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
                <span class="p-name">${p.name}</span>
                <span class="p-status" id="pstatus-${i}"></span>
                <select id="bottype-${i}" onchange="onBotTypeChange(${i})" style="flex:none;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;font-size:10px;border-radius:3px;outline:none;padding:1px 2px;margin-left:4px">
                    <option value="poke" ${p.botType === 'poke' ? 'selected' : ''}>Poke</option>
                    <option value="xola" ${p.botType === 'xola' ? 'selected' : ''}>Xỏ Lá</option>
                </select>
                <span style="margin-left:auto;display:flex;align-items:center;gap:2px;flex:none">
                    <button id="sidebar-${i}" onclick="injectSidebar(${i})" title="Thu gọn/mở sidebar Discord" disabled style="flex:none;background:#0f3460;border:1px solid #1a1a4e;color:#eee;cursor:pointer;font-size:10px;border-radius:3px;padding:2px 4px;white-space:nowrap">⋮ Sidebar</button>
                    <button id="hide-${i}" onclick="toggleHide(${i})" title="Ẩn/Hiện webview" disabled style="flex:none;background:#0f3460;border:1px solid #1a1a4e;color:#eee;cursor:pointer;font-size:10px;border-radius:3px;padding:2px 4px;white-space:nowrap">👁 Hide</button>
                    <button id="devtools-${i}" onclick="openDevtools(${i})" title="Mở DevTools của webview này" style="flex:none;background:none;border:none;color:#8af;cursor:pointer;font-size:13px;padding:1px 2px">🔍</button>
                    <button onclick="editProfile(${i})" title="Sửa" style="flex:none;background:none;border:none;color:#4a8;cursor:pointer;font-size:13px;padding:1px 2px">✏️</button>
                    <button onclick="deleteProfile(${i})" title="Xoá" style="flex:none;background:none;border:none;color:#e45;cursor:pointer;font-size:11px;padding:1px 2px">✕</button>
                </span>
            </div>
            <div class="p-btns">
                <div class="p-btns-row">
                    <button id="startstop-${i}" onclick="toggleStartStop(${i})" title="Start/Stop">▶ Start</button>
                    <button id="restart-${i}" onclick="restartBot(${i})" title="Khởi động lại" disabled>🔄 Restart</button>
                </div>
                <div id="pokebtns-${i}" class="poke-btns" ${p.botType === 'xola' ? 'style="display:none"' : ''}>
                <div class="p-btns-row">
                    <button id="spawn-${i}" onclick="toggleSpawn(${i})" title="Bật/tắt tự động Spawn" disabled>🌿 Spawn</button>
                    <button id="fish-${i}" onclick="toggleFish(${i})" title="Bật/tắt tự động Fish" disabled>🎣 Fish</button>
                    <button id="break-${i}" onclick="toggleBreak(${i})" title="Chủ động nghỉ / Thoát break sớm">☕ Break</button>
                </div>
                <div class="p-btns-row">
                    <button id="shop-${i}" onclick="sendShop(${i})" title="Gửi lệnh ;shop" disabled style="display:flex;align-items:center;justify-content:center;gap:2px"><img src="icons/shop.png" style="width:12px;height:12px">Shop</button>
                    <button id="checklist-${i}" onclick="sendChecklist(${i})" title="Gửi lệnh ;checklist" disabled>✅ Check</button>
                    <button id="bag-${i}" onclick="sendBag(${i})" title="Gửi lệnh ;bag" disabled>🎒 Bag</button>
                    <button id="swap-${i}" onclick="sendSwap(${i})" title="Gửi lệnh ;swap" disabled style="display:flex;align-items:center;justify-content:center;gap:2px"><img src="icons/swap.svg" style="width:12px;height:12px">Swap</button>
                    <button id="box-${i}" onclick="sendBox(${i})" title="Gửi lệnh ;box" disabled>📦 Box</button>
                </div>
                <div class="p-btns-row">
                    <button id="daily-${i}" onclick="sendDaily(${i})" title="Gửi lệnh ;daily" disabled>📅 Daily</button>
                    <button id="grazzall-${i}" onclick="sendGrazzAll(${i})" title="Gửi lệnh ;grazz all" disabled style="display:flex;align-items:center;justify-content:center;gap:2px"><img src="icons/grazz.png" style="width:12px;height:12px">Grazz</button>
                    <button id="repelall-${i}" onclick="sendRepelAll(${i})" title="Gửi lệnh ;repel all" disabled style="display:flex;align-items:center;justify-content:center;gap:2px"><img src="icons/repel.png" style="width:12px;height:12px">Repel</button>
                    <button id="egghold-${i}" onclick="sendEggHold(${i})" title="Gửi lệnh ;egg hold" disabled>🥚 Hold</button>
                    <button id="egghatch-${i}" onclick="sendEggHatch(${i})" title="Gửi lệnh ;egg hatch" disabled>🐣 Hatch</button>
                </div>
                <div class="p-btns-row">
                    <button id="hunt-${i}" onclick="sendHunt(${i})" title="Gửi lệnh ;hunt" disabled>🔫 Hunt</button>
                    <button id="quest-${i}" onclick="sendQuest(${i})" title="Gửi lệnh ;quest" disabled style="display:flex;align-items:center;justify-content:center;gap:2px"><img src="icons/quest.png" style="width:12px;height:12px">Quest</button>
                    <button id="questreset1-${i}" onclick="sendQuest1(${i})" title=";quest reset 1" disabled style="display:flex;align-items:center;justify-content:center;gap:2px"><img src="icons/quest.png" style="width:12px;height:12px">Q1</button>
                    <button id="questreset2-${i}" onclick="sendQuest2(${i})" title=";quest reset 2" disabled style="display:flex;align-items:center;justify-content:center;gap:2px"><img src="icons/quest.png" style="width:12px;height:12px">Q2</button>
                    <button id="questreset3-${i}" onclick="sendQuest3(${i})" title=";quest reset 3" disabled style="display:flex;align-items:center;justify-content:center;gap:2px"><img src="icons/quest.png" style="width:12px;height:12px">Q3</button>
                </div>
                <div class="p-btns-row">
                    <button id="lootboxall-${i}" onclick="sendLootboxAll(${i})" title=";lootbox all" disabled style="display:flex;align-items:center;justify-content:center;gap:2px"><img src="icons/lootbox.png" style="width:12px;height:12px"></button>
                    <button id="openrball-${i}" onclick="sendOpenRB(${i})" title=";open rb all" disabled style="display:flex;align-items:center;justify-content:center;gap:2px"><img src="icons/rb.png" style="width:12px;height:12px"></button>
                    <button id="opensrball-${i}" onclick="sendOpenSRB(${i})" title=";open srb all" disabled style="display:flex;align-items:center;justify-content:center;gap:2px"><img src="icons/srb.png" style="width:12px;height:12px"></button>
                    <button id="openlball-${i}" onclick="sendOpenLB(${i})" title=";open lb all" disabled style="display:flex;align-items:center;justify-content:center;gap:2px"><img src="icons/lb.png" style="width:12px;height:12px"></button>
                    <button id="opensball-${i}" onclick="sendOpenSB(${i})" title=";open sb all" disabled style="display:flex;align-items:center;justify-content:center;gap:2px"><img src="icons/sb.webp" style="width:12px;height:12px"></button>
                </div>
                <div class="p-btns-row">
                    <input id="marketname-${i}" type="text" placeholder="Tên/ID" style="flex:1;min-width:0;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;font-size:10px;border-radius:3px;outline:none;padding:2px 3px">
                    <button id="marketview-${i}" onclick="sendMarketView(${i})" title=";market view" disabled style="flex:1;display:flex;align-items:center;justify-content:center;gap:2px;white-space:nowrap">🛒 Market</button>
                    <button id="releaseduplicate-${i}" onclick="sendReleaseDup(${i})" title=";release duplicate" disabled style="display:flex;align-items:center;justify-content:center;gap:2px">🗑 Release</button>
                </div>
                <div class="p-btns-row" style="gap:2px">
                    <div style="display:flex;flex:1;gap:1px;align-items:stretch">
                        <input id="shopqty1-${i}" type="number" value="100" min="1" oninput="updateShopQty(${i},1)" style="width:42px;flex-shrink:0;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;text-align:center;font-size:10px;border-radius:3px;outline:none;padding:1px">
                        <button id="shop1-${i}" onclick="sendShopBuy(${i},1)" title=";shop buy 1 sl" disabled style="flex:1;padding:2px 2px;display:flex;align-items:center;justify-content:center;gap:2px"><img src="icons/poke.png" style="width:12px;height:12px"></button>
                    </div>
                    <div style="display:flex;flex:1;gap:1px;align-items:stretch">
                        <input id="shopqty2-${i}" type="number" value="50" min="1" oninput="updateShopQty(${i},2)" style="width:42px;flex-shrink:0;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;text-align:center;font-size:10px;border-radius:3px;outline:none;padding:1px">
                        <button id="shop2-${i}" onclick="sendShopBuy(${i},2)" title=";shop buy 2 sl" disabled style="flex:1;padding:2px 2px;display:flex;align-items:center;justify-content:center;gap:2px"><img src="icons/great.png" style="width:12px;height:12px"></button>
                    </div>
                    <div style="display:flex;flex:1;gap:1px;align-items:stretch">
                        <input id="shopqty3-${i}" type="number" value="10" min="1" oninput="updateShopQty(${i},3)" style="width:42px;flex-shrink:0;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;text-align:center;font-size:10px;border-radius:3px;outline:none;padding:1px">
                        <button id="shop3-${i}" onclick="sendShopBuy(${i},3)" title=";shop buy 3 sl" disabled style="flex:1;padding:2px 2px;display:flex;align-items:center;justify-content:center;gap:2px"><img src="icons/ultra.png" style="width:12px;height:12px"></button>
                    </div>
                    <div style="display:flex;flex:1;gap:1px;align-items:stretch">
                        <input id="shopqty4-${i}" type="number" value="1" min="1" oninput="updateShopQty(${i},4)" style="width:42px;flex-shrink:0;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;text-align:center;font-size:10px;border-radius:3px;outline:none;padding:1px">
                        <button id="shop4-${i}" onclick="sendShopBuy(${i},4)" title=";shop buy 4 sl" disabled style="flex:1;padding:2px 2px;display:flex;align-items:center;justify-content:center;gap:2px"><img src="icons/master.png" style="width:12px;height:12px"></button>
                    </div>
                </div>
                <div class="p-btns-row">
                    <button id="battle-${i}" onclick="toggleBattle(${i})" title="Bật/tắt auto Battle" disabled>⚔️ Battle</button>
                    <select id="battleType-${i}" onchange="setBattleConfig(${i})" style="flex:1;min-width:0;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;font-size:10px;border-radius:3px;outline:none;padding:1px 2px">
                        <option value="user">User</option>
                        <option value="npc">NPC</option>
                    </select>
                    <input id="battleTarget-${i}" type="text" placeholder="Target" oninput="setBattleConfig(${i})" style="flex:2;min-width:0;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;font-size:10px;border-radius:3px;outline:none;padding:1px 3px">
                </div>
                <div class="p-btns-row">
                    <button id="batchswap-${i}" onclick="toggleSwap(${i})" title="Bật/tắt tự động Swap theo danh sách" disabled style="display:flex;align-items:center;justify-content:center;gap:2px"><img src="icons/swap.svg" style="width:12px;height:12px">Batch Swap</button>
                    <textarea id="swapinput-${i}" placeholder="Paste swap list..." style="flex:2;min-width:0;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;font-size:10px;border-radius:3px;outline:none;padding:2px 3px;resize:none;height:22px;overflow-y:auto"></textarea>
                </div>
                </div>
                <div id="xolabtns-${i}" class="xola-btns" ${p.botType === 'poke' ? 'style="display:none"' : ''}>
                <div class="p-btns-row">
                    <input id="npcinput-${i}" type="text" placeholder="Tên NPC..." oninput="updateNpcTarget(${i})" style="width:70px;flex:0 0 70px;min-width:0;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;font-size:10px;border-radius:3px;outline:none;padding:2px 3px">
                    <input id="npcdelay-${i}" type="number" min="0" value="60" oninput="updateNpcDelay(${i})" style="width:60px;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;font-size:10px;border-radius:3px;text-align:center;padding:2px" title="Giây delay giữa các lần (mặc định 60)">
                    <button id="npcbtn-${i}" onclick="sendNPC(${i})" title="Bật/tắt auto NPC" disabled style="display:flex;align-items:center;justify-content:center;gap:2px;white-space:nowrap;background:#0f3460;border:1px solid #1a1a4e;color:#eee;cursor:pointer;font-size:10px;border-radius:3px;padding:2px 6px">🤖 NPC</button>
                </div>
                <div class="p-btns-row">
                    <input id="bcd1-${i}" type="number" min="0" value="0" oninput="updateBossCooldowns(${i})" style="width:40px;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;font-size:10px;border-radius:3px;text-align:center;padding:2px" title="CD skill 1">
                    <input id="bcd2-${i}" type="number" min="0" value="9" oninput="updateBossCooldowns(${i})" style="width:40px;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;font-size:10px;border-radius:3px;text-align:center;padding:2px" title="CD skill 2">
                    <input id="bcd3-${i}" type="number" min="0" value="12" oninput="updateBossCooldowns(${i})" style="width:40px;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;font-size:10px;border-radius:3px;text-align:center;padding:2px" title="CD skill 3">
                    <input id="bcd4-${i}" type="number" min="0" oninput="updateBossCooldowns(${i})" style="width:40px;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;font-size:10px;border-radius:3px;text-align:center;padding:2px" title="CD skill 4">
                    <input id="bcd5-${i}" type="number" min="0" oninput="updateBossCooldowns(${i})" style="width:40px;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;font-size:10px;border-radius:3px;text-align:center;padding:2px" title="CD skill 5">
                    <input id="bcd6-${i}" type="number" min="0" oninput="updateBossCooldowns(${i})" style="width:40px;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;font-size:10px;border-radius:3px;text-align:center;padding:2px" title="CD skill 6">
                    <input id="bcd7-${i}" type="number" min="0" oninput="updateBossCooldowns(${i})" style="width:40px;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;font-size:10px;border-radius:3px;text-align:center;padding:2px" title="CD skill 7">
                    <input id="bcd8-${i}" type="number" min="0" oninput="updateBossCooldowns(${i})" style="width:40px;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;font-size:10px;border-radius:3px;text-align:center;padding:2px" title="CD skill 8">
                    <button id="bossbtn-${i}" onclick="toggleBoss(${i})" title="Bật/tắt chế độ Boss (cooldown 0-9-12)" disabled style="display:flex;align-items:center;justify-content:center;gap:2px;white-space:nowrap;background:#0f3460;border:1px solid #1a1a4e;color:#eee;cursor:pointer;font-size:10px;border-radius:3px;padding:2px 6px">👑 Boss</button>
                </div>
                <div class="p-btns-row">
                    <button id="giftbtn-${i}" onclick="toggleGift(${i})" title="Bật/tắt auto nhận quà" disabled style="flex:1;display:flex;align-items:center;justify-content:center;gap:2px;white-space:nowrap;background:#0f3460;border:1px solid #1a1a4e;color:#eee;cursor:pointer;font-size:10px;border-radius:3px;padding:2px 6px">🎁 Gift</button>
                    <button id="quizbtn-${i}" onclick="toggleQuiz(${i})" title="Bật/tắt auto trả lời Câu Hỏi Nhanh" disabled style="flex:1;display:flex;align-items:center;justify-content:center;gap:2px;white-space:nowrap;background:#0f3460;border:1px solid #1a1a4e;color:#eee;cursor:pointer;font-size:10px;border-radius:3px;padding:2px 6px">❓ Quiz</button>
                    <button id="dragonbtn-${i}" onclick="toggleDragon(${i})" title="Bật/tắt auto bắt Rồng (click 4 nút đầu khi có Lưới Vàng)" disabled style="flex:1;display:flex;align-items:center;justify-content:center;gap:2px;white-space:nowrap;background:#0f3460;border:1px solid #1a1a4e;color:#eee;cursor:pointer;font-size:10px;border-radius:3px;padding:2px 6px">🐉 Dragon</button>
                </div>
                <div class="p-btns-row">
                    <span title="Tầng tối đa cần vượt (bội số 10) — hạ boss tầng này xong sẽ tự Rút lui" style="font-size:10px;color:#888;line-height:22px">🏰 Tối đa</span>
                    <input id="tms-${i}" type="number" min="10" step="10" value="20" oninput="updateTowerMaxStage(${i})" style="width:55px;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;font-size:10px;border-radius:3px;text-align:center;padding:2px" title="Tầng tối đa cần vượt (bội số 10)">
                    <span title="Auto CD: 4 skill cuối (skill 5-8). Skill 1-4 lấy CD từ embed. Khi chuyển trận mới, 4 skill cuối tự reset sẵn sàng." style="font-size:10px;color:#888;line-height:22px">🏰 CD</span>
                    <input id="tcd5-${i}" type="number" min="0" oninput="updateTowerCooldowns(${i})" style="width:35px;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;font-size:10px;border-radius:3px;text-align:center;padding:2px" title="CD skill 5 (giây), 0 = luôn sẵn sàng">
                    <input id="tcd6-${i}" type="number" min="0" oninput="updateTowerCooldowns(${i})" style="width:35px;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;font-size:10px;border-radius:3px;text-align:center;padding:2px" title="CD skill 6">
                    <input id="tcd7-${i}" type="number" min="0" oninput="updateTowerCooldowns(${i})" style="width:35px;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;font-size:10px;border-radius:3px;text-align:center;padding:2px" title="CD skill 7">
                    <input id="tcd8-${i}" type="number" min="0" oninput="updateTowerCooldowns(${i})" style="width:35px;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;font-size:10px;border-radius:3px;text-align:center;padding:2px" title="CD skill 8">
                    <button id="towerbtn-${i}" onclick="toggleTower(${i})" title="Bật/tắt chế độ Luân Hồi Tháp" disabled style="display:flex;align-items:center;justify-content:center;gap:2px;white-space:nowrap;background:#0f3460;border:1px solid #1a1a4e;color:#eee;cursor:pointer;font-size:10px;border-radius:3px;padding:2px 6px">🏰 Tower</button>
                </div>
                <div class="p-btns-row">
                    <span title="Auto CD: 4 skill cuối (skill 5-8). Skill 1-4 không dùng CD (click ngay khi sẵn sàng). Khi chuyển embed mới, 4 skill cuối tự reset sẵn sàng." style="font-size:10px;color:#888;line-height:22px">⚡ CD</span>
                    <input id="acd5-${i}" type="number" min="0" oninput="updateAutoClickCooldowns(${i})" style="width:35px;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;font-size:10px;border-radius:3px;text-align:center;padding:2px" title="Auto CD skill 5 (giây), 0 = luôn sẵn sàng">
                    <input id="acd6-${i}" type="number" min="0" oninput="updateAutoClickCooldowns(${i})" style="width:35px;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;font-size:10px;border-radius:3px;text-align:center;padding:2px" title="Auto CD skill 6">
                    <input id="acd7-${i}" type="number" min="0" oninput="updateAutoClickCooldowns(${i})" style="width:35px;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;font-size:10px;border-radius:3px;text-align:center;padding:2px" title="Auto CD skill 7">
                    <input id="acd8-${i}" type="number" min="0" oninput="updateAutoClickCooldowns(${i})" style="width:35px;background:#0a0a1a;border:1px solid #1a1a4e;color:#eee;font-size:10px;border-radius:3px;text-align:center;padding:2px" title="Auto CD skill 8">
                    <button id="autobtn-${i}" onclick="toggleAuto(${i})" title="Bật/tắt Auto CD (click skill theo CD input)" disabled style="display:flex;align-items:center;justify-content:center;gap:2px;white-space:nowrap;background:#0f3460;border:1px solid #1a1a4e;color:#eee;cursor:pointer;font-size:10px;border-radius:3px;padding:2px 6px">⚡ Auto</button>
                </div>
                </div>
            </div>
        `;
        row.appendChild(card);
    }
}

function createWebview(idx) {
    const wv = document.createElement('webview');
    wv.id = `wv-${idx}`;
    wv.setAttribute('partition', `persist:${profiles[idx].discordUserId}`);
    wv.setAttribute('src', 'https://discord.com/app');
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
    updateGrid();
    return new Promise(resolve => {
        wv.addEventListener('dom-ready', () => {
            wv.focus();
            const wcId = wv.getWebContentsId();
            console.log(`[RENDERER] webview ${idx} dom-ready, wcId=${wcId}, calling registerWebview...`);
            window.api.registerWebview(idx, wcId).then(resolve).catch(() => resolve());
        });
    });
}

function removeWebview(idx) {
    const wv = document.getElementById(`wv-${idx}`);
    if (wv) wv.remove();
    hiddenWebviews.delete(idx);
    updateGrid();
}

async function startProfile(idx) {
    if (document.getElementById(`wv-${idx}`)) return;
    window.api.logMessage(profiles[idx].name, '[MAIN] Registering');
    await createWebview(idx);
}

async function toggleSpawn(idx) {
    await window.api.botToggleSpawn(idx);
    pollStatus();
}

async function toggleFish(idx) {
    await window.api.botToggleFish(idx);
    pollStatus();
}

async function toggleBattle(idx) {
    await window.api.botToggleBattle(idx);
    pollStatus();
}

async function setBattleConfig(idx) {
    const typeEl = document.getElementById(`battleType-${idx}`);
    const targetEl = document.getElementById(`battleTarget-${idx}`);
    if (!typeEl || !targetEl) return;
    await window.api.setBattleConfig(idx, typeEl.value, targetEl.value.trim());
}

async function toggleBreak(idx) {
    const statuses = await window.api.botStatus();
    if (!statuses || !statuses[idx]) return;
    if (statuses[idx].inBreak) {
        await window.api.botWake(idx);
    } else {
        await window.api.botBreak(idx);
    }
    pollStatus();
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

async function onBotTypeChange(idx) {
    const sel = document.getElementById(`bottype-${idx}`);
    const type = sel ? sel.value : 'poke';
    const pokeBtns = document.getElementById(`pokebtns-${idx}`);
    const xolaBtns = document.getElementById(`xolabtns-${idx}`);
    if (pokeBtns) pokeBtns.style.display = type === 'poke' ? '' : 'none';
    if (xolaBtns) xolaBtns.style.display = type === 'xola' ? '' : 'none';
    if (profiles[idx]) profiles[idx].botType = type;
    await window.api.updateBotType(idx, type);
}

async function updateNpcTarget(idx) {
    const input = document.getElementById(`npcinput-${idx}`);
    const name = input ? input.value.trim() : '';
    if (name) await window.api.botUpdateNpcTarget(idx, name);
}

function readCds(prefix, idx) {
    const indices = (prefix === 'tcd' || prefix === 'acd') ? [5, 6, 7, 8] : [1, 2, 3, 4, 5, 6, 7, 8];
    return indices.map(i => {
        const el = document.getElementById(`${prefix}${i}-${idx}`);
        const v = el ? el.value.trim() : '';
        if (v === '') return NaN;
        return parseInt(v, 10) || 0;
    });
}

async function updateNpcDelay(idx) {
    const el = document.getElementById(`npcdelay-${idx}`);
    if (!el) return;
    await window.api.botNpcDelay(idx, parseFloat(el.value) || 60);
}

async function sendNPC(idx) {
    const input = document.getElementById(`npcinput-${idx}`);
    const name = input ? input.value.trim() : '';
    if (!name) return;
    const delayEl = document.getElementById(`npcdelay-${idx}`);
    if (delayEl) await window.api.botNpcDelay(idx, parseFloat(delayEl.value) || 60);
    const result = await window.api.botToggleNpc(idx, name);
    const btn = document.getElementById(`npcbtn-${idx}`);
    if (result === 'added' && btn) { btn.style.background = '#1a5a2e'; btn.style.borderColor = '#2a7a3e'; }
    else if (result === 'removed' && btn) { btn.style.background = '#0f3460'; btn.style.borderColor = '#1a1a4e'; }
    pollStatus();
}

async function updateBossCooldowns(idx) {
    const cds = readCds('bcd', idx);
    await window.api.botBossCooldowns(idx, cds);
}

async function toggleBoss(idx) {
    const result = await window.api.botToggleBoss(idx);
    const btn = document.getElementById(`bossbtn-${idx}`);
    if (result === 'boss-on' && btn) { btn.style.background = '#5a1a2e'; btn.style.borderColor = '#7a2a3e'; }
    else if (result === 'boss-off' && btn) { btn.style.background = '#0f3460'; btn.style.borderColor = '#1a1a4e'; }
    pollStatus();
}

async function updateTowerMaxStage(idx) {
    const el = document.getElementById(`tms-${idx}`);
    if (!el) return;
    await window.api.botTowerMaxStage(idx, parseInt(el.value, 10) || 20);
}

async function updateTowerCooldowns(idx) {
    const cds = readCds('tcd', idx);
    await window.api.botTowerCooldowns(idx, cds);
}

async function updateAutoClickCooldowns(idx) {
    const cds = readCds('acd', idx);
    await window.api.botAutoClickCooldowns(idx, cds);
}

async function toggleAuto(idx) {
    const result = await window.api.botToggleAuto(idx);
    const btn = document.getElementById(`towerautobtn-${idx}`);
    if (result === 'tower-auto-on' && btn) { btn.style.background = '#5a1a2e'; btn.style.borderColor = '#7a2a3e'; }
    else if (result === 'tower-auto-off' && btn) { btn.style.background = '#0f3460'; btn.style.borderColor = '#1a1a4e'; }
    pollStatus();
}

async function toggleTower(idx) {
    const result = await window.api.botToggleTower(idx);
    const btn = document.getElementById(`towerbtn-${idx}`);
    if (result === 'tower-on' && btn) { btn.style.background = '#5a1a2e'; btn.style.borderColor = '#7a2a3e'; }
    else if (result === 'tower-off' && btn) { btn.style.background = '#0f3460'; btn.style.borderColor = '#1a1a4e'; }
    pollStatus();
}

async function toggleGift(idx) {
    const result = await window.api.botToggleGift(idx);
    const btn = document.getElementById(`giftbtn-${idx}`);
    if (result === 'added' && btn) { btn.style.background = '#1a5a2e'; btn.style.borderColor = '#2a7a3e'; }
    else if (result === 'removed' && btn) { btn.style.background = '#0f3460'; btn.style.borderColor = '#1a1a4e'; }
    pollStatus();
}

async function toggleQuiz(idx) {
    const result = await window.api.botToggleQuiz(idx);
    const btn = document.getElementById(`quizbtn-${idx}`);
    if (result === 'added' && btn) { btn.style.background = '#1a5a2e'; btn.style.borderColor = '#2a7a3e'; }
    else if (result === 'removed' && btn) { btn.style.background = '#0f3460'; btn.style.borderColor = '#1a1a4e'; }
    pollStatus();
}

async function toggleDragon(idx) {
    const result = await window.api.botToggleDragon(idx);
    const btn = document.getElementById(`dragonbtn-${idx}`);
    if (result === 'added' && btn) { btn.style.background = '#1a5a2e'; btn.style.borderColor = '#2a7a3e'; }
    else if (result === 'removed' && btn) { btn.style.background = '#0f3460'; btn.style.borderColor = '#1a1a4e'; }
    pollStatus();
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
async function toggleSwap(idx) {
    const input = document.getElementById(`swapinput-${idx}`);
    const text = input ? input.value.trim() : '';
    if (text) {
        const lines = text.split('\n');
        const entries = [];
        for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            const clean = trimmed.replace(/[\u200b-\u200f\u2028-\u202f\u2060-\u2064\ufeff\s]/g, ' ').replace(/\s+/g, ' ').trim();
            const match = clean.match(/^(\d+)\s*:.*?:\s*:\d+_:.*?x(\d+)$/);
            if (match) entries.push({ id: match[1], count: parseInt(match[2], 10) });
        }
        if (entries.length > 0) await window.api.botSwapBatch(idx, entries);
    }
    await window.api.botToggleSwap(idx);
    pollStatus();
}
async function sendEggHold(idx) { toggleCmd(idx, ';egg hold'); }
async function sendEggHatch(idx) { toggleCmd(idx, ';egg hatch'); }
async function sendBag(idx) { toggleCmd(idx, ';bag'); }
async function sendBox(idx) { toggleCmd(idx, ';box'); }
async function sendGrazzAll(idx) { toggleCmd(idx, ';grazz all'); }
async function sendRepelAll(idx) { toggleCmd(idx, ';repel all'); }
async function sendQuestReset(idx, num) { toggleCmd(idx, `;quest reset ${num}`); }
async function sendQuest1(idx) { sendQuestReset(idx, 1); }
async function sendQuest2(idx) { sendQuestReset(idx, 2); }
async function sendQuest3(idx) { sendQuestReset(idx, 3); }
async function sendLootboxAll(idx) { toggleCmd(idx, ';lootbox all'); }
async function sendOpenRB(idx) { toggleCmd(idx, ';open rb all'); }
async function sendOpenSRB(idx) { toggleCmd(idx, ';open srb all'); }
async function sendOpenLB(idx) { toggleCmd(idx, ';open lb all'); }
async function sendOpenSB(idx) { toggleCmd(idx, ';open sb all'); }

async function sendShopBuy(idx, ballId) {
    const input = document.getElementById(`shopqty${ballId}-${idx}`);
    const qty = input ? parseInt(input.value) || 1 : 1;
    const result = await window.api.botToggleShopBuy(idx, ballId, qty);
    const btn = document.getElementById(`shop${ballId}-${idx}`);
    if (result === 'added' && btn) { btn.style.background = '#1a5a2e'; btn.style.borderColor = '#2a7a3e'; }
    else if (result === 'removed' && btn) { btn.style.background = '#0f3460'; btn.style.borderColor = '#1a1a4e'; }
}

function updateShopQty(idx, ballId) {
    const input = document.getElementById(`shopqty${ballId}-${idx}`);
    const qty = input ? parseInt(input.value) || 1 : 1;
    window.api.updateShopQty(idx, ballId, qty);
}

async function sendReleaseDup(idx) {
    await toggleCmd(idx, ';release duplicate');
}

async function sendMarketView(idx) {
    const input = document.getElementById(`marketname-${idx}`);
    const poke = input ? input.value.trim() : '';
    if (!poke) return;
    const result = await window.api.botCommand(idx, `;market view ${poke}`);
    const btn = document.getElementById(`marketview-${idx}`);
    if (result === 'added' && btn) { btn.style.background = '#1a5a2e'; btn.style.borderColor = '#2a7a3e'; }
    else if (result === 'removed' && btn) { btn.style.background = '#0f3460'; btn.style.borderColor = '#1a1a4e'; }
}

async function openDevtools(idx) {
    await window.api.devtoolsView(idx);
}

async function openDevtoolsMain() {
    await window.api.devtoolsMain();
}

async function injectSidebar(idx) {
    await window.api.injectSidebar(idx);
    pollStatus();
}

async function allToggleSidebar() {
    const promises = profiles.map((_, i) => window.api.injectSidebar(i));
    await Promise.all(promises);
    pollStatus();
}

async function pollStatus() {
    const statuses = await window.api.botStatus();
    if (!statuses) return;
    let totalSpawn = 0, totalFish = 0, totalCaught = 0, totalBattles = 0, running = 0, totalOn = 0;
    for (let i = 0; i < statuses.length; i++) {
        const s = statuses[i];
        const startstopBtn = document.getElementById(`startstop-${i}`);
        const spawnBtn = document.getElementById(`spawn-${i}`);
        const fishBtn = document.getElementById(`fish-${i}`);
        const battleBtn = document.getElementById(`battle-${i}`);
        const breakBtn = document.getElementById(`break-${i}`);
        const restartBtn = document.getElementById(`restart-${i}`);
        const questBtn = document.getElementById(`quest-${i}`);
        const shopBtn = document.getElementById(`shop-${i}`);
        const checklistBtn = document.getElementById(`checklist-${i}`);
        const dailyBtn = document.getElementById(`daily-${i}`);
        const huntBtn = document.getElementById(`hunt-${i}`);
        const sendSwapBtn = document.getElementById(`swap-${i}`);
        const batchSwapBtn = document.getElementById(`batchswap-${i}`);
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
        const questreset1Btn = document.getElementById(`questreset1-${i}`);
        const questreset2Btn = document.getElementById(`questreset2-${i}`);
        const questreset3Btn = document.getElementById(`questreset3-${i}`);
        const lootboxallBtn = document.getElementById(`lootboxall-${i}`);
        const openrbBtn = document.getElementById(`openrball-${i}`);
        const opensrbBtn = document.getElementById(`opensrball-${i}`);
        const openlbBtn = document.getElementById(`openlball-${i}`);
        const opensbBtn = document.getElementById(`opensball-${i}`);
        const sidebarBtn = document.getElementById(`sidebar-${i}`);
        const releasedupBtn = document.getElementById(`releaseduplicate-${i}`);
        const marketviewBtn = document.getElementById(`marketview-${i}`);
        const npcBtn = document.getElementById(`npcbtn-${i}`);
        const bossBtn = document.getElementById(`bossbtn-${i}`);
        const giftBtn = document.getElementById(`giftbtn-${i}`);
        const quizBtn = document.getElementById(`quizbtn-${i}`);
        const dragonBtn = document.getElementById(`dragonbtn-${i}`);
        const towerBtn = document.getElementById(`towerbtn-${i}`);
        const pstatusEl = document.getElementById(`pstatus-${i}`);

        if (!s.hasView) {
            if (pstatusEl) pstatusEl.textContent = '';
            if (startstopBtn) { startstopBtn.textContent = '▶ Start'; startstopBtn.disabled = false; startstopBtn.title = 'Mở cửa sổ Discord'; }
            if (spawnBtn) { spawnBtn.disabled = true; spawnBtn.style.background = '#0f3460'; spawnBtn.style.borderColor = '#1a1a4e'; }
            if (fishBtn) { fishBtn.disabled = true; fishBtn.style.background = '#0f3460'; fishBtn.style.borderColor = '#1a1a4e'; }
            if (battleBtn) { battleBtn.disabled = true; battleBtn.style.background = '#0f3460'; battleBtn.style.borderColor = '#1a1a4e'; }
            if (breakBtn) breakBtn.disabled = true;
            if (restartBtn) restartBtn.disabled = true;
            if (questBtn) questBtn.disabled = true;
            if (shopBtn) shopBtn.disabled = true;
            if (checklistBtn) checklistBtn.disabled = true;
            if (dailyBtn) dailyBtn.disabled = true;
            if (huntBtn) huntBtn.disabled = true;
            if (batchSwapBtn) batchSwapBtn.disabled = true;
            if (sendSwapBtn) sendSwapBtn.disabled = true;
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
            if (questreset1Btn) questreset1Btn.disabled = true;
            if (questreset2Btn) questreset2Btn.disabled = true;
            if (questreset3Btn) questreset3Btn.disabled = true;
            if (lootboxallBtn) lootboxallBtn.disabled = true;
            if (openrbBtn) openrbBtn.disabled = true;
            if (opensrbBtn) opensrbBtn.disabled = true;
            if (openlbBtn) openlbBtn.disabled = true;
            if (opensbBtn) opensbBtn.disabled = true;
            if (sidebarBtn) sidebarBtn.disabled = true;
            if (releasedupBtn) releasedupBtn.disabled = true;
            if (marketviewBtn) marketviewBtn.disabled = true;
            if (npcBtn) { npcBtn.disabled = true; npcBtn.style.background = '#0f3460'; npcBtn.style.borderColor = '#1a1a4e'; }
            if (bossBtn) { bossBtn.disabled = true; bossBtn.style.background = '#0f3460'; bossBtn.style.borderColor = '#1a1a4e'; }
            if (giftBtn) { giftBtn.disabled = true; giftBtn.style.background = '#0f3460'; giftBtn.style.borderColor = '#1a1a4e'; }
            if (quizBtn) { quizBtn.disabled = true; quizBtn.style.background = '#0f3460'; quizBtn.style.borderColor = '#1a1a4e'; }
            if (dragonBtn) { dragonBtn.disabled = true; dragonBtn.style.background = '#0f3460'; dragonBtn.style.borderColor = '#1a1a4e'; }
            if (towerBtn) { towerBtn.disabled = true; towerBtn.style.background = '#0f3460'; towerBtn.style.borderColor = '#1a1a4e'; }
            const autoBtn = document.getElementById(`autobtn-${i}`);
            if (autoBtn) { autoBtn.disabled = true; autoBtn.style.background = '#0f3460'; autoBtn.style.borderColor = '#1a1a4e'; autoBtn.textContent = '⚡ Auto'; }
            [5, 6, 7, 8].forEach(j => {
                const cdEl = document.getElementById(`tcd${j}-${i}`);
                if (cdEl) cdEl.disabled = true;
            });
            const npcInput = document.getElementById(`npcinput-${i}`);
            if (npcInput) npcInput.disabled = true;
            [1, 2, 3, 4].forEach(j => {
                const cdEl = document.getElementById(`cd${j}-${i}`);
                if (cdEl) cdEl.disabled = true;
            });
            const tmsEl = document.getElementById(`tms-${i}`);
            if (tmsEl) tmsEl.disabled = true;
            const hideBtn = document.getElementById(`hide-${i}`);
            if (hideBtn) { hideBtn.disabled = true; hideBtn.textContent = '👁 Hide'; hideBtn.style.background = '#0f3460'; hideBtn.style.borderColor = '#1a1a4e'; }
            const devBtn = document.getElementById(`devtools-${i}`);
            if (devBtn) devBtn.disabled = true;
            continue;
        }

        if (startstopBtn) { startstopBtn.textContent = '⏹ Stop'; startstopBtn.disabled = false; startstopBtn.title = 'Dừng bot'; }
        const hideBtn = document.getElementById(`hide-${i}`);
        if (hideBtn) {
            hideBtn.disabled = false;
            if (hiddenWebviews.has(i)) {
                hideBtn.textContent = '👁 Show';
                hideBtn.style.background = '#5a1a1a';
                hideBtn.style.borderColor = '#7a2a2a';
            } else {
                hideBtn.textContent = '👁 Hide';
                hideBtn.style.background = '#0f3460';
                hideBtn.style.borderColor = '#1a1a4e';
            }
        }
        if (spawnBtn) spawnBtn.disabled = false;
        if (fishBtn) fishBtn.disabled = false;
        if (battleBtn) {
            const hasBattleTarget = !!(s.battleType && s.battleTarget && s.battleTarget.trim());
            battleBtn.disabled = !hasBattleTarget;
        }
        if (breakBtn) {
            breakBtn.disabled = false;
            if (s.inBreak) {
                breakBtn.textContent = '☕ Wake';
                breakBtn.style.background = '#b8860b';
                breakBtn.style.borderColor = '#daa520';
            } else {
                breakBtn.textContent = '☕ Break';
                breakBtn.style.background = '#0f3460';
                breakBtn.style.borderColor = '#1a1a4e';
            }
        }
        if (restartBtn) restartBtn.disabled = false;
        const devBtn = document.getElementById(`devtools-${i}`);
        if (devBtn) devBtn.disabled = false;
        if (sidebarBtn) {
            sidebarBtn.disabled = !s.sidebarReady;
            sidebarBtn.textContent = '⋮ Sidebar';
            if (!s.sidebarReady) {
                sidebarBtn.style.background = '#0f3460';
                sidebarBtn.style.borderColor = '#1a1a4e';
            } else if (s.sidebarCollapsed) {
                sidebarBtn.style.background = '#0f3460';
                sidebarBtn.style.borderColor = '#1a1a4e';
            } else {
                sidebarBtn.style.background = '#1a5a2e';
                sidebarBtn.style.borderColor = '#2a7a3e';
            }
        }
        const cmdQueue = s.commandQueue || [];
        const pending = s.pendingCommand || '';
        function isCmdActive(cmd) { return cmdQueue.includes(cmd) || pending === cmd; }
        if (releasedupBtn) {
            releasedupBtn.disabled = false;
            releasedupBtn.style.background = isCmdActive(';release duplicate') ? '#1a5a2e' : '#0f3460';
            releasedupBtn.style.borderColor = isCmdActive(';release duplicate') ? '#2a7a3e' : '#1a1a4e';
        }
        if (marketviewBtn) {
            marketviewBtn.disabled = false;
            const hasMarketCmd = cmdQueue.some(c => c.startsWith(';market view')) || pending.startsWith(';market view');
            marketviewBtn.style.background = hasMarketCmd ? '#1a5a2e' : '#0f3460';
            marketviewBtn.style.borderColor = hasMarketCmd ? '#2a7a3e' : '#1a1a4e';
        }
        if (npcBtn) {
            npcBtn.disabled = false;
            npcBtn.style.background = s.autoNpc ? '#1a5a2e' : '#0f3460';
            npcBtn.style.borderColor = s.autoNpc ? '#2a7a3e' : '#1a1a4e';
        }
        if (giftBtn) {
            giftBtn.disabled = false;
            giftBtn.style.background = s.autoGift ? '#1a5a2e' : '#0f3460';
            giftBtn.style.borderColor = s.autoGift ? '#2a7a3e' : '#1a1a4e';
        }
        if (quizBtn) {
            quizBtn.disabled = false;
            quizBtn.style.background = s.autoQuiz ? '#1a5a2e' : '#0f3460';
            quizBtn.style.borderColor = s.autoQuiz ? '#2a7a3e' : '#1a1a4e';
        }
        if (dragonBtn) {
            dragonBtn.disabled = false;
            dragonBtn.style.background = s.autoDragon ? '#1a5a2e' : '#0f3460';
            dragonBtn.style.borderColor = s.autoDragon ? '#2a7a3e' : '#1a1a4e';
        }
        if (bossBtn) {
            bossBtn.disabled = false;
            bossBtn.style.background = s.autoBoss ? '#5a1a2e' : '#0f3460';
            bossBtn.style.borderColor = s.autoBoss ? '#7a2a3e' : '#1a1a4e';
        }
        if (towerBtn) {
            towerBtn.disabled = false;
            towerBtn.style.background = s.autoTower ? '#5a1a2e' : '#0f3460';
            towerBtn.style.borderColor = s.autoTower ? '#7a2a3e' : '#1a1a4e';
        }
        const autoBtn = document.getElementById(`autobtn-${i}`);
        if (autoBtn) {
            autoBtn.disabled = false;
            autoBtn.style.background = s.autoClick ? '#5a1a2e' : '#0f3460';
            autoBtn.style.borderColor = s.autoClick ? '#7a2a3e' : '#1a1a4e';
        }
        [5, 6, 7, 8].forEach(j => {
            const cdEl = document.getElementById(`tcd${j}-${i}`);
            if (cdEl) cdEl.disabled = false;
        });
        const tmsEl = document.getElementById(`tms-${i}`);
        if (tmsEl && s.towerMaxStage) tmsEl.value = s.towerMaxStage;
        const npcInput = document.getElementById(`npcinput-${i}`);
        if (npcInput) npcInput.disabled = false;
        [1, 2, 3, 4].forEach(j => {
            const cdEl = document.getElementById(`cd${j}-${i}`);
            if (cdEl) cdEl.disabled = false;
        });
        if (tmsEl) tmsEl.disabled = false;

        if (questBtn) { questBtn.disabled = false; questBtn.style.background = isCmdActive(';quest') ? '#1a5a2e' : '#0f3460'; questBtn.style.borderColor = isCmdActive(';quest') ? '#2a7a3e' : '#1a1a4e'; }
        if (shopBtn) { shopBtn.disabled = false; shopBtn.style.background = isCmdActive(';shop') ? '#1a5a2e' : '#0f3460'; shopBtn.style.borderColor = isCmdActive(';shop') ? '#2a7a3e' : '#1a1a4e'; }
        if (checklistBtn) { checklistBtn.disabled = false; checklistBtn.style.background = isCmdActive(';checklist') ? '#1a5a2e' : '#0f3460'; checklistBtn.style.borderColor = isCmdActive(';checklist') ? '#2a7a3e' : '#1a1a4e'; }
        if (dailyBtn) { dailyBtn.disabled = false; dailyBtn.style.background = isCmdActive(';daily') ? '#1a5a2e' : '#0f3460'; dailyBtn.style.borderColor = isCmdActive(';daily') ? '#2a7a3e' : '#1a1a4e'; }
        if (huntBtn) { huntBtn.disabled = false; huntBtn.style.background = isCmdActive(';hunt') ? '#1a5a2e' : '#0f3460'; huntBtn.style.borderColor = isCmdActive(';hunt') ? '#2a7a3e' : '#1a1a4e'; }
        if (batchSwapBtn) { batchSwapBtn.disabled = false; batchSwapBtn.style.background = s.autoSwap ? '#1a5a2e' : '#0f3460'; batchSwapBtn.style.borderColor = s.autoSwap ? '#2a7a3e' : '#1a1a4e'; }
        if (sendSwapBtn) { sendSwapBtn.disabled = false; sendSwapBtn.style.background = isCmdActive(';swap') ? '#1a5a2e' : '#0f3460'; sendSwapBtn.style.borderColor = isCmdActive(';swap') ? '#2a7a3e' : '#1a1a4e'; }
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
        if (questreset1Btn) { questreset1Btn.disabled = false; questreset1Btn.style.background = isCmdActive(';quest reset 1') ? '#1a5a2e' : '#0f3460'; questreset1Btn.style.borderColor = isCmdActive(';quest reset 1') ? '#2a7a3e' : '#1a1a4e'; }
        if (questreset2Btn) { questreset2Btn.disabled = false; questreset2Btn.style.background = isCmdActive(';quest reset 2') ? '#1a5a2e' : '#0f3460'; questreset2Btn.style.borderColor = isCmdActive(';quest reset 2') ? '#2a7a3e' : '#1a1a4e'; }
        if (questreset3Btn) { questreset3Btn.disabled = false; questreset3Btn.style.background = isCmdActive(';quest reset 3') ? '#1a5a2e' : '#0f3460'; questreset3Btn.style.borderColor = isCmdActive(';quest reset 3') ? '#2a7a3e' : '#1a1a4e'; }
        if (lootboxallBtn) { lootboxallBtn.disabled = false; lootboxallBtn.style.background = isCmdActive(';lootbox all') ? '#1a5a2e' : '#0f3460'; lootboxallBtn.style.borderColor = isCmdActive(';lootbox all') ? '#2a7a3e' : '#1a1a4e'; }
        if (openrbBtn) { openrbBtn.disabled = false; openrbBtn.style.background = isCmdActive(';open rb all') ? '#1a5a2e' : '#0f3460'; openrbBtn.style.borderColor = isCmdActive(';open rb all') ? '#2a7a3e' : '#1a1a4e'; }
        if (opensrbBtn) { opensrbBtn.disabled = false; opensrbBtn.style.background = isCmdActive(';open srb all') ? '#1a5a2e' : '#0f3460'; opensrbBtn.style.borderColor = isCmdActive(';open srb all') ? '#2a7a3e' : '#1a1a4e'; }
        if (openlbBtn) { openlbBtn.disabled = false; openlbBtn.style.background = isCmdActive(';open lb all') ? '#1a5a2e' : '#0f3460'; openlbBtn.style.borderColor = isCmdActive(';open lb all') ? '#2a7a3e' : '#1a1a4e'; }
        if (opensbBtn) { opensbBtn.disabled = false; opensbBtn.style.background = isCmdActive(';open sb all') ? '#1a5a2e' : '#0f3460'; opensbBtn.style.borderColor = isCmdActive(';open sb all') ? '#2a7a3e' : '#1a1a4e'; }

        if (s.currentAction === 'spawn') { if (pstatusEl) pstatusEl.textContent = '🌿 Spawning'; }
        else if (s.currentAction === 'fish') { if (pstatusEl) pstatusEl.textContent = '🎣 Fishing'; }
        else if (s.currentAction === 'battle') { if (pstatusEl) pstatusEl.textContent = '⚔️ Battling'; }
        else if (s.currentAction === 'swap') { if (pstatusEl) pstatusEl.textContent = '🔄 Swapping'; }
        else if (s.currentAction === 'npc') { if (pstatusEl) pstatusEl.textContent = '🤖 NPC'; }
        else if (s.currentAction === 'boss') { if (pstatusEl) pstatusEl.textContent = '👑 Boss'; }
        else if (s.currentAction === 'tower') { if (pstatusEl) pstatusEl.textContent = s.towerBossWait ? '🏰 Tower (Đợi)' : '🏰 Tower'; }
        else { if (pstatusEl) pstatusEl.textContent = s.inBreak ? '☕ Break' : '💤 Idle'; }

        if (spawnBtn) {
            spawnBtn.style.background = s.autoSpawn ? '#1a5a2e' : '#0f3460';
            spawnBtn.style.borderColor = s.autoSpawn ? '#2a7a3e' : '#1a1a4e';
        }
        if (fishBtn) {
            fishBtn.style.background = s.autoFish ? '#1a5a2e' : '#0f3460';
            fishBtn.style.borderColor = s.autoFish ? '#2a7a3e' : '#1a1a4e';
        }
        if (battleBtn) {
            battleBtn.style.background = s.autoBattle ? '#1a5a2e' : '#0f3460';
            battleBtn.style.borderColor = s.autoBattle ? '#2a7a3e' : '#1a1a4e';
        }
        const battleTypeEl = document.getElementById(`battleType-${i}`);
        const battleTargetEl = document.getElementById(`battleTarget-${i}`);
        if (battleTypeEl && s.battleType && battleTypeEl.value !== s.battleType) battleTypeEl.value = s.battleType;
        if (battleTargetEl && s.battleTarget !== undefined && battleTargetEl.value !== s.battleTarget) battleTargetEl.value = s.battleTarget;

        totalSpawn += s.spawns;
        totalFish += s.fish;
        totalCaught += s.caught;
        totalBattles += s.battles || 0;
        if (s.running) running++;
        if (s.autoSpawn || s.autoFish || s.autoBattle) totalOn++;
    }

    const allStarted = statuses.length > 0 && statuses.every(s => s.hasView);
    const anyStarted = statuses.some(s => s.hasView);
    const startBtn = document.getElementById('btn-all-start');
    const stopBtn = document.getElementById('btn-all-stop');
    if (startBtn) startBtn.style.display = allStarted ? 'none' : '';
    if (stopBtn) stopBtn.style.display = anyStarted ? '' : 'none';

    const allSpawnOn = statuses.length > 0 && statuses.every(s => s.autoSpawn);
    const anySpawnOn = statuses.some(s => s.autoSpawn);
    const spawnBtn = document.getElementById('btn-all-spawn');
    if (spawnBtn) {
        spawnBtn.style.background = allSpawnOn ? '#1a5a2e' : (anySpawnOn ? '#b8860b' : '#0f3460');
        spawnBtn.style.borderColor = allSpawnOn ? '#2a7a3e' : (anySpawnOn ? '#daa520' : '#1a1a4e');
    }

    const allFishOn = statuses.length > 0 && statuses.every(s => s.autoFish);
    const anyFishOn = statuses.some(s => s.autoFish);
    const fishBtn = document.getElementById('btn-all-fish');
    if (fishBtn) {
        fishBtn.style.background = allFishOn ? '#1a5a2e' : (anyFishOn ? '#b8860b' : '#0f3460');
        fishBtn.style.borderColor = allFishOn ? '#2a7a3e' : (anyFishOn ? '#daa520' : '#1a1a4e');
    }

    const allBattleOn = statuses.length > 0 && statuses.every(s => s.autoBattle);
    const anyBattleOn = statuses.some(s => s.autoBattle);
    const battleBtn = document.getElementById('btn-all-battle');
    if (battleBtn) {
        battleBtn.style.background = allBattleOn ? '#1a5a2e' : (anyBattleOn ? '#b8860b' : '#0f3460');
        battleBtn.style.borderColor = allBattleOn ? '#2a7a3e' : (anyBattleOn ? '#daa520' : '#1a1a4e');
    }

    const anyInBreak = statuses.some(s => s.inBreak);
    const breakBtn = document.getElementById('btn-all-break');
    if (breakBtn) {
        breakBtn.disabled = false;
        if (anyInBreak) {
            breakBtn.textContent = '☕ Wake';
            breakBtn.style.background = '#b8860b';
            breakBtn.style.borderColor = '#daa520';
        } else {
            breakBtn.textContent = '☕ Break';
            breakBtn.style.background = '#0f3460';
            breakBtn.style.borderColor = '#1a1a4e';
        }
    }

    const allHidden = profiles.length > 0 && profiles.every((_, i) => !document.getElementById(`wv-${i}`) || hiddenWebviews.has(i));
    const hideAllBtn = document.getElementById('btn-all-hide');
    if (hideAllBtn) {
        hideAllBtn.disabled = false;
        if (allHidden) {
            hideAllBtn.textContent = '👁 Show All';
            hideAllBtn.style.background = '#5a1a1a';
            hideAllBtn.style.borderColor = '#7a2a2a';
        } else {
            hideAllBtn.textContent = '👁 Hide';
            hideAllBtn.style.background = '#0f3460';
            hideAllBtn.style.borderColor = '#1a1a4e';
        }
    }

    const active = statuses.filter(s => s.hasView);
    const anySidebarReady = active.some(s => s.sidebarReady);
    const allSidebarReady = active.length > 0 && active.every(s => s.sidebarReady);
    const allCollapsed = allSidebarReady && active.every(s => s.sidebarCollapsed);
    const allExpanded = allSidebarReady && active.every(s => !s.sidebarCollapsed);
    const sidebarAllBtn = document.getElementById('btn-all-sidebar');
    if (sidebarAllBtn) {
        sidebarAllBtn.textContent = '⋮ Sidebar';
        sidebarAllBtn.disabled = !anySidebarReady;
        if (allExpanded) {
            sidebarAllBtn.style.background = '#1a5a2e';
            sidebarAllBtn.style.borderColor = '#2a7a3e';
        } else {
            sidebarAllBtn.style.background = '#0f3460';
            sidebarAllBtn.style.borderColor = '#1a1a4e';
        }
    }

    const anyPaused = statuses.some(s => s.paused);
    const pauseBtn = document.getElementById('btn-all-pause');
    if (pauseBtn) {
        if (anyPaused) {
            pauseBtn.textContent = '▶ Resume';
            pauseBtn.style.background = '#1a5a2e';
            pauseBtn.style.borderColor = '#2a7a3e';
            pauseBtn.title = 'Tiếp tục tất cả';
        } else {
            pauseBtn.textContent = '⏸ Pause';
            pauseBtn.style.background = '#b8860b';
            pauseBtn.style.borderColor = '#daa520';
            pauseBtn.title = 'Tạm dừng tất cả';
        }
    }

    const summary = document.getElementById('bb-summary');
    if (summary) {
        summary.textContent = `🌿${totalSpawn} 🎣${totalFish} ⚔️${totalBattles} ✅${totalCaught} | ${running}/${totalOn} running`;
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
        let cls = (() => {
            const tags = [...line.matchAll(/\[([^\]]*)\]/g)].map(m => m[1]);
            const map = {
                'S': 'l-spawn', 'SPAWN': 'l-spawn',
                'F': 'l-fish', 'FISH': 'l-fish',
                'B': 'l-battle', 'BATTLE': 'l-battle',
                'SWAP': 'l-swap',
                'CMD': 'l-cmd',
                'CAPTCHA': 'l-captcha',
                'BREAK': 'l-break',
                'TELEGRAM': 'l-telegram',
                'EGG': 'l-egg',
                'PAUSE': 'l-pause',
                'AUTO BUY': 'l-autobuy',
                'NOTIFY': 'l-system',
                'SETTINGS': 'l-system',
                'MAIN': 'l-system',
                'LOCK': 'l-lock',
                'ALERT': 'l-alert',
                'SCREENSHOT': 'l-system',
            };
            for (let i = 1; i < tags.length; i++) {
                const t = tags[i].toUpperCase().trim();
                if (map[t]) return map[t];
            }
            if (/CAPTCHA|captcha/i.test(line)) return 'l-captcha';
            if (/BREAK|nghỉ|Tạm dừng/i.test(line)) return 'l-break';
            if (/ban|⛔/i.test(line)) return 'l-ban';
            return '';
        })();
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
let autoBreak = true;
let discordNotify = true;
let telegramNotify = true;

async function allStart() {
    for (let i = 0; i < profiles.length; i++) {
        await startProfile(i);
    }
}

async function allToggleSpawn() {
    const statuses = await window.api.botStatus();
    if (!statuses) return;
    const anySpawnOn = statuses.some(s => s.autoSpawn);
    for (let i = 0; i < profiles.length; i++) {
        await window.api.botToggleSpawn(i, !anySpawnOn);
    }
    setTimeout(pollStatus, 100);
}

async function allToggleFish() {
    const statuses = await window.api.botStatus();
    if (!statuses) return;
    const anyFishOn = statuses.some(s => s.autoFish);
    for (let i = 0; i < profiles.length; i++) {
        await window.api.botToggleFish(i, !anyFishOn);
    }
    setTimeout(pollStatus, 100);
}

async function allToggleBattle() {
    const statuses = await window.api.botStatus();
    if (!statuses) return;
    const anyBattleOn = statuses.some(s => s.autoBattle);
    for (let i = 0; i < profiles.length; i++) {
        await window.api.botToggleBattle(i, !anyBattleOn);
    }
    setTimeout(pollStatus, 100);
}

async function allStop() {
    profiles.forEach((_, i) => {
        window.api.unregisterWebview(i);
        removeWebview(i);
    });
    setTimeout(pollStatus, 100);
}

async function allToggleBreak() {
    const statuses = await window.api.botStatus();
    if (!statuses) return;
    const anyInBreak = statuses.some(s => s.inBreak);
    for (let i = 0; i < profiles.length; i++) {
        if (anyInBreak && statuses[i]?.inBreak) {
            await window.api.botWake(i);
        } else if (!anyInBreak) {
            await window.api.botBreak(i);
        }
    }
    pollStatus();
}

async function allTogglePause() {
    const statuses = await window.api.botStatus();
    if (!statuses) return;
    const anyPaused = statuses.some(s => s.paused);
    if (anyPaused) {
        await window.api.botResumeAll();
    } else {
        await window.api.botPauseAll();
    }
    pollStatus();
}

async function toggleStartStop(idx) {
    const wv = document.getElementById(`wv-${idx}`);
    if (wv) {
        await stopBot(idx);
    } else {
        await startProfile(idx);
    }
}

function toggleHide(idx) {
    const wv = document.getElementById(`wv-${idx}`);
    if (!wv) return;
    if (hiddenWebviews.has(idx)) {
        hiddenWebviews.delete(idx);
        wv.classList.remove('wv-hidden');
    } else {
        hiddenWebviews.add(idx);
        wv.classList.add('wv-hidden');
    }
    updateGrid();
    pollStatus();
}

function allToggleHide() {
    const allHidden = profiles.every((_, i) => hiddenWebviews.has(i) || !document.getElementById(`wv-${i}`));
    for (let i = 0; i < profiles.length; i++) {
        const wv = document.getElementById(`wv-${i}`);
        if (!wv) continue;
        if (allHidden) {
            hiddenWebviews.delete(i);
            wv.classList.remove('wv-hidden');
        } else {
            hiddenWebviews.add(i);
            wv.classList.add('wv-hidden');
        }
    }
    updateGrid();
    pollStatus();
}

async function allRestart() {
    for (let i = 0; i < profiles.length; i++) {
        await window.api.unregisterWebview(i);
        removeWebview(i);
    }
    for (let i = 0; i < profiles.length; i++) {
        await createWebview(i);
    }
    setTimeout(pollStatus, 600);
}

function minimize() { window.api.minimize(); }
function maximize() { window.api.maximize(); }
function hideWin() { window.api.hide(); }

let controllerOpen = localStorage.getItem('controllerOpen') !== '0';
let logOverlayWidth = 0;
let logOverlayHeight = 0;
let logOverlayLeft = null;
let logOverlayTop = null;
function captureLogOverlaySize() {
  const area = document.getElementById('log-area');
  if (!area) return;
  if (area.offsetWidth > 0) {
    logOverlayWidth = area.offsetWidth;
    logOverlayHeight = area.offsetHeight;
  }
}
function applyLogOverlaySize() {
  const area = document.getElementById('log-area');
  if (!area) return;
  if (logOverlayWidth > 0) area.style.width = logOverlayWidth + 'px';
  if (logOverlayHeight > 0) area.style.height = logOverlayHeight + 'px';
  if (logOverlayLeft !== null && logOverlayTop !== null) {
    area.style.left = logOverlayLeft + 'px';
    area.style.top = logOverlayTop + 'px';
    area.style.right = 'auto';
    area.style.bottom = 'auto';
  }
}
// Kéo di chuyển #log-area khi controller ở trạng thái thu gọn (overlay fixed)
function initLogOverlayDrag() {
  const area = document.getElementById('log-area');
  if (!area || area._xolaDragInit) return;
  area._xolaDragInit = true;
  let drag = null;
  area.style.cursor = 'grab';
  area.addEventListener('mousedown', (e) => {
    if (!document.getElementById('bottom-bar').classList.contains('controller-collapsed')) return;
    if (e.target.closest('a')) return;
    drag = { x: e.clientX, y: e.clientY, left: area.offsetLeft, top: area.offsetTop };
    area.style.cursor = 'grabbing';
    area.style.userSelect = 'none';
    e.preventDefault();
  });
  document.addEventListener('mousemove', (e) => {
    if (!drag) return;
    logOverlayLeft = Math.max(0, drag.left + (e.clientX - drag.x));
    logOverlayTop = Math.max(0, drag.top + (e.clientY - drag.y));
    area.style.left = logOverlayLeft + 'px';
    area.style.top = logOverlayTop + 'px';
    area.style.right = 'auto';
    area.style.bottom = 'auto';
    localStorage.setItem('logOverlayPos', JSON.stringify([logOverlayLeft, logOverlayTop]));
  });
  document.addEventListener('mouseup', () => {
    if (!drag) return;
    drag = null;
    area.style.cursor = 'grab';
    area.style.userSelect = '';
  });
}
function toggleController() {
  controllerOpen = !controllerOpen;
  localStorage.setItem('controllerOpen', controllerOpen ? '1' : '0');
  const bb = document.getElementById('bottom-bar');
  const btn = document.getElementById('btn-controller');
  if (!controllerOpen) {
    captureLogOverlaySize();
    applyLogOverlaySize();
    initLogOverlayDrag();
  }
  bb.classList.toggle('controller-collapsed', !controllerOpen);
  btn.textContent = controllerOpen ? '▼' : '▲';
  btn.title = controllerOpen ? 'Thu gọn controller' : 'Mở controller';
}
document.addEventListener('DOMContentLoaded', () => {
  const bb = document.getElementById('bottom-bar');
  const btn = document.getElementById('btn-controller');
  if (bb && btn) {
    const savedPos = (() => { try { const v = JSON.parse(localStorage.getItem('logOverlayPos') || 'null'); return Array.isArray(v) && v.length === 2 ? v : null; } catch { return null; } })();
    if (savedPos) {
      logOverlayLeft = savedPos[0];
      logOverlayTop = savedPos[1];
    }
    if (!controllerOpen) {
      captureLogOverlaySize();
      applyLogOverlaySize();
      initLogOverlayDrag();
    }
    bb.classList.toggle('controller-collapsed', !controllerOpen);
    btn.textContent = controllerOpen ? '▼' : '▲';
  }
});

// ── Profile CRUD ──

let editingIdx = -1;

function showProfileModal(idx) {
    editingIdx = idx >= 0 ? idx : -1;
    document.getElementById('modal-title').textContent = editingIdx >= 0 ? 'Sửa Profile' : 'Thêm Profile';
    document.getElementById('modal-uid').value = editingIdx >= 0 ? profiles[editingIdx].discordUserId : '';
    document.getElementById('profile-modal').classList.add('show');
    document.getElementById('modal-save').onclick = saveProfile;
}

function closeProfileModal() {
    document.getElementById('profile-modal').classList.remove('show');
}

async function saveProfile() {
    const discordUserId = document.getElementById('modal-uid').value.trim();
    if (!discordUserId) return;
    if (editingIdx >= 0) {
        profiles = await window.api.updateProfile(editingIdx, { discordUserId });
    } else {
        profiles = await window.api.addProfile({ discordUserId });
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
    'spawnCooldown', 'fishCooldown', 'swapCooldown',
    'typoChance', 'skipCycleChance', 'naturalPauseChance',
    'naturalPauseMin', 'naturalPauseMax',
    'cooldownVarianceMin', 'cooldownVarianceMax',
    'sessionBreakMin', 'sessionBreakMax', 'sessionBreakDurationMin', 'sessionBreakDurationMax',
    'humanTypeMean', 'humanTypeStd', 'humanTypeMin', 'humanTypeMax',
    'humanMoveStepsMin', 'humanMoveStepsMax',
    'captchaBanWaitMs', 'staleCaptchaSkipMs',
    'autoSolveCaptchaDelay',
    'battleCooldown', 'battleMoveSelection',
    'battleAutoHeal',
    'autoCaptcha', 'autoCaptchaMaxAttempts',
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
        if (!el) continue;
        if (el.type === 'checkbox') {
            el.checked = !!s[k];
        } else {
            el.value = s[k] !== null && s[k] !== undefined ? s[k] : '';
        }
    }
    lockScreenEnabled = !!s.lockScreenEnabled;
    autoBreak = s.autoBreak !== undefined ? !!s.autoBreak : true;
    discordNotify = !!s.discordNotify;
    telegramNotify = !!s.telegramNotify;
    const cbLock = document.getElementById('set-lock-screen');
    if (cbLock) cbLock.checked = lockScreenEnabled;
    const cbBreak = document.getElementById('set-auto-break');
    if (cbBreak) cbBreak.checked = autoBreak;
    updateNotifyBtns();
    const sel = document.getElementById('test-captcha-profile');
    if (sel) {
        sel.innerHTML = profiles.map((p, i) => `<option value="${i}">${p.name}</option>`).join('');
    }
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

async function testTelegramCaptcha() {
    const btn = document.getElementById('btn-test-telegram-captcha');
    btn.textContent = '⏳...';
    btn.disabled = true;
    const sel = document.getElementById('test-captcha-profile');
    const idx = parseInt(sel?.value);
    const profile = profiles[idx];
    if (!profile) {
        alert('❌ Vui lòng chọn profile');
        btn.textContent = '🧪 Test Captcha';
        btn.disabled = false;
        return;
    }
    const botToken = document.getElementById('set-telegramBotToken')?.value.trim();
    const chatId = document.getElementById('set-telegramChatId')?.value.trim();
    const result = await window.api.testTelegramCaptcha({ botToken, chatId, profileName: profile.name, discordUserId: profile.discordUserId });
    btn.textContent = '🧪 Test Captcha';
    btn.disabled = false;
    if (result.success) {
        alert('✅ Test Captcha Telegram thành công!');
    } else {
        alert('❌ Telegram captcha thất bại:\n' + (result.error || 'Lỗi không xác định'));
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
        if (el.type === 'checkbox') {
            data[k] = el.checked;
        } else if (el.type === 'number') {
            data[k] = parseFloat(el.value) || 0;
        } else if (el.tagName === 'SELECT') {
            data[k] = el.value;
        } else {
            data[k] = el.value.trim();
        }
    }
    data.discordNotify = discordNotify;
    data.telegramNotify = telegramNotify;
    data.lockScreenEnabled = lockScreenEnabled;
    data.autoBreak = autoBreak;
    await window.api.saveSettings(data);
    closeSettingsModal();
}

// Scroll ngang khu vực Controller → Profiles bằng con lăn chuột (mặc định wheel scroll dọc)
document.getElementById('section-profiles')?.addEventListener('wheel', (e) => {
    if (!e.deltaY) return;
    const body = e.currentTarget.querySelector('.section-body');
    if (!body) return;
    e.preventDefault();
    body.scrollLeft += e.deltaY;
}, { passive: false });

init();
