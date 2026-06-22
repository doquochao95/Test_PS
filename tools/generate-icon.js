const { nativeImage } = require('electron');
const { getIcon } = require('../src/main/icon');
const fs = require('fs');
const path = require('path');

const sizes = [16, 32, 48, 64, 128, 256];

const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);

let entries = [];
let pngs = [];
let offset = 6 + sizes.length * 16;

for (const sz of sizes) {
    const img = getIcon(sz);
    const png = img.toPNG();
    pngs.push(png);

    const entry = Buffer.alloc(16);
    entry.writeUInt8(sz >= 256 ? 0 : sz, 0);
    entry.writeUInt8(sz >= 256 ? 0 : sz, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    entries.push(entry);
}

const ico = Buffer.concat([header, ...entries, ...pngs]);
fs.mkdirSync(path.join(__dirname, '..', 'build'), { recursive: true });
fs.writeFileSync(path.join(__dirname, '..', 'build', 'icon.ico'), ico);
console.log('[generate-icon] build/icon.ico created from getIcon()');
process.exit();
