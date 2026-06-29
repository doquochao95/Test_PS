const CONFIG = {
    SPAWN_COMMAND: ';pokemon',
    FISH_COMMAND: ';fish',
    BATTLE_COMMAND: ';battle ',
    BATTLE_MOVE_SELECTION: 'first',
    BATTLE_AUTO_HEAL: true,
    COOLDOWN: {
        spawn: 10000,
        fish: 25000,
        battle: 30000,
    },
    CAPTCHA_BAN_WAIT_MS: 900000,  // Thời gian chờ khi bị ban captcha trước khi resume (ms)
    STALE_CAPTCHA_SKIP_MS: 10000, // Bỏ qua captcha cũ trong khoảng thời gian này sau khi hết ban (ms)
    LOG_FILE: './pokemeow.log',
    WEBHOOK_URL: '',              // URL webhook Discord để gửi thông báo
    DISCORD_NOTIFY: true,         // Bật/tắt gửi thông báo lên Discord
    TELEGRAM_NOTIFY: true,        // Bật/tắt gửi thông báo lên Telegram
    TELEGRAM_CAPTCHA_AUTO: true,  // Tự động nhận mã captcha qua reply Telegram
    TELEGRAM_BOT_TOKEN: '',       // Token bot Telegram
    TELEGRAM_CHAT_ID: '',         // Chat ID Telegram để gửi/nhận captcha
    ZALO_NOTIFY: true,            // Bật/tắt gửi thông báo lên Zalo
    ZALO_BOT_TOKEN: '',           // Zalo bot token (AppID:SecretKey)
    ZALO_CHAT_ID: '',             // Zalo chat ID để gửi tin nhắn
    TYPO_CHANCE: 0.04,            // Xác suất gõ sai (0-1) để giả lập hành vi người dùng
    SKIP_CYCLE_CHANCE: 0.12,      // Xác suất bỏ qua 1 chu kỳ spawn/fish (0-1)
    NATURAL_PAUSE_CHANCE: 0.25,   // Xác suất tạm dừng tự nhiên giữa các hành động (0-1)
    NATURAL_PAUSE_MIN: 2000,      // Thời gian tạm dừng tự nhiên tối thiểu (ms)
    NATURAL_PAUSE_MAX: 10000,     // Thời gian tạm dừng tự nhiên tối đa (ms)
    COOLDOWN_VARIANCE_MIN: 0.5,   // Hệ số biến động cooldown tối thiểu (VD: 0.5 = ngắn hơn 50%)
    COOLDOWN_VARIANCE_MAX: 2.5,   // Hệ số biến động cooldown tối đa (VD: 2.5 = dài hơn 150%)
    AUTO_BREAK: true,              // Bật/tắt tự động nghỉ giải lao
    SESSION_BREAK_MIN: 600000,    // Thời gian chạy tối thiểu trước khi nghỉ (ms)
    SESSION_BREAK_MAX: 1800000,   // Thời gian chạy tối đa trước khi nghỉ (ms)
    SESSION_BREAK_DURATION_MIN: 120000,  // Thời gian nghỉ tối thiểu (ms)
    SESSION_BREAK_DURATION_MAX: 600000,  // Thời gian nghỉ tối đa (ms)
    HUMAN_TYPE_MEAN: 350,         // Tốc độ gõ phím trung bình (ms)
    HUMAN_TYPE_STD: 120,          // Độ lệch chuẩn tốc độ gõ (ms)
    HUMAN_TYPE_MIN: 150,          // Tốc độ gõ tối thiểu (ms)
    HUMAN_TYPE_MAX: 700,          // Tốc độ gõ tối đa (ms)
    HUMAN_MOVE_STEPS_MIN: 10,     // Số bước di chuyển chuột tối thiểu khi click
    HUMAN_MOVE_STEPS_MAX: 25,     // Số bước di chuyển chuột tối đa khi click
};

function getMaxBall(rarity) {
    const low = (rarity || '').toLowerCase();
    if (low.includes('legendary') || low.includes('shiny') || low.includes('ultra rare')) return 'masterball';
    if (low.includes('super rare')) return 'ultraball';
    if (low.includes('rare') && !low.includes('ultra') && !low.includes('super')) return 'greatball';
    return 'pokeball';
}

const RARITY_COLORS = [
    ['legendary', 160, 7, 248],
    ['shiny', 255, 153, 204],
    ['super rare', 248, 244, 7],
    ['rare', 251, 138, 8],
    ['uncommon', 19, 181, 231],
    ['common', 8, 85, 251],
];

function colorByRarity(text, rarity) {
    const low = (rarity || '').toLowerCase();
    for (const [keyword, ...rgb] of RARITY_COLORS) {
        if (low.includes(keyword)) {
            return `\x1b[38;2;${rgb[0]};${rgb[1]};${rgb[2]}m${text}\x1b[0m`;
        }
    }
    return `\x1b[38;2;234;37;11m${text}\x1b[0m`;
}

function getMaxBallByBorderColor(borderLeftColor) {
    const match = (borderLeftColor || '').match(/hsla?\s*\(\s*([\d.]+)/i);
    if (!match) return 'masterball';
    const hue = parseFloat(match[1]);
    if (hue >= 170 && hue <= 250) return 'pokeball';
    if (hue >= 20 && hue <= 40) return 'greatball';
    if (hue >= 50 && hue <= 70) return 'ultraball';
    return 'masterball';
}

module.exports = { CONFIG, getMaxBall, getMaxBallByBorderColor, colorByRarity };
