const crypto = require('crypto');

const PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE+cVtcxB0Ef2RHvQSgZ3bbKSK563d
hkgsDW6fY400U6BJOOiG4FA0ImTooqqbRu6R42t3hXzbQTccTXG7KLacuw==
-----END PUBLIC KEY-----`;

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
        const verify = crypto.createVerify('sha256');
        verify.update(payload);
        verify.end();
        if (!verify.verify(PUBLIC_KEY, sig, 'base64url')) return false;
        const { exp } = JSON.parse(Buffer.from(payload, 'base64url').toString());
        return Date.now() < exp;
    } catch {
        return false;
    }
}

module.exports = { validateToken, isDev };
