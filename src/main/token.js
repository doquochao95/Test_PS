const crypto = require('crypto');

const SECRET = process.env.TOKEN_SECRET || 'PokeMeowBot-Default-Secret-2026!@#$%^';

function isDev() {
    try {
        const { app } = require('electron');
        return !app.isPackaged;
    } catch {
        return true;
    }
}

function validateToken(token) {
    if (!token || typeof token !== 'string') return false;
    const parts = token.split('.');
    if (parts.length !== 2) return false;
    const [payload, sig] = parts;
    try {
        const expectedSig = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
        if (sig !== expectedSig) return false;
        const { exp } = JSON.parse(Buffer.from(payload, 'base64url').toString());
        return Date.now() < exp;
    } catch {
        return false;
    }
}

module.exports = { validateToken, isDev };
