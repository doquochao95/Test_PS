// ============================================================
// Tower simulation harness (REAL game formats)
// Flow: buff -> battle (normal) -> boss -> boss-defeated ->
//       gamble (Đánh Cược Độ Khó) -> buff -> ... -> end
// BOT side logic copied verbatim from src/main/xola.js, with
// the FIXED parsePlayerHealth ([\\s\\S] crosses newlines).
// Verifies: click only when CD==0, tick all on non-kill turns,
// only killer -1 on kill turns, reverse priority order,
// heal only when needHeal, buff picks 🟡 Thiên, phases detected.
// ============================================================

const CD_VALUES = [0, 2, 2, 2, null, null, null, null];
const BOSS_FLOORS = [3, 5];
const PLAYER_MAX = 5112;
const PLAYER_NAME = 'Thích Cúng Dường';

// ---------- GAME ----------
let game = { floor: 0, monsterHp: 0, monsterMax: 0, playerHp: PLAYER_MAX, isBoss: false, poison: 0, poisonDmg: 0 };
let msgEmbed = null;   // { full }
let msgPlain = '';     // non-embed bot message (tower end)
let msgButtons = [];

function detectPhase(text) {
    if (!text) return 'unknown';
    if (/Kết Thúc Luân Hồi Tháp/i.test(text)) return 'tower-end-win';
    if (/Ngã Xuống Luân Hồi Tháp/i.test(text)) return 'tower-end-lose';
    if (/Hạ Gục Boss/i.test(text)) return 'boss-defeated';
    if (/Đánh Cược Độ Khó/i.test(text) || /Chọn 1 trong 4 hướng/i.test(text) || /Rút Lui/i.test(text)) return 'boss-gamble';
    if (/Chọn độ khó/i.test(text)) return 'difficulty-select';
    const hasHp = /Trạng Thái/i.test(text) && /\d+\s*\/\s*\d+/.test(text);
    if (hasHp && /💀\s*BOSS|BOSS\s*T\d+/i.test(text)) return 'boss-battle';
    if (hasHp) return 'battle';
    if (/Chọn 1 cổng|Càng hiếm buff càng mạnh|Buffs:|Phàm|Huyền/i.test(text)) return 'buff';
    return 'unknown';
}

// FIXED version (from xola.js): dùng [\s\S]+? để qua newline
function parsePlayerHealth(text) {
    let m = text.match(/Trạng Thái([\s\S]+?)\s+(\d+)\s*\/\s*(\d+)/);
    if (m) return { name: m[1].trim(), level: '?', hp: parseInt(m[2]), maxHp: parseInt(m[3]) };
    m = text.match(/\n\s*(.+?)\s*Lv\.(\d+)\s*\n\s*(\d+)\s*\/\s*(\d+)/);
    if (m) return { name: m[1].trim(), level: m[2], hp: parseInt(m[3]), maxHp: parseInt(m[4]) };
    return null;
}

function setMessage(embedFull, buttons, plain) {
    msgEmbed = embedFull ? { full: embedFull } : null;
    msgButtons = buttons || [];
    msgPlain = plain || '';
}

function makeButton(label, fn) {
    const b = { label, disabled: false, click() { fn(b); } };
    return b;
}

const MONSTER_NAMES = ['Bất Tử Chi Vương', 'Xích Quỷ Trùng', 'Yêu Hồ Cửu Vĩ', 'Cự Viên Sơn Lâm', 'Quỷ Vương Băng Hỏa'];

function monsterName() {
    if (game.isBoss) return `BOSS T${game.floor} - THỦ HỘ LUÂN HỒI`;
    return MONSTER_NAMES[(game.floor - 1) % MONSTER_NAMES.length];
}
const pct = (hp, max) => Math.round(hp / max * 100);
const bar8 = (hp, max) => { const f = Math.max(0, Math.round(hp / max * 8)); return '🟩'.repeat(f) + '⬜'.repeat(8 - f); };

function battleButtons() {
    const btns = [
        makeButton('⚔️ Chiến đấu', () => applySkill('atk')),
        makeButton('👊 Kiếm Cơ Bản', () => applySkill(0)),
        makeButton('🗡️ Phá Giáp', () => applySkill(1)),
        makeButton('☠️ Kịch Độc', () => applySkill(2)),
        makeButton('🔮 Hộ Thuẫn', () => applySkill(3)),
        makeButton('🛡️ Kim Cương Phục Ma', () => applySkill(4)),
    ];
    if (game.isBoss) btns.splice(1, 0, makeButton('🏁 Kết thúc', () => applySkill('flee')));
    return btns;
}

function startFloor(floor) {
    game.floor = floor;
    game.isBoss = BOSS_FLOORS.includes(floor);
    game.monsterMax = game.isBoss ? 6200 : 2400 + floor * 300;
    game.monsterHp = game.monsterMax;
    game.poison = 0; game.poisonDmg = 0;
    game.playerHp = Math.min(Math.max(game.playerHp, 1), PLAYER_MAX);
    setBattleMessage();
}

function setBattleMessage() {
    const desc = [
        game.isBoss ? `💀 BOSS Luân Hồi Tháp — Tầng ${game.floor}` : `🌀 Luân Hồi Tháp — Tầng ${game.floor}`,
        '📊 Trạng Thái',
        `${PLAYER_NAME} ${game.playerHp}/${PLAYER_MAX} (${pct(game.playerHp, PLAYER_MAX)}%)`,
        `${bar8(game.playerHp, PLAYER_MAX)} 🗡️⏳2 ☠️✅ 🔮✅`,
        `⚔️ ATK: 1254-1537 🛡️ DEF: 985`,
        '',
        `${game.isBoss ? '💀' : '💪'} ${monsterName()} ${game.monsterHp}/${game.monsterMax} (${pct(game.monsterHp, game.monsterMax)}%)`,
        bar8(game.monsterHp, game.monsterMax),
        `⚔️ Diễn Biến`,
        `🚪 ${game.isBoss ? '🟡 Thiên' : '🔵 Linh'}`,
        `✨ 🩸 Hút Máu 8%`,
        `🩸 Hút Máu Luân Hồi: 8%`,
        `🌀 Buff Tích Lũy`,
        `✨ 💀 Sát Thương: +20%`,
        `✨ 🛡️ DEF: +50%`,
        `✨ 💥 Crit: +20%`,
        `⚡ Hiệu Ứng Đặc Biệt`,
        `🩸 Hút Máu: 8%`,
        `💡 Thắng boss = chọn tiếp tục hoặc kết thúc nhận FULL thưởng!`,
    ].join('\n');
    setMessage(desc, battleButtons());
}

function setBuffMessage(floor) {
    const desc = [
        `${PLAYER_NAME} — Chọn 1 cổng!`,
        '',
        `❤️ ${game.playerHp}/${PLAYER_MAX} (${pct(game.playerHp, PLAYER_MAX)}%) ${bar8(game.playerHp, PLAYER_MAX)}🟩🟩`,
        `⚔️ ATK: 1254-1537 🛡️ DEF: 985`,
        `🌀 Buffs: ${Math.min(3, floor)}`,
        `🎁 Tầng ${floor - 1}: 💰 +${82 * (floor - 1)}🪙`,
        `🟢 Phàm | 🔵 Linh | 🟣 Huyền | 🟡 Thiên — Càng hiếm buff càng mạnh!`,
    ].join('\n');
    // 4 nút rarity random
    const rar = ['🟢 Phàm', '🔵 Linh', '🟣 Huyền', '🟡 Thiên'].sort(() => Math.random() - 0.5);
    setMessage(`🌀 Luân Hồi Tháp — Tầng ${floor}\n${desc}`, rar.map(r => makeButton(r, () => startFloor(floor))));
}

function setBossDefeatedMessage() {
    const desc = [
        `🎉 Hạ Gục Boss Tầng ${game.floor}!`,
        'Ngươi đã đánh bại boss! Giờ là lúc quyết định:',
        '',
        '⚔️ Tiếp Tục — Chọn độ khó cho 10 tầng tiếp theo!',
        '🏆 Kết Thúc — Nhận TOÀN BỘ thưởng tích lũy an toàn!',
        '',
        `💰 Tích lũy: ${1855 + game.floor * 100}🪙`,
        '💎 Đá: SC:2 TC:0 CC:0',
        '🧩 Mảnh set: 0 loại',
        'Tiếp tục = đánh cược độ khó! Kết thúc = an toàn.',
    ].join('\n');
    setMessage(desc, [
        makeButton('⚔️ Tiếp Tục', () => setGambleMessage()),
        makeButton('🏆 Kết Thúc', () => setEndMessage(true)),
    ]);
}

function setGambleMessage() {
    const desc = [
        `🎲 Đánh Cược Độ Khó — Sau Tầng ${game.floor}`,
        '⚔️ Chọn 1 trong 4 hướng — độ khó bị ẩn!',
        '',
        '⬆️⬇️⬅️➡️ Mỗi hướng 1 độ khó khác nhau...',
        'Độ khó cao = thưởng nhân lên!',
        '',
        `💰 Tích lũy: ${2444 + game.floor * 100}🪙`,
        '🏃 Hoặc Rút Lui (10% thưởng)',
        '⬆️⬇️⬅️➡️ May mắn quyết định tất cả!',
    ].join('\n');
    setMessage(desc, [
        ...['⬆️', '⬇️', '⬅️', '➡️'].map(d => makeButton(d, () => setBuffMessage(game.floor + 1))),
        makeButton('🏃 Rút Lui', () => setEndMessage(false)),
    ]);
}

function setEndMessage(win) {
    setMessage(null, [], win
        ? `🏆 Kết Thúc Luân Hồi Tháp!\nNhận TOÀN BỘ thưởng tích lũy:\n💰 20.320 🪙\n💎 9x Đá Sơ Cấp\n💎 2x Đá Trung Cấp\n\n⭐ +60 Điểm Luân Hồi\nKhôn ngoan! Biết điểm dừng là nghệ thuật.`
        : `💀 Ngã Xuống Luân Hồi Tháp!\nNhận 10% thưởng tích lũy:\n💰 4.047 🪙\n💎 1x Đá Trung Cấp\n\n⭐ +80 Điểm Luân Hồi\nMọi thứ khác... tan thành mây khói.`);
}

function applySkill(skill) {
    if (skill === 3) game.playerHp = Math.min(PLAYER_MAX, game.playerHp + 1200);
    else if (skill === 2) { game.monsterHp -= 650; game.poison = 2; game.poisonDmg = 300; }
    else if (skill === 1) game.monsterHp -= 900;
    else if (skill === 0) game.monsterHp -= 500;
    else if (skill === 4) game.monsterHp -= 1500;
    else if (skill === 'atk') game.monsterHp -= 350;
    if (game.poison > 0) { game.monsterHp -= game.poisonDmg; game.poison--; }
    console.log(`[SIM] 💥 ${typeof skill === 'number' ? 'skill_' + skill : skill} → monster ${Math.max(0, game.monsterHp)}/${game.monsterMax}`);
    if (game.monsterHp <= 0) {
        game.monsterHp = 0;
        console.log(`[SIM] 🏁 ${game.isBoss ? 'BOSS' : 'Quái'} tầng ${game.floor} CHẾT`);
        if (game.isBoss) setBossDefeatedMessage();
        else setBuffMessage(game.floor + 1);
        return;
    }
    game.playerHp = Math.max(1, game.playerHp - 850);
    if (game.playerHp === 1 && !game.isBoss) game.playerHp = 3000;
    setBattleMessage();
}

// ---------- BOT (copy từ xola.js) ----------
let towerCds = new Array(8).fill(0);
let lastInfo = null;

function byCooldownStatic(allBtns, order, cds, cdValues, healIdx) {
    const hi = healIdx == null ? -1 : healIdx;
    for (let i = 0; i < order.length; i++) {
        const idx = order[i];
        if (cdValues[idx] == null) continue;
        if (!allBtns[idx]) continue;
        if (idx !== hi && allBtns[idx].disabled) return -1;
        if (allBtns[idx].disabled) continue;
        if (cds[idx] > 0) continue;
        allBtns[idx].click();
        cds[idx] = cdValues[idx];
        return idx;
    }
    return -1;
}

function clickTowerButton(needHeal) {
    const allBtns = [];
    for (let bi = 1; bi < msgButtons.length; bi++) allBtns.push(msgButtons[bi]);
    const cds = towerCds.slice();
    const healIdx = allBtns.length >= 4 ? 3 : -1;
    const order = [];
    if (needHeal && healIdx >= 0) order.push(healIdx);
    for (let oi = CD_VALUES.length - 1; oi >= 0; oi--) if (oi !== healIdx) order.push(oi);
    const idx = byCooldownStatic(allBtns, order, cds, CD_VALUES, healIdx);
    return { idx, cds };
}

function clickTowerBossButton(needHeal) {
    const allBtns = [];
    for (let bi = 2; bi < msgButtons.length; bi++) allBtns.push(msgButtons[bi]);
    const cds = towerCds.slice();
    const healIdx = allBtns.length >= 4 ? 3 : -1;
    const order = [];
    if (needHeal && healIdx >= 0) order.push(healIdx);
    for (let oi = CD_VALUES.length - 1; oi >= 0; oi--) if (oi !== healIdx) order.push(oi);
    const idx = byCooldownStatic(allBtns, order, cds, CD_VALUES, healIdx);
    return { idx, cds };
}

function selectBuff() {
    const btns = msgButtons;
    if (btns.length < 2) return null;
    const priorities = [
        { text: '🟡', score: 4 }, { text: 'Thiên', score: 4 },
        { text: '🟣', score: 3 }, { text: 'Huyền', score: 3 },
        { text: '🔵', score: 2 }, { text: 'Linh', score: 2 },
        { text: '🟢', score: 1 }, { text: 'Phàm', score: 1 },
    ];
    let bestScore = -1, bestBtnIndex = -1;
    for (let i = 0; i < btns.length; i++) {
        if (btns[i].disabled) continue;
        let score = 0;
        for (const p of priorities) if (btns[i].label.includes(p.text)) score = Math.max(score, p.score);
        if (score >= bestScore) { bestScore = score; bestBtnIndex = i; }
    }
    if (bestBtnIndex >= 0) { btns[bestBtnIndex].click(); return { index: bestBtnIndex, text: btns[bestBtnIndex].label }; }
    return null;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

// ---------- ASSERTIONS ----------
const clickLog = [];
const killLog = [];
const errors = [];
const buffChoices = [];

function assert(cond, msg) {
    if (cond) console.log(`  ✅ ${msg}`);
    else { errors.push(msg); console.log(`  ❌ ${msg}`); }
}

function reset() {
    game = { floor: 0, monsterHp: 0, monsterMax: 0, playerHp: PLAYER_MAX, isBoss: false, poison: 0, poisonDmg: 0 };
    towerCds = new Array(8).fill(0);
    lastInfo = null;
    msgEmbed = null; msgPlain = ''; msgButtons = [];
    clickLog.length = 0; killLog.length = 0; buffChoices.length = 0;
}

// Chạy main loop bot. userDecision(phase): 'continue'|'end'|'dir'|'run'|null (null = timeout)
async function runBot(userDecision, waitMs = 250) {
    const t0 = Date.now();
    while (Date.now() - t0 < 60000) {
        const phase = detectPhase(msgEmbed ? msgEmbed.full : '');
        const msgPhase = detectPhase(msgPlain);
        if (msgPhase === 'tower-end-win' || msgPhase === 'tower-end-lose') {
            console.log(`[TOWER] ${msgPhase === 'tower-end-win' ? '🏆 Kết Thúc Luân Hồi Tháp!' : '💀 Ngã Xuống Luân Hồi Tháp!'}`);
            return msgPhase;
        }
        console.log(`[TOWER] Phase: ${phase}`);

        if (phase === 'buff') {
            const r = selectBuff();
            if (r) { buffChoices.push(r.text); console.log(`[TOWER] ✅ Đã chọn buff: ${r.text} (index ${r.index})`); }
            continue;
        }

        if (phase === 'battle' || phase === 'boss-battle') {
            const isBoss = phase === 'boss-battle';
            console.log(`[TOWER] ${isBoss ? '💀 BOSS' : '⚔️'} Bắt đầu battle tầng ${game.floor}...`);
            const bt0 = Date.now();
            let lastClicked = -1, tickAllCount = 0, clickCount = 0;
            while (Date.now() - bt0 < 30000) {
                const bText = msgEmbed ? msgEmbed.full : '';
                const bPhase = detectPhase(bText);
                const bMsgPhase = detectPhase(msgPlain);
                const battleEnded = bMsgPhase === 'tower-end-win' || bMsgPhase === 'tower-end-lose';
                if (battleEnded || bPhase === 'buff' || bPhase === 'boss-defeated') {
                    if (lastClicked >= 0) {
                        const before = towerCds.slice();
                        if (towerCds[lastClicked] > 0) towerCds[lastClicked]--;
                        console.log(`[TOWER] Dứt điểm: skill ${lastClicked} giảm CD ${before.join(',')} → ${towerCds.join(',')}`);
                        killLog.push({ skill: lastClicked, before, after: towerCds.slice() });
                    }
                    console.log(`[TOWER] ${isBoss ? '💀' : '⚔️'} ${bPhase === 'boss-defeated' ? '🎉 Hạ gục Boss!' : '🏆 Chiến thắng!'}`);
                    break;
                }
                if (bPhase === 'difficulty-select') break;

                if (lastClicked >= 0) {
                    const before = towerCds.join(',');
                    for (let j = 0; j < towerCds.length; j++) if (towerCds[j] > 0) towerCds[j] = Math.max(0, towerCds[j] - 1);
                    tickAllCount++;
                    console.log(`[TOWER] Tick all ${before} → ${towerCds.join(',')}`);
                }

                const info = parsePlayerHealth(bText);
                if (info && info.maxHp > 0) lastInfo = info;
                const needHeal = !!(lastInfo && (lastInfo.hp / lastInfo.maxHp) < 0.8);

                const clickRes = isBoss ? clickTowerBossButton(needHeal) : clickTowerButton(needHeal);
                const clicked = clickRes ? clickRes.idx : -1;
                if (clicked !== null && clicked !== -1) {
                    console.log(`[TOWER] ✅ Click skill ${clicked} (needHeal=${needHeal}) | CD: ${clickRes.cds.join(',')}`);
                    clickLog.push({ idx: clicked, needHeal, cdsBefore: towerCds.slice(), cdsAfter: clickRes.cds.slice() });
                    lastClicked = clicked;
                    clickCount++;
                    towerCds = clickRes.cds;
                }
            }
            assert(tickAllCount === clickCount - 1, `battle tầng ${game.floor}: #tickAll(${tickAllCount}) == #click-1(${clickCount - 1})`);
            continue;
        }

        if (phase === 'boss-defeated' || phase === 'boss-gamble') {
            console.log(`[TOWER] 🎉 Đợi user quyết định (${phase})...`);
            (msgEmbed ? msgEmbed.full : '').split('\n').filter(l => /💰|💎|🧩/.test(l)).forEach(l => console.log(`[TOWER] ${l.trim()}`));
            const decision = userDecision(phase);
            if (decision === 'timeout') {
                // Bot timeout: click nút CUỐI (Kết Thúc / Rút Lui)
                console.log(`[TOWER] ⏰ Timeout! Tự click nút cuối.`);
                msgButtons[msgButtons.length - 1].click();
            } else {
                await sleep(waitMs);
                if (decision === 'continue') msgButtons[0].click();
                else if (decision === 'end') msgButtons[1].click();
                else if (decision === 'dir') msgButtons[0].click();
                else if (decision === 'run') msgButtons[msgButtons.length - 1].click();
            }
            console.log(`[TOWER] → ${detectPhase(msgEmbed ? msgEmbed.full : '') || detectPhase(msgPlain)}`);
            continue;
        }

        if (phase === 'difficulty-select') {
            const r = selectBuff();
            if (r) { buffChoices.push(r.text); console.log(`[TOWER] 🎯 Đã chọn độ khó: ${r.text} (index ${r.index})`); }
            continue;
        }
        await sleep(rand(200, 300));
    }
    return 'timeout';
}

// ============================================================
// 1. UNIT: detectPhase với format real
// ============================================================
console.log('\n== UNIT: _towerDetectPhase (format real) ==');
assert(detectPhase('🏆 Kết Thúc Luân Hồi Tháp!\nNhận TOÀN BỘ...') === 'tower-end-win', 'tower-end-win');
assert(detectPhase('💀 Ngã Xuống Luân Hồi Tháp!\nNhận 10%...') === 'tower-end-lose', 'tower-end-lose');
assert(detectPhase('🎉 Hạ Gục Boss Tầng 10!\nNgươi đã đánh bại boss!') === 'boss-defeated', 'boss-defeated');
assert(detectPhase('🎲 Đánh Cược Độ Khó — Sau Tầng 10\n⚔️ Chọn 1 trong 4 hướng') === 'boss-gamble', 'boss-gamble (Đánh Cược + 4 hướng)');
assert(detectPhase('🎯 CHỌN ĐỘ KHÓ\nCàng hiếm càng mạnh') === 'difficulty-select', 'difficulty-select');
assert(detectPhase('🌀 Luân Hồi Tháp — Tầng 4\n📊 Trạng Thái\nThích Cúng Dường 5112/5112 (100%)') === 'battle', 'battle (Trạng Thái + HP dòng kế)');
assert(detectPhase('💀 BOSS Luân Hồi Tháp — Tầng 10\n📊 Trạng Thái\nThích Cúng Dường 7668/10735 (71%)') === 'boss-battle', 'boss-battle (💀 BOSS)');
assert(detectPhase('🌀 Luân Hồi Tháp — Tầng 4\nThích Cúng Dường — Chọn 1 cổng!\n❤️ 5112/5112 (100%)') === 'buff', 'buff (Chọn 1 cổng, không Trạng Thái)');

console.log('\n== UNIT: parsePlayerHealth (fixed) ==');
{
    const info = parsePlayerHealth('🌀 Luân Hồi Tháp — Tầng 4\n📊 Trạng Thái\nThích Cúng Dường 5112/5112 (100%)\n🟩🟩 🗡️⏳2 ☠️✅\n\n💪 Bất Tử Chi Vương 960/960 (100%)');
    assert(info && info.hp === 5112 && info.maxHp === 5112, `đọc HP người chơi (${info && info.hp}/${info && info.maxHp}) — không phải monster`);
}
{
    const info = parsePlayerHealth('💀 BOSS Luân Hồi Tháp — Tầng 10\n📊 Trạng Thái\nThích Cúng Dường 7668/10735 (71%)');
    assert(info && info.hp === 7668 && info.maxHp === 10735, `đọc HP người chơi ở boss (${info && info.hp}/${info && info.maxHp})`);
}

// ============================================================
// 2. SCENARIO A: full tower, user chơi tiếp → gamble → ... → Kết Thúc
// ============================================================
console.log('\n== SCENARIO A: full tower (user điều khiển) ==');
reset();
setBuffMessage(1);
const resultA = await runBot(phase => {
    if (phase === 'boss-defeated') return game.floor >= 5 ? 'end' : 'continue'; // boss 5 → Kết Thúc
    if (phase === 'boss-gamble') return 'dir';
    return 'continue';
});
assert(resultA === 'tower-end-win', 'A: kết thúc bằng Kết Thúc Luân Hồi Tháp');

console.log('\n== ASSERTIONS (A) ==');
assert(clickLog.length > 0, `A: có ${clickLog.length} lượt click`);
let badCdClick = clickLog.filter(c => c.cdsBefore[c.idx] > 0).length;
assert(badCdClick === 0, `A: không click skill đang CD (found ${badCdClick})`);
let badRange = 0;
for (const c of clickLog) for (let j = 0; j < 8; j++) if (c.cdsAfter[j] < 0 || (CD_VALUES[j] != null && c.cdsAfter[j] > CD_VALUES[j])) badRange++;
assert(badRange === 0, `A: CD trong [0, cdValues] (found ${badRange})`);
let badHeal = clickLog.filter(c => c.idx === 3 && !c.needHeal).length;
assert(badHeal === 0, `A: Hộ Thuẫn chỉ dùng khi needHeal (found ${badHeal})`);
let badOrder = 0;
for (const c of clickLog) {
    const b = c.cdsBefore;
    if (c.idx === 2 && c.needHeal && CD_VALUES[3] != null && b[3] <= 0) badOrder++;
    if (c.idx === 1 && (b[2] <= 0 || (c.needHeal && CD_VALUES[3] != null && b[3] <= 0))) badOrder++;
    if (c.idx === 0 && (b[2] <= 0 || b[1] <= 0 || (c.needHeal && CD_VALUES[3] != null && b[3] <= 0))) badOrder++;
}
assert(badOrder === 0, `A: ưu tiên ngược đúng (found ${badOrder})`);
let badKill = 0;
for (const k of killLog) {
    let changed = 0;
    for (let j = 0; j < 8; j++) if (k.before[j] !== k.after[j]) changed++;
    if (changed !== 1 || k.after[k.skill] !== k.before[k.skill] - 1) badKill++;
}
assert(badKill === 0, `A: dứt điểm chỉ skill dứt điểm giảm đúng 1 (${killLog.length} lần, found ${badKill})`);
let badBuff = buffChoices.filter(t => !/Thiên/.test(t)).length;
assert(badBuff === 0, `A: buff luôn chọn 🟡 Thiên (${buffChoices.length} lần, found ${badBuff})`);

// ============================================================
// 3. SCENARIO B: boss-defeated → user không quyết định → timeout tự Kết Thúc
// ============================================================
console.log('\n== SCENARIO B: boss-defeated timeout → auto Kết Thúc ==');
reset();
game.floor = 3; game.isBoss = true; game.monsterMax = 6200; game.monsterHp = 0;
setBossDefeatedMessage();
const resultB = await runBot(() => 'timeout');
assert(resultB === 'tower-end-win', `B: timeout tự click Kết Thúc → end-win (got ${resultB})`);

// ============================================================
// 4. SCENARIO C: gamble → user Rút Lui → Ngã Xuống
// ============================================================
console.log('\n== SCENARIO C: gamble Rút Lui → Ngã Xuống ==');
reset();
game.floor = 3; game.isBoss = true;
setGambleMessage();
const resultC = await runBot(phase => phase === 'boss-gamble' ? 'run' : 'timeout');
assert(resultC === 'tower-end-lose', `C: Rút Lui → Ngã Xuống Luân Hồi Tháp (got ${resultC})`);

// ============================================================
console.log('\n== TỔNG KẾT ==');
if (errors.length === 0) {
    const healUsed = clickLog.filter(c => c.idx === 3).length;
    console.log(`🎉 TẤT CẢ PASS — ${clickLog.length} lượt click, ${killLog.length} lần dứt điểm, ${healUsed} lần Hộ Thuẫn`);
} else {
    console.log(`💥 ${errors.length} LỖI:`);
    errors.forEach(e => console.log(`  - ${e}`));
    process.exit(1);
}
