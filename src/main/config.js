const CONFIG = {
    SPAWN_COMMAND: [';p', ';p r o g r a m', ';p r o p e r t y', ';p h o t o', ';p o w e r s h e l l', ';p a n'],
    FISH_COMMAND: [';f', ';f i l t e r', ';f o r m', ';f a n c y', ';f r o m', ';f i g m a'],
    BATTLE_COMMAND: [';b '],
    BATTLE_MOVE_SELECTION: 'first',
    BATTLE_AUTO_HEAL: true,
    COOLDOWN: {
        spawn: 10000,
        fish: 25000,
        battle: 30000,
        swap: 3000,
    },
    CAPTCHA_BAN_WAIT_MS: 900000,  // Thời gian chờ khi bị ban captcha trước khi resume (ms)
    STALE_CAPTCHA_SKIP_MS: 20000, // Bỏ qua captcha cũ trong khoảng thời gian này sau khi hết ban (ms) — 20s đủ 2 lần spawn đẩy captcha ra khỏi slice(-5)
    AUTO_SOLVE_CAPTCHA_DELAY: 3000,       // Thời gian delay cơ bản sau AI predict trước khi gõ captcha (ms), nhân với Cooldown Variance
    LOG_FILE: './poke.log',
    WEBHOOK_URL: '',              // URL webhook Discord để gửi thông báo
    DISCORD_NOTIFY: true,         // Bật/tắt gửi thông báo lên Discord
    TELEGRAM_NOTIFY: true,        // Bật/tắt gửi thông báo lên Telegram
    TELEGRAM_CAPTCHA_AUTO: true,  // Tự động nhận mã captcha qua reply Telegram
    AUTO_CAPTCHA: true,           // Tự động giải captcha bằng AI
    AUTO_CAPTCHA_MAX_ATTEMPTS: 2, // Số lần tối đa AI được phép thử giải captcha
    TELEGRAM_BOT_TOKEN: '',       // Token bot Telegram
    TELEGRAM_CHAT_ID: '',         // Chat ID Telegram để gửi/nhận captcha
    TYPO_CHANCE: 0.04,            // Xác suất gõ sai (0-1) để giả lập hành vi người dùng
    SKIP_CYCLE_CHANCE: 0.12,      // Xác suất bỏ qua 1 chu kỳ spawn/fish (0-1)
    NATURAL_PAUSE_CHANCE: 0.25,   // Xác suất tạm dừng tự nhiên giữa các hành động (0-1)
    NATURAL_PAUSE_MIN: 2000,      // Thời gian tạm dừng tự nhiên tối thiểu (ms)
    NATURAL_PAUSE_MAX: 10000,     // Thời gian tạm dừng tự nhiên tối đa (ms)
    COOLDOWN_VARIANCE_MIN: 0.5,   // Hệ số biến động cooldown tối thiểu
    COOLDOWN_VARIANCE_MAX: 2.0,   // Hệ số biến động cooldown tối đa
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
    const low = rarity.toLowerCase();
    if (low.includes('common') || low.includes('uncommon')) return 'pokeball';
    if (low.includes('super rare')) return 'ultraball';
    if (low.includes('rare')) return 'greatball';
    return 'masterball';
}

function hslToRgb(h, s, l) {
    h /= 360; s /= 100; l /= 100;
    let r, g, b;
    if (s === 0) {
        r = g = b = l;
    } else {
        const hue2rgb = (p, q, t) => {
            if (t < 0) t += 1;
            if (t > 1) t -= 1;
            if (t < 1/6) return p + (q - p) * 6 * t;
            if (t < 1/2) return q;
            if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
            return p;
        };
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        r = hue2rgb(p, q, h + 1/3);
        g = hue2rgb(p, q, h);
        b = hue2rgb(p, q, h - 1/3);
    }
    return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

function parseBorderColor(raw) {
    if (!raw) return null;
    const s = raw.replace(/\s/g, '');
    const hex = s.match(/^#?([0-9a-f]{6})$/i);
    if (hex) {
        return [parseInt(hex[1].slice(0, 2), 16), parseInt(hex[1].slice(2, 4), 16), parseInt(hex[1].slice(4, 6), 16)];
    }
    const rgb = s.match(/^rgba?\((\d+),(\d+),(\d+)/i);
    if (rgb) {
        return [parseInt(rgb[1], 10), parseInt(rgb[2], 10), parseInt(rgb[3], 10)];
    }
    const hsl = raw.match(/hsla?\(\s*([\d.]+(?:deg)?)\s*[, ]\s*([\d.]+)%\s*[, ]\s*([\d.]+)%\s*(?:[, ]\s*\/?\s*[\d.]+\s*)?\)/i);
    if (hsl) {
        return hslToRgb(parseFloat(hsl[1]), parseFloat(hsl[2]), parseFloat(hsl[3]));
    }
    return null;
}

function colorByBorder(text, borderLeftColor) {
    const rgb = parseBorderColor(borderLeftColor);
    if (rgb) {
        return `\x1b[38;2;${rgb[0]};${rgb[1]};${rgb[2]}m${text}\x1b[0m`;
    }
    return `\x1b[38;2;234;37;11m${text}\x1b[0m`;
}

function getMaxBallByBorderColor(borderLeftColor) {
    if (!borderLeftColor) return 'masterball';
    const s = borderLeftColor.replace(/\s/g, '');
    const rgb = s.match(/^rgba?\((\d+),(\d+),(\d+)/i);
    if (rgb) {
        const r = parseInt(rgb[1], 10), g = parseInt(rgb[2], 10), b = parseInt(rgb[3], 10);
        if ((r === 8 && g === 85 && b === 251) || (r === 19 && g === 181 && b === 231)) return 'pokeball';
        if (r === 251 && g === 138 && b === 8) return 'greatball';
        if (r === 248 && g === 244 && b === 7) return 'ultraball';
        return 'masterball';
    }
    const hsl = borderLeftColor.match(/hsla?\s*\(\s*([\d.]+)/i);
    if (hsl) {
        const hue = parseFloat(hsl[1]);
        if (hue >= 170 && hue <= 250) return 'pokeball';
        if (hue >= 20 && hue <= 40) return 'greatball';
        if (hue >= 50 && hue <= 70) return 'ultraball';
    }
    return 'masterball';
}

module.exports = { CONFIG, getMaxBall, getMaxBallByBorderColor, colorByBorder, hslToRgb };
