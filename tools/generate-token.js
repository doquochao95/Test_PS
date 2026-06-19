const crypto = require('crypto');
const path = require('path');

try {
    require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
} catch {}

const SECRET = process.env.TOKEN_SECRET || 'PokeMeowBot-Default-Secret-2026!@#$%^';

function generateToken(hours) {
    const exp = Date.now() + hours * 3600000;
    const nonce = crypto.randomBytes(8).toString('hex');
    const payload = Buffer.from(JSON.stringify({ exp, nonce })).toString('base64url');
    const sig = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
    return `${payload}.${sig}`;
}

const hours = parseInt(process.argv[2], 10) || 24;
const token = generateToken(hours);
const expDate = new Date(Date.now() + hours * 3600000);

console.log(`Token (valid ${hours}h, expires ${expDate.toLocaleString()}):`);
console.log(token);
