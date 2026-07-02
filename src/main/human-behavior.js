const fs = require('fs');
const path = require('path');
const { CONFIG } = require('./config');

let PROFILE = 'default';
let logFileStream = null;

function setProfile(name) {
    PROFILE = name;
    const logDir = path.dirname(CONFIG.LOG_FILE);
    fs.mkdirSync(logDir, { recursive: true });
    const logFileName = `pokemeow_${PROFILE}.log`;
    const logFilePath = path.resolve(logDir, logFileName);
    logFileStream = fs.createWriteStream(logFilePath, { flags: 'a' });
}

function ts() {
    return new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function log(...args) {
    const msg = `[${ts()}] [${PROFILE}] ${args.join(' ')}`;
    console.log(msg);
    if (logFileStream) logFileStream.write(msg + '\n');
}

function logConsole(...args) {
    const msg = `[${ts()}] [${PROFILE}] ${args.join(' ')}`;
    console.log(msg);
}

const rand = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
const delay = (ms) => new Promise(r => setTimeout(r, ms));

function gaussianRandom(mean, std, min, max) {
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    const val = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v) * std + mean;
    return Math.max(min || 50, Math.min(max || 1000, Math.round(val)));
}

async function humanType(page, text) {
    for (const ch of text) {
        if (Math.random() < CONFIG.TYPO_CHANCE) {
            const typoSet = 'abcdefghijklmnopqrstuvwxyz0123456789';
            const typo = typoSet[rand(0, typoSet.length - 1)];
            await page.keyboard.type(typo, {
                delay: gaussianRandom(CONFIG.HUMAN_TYPE_MEAN, CONFIG.HUMAN_TYPE_STD, CONFIG.HUMAN_TYPE_MIN, CONFIG.HUMAN_TYPE_MAX)
            });
            await delay(rand(200, 500));
            await page.keyboard.press('Backspace');
            await delay(rand(100, 300));
        }
        await page.keyboard.type(ch, {
            delay: gaussianRandom(CONFIG.HUMAN_TYPE_MEAN, CONFIG.HUMAN_TYPE_STD, CONFIG.HUMAN_TYPE_MIN, CONFIG.HUMAN_TYPE_MAX)
        });
    }
}

async function humanMove(page, locator) {
    try {
        const box = await locator.boundingBox();
        if (!box) return;
        const x = box.x + rand(5, Math.max(10, box.width - 5));
        const y = box.y + rand(5, Math.max(10, box.height - 5));
        await page.mouse.move(x, y, { steps: rand(CONFIG.HUMAN_MOVE_STEPS_MIN, CONFIG.HUMAN_MOVE_STEPS_MAX) });
        await delay(rand(200, 800));
        await page.mouse.move(x + rand(-3, 3), y + rand(-3, 3), { steps: rand(3, 6) });
    } catch { }
}

async function randomScroll(page) {
    if (Math.random() > 0.3) return;
    try {
        await page.evaluate(() => {
            const container = document.querySelector('[class*="scroller"]');
            if (container) container.scrollBy(0, (Math.random() - 0.5) * 100);
        });
        await delay(rand(200, 500));
    } catch { }
}

async function naturalPause() {
    if (Math.random() > CONFIG.NATURAL_PAUSE_CHANCE) return;
    const duration = rand(CONFIG.NATURAL_PAUSE_MIN, CONFIG.NATURAL_PAUSE_MAX);
    log(`[BREAK] ⏸️ Tạm dừng ${(duration / 1000).toFixed(0)}s (hành vi tự nhiên)...`);
    await delay(duration);
}

module.exports = { setProfile, log, logConsole, rand, delay, gaussianRandom, humanType, humanMove, randomScroll, naturalPause };
