const { Client, GatewayIntentBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

const TOKEN = 'MTUzMTg2MzUwMDcyMzMyNzEwNw.G2PYW3.RYMvtNdHQVERMAfQDGBhIz2LiolHb_y4FJ_GBU';
const CHANNEL_ID = '1531612687560212523';

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent] });
let autoInterval = null;

client.once('ready', () => {
    console.log(`✅ Bot ${client.user.tag} đã sẵn sàng!`);
    console.log(`📢 Dùng lệnh !testgift để gửi 1 gift`);
    console.log(`📢 Dùng lệnh !autogift <số_giây> để spam gift tự động`);
    console.log(`📢 Dùng lệnh !luanhoi để mô phỏng Luân Hồi Tháp`);
    console.log(`📢 Dùng lệnh !quest để gửi câu hỏi Quiz`);
    console.log(`📢 Dùng lệnh !stop để dừng spam`);
});

// ===================== LUÂN HỒI THÁP MÔ PHỎNG =====================
// Format embed bám sát game REAL (theo mô tả của user):
//  - Buff:   "🌀 Luân Hồi Tháp — Tầng n" + "Chọn 1 cổng!" (KHÔNG có 📊 Trạng Thái), 4 nút rarity random
//  - Battle: "🌀 Luân Hồi Tháp — Tầng n" + "📊 Trạng Thái" (1 dòng) rồi "Tên hp/max (pct%)" ở dòng kế
//            button: [⚔️ Chiến đấu, 👊 Kiếm Cơ Bản, 🗡️ Phá Giáp, ☠️ Kịch Độc, 🔮 Hộ Thuẫn, 🛡️ Kim Cương Phục Ma]
//  - Boss:   "💀 BOSS Luân Hồi Tháp — Tầng 10", quái "BOSS T10 - THỦ HỘ..."
//            button: [⚔️, 🏁 Kết thúc, 👊, 🗡️, ☠️, 🔮, 🛡️]  (kết thúc xen giữa 0 và 1)
//  - Hạ gục boss: "🎉 Hạ Gục Boss Tầng n!" button [⚔️ Tiếp Tục, 🏆 Kết Thúc]
//  - Đánh cược:   "🎲 Đánh Cược Độ Khó — Sau Tầng n" + "Chọn 1 trong 4 hướng" button 4 hướng + 🏃 Rút Lui
//  - Kết thúc: tin nhắn KHÔNG embed "🏆 Kết Thúc Luân Hồi Tháp!" / "💀 Ngã Xuống Luân Hồi Tháp!"
const TOWER = {
    BOSS_FLOORS: [3, 5],
    PLAYER_MAX: 5112,
    PLAYER_NAME: 'Thích Cúng Dường',
};
let tower = {
    active: false,
    floor: 0,
    monsterHp: 0,
    monsterMax: 0,
    playerHp: 0,
    isBoss: false,
    poison: 0,
    poisonDmg: 0,
    claimed: 0,
    cd: [0, 0, 0, 0, 0],
};

const MONSTER_NAMES = ['Bất Tử Chi Vương', 'Xích Quỷ Trùng', 'Yêu Hồ Cửu Vĩ', 'Cự Viên Sơn Lâm', 'Quỷ Vương Băng Hỏa'];
const BUFF_RARITIES = ['🟢 Phàm', '🔵 Linh', '🟣 Huyền', '🟡 Thiên'];

// Cooldown riêng (tick Node-side), bằng thời gian thực của game
const TOWER_CD = { 0: 0, 1: 2, 2: 2, 3: 2, 4: null };
// Icon + input index cho 4 skill chiến đấu (loại 👊 = attack_0)
const TOWER_SKILLS = [
    { icon: '🗡️', idx: 1 }, // Phá Giáp
    { icon: '☠️', idx: 2 }, // Kịch Độc
    { icon: '🔮', idx: 3 }, // Hộ Thuẫn
    { icon: '🛡️', idx: 4 }, // Kim Cương Phục Ma
];

function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
}

function hpBar8(hp, max) {
    if (!max) return '';
    const f = Math.max(0, Math.round(hp / max * 8));
    return '🟩'.repeat(f) + '⬜'.repeat(8 - f);
}
function pct(hp, max) { return Math.round(hp / max * 100); }

function towerCdStatus() {
    const parts = [];
    for (const s of TOWER_SKILLS) {
        const val = TOWER_CD[s.idx] == null ? null : tower.cd[s.idx];
        parts.push(val > 0 ? `${s.icon}⏳${val}` : `${s.icon}✅`);
    }
    return parts.join(' ');
}

function towerMonsterName() {
    if (tower.isBoss) return `BOSS T${tower.floor} - THỦ HỘ LUÂN HỒI`;
    return `${MONSTER_NAMES[(tower.floor - 1) % MONSTER_NAMES.length]}`;
}

function towerBuffEmbed(floor) {
    // 4 nút rarity random — main bot ưu tiên chọn hiếm nhất (từ phải qua trái)
    const rarities = shuffle([...BUFF_RARITIES]);
    const rows = rarities.map((label, i) => new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`tower_buff_${i}`).setLabel(label)
            .setStyle([ButtonStyle.Success, ButtonStyle.Primary, ButtonStyle.Secondary, ButtonStyle.Danger][i])
    ));
    const embed = new EmbedBuilder().setColor(0x9b59b6).setTitle(`🌀 Luân Hồi Tháp — Tầng ${floor}`)
        .setDescription([
            `${TOWER.PLAYER_NAME} — Chọn 1 cổng!`,
            '',
            `❤️ ${tower.playerHp}/${TOWER.PLAYER_MAX} (${pct(tower.playerHp, TOWER.PLAYER_MAX)}%) ${hpBar8(tower.playerHp, TOWER.PLAYER_MAX)}🟩🟩`,
            `⚔️ ATK: 1254-1537 🛡️ DEF: 985`,
            `🌀 Buffs: ${Math.min(3, floor)}`,
            `🎁 Tầng ${floor - 1}: 💰 +${82 * (floor - 1)}🪙`,
            `🟢 Phàm | 🔵 Linh | 🟣 Huyền | 🟡 Thiên — Càng hiếm buff càng mạnh!`,
        ].join('\n'));
    return { embeds: [embed], components: rows };
}

function towerBattleEmbed(floor, isBoss) {
    const mName = towerMonsterName();
    const desc = [
        isBoss ? `💀 BOSS Luân Hồi Tháp — Tầng ${floor}` : `🌀 Luân Hồi Tháp — Tầng ${floor}`,
        '📊 Trạng Thái',
        `${TOWER.PLAYER_NAME} ${tower.playerHp}/${TOWER.PLAYER_MAX} (${pct(tower.playerHp, TOWER.PLAYER_MAX)}%)`,
        `${hpBar8(tower.playerHp, TOWER.PLAYER_MAX)} ${towerCdStatus()}`,
        `⚔️ ATK: 1254-1537 🛡️ DEF: 985`,
        '',
        `${isBoss ? '💀' : '💪'} ${mName} ${tower.monsterHp}/${tower.monsterMax} (${pct(tower.monsterHp, tower.monsterMax)}%)`,
        hpBar8(tower.monsterHp, tower.monsterMax),
        `⚔️ Diễn Biến`,
        `🚪 ${isBoss ? '🟡 Thiên' : '🔵 Linh'}`,
        `✨ 🩸 Hút Máu 8%`,
        `🩸 Hút Máu Luân Hồi: 8%`,
        `🌀 Buff Tích Lũy`,
        `✨ 💀 Sát Thương: +20%`,
        `✨ 🛡️ DEF: +50%`,
        `✨ 💥 Crit: +20%`,
        `✨ 🩸 Hút Máu: +8%`,
        `⚡ Hiệu Ứng Đặc Biệt`,
        `🩸 Hút Máu: 8%`,
        `💡 Thắng boss = chọn tiếp tục hoặc kết thúc nhận FULL thưởng!`,
    ].join('\n');
    const embed = new EmbedBuilder().setColor(isBoss ? 0xe74c3c : 0x2ecc71).setDescription(desc);
    // Button order: boss có 🏁 Kết thúc xen giữa 0 và 1 → main bot bỏ 2 nút đầu
    const btns = [
        ['⚔️ Chiến đấu', 'tower_atk_0'],
        ['👊 Kiếm Cơ Bản', 'tower_skill_0'],
        ['🗡️ Phá Giáp', 'tower_skill_1'],
        ['☠️ Kịch Độc', 'tower_skill_2'],
        ['🔮 Hộ Thuẫn', 'tower_skill_3'],
        ['🛡️ Kim Cương Phục Ma', 'tower_skill_4'],
    ];
    if (isBoss) btns.splice(1, 0, ['🏁 Kết thúc', 'tower_flee']);
    const rows = [];
    for (let i = 0; i < btns.length; i += 5) {
        rows.push(new ActionRowBuilder().addComponents(
            btns.slice(i, i + 5).map(([label, id]) =>
                new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(ButtonStyle.Primary))
        ));
    }
    return { embeds: [embed], components: rows };
}

function towerBossDefeatedEmbed() {
    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('tower_continue').setLabel('⚔️ Tiếp Tục').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId('tower_end').setLabel('🏆 Kết Thúc').setStyle(ButtonStyle.Danger),
    );
    const embed = new EmbedBuilder().setColor(0xf1c40f).setTitle(`🎉 Hạ Gục Boss Tầng ${tower.floor}!`)
        .setDescription([
            'Ngươi đã đánh bại boss! Giờ là lúc quyết định:',
            '',
            '⚔️ Tiếp Tục — Chọn độ khó cho 10 tầng tiếp theo!',
            '🏆 Kết Thúc — Nhận TOÀN BỘ thưởng tích lũy an toàn!',
            '',
            `💰 Tích lũy: ${tower.claimed}🪙`,
            '💎 Đá: SC:2 TC:0 CC:0',
            '🧩 Mảnh set: 0 loại',
            'Tiếp tục = đánh cược độ khó! Kết thúc = an toàn.',
        ].join('\n'));
    return { embeds: [embed], components: [row] };
}

function towerGambleEmbed() {
    const row = new ActionRowBuilder().addComponents(
        ['⬆️', '⬇️', '⬅️', '➡️'].map(d => new ButtonBuilder().setCustomId(`tower_dir_${d}`).setLabel(d).setStyle(ButtonStyle.Primary))
    );
    const row2 = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('tower_run').setLabel('🏃 Rút Lui (10% thưởng)').setStyle(ButtonStyle.Danger)
    );
    const embed = new EmbedBuilder().setColor(0xe67e22).setTitle(`🎲 Đánh Cược Độ Khó — Sau Tầng ${tower.floor}`)
        .setDescription([
            '⚔️ Chọn 1 trong 4 hướng — độ khó bị ẩn!',
            '',
            '⬆️⬇️⬅️➡️ Mỗi hướng 1 độ khó khác nhau...',
            'Độ khó cao = thưởng nhân lên!',
            '',
            `💰 Tích lũy: ${tower.claimed}🪙`,
            '🏃 Hoặc Rút Lui (10% thưởng)',
            '⬆️⬇️⬅️➡️ May mắn quyết định tất cả!',
        ].join('\n'));
    return { embeds: [embed], components: [row, row2] };
}

function towerEndText(win) {
    return win
        ? `🏆 Kết Thúc Luân Hồi Tháp!\nNhận TOÀN BỘ thưởng tích lũy:\n💰 ${tower.claimed} 🪙\n💎 9x Đá Sơ Cấp\n💎 2x Đá Trung Cấp\n\n⭐ +60 Điểm Luân Hồi\nKhôn ngoan! Biết điểm dừng là nghệ thuật.`
        : `💀 Ngã Xuống Luân Hồi Tháp!\nNhận 10% thưởng tích lũy:\n💰 ${Math.round(tower.claimed * 0.1)} 🪙\n💎 1x Đá Trung Cấp\n\n⭐ +80 Điểm Luân Hồi\nMọi thứ khác... tan thành mây khói.`;
}

function towerStartFloor(channel, floor) {
    tower.floor = floor;
    tower.isBoss = TOWER.BOSS_FLOORS.includes(floor);
    tower.monsterMax = tower.isBoss ? 6200 : 2400 + floor * 300;
    tower.monsterHp = tower.monsterMax;
    tower.poison = 0;
    tower.poisonDmg = 0;
    tower.claimed += 200;
    if (tower.playerHp < 1) tower.playerHp = Math.round(TOWER.PLAYER_MAX * 0.7);
    return channel.send(towerBattleEmbed(floor, tower.isBoss));
}

async function towerHandleBattleClick(interaction, id) {
    if (id === 'tower_flee') { await interaction.editReply({ content: towerEndText(false), embeds: [], components: [] }); tower.active = false; return; }
    const m = id.match(/tower_skill_(\d)/);
    const si = m ? +m[1] : -1;
    const TOWER_SKILL_NAMES = ['👊 Kiếm Cơ Bản', '🗡️ Phá Giáp', '☠️ Kịch Độc', '🔮 Hộ Thuẫn', '🛡️ Kim Cương Phục Ma'];
    // Mirror xola.js byCooldownStatic: skill đang CD (>0) → CHƯA tick + KHÔNG áp dụng hiệu ứng → báo chưa sẵn sàng
    if (si >= 0 && TOWER_CD[si] != null && tower.cd[si] > 0) {
        await interaction.followUp({
            embeds: [new EmbedBuilder().setColor(0xe67e22).setDescription(`⏳ **${TOWER_SKILL_NAMES[si]}** chưa sẵn sàng! Còn **${tower.cd[si]}** turn nữa...`)],
            ephemeral: true,
        });
        return;
    }
    // Tick chỉ khi thực sự click 1 skill hợp lệ (mirror: tick trong byCooldownStatic ngay trước khi click)
    for (let i = 0; i < tower.cd.length; i++) { if (tower.cd[i] > 0) tower.cd[i] = Math.max(0, tower.cd[i] - 1); }
    if (id === 'tower_skill_3') { tower.playerHp = Math.min(TOWER.PLAYER_MAX, tower.playerHp + 1200); }
    else if (id === 'tower_skill_2') { tower.monsterHp -= 650; tower.poison = 2; tower.poisonDmg = 300; }
    else if (id === 'tower_skill_1') { tower.monsterHp -= 900; }
    else if (id === 'tower_skill_0') { tower.monsterHp -= 500; }
    else if (id === 'tower_skill_4') { tower.monsterHp -= 1500; }
    else if (id === 'tower_atk_0') { tower.monsterHp -= 350; }
    if (tower.poison > 0) { tower.monsterHp -= tower.poisonDmg; tower.poison--; }

    console.log(`[SIM] 💥 ${id} → monster ${Math.max(0, tower.monsterHp)}/${tower.monsterMax}`);

    if (tower.monsterHp <= 0) {
        // Dứt điểm: set cd đầy cho skill dùng rồi giảm 1 (mirror xola.js _towerReduceCd — KHÔNG tick-all phụ cho kill)
        tower.monsterHp = 0;
        if (si >= 0 && TOWER_CD[si] != null) {
            tower.cd[si] = TOWER_CD[si] || 0;
            tower.cd[si] = Math.max(0, tower.cd[si] - 1);
        }
        console.log(`[SIM] 🏁 ${tower.isBoss ? 'BOSS' : 'Quái'} tầng ${tower.floor} 🧨 chết!`);
        if (tower.isBoss) await interaction.editReply(towerBossDefeatedEmbed());
        else await interaction.editReply(towerBuffEmbed(tower.floor + 1));
        return;
    }
    // Không chết: set cd cho skill vừa dùng (sau tick ở đầu lượt)
    if (si >= 0 && TOWER_CD[si] != null) tower.cd[si] = TOWER_CD[si] || 0;

    tower.playerHp = Math.max(1, tower.playerHp - 850);
    if (tower.playerHp === 1 && !tower.isBoss) tower.playerHp = 3000;
    await interaction.editReply(towerBattleEmbed(tower.floor, tower.isBoss));
}

// ===================== QUIZ MÔ PHỎNG =====================
// Format embed bám sát game REAL (theo HTML embed của game):
//  - Câu hỏi: title "CÂU HỎI NHANH!" + description "**câu hỏi**\nTrả lời đúng đầu tiên..." + footer "Gõ đáp án vào chat | 60s" (KHÔNG button)
//  - Kết quả: embed "⏰ HẾT GIỜ!" hoặc "🎉 CHÍNH XÁC!" + "Đáp án: ..." (KHÔNG button)
const QUIZ_QUESTIONS = [
    { q: 'Task trong C# đại diện cho gì?', a: 'tác vụ bất đồng bộ' },
];const QUIZ_PLAYER_NAMES = ['Thích Đập Vợ', 'Cao Thủ Làng Cá', 'Boss Nhỏ', 'Nghịch Thiên Ca'];

function quizQuestionEmbed(item) {
    return {
        embeds: [new EmbedBuilder()
            .setColor(0x3498db)
            .setTitle('CÂU HỎI NHANH!')
            .setDescription([
                `**${item.q}**`,
                '',
                'Trả lời đúng đầu tiên sẽ nhận thưởng! 💰',
            ].join('\n'))
            .setFooter({ text: 'Gõ đáp án vào chat | 60s để trả lời' })],
        _item: item,
    };
}

function quizResultEmbed(item, isTimeout) {
    const lines = isTimeout
        ? ['⏰ HẾT GIỜ!', 'Không ai trả lời đúng!', `Đáp án: **${item.a}**`]
        : ['🎉 CHÍNH XÁC!', `${QUIZ_PLAYER_NAMES[Math.floor(Math.random() * QUIZ_PLAYER_NAMES.length)]} trả lời đúng!`, `Đáp án: **${item.a}**`];
    return {
        embeds: [new EmbedBuilder()
            .setColor(isTimeout ? 0xe74c3c : 0x2ecc71)
            .setDescription(lines.join('\n'))],
    };
}

// ==================================================================

client.on('interactionCreate', async (interaction) => {
    if (!interaction.isButton()) return;
    if (interaction.customId.startsWith('tower_')) {
        await interaction.deferUpdate();
        const id = interaction.customId;
        if (id.startsWith('tower_buff_')) {
            console.log(`[SIM] 🌀 Chọn buff (${id}) → vào tầng ${tower.floor + 1}`);
            await towerStartFloor(interaction.channel, tower.floor + 1);
        } else if (id === 'tower_continue') {
            console.log(`[SIM] 🎲 Boss tiếp tục → đánh cược độ khó`);
            await interaction.editReply(towerGambleEmbed());
        } else if (id === 'tower_end') {
            console.log(`[SIM] 🏆 User Kết Thúc → kết thúc tháp`);
            tower.active = false;
            await interaction.editReply({ content: towerEndText(true), embeds: [], components: [] });
        } else if (id === 'tower_run') {
            console.log(`[SIM] 🏃 Rút Lui → ngã xuống (10%)`);
            tower.active = false;
            await interaction.editReply({ content: towerEndText(false), embeds: [], components: [] });
        } else if (id.startsWith('tower_dir_')) {
            console.log(`[SIM] 🎲 Chọn hướng ${id.replace('tower_dir_', '')} → buff tầng ${tower.floor + 1}`);
            await interaction.editReply(towerBuffEmbed(tower.floor + 1));
        } else {
            await towerHandleBattleClick(interaction, id);
        }
        return;
    }
    await interaction.deferUpdate();
    const embed = EmbedBuilder.from(interaction.message.embeds[0])
        .setColor(0x2ecc71);
    const disabled = ActionRowBuilder.from(interaction.message.components[0]);
    disabled.components[0].setDisabled(true).setLabel(`LỤM BỞI ${interaction.user.username}`);
    await interaction.editReply({ embeds: [embed], components: [disabled] });
});

function makeGift(name) {
    const stars = '★'.repeat(Math.floor(Math.random() * 3) + 2);
    const atk = Math.floor(Math.random() * 20) + 5;
    const crit = Math.floor(Math.random() * 15) + 2;
    const embed = new EmbedBuilder()
        .setColor(0xe67e22)
        .setTitle('💥 RƠI TRANG BỊ!')
        .setDescription([
            `🟡 **${name}**`,
            `🗡️ Vũ Khí — ${stars}`,
            '',
            '```AI NHANH TAY LỤM NÀO!```',
        ].join('\n'))
        .addFields({ name: '📊 Chỉ số', value: `⚔️+${atk}~${atk + 6} | 💥${crit}%` })
        .setTimestamp();
    const claim = new ButtonBuilder()
        .setCustomId('gift_' + Date.now())
        .setLabel('⏳ Đợi 2s')
        .setStyle(ButtonStyle.Primary)
        .setDisabled(true);
    const row = new ActionRowBuilder().addComponents(claim);
    return { embeds: [embed], components: [row], _btnId: claim.data.custom_id };
}

async function sendGift(channel, gift) {
    const msg = await channel.send({ embeds: gift.embeds, components: gift.components });
    setTimeout(async () => {
        try {
            const enabled = new ButtonBuilder()
                .setCustomId(gift._btnId)
                .setLabel('🤲 LỤM ĐỒ!')
                .setStyle(ButtonStyle.Primary)
                .setDisabled(false);
            const newRow = new ActionRowBuilder().addComponents(enabled);
            await msg.edit({ components: [newRow] });
        } catch (e) { console.error('Edit err:', e.message); }
    }, 2000);
}

const names = [
    'Song Kiếm Hắc Ám', 'Đại Đao Huyền Thoại', 'Cung Tên Ánh Sáng',
    'Trượng Pháp Sư', 'Khiên Bất Tử', 'Nhẫn Phong Ấn',
    'Áo Choàng Tàng Hình', 'Mũ Phù Thủy', 'Giày Tốc Hành',
    'Dây Chuyền Mệnh', 'Vòng Tay Sức Mạnh', 'Búa Chiến Lang'
];

client.on('messageCreate', async (message) => {
    if (message.content === '!testgift') {
        const gift = makeGift(names[Math.floor(Math.random() * names.length)]);
        await sendGift(message.channel, gift);
        console.log('✅ Đã gửi gift test!');
    }
    if (message.content.startsWith('!testgift ')) {
        const name = message.content.slice(10).trim();
        const gift = makeGift(name);
        await sendGift(message.channel, gift);
        console.log(`✅ Gift: ${name}`);
    }
    if (message.content.startsWith('!autogift')) {
        const sec = parseInt(message.content.split(' ')[1]) || 10;
        if (autoInterval) clearInterval(autoInterval);
        autoInterval = setInterval(async () => {
            try {
                const ch = await client.channels.fetch(CHANNEL_ID);
                if (ch) {
                    const gift = makeGift(names[Math.floor(Math.random() * names.length)]);
                    await sendGift(ch, gift);
                }
            } catch {}
        }, sec * 1000);
        await message.channel.send(`🤖 Đang spam gift mỗi ${sec}s tại <#${CHANNEL_ID}>`);
        console.log(`🤖 Auto gift mỗi ${sec}s`);
    }
    if (message.content === '!stop') {
        if (autoInterval) { clearInterval(autoInterval); autoInterval = null; }
        await message.channel.send('⏹ Đã dừng auto gift');
    }
    if (message.content === '!quest') {
        const item = QUIZ_QUESTIONS[Math.floor(Math.random() * QUIZ_QUESTIONS.length)];
        const q = quizQuestionEmbed(item);
        const qMsg = await message.channel.send({ embeds: q.embeds });
        console.log(`[SIM] ❓ Quiz: ${item.q}`);
        setTimeout(async () => {
            try {
                const isTimeout = Math.random() < 0.5;
                const editMode = Math.random() < 0.5;
                if (editMode) {
                    await qMsg.edit(quizResultEmbed(item, isTimeout));
                } else {
                    await message.channel.send(quizResultEmbed(item, isTimeout));
                }
                console.log(`[SIM] ${isTimeout ? '⏰ HẾT GIỜ' : '🎉 CHÍNH XÁC'} (${editMode ? 'edit tin cũ' : 'tin mới'}) — Đáp án: ${item.a}`);
            } catch (e) { console.error('Quiz result err:', e.message); }
        }, 3000);
    }
    if (message.content === '!luanhoi') {
        if (tower.active) { await message.channel.send('⚠️ Tháp đang chạy, dùng !towerstop trước'); return; }
        tower = { active: true, floor: 0, monsterHp: 0, monsterMax: 0, playerHp: TOWER.PLAYER_MAX, isBoss: false, poison: 0, poisonDmg: 0, claimed: 0, cd: [0, 0, 0, 0, 0] };
        console.log('[SIM] 🌀 Bắt đầu Luân Hồi Tháp');
        await message.channel.send(towerBuffEmbed(1));
    }
    if (message.content === '!towerstop') {
        tower.active = false;
        await message.channel.send('⏹ Đã dừng mô phỏng tháp');
    }
});

client.login(TOKEN);