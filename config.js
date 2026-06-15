const path = require('path');
require('dotenv').config();

const ACC = process.env.ACC_ID || '1';

const CONFIG = {
    USER_DATA_DIR: path.resolve(`./pokemeow_user_data_${ACC}`),
    TARGET_URL: 'https://discord.com/channels/@me',
    SPAWN_COMMAND: ';pokemon',
    FISH_COMMAND: ';fish',
    COOLDOWN: {
        spawn: parseInt(process.env.SPAWN_COOLDOWN, 10) || 10000,
        fish: parseInt(process.env.FISH_COOLDOWN, 10) || 25000,
    },
    BALL_HIERARCHY: ['pokeball', 'greatball', 'ultraball', 'premierball', 'masterball'],
    CAPTCHA_BAN_WAIT_MS: 900000,
    STALE_CAPTCHA_SKIP_MS: 10000,
    LOG_FILE: path.resolve(`./pokemeow_${ACC}.log`),
    STATS_FILE: path.resolve(`./pokemeow_stats_${ACC}.json`),
    WEBHOOK_URL: process.env.POKEMEOW_WEBHOOK || '',
    DISCORD_USER_ID: process.env.DISCORD_USER_ID || '',
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN || '',
    TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID || '',
    POLL_INTERVAL_MS: 200,
    TYPO_CHANCE: 0.04,
    SKIP_CYCLE_CHANCE: 0.12,
    NATURAL_PAUSE_CHANCE: 0.25,
    NATURAL_PAUSE_MIN: 2000,
    NATURAL_PAUSE_MAX: 10000,
    COOLDOWN_VARIANCE_MIN: 0.5,
    COOLDOWN_VARIANCE_MAX: 2.5,
    SESSION_BREAK_MIN: 600000,
    SESSION_BREAK_MAX: 1800000,
    SESSION_BREAK_DURATION_MIN: 120000,
    SESSION_BREAK_DURATION_MAX: 600000,
    HUMAN_TYPE_MEAN: 350,
    HUMAN_TYPE_STD: 120,
    HUMAN_TYPE_MIN: 150,
    HUMAN_TYPE_MAX: 700,
    HUMAN_MOVE_STEPS_MIN: 10,
    HUMAN_MOVE_STEPS_MAX: 25,
};

function getMaxBall(rarity) {
    const low = (rarity || '').toLowerCase();
    if (low.includes('legendary') || low.includes('ultra rare')) return 'masterball';
    if (low.includes('shiny')) return 'premierball';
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

module.exports = { CONFIG, getMaxBall, colorByRarity };
