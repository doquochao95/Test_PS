const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function getPrivateKey() {
    const envKey = process.env.ECDSA_PRIVATE_KEY;
    if (envKey) return envKey.replace(/\\n/g, '\n');

    const keyPath = path.join(__dirname, '..', 'ecdsa-private.pem');
    if (fs.existsSync(keyPath)) return fs.readFileSync(keyPath, 'utf8');

    throw new Error('Cannot find ECDSA private key. Set ECDSA_PRIVATE_KEY env var or place ecdsa-private.pem in project root.');
}

function generateToken(hours) {
    const exp = Date.now() + hours * 3600000;
    const nonce = crypto.randomBytes(8).toString('hex');
    const payload = Buffer.from(JSON.stringify({ exp, nonce })).toString('base64url');

    const privateKey = getPrivateKey();
    const sign = crypto.createSign('sha256');
    sign.update(payload);
    sign.end();
    const sig = sign.sign(privateKey, 'base64url');

    return `${payload}.${sig}`;
}

module.exports = { generateToken };

if (require.main === module) {
    const hours = parseInt(process.argv[2], 10) || 24;
    const token = generateToken(hours);
    const expDate = new Date(Date.now() + hours * 3600000);
    console.log(`Token (valid ${hours}h, expires ${expDate.toLocaleString()}):`);
    console.log(token);
}
