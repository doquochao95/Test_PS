const fs = require('fs');
const path = require('path');

function stripMd(s) {
    return String(s || '')
        .replace(/`([^`]*)`/g, '$1')
        .replace(/\*\*([^*]*)\*\*/g, '$1')
        .replace(/\*([^*]*)\*/g, '$1')
        .replace(/__([^_]*)__/g, '$1')
        .replace(/\r/g, '')
        .trim();
}

function parseNumber(s) {
    if (s == null) return 0;
    const n = parseInt(String(s).replace(/[^\d]/g, ''), 10);
    return Number.isFinite(n) ? n : 0;
}

function splitTokens(str) {
    return String(str || '')
        .split(/[•|,]/)
        .map(s => stripMd(s).trim())
        .filter(Boolean);
}

function parseHatchMinutes(text) {
    const t = String(text || '');
    let total = 0;
    const h = t.match(/(\d+)\s*(?:giờ|h)/i);
    const m = t.match(/(\d+)\s*(?:phút|p|m)/i);
    const d = t.match(/(\d+)\s*(?:ngày|d)/i);
    if (d) total += parseInt(d[1], 10) * 1440;
    if (h) total += parseInt(h[1], 10) * 60;
    if (m) total += parseInt(m[1], 10);
    if (!total) {
        const bare = t.match(/(\d+)/);
        if (bare) total = parseInt(bare[1], 10);
    }
    return total;
}

function cleanDragonName(raw) {
    return stripMd(raw || '')
        .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu, '')
        .replace(/\s+/g, ' ')
        .trim();
}

const ELEMENT_META = [
    { key: 'Lửa',         emoji: '🔥', color: '#ff5722', strong: ['Tự Nhiên', 'Băng'] },
    { key: 'Biển',        emoji: '🌊', color: '#03a9f4', strong: ['Lửa', 'Đất'] },
    { key: 'Tự Nhiên',    emoji: '🌿', color: '#4caf50', strong: ['Biển', 'Sấm'] },
    { key: 'Đất',         emoji: '🪨', color: '#a1887f', strong: ['Lửa', 'Sấm'] },
    { key: 'Sấm',         emoji: '⚡', color: '#ffb300', strong: ['Biển', 'Băng'] },
    { key: 'Băng',        emoji: '❄️', color: '#26c6da', strong: ['Tự Nhiên', 'Đất'] },
    { key: 'Ánh Sáng',    emoji: '☀️', color: '#ffd54f', strong: ['Bóng Tối', 'Hỗn Mang'] },
    { key: 'Bóng Tối',    emoji: '🌑', color: '#7e57c2', strong: ['Ánh Sáng', 'Nguyên Thủy'] },
    { key: 'Hỗn Mang',    emoji: '🌀', color: '#ec407a', strong: ['Thời Không', 'Thuần Khiết'] },
    { key: 'Thời Không',  emoji: '⏳', color: '#26a69a', strong: ['Ánh Sáng', 'Nguyên Thủy'] },
    { key: 'Thuần Khiết', emoji: '✨', color: '#29b6f6', strong: ['Bóng Tối', 'Thời Không'] },
    { key: 'Nguyên Thủy', emoji: '🦖', color: '#d32f2f', strong: ['Hỗn Mang', 'Thuần Khiết'] },
];

const ELEMENT_BY_KEY = {};
for (const m of ELEMENT_META) ELEMENT_BY_KEY[m.key] = m;

const ELEMENT_TOKEN_RE = /Nguyên\s*Thủy|Thuần\s*Khiết|Thời\s*Không|Hỗn\s*Mang|Ánh\s*Sáng|Bóng\s*Tối|Tự\s*Nhiên|Lửa|Biển|Thủy|Mộc|Đất|Thổ|Sấm|Điện|Lôi|Băng/gi;

function canonicalElementKey(tok) {
    const t = String(tok || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (t === 'nguyên thủy') return 'Nguyên Thủy';
    if (t === 'thuần khiết') return 'Thuần Khiết';
    if (t === 'thời không') return 'Thời Không';
    if (t === 'hỗn mang') return 'Hỗn Mang';
    if (t === 'ánh sáng') return 'Ánh Sáng';
    if (t === 'bóng tối') return 'Bóng Tối';
    if (t === 'tự nhiên' || t === 'mộc') return 'Tự Nhiên';
    if (t === 'lửa') return 'Lửa';
    if (t === 'biển' || t === 'thủy') return 'Biển';
    if (t === 'đất' || t === 'thổ') return 'Đất';
    if (t === 'sấm' || t === 'điện' || t === 'lôi') return 'Sấm';
    if (t === 'băng') return 'Băng';
    return '';
}

function parseOrderedElements(input) {
    const rawStr = Array.isArray(input) ? input.join(' ') : String(input || '');
    const s = stripMd(rawStr);
    const keys = [];
    ELEMENT_TOKEN_RE.lastIndex = 0;
    let m;
    while ((m = ELEMENT_TOKEN_RE.exec(s)) !== null) {
        const key = canonicalElementKey(m[0]);
        if (key && !keys.includes(key)) keys.push(key);
    }
    const displays = keys.map(k => {
        const meta = ELEMENT_BY_KEY[k];
        return meta ? `${meta.emoji} ${meta.key}` : k;
    });
    return {
        keys,
        displays,
        primary: keys[0] || '',
        secondaries: keys.slice(1),
    };
}

function extractElementsFromText(text) {
    return parseOrderedElements(text).keys;
}

function normalizeElementName(raw) {
    const parsed = parseOrderedElements(raw);
    return parsed.keys[0] || cleanDragonName(raw);
}

function parseDragonEmbed(embed, fallbackId = 0) {
    if (!embed || typeof embed !== 'object') return null;
    const titleRaw = stripMd(embed.title || '');
    let id = fallbackId;
    let name = '';
    let tier = '';
    let tierLabel = '';

    const tm = titleRaw.match(/#(\d+)\s+(.+?)\s*\(([^)—-]+?)(?:\s*[—-]\s*([^)]+))?\)/);
    if (tm) {
        id = parseInt(tm[1], 10);
        name = tm[2].trim();
        tier = tm[3].trim();
        tierLabel = (tm[4] || '').trim();
    } else {
        const tm2 = titleRaw.match(/#(\d+)\s+(.+)/);
        if (tm2) {
            id = parseInt(tm2[1], 10);
            name = tm2[2].trim();
        }
    }
    if (!id) return null;

    const code = '#' + String(id).padStart(3, '0');
    const desc = stripMd(embed.description || '');

    let englishName = '';
    const enM = desc.match(/Tên tiếng Anh:\s*([^\n•|]+)/i);
    if (enM) englishName = enM[1].trim();

    let elements = [];
    let primaryElement = '';
    let secondaryElements = [];
    const elM = desc.match(/Nguyên tố:\s*([^\n]+)/i);
    if (elM) {
        const parsedEl = parseOrderedElements(elM[1]);
        elements = parsedEl.displays.length ? parsedEl.displays : splitTokens(elM[1]);
        primaryElement = parsedEl.primary;
        secondaryElements = parsedEl.secondaries;
    }

    let strongAgainst = [];
    const stM = desc.match(/Khắc hệ[^:]*:\s*([^|\n]+)/i);
    if (stM) strongAgainst = splitTokens(stM[1]);

    let weakAgainst = [];
    const wkM = desc.match(/Yếu trước:\s*([^\n]+)/i);
    if (wkM) weakAgainst = splitTokens(wkM[1]);

    let hp0 = 0, hp5 = 0, atk0 = 0, atk5 = 0, spd = 0;
    const hpM = desc.match(/❤️\s*([\d,]+)(?:\s*(?:→|->)\s*([\d,]+))?/);
    if (hpM) { hp0 = parseNumber(hpM[1]); hp5 = hpM[2] ? parseNumber(hpM[2]) : hp0; }
    const atkM = desc.match(/⚔️\s*([\d,]+)(?:\s*(?:→|->)\s*([\d,]+))?/);
    if (atkM) { atk0 = parseNumber(atkM[1]); atk5 = atkM[2] ? parseNumber(atkM[2]) : atk0; }
    const spdM = desc.match(/⚡\s*([\d,]+)/);
    if (spdM) spd = parseNumber(spdM[1]);

    let goldPerMin = 0;
    const goldM = desc.match(/Sản lượng Vàng[^:]*:\s*[^\d]*([\d,]+)/i);
    if (goldM) goldPerMin = parseNumber(goldM[1]);

    let hatchText = '';
    let hatchMinutes = 0;
    const hatchM = desc.match(/Thời gian ấp[^:]*:\s*([^\n•]+)/i);
    if (hatchM) {
        hatchText = hatchM[1].replace(/⏳/g, '').trim();
        hatchMinutes = parseHatchMinutes(hatchText);
    }

    const signatures = [];
    const suggested = [];
    let freeRuleText = '';
    let freeElements = [];
    let breedingRaw = '';
    const sources = [];

    const fields = Array.isArray(embed.fields) ? embed.fields : [];
    for (const f of fields) {
        const fname = stripMd(f.name || '');
        const fval = stripMd(f.value || '');
        if (/Công Thức Lai Tạo/i.test(fname)) {
            breedingRaw = fval;
            const lines = fval.split('\n').map(l => l.trim()).filter(Boolean);
            let mode = 'none';
            for (const line of lines) {
                if (/Công Thức Lai Đặc Biệt|Signature/i.test(line)) {
                    mode = 'sig';
                    continue;
                }
                if (/Lai Tự Do Theo Hệ/i.test(line)) {
                    mode = 'free';
                    const fm = line.match(/Lai Tự Do Theo Hệ:\s*(.+)/i);
                    freeRuleText = fm ? fm[1].trim() : line;
                    if (!/không thể lai/i.test(freeRuleText)) {
                        const reqM = freeRuleText.match(/chứa đủ\s+(.+?)\.?$/i);
                        if (reqM) {
                            const parts = splitTokens(reqM[1].replace(/\s+và\s+/gi, ' • '));
                            freeElements = parts.length ? parts : extractElementsFromText(reqM[1]);
                        } else {
                            freeElements = extractElementsFromText(freeRuleText);
                        }
                    }
                    continue;
                }
                if (/Gợi ý cặp bố mẹ/i.test(line)) {
                    mode = 'sug';
                    continue;
                }
                const pairM = line.match(/#(\d+)\s+([^+\n]+?)\s*\+\s*#(\d+)\s+([^(\n]+?)(?:\s*\(([^)]+)\))?$/);
                if (pairM) {
                    const parentA = parseInt(pairM[1], 10);
                    const parentAName = cleanDragonName(pairM[2]);
                    const parentB = parseInt(pairM[3], 10);
                    const parentBName = cleanDragonName(pairM[4]);
                    const meta = pairM[5] || '';
                    const rateM = meta.match(/([\d.]+)\s*%/);
                    const rate = rateM ? parseFloat(rateM[1]) : null;
                    if (mode === 'sig' || rate !== null) {
                        signatures.push({ parentA, parentAName, parentB, parentBName, rate });
                    } else if (mode === 'sug') {
                        suggested.push({ parentA, parentAName, parentB, parentBName });
                    } else {
                        signatures.push({ parentA, parentAName, parentB, parentBName, rate });
                    }
                }
            }
        } else if (/Cách Sở Hữu|Săn Mảnh/i.test(fname)) {
            const lines = fval.split('\n').map(l => l.trim()).filter(Boolean);
            for (const l of lines) sources.push(l);
        }
    }

    let imageUrl = '';
    const candidates = [
        embed.image && embed.image.proxy_url,
        embed.image && embed.image.url,
        embed.thumbnail && embed.thumbnail.proxy_url,
        embed.thumbnail && embed.thumbnail.url,
    ];
    for (const c of candidates) {
        if (c && typeof c === 'string' && /^https?:\/\//i.test(c)) {
            imageUrl = c;
            break;
        }
    }

    return {
        id,
        code,
        name,
        englishName,
        tier,
        tierLabel,
        elements,
        primaryElement,
        secondaryElements,
        strongAgainst,
        weakAgainst,
        stats: { hp0, hp5, atk0, atk5, spd },
        goldPerMin,
        hatchMinutes,
        hatchText,
        breeding: {
            signatures,
            freeRuleText,
            freeElements,
            suggested,
            raw: breedingRaw,
        },
        sources,
        imageUrl,
        avatarPath: '',
        cardPath: '',
        updatedAt: Date.now(),
    };
}

function saveAndCropDragonImage(buf, id, imgDir, nativeImage) {
    const padId = String(id).padStart(3, '0');
    fs.mkdirSync(imgDir, { recursive: true });
    const cardFile = `${padId}_card.png`;
    const avatarFile = `${padId}_avatar.png`;
    const cardFull = path.join(imgDir, cardFile);
    const avatarFull = path.join(imgDir, avatarFile);

    fs.writeFileSync(cardFull, buf);

    let avatarSaved = false;
    if (nativeImage && typeof nativeImage.createFromBuffer === 'function') {
        try {
            const img = nativeImage.createFromBuffer(buf);
            if (!img.isEmpty()) {
                const { width, height } = img.getSize();
                if (width >= 60 && height >= 60) {
                    const side = Math.min(Math.round(width * 0.36), Math.round(height * 0.62));
                    const cx = width * 0.215;
                    const cy = height * 0.47;
                    const cropX = Math.max(0, Math.min(width - side, Math.round(cx - side / 2)));
                    const cropY = Math.max(0, Math.min(height - side, Math.round(cy - side / 2)));
                    const cropped = img.crop({ x: cropX, y: cropY, width: side, height: side });
                    const resized = cropped.resize({ width: 128, height: 128, quality: 'good' });
                    fs.writeFileSync(avatarFull, resized.toPNG());
                    avatarSaved = true;
                }
            }
        } catch {
            avatarSaved = false;
        }
    }

    return {
        cardRel: `dragon_dex_images/${cardFile}`,
        avatarRel: avatarSaved ? `dragon_dex_images/${avatarFile}` : `dragon_dex_images/${cardFile}`,
        avatarSaved,
    };
}

const TIER_ORDER = ['C', 'R', 'VR', 'E', 'L', 'M', 'H'];

function tierRank(tier) {
    const t = String(tier || '').toUpperCase().trim();
    const idx = TIER_ORDER.indexOf(t);
    return idx >= 0 ? idx : 99;
}

function synthesizeDex(dexMap) {
    const dragons = Object.values(dexMap || {})
        .filter(d => d && d.id)
        .sort((a, b) => a.id - b.id);

    const byId = {};
    for (const d of dragons) {
        const parsedEl = parseOrderedElements(d.elements || []);
        const elemKeys = parsedEl.keys;
        const elemDisplays = parsedEl.displays.length ? parsedEl.displays : (d.elements || []);
        byId[d.id] = {
            ...d,
            elements: elemDisplays,
            elementKeys: elemKeys,
            primaryElement: parsedEl.primary,
            secondaryElements: parsedEl.secondaries,
            usedAsParentIn: [],
            hubScore: 0,
            isRoot: false,
        };
    }

    const edges = [];
    for (const d of dragons) {
        const cur = byId[d.id];
        const srcJoined = (d.sources || []).join(' ').toLowerCase();
        const isStarterOrShop = /khởi đầu|gold_shop|shop vàng/i.test(srcJoined);
        cur.isRoot = isStarterOrShop || String(d.tier || '').toUpperCase() === 'C';

        const sigs = d.breeding?.signatures || [];
        for (const s of sigs) {
            edges.push({
                type: 'signature',
                child: d.id,
                parentA: s.parentA,
                parentB: s.parentB,
                rate: s.rate,
            });
            if (byId[s.parentA]) {
                byId[s.parentA].usedAsParentIn.push({
                    childId: d.id,
                    childCode: d.code,
                    childName: d.name,
                    childTier: d.tier,
                    partnerId: s.parentB,
                    partnerName: s.parentBName || (byId[s.parentB]?.name || `#${s.parentB}`),
                    type: 'signature',
                    rate: s.rate,
                });
            }
            if (s.parentB !== s.parentA && byId[s.parentB]) {
                byId[s.parentB].usedAsParentIn.push({
                    childId: d.id,
                    childCode: d.code,
                    childName: d.name,
                    childTier: d.tier,
                    partnerId: s.parentA,
                    partnerName: s.parentAName || (byId[s.parentA]?.name || `#${s.parentA}`),
                    type: 'signature',
                    rate: s.rate,
                });
            }
        }

        const sugs = d.breeding?.suggested || [];
        for (const s of sugs) {
            edges.push({
                type: 'suggested',
                child: d.id,
                parentA: s.parentA,
                parentB: s.parentB,
                rate: null,
            });
            if (byId[s.parentA]) {
                byId[s.parentA].usedAsParentIn.push({
                    childId: d.id,
                    childCode: d.code,
                    childName: d.name,
                    childTier: d.tier,
                    partnerId: s.parentB,
                    partnerName: s.parentBName || (byId[s.parentB]?.name || `#${s.parentB}`),
                    type: 'suggested',
                    rate: null,
                });
            }
            if (s.parentB !== s.parentA && byId[s.parentB]) {
                byId[s.parentB].usedAsParentIn.push({
                    childId: d.id,
                    childCode: d.code,
                    childName: d.name,
                    childTier: d.tier,
                    partnerId: s.parentA,
                    partnerName: s.parentAName || (byId[s.parentA]?.name || `#${s.parentA}`),
                    type: 'suggested',
                    rate: null,
                });
            }
        }
    }

    const tiers = new Set();
    const elements = new Set();
    for (const id of Object.keys(byId)) {
        const cur = byId[id];
        const sigUse = cur.usedAsParentIn.filter(x => x.type === 'signature').length;
        cur.hubScore = sigUse;
        cur.totalUseScore = cur.usedAsParentIn.length;
        if (cur.tier) tiers.add(cur.tier);
        for (const el of cur.elementKeys) elements.add(el);
    }

    const sortedList = Object.values(byId).sort((a, b) => a.id - b.id);
    const tierList = Array.from(tiers).sort((a, b) => tierRank(a) - tierRank(b));
    const elementOrder = ELEMENT_META.map(m => m.key);
    const elementList = Array.from(elements).sort((a, b) => {
        const ia = elementOrder.indexOf(a);
        const ib = elementOrder.indexOf(b);
        if (ia >= 0 && ib >= 0) return ia - ib;
        if (ia >= 0) return -1;
        if (ib >= 0) return 1;
        return a.localeCompare(b, 'vi');
    });

    return {
        generatedAt: new Date().toISOString(),
        count: sortedList.length,
        tiers: tierList,
        elements: elementList,
        elementMeta: ELEMENT_META,
        dragons: sortedList,
        edges,
    };
}

function fileToDataUrl(absPath) {
    try {
        if (!absPath || !fs.existsSync(absPath)) return '';
        const ext = path.extname(absPath).toLowerCase();
        const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg'
            : ext === '.webp' ? 'image/webp'
            : ext === '.gif' ? 'image/gif'
            : 'image/png';
        const b64 = fs.readFileSync(absPath).toString('base64');
        return `data:${mime};base64,${b64}`;
    } catch {
        return '';
    }
}

function generateBreedingMapHtml(dexMap, outputPath, portalMeta = null) {
    const data = synthesizeDex(dexMap);
    data.portalMeta = portalMeta || null;
    const baseDir = path.dirname(path.resolve(outputPath));
    for (const d of data.dragons) {
        if (d.avatarPath && !d.avatarPath.startsWith('data:') && !/^https?:\/\//i.test(d.avatarPath)) {
            const abs = path.isAbsolute(d.avatarPath) ? d.avatarPath : path.join(baseDir, d.avatarPath);
            const dataUrl = fileToDataUrl(abs);
            if (dataUrl) d.avatarPath = dataUrl;
        }
        if (!d.avatarPath && d.sprites) {
            d.avatarPath = d.sprites.lord || d.sprites.warrior || d.sprites.baby || '';
        }
    }
    const jsonData = JSON.stringify(data).replace(/</g, '\\u003c');

    const html = `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Dragon Realm — Sơ Đồ Lai Tạo Tổng Hợp (${data.count} Rồng)</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&family=Philosopher:wght@700&display=swap" rel="stylesheet">
<style>
:root {
  --bg: #08070d;
  --panel: #13101d;
  --panel2: #171323;
  --elevated: #201a30;
  --inset: #0d0a15;
  --border: rgba(229, 184, 92, 0.22);
  --border-strong: rgba(246, 213, 142, 0.48);
  --border-subtle: rgba(226, 216, 240, 0.09);
  --text: #f6f2eb;
  --muted: #b6aec4;
  --dim: #78708a;
  --accent: #38bdf8;
  --gold: #e5b85c;
  --gold-light: #f6d58e;
  --green: #34d399;
  --red: #f87171;
  --purple: #a78bfa;
  --font-display: "Philosopher", Georgia, serif;
  --font-body: "Be Vietnam Pro", "Segoe UI", system-ui, -apple-system, sans-serif;
}
* { box-sizing: border-box; margin: 0; padding: 0; scrollbar-width: thin; scrollbar-color: rgba(229, 184, 92, 0.25) transparent; }
::-webkit-scrollbar { width: 7px; height: 7px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: rgba(229, 184, 92, 0.22); border-radius: 999px; }
::-webkit-scrollbar-thumb:hover { background: rgba(229, 184, 92, 0.42); }
body {
  font: 13px/1.45 var(--font-body);
  background: var(--bg);
  background-image:
    radial-gradient(ellipse 75% 50% at 72% -8%, rgba(124, 58, 237, 0.14), transparent 62%),
    radial-gradient(ellipse 60% 45% at 15% 105%, rgba(200, 147, 50, 0.10), transparent 58%),
    radial-gradient(ellipse 40% 30% at 50% 45%, rgba(30, 22, 52, 0.45), transparent 70%);
  color: var(--text);
  height: 100vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  -webkit-font-smoothing: antialiased;
}
header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 18px;
  background: rgba(12, 10, 19, 0.88);
  backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--border);
  flex-shrink: 0;
  flex-wrap: wrap;
}
header h1 {
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 700;
  color: var(--gold-light);
  letter-spacing: 0.3px;
  text-shadow: 0 2px 10px rgba(229, 184, 92, 0.25);
  margin-right: 8px;
  white-space: nowrap;
}
.tabs { display: flex; gap: 6px; flex-wrap: wrap; }
.tab-btn {
  background: rgba(32, 26, 48, 0.72);
  color: var(--muted);
  border: 1px solid var(--border-subtle);
  padding: 6px 14px;
  border-radius: 999px;
  cursor: pointer;
  font-size: 12px;
  font-weight: 700;
  transition: all 0.16s ease;
}
.tab-btn:hover {
  border-color: var(--border-strong);
  color: var(--text);
  background: var(--elevated);
}
.tab-btn.active {
  background: linear-gradient(90deg, #f59e0b, #eab308);
  color: #08070d;
  border-color: transparent;
  box-shadow: 0 4px 14px rgba(229, 184, 92, 0.28);
}
.header-meta {
  margin-left: auto;
  font-size: 12px;
  color: var(--muted);
  white-space: nowrap;
}
.main {
  flex: 1;
  min-height: 0;
  display: flex;
  position: relative;
}
.view {
  display: none;
  flex: 1;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
}
.view.active { display: flex; }

.toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  background: rgba(19, 16, 29, 0.85);
  border-bottom: 1px solid var(--border-subtle);
  flex-wrap: wrap;
  flex-shrink: 0;
}
select, .toolbar input, .toolbar select, .toolbar button {
  background: var(--inset);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 5px 10px;
  font-size: 12px;
  font-family: inherit;
  outline: none;
}
select option {
  background: var(--panel);
  color: var(--text);
}
select:focus, .toolbar input:focus, .toolbar select:focus { border-color: var(--gold); }
.toolbar button { cursor: pointer; font-weight: 700; background: var(--elevated); transition: all 0.15s; }
.toolbar button:hover { background: #2a2240; border-color: var(--border-strong); }
.toolbar label {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--muted);
  cursor: pointer;
}

/* Graph view */
.graph-wrap {
  flex: 1;
  min-height: 0;
  position: relative;
  overflow: hidden;
  background:
    radial-gradient(circle at 50% 25%, rgba(124, 58, 237, 0.14) 0%, transparent 55%),
    radial-gradient(circle at 20% 80%, rgba(200, 147, 50, 0.08) 0%, transparent 50%),
    #08070d;
  cursor: grab;
}
.graph-wrap.dragging { cursor: grabbing; }
svg#graph-svg { width: 100%; height: 100%; display: block; }
.tier-band-label {
  fill: var(--gold);
  font-family: var(--font-display);
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 1px;
  opacity: 0.78;
}
.edge-sig { stroke: #e5b85c; stroke-opacity: 0.14; fill: none; stroke-width: 1.3; }
.edge-sug { stroke: #38bdf8; stroke-opacity: 0.12; fill: none; stroke-width: 1.1; stroke-dasharray: 4 4; }
.edge-dim { stroke-opacity: 0.03 !important; }
.edge-hi-in { stroke: #34d399 !important; stroke-opacity: 0.95 !important; stroke-width: 2.6 !important; }
.edge-hi-out { stroke: #e5b85c !important; stroke-opacity: 0.92 !important; stroke-width: 2.4 !important; }
.edge-hi-sub { stroke-opacity: 0.35 !important; stroke-width: 1.4 !important; }
.node-g { cursor: pointer; transition: opacity .15s; }
.node-g.dim { opacity: 0.14; }
.node-g.selected circle.ring { stroke: #fef0c7 !important; stroke-width: 4 !important; filter: drop-shadow(0 0 10px rgba(229, 184, 92, 0.8)); }
.node-label { fill: #f6f2eb; font-size: 11px; font-weight: 600; text-anchor: middle; pointer-events: none; paint-order: stroke; stroke: #08070d; stroke-width: 4px; stroke-linejoin: round; }
.node-code { fill: #b6aec4; font-size: 10px; font-weight: 600; text-anchor: middle; pointer-events: none; paint-order: stroke; stroke: #08070d; stroke-width: 4px; stroke-linejoin: round; }
.edge-rate-lbl { fill: #f6d58e; font-size: 10px; font-weight: 700; text-anchor: middle; pointer-events: none; }

/* Right detail drawer */
#drawer {
  width: 390px;
  max-width: 42vw;
  background: var(--panel);
  border-left: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  padding: 14px;
  gap: 12px;
  flex-shrink: 0;
}
#drawer.empty { display: none; }
.drawer-close-btn {
  margin-left: auto;
  flex-shrink: 0;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid var(--border);
  color: var(--muted);
  border-radius: 8px;
  padding: 4px 10px;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.drawer-close-btn:hover {
  background: rgba(239, 68, 68, 0.16);
  border-color: rgba(239, 68, 68, 0.45);
  color: #fca5a5;
}
.card-preview {
  width: 100%;
  border-radius: 10px;
  border: 1px solid var(--border);
  display: block;
  background: var(--inset);
}
.d-header { display: flex; align-items: center; gap: 10px; }
.d-avatar {
  width: 56px; height: 56px; border-radius: 50%; object-fit: cover;
  border: 2px solid var(--gold); background: var(--inset); flex-shrink: 0;
}
.d-title { font-family: var(--font-display); font-size: 18px; font-weight: 700; color: var(--gold-light); }
.d-sub { font-size: 12px; color: var(--muted); }
.badge {
  display: inline-block; padding: 2px 8px; border-radius: 999px;
  font-size: 11px; font-weight: 700; margin-right: 4px; margin-bottom: 4px;
  background: var(--elevated); border: 1px solid var(--border-subtle);
}
.tier-C { border-color: #90a4ae; color: #cfd8dc; }
.tier-R { border-color: #34d399; color: #34d399; }
.tier-VR { border-color: #38bdf8; color: #38bdf8; }
.tier-E { border-color: #a78bfa; color: #c4b5fd; }
.tier-L { border-color: #e5b85c; color: #f6d58e; }
.tier-M { border-color: #ec407a; color: #f48fb1; }
.tier-H { border-color: #ff2e93; color: #fef0c7; background: rgba(255, 46, 147, 0.22); }

.sec {
  background: var(--panel2);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 11px;
}
.sec h3 {
  font-family: var(--font-display);
  font-size: 13px;
  letter-spacing: 0.4px;
  color: var(--gold-light);
  margin-bottom: 7px;
}
.stat-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  font-size: 12px;
}
.stat-box {
  background: var(--inset);
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  padding: 6px;
  text-align: center;
}
.stat-box b { display: block; font-size: 13px; color: #fff; }
.recipe-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 6px 8px;
  border-radius: 8px;
  background: var(--inset);
  border: 1px solid var(--border-subtle);
  margin-bottom: 5px;
  font-size: 12px;
  flex-wrap: wrap;
}
.chip-link {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: var(--elevated);
  border: 1px solid var(--border);
  color: var(--text);
  padding: 2px 7px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 11px;
  font-weight: 600;
}
.chip-link:hover { border-color: var(--gold-light); background: #2a2240; }
.chip-link img { width: 18px; height: 18px; border-radius: 50%; object-fit: cover; }
.rate-pill {
  background: rgba(229, 184, 92, 0.16);
  color: var(--gold-light);
  border: 1px solid rgba(229, 184, 92, 0.45);
  border-radius: 999px;
  padding: 1px 7px;
  font-size: 11px;
  font-weight: 700;
}

/* Tree view */
.tree-body {
  flex: 1;
  overflow: auto;
  padding: 18px;
}
.tree-node {
  margin-left: 22px;
  border-left: 2px solid var(--border);
  padding-left: 14px;
  margin-top: 8px;
}
.tree-node.root-node { margin-left: 0; border-left: none; padding-left: 0; }
.tree-card {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: var(--panel2);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 6px 11px;
  cursor: pointer;
}
.tree-card:hover { border-color: var(--gold-light); background: var(--elevated); }
.tree-card img { width: 32px; height: 32px; border-radius: 50%; object-fit: cover; }
.tree-toggle {
  width: 20px; height: 20px; border-radius: 5px;
  display: inline-flex; align-items: center; justify-content: center;
  background: var(--inset); border: 1px solid var(--border); color: var(--gold-light);
  font-size: 11px; font-weight: 800; cursor: pointer; flex-shrink: 0;
  transition: transform 0.15s ease;
}
.tree-toggle:hover { background: var(--elevated); border-color: var(--gold-light); }
.tree-node.collapsed > .tree-children { display: none; }
.tree-pair-box {
  margin-top: 6px;
  padding: 8px 10px;
  border-radius: 10px;
  background: var(--inset);
  border: 1px dashed var(--border);
}
.tree-pair-box.collapsed > .tree-pair-children { display: none; }
.tree-pair-title {
  font-size: 11px; color: var(--gold-light); font-weight: 700; margin-bottom: 4px;
  cursor: pointer; display: inline-flex; align-items: center; gap: 5px; user-select: none;
}
.tree-pair-title:hover { text-decoration: underline; }
.tree-pair-box.collapsed > .tree-pair-title { margin-bottom: 0; }

/* Calculator view */
.calc-body {
  flex: 1;
  overflow: auto;
  padding: 16px;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
  align-content: start;
}
.calc-card {
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 13px;
}
.calc-card h3 { font-family: var(--font-display); color: var(--gold-light); font-size: 14px; margin-bottom: 8px; }
.calc-list { display: flex; flex-direction: column; gap: 6px; }

/* Table view */
.table-body { flex: 1; overflow: auto; }
table { width: 100%; border-collapse: collapse; font-size: 12px; }
th, td { padding: 8px 10px; border-bottom: 1px solid var(--border-subtle); text-align: left; white-space: nowrap; }
th {
  position: sticky; top: 0; background: #141021; color: var(--gold-light);
  cursor: pointer; user-select: none; z-index: 2; border-bottom: 1px solid var(--border);
}
th:hover { background: var(--elevated); }
tr:hover td { background: rgba(229, 184, 92, 0.06); cursor: pointer; }
.tbl-av { width: 28px; height: 28px; border-radius: 50%; object-fit: cover; vertical-align: middle; margin-right: 6px; }

.legend {
  position: absolute;
  left: 12px;
  bottom: 12px;
  background: rgba(12, 10, 19, 0.90);
  backdrop-filter: blur(8px);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 8px 11px;
  font-size: 11px;
  color: var(--muted);
  display: flex;
  gap: 12px;
  pointer-events: none;
}
.legend span { display: inline-flex; align-items: center; gap: 5px; }
.lg-line { width: 18px; height: 2px; display: inline-block; }

/* Primary / Secondary element badges */
.el-badge {
  display: inline-flex; align-items: center; gap: 3px;
  padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600;
  margin-right: 4px; margin-bottom: 3px;
  background: var(--elevated); border: 1px solid var(--border-subtle); color: var(--text);
}
.el-badge.el-primary {
  background: rgba(229, 184, 92, 0.16);
  border: 1.5px solid var(--gold);
  color: #fef0c7;
  box-shadow: 0 0 8px rgba(229, 184, 92, 0.24);
}
.el-badge.el-primary::after {
  content: 'CHÍNH';
  font-size: 8px;
  font-weight: 800;
  background: var(--gold);
  color: #08070d;
  padding: 0 4px;
  border-radius: 3px;
  margin-left: 2px;
}
.el-badge.el-sub {
  background: var(--inset);
  border: 1px dashed rgba(182, 174, 196, 0.35);
  color: var(--muted);
}

/* 3v3 Counter Team view */
.counter-body {
  flex: 1;
  overflow: auto;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
#ct-campaign-bar, #ct-arena-bar, #ct-abyss-bar {
  flex-shrink: 0;
  border-radius: 0 !important;
  border-top: none !important;
  border-left: none !important;
  border-right: none !important;
  padding: 8px 16px !important;
}
.enemy-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
}
.enemy-slot {
  background: var(--panel);
  border: 1px solid rgba(248, 113, 113, 0.35);
  border-radius: 12px;
  padding: 11px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.enemy-slot-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  font-weight: 700;
  color: var(--red);
}
.enemy-slot select {
  width: 100%;
  background: var(--inset);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 6px 8px;
  font-size: 12px;
  outline: none;
}
.enemy-mini {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 4px;
  background: var(--inset);
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  padding: 7px;
}
.enemy-mini img { width: 42px; height: 42px; border-radius: 50%; object-fit: cover; border: 2px solid var(--red); flex-shrink: 0; }
.matchup-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
}
.matchup-card {
  background: var(--panel);
  border: 1px solid rgba(52, 211, 153, 0.35);
  border-radius: 12px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.matchup-top {
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
}
.matchup-top img {
  width: 50px; height: 50px; border-radius: 50%; object-fit: cover;
  border: 2.5px solid var(--green); flex-shrink: 0;
}
.tag-2x { background: rgba(52, 211, 153, 0.16); color: #34d399; border: 1px solid #34d399; border-radius: 6px; padding: 2px 7px; font-size: 11px; font-weight: 700; display: inline-block; }
.tag-safe { background: rgba(56, 189, 248, 0.14); color: #38bdf8; border: 1px solid #38bdf8; border-radius: 6px; padding: 2px 7px; font-size: 11px; font-weight: 700; display: inline-block; }
.tag-warn { background: rgba(248, 113, 113, 0.16); color: #f87171; border: 1px solid #f87171; border-radius: 6px; padding: 2px 7px; font-size: 11px; font-weight: 700; display: inline-block; }
.alt-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 4px;
  border-top: 1px solid var(--border-subtle);
  padding-top: 6px;
}
.alt-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 5px 7px;
  border-radius: 7px;
  background: var(--inset);
  border: 1px solid transparent;
  font-size: 11px;
  cursor: pointer;
}
.alt-row:hover { background: var(--elevated); border-color: var(--border); }
.alt-row img { width: 22px; height: 22px; border-radius: 50%; object-fit: cover; }

/* Unified Matchup Strip + Alt Pills */
.mx-strip { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.mx-box {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 8px 10px;
  border-radius: 10px;
  background: rgba(13, 10, 21, 0.72);
  border: 1px solid rgba(226, 216, 240, 0.09);
  box-shadow: 0 1px 0 rgba(255, 255, 255, 0.04) inset;
  transition: border-color 0.16s ease, background 0.16s ease;
}
.mx-box.is-good {
  background: linear-gradient(155deg, rgba(16, 185, 129, 0.11) 0%, rgba(13, 10, 21, 0.76) 72%);
  border-color: rgba(52, 211, 153, 0.28);
}
.mx-box.is-resist {
  background: linear-gradient(155deg, rgba(56, 189, 248, 0.11) 0%, rgba(13, 10, 21, 0.76) 72%);
  border-color: rgba(56, 189, 248, 0.28);
}
.mx-box.is-warn {
  background: linear-gradient(155deg, rgba(248, 113, 113, 0.11) 0%, rgba(13, 10, 21, 0.76) 72%);
  border-color: rgba(248, 113, 113, 0.30);
}
.mx-box.is-neutral {
  background: linear-gradient(155deg, rgba(148, 163, 184, 0.07) 0%, rgba(13, 10, 21, 0.76) 72%);
  border-color: rgba(148, 163, 184, 0.18);
}
.mx-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding-bottom: 3px; border-bottom: 1px solid rgba(255, 255, 255, 0.05); }
.mx-lbl { font-size: 10px; font-weight: 700; letter-spacing: 0.4px; text-transform: uppercase; color: var(--muted); }
.mx-flow { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; font-size: 11px; color: #e2e8f0; line-height: 1.35; }
.mx-flow .mx-arr { color: var(--dim); font-weight: 700; font-size: 10.5px; }
.mx-rows { display: flex; flex-direction: column; gap: 3px; }
.mx-sk-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 10.5px; line-height: 1.3; }
.mx-sk-row.is-locked { opacity: 0.45; }
.mx-sk-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #e2e8f0; }
.mx-pill {
  display: inline-flex; align-items: center; gap: 3px;
  padding: 1.5px 6px; border-radius: 5px;
  font-size: 10px; font-weight: 700; line-height: 1.25;
  white-space: nowrap; font-variant-numeric: tabular-nums;
}
.mx-pill.is-good { background: rgba(16, 185, 129, 0.16); color: #6ee7b7; border: 1px solid rgba(52, 211, 153, 0.42); }
.mx-pill.is-resist { background: rgba(56, 189, 248, 0.16); color: #7dd3fc; border: 1px solid rgba(56, 189, 248, 0.42); }
.mx-pill.is-warn { background: rgba(248, 113, 113, 0.16); color: #fca5a5; border: 1px solid rgba(248, 113, 113, 0.44); }
.mx-pill.is-neutral { background: rgba(148, 163, 184, 0.10); color: #cbd5e1; border: 1px solid rgba(148, 163, 184, 0.25); }
.mx-cnt { font-size: 9.5px; font-weight: 600; opacity: 0.78; margin-left: 1px; }
.alt-meta {
  display: grid;
  grid-template-columns: 15px 1fr;
  align-items: center;
  gap: 4px 5px;
  min-width: 122px;
  white-space: nowrap;
  flex-shrink: 0;
}
.alt-meta-ico { text-align: center; font-size: 10.5px; opacity: 0.88; line-height: 1; }
.alt-meta-pills { display: inline-flex; align-items: center; gap: 3px; }
.alt-meta-pills .mx-pill { min-width: 46px; justify-content: center; }
.alt-elem {
  display: inline-flex; align-items: center; gap: 3px;
  padding: 1px 6px; border-radius: 5px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.09);
  color: var(--muted); font-size: 10px; font-weight: 600;
  white-space: nowrap;
}

/* 12x12 Matrix */
.matrix-box {
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 12px;
  overflow-x: auto;
  overflow-y: visible;
  flex-shrink: 0;
}
.matrix-tbl { width: 100%; border-collapse: collapse; font-size: 11px; text-align: center; }
.matrix-tbl th, .matrix-tbl td { border: 1px solid var(--border-subtle); padding: 5px 4px; text-align: center; }
.matrix-tbl th { background: var(--inset); color: var(--gold-light); font-weight: 700; }
.m-2x { background: rgba(16, 185, 129, 0.28); color: #6ee7b7; font-weight: 800; }
.m-05x { background: rgba(248, 113, 113, 0.26); color: #fca5a5; font-weight: 700; }
.m-1x { color: #564d68; }

/* Owned dragons modal */
.modal-bg {
  display: none; position: fixed; inset: 0; background: rgba(4, 3, 8, 0.78);
  backdrop-filter: blur(4px);
  z-index: 99; align-items: center; justify-content: center;
}
.modal-bg.open { display: flex; }
.modal-card {
  width: 680px; max-width: 92vw; max-height: 82vh;
  background: var(--panel); border: 1.5px solid var(--border-strong); border-radius: 14px;
  display: flex; flex-direction: column; padding: 15px; gap: 10px;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.75);
}
.owned-grid {
  flex: 1; overflow-y: auto; display: grid;
  grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
  gap: 6px; padding-right: 4px;
}
.owned-item {
  display: flex; align-items: center; gap: 6px;
  background: var(--inset); border: 1px solid var(--border-subtle); border-radius: 8px;
  padding: 5px 7px; cursor: pointer; font-size: 11px;
}
.owned-item.checked { border-color: var(--green); background: rgba(52, 211, 153, 0.14); }
.owned-item img { width: 24px; height: 24px; border-radius: 50%; object-fit: cover; }

/* Searchable dragon combobox */
.dsel-wrap { position: relative; display: inline-block; min-width: 220px; width: 100%; max-width: 100%; }
.toolbar .dsel-wrap { width: 260px; }
.dsel-btn {
  width: 100%; display: flex; align-items: center; gap: 6px;
  background: var(--inset); color: var(--text); border: 1px solid var(--border);
  border-radius: 8px; padding: 5px 9px; font-size: 12px; cursor: pointer; text-align: left;
}
.dsel-btn:hover, .dsel-wrap.open .dsel-btn { border-color: var(--gold-light); }
.dsel-btn img { width: 20px; height: 20px; border-radius: 50%; object-fit: cover; flex-shrink: 0; }
.dsel-btn .dsel-txt { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsel-btn .dsel-arr { color: var(--muted); font-size: 10px; flex-shrink: 0; }
.dsel-pop {
  display: none; position: absolute; left: 0; right: 0; top: calc(100% + 4px); z-index: 60;
  background: var(--panel); border: 1px solid var(--gold); border-radius: 10px;
  box-shadow: 0 12px 30px rgba(0,0,0,0.72); overflow: hidden; min-width: 260px;
}
.dsel-wrap.open .dsel-pop { display: flex; flex-direction: column; }
.dsel-inp {
  width: 100%; background: var(--inset); color: var(--text); border: none;
  border-bottom: 1px solid var(--border); padding: 8px 10px; font-size: 12px; outline: none;
}
.dsel-list { max-height: 260px; overflow-y: auto; }
.dsel-opt {
  display: flex; align-items: center; gap: 7px; padding: 6px 9px; cursor: pointer;
  font-size: 12px; border-bottom: 1px solid var(--border-subtle);
}
.dsel-opt:hover, .dsel-opt.active { background: var(--elevated); }
.dsel-opt img { width: 24px; height: 24px; border-radius: 50%; object-fit: cover; flex-shrink: 0; }
.dsel-opt-main { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsel-opt-sub { font-size: 10px; color: var(--muted); }
.sq-dsel .dsel-pop { min-width: 340px; max-width: 92vw; }
.sq-dsel .dsel-list { max-height: 320px; }
.sq-dsel .dsel-opt { align-items: flex-start; padding: 7px 10px; }
.sq-dsel .dsel-opt img { width: 28px; height: 28px; margin-top: 2px; }

/* Skills/passive + 3-stage sprite viewer */
.stage-box {
  background: radial-gradient(circle at 50% 45%, rgba(124, 58, 237, 0.16) 0%, var(--inset) 75%);
  border: 1px solid var(--border); border-radius: 10px; padding: 8px;
  display: flex; flex-direction: column; align-items: center; gap: 6px;
}
.stage-box img { max-height: 155px; max-width: 100%; object-fit: contain; filter: drop-shadow(0 6px 12px rgba(0,0,0,0.65)); }
.stage-btns { display: flex; gap: 4px; width: 100%; }
.stage-btn {
  flex: 1; background: var(--inset); color: var(--muted); border: 1px solid var(--border-subtle);
  border-radius: 6px; padding: 4px 6px; font-size: 11px; font-weight: 700; cursor: pointer;
}
.stage-btn.active { background: linear-gradient(90deg, #f59e0b, #eab308); color: #08070d; border-color: transparent; }
.skill-item {
  background: var(--inset); border: 1px solid var(--border-subtle); border-radius: 8px;
  padding: 7px 9px; margin-bottom: 5px; font-size: 11.5px;
}
.skill-item.sig { border-color: rgba(229, 184, 92, 0.55); background: rgba(229, 184, 92, 0.08); }
.skill-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 2px; }
.skill-meta { font-size: 10.5px; color: var(--gold-light); font-weight: 700; white-space: nowrap; }
.passive-box {
  background: rgba(229, 184, 92, 0.10); border: 1px solid rgba(229, 184, 92, 0.45);
  border-radius: 8px; padding: 8px; font-size: 12px;
}
.owned-pill {
  display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700;
  background: rgba(52, 211, 153, 0.16); color: var(--green); border: 1px solid var(--green);
  margin-right: 4px; margin-bottom: 4px;
}

/* AI Search & Team Builder */
.ai-body {
  flex: 1; overflow: auto; padding: 14px 16px;
  display: flex; flex-direction: column; gap: 12px;
}
.ai-prompt-box {
  background: var(--panel); border: 1.5px solid var(--border-strong); border-radius: 12px;
  padding: 12px; display: flex; flex-direction: column; gap: 8px;
}
.ai-input-row { display: flex; gap: 8px; align-items: center; }
.ai-input-row input {
  flex: 1; background: var(--inset); color: var(--text); border: 1px solid var(--border);
  border-radius: 8px; padding: 9px 12px; font-size: 13px; outline: none;
}
.ai-input-row input:focus { border-color: var(--gold-light); }
.ai-go-btn {
  background: linear-gradient(90deg, #f59e0b, #eab308); color: #08070d; border: none;
  border-radius: 8px; padding: 9px 16px; font-size: 12.5px; font-weight: 800; cursor: pointer; white-space: nowrap;
}
.ai-go-btn:hover { filter: brightness(1.08); }
.ai-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.ai-chip {
  background: var(--elevated); color: var(--muted); border: 1px solid var(--border-subtle);
  border-radius: 999px; padding: 4px 10px; font-size: 11px; font-weight: 600; cursor: pointer;
}
.ai-chip:hover { color: var(--gold-light); border-color: var(--gold); background: #28203c; }
.ai-summary {
  background: rgba(229, 184, 92, 0.08); border: 1px solid var(--border); border-radius: 10px;
  padding: 9px 12px; font-size: 12px; color: var(--text); line-height: 1.5;
}
.ai-team-block {
  background: var(--panel); border: 1px solid var(--border); border-radius: 12px;
  padding: 12px; display: flex; flex-direction: column; gap: 10px;
}
.ai-team-head {
  display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;
  border-bottom: 1px solid var(--border-subtle); padding-bottom: 7px;
}
.ai-team-title { font-family: var(--font-display); font-size: 15px; font-weight: 700; color: var(--gold-light); }
.ai-team-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.ai-slot-card {
  background: var(--panel2); border: 1px solid var(--border); border-radius: 10px;
  padding: 10px; display: flex; flex-direction: column; gap: 6px; cursor: pointer;
}
.ai-slot-card:hover { border-color: var(--gold-light); background: var(--elevated); }
.ai-search-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(310px, 1fr)); gap: 10px; }
.ai-hit-card {
  background: var(--panel); border: 1px solid var(--border); border-radius: 10px;
  padding: 10px; display: flex; flex-direction: column; gap: 6px; cursor: pointer;
}
.ai-hit-card:hover { border-color: var(--gold-light); background: var(--panel2); }
.ai-hl {
  background: var(--inset); border-left: 3px solid var(--gold); border-radius: 5px;
  padding: 5px 7px; font-size: 11px; color: var(--text);
}
.save-arena-bar {
  display: flex; align-items: center; flex-wrap: wrap; gap: 8px;
  margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--border-subtle);
}
.save-arena-btn {
  background: linear-gradient(135deg, rgba(16, 185, 129, 0.22), rgba(5, 150, 105, 0.28));
  border: 1px solid rgba(52, 211, 153, 0.55);
  color: #a7f3d0;
  border-radius: 8px;
  padding: 5px 12px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.save-arena-btn:hover:not(:disabled) {
  background: linear-gradient(135deg, rgba(16, 185, 129, 0.34), rgba(5, 150, 105, 0.42));
  border-color: #6ee7b7;
  color: #ecfdf5;
}
.save-arena-btn:disabled { opacity: 0.6; cursor: wait; }
.breed-mini-btn {
  background: rgba(245, 158, 11, 0.16);
  border: 1px solid rgba(245, 158, 11, 0.48);
  color: var(--gold-light);
  border-radius: 6px;
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  margin-left: 6px;
  white-space: nowrap;
}
.breed-mini-btn:hover:not(:disabled) {
  background: rgba(245, 158, 11, 0.30);
  border-color: var(--gold-light);
}
.breed-mini-btn:disabled { opacity: 0.6; cursor: wait; }
.calc-breed-bar {
  grid-column: 1 / -1;
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 10px 14px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}
.player-bar {
  display: none;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 6px 16px;
  background: rgba(15, 13, 24, 0.92);
  border-bottom: 1px solid var(--border-subtle);
  font-size: 11.5px;
  color: var(--text);
  flex-shrink: 0;
}
.pbar-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: var(--inset);
  border: 1px solid var(--border);
  border-radius: 999px;
  padding: 2px 9px;
  white-space: nowrap;
}
.pbar-pill b { color: var(--gold-light); }
@media (max-width: 1150px) {
  #drawer:not(.empty) {
    position: fixed;
    top: 0;
    right: 0;
    bottom: 0;
    width: 390px;
    max-width: 92vw;
    z-index: 75;
    box-shadow: -12px 0 36px rgba(0, 0, 0, 0.78);
  }
}
@media (max-width: 1000px) {
  .enemy-grid, .matchup-grid, .ai-team-grid { grid-template-columns: 1fr; }
}
</style>
</head>
<body>
<header>
  <h1>🐉 Dragon Realm — Sơ Đồ Lai Tạo</h1>
  <div class="tabs">
    <button class="tab-btn active" onclick="switchTab('graph')">🕸️ Sơ Đồ Phả Hệ</button>
    <button class="tab-btn" onclick="switchTab('table')">📊 Bách Khoa</button>
    <button class="tab-btn" onclick="switchTab('ai')">🤖 AI Tìm Kiếm</button>
    <button class="tab-btn" onclick="switchTab('farm')">🌱 Vườn Cây</button>
    <button class="tab-btn" onclick="switchTab('island')">🏝️ Đảo Rồng</button>
    <button class="tab-btn" onclick="switchTab('storage')">🎒 Kho Rồng</button>
    <button class="tab-btn" onclick="switchTab('orbs')">🔮 Kho Mảnh</button>
    <button class="tab-btn" onclick="switchTab('breed')">🥚 Lai Ấp</button>
    <button class="tab-btn" onclick="switchTab('squads')">🛡️ Đội Hình</button>
  </div>
  <div class="header-meta" id="hdr-meta"></div>
</header>
<div id="player-bar" class="player-bar"></div>

<div class="main">
  <!-- TAB 1: GRAPH -->
  <div id="view-graph" class="view active">
    <div class="toolbar">
      <input id="g-search" type="text" placeholder="Tìm #mã hoặc tên rồng..." oninput="onGraphFilter()" style="width:190px">
      <select id="g-tier" onchange="onGraphFilter()"><option value="">Tất cả Bậc</option></select>
      <select id="g-elem" onchange="onGraphFilter()"><option value="">Tất cả Nguyên tố</option></select>
      <select id="g-elem-mode" onchange="onGraphFilter()">
        <option value="any">Hệ: Chính + Phụ</option>
        <option value="primary">Chỉ Hệ Chính</option>
        <option value="secondary">Chỉ Hệ Phụ</option>
      </select>
      <select id="g-depth" onchange="renderGraphHighlight();scheduleSaveUiState()">
        <option value="1" selected>Focus: 1 đời</option>
        <option value="2">Focus: 2 đời</option>
        <option value="99">Focus: Toàn bộ gốc</option>
      </select>
      <label><input id="g-show-sig" type="checkbox" checked onchange="renderGraph();scheduleSaveUiState()"> Signature</label>
      <label><input id="g-show-sug" type="checkbox" onchange="renderGraph();scheduleSaveUiState()"> Gợi ý dễ kiếm</label>
      <button onclick="clearSelection()">Bỏ chọn</button>
      <button onclick="resetZoom()">Reset Zoom</button>
    </div>
    <div class="graph-wrap" id="graph-wrap">
      <svg id="graph-svg"></svg>
      <div class="legend">
        <span><i class="lg-line" style="background:#f5b942"></i> Signature</span>
        <span><i class="lg-line" style="border-top:2px dashed #4cc9f0"></i> Gợi ý</span>
        <span><i class="lg-line" style="background:#3ddc97;height:3px"></i> Bố mẹ tạo ra (Focus)</span>
        <span><i class="lg-line" style="background:#f5b942;height:3px"></i> Lai ra con (Focus)</span>
      </div>
    </div>
  </div>

  <!-- TAB 5: BACH KHOA (TABLE + SKILLS/SYNERGY) -->
  <div id="view-table" class="view">
    <div class="toolbar" style="gap:6px">
      <button type="button" class="table-sub-btn tab-btn active" data-sub="dragons" onclick="switchTableSubTab('dragons')">🐉 Danh Sách</button>
      <button type="button" class="table-sub-btn tab-btn" data-sub="skills" onclick="switchTableSubTab('skills')">✨ Skill, Nội Tại &amp; Synergy</button>
    </div>
    <div id="table-sub-dragons" class="table-sub-view" style="flex:1;min-height:0;display:flex;flex-direction:column">
      <div class="toolbar">
        <input id="tb-search" type="text" placeholder="Tìm tên / mã / nguyên tố..." oninput="renderTable();scheduleSaveUiState()" style="width:220px">
        <select id="tb-tier" onchange="renderTable();scheduleSaveUiState()"><option value="">Tất cả Bậc</option></select>
        <select id="tb-elem" onchange="renderTable();scheduleSaveUiState()"><option value="">Tất cả Nguyên tố</option></select>
        <select id="tb-elem-mode" onchange="renderTable();scheduleSaveUiState()">
          <option value="any">Hệ: Chính + Phụ</option>
          <option value="primary">Chỉ Hệ Chính</option>
          <option value="secondary">Chỉ Hệ Phụ</option>
        </select>
        <select id="tb-owned" onchange="renderTable();scheduleSaveUiState()">
          <option value="">Tất cả sở hữu</option>
          <option value="owned">✓ Đã có</option>
          <option value="missing">✗ Chưa có</option>
        </select>
        <label><input id="tb-has-passive" type="checkbox" onchange="renderTable();scheduleSaveUiState()"> Có Nội tại</label>
        <button onclick="exportCSV()">⬇ Xuất CSV</button>
        <button onclick="exportJSON()">⬇ Xuất JSON</button>
      </div>
      <div class="table-body">
        <table>
          <thead>
            <tr>
              <th onclick="sortTable('id')">#</th>
              <th onclick="sortTable('name')">Rồng</th>
              <th onclick="sortTable('tier')">Bậc</th>
              <th onclick="sortTable('owned')">Sở hữu</th>
              <th onclick="sortTable('primaryElement')">Hệ Chính (Thủ)</th>
              <th>Hệ Phụ (Công)</th>
              <th onclick="sortTable('passive')">Nội Tại</th>
              <th onclick="sortTable('hp5')">HP 5★</th>
              <th onclick="sortTable('atk5')">ATK 5★</th>
              <th onclick="sortTable('spd')">SPD</th>
              <th onclick="sortTable('goldPerMin')">Vàng/p</th>
              <th onclick="sortTable('hatchMinutes')">Ấp (p)</th>
              <th onclick="sortTable('sigCount')">CT Sig</th>
              <th onclick="sortTable('hubScore')">Trụ cột (Sig)</th>
              <th onclick="sortTable('totalUseScore')">Tổng liên kết</th>
              <th>Lai</th>
            </tr>
          </thead>
          <tbody id="tb-rows"></tbody>
        </table>
      </div>
    </div>
    <div id="table-sub-skills" class="table-sub-view" style="display:none;flex:1;min-height:0;overflow-y:auto;padding:16px 20px;flex-direction:column;gap:14px">
      <div id="skills-body"></div>
    </div>
  </div>

  <!-- TAB 6: AI SEARCH & TEAM BUILDER -->
  <div id="view-ai" class="view">
    <div class="toolbar">
      <span style="color:var(--muted)">Loại đội hình:</span>
      <select id="ai-team-count" onchange="runAiAssistant()">
        <option value="1" selected>🗺️ Campaign (1 Đội × 3 slot)</option>
        <option value="3">🏟️ Arena (3 Đội × 3 slot)</option>
      </select>
      <span id="ai-strat-wrap" style="display:none;align-items:center;gap:6px">
        <span style="color:var(--muted)">Kiểu xếp 3 đội:</span>
        <select id="ai-team-strat" onchange="runAiAssistant()">
          <option value="top" selected>Đội 1 mạnh nhất → Đội 3</option>
          <option value="balanced">Cân đều 3 đội</option>
        </select>
      </span>
      <span style="color:var(--muted)">Bậc tối thiểu:</span>
      <select id="ai-mintier" onchange="runAiAssistant()">
        <option value="">Tất cả Bậc</option>
        <option value="R">Từ R trở lên</option>
        <option value="VR">Từ VR trở lên</option>
        <option value="E">Từ E trở lên</option>
        <option value="L">Từ L trở lên</option>
        <option value="M">Từ M trở lên</option>
      </select>
      <label><input id="ai-owned-only" type="checkbox" onchange="runAiAssistant()"> Chỉ rồng tôi có (<span id="ai-owned-cnt">0</span>)</label>
    </div>
    <div class="ai-body">
      <div class="ai-prompt-box">
        <div class="ai-input-row">
          <input id="ai-query" type="text" placeholder="Hỏi AI (VD: tìm rồng hồi sinh, build team tốt nhất hiện có, build 3 đội hình hồi máu + khiên + choáng...)" onkeydown="if(event.key==='Enter')runAiAssistant()">
          <button class="ai-go-btn" onclick="runAiAssistant()">🤖 Phân tích &amp; Tìm</button>
        </div>
        <div class="ai-chips">
          <button class="ai-chip" onclick="useAiPrompt('build 1 team tốt nhất hiện có', 1, true)">🏆 1 Team tốt nhất hiện có</button>
          <button class="ai-chip" onclick="useAiPrompt('build 3 đội hình tốt nhất hiện có', 3, true)">🏆🏆🏆 3 Team tốt nhất hiện có (9 rồng)</button>
          <button class="ai-chip" onclick="useAiPrompt('build team hồi sinh + hồi máu + choáng', 1, false)">💖 Team Hồi sinh + Hồi máu + Choáng</button>
          <button class="ai-chip" onclick="useAiPrompt('build 3 đội hình khiên + hồi máu + choáng', 3, false)">🛡️ 3 Team Khiên + Hồi máu + Choáng</button>
          <button class="ai-chip" onclick="useAiPrompt('tìm rồng hồi sinh', 1, false)">✨ Rồng Hồi sinh</button>
          <button class="ai-chip" onclick="useAiPrompt('tìm rồng xuyên khiên', 1, false)">🗡️ Rồng Xuyên khiên</button>
          <button class="ai-chip" onclick="useAiPrompt('tìm rồng phản sát thương', 1, false)">🔁 Rồng Phản sát thương</button>
          <button class="ai-chip" onclick="useAiPrompt('tìm rồng hồi máu bậc L', 1, false)">🩸 Rồng Hồi máu bậc L</button>
          <button class="ai-chip" onclick="useAiPrompt('rồng kiếm vàng nhiều nhất', 1, false)">🪙 Kiếm vàng nhiều nhất</button>
        </div>
      </div>
      <div id="ai-results" style="display:flex;flex-direction:column;gap:12px"></div>
    </div>
  </div>

  <!-- TAB 7: FARM -->
  <div id="view-farm" class="view">
    <div style="flex:1;overflow-y:auto;padding:16px 20px;display:flex;flex-direction:column;gap:14px">
      <div id="farm-body"></div>
    </div>
  </div>

  <!-- TAB 7B: ISLAND (DAO RONG) -->
  <div id="view-island" class="view">
    <div style="flex:1;overflow-y:auto;padding:16px 20px;display:flex;flex-direction:column;gap:14px">
      <div id="island-body"></div>
    </div>
  </div>

  <!-- TAB 8: STORAGE (KHO RONG + DAI CONG HUONG) -->
  <div id="view-storage" class="view">
    <div class="toolbar" style="gap:6px">
      <button type="button" class="storage-sub-btn tab-btn active" data-sub="list" onclick="switchStorageSubTab('list')">🎒 Kho Rồng</button>
      <button type="button" class="storage-sub-btn tab-btn" data-sub="resonance" onclick="switchStorageSubTab('resonance')">🔮 Đài Cộng Hưởng <span id="res-sub-badge" style="font-size:10.5px;opacity:.9"></span></button>
    </div>
    <div id="storage-sub-list" class="storage-sub-view" style="flex:1;min-height:0;overflow-y:auto;padding:16px 20px;display:flex;flex-direction:column;gap:14px">
      <div id="storage-body"></div>
    </div>
    <div id="storage-sub-resonance" class="storage-sub-view" style="display:none;flex:1;min-height:0;overflow-y:auto;padding:16px 20px;flex-direction:column;gap:14px">
      <div id="resonance-body"></div>
    </div>
  </div>

  <!-- TAB 8B: ORBS (KHO MANH) -->
  <div id="view-orbs" class="view">
    <div style="flex:1;overflow-y:auto;padding:16px 20px;display:flex;flex-direction:column;gap:14px">
      <div id="storage-orbs-body"></div>
    </div>
  </div>

  <!-- TAB 9: BREED & HATCH (LAI AP + LO TRINH + GHEP CAP) -->
  <div id="view-breed" class="view">
    <div class="toolbar" style="gap:6px">
      <button type="button" class="breed-sub-btn tab-btn active" data-sub="slots" onclick="switchBreedSubTab('slots')">🥚 Hang Lai &amp; Lò Ấp</button>
      <button type="button" class="breed-sub-btn tab-btn" data-sub="tree" onclick="switchBreedSubTab('tree')">🌳 Lộ Trình Lai</button>
      <button type="button" class="breed-sub-btn tab-btn" data-sub="calc" onclick="switchBreedSubTab('calc')">🧬 Ghép Cặp Ngược</button>
    </div>
    <div id="breed-sub-slots" class="breed-sub-view" style="flex:1;min-height:0;overflow-y:auto;padding:16px 20px;display:flex;flex-direction:column;gap:14px">
      <div id="breed-body"></div>
    </div>
    <div id="breed-sub-tree" class="breed-sub-view" style="display:none;flex:1;min-height:0;flex-direction:column">
      <div class="toolbar">
        <span style="color:var(--muted)">Chọn rồng mục tiêu:</span>
        <select id="t-select" onchange="renderTree()" style="min-width:260px"></select>
        <select id="t-depth" onchange="renderTree()">
          <option value="2">Độ sâu: 2 tầng</option>
          <option value="3" selected>Độ sâu: 3 tầng</option>
          <option value="5">Độ sâu: 5 tầng</option>
        </select>
        <label><input id="t-inc-sug" type="checkbox" checked onchange="renderTree()"> Hiện cả cặp gợi ý</label>
        <button onclick="setAllTreeCollapsed(false)">📂 Mở hết</button>
        <button onclick="setAllTreeCollapsed(true)">📁 Thu gọn hết</button>
      </div>
      <div class="tree-body" id="tree-body"></div>
    </div>
    <div id="breed-sub-calc" class="breed-sub-view" style="display:none;flex:1;min-height:0;flex-direction:column">
      <div class="toolbar">
        <span style="color:var(--muted)">Rồng A:</span>
        <select id="c-a" onchange="renderCalc()" style="min-width:220px"></select>
        <span style="color:var(--gold);font-weight:700">+</span>
        <span style="color:var(--muted)">Rồng B:</span>
        <select id="c-b" onchange="renderCalc()" style="min-width:220px"></select>
        <button onclick="swapCalc()">⇄ Đổi</button>
      </div>
      <div class="calc-body" id="calc-body"></div>
    </div>
  </div>

  <!-- TAB 11: SQUADS (DOI HINH + KHAC CHE 3V3) -->
  <div id="view-squads" class="view">
    <div class="toolbar" style="gap:6px">
      <button type="button" class="squads-sub-btn tab-btn active" data-sub="manage" onclick="switchSquadsSubTab('manage')">🛡️ Quản Lý</button>
      <button type="button" class="squads-sub-btn tab-btn" data-sub="counter" onclick="switchSquadsSubTab('counter')">⚔️ Khắc Chế 3v3</button>
    </div>
    <div id="squads-sub-manage" class="squads-sub-view" style="flex:1;min-height:0;overflow-y:auto;padding:16px 20px;display:flex;flex-direction:column;gap:14px">
      <div id="squads-body"></div>
    </div>
    <div id="squads-sub-counter" class="squads-sub-view" style="display:none;flex:1;min-height:0;flex-direction:column">
      <div class="toolbar">
        <span style="color:var(--muted)">Loại đội hình:</span>
        <select id="ct-battle-mode" onchange="onCounterBattleModeChange()">
          <option value="campaign" selected>🗺️ Campaign</option>
          <option value="arena">🏟️ Arena</option>
          <option value="abyss">🗼 Abyss</option>
          <option value="boss">👹 Boss</option>
        </select>
        <span style="color:var(--muted)">Bậc tối thiểu:</span>
        <select id="ct-mintier" onchange="renderCounter()">
          <option value="">Tất cả Bậc</option>
          <option value="R">Từ R trở lên</option>
          <option value="VR">Từ VR trở lên</option>
          <option value="E">Từ E trở lên</option>
          <option value="L">Từ L trở lên</option>
          <option value="M">Từ M trở lên</option>
        </select>
        <span style="color:var(--muted)">Ưu tiên:</span>
        <select id="ct-mode" onchange="renderCounter()">
          <option value="balanced" selected>Cân bằng (Khắc hệ + Chỉ số)</option>
          <option value="winrate">🏆 Tối ưu Xác suất thắng (Win %)</option>
          <option value="element">Ưu tiên Khắc hệ tuyệt đối</option>
          <option value="stats">Ưu tiên Chỉ số (HP/ATK/SPD)</option>
          <option value="speed">⚡ Ưu tiên Tốc độ (Đánh trước)</option>
          <option value="synergy">✨ Ưu tiên Cộng Hưởng (Synergy)</option>
        </select>
        <span id="ct-pref-syn"></span>
        <button type="button" id="btn-ct-optimize" onclick="runCounterOptimize()" style="background:linear-gradient(135deg,#b45309,#d97706);color:#fff;border:1px solid #f59e0b;border-radius:6px;padding:5px 12px;cursor:pointer;font-size:12px;font-weight:700">⚡ Tối Ưu Khắc Chế</button>
        <button type="button" id="btn-ct-current" onclick="resetCounterToCurrent()" style="display:none;background:var(--elevated);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:5px 10px;cursor:pointer;font-size:11.5px">↩️ Về Team Hiện Tại</button>
        <label><input id="ct-owned-only" type="checkbox" onchange="renderCounter()"> Chỉ rồng tôi có (<span id="owned-count">0</span>)</label>
        <button onclick="openOwnedModal()">🎒 Chọn rồng sở hữu</button>
        <button id="btn-portal-import" onclick="openPortalImportModal()" style="background:rgba(16,185,129,0.16);border-color:rgba(52,211,153,0.45);color:#6ee7b7">📥 Đồng bộ Portal</button>
        <button onclick="toggleMatrix()">📊 Ma trận 12×12</button>
      </div>
      <div id="ct-campaign-bar" style="display:none;background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:10px 12px;flex-direction:column;gap:8px">
        <div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px">
          <span style="font-size:12px;font-weight:700;color:var(--gold-light)">🗺️ Chương &amp; Ải Campaign:</span>
          <select id="ct-camp-map" onchange="onCampaignMapChange()" style="min-width:220px"></select>
          <select id="ct-camp-node" onchange="onCampaignNodeChange()" style="min-width:220px"></select>
          <button type="button" onclick="syncArenaCloudNow()" style="background:rgba(16,185,129,.16);color:#6ee7b7;border:1px solid rgba(52,211,153,.45);border-radius:6px;padding:4px 10px;cursor:pointer;font-size:11.5px;font-weight:700">🔄 Đồng bộ Cloud</button>
          <span id="ct-camp-cloud-status" style="font-size:11px;color:var(--muted)"></span>
          <span id="ct-camp-loading" style="font-size:11.5px;color:var(--muted)"></span>
        </div>
        <div id="ct-camp-info" style="font-size:11.5px;color:var(--muted);line-height:1.45"></div>
      </div>
      <div id="ct-arena-bar" style="display:none;background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:10px 12px;flex-direction:column;gap:6px">
        <div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px">
          <span style="font-size:12px;font-weight:700;color:var(--gold-light)">🏟️ Đối thủ Arena:</span>
          <select id="ct-arena-opp" onchange="onArenaOpponentChange()" style="min-width:280px"></select>
          <button type="button" onclick="syncArenaCloudNow()" style="background:rgba(16,185,129,.16);color:#6ee7b7;border:1px solid rgba(52,211,153,.45);border-radius:6px;padding:4px 10px;cursor:pointer;font-size:11.5px;font-weight:700">🔄 Đồng bộ Cloud</button>
          <span id="ct-arena-cloud-status" style="font-size:11px;color:var(--muted)"></span>
        </div>
        <div id="ct-arena-opp-info" style="font-size:11.5px;color:var(--muted)"></div>
      </div>
      <div id="ct-abyss-bar" style="display:none;background:var(--panel);border:1px solid rgba(167,139,250,.45);border-radius:10px;padding:10px 12px;flex-direction:column;gap:6px">
        <div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;justify-content:space-between">
          <span id="ct-abyss-title" style="font-size:12px;font-weight:700;color:#c4b5fd">🗼 Vực Thẳm Vô Tận (Abyss)</span>
          <button type="button" onclick="applyAbyssFloorToCounter(true)" style="background:rgba(167,139,250,.18);color:#e9d5ff;border:1px solid rgba(167,139,250,.45);border-radius:6px;padding:4px 10px;cursor:pointer;font-size:11.5px;font-weight:700">🔄 Nạp địch tầng hiện tại</button>
        </div>
        <div id="ct-abyss-info" style="font-size:11.5px;color:var(--muted);line-height:1.45"></div>
      </div>
      <div class="counter-body">
        <div id="matrix-wrap" class="matrix-box" style="display:none"></div>
        <div>
          <div id="ct-enemy-heading" style="font-size:12px;font-weight:700;color:var(--red);margin-bottom:6px;text-transform:uppercase;letter-spacing:.6px">🎯 Chọn Đội Hình Đối Phương (3 Rồng)</div>
          <div id="ct-enemy-teams" style="display:flex;flex-direction:column;gap:10px">
            <div id="ct-enemy-team-0">
              <div id="ct-enemy-subhead-0" style="display:none;font-size:11.5px;font-weight:700;color:var(--gold-light);margin-bottom:4px">Đội Địch #1</div>
              <div id="ct-enemy-syn-0" style="margin-bottom:6px"></div>
              <div class="enemy-grid">
                <div class="enemy-slot">
                  <div class="enemy-slot-head"><span>Địch #1</span><span id="en-weak-0" style="font-weight:500;color:var(--muted)"></span></div>
                  <select id="en-0" onchange="renderCounter()"></select>
                  <div id="en-info-0" class="enemy-mini"></div>
                </div>
                <div class="enemy-slot">
                  <div class="enemy-slot-head"><span>Địch #2</span><span id="en-weak-1" style="font-weight:500;color:var(--muted)"></span></div>
                  <select id="en-1" onchange="renderCounter()"></select>
                  <div id="en-info-1" class="enemy-mini"></div>
                </div>
                <div class="enemy-slot">
                  <div class="enemy-slot-head"><span>Địch #3</span><span id="en-weak-2" style="font-weight:500;color:var(--muted)"></span></div>
                  <select id="en-2" onchange="renderCounter()"></select>
                  <div id="en-info-2" class="enemy-mini"></div>
                </div>
              </div>
            </div>
            <div id="ct-enemy-team-1" style="display:none">
              <div style="font-size:11.5px;font-weight:700;color:var(--gold-light);margin-bottom:4px">Đội Địch #2</div>
              <div id="ct-enemy-syn-1" style="margin-bottom:6px"></div>
              <div class="enemy-grid">
                <div class="enemy-slot">
                  <div class="enemy-slot-head"><span>Địch #1</span><span id="en-weak-3" style="font-weight:500;color:var(--muted)"></span></div>
                  <select id="en-3" onchange="renderCounter()"></select>
                  <div id="en-info-3" class="enemy-mini"></div>
                </div>
                <div class="enemy-slot">
                  <div class="enemy-slot-head"><span>Địch #2</span><span id="en-weak-4" style="font-weight:500;color:var(--muted)"></span></div>
                  <select id="en-4" onchange="renderCounter()"></select>
                  <div id="en-info-4" class="enemy-mini"></div>
                </div>
                <div class="enemy-slot">
                  <div class="enemy-slot-head"><span>Địch #3</span><span id="en-weak-5" style="font-weight:500;color:var(--muted)"></span></div>
                  <select id="en-5" onchange="renderCounter()"></select>
                  <div id="en-info-5" class="enemy-mini"></div>
                </div>
              </div>
            </div>
            <div id="ct-enemy-team-2" style="display:none">
              <div style="font-size:11.5px;font-weight:700;color:var(--gold-light);margin-bottom:4px">Đội Địch #3</div>
              <div id="ct-enemy-syn-2" style="margin-bottom:6px"></div>
              <div class="enemy-grid">
                <div class="enemy-slot">
                  <div class="enemy-slot-head"><span>Địch #1</span><span id="en-weak-6" style="font-weight:500;color:var(--muted)"></span></div>
                  <select id="en-6" onchange="renderCounter()"></select>
                  <div id="en-info-6" class="enemy-mini"></div>
                </div>
                <div class="enemy-slot">
                  <div class="enemy-slot-head"><span>Địch #2</span><span id="en-weak-7" style="font-weight:500;color:var(--muted)"></span></div>
                  <select id="en-7" onchange="renderCounter()"></select>
                  <div id="en-info-7" class="enemy-mini"></div>
                </div>
                <div class="enemy-slot">
                  <div class="enemy-slot-head"><span>Địch #3</span><span id="en-weak-8" style="font-weight:500;color:var(--muted)"></span></div>
                  <select id="en-8" onchange="renderCounter()"></select>
                  <div id="en-info-8" class="enemy-mini"></div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div>
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:6px">
            <span id="ct-matchup-heading" style="font-size:12px;font-weight:700;color:var(--green);text-transform:uppercase;letter-spacing:.6px">⚔️ Đội Hình Khắc Chế Tối Ưu (3 Rồng)</span>
            <span id="ct-summary" style="font-size:12px;color:var(--muted)"></span>
          </div>
          <div id="matchup-grid" class="matchup-grid"></div>
        </div>
      </div>
    </div>
  </div>

  <!-- CAPTCHA VERIFY MODAL -->
  <div id="captcha-modal" class="modal-bg" onclick="if(event.target===this)closeCaptchaModal()">
    <div class="modal-card" style="width:420px;max-width:94vw">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
        <b style="color:#fca5a5;font-size:14px">🛡️ Xác Minh Người Thật (Vườn Cây)</b>
        <button onclick="closeCaptchaModal()" style="background:#2a2a4a;color:#eee;border:1px solid var(--border);border-radius:5px;padding:3px 9px;cursor:pointer;font-size:12px">✕</button>
      </div>
      <div id="captcha-prompt" style="font-size:12px;color:var(--muted)"></div>
      <div style="display:flex;justify-content:center;padding:8px;background:var(--inset);border:1px solid var(--border);border-radius:8px">
        <img id="captcha-img" alt="CAPTCHA" style="max-width:100%;max-height:110px;border-radius:6px;background:#fff;padding:4px">
      </div>
      <input id="captcha-answer" type="text" autocomplete="off" placeholder="Nhập chính xác mã trong ảnh..." onkeydown="if(event.key==='Enter')uiSubmitCaptcha()" style="width:100%;background:var(--inset);color:var(--text);border:1px solid var(--border-strong);border-radius:7px;padding:9px 12px;font:700 15px monospace;letter-spacing:2px;text-align:center;outline:none">
      <label style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);cursor:pointer">
        <input id="captcha-resume-auto" type="checkbox"> Tự bật lại 🤖 Auto Vườn Cây sau khi xác minh
      </label>
      <div id="captcha-msg" style="font-size:12px;min-height:16px"></div>
      <div style="display:flex;justify-content:flex-end;gap:8px">
        <button onclick="closeCaptchaModal()" style="background:var(--elevated);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:7px 12px;cursor:pointer;font-size:12px">Để sau</button>
        <button id="captcha-submit-btn" onclick="uiSubmitCaptcha()" style="background:linear-gradient(135deg,#2e7d32,#43a047);color:#fff;border:1px solid #66bb6a;border-radius:6px;padding:7px 16px;cursor:pointer;font-size:12px;font-weight:700">✅ Gửi xác minh</button>
      </div>
    </div>
  </div>

  <!-- SHARED AUTO LOG MODAL -->
  <div id="auto-log-modal" class="modal-bg" onclick="if(event.target===this)closeAutoLogModal()">
    <div class="modal-card" style="width:640px;max-width:95vw">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
        <b style="color:var(--gold-light);font-size:14px">📋 Nhật Ký Auto Chung (Lai • Ấp • Phân Rã • Vườn Cây)</b>
        <div style="display:flex;gap:6px">
          <button onclick="window.clearAutoLogs && window.clearAutoLogs()" style="background:#4a1d2a;color:#fff;border:1px solid #7a2a3e;border-radius:5px;padding:3px 9px;cursor:pointer;font-size:12px">🗑️ Xóa log</button>
          <button onclick="closeAutoLogModal()" style="background:#2a2a4a;color:#eee;border:1px solid var(--border);border-radius:5px;padding:3px 9px;cursor:pointer;font-size:12px">✕</button>
        </div>
      </div>
      <div id="auto-log-modal-badges" style="display:flex;flex-wrap:wrap;gap:6px;font-size:11.5px"></div>
      <div id="auto-log-modal-list" style="background:var(--inset);border:1px solid var(--border);border-radius:8px;padding:10px 12px;max-height:55vh;overflow-y:auto;font:12px/1.6 monospace;color:var(--text);display:flex;flex-direction:column;gap:4px"></div>
    </div>
  </div>

  <!-- PORTAL IMPORT MODAL -->
  <div id="portal-import-modal" class="modal-bg" onclick="if(event.target===this)closePortalImportModal()">
    <div class="modal-card" style="width:580px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
        <b style="color:var(--green);font-size:14px">📥 Đồng bộ Rồng Sở Hữu từ Web Portal (không cần tool)</b>
        <button onclick="closePortalImportModal()" style="background:#2a2a4a;color:#eee;border:1px solid var(--border);border-radius:5px;padding:3px 9px;cursor:pointer;font-size:12px">✕</button>
      </div>
      <div style="font-size:12px;color:var(--muted);line-height:1.65;background:#0d1428;border:1px solid #1d2b4e;border-radius:7px;padding:10px">
        <b>Bước 1:</b> <a href="https://daoverse.duckdns.org/portal?tab=my" target="_blank" rel="noopener" style="color:var(--accent);font-weight:700">Mở trang Web Portal</a> và đăng nhập bằng OTP (nếu muốn đồng bộ rồng đang sở hữu).<br>
        <b>Bước 2:</b> Mở link cần đồng bộ → nhấn <b>Ctrl+A</b> rồi <b>Ctrl+C</b>:<br>
        <div style="margin:4px 0;display:flex;gap:8px;flex-wrap:wrap">
          <a href="https://daoverse.duckdns.org/api/portal/me" target="_blank" rel="noopener" style="display:inline-block;background:#1d3560;color:#fff;padding:2px 9px;border-radius:4px;text-decoration:none;font-weight:700">🔗 /api/portal/me (Rồng sở hữu)</a>
          <a href="https://daoverse.duckdns.org/api/portal/dragons" target="_blank" rel="noopener" style="display:inline-block;background:#2a3556;color:#fff;padding:2px 9px;border-radius:4px;text-decoration:none;font-weight:700">🔗 /api/portal/dragons (Danh sách rồng &amp; Skill)</a>
        </div>
        <b>Bước 3:</b> Dán (<b>Ctrl+V</b>) vào ô bên dưới rồi bấm <b>✅ Áp dụng</b> (tự nhận diện loại JSON).
      </div>
      <textarea id="portal-import-json" rows="7" placeholder='Dán JSON từ /api/portal/me hoặc /api/portal/dragons vào đây...' style="width:100%;background:#091022;color:var(--text);border:1px solid var(--border);border-radius:6px;padding:8px;font:12px monospace;resize:vertical;outline:none"></textarea>
      <div id="portal-import-msg" style="font-size:12px;min-height:18px"></div>
      <div style="display:flex;justify-content:flex-end;gap:8px">
        <button onclick="clearPortalImport()" style="background:#4a1d2a;color:#fff;border:1px solid #7a2a3e;border-radius:5px;padding:6px 10px;cursor:pointer;font-size:12px">Xóa dữ liệu đã lưu</button>
        <button onclick="applyPortalImport()" style="background:#1a5a3e;color:#fff;border:1px solid #2a8a5e;border-radius:5px;padding:6px 14px;cursor:pointer;font-size:12px;font-weight:700">✅ Áp dụng</button>
      </div>
    </div>
  </div>

  <!-- OWNED DRAGONS MODAL -->
  <div id="owned-modal" class="modal-bg" onclick="if(event.target===this)closeOwnedModal()">
    <div class="modal-card">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
        <b style="color:var(--gold);font-size:14px">🎒 Chọn các rồng bạn đang sở hữu</b>
        <div style="display:flex;gap:6px">
          <input id="owned-search" type="text" placeholder="Tìm rồng..." oninput="renderOwnedGrid()" style="background:var(--panel2);color:var(--text);border:1px solid var(--border);border-radius:5px;padding:4px 8px;font-size:12px">
          <button onclick="clearOwned()" style="background:#4a1d2a;color:#fff;border:1px solid #7a2a3e;border-radius:5px;padding:4px 8px;cursor:pointer;font-size:11px">Bỏ chọn hết</button>
          <button onclick="closeOwnedModal()" style="background:#1d3560;color:#fff;border:1px solid var(--accent);border-radius:5px;padding:4px 10px;cursor:pointer;font-size:12px">Xong</button>
        </div>
      </div>
      <div id="owned-grid" class="owned-grid"></div>
    </div>
  </div>

  <!-- DETAIL DRAWER -->
  <aside id="drawer" class="empty">
    <div>
      <div style="font-size:28px;margin-bottom:6px">🐉</div>
      <div>Click vào bất kỳ con rồng nào để xem ảnh thẻ, công thức lai tạo và các rồng liên quan.</div>
    </div>
  </aside>
</div>

<script>
const DATA = ${jsonData};
const BY_ID = {};
DATA.dragons.forEach(d => { BY_ID[d.id] = d; });

const ELEM_META = DATA.elementMeta || [];
const ELEM_BY_KEY = {};
ELEM_META.forEach(m => { ELEM_BY_KEY[m.key] = m; });

function getMultiplier(atkEl, defPrimaryEl) {
  if (!atkEl || !defPrimaryEl) return 1;
  if (atkEl === defPrimaryEl) return 0.5;
  const meta = ELEM_BY_KEY[atkEl];
  if (meta && Array.isArray(meta.strong) && meta.strong.includes(defPrimaryEl)) return 2;
  return 1;
}

function getWeaknesses(primaryEl) {
  if (!primaryEl) return [];
  return ELEM_META.filter(m => m.strong.includes(primaryEl)).map(m => m.key);
}

function getOffenseTargets(elemKeys) {
  const set = new Set();
  (elemKeys || []).forEach(k => {
    const m = ELEM_BY_KEY[k];
    if (m) m.strong.forEach(t => set.add(t));
  });
  return Array.from(set);
}

function elemLabel(key) {
  const m = ELEM_BY_KEY[key];
  return m ? (m.emoji + ' ' + m.key) : (key || '—');
}

function elemBadge(key, isPrimary) {
  if (!key) return '';
  return '<span class="el-badge ' + (isPrimary ? 'el-primary' : 'el-sub') + '">' + elemLabel(key) + '</span>';
}

const SKILL_PREFIX_TO_KEY = {
  FL: 'Lửa', SE: 'Biển', NA: 'Tự Nhiên', TE: 'Đất',
  EL: 'Sấm', IC: 'Băng', LI: 'Ánh Sáng', DA: 'Bóng Tối',
  CH: 'Hỗn Mang', TI: 'Thời Không', PU: 'Thuần Khiết', PR: 'Nguyên Thủy',
};

function getSkillElementKey(sk) {
  if (!sk) return '';
  if (sk.emoji) {
    const m = ELEM_META.find(x => x.emoji === sk.emoji);
    if (m) return m.key;
  }
  const code = String(sk.id || '').slice(0, 2).toUpperCase();
  return SKILL_PREFIX_TO_KEY[code] || '';
}

let _skillCatalogCache = null;
function getSkillCatalog() {
  if (_skillCatalogCache && !window.__SKILL_CATALOG_DIRTY__) return _skillCatalogCache;
  window.__SKILL_CATALOG_DIRTY__ = false;
  const byId = new Map();
  const byElem = new Map();
  (DATA.dragons || []).forEach(d => {
    (d.skills || []).forEach(s => {
      if (!s || (!s.id && !s.name)) return;
      const sid = s.id || s.name;
      if (!byId.has(sid)) {
        const obj = Object.assign({}, s, { elemKey: getSkillElementKey(s) });
        byId.set(sid, obj);
        if (obj.elemKey && !obj.isSignature) {
          if (!byElem.has(obj.elemKey)) byElem.set(obj.elemKey, []);
          byElem.get(obj.elemKey).push(obj);
        }
      }
    });
  });
  _skillCatalogCache = { byId, byElem };
  return _skillCatalogCache;
}

function getDragonAttackElements(d) {
  const set = new Set(d?.elementKeys || []);
  (d?.skills || []).forEach(s => {
    const k = getSkillElementKey(s);
    if (k) set.add(k);
  });
  return Array.from(set);
}

const SYNERGY_CATALOG = [
  { id: 'inferno_2', emoji: '🔥', label: 'Hỏa Ngục', requirement: '2 Rồng mang hệ Lửa', summary: '+18% ATK toàn đội', color: '#fb923c' },
  { id: 'inferno_3', emoji: '🔥', label: 'Hỏa Ngục Cực Đại', requirement: '3 Rồng mang hệ Lửa', summary: '+28% ATK & Thiêu Đốt địch ngay lượt 1', color: '#f97316' },
  { id: 'frost_tide', emoji: '❄️', label: 'Hàn Thủy Hộ Thể', requirement: 'Có hệ Biển & Băng trong đội', summary: 'Khiên 18% HP đầu trận & -12% sát thương nhận', color: '#38bdf8' },
  { id: 'verdant_earth', emoji: '🌿', label: 'Đại Địa Sinh Trường', requirement: 'Có hệ Tự Nhiên & Đất trong đội', summary: '+15% Max HP & Hồi 5% HP mỗi cuối lượt', color: '#22c55e' },
  { id: 'storm_radiance', emoji: '⚡', label: 'Lôi Quang Tốc Chiến', requirement: 'Có hệ Sấm & Ánh Sáng trong đội', summary: '+18% SPD & +12% Chí Mạng toàn đội', color: '#facc15' },
  { id: 'celestial_order', emoji: '⏳', label: 'Thời Không Thuần Khiết', requirement: '≥ 2 Rồng hệ Thời Không / Thuần Khiết / Nguyên Thủy', summary: '+15% Sát thương Kỹ năng & +10% SPD', color: '#e2e8f0' },
  { id: 'prismatic_harmony', emoji: '🌈', label: 'Tứ Linh Hòa Hợp', requirement: 'Đội 3 Rồng phủ ≥ 5 Nguyên Tố khác nhau', summary: '+12% HP/ATK/SPD & +15% Sát thương Khắc Hệ', color: '#ec4899' },
];

const SYNERGY_REQ_ELEMS = {
  inferno_2: ['Lửa'],
  inferno_3: ['Lửa'],
  frost_tide: ['Biển', 'Băng'],
  verdant_earth: ['Tự Nhiên', 'Đất'],
  storm_radiance: ['Sấm', 'Ánh Sáng'],
  celestial_order: ['Thời Không', 'Thuần Khiết', 'Nguyên Thủy'],
  prismatic_harmony: [],
};

function getPreferredSynergies() {
  if (!window._preferredSynergies) {
    try {
      const raw = JSON.parse(localStorage.getItem('dragon_preferred_synergies') || '[]');
      window._preferredSynergies = new Set(Array.isArray(raw) ? raw.filter(id => SYNERGY_CATALOG.some(s => s.id === id)) : []);
    } catch {
      window._preferredSynergies = new Set();
    }
  }
  return window._preferredSynergies;
}

function savePreferredSynergies() {
  try { localStorage.setItem('dragon_preferred_synergies', JSON.stringify(Array.from(getPreferredSynergies()))); } catch {}
}

function matchesPreferredSynergy(synId, prefSet) {
  if (!prefSet || !prefSet.size) return false;
  return prefSet.has(synId) || (prefSet.has('inferno_2') && synId === 'inferno_3');
}

function getPreferredSynergyReqElems(prefSet) {
  const req = new Set();
  if (!prefSet || !prefSet.size) return req;
  prefSet.forEach(id => { (SYNERGY_REQ_ELEMS[id] || []).forEach(e => req.add(e)); });
  return req;
}

function renderPrefSynergyPickerHtml(scope) {
  const pref = getPreferredSynergies();
  const chips = SYNERGY_CATALOG.filter(s => pref.has(s.id)).map(s =>
    '<span style="font-size:10.5px;padding:1px 6px;border-radius:999px;border:1px solid ' + s.color + ';color:' + s.color + ';background:rgba(255,255,255,.05);font-weight:700">' + s.emoji + ' ' + s.label + '</span>'
  ).join('');
  const opts = SYNERGY_CATALOG.map(s =>
    '<label style="display:flex;align-items:flex-start;gap:7px;padding:6px 9px;cursor:pointer;border-bottom:1px solid var(--border-subtle);font-size:11.5px">' +
      '<input type="checkbox"' + (pref.has(s.id) ? ' checked' : '') + ' onchange="togglePreferredSynergy(&quot;' + s.id + '&quot;)" style="margin-top:2px;cursor:pointer">' +
      '<div style="flex:1;min-width:0">' +
        '<div style="font-weight:700;color:' + s.color + '">' + s.emoji + ' ' + s.label + '</div>' +
        '<div style="font-size:10px;color:var(--muted)">' + s.requirement + ' • ' + s.summary + '</div>' +
      '</div>' +
    '</label>'
  ).join('');
  return '<div class="dsel-wrap" id="pref-syn-wrap-' + scope + '" style="width:auto;min-width:0;display:inline-flex;align-items:center;gap:5px;flex-wrap:wrap">' +
    '<button type="button" onclick="togglePrefSynPop(event,&quot;' + scope + '&quot;)" style="background:' + (pref.size ? 'rgba(139,92,246,.22)' : 'var(--inset)') + ';color:' + (pref.size ? '#ddd6fe' : 'var(--text)') + ';border:1px solid ' + (pref.size ? 'rgba(167,139,250,.6)' : 'var(--border)') + ';border-radius:6px;padding:5px 9px;cursor:pointer;font-size:11.5px;font-weight:700">' +
      '✨ Ưu tiên CH' + (pref.size ? ' (' + pref.size + ')' : '') + ' ▾' +
    '</button>' +
    chips +
    (pref.size ? '<button type="button" onclick="clearPreferredSynergies(event)" title="Bỏ chọn tất cả cộng hưởng ưu tiên" style="background:transparent;color:var(--muted);border:1px solid var(--border-subtle);border-radius:5px;padding:2px 6px;cursor:pointer;font-size:10.5px">✕</button>' : '') +
    '<div class="dsel-pop" style="min-width:300px;max-width:92vw;left:0;right:auto" onclick="event.stopPropagation()">' +
      '<div style="padding:7px 10px;font-size:11px;font-weight:700;color:var(--gold-light);border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center">' +
        '<span>✨ Chọn Cộng Hưởng ưu tiên</span>' +
        (pref.size ? '<button type="button" onclick="clearPreferredSynergies(event)" style="background:transparent;color:var(--muted);border:none;cursor:pointer;font-size:11px">Bỏ hết</button>' : '') +
      '</div>' +
      '<div style="max-height:280px;overflow-y:auto">' + opts + '</div>' +
    '</div>' +
  '</div>';
}

window.syncPrefSynergyPickers = function(keepOpenScope) {
  const ctEl = document.getElementById('ct-pref-syn');
  if (ctEl) {
    const wasOpen = keepOpenScope === 'ct' || document.getElementById('pref-syn-wrap-ct')?.classList.contains('open');
    ctEl.innerHTML = renderPrefSynergyPickerHtml('ct');
    if (wasOpen && keepOpenScope) document.getElementById('pref-syn-wrap-ct')?.classList.add('open');
  }
};

window.togglePrefSynPop = function(e, scope) {
  if (e) e.stopPropagation();
  const wrap = document.getElementById('pref-syn-wrap-' + scope);
  if (!wrap) return;
  const wasOpen = wrap.classList.contains('open');
  document.querySelectorAll('[id^="pref-syn-wrap-"].open').forEach(el => el.classList.remove('open'));
  if (!wasOpen) wrap.classList.add('open');
};

function _refreshAfterPrefSynChange(keepOpenScope) {
  const sqOpen = keepOpenScope === 'sq' || document.getElementById('pref-syn-wrap-sq')?.classList.contains('open');
  syncPrefSynergyPickers(keepOpenScope);
  const d = window.__DR_UI_DIRTY__ || (window.__DR_UI_DIRTY__ = {});
  if (_curSquadsSubTab === 'counter' || document.getElementById('squads-sub-counter')?.style.display !== 'none') {
    delete d['squads:counter'];
    renderCounter(true);
    if (keepOpenScope === 'ct') document.getElementById('pref-syn-wrap-ct')?.classList.add('open');
  } else {
    d['squads:counter'] = true;
  }
  if (document.getElementById('view-squads')?.classList.contains('active')) {
    delete d['squads:manage'];
    renderSquadsTab();
    if (keepOpenScope && sqOpen) document.getElementById('pref-syn-wrap-sq')?.classList.add('open');
  } else {
    d['squads:manage'] = true;
  }
}

window.togglePreferredSynergy = function(id) {
  const openEl = document.querySelector('[id^="pref-syn-wrap-"].open');
  const openScope = openEl ? openEl.id.replace('pref-syn-wrap-', '') : '';
  const pref = getPreferredSynergies();
  if (pref.has(id)) pref.delete(id);
  else pref.add(id);
  savePreferredSynergies();
  _refreshAfterPrefSynChange(openScope);
};

window.clearPreferredSynergies = function(e) {
  if (e) e.stopPropagation();
  getPreferredSynergies().clear();
  savePreferredSynergies();
  _refreshAfterPrefSynChange('');
};

document.addEventListener('click', () => {
  document.querySelectorAll('[id^="pref-syn-wrap-"].open').forEach(el => el.classList.remove('open'));
});

function calcTeamSynergies(trio) {
  const dragons = (trio || []).filter(Boolean);
  const allElems = new Set();
  const counts = {};
  dragons.forEach(d => {
    const seen = new Set(d.elementKeys || []);
    seen.forEach(e => {
      allElems.add(e);
      counts[e] = (counts[e] || 0) + 1;
    });
  });
  const list = [];
  if ((counts['Lửa'] || 0) >= 3) {
    list.push({ id: 'inferno_3', label: '🔥 Hỏa Ngục Cực Đại', summary: '+28% ATK & Thiêu Đốt lượt 1', w: 34, aiW: 3400, color: '#f97316' });
  } else if ((counts['Lửa'] || 0) >= 2) {
    list.push({ id: 'inferno_2', label: '🔥 Hỏa Ngục', summary: '+18% ATK', w: 22, aiW: 2200, color: '#fb923c' });
  }
  if (allElems.has('Biển') && allElems.has('Băng')) {
    list.push({ id: 'frost_tide', label: '❄️ Hàn Thủy Hộ Thể', summary: 'Khiên 18% HP & -12% ST', w: 22, aiW: 2200, color: '#38bdf8' });
  }
  if (allElems.has('Tự Nhiên') && allElems.has('Đất')) {
    list.push({ id: 'verdant_earth', label: '🌿 Đại Địa Sinh Trường', summary: '+15% HP & Hồi 5%/lượt', w: 20, aiW: 2000, color: '#22c55e' });
  }
  if (allElems.has('Sấm') && allElems.has('Ánh Sáng')) {
    list.push({ id: 'storm_radiance', label: '⚡ Lôi Quang Tốc Chiến', summary: '+18% SPD & +12% Crit', w: 28, aiW: 2800, color: '#facc15' });
  }
  const celCnt = dragons.filter(d => (d.elementKeys || []).some(e => e === 'Thời Không' || e === 'Thuần Khiết' || e === 'Nguyên Thủy')).length;
  if (celCnt >= 2) {
    list.push({ id: 'celestial_order', label: '⏳ Thời Không Thuần Khiết', summary: '+15% ST Skill & +10% SPD', w: 26, aiW: 2600, color: '#e2e8f0' });
  }
  if (allElems.size >= 5) {
    list.push({ id: 'prismatic_harmony', label: '🌈 Tứ Linh Hòa Hợp', summary: '+12% All & +15% Khắc Hệ', w: 32, aiW: 3200, color: '#ec4899' });
  }
  const activeList = list.slice(0, 3);
  const totalWeight = activeList.reduce((s, x) => s + x.w, 0);
  const totalAiWeight = activeList.reduce((s, x) => s + x.aiW, 0);
  return { list: activeList, totalWeight, totalAiWeight };
}

function renderSynergyBadgesHtml(syns) {
  if (!syns || !syns.list || !syns.list.length) return '';
  return '<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:4px">' + syns.list.map(s =>
    '<span title="' + farmEsc(s.summary) + '" style="font-size:10.5px;padding:2px 7px;border-radius:999px;border:1px solid ' + s.color + ';color:' + s.color + ';background:rgba(255,255,255,.04);font-weight:700">' + s.label + ' <span style="font-weight:500;color:var(--muted)">(' + s.summary + ')</span></span>'
  ).join('') + '</div>';
}

function getBattleContextMeta(battleMode) {
  const mode = battleMode || (document.getElementById('ct-battle-mode')?.value || 'campaign');
  const campCounters = new Set();
  if (mode === 'campaign' && window.__PORTAL_CAMPAIGN__?.active_map?.recommended_counters) {
    window.__PORTAL_CAMPAIGN__.active_map.recommended_counters.forEach(rc => {
      const k = rc.name_vi || SKILL_PREFIX_TO_KEY[String(rc.code || '').toUpperCase()] || '';
      if (k) campCounters.add(k);
    });
  }
  const arenaRuleId = window.__PORTAL_COMBAT__?.arena?.rule_id || '';
  const noShieldHeal = mode === 'arena' && arenaRuleId === 'no_shield_blitz';
  const noHeroics = mode === 'arena' && arenaRuleId === 'no_heroics';
  const maxMythicPerTeam = noHeroics ? 1 : 99;
  const bannedSpeciesIds = new Set();
  if (mode === 'arena' && Array.isArray(window.__PORTAL_COMBAT__?.squad_dragons)) {
    const allowedBySpecies = {};
    window.__PORTAL_COMBAT__.squad_dragons.forEach(sd => {
      const sid = parseInt(String(sd.species_id || '').replace(/[^\\d]/g, ''), 10);
      if (!sid) return;
      if (!allowedBySpecies[sid]) allowedBySpecies[sid] = { hasFree: false, hasBanned: false };
      if (sd.banned) allowedBySpecies[sid].hasBanned = true;
      else allowedBySpecies[sid].hasFree = true;
    });
    Object.keys(allowedBySpecies).forEach(k => {
      if (allowedBySpecies[k].hasBanned && !allowedBySpecies[k].hasFree) bannedSpeciesIds.add(Number(k));
    });
  }
  if (noHeroics && Array.isArray(DATA?.dragons)) {
    DATA.dragons.forEach(d => {
      if (d && String(d.rarity || d.tier || '').toUpperCase() === 'H') bannedSpeciesIds.add(d.id);
    });
  }
  const isBoss = mode === 'boss';
  return { mode, isBoss, campCounters, arenaRuleId, noShieldHeal, noHeroics, maxMythicPerTeam, bannedSpeciesIds };
}

function getAllowedSkillsForDragon(d) {
  const cat = getSkillCatalog();
  const map = new Map();
  (d?.elementKeys || []).forEach(ek => {
    (cat.byElem.get(ek) || []).forEach(s => {
      const k = s.id || s.name;
      if (!map.has(k)) map.set(k, s);
    });
  });
  (d?.skills || []).forEach(s => {
    const k = s.id || s.name;
    if (k && !map.has(k)) map.set(k, Object.assign({}, s, { elemKey: getSkillElementKey(s) }));
  });
  return Array.from(map.values());
}

function getDragonOwnedSkillsInfo(d, preferredUid) {
  const df = window.__PORTAL_DRAGONS_FULL__;
  if (!df || !Array.isArray(df.dragons) || !d) return null;
  const matches = df.dragons.filter(x => parseInt(String(x.species_id || '').replace(/[^\\d]/g, ''), 10) === d.id);
  if (!matches.length) return null;
  matches.sort((a, b) => (Number(b.power || 0) - Number(a.power || 0)) || (Number(b.level || 1) - Number(a.level || 1)));
  const best = (preferredUid && matches.find(x => x.dragon_uid === preferredUid)) || matches[0];
  if (!Array.isArray(best.skills) || !best.skills.length) return null;
  return {
    dragonUid: best.dragon_uid || '',
    level: Number(best.effective_level || best.level || 1),
    ids: best.skills.map(s => String(s)),
    levels: Array.isArray(best.skill_levels) ? best.skill_levels.map(n => Number(n) || 1) : [],
  };
}

function recommendCounterSkills(d, enemies, slotIdx, preferredUid) {
  const cat = getSkillCatalog();
  const allowed = getAllowedSkillsForDragon(d);
  const ownedInfo = getDragonOwnedSkillsInfo(d, preferredUid);
  const lv = ownedInfo ? ownedInfo.level : 40;
  const unlockedSlots = ownedInfo ? (lv >= 25 ? 4 : (lv >= 10 ? 3 : 2)) : 4;
  const equippedIds = ownedInfo ? ownedInfo.ids.slice(0, unlockedSlots) : (d.skills || []).map(s => s.id || s.name);
  const equippedSet = new Set(equippedIds);
  const target = enemies[slotIdx] || enemies[0];

  const currentSkills = ownedInfo
    ? ownedInfo.ids.map((sid, idx) => {
        const meta = cat.byId.get(sid) || (d.skills || []).find(s => s.id === sid) || { id: sid, name: sid, power: 0, cooldown: 0 };
        const el = getSkillElementKey(meta);
        const mult = (el && target?.primaryElement) ? getMultiplier(el, target.primaryElement) : 1;
        const locked = idx >= unlockedSlots;
        const reqLv = idx === 2 ? 10 : (idx === 3 ? 25 : 1);
        return Object.assign({}, meta, { slotIndex: idx, locked, reqLv, elemKey: el, skillLv: ownedInfo.levels[idx] || 1, mult });
      })
    : (d.skills || []).map((s, idx) => {
        const el = getSkillElementKey(s);
        const mult = (el && target?.primaryElement) ? getMultiplier(el, target.primaryElement) : 1;
        return Object.assign({}, s, { slotIndex: idx, locked: false, reqLv: 1, elemKey: el, skillLv: 1, mult });
      });

  const scored = allowed.map(s => {
    const el = s.elemKey || getSkillElementKey(s);
    const mDirect = (el && target?.primaryElement) ? getMultiplier(el, target.primaryElement) : 1;
    let cover2 = 0;
    const cover2Slots = [];
    const cover2Names = [];
    let sc = 0;
    if (mDirect === 2) sc += 120;
    else if (mDirect === 0.5) sc -= 55;
    enemies.forEach((en, ei) => {
      if (ei === slotIdx || !en?.primaryElement || !el) return;
      const mx = getMultiplier(el, en.primaryElement);
      if (mx === 2) {
        sc += 26;
        cover2++;
        cover2Slots.push('#' + (ei + 1));
        cover2Names.push('Địch #' + (ei + 1) + ' (' + (en.name || '') + ')');
      }
      else if (mx === 0.5) sc -= 8;
    });
    if (s.isSignature) sc += 28;
    sc += (Number(s.power) || 0) * 0.25 - (Number(s.cooldown) || 0) * 4;
    if (/hồi máu|hồi sinh|khiên|choáng|xuyên khiên|phản/i.test(s.description || '')) sc += 14;
    const isEquipped = equippedSet.has(s.id) || equippedSet.has(s.name);
    if (isEquipped && ownedInfo) {
      const idx = ownedInfo.ids.indexOf(s.id);
      if (idx >= 0 && idx < unlockedSlots) sc += Math.max(0, (ownedInfo.levels[idx] || 1) - 1) * 6;
    }
    return Object.assign({}, s, { elemKey: el, mDirect, cover2, cover2Slots, cover2Names, isEquipped, recScore: sc });
  }).sort((a, b) => b.recScore - a.recScore);

  const recommended = scored.slice(0, unlockedSlots);
  const recIdSet = new Set(recommended.map(s => s.id || s.name));
  const replaceableSlots = [];
  for (let i = 0; i < unlockedSlots; i++) {
    const curId = equippedIds[i];
    if (!curId || !recIdSet.has(curId)) replaceableSlots.push(i);
  }
  const swaps = [];
  let rPtr = 0;
  recommended.forEach(s => {
    if (!s.isEquipped && rPtr < replaceableSlots.length) {
      s.targetSlot = replaceableSlots[rPtr++];
      if (s.id) swaps.push({ slot_index: s.targetSlot, new_skill_id: s.id });
    } else {
      s.targetSlot = null;
    }
  });

  return {
    dragonUid: ownedInfo?.dragonUid || '',
    level: lv,
    unlockedSlots,
    currentSkills,
    recommended4: recommended,
    swaps,
    isLiveOwned: !!ownedInfo,
  };
}

const TIER_ORDER_UI = ['C', 'R', 'VR', 'E', 'L', 'M', 'H'];
function tierIdx(t) {
  const i = TIER_ORDER_UI.indexOf(String(t || '').toUpperCase());
  return i >= 0 ? i : 0;
}

const TIER_COLORS = {
  C: '#8b9bb8',
  R: '#3ddc97',
  VR: '#4cc9f0',
  E: '#a78bfa',
  L: '#f5b942',
  M: '#ff5c7c',
  H: '#ff2e93'
};
function tierColor(t) { return TIER_COLORS[String(t || '').toUpperCase()] || '#4cc9f0'; }

let selectedId = null;
let graphScale = 1, graphTx = 40, graphTy = 30;
let nodePositions = {};
let tableSort = { key: 'id', asc: true };
function mergePortalDragonsClient(portalData) {
  const PORTAL_ORIGIN = 'https://daoverse.duckdns.org';
  const absUrl = u => (!u || /^https?:\\/\\//i.test(u)) ? (u || '') : (PORTAL_ORIGIN + (u.startsWith('/') ? u : '/' + u));
  const list = Array.isArray(portalData?.dragons) ? portalData.dragons : [];
  let added = 0, updated = 0;

  list.forEach(pd => {
    const id = parseInt(String(pd.id || '').replace(/[^\\d]/g, ''), 10);
    if (!id) return;
    const prev = BY_ID[id];
    const code = '#' + String(id).padStart(3, '0');
    const elemKeys = [];
    const elemDisplays = [];
    (Array.isArray(pd.elements) ? pd.elements : []).forEach(e => {
      const k = e.name_vi || e.name_en || e.code || '';
      if (k && !elemKeys.includes(k)) {
        elemKeys.push(k);
        elemDisplays.push((e.emoji ? e.emoji + ' ' : '') + k);
      }
    });
    const sprites = {};
    if (pd.sprites) {
      if (pd.sprites.baby) sprites.baby = absUrl(pd.sprites.baby);
      if (pd.sprites.warrior) sprites.warrior = absUrl(pd.sprites.warrior);
      if (pd.sprites.lord) sprites.lord = absUrl(pd.sprites.lord);
    }
    const skills = Array.isArray(pd.skills) ? pd.skills.map(s => ({
      id: s.id || '',
      name: s.name_vi || s.name_en || '',
      power: Number(s.power) || 0,
      cooldown: Number(s.cooldown) || 0,
      emoji: s.element_emoji || '',
      color: s.element_color || '',
      description: s.description_vi || s.description_en || '',
      isSignature: !!s.is_signature,
    })) : (prev?.skills || []);
    const passive = pd.passive ? {
      id: pd.passive.id || '',
      name: pd.passive.name_vi || pd.passive.name_en || '',
      archetype: pd.passive.archetype || '',
      description: pd.passive.description_vi || pd.passive.description_en || '',
    } : (prev?.passive || null);
    const hatchMinutes = pd.hatch_hours != null ? Math.round(Number(pd.hatch_hours) * 60) : (prev?.hatchMinutes || 0);

    const merged = {
      ...(prev || {}),
      id,
      code,
      name: pd.name_vi || prev?.name || code,
      englishName: pd.name_en || prev?.englishName || '',
      tier: pd.rarity || prev?.tier || '',
      tierLabel: pd.rarity_name || prev?.tierLabel || '',
      elements: elemDisplays.length ? elemDisplays : (prev?.elements || []),
      elementKeys: elemKeys.length ? elemKeys : (prev?.elementKeys || []),
      primaryElement: elemKeys[0] || prev?.primaryElement || '',
      secondaryElements: elemKeys.length ? elemKeys.slice(1) : (prev?.secondaryElements || []),
      stats: {
        hp0: Number(pd.stats_lv40?.hp) || prev?.stats?.hp0 || 0,
        hp5: Number(pd.stats_lv40_5s?.hp) || prev?.stats?.hp5 || 0,
        atk0: Number(pd.stats_lv40?.atk) || prev?.stats?.atk0 || 0,
        atk5: Number(pd.stats_lv40_5s?.atk) || prev?.stats?.atk5 || 0,
        spd: Number(pd.stats_lv40_5s?.spd || pd.stats_lv40?.spd) || prev?.stats?.spd || 0,
      },
      goldPerMin: Number(pd.gold_per_min) || prev?.goldPerMin || 0,
      hatchMinutes,
      hatchText: prev?.hatchText || (hatchMinutes >= 60 ? (Math.floor(hatchMinutes / 60) + ' giờ' + (hatchMinutes % 60 ? ' ' + (hatchMinutes % 60) + ' phút' : '')) : (hatchMinutes + ' phút')),
      breeding: prev?.breeding || { signatures: [], freeRuleText: '', freeElements: [], suggested: [], raw: '' },
      sources: prev?.sources || [],
      usedAsParentIn: prev?.usedAsParentIn || [],
      hubScore: prev?.hubScore || 0,
      totalUseScore: prev?.totalUseScore || 0,
      skills,
      passive,
      sprites,
      avatarPath: prev?.avatarPath || sprites.lord || sprites.warrior || sprites.baby || '',
      cardPath: prev?.cardPath || '',
    };

    if (prev) {
      Object.assign(prev, merged);
      updated++;
    } else {
      BY_ID[id] = merged;
      DATA.dragons.push(merged);
      added++;
    }
  });
  DATA.dragons.sort((a, b) => a.id - b.id);
  DATA.count = DATA.dragons.length;
  window.__SKILL_CATALOG_DIRTY__ = true;
  return { added, updated, total: DATA.dragons.length };
}

try {
  const savedPortalDragons = JSON.parse(localStorage.getItem('dragon_portal_dragons') || 'null');
  if (savedPortalDragons && !savedPortalDragons.logged_in && !savedPortalDragons.player && !Array.isArray(savedPortalDragons.owned_species_ids) && Array.isArray(savedPortalDragons.dragons)) {
    mergePortalDragonsClient(savedPortalDragons);
  } else if (savedPortalDragons) {
    localStorage.removeItem('dragon_portal_dragons');
  }
} catch {}

let ownedSet = new Set();
try {
  const savedOwned = JSON.parse(localStorage.getItem('dragon_owned_ids') || '[]');
  if (Array.isArray(savedOwned)) savedOwned.forEach(x => ownedSet.add(Number(x)));
  const savedMap = JSON.parse(localStorage.getItem('dragon_owned_map') || '{}');
  if (savedMap && typeof savedMap === 'object') {
    Object.keys(savedMap).forEach(k => {
      const id = Number(k);
      if (BY_ID[id] && savedMap[k]) {
        BY_ID[id].owned = savedMap[k];
        ownedSet.add(id);
      }
    });
  }
} catch {}
DATA.dragons.forEach(d => {
  if (d.owned) ownedSet.add(d.id);
});
let manualCounterOverrides = new Array(9).fill(null);
let manualCounterUidOverrides = new Array(9).fill('');
let enemySkillOverrides = Array.from({ length: 9 }, () => null);
let enemyLastSpeciesIds = new Array(9).fill(0);

let _uiRestoring = false;
let _saveUiTimer = null;
const UI_STATE_KEY = 'dr_ui_state_v1';
window.__DR_STORAGE_FILTER__ = window.__DR_STORAGE_FILTER__ || { q: '', loc: 'all', rar: '', status: '', empOnly: false, resOnly: false, ascOnly: false };
window.__DR_RESTORED_SEL__ = window.__DR_RESTORED_SEL__ || { ctCampMap: '', ctCampNode: '', ctArenaOpp: '' };
window.__DR_UI_DIRTY__ = window.__DR_UI_DIRTY__ || {};

function scheduleSaveUiState() {
  if (_uiRestoring) return;
  if (_saveUiTimer) clearTimeout(_saveUiTimer);
  _saveUiTimer = setTimeout(() => {
    _saveUiTimer = null;
    saveUiState();
  }, 140);
}

window.setHtmlIfChanged = function(el, html) {
  if (!el) return false;
  if (el.__lastHtml === html) return false;
  el.__lastHtml = html;
  el.innerHTML = html;
  return true;
};

window.withPreservedUi = function(fn) {
  const scrollTargets = [
    '.main', '#drawer', '#tree-body', '#calc-body', '.table-body', '.ai-body', '.counter-body',
    '#view-farm > div', '#view-island > div', '#view-orbs > div',
    '#storage-sub-list', '#storage-sub-resonance', '#breed-sub-slots', '#squads-sub-manage', '#table-sub-skills',
    '#owned-modal .owned-grid', '#auto-log-modal-list'
  ];
  const scrolls = [];
  scrollTargets.forEach(sel => {
    const el = document.querySelector(sel);
    if (el && (el.scrollTop > 0 || el.scrollLeft > 0)) {
      scrolls.push([sel, el.scrollTop, el.scrollLeft]);
    }
  });
  const ae = document.activeElement;
  let focusInfo = null;
  if (ae && ae.id && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT')) {
    focusInfo = {
      id: ae.id,
      selStart: typeof ae.selectionStart === 'number' ? ae.selectionStart : null,
      selEnd: typeof ae.selectionEnd === 'number' ? ae.selectionEnd : null,
    };
  }
  try {
    return typeof fn === 'function' ? fn() : undefined;
  } finally {
    scrolls.forEach(([sel, st, sl]) => {
      const el = document.querySelector(sel);
      if (el) {
        el.scrollTop = st;
        el.scrollLeft = sl;
      }
    });
    if (focusInfo) {
      const target = document.getElementById(focusInfo.id);
      if (target && document.activeElement !== target) {
        try {
          target.focus({ preventScroll: true });
          if (focusInfo.selStart != null && typeof target.setSelectionRange === 'function') {
            target.setSelectionRange(focusInfo.selStart, focusInfo.selEnd);
          }
        } catch (e) {}
      }
    }
  }
};

function getCurrentActiveTab() {
  const active = document.querySelector('.view.active');
  return active ? active.id.replace('view-', '') : 'graph';
}
function getOpenModalId() {
  if (document.getElementById('dragon-inspect-modal')) return 'dragon-inspect-modal';
  if (document.getElementById('owned-modal')?.classList.contains('open')) return 'owned-modal';
  if (document.getElementById('auto-log-modal')?.classList.contains('open')) return 'auto-log-modal';
  return '';
}
function saveUiState() {
  if (_uiRestoring) return;
  try {
    const val = id => document.getElementById(id)?.value ?? '';
    const chk = id => !!document.getElementById(id)?.checked;
    const stFilter = window.__DR_STORAGE_FILTER__ || {};
    const stSearchEl = document.getElementById('st-search');
    const stLocEl = document.getElementById('st-loc');
    const stRarEl = document.getElementById('st-rarity');
    const stStatEl = document.getElementById('st-status');
    const stEmpEl = document.getElementById('st-emp-only');
    const stResEl = document.getElementById('st-res-only');
    const stAscEl = document.getElementById('st-asc-only');
    if (stSearchEl) stFilter.q = stSearchEl.value || '';
    if (stLocEl) stFilter.loc = stLocEl.value || 'all';
    if (stRarEl) stFilter.rar = stRarEl.value || '';
    if (stStatEl) stFilter.status = stStatEl.value || '';
    if (stEmpEl) stFilter.empOnly = !!stEmpEl.checked;
    if (stResEl) stFilter.resOnly = !!stResEl.checked;
    if (stAscEl) stFilter.ascOnly = !!stAscEl.checked;
    window.__DR_STORAGE_FILTER__ = stFilter;

    const campMapVal = val('ct-camp-map') || window.__DR_RESTORED_SEL__?.ctCampMap || '';
    const campNodeVal = val('ct-camp-node') || window.__DR_RESTORED_SEL__?.ctCampNode || '';
    const arenaOppVal = val('ct-arena-opp') || window.__DR_RESTORED_SEL__?.ctArenaOpp || '';
    window.__DR_RESTORED_SEL__ = { ctCampMap: campMapVal, ctCampNode: campNodeVal, ctArenaOpp: arenaOppVal };

    const st = {
      activeTab: getCurrentActiveTab(),
      tableSubTab: _curTableSubTab,
      storageSubTab: _curStorageSubTab,
      breedSubTab: _curBreedSubTab,
      squadsSubTab: _curSquadsSubTab,
      selectedId: selectedId || null,
      graphScale, graphTx, graphTy,
      gSearch: val('g-search'), gTier: val('g-tier'), gElem: val('g-elem'), gElemMode: val('g-elem-mode'),
      gDepth: val('g-depth'), gShowSig: chk('g-show-sig'), gShowSug: chk('g-show-sug'),
      tbSearch: val('tb-search'), tbTier: val('tb-tier'), tbElem: val('tb-elem'), tbElemMode: val('tb-elem-mode'),
      tbOwned: val('tb-owned'), tbHasPassive: chk('tb-has-passive'),
      tableSort: tableSort,
      stSearch: stFilter.q, stLoc: stFilter.loc, stRarity: stFilter.rar, stStatus: stFilter.status, stEmpOnly: !!stFilter.empOnly, stResOnly: !!stFilter.resOnly, stAscOnly: !!stFilter.ascOnly,
      tSelect: val('t-select'), tDepth: val('t-depth'), tIncSug: chk('t-inc-sug'),
      cA: val('c-a'), cB: val('c-b'),
      ctBattleMode: val('ct-battle-mode'), ctMinTier: val('ct-mintier'), ctMode: val('ct-mode'), ctOwnedOnly: chk('ct-owned-only'),
      ctCampMap: campMapVal, ctCampNode: campNodeVal, ctArenaOpp: arenaOppVal,
      enIds: [0,1,2,3,4,5,6,7,8].map(i => val('en-' + i)),
      aiTeamCount: val('ai-team-count'), aiTeamStrat: val('ai-team-strat'), aiMinTier: val('ai-mintier'), aiOwnedOnly: chk('ai-owned-only'), aiQuery: val('ai-query'),
      openModal: getOpenModalId(),
      inspectUid: document.getElementById('dragon-inspect-modal')?.dataset?.uid || '',
      ownedSearch: val('owned-search'),
    };
    localStorage.setItem(UI_STATE_KEY, JSON.stringify(st));
  } catch (e) {}
}
function restoreUiState() {
  try {
    const st = JSON.parse(localStorage.getItem(UI_STATE_KEY) || 'null');
    if (!st || typeof st !== 'object') return;
    _uiRestoring = true;
    const setVal = (id, v) => { const el = document.getElementById(id); if (el && v !== undefined && v !== null && v !== '') el.value = v; };
    const setValAllowEmpty = (id, v) => { const el = document.getElementById(id); if (el && typeof v === 'string') el.value = v; };
    const setChk = (id, v) => { const el = document.getElementById(id); if (el && typeof v === 'boolean') el.checked = v; };

    if (st.tableSubTab) _curTableSubTab = st.tableSubTab;
    if (st.storageSubTab) _curStorageSubTab = st.storageSubTab;
    if (st.breedSubTab) _curBreedSubTab = st.breedSubTab;
    if (st.squadsSubTab) _curSquadsSubTab = st.squadsSubTab;

    if (typeof st.graphScale === 'number' && isFinite(st.graphScale)) graphScale = st.graphScale;
    if (typeof st.graphTx === 'number' && isFinite(st.graphTx)) graphTx = st.graphTx;
    if (typeof st.graphTy === 'number' && isFinite(st.graphTy)) graphTy = st.graphTy;

    setValAllowEmpty('g-search', st.gSearch); setVal('g-tier', st.gTier); setVal('g-elem', st.gElem); setVal('g-elem-mode', st.gElemMode);
    setVal('g-depth', st.gDepth); setChk('g-show-sig', st.gShowSig); setChk('g-show-sug', st.gShowSug);

    setValAllowEmpty('tb-search', st.tbSearch); setVal('tb-tier', st.tbTier); setVal('tb-elem', st.tbElem); setVal('tb-elem-mode', st.tbElemMode);
    setVal('tb-owned', st.tbOwned); setChk('tb-has-passive', st.tbHasPassive);
    if (st.tableSort && typeof st.tableSort === 'object' && st.tableSort.key) {
      tableSort = { key: String(st.tableSort.key), asc: !!st.tableSort.asc };
    }

    window.__DR_STORAGE_FILTER__ = {
      q: typeof st.stSearch === 'string' ? st.stSearch : '',
      loc: st.stLoc || 'all',
      rar: st.stRarity || '',
      status: st.stStatus || '',
      empOnly: !!st.stEmpOnly,
      resOnly: !!st.stResOnly,
      ascOnly: !!st.stAscOnly,
    };

    window.__DR_RESTORED_SEL__ = {
      ctCampMap: st.ctCampMap || '',
      ctCampNode: st.ctCampNode || '',
      ctArenaOpp: st.ctArenaOpp || '',
    };

    setVal('t-select', st.tSelect); setVal('t-depth', st.tDepth); setChk('t-inc-sug', st.tIncSug);
    setVal('c-a', st.cA); setVal('c-b', st.cB);
    setVal('ct-battle-mode', st.ctBattleMode); setVal('ct-mintier', st.ctMinTier); setVal('ct-mode', st.ctMode); setChk('ct-owned-only', st.ctOwnedOnly);
    if (Array.isArray(st.enIds)) st.enIds.forEach((v, i) => setVal('en-' + i, v));
    setVal('ai-team-count', st.aiTeamCount); setVal('ai-team-strat', st.aiTeamStrat); setVal('ai-mintier', st.aiMinTier); setChk('ai-owned-only', st.aiOwnedOnly);
    if (typeof st.aiQuery === 'string') setVal('ai-query', st.aiQuery);
    setValAllowEmpty('owned-search', st.ownedSearch);
    if (st.ctBattleMode === 'arena') {
      const t1 = document.getElementById('ct-enemy-team-1');
      const t2 = document.getElementById('ct-enemy-team-2');
      const s0 = document.getElementById('ct-enemy-subhead-0');
      if (t1) t1.style.display = '';
      if (t2) t2.style.display = '';
      if (s0) s0.style.display = '';
    }
    if (st.activeTab && (document.getElementById('view-' + st.activeTab) || st.activeTab === 'tree' || st.activeTab === 'calc' || st.activeTab === 'counter' || st.activeTab === 'skills' || st.activeTab === 'resonance')) {
      switchTab(st.activeTab);
    }
    if (st.selectedId) {
      window.__DR_RESTORE_SELECTED_ID__ = st.selectedId;
    }
    if (st.openModal === 'owned-modal') openOwnedModal();
    else if (st.openModal === 'auto-log-modal') openAutoLogModal();
    else if (st.openModal === 'dragon-inspect-modal' && st.inspectUid) {
      setTimeout(() => {
        if (typeof window.openDragonInspectModal === 'function') window.openDragonInspectModal(st.inspectUid, false);
      }, 60);
    }
  } catch (e) {} finally {
    _uiRestoring = false;
  }
}

function init() {
  const sigEdges = DATA.edges.filter(e => e.type === 'signature').length;
  document.getElementById('hdr-meta').textContent =
    DATA.count + ' rồng • ' + sigEdges + ' công thức Signature • Cập nhật ' + new Date(DATA.generatedAt).toLocaleString('vi-VN');

  const tierSelects = ['g-tier', 'tb-tier'];
  tierSelects.forEach(id => {
    const sel = document.getElementById(id);
    DATA.tiers.forEach(t => {
      const o = document.createElement('option');
      o.value = t; o.textContent = 'Bậc ' + t;
      sel.appendChild(o);
    });
  });

  const elemSelects = ['g-elem', 'tb-elem'];
  elemSelects.forEach(id => {
    const sel = document.getElementById(id);
    DATA.elements.forEach(e => {
      const o = document.createElement('option');
      o.value = e; o.textContent = elemLabel(e);
      sel.appendChild(o);
    });
  });

  const dragonSelects = ['t-select', 'c-a', 'c-b', 'en-0', 'en-1', 'en-2', 'en-3', 'en-4', 'en-5', 'en-6', 'en-7', 'en-8'];
  dragonSelects.forEach(id => {
    const sel = document.getElementById(id);
    DATA.dragons.forEach(d => {
      const o = document.createElement('option');
      o.value = d.id;
      const pTag = d.primaryElement ? '[' + elemLabel(d.primaryElement) + ']' : '';
      const sTag = (d.secondaryElements || []).length ? ' + ' + d.secondaryElements.map(elemLabel).join(' ') : '';
      o.textContent = d.code + ' ' + d.name + ' (' + (d.tier || '?') + ') ' + pTag + sTag;
      sel.appendChild(o);
    });
  });
  if (DATA.dragons.length > 0) {
    const lastIdx = DATA.dragons.length - 1;
    document.getElementById('t-select').value = DATA.dragons[lastIdx].id;
    document.getElementById('c-a').value = DATA.dragons[0].id;
    document.getElementById('c-b').value = DATA.dragons[Math.min(1, lastIdx)].id;
    for (let ei = 0; ei < 9; ei++) {
      const el = document.getElementById('en-' + ei);
      if (el) el.value = DATA.dragons[Math.max(0, lastIdx - ei)].id;
    }
  }

  document.getElementById('owned-count').textContent = ownedSet.size;
  restoreUiState();
  dragonSelects.forEach(enhanceDragonSelect);
  setupPanZoom();
  renderMatrix();
  renderGraph();
  renderTree();
  renderCalc();
  renderCounter();
  renderTable();
  runAiAssistant();
  if (window.__DR_RESTORE_SELECTED_ID__) {
    selectDragon(window.__DR_RESTORE_SELECTED_ID__);
    window.__DR_RESTORE_SELECTED_ID__ = null;
  }
}

function normVN(s) {
  return String(s || '')
    .normalize('NFD').replace(/[\\u0300-\\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toLowerCase();
}

const _dselRegistry = {};
function enhanceDragonSelect(selectId) {
  const sel = document.getElementById(selectId);
  if (!sel || _dselRegistry[selectId]) return;
  sel.style.display = 'none';

  const wrap = document.createElement('div');
  wrap.className = 'dsel-wrap';
  sel.parentNode.insertBefore(wrap, sel);
  wrap.appendChild(sel);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'dsel-btn';
  wrap.appendChild(btn);

  const pop = document.createElement('div');
  pop.className = 'dsel-pop';
  pop.innerHTML = '<input type="text" class="dsel-inp" placeholder="Gõ mã # hoặc tên rồng (không dấu OK)..."><div class="dsel-list"></div>';
  wrap.appendChild(pop);

  const inp = pop.querySelector('.dsel-inp');
  const listEl = pop.querySelector('.dsel-list');
  let hiIdx = 0;
  let filtered = [];

  function syncBtn() {
    const d = BY_ID[parseInt(sel.value, 10)];
    if (!d) {
      btn.innerHTML = '<span class="dsel-txt">— Chọn rồng —</span><span class="dsel-arr">▾</span>';
      return;
    }
    const img = d.avatarPath ? '<img src="' + d.avatarPath + '" alt="">' : '';
    btn.innerHTML = img + '<span class="dsel-txt"><b>' + d.code + '</b> ' + d.name + ' <span style="color:var(--muted)">(' + (d.tier || '?') + ' • ' + elemLabel(d.primaryElement) + ')</span></span><span class="dsel-arr">▾</span>';
    btn.title = (d.passive && d.passive.name) ? ('✨ Nội tại — ' + d.passive.name + (d.passive.description ? ': ' + d.passive.description : '')) : '';
  }

  function renderList() {
    const q = normVN(inp.value.trim());
    const baseList = selectId.startsWith('ct-pick-')
      ? DATA.dragons.slice().sort((a, b) =>
          (Number(!!b.owned) - Number(!!a.owned))
          || ((b.owned?.bestCp || 0) - (a.owned?.bestCp || 0))
          || ((b.owned?.maxLevel || 0) - (a.owned?.maxLevel || 0))
          || (tierIdx(b.tier) - tierIdx(a.tier))
          || (a.id - b.id)
        )
      : DATA.dragons;
    filtered = baseList.filter(d => {
      if (!q) return true;
      const pasHay = (d.passive && (d.passive.name || d.passive.description)) ? (' ' + (d.passive.name || '') + ' ' + (d.passive.description || '')) : '';
      const hay = normVN(d.code + ' ' + d.id + ' ' + d.name + ' ' + (d.englishName || '') + ' ' + (d.tier || '') + ' ' + (d.elementKeys || []).join(' ') + pasHay);
      return hay.includes(q);
    });
    if (hiIdx >= filtered.length) hiIdx = 0;
    if (!filtered.length) {
      listEl.innerHTML = '<div style="padding:10px;color:var(--muted);text-align:center;font-size:12px">Không tìm thấy rồng phù hợp</div>';
      return;
    }
    listEl.innerHTML = filtered.map((d, idx) => {
      const img = d.avatarPath ? '<img src="' + d.avatarPath + '" alt="">' : '';
      const ownSub = (selectId.startsWith('ct-pick-') && d.owned)
        ? ' • <b style="color:#6ee7b7">Lv.' + (d.owned.maxLevel || 1) + (d.owned.bestCp ? ' • ⚡' + d.owned.bestCp.toLocaleString() : '') + '</b>'
        : '';
      const usedInfo = selectId.startsWith('ct-pick-') ? window._counterUsedWhere?.get(d.id) : null;
      const curPickGIdx = selectId.startsWith('ct-pick-') ? parseInt(selectId.slice(8), 10) : -1;
      const usedBadge = usedInfo
        ? ' <span style="color:' + (usedInfo.gIdx === curPickGIdx ? '#6ee7b7' : '#fcd34d') + ';font-size:10.5px;font-weight:700">[' + (usedInfo.gIdx === curPickGIdx ? 'Đang chọn' : usedInfo.label) + ']</span>'
        : '';
      const pasLine = (selectId.startsWith('ct-pick-') && d.passive && d.passive.name)
        ? '<div class="dsel-opt-sub" style="color:#c4b5fd;margin-top:2px;white-space:normal;line-height:1.3" title="' + farmEsc(d.passive.name + (d.passive.description ? ': ' + d.passive.description : '')) + '">✨ <b>' + farmEsc(d.passive.name) + '</b>' + (d.passive.description ? ': <span style="color:var(--muted)">' + farmEsc(d.passive.description) + '</span>' : '') + '</div>'
        : '';
      return '<div class="dsel-opt' + (idx === hiIdx ? ' active' : '') + '" data-id="' + d.id + '" data-idx="' + idx + '">' +
        img +
        '<div class="dsel-opt-main"><b>' + d.code + ' ' + d.name + '</b> <span class="badge tier-' + (d.tier || 'C') + '" style="margin:0">' + (d.tier || '?') + '</span>' + usedBadge +
        '<div class="dsel-opt-sub">' + elemLabel(d.primaryElement) + ((d.secondaryElements || []).length ? ' + ' + d.secondaryElements.map(elemLabel).join(' ') : '') + ownSub + '</div>' + pasLine + '</div></div>';
    }).join('');
    listEl.querySelectorAll('.dsel-opt').forEach(row => {
      row.addEventListener('mousedown', e => {
        e.preventDefault();
        pick(parseInt(row.dataset.id, 10));
      });
    });
  }

  function pick(id) {
    sel.value = String(id);
    syncBtn();
    closePop();
    sel.dispatchEvent(new Event('change'));
  }

  function openPop() {
    Object.values(_dselRegistry).forEach(r => r.close());
    wrap.classList.add('open');
    inp.value = '';
    hiIdx = 0;
    renderList();
    setTimeout(() => inp.focus(), 0);
  }

  function closePop() {
    wrap.classList.remove('open');
  }

  btn.addEventListener('click', e => {
    e.stopPropagation();
    if (wrap.classList.contains('open')) closePop();
    else openPop();
  });
  pop.addEventListener('click', e => e.stopPropagation());
  inp.addEventListener('input', () => { hiIdx = 0; renderList(); });
  inp.addEventListener('keydown', e => {
    if (e.key === 'Escape') { closePop(); return; }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filtered.length) { hiIdx = (hiIdx + 1) % filtered.length; renderList(); listEl.children[hiIdx]?.scrollIntoView({ block: 'nearest' }); }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filtered.length) { hiIdx = (hiIdx - 1 + filtered.length) % filtered.length; renderList(); listEl.children[hiIdx]?.scrollIntoView({ block: 'nearest' }); }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered[hiIdx]) pick(filtered[hiIdx].id);
    }
  });

  syncBtn();
  _dselRegistry[selectId] = { sync: syncBtn, close: closePop };
}

function enhanceSquadUidSelect(selectId, poolList, poolMap, usedWhere, slotNum, mode) {
  const sel = document.getElementById(selectId);
  if (!sel || _dselRegistry[selectId]) return;
  sel.style.display = 'none';

  const wrap = document.createElement('div');
  wrap.className = 'dsel-wrap sq-dsel';
  sel.parentNode.insertBefore(wrap, sel);
  wrap.appendChild(sel);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'dsel-btn';
  wrap.appendChild(btn);

  const pop = document.createElement('div');
  pop.className = 'dsel-pop';
  pop.innerHTML = '<input type="text" class="dsel-inp" placeholder="Tìm #id, tên, biệt danh, hệ, nội tại..."><div class="dsel-list"></div>';
  wrap.appendChild(pop);

  const inp = pop.querySelector('.dsel-inp');
  const listEl = pop.querySelector('.dsel-list');
  let hiIdx = 0;
  let filtered = [];

  function syncBtn() {
    const x = poolMap.get(sel.value);
    if (!x) {
      btn.innerHTML = '<span class="dsel-txt" style="color:var(--muted)">— Chọn rồng Slot #' + slotNum + ' —</span><span class="dsel-arr">▾</span>';
      btn.title = '';
      return;
    }
    const sp = BY_ID[x.speciesId];
    const spr = x.sprite ? (x.sprite.startsWith('http') ? x.sprite : 'https://daoverse.duckdns.org' + x.sprite) : (sp?.avatarPath || '');
    const img = spr ? '<img src="' + farmEsc(spr) + '" alt="">' : '';
    const banTag = (mode === 'arena' && x.banned) ? ' <span style="color:var(--red);font-weight:700">[CẤM]</span>' : '';
    btn.innerHTML = img + '<span class="dsel-txt">' + fmtDragonTitle(x, true) + ' <span style="color:var(--gold-light)">(Lv.' + x.level + ' • ⚡' + x.cp.toLocaleString() + ')</span>' + banTag + '</span><span class="dsel-arr">▾</span>';
    btn.title = (sp?.passive?.name) ? ('✨ Nội tại — ' + sp.passive.name + (sp.passive.description ? ': ' + sp.passive.description : '')) : '';
  }

  function renderList() {
    const q = normVN(inp.value.trim());
    filtered = poolList.filter(x => {
      if (!q) return true;
      const sp = BY_ID[x.speciesId];
      const pasHay = (sp?.passive?.name || sp?.passive?.description) ? (' ' + (sp.passive.name || '') + ' ' + (sp.passive.description || '')) : '';
      const w = usedWhere.get(x.dragon_uid) || '';
      const banHay = (mode === 'arena' && x.banned) ? ' cam ban' : '';
      const resHay = x.is_resonant ? ' cong huong resonant' : '';
      const hay = normVN(fmtDragonTitle(x, false) + ' ' + (sp?.tier || '') + ' ' + (sp?.elementKeys || []).join(' ') + pasHay + ' ' + w + banHay + resHay);
      return hay.includes(q);
    });
    const rows = q ? filtered : [null, ...filtered];
    if (hiIdx >= rows.length) hiIdx = 0;
    if (!rows.length) {
      listEl.innerHTML = '<div style="padding:10px;color:var(--muted);text-align:center;font-size:12px">Không tìm thấy rồng phù hợp</div>';
      return;
    }
    const curUid = sel.value;
    listEl.innerHTML = rows.map((x, idx) => {
      if (!x) {
        return '<div class="dsel-opt' + (idx === hiIdx ? ' active' : '') + '" data-uid="" data-idx="' + idx + '" style="color:var(--muted)"><span>— Bỏ trống Slot #' + slotNum + ' —</span></div>';
      }
      const sp = BY_ID[x.speciesId];
      const spr = x.sprite ? (x.sprite.startsWith('http') ? x.sprite : 'https://daoverse.duckdns.org' + x.sprite) : (sp?.avatarPath || '');
      const img = spr ? '<img src="' + farmEsc(spr) + '" alt="">' : '';
      const w = usedWhere.get(x.dragon_uid);
      const usedBadge = w
        ? ' <span style="color:' + (x.dragon_uid === curUid ? '#6ee7b7' : '#fcd34d') + ';font-size:10px;font-weight:700">[' + (x.dragon_uid === curUid ? 'Đang chọn' : w) + ']</span>'
        : '';
      const banBadge = (mode === 'arena' && x.banned) ? ' <span style="color:var(--red);font-size:10px;font-weight:700">[CẤM]</span>' : '';
      const resBadge = x.is_resonant ? ' <span style="color:#a78bfa;font-size:10px;font-weight:700">[✨CH]</span>' : '';
      const starTxt = x.stars ? ' <span style="color:#fbbf24;font-size:10.5px">' + x.stars + '★</span>' : '';
      const rankTxt = x.rank_label ? ' <span style="color:#38bdf8;font-size:10px">[' + farmEsc(x.rank_label) + ']</span>' : '';
      const elemsTxt = sp ? (elemLabel(sp.primaryElement) + ((sp.secondaryElements || []).length ? ' ' + sp.secondaryElements.map(elemLabel).join(' ') : '')) : '';
      const statsTxt = '<b style="color:#6ee7b7">Lv.' + x.level + '</b> • <b style="color:var(--gold-light)">⚡' + x.cp.toLocaleString() + '</b> • ❤️' + x.hp.toLocaleString() + ' • ⚔️' + x.atk.toLocaleString() + ' • ⚡' + x.spd;
      const pasLine = (sp?.passive?.name)
        ? '<div class="dsel-opt-sub" style="color:#c4b5fd;margin-top:2px;white-space:normal;line-height:1.3">✨ <b>' + farmEsc(sp.passive.name) + '</b>' + (sp.passive.description ? ': <span style="color:var(--muted)">' + farmEsc(sp.passive.description) + '</span>' : '') + '</div>'
        : '';
      return '<div class="dsel-opt' + (idx === hiIdx ? ' active' : '') + '" data-uid="' + farmEsc(x.dragon_uid) + '" data-idx="' + idx + '">' +
        img +
        '<div class="dsel-opt-main" style="white-space:normal">' +
          '<div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap">' +
            '<span>' + fmtDragonTitle(x, true) + '</span>' +
            '<span class="badge tier-' + (sp?.tier || 'C') + '" style="margin:0">' + (sp?.tier || '?') + '</span>' +
            starTxt + rankTxt + resBadge + banBadge + usedBadge +
          '</div>' +
          '<div class="dsel-opt-sub" style="margin-top:2px">' + (elemsTxt ? elemsTxt + ' • ' : '') + statsTxt + '</div>' +
          pasLine +
        '</div></div>';
    }).join('');
    listEl.querySelectorAll('.dsel-opt').forEach(row => {
      row.addEventListener('mousedown', e => {
        e.preventDefault();
        pick(row.dataset.uid || '');
      });
    });
  }

  function pick(uid) {
    sel.value = uid;
    syncBtn();
    closePop();
    sel.dispatchEvent(new Event('change'));
  }

  function openPop() {
    Object.values(_dselRegistry).forEach(r => r.close());
    wrap.classList.add('open');
    inp.value = '';
    hiIdx = 0;
    renderList();
    setTimeout(() => inp.focus(), 0);
  }

  function closePop() {
    wrap.classList.remove('open');
  }

  btn.addEventListener('click', e => {
    e.stopPropagation();
    if (wrap.classList.contains('open')) closePop();
    else openPop();
  });
  pop.addEventListener('click', e => e.stopPropagation());
  inp.addEventListener('input', () => { hiIdx = 0; renderList(); });
  inp.addEventListener('keydown', e => {
    if (e.key === 'Escape') { closePop(); return; }
    const rows = inp.value.trim() ? filtered : [null, ...filtered];
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (rows.length) { hiIdx = (hiIdx + 1) % rows.length; renderList(); listEl.children[hiIdx]?.scrollIntoView({ block: 'nearest' }); }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (rows.length) { hiIdx = (hiIdx - 1 + rows.length) % rows.length; renderList(); listEl.children[hiIdx]?.scrollIntoView({ block: 'nearest' }); }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = rows[hiIdx];
      pick(target ? target.dragon_uid : '');
    }
  });

  syncBtn();
  _dselRegistry[selectId] = { sync: syncBtn, close: closePop };
}

document.addEventListener('click', () => {
  Object.values(_dselRegistry).forEach(r => r.close());
});

let _curBreedSubTab = 'slots';
function switchBreedSubTab(sub) {
  _curBreedSubTab = sub || 'slots';
  document.querySelectorAll('.breed-sub-btn').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-sub') === _curBreedSubTab);
  });
  document.querySelectorAll('.breed-sub-view').forEach(v => { v.style.display = 'none'; });
  const target = document.getElementById('breed-sub-' + _curBreedSubTab);
  if (target) target.style.display = 'flex';
  const d = window.__DR_UI_DIRTY__ || {};
  if (_curBreedSubTab === 'slots' && (d['breed:slots'] || !document.getElementById('breed-body')?.children.length)) {
    delete d['breed:slots'];
    renderBreedTab();
  }
  if (_curBreedSubTab === 'tree' && (d['breed:tree'] || !document.getElementById('tree-body')?.children.length)) {
    delete d['breed:tree'];
    renderTree();
  }
  if (_curBreedSubTab === 'calc' && (d['breed:calc'] || !document.getElementById('calc-body')?.children.length)) {
    delete d['breed:calc'];
    renderCalc();
  }
  saveUiState();
}

let _curSquadsSubTab = 'manage';
function switchSquadsSubTab(sub) {
  _curSquadsSubTab = sub || 'manage';
  document.querySelectorAll('.squads-sub-btn').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-sub') === _curSquadsSubTab);
  });
  document.querySelectorAll('.squads-sub-view').forEach(v => { v.style.display = 'none'; });
  const target = document.getElementById('squads-sub-' + _curSquadsSubTab);
  if (target) target.style.display = 'flex';
  const d = window.__DR_UI_DIRTY__ || {};
  if (_curSquadsSubTab === 'manage' && (d['squads:manage'] || !document.getElementById('squads-body')?.children.length)) {
    delete d['squads:manage'];
    renderSquadsTab();
  }
  if (_curSquadsSubTab === 'counter') {
    updateCampaignBarVisibility();
    if (d['squads:counter'] || !document.getElementById('ct-matchups')?.children.length) {
      delete d['squads:counter'];
      renderCounter(true);
    }
  }
  saveUiState();
}

let _curTableSubTab = 'dragons';
function switchTableSubTab(sub) {
  _curTableSubTab = sub || 'dragons';
  document.querySelectorAll('.table-sub-btn').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-sub') === _curTableSubTab);
  });
  document.querySelectorAll('.table-sub-view').forEach(v => { v.style.display = 'none'; });
  const target = document.getElementById('table-sub-' + _curTableSubTab);
  if (target) target.style.display = 'flex';
  const d = window.__DR_UI_DIRTY__ || {};
  if (_curTableSubTab === 'dragons' && (d['table:dragons'] || !document.getElementById('tb-rows')?.children.length)) {
    delete d['table:dragons'];
    renderTable();
  }
  if (_curTableSubTab === 'skills' && (d['table:skills'] || !document.getElementById('skills-body')?.children.length)) {
    delete d['table:skills'];
    renderSkillsTab();
  }
  saveUiState();
}

let _curStorageSubTab = 'list';
function switchStorageSubTab(sub) {
  _curStorageSubTab = sub || 'list';
  document.querySelectorAll('.storage-sub-btn').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-sub') === _curStorageSubTab);
  });
  document.querySelectorAll('.storage-sub-view').forEach(v => { v.style.display = 'none'; });
  const target = document.getElementById('storage-sub-' + _curStorageSubTab);
  if (target) target.style.display = 'flex';
  const d = window.__DR_UI_DIRTY__ || {};
  if (_curStorageSubTab === 'list' && (d['storage:list'] || !document.getElementById('storage-body')?.children.length)) {
    delete d['storage:list'];
    renderStorageTab();
  }
  if (_curStorageSubTab === 'resonance' && typeof window.renderResonanceTab === 'function' && (d['storage:resonance'] || !document.getElementById('resonance-body')?.children.length)) {
    delete d['storage:resonance'];
    window.renderResonanceTab();
  }
  saveUiState();
}

function switchTab(name) {
  let targetTab = name;
  let sub = null;
  let sqSub = null;
  let tbSub = null;
  let stSub = null;
  if (name === 'tree' || name === 'calc') {
    targetTab = 'breed';
    sub = name;
  } else if (name === 'counter') {
    targetTab = 'squads';
    sqSub = 'counter';
  } else if (name === 'skills') {
    targetTab = 'table';
    tbSub = 'skills';
  } else if (name === 'resonance') {
    targetTab = 'storage';
    stSub = 'resonance';
  }
  document.querySelectorAll('header .tab-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  const idx = { graph: 0, table: 1, ai: 2, farm: 3, island: 4, storage: 5, orbs: 6, breed: 7, squads: 8 }[targetTab] || 0;
  const tabBtns = document.querySelectorAll('header .tab-btn');
  if (tabBtns[idx]) tabBtns[idx].classList.add('active');
  const viewEl = document.getElementById('view-' + targetTab);
  if (viewEl) viewEl.classList.add('active');
  const d = window.__DR_UI_DIRTY__ || {};
  if (targetTab === 'graph' && d['graph']) { delete d['graph']; renderGraph(); }
  if (targetTab === 'table') switchTableSubTab(tbSub || _curTableSubTab);
  if (targetTab === 'ai' && (d['ai'] || !document.getElementById('ai-results')?.children.length)) { delete d['ai']; runAiAssistant(); }
  if (targetTab === 'farm' && (d['farm'] || !document.getElementById('farm-body')?.children.length)) { delete d['farm']; renderFarmTab(); }
  if (targetTab === 'island' && (d['island'] || !document.getElementById('island-body')?.children.length)) { delete d['island']; renderIslandTab(); }
  if (targetTab === 'storage') switchStorageSubTab(stSub || _curStorageSubTab);
  if (targetTab === 'orbs' && typeof window.renderOrbsSubTab === 'function' && (d['orbs'] || !document.getElementById('storage-orbs-body')?.children.length)) { delete d['orbs']; window.renderOrbsSubTab(); }
  if (targetTab === 'breed') switchBreedSubTab(sub || _curBreedSubTab);
  if (targetTab === 'squads') switchSquadsSubTab(sqSub || _curSquadsSubTab);
  saveUiState();
}

function matchesElemFilter(d, elem, mode) {
  if (!elem) return true;
  if (mode === 'primary') return d.primaryElement === elem;
  if (mode === 'secondary') return (d.secondaryElements || []).includes(elem);
  return (d.elementKeys || []).includes(elem);
}

function getFilteredDragons() {
  const q = document.getElementById('g-search').value.trim().toLowerCase();
  const tier = document.getElementById('g-tier').value;
  const elem = document.getElementById('g-elem').value;
  const elemMode = document.getElementById('g-elem-mode')?.value || 'any';
  return DATA.dragons.filter(d => {
    if (tier && d.tier !== tier) return false;
    if (!matchesElemFilter(d, elem, elemMode)) return false;
    if (q) {
      const hay = (d.code + ' ' + d.name + ' ' + (d.englishName || '') + ' ' + (d.elements || []).join(' ')).toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function onGraphFilter() {
  renderGraph();
  scheduleSaveUiState();
}

function renderGraph() {
  const svg = document.getElementById('graph-svg');
  const list = getFilteredDragons();
  const visibleIds = new Set(list.map(d => d.id));
  const showSig = document.getElementById('g-show-sig').checked;
  const showSug = document.getElementById('g-show-sug').checked;

  // Group by tier
  const groups = {};
  list.forEach(d => {
    const t = d.tier || '?';
    if (!groups[t]) groups[t] = [];
    groups[t].push(d);
  });
  const orderedTiers = DATA.tiers.filter(t => groups[t]);
  if (groups['?']) orderedTiers.push('?');

  nodePositions = {};
  const colsPerRow = 12;
  const xStep = 126;
  const yStep = 132;
  const tierGap = 64;
  let curY = 55;

  const bandLabels = [];
  orderedTiers.forEach(t => {
    const arr = groups[t];
    bandLabels.push({ tier: t, count: arr.length, y: curY - 26 });
    arr.forEach((d, idx) => {
      const col = idx % colsPerRow;
      const row = Math.floor(idx / colsPerRow);
      nodePositions[d.id] = { x: 80 + col * xStep, y: curY + row * yStep };
    });
    const rows = Math.ceil(arr.length / colsPerRow);
    curY += rows * yStep + tierGap;
  });

  const ns = 'http://www.w3.org/2000/svg';
  svg.innerHTML = '';

  const defs = document.createElementNS(ns, 'defs');
  const clip = document.createElementNS(ns, 'clipPath');
  clip.setAttribute('id', 'avatar-clip');
  const cc = document.createElementNS(ns, 'circle');
  cc.setAttribute('cx', '0'); cc.setAttribute('cy', '0'); cc.setAttribute('r', '24');
  clip.appendChild(cc);
  defs.appendChild(clip);
  svg.appendChild(defs);

  const rootG = document.createElementNS(ns, 'g');
  rootG.setAttribute('id', 'graph-root');
  rootG.setAttribute('transform', 'translate(' + graphTx + ',' + graphTy + ') scale(' + graphScale + ')');
  svg.appendChild(rootG);

  // Band labels
  bandLabels.forEach(b => {
    const txt = document.createElementNS(ns, 'text');
    txt.setAttribute('x', '24');
    txt.setAttribute('y', String(b.y));
    txt.setAttribute('class', 'tier-band-label');
    txt.textContent = 'BẬC ' + b.tier + ' (' + b.count + ')';
    rootG.appendChild(txt);
  });

  // Edges layer
  const edgesG = document.createElementNS(ns, 'g');
  edgesG.setAttribute('id', 'edges-layer');
  rootG.appendChild(edgesG);

  DATA.edges.forEach((e, idx) => {
    if (e.type === 'signature' && !showSig) return;
    if (e.type === 'suggested' && !showSug) return;
    if (!visibleIds.has(e.child)) return;
    const pC = nodePositions[e.child];
    [e.parentA, e.parentB].forEach((pid, pIdx) => {
      if (pIdx === 1 && e.parentB === e.parentA) return;
      if (pid === e.child) return;
      if (!visibleIds.has(pid)) return;
      const pP = nodePositions[pid];
      if (!pP || !pC) return;
      const pathEl = document.createElementNS(ns, 'path');
      const dx = pC.x - pP.x;
      const dy = pC.y - pP.y;
      const cx1 = pP.x + dx * 0.25;
      const cy1 = pP.y + dy * 0.55;
      const dStr = 'M ' + pP.x + ' ' + pP.y + ' Q ' + cx1 + ' ' + cy1 + ' ' + pC.x + ' ' + pC.y;
      pathEl.setAttribute('d', dStr);
      pathEl.setAttribute('class', e.type === 'signature' ? 'edge-sig' : 'edge-sug');
      pathEl.dataset.from = pid;
      pathEl.dataset.to = e.child;
      pathEl.dataset.type = e.type;
      edgesG.appendChild(pathEl);
    });
  });

  // Nodes layer
  const nodesG = document.createElementNS(ns, 'g');
  nodesG.setAttribute('id', 'nodes-layer');
  rootG.appendChild(nodesG);

  list.forEach(d => {
    const pos = nodePositions[d.id];
    const g = document.createElementNS(ns, 'g');
    g.setAttribute('class', 'node-g');
    g.setAttribute('transform', 'translate(' + pos.x + ',' + pos.y + ')');
    g.dataset.id = d.id;
    g.onclick = (ev) => { ev.stopPropagation(); selectDragon(d.id); };

    const bg = document.createElementNS(ns, 'circle');
    bg.setAttribute('r', '25');
    bg.setAttribute('fill', '#0d152a');
    g.appendChild(bg);

    if (d.avatarPath) {
      const img = document.createElementNS(ns, 'image');
      img.setAttribute('href', d.avatarPath);
      img.setAttribute('x', '-24');
      img.setAttribute('y', '-24');
      img.setAttribute('width', '48');
      img.setAttribute('height', '48');
      img.setAttribute('clip-path', 'url(#avatar-clip)');
      img.setAttribute('preserveAspectRatio', 'xMidYMid slice');
      g.appendChild(img);
    }

    const ring = document.createElementNS(ns, 'circle');
    ring.setAttribute('class', 'ring');
    ring.setAttribute('r', '25');
    ring.setAttribute('fill', 'none');
    ring.setAttribute('stroke', tierColor(d.tier));
    ring.setAttribute('stroke-width', d.hubScore >= 3 ? '3.2' : '2');
    g.appendChild(ring);

    const codeTxt = document.createElementNS(ns, 'text');
    codeTxt.setAttribute('y', '39');
    codeTxt.setAttribute('class', 'node-code');
    codeTxt.textContent = d.code + (d.tier ? ' • ' + d.tier : '');
    g.appendChild(codeTxt);

    const nameTxt = document.createElementNS(ns, 'text');
    nameTxt.setAttribute('y', '52');
    nameTxt.setAttribute('class', 'node-label');
    nameTxt.textContent = d.name.length > 15 ? d.name.slice(0, 14) + '…' : d.name;
    g.appendChild(nameTxt);

    nodesG.appendChild(g);
  });

  renderGraphHighlight();
}

function collectLineage(startId, maxDepth) {
  const ancestors = new Set();
  const descendants = new Set();
  const qUp = [{ id: startId, depth: 0 }];
  while (qUp.length) {
    const cur = qUp.shift();
    if (cur.depth >= maxDepth) continue;
    const d = BY_ID[cur.id];
    if (!d) continue;
    const pairs = [...(d.breeding?.signatures || []), ...(d.breeding?.suggested || [])];
    pairs.forEach(p => {
      [p.parentA, p.parentB].forEach(pid => {
        if (pid && pid !== startId && !ancestors.has(pid)) {
          ancestors.add(pid);
          qUp.push({ id: pid, depth: cur.depth + 1 });
        }
      });
    });
  }
  const qDown = [{ id: startId, depth: 0 }];
  while (qDown.length) {
    const cur = qDown.shift();
    if (cur.depth >= maxDepth) continue;
    const d = BY_ID[cur.id];
    if (!d) continue;
    (d.usedAsParentIn || []).forEach(u => {
      if (u.childId && u.childId !== startId && !descendants.has(u.childId)) {
        descendants.add(u.childId);
        qDown.push({ id: u.childId, depth: cur.depth + 1 });
      }
    });
  }
  return { ancestors, descendants };
}

function renderGraphHighlight() {
  const nodes = document.querySelectorAll('#nodes-layer .node-g');
  const edges = document.querySelectorAll('#edges-layer path');
  if (!selectedId) {
    nodes.forEach(n => n.classList.remove('dim', 'selected'));
    edges.forEach(e => e.classList.remove('edge-dim', 'edge-hi-in', 'edge-hi-out'));
    return;
  }
  const depth = parseInt(document.getElementById('g-depth').value, 10) || 2;
  const { ancestors, descendants } = collectLineage(selectedId, depth);
  const keep = new Set([selectedId, ...ancestors, ...descendants]);

  nodes.forEach(n => {
    const id = parseInt(n.dataset.id, 10);
    n.classList.toggle('selected', id === selectedId);
    n.classList.toggle('dim', !keep.has(id));
  });
  edges.forEach(e => {
    const from = parseInt(e.dataset.from, 10);
    const to = parseInt(e.dataset.to, 10);
    e.classList.remove('edge-dim', 'edge-hi-in', 'edge-hi-out', 'edge-hi-sub');
    if (to === selectedId) {
      e.classList.add('edge-hi-in');
    } else if (from === selectedId) {
      e.classList.add('edge-hi-out');
    } else if (ancestors.has(to) && ancestors.has(from)) {
      e.classList.add('edge-hi-in', 'edge-hi-sub');
    } else if (descendants.has(from) && descendants.has(to)) {
      e.classList.add('edge-hi-out', 'edge-hi-sub');
    } else {
      e.classList.add('edge-dim');
    }
  });
}

function clearSelection() {
  selectedId = null;
  renderGraphHighlight();
  const drawer = document.getElementById('drawer');
  drawer.className = 'empty';
  drawer.innerHTML = '<div><div style="font-size:28px;margin-bottom:6px">🐉</div><div>Click vào bất kỳ con rồng nào để xem ảnh thẻ, công thức lai tạo và các rồng liên quan.</div></div>';
  saveUiState();
}

function dragonChip(id, fallbackName) {
  const d = BY_ID[id];
  const label = d ? (d.code + ' ' + d.name) : ('#' + String(id).padStart(3, '0') + ' ' + (fallbackName || ''));
  const img = d && d.avatarPath ? '<img src="' + d.avatarPath + '" alt="">' : '';
  return '<span class="chip-link" onclick="selectDragon(' + id + ')">' + img + label + '</span>';
}

function selectDragon(id) {
  const d = BY_ID[id];
  if (!d) return;
  selectedId = id;
  renderGraphHighlight();
  scheduleSaveUiState();

  const drawer = document.getElementById('drawer');
  drawer.className = '';
  const sigs = d.breeding?.signatures || [];
  const sugs = d.breeding?.suggested || [];
  const used = d.usedAsParentIn || [];

  const sigHtml = sigs.length
    ? sigs.map(s =>
        '<div class="recipe-item"><div>' + dragonChip(s.parentA, s.parentAName) + ' + ' + dragonChip(s.parentB, s.parentBName) + '</div>' +
        '<div style="display:flex;align-items:center">' +
          (s.rate != null ? '<span class="rate-pill">~' + s.rate + '%</span>' : '') +
          breedBtnHtml(s.parentA, s.parentB, false) +
        '</div></div>'
      ).join('')
    : '<div style="color:var(--muted);font-size:12px">Không có công thức Signature</div>';

  const sugHtml = sugs.length
    ? sugs.map(s =>
        '<div class="recipe-item"><div>' + dragonChip(s.parentA, s.parentAName) + ' + ' + dragonChip(s.parentB, s.parentBName) + '</div>' +
        breedBtnHtml(s.parentA, s.parentB, false) + '</div>'
      ).join('')
    : '<div style="color:var(--muted);font-size:12px">Không có gợi ý</div>';

  const usedHtml = used.length
    ? used.map(u =>
        '<div class="recipe-item"><div>Ghép với ' + dragonChip(u.partnerId, u.partnerName) + ' → ' + dragonChip(u.childId, u.childName) + '</div>' +
        '<div style="display:flex;align-items:center">' +
          '<span class="rate-pill">' + (u.type === 'signature' ? (u.rate != null ? 'Sig ~' + u.rate + '%' : 'Sig') : 'Gợi ý') + '</span>' +
          breedBtnHtml(d.id, u.partnerId, false) +
        '</div></div>'
      ).join('')
    : '<div style="color:var(--muted);font-size:12px">Chưa nằm trong công thức nào</div>';

  const atkTargets = getOffenseTargets(d.elementKeys);
  const weakList = getWeaknesses(d.primaryElement);
  const elHtml =
    (d.primaryElement ? elemBadge(d.primaryElement, true) : '') +
    (d.secondaryElements || []).map(k => elemBadge(k, false)).join('');

  const ownedHtml = d.owned
    ? '<span class="owned-pill">✓ Đã sở hữu • Lv.' + (d.owned.maxLevel || 1) + (d.owned.maxStars ? ' • ' + d.owned.maxStars + '★' : '') + (d.owned.bestCp ? ' • ⚡ CP ' + d.owned.bestCp.toLocaleString() : '') + (d.owned.count > 1 ? ' (×' + d.owned.count + ')' : '') + '</span>'
    : '';

  let stageHtml = '';
  if (d.sprites && (d.sprites.lord || d.sprites.warrior || d.sprites.baby)) {
    const defUrl = d.sprites.lord || d.sprites.warrior || d.sprites.baby;
    stageHtml =
      '<div class="stage-box">' +
        '<img id="drawer-stage-img" src="' + defUrl + '" alt="' + d.name + '" onerror="this.src=\\'' + (d.avatarPath || '') + '\\'">' +
        '<div class="stage-btns">' +
          (d.sprites.baby ? '<button class="stage-btn" onclick="switchStage(this,\\'' + d.sprites.baby + '\\')">🐣 Ấu Long</button>' : '') +
          (d.sprites.warrior ? '<button class="stage-btn" onclick="switchStage(this,\\'' + d.sprites.warrior + '\\')">⚔️ Chiến Binh</button>' : '') +
          (d.sprites.lord ? '<button class="stage-btn active" onclick="switchStage(this,\\'' + d.sprites.lord + '\\')">👑 Chúa Tể</button>' : '') +
        '</div>' +
      '</div>';
  }

  const skills = Array.isArray(d.skills) ? d.skills : [];
  const skillsHtml = skills.length
    ? '<div class="sec"><h3>🔥 Bộ ' + skills.length + ' Kỹ Năng Chiến Đấu</h3>' + skills.map(sk => {
        const skEl = getSkillElementKey(sk);
        const skMeta = skEl ? ELEM_BY_KEY[skEl] : null;
        const skStrong = (skMeta && Array.isArray(skMeta.strong) && skMeta.strong.length)
          ? '<div style="margin-top:3px;font-size:10.5px;color:#6ee7b7">⚔️ Đánh 2x: ' + skMeta.strong.map(elemLabel).join(' • ') + '</div>'
          : '';
        return '<div class="skill-item' + (sk.isSignature ? ' sig' : '') + '">' +
          '<div class="skill-head"><b>' + (sk.emoji ? sk.emoji + ' ' : '') + sk.name + (sk.isSignature ? ' ✨' : '') + '</b><span class="skill-meta">P' + sk.power + ' • CD' + sk.cooldown + '</span></div>' +
          '<div style="color:var(--muted);font-size:11px">' + (sk.description || '') + '</div>' +
          skStrong +
        '</div>';
      }).join('') + '</div>'
    : '';

  const passiveHtml = d.passive && d.passive.name
    ? '<div class="sec"><h3>✨ Nội Tại Độc Quyền</h3><div class="passive-box"><b style="color:var(--gold)">' + d.passive.name + '</b><div style="margin-top:3px;color:#e6ecf8;font-size:11.5px">' + (d.passive.description || '') + '</div></div></div>'
    : '';

  drawer.innerHTML =
    '<div class="d-header">' +
      (d.avatarPath ? '<img class="d-avatar" src="' + d.avatarPath + '" alt="">' : '') +
      '<div style="min-width:0">' +
        '<div class="d-title">' + d.code + ' ' + d.name + '</div>' +
        '<div class="d-sub">' + (d.englishName || '') + (d.tier ? ' • Bậc ' + d.tier + (d.tierLabel ? ' (' + d.tierLabel + ')' : '') : '') + '</div>' +
      '</div>' +
      '<button onclick="clearSelection()" class="drawer-close-btn" title="Đóng chi tiết">✕</button>' +
    '</div>' +
    stageHtml +
    (d.cardPath ? '<img class="card-preview" src="' + d.cardPath + '" alt="Card" onerror="this.style.display=\\'none\\'">' : '') +
    '<div>' +
      '<span class="badge tier-' + (d.tier || 'C') + '">Bậc ' + (d.tier || '?') + '</span>' +
      ownedHtml +
      elHtml +
      (d.isRoot ? '<span class="badge" style="border-color:var(--green);color:var(--green)">🌱 Rồng gốc</span>' : '') +
    '</div>' +
    '<div class="sec"><h3>⚔️ Khắc Chế Theo Ma Trận 12×12</h3>' +
      '<div style="font-size:12px;margin-bottom:4px"><b style="color:var(--green)">Đánh 2x vào hệ chính:</b> ' + (atkTargets.map(elemLabel).join(' • ') || '—') + '</div>' +
      '<div style="font-size:12px;margin-bottom:4px"><b style="color:var(--red)">Yếu 2x trước (theo hệ chính ' + elemLabel(d.primaryElement) + '):</b> ' + (weakList.map(elemLabel).join(' • ') || '—') + '</div>' +
      '<div style="font-size:12px"><b style="color:var(--accent)">Kháng 0.5x:</b> ' + elemLabel(d.primaryElement) + '</div>' +
    '</div>' +
    (d.owned && d.owned.bestCp
      ? '<div class="sec"><h3>⚡ Chỉ số thật hiện tại (' + (d.owned.customName || d.name) + ' • Lv.' + (d.owned.maxLevel || 1) + ')</h3><div class="stat-grid">' +
          '<div class="stat-box">⚡ CP<b>' + d.owned.bestCp.toLocaleString() + '</b></div>' +
          '<div class="stat-box">❤️ HP<b>' + (d.owned.bestHp || 0).toLocaleString() + '</b></div>' +
          '<div class="stat-box">⚔️ ATK<b>' + (d.owned.bestAtk || 0).toLocaleString() + '</b></div>' +
          '<div class="stat-box">⚡ SPD<b>' + (d.owned.bestSpd || 0) + '</b></div>' +
        '</div></div>'
      : '') +
    '<div class="sec"><h3>📊 Chỉ số Lv.40</h3><div class="stat-grid">' +
      '<div class="stat-box">❤️ HP<b>' + (d.stats?.hp0 || 0).toLocaleString() + ' → ' + (d.stats?.hp5 || 0).toLocaleString() + '</b></div>' +
      '<div class="stat-box">⚔️ ATK<b>' + (d.stats?.atk0 || 0).toLocaleString() + ' → ' + (d.stats?.atk5 || 0).toLocaleString() + '</b></div>' +
      '<div class="stat-box">⚡ SPD<b>' + (d.stats?.spd || 0) + '</b></div>' +
      '<div class="stat-box">🪙 Vàng<b>' + (d.goldPerMin || 0) + '/p</b></div>' +
      '<div class="stat-box">⏳ Ấp<b>' + (d.hatchText || (d.hatchMinutes + 'p')) + '</b></div>' +
      '<div class="stat-box">⭐ Trụ cột<b>' + (d.hubScore || 0) + ' Sig</b></div>' +
    '</div></div>' +
    passiveHtml +
    skillsHtml +
    '<div class="sec"><h3>✨ Công Thức Signature (' + sigs.length + ')</h3>' + sigHtml + '</div>' +
    '<div class="sec"><h3>🧬 Lai Tự Do Theo Hệ</h3><div style="font-size:12px">' + (d.breeding?.freeRuleText || 'Không có thông tin') + '</div></div>' +
    '<div class="sec"><h3>💡 Gợi Ý Cặp Bố Mẹ (' + sugs.length + ')</h3>' + sugHtml + '</div>' +
    '<div class="sec"><h3>🔁 Dùng Để Lai Ra (' + used.length + ')</h3>' + usedHtml + '</div>' +
    '<div class="sec"><h3>🗺️ Cách Sở Hữu</h3><div style="font-size:12px">' + ((d.sources || []).map(s => '• ' + s).join('<br>') || '—') + '</div></div>';
}

function switchStage(btn, url) {
  const img = document.getElementById('drawer-stage-img');
  if (img) img.src = url;
  if (btn && btn.parentNode) {
    btn.parentNode.querySelectorAll('.stage-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
  }
}

function setupPanZoom() {
  const wrap = document.getElementById('graph-wrap');
  let dragging = false, sx = 0, sy = 0, stx = 0, sty = 0;
  wrap.addEventListener('mousedown', e => {
    if (e.target.closest('.node-g')) return;
    dragging = true;
    wrap.classList.add('dragging');
    sx = e.clientX; sy = e.clientY;
    stx = graphTx; sty = graphTy;
  });
  window.addEventListener('mousemove', e => {
    if (!dragging) return;
    graphTx = stx + (e.clientX - sx);
    graphTy = sty + (e.clientY - sy);
    const root = document.getElementById('graph-root');
    if (root) root.setAttribute('transform', 'translate(' + graphTx + ',' + graphTy + ') scale(' + graphScale + ')');
  });
  window.addEventListener('mouseup', () => {
    if (dragging) scheduleSaveUiState();
    dragging = false;
    wrap.classList.remove('dragging');
  });
  wrap.addEventListener('wheel', e => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const rect = wrap.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const newScale = Math.max(0.2, Math.min(3, graphScale * factor));
    graphTx = mx - (mx - graphTx) * (newScale / graphScale);
    graphTy = my - (my - graphTy) * (newScale / graphScale);
    graphScale = newScale;
    const root = document.getElementById('graph-root');
    if (root) root.setAttribute('transform', 'translate(' + graphTx + ',' + graphTy + ') scale(' + graphScale + ')');
    scheduleSaveUiState();
  }, { passive: false });
}

function resetZoom() {
  graphScale = 1; graphTx = 40; graphTy = 30;
  const root = document.getElementById('graph-root');
  if (root) root.setAttribute('transform', 'translate(' + graphTx + ',' + graphTy + ') scale(' + graphScale + ')');
  saveUiState();
}

// TAB 2: TREE
function toggleTreeNode(ev, btn) {
  ev.stopPropagation();
  const node = btn.closest('.tree-node');
  if (!node) return;
  const collapsed = node.classList.toggle('collapsed');
  btn.textContent = collapsed ? '▸' : '▾';
}

function toggleTreePair(titleEl) {
  const box = titleEl.closest('.tree-pair-box');
  if (!box) return;
  const collapsed = box.classList.toggle('collapsed');
  const arr = titleEl.querySelector('.pair-arr');
  if (arr) arr.textContent = collapsed ? '▸' : '▾';
}

function setAllTreeCollapsed(collapse) {
  const body = document.getElementById('tree-body');
  if (!body) return;
  body.querySelectorAll('.tree-node').forEach((n, i) => {
    if (i === 0 && collapse) return; // keep root dragon node expanded at level 0
    const hasChildren = n.querySelector(':scope > .tree-children');
    if (!hasChildren) return;
    n.classList.toggle('collapsed', collapse);
    const btn = n.querySelector(':scope > .tree-card .tree-toggle');
    if (btn) btn.textContent = collapse ? '▸' : '▾';
  });
  body.querySelectorAll('.tree-pair-box').forEach(b => {
    b.classList.toggle('collapsed', collapse);
    const arr = b.querySelector(':scope > .tree-pair-title .pair-arr');
    if (arr) arr.textContent = collapse ? '▸' : '▾';
  });
}

function canBreedPairNow(idA, idB) {
  if (typeof window.breedViaPortal !== 'function') return false;
  const a = BY_ID[idA], b = BY_ID[idB];
  if (!a || !b || !a.owned || !b.owned) return false;
  if (idA === idB && (a.owned.count || 0) < 2) return false;
  return true;
}

function breedBtnHtml(idA, idB, stopProp) {
  if (!canBreedPairNow(idA, idB)) return '';
  const prefix = stopProp ? 'event.stopPropagation();' : '';
  return '<button type="button" class="breed-mini-btn" onclick="' + prefix + 'handleBreedClick(' + idA + ',' + idB + ',this)" title="Gửi lệnh lai cặp này lên Portal">🐣 Lai</button>';
}

async function handleBreedClick(idA, idB, btn, statusId, stoneChkId) {
  if (typeof window.breedViaPortal !== 'function') return;
  const origText = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Đang lai...'; }
  const statusEl = statusId ? document.getElementById(statusId) : null;
  if (statusEl) statusEl.innerHTML = '';
  const useBreedStone = !!(stoneChkId && document.getElementById(stoneChkId)?.checked);
  try {
    const res = await window.breedViaPortal(idA, idB, { useBreedStone });
    if (res && res.ok) {
      if (statusEl) statusEl.innerHTML = '<span style="color:var(--green)">✅ ' + (res.message || 'Đã bắt đầu lai tạo!') + '</span>';
      else if (btn) { btn.textContent = '✅ Đã lai!'; }
    } else {
      const msg = res?.error || 'Lai thất bại';
      if (statusEl) statusEl.innerHTML = '<span style="color:var(--red)">⚠️ ' + msg + '</span>';
      else alert('⚠️ ' + msg);
    }
  } catch (err) {
    const msg = err?.message || 'Lỗi kết nối';
    if (statusEl) statusEl.innerHTML = '<span style="color:var(--red)">⚠️ ' + msg + '</span>';
    else alert('⚠️ ' + msg);
  } finally {
    if (btn) {
      btn.disabled = false;
      if (btn.textContent === '⏳ Đang lai...') btn.textContent = origText;
    }
  }
}

function buildTreeHtml(id, depth, maxDepth, visited, incSug) {
  const d = BY_ID[id];
  if (!d) return '<div class="tree-node"><span class="badge">#' + String(id).padStart(3, '0') + ' (chưa có dữ liệu)</span></div>';
  const nextVisited = new Set(visited);
  nextVisited.add(id);

  let pairsHtml = '';
  let pairCount = 0;
  if (depth < maxDepth && !(depth > 0 && d.isRoot)) {
    const pairs = [];
    (d.breeding?.signatures || []).forEach(s => pairs.push({ ...s, kind: 'Signature' }));
    if (incSug) (d.breeding?.suggested || []).forEach(s => pairs.push({ ...s, kind: 'Gợi ý', rate: null }));

    pairs.forEach(p => {
      if (visited.has(p.parentA) && visited.has(p.parentB)) return;
      pairCount++;
      pairsHtml += '<div class="tree-pair-box">' +
        '<div class="tree-pair-title" onclick="toggleTreePair(this)"><span class="pair-arr">▾</span> Cách ' + pairCount + ' (' + p.kind + (p.rate != null ? ' ~' + p.rate + '%' : '') + '):' + breedBtnHtml(p.parentA, p.parentB, true) + '</div>' +
        '<div class="tree-pair-children">' +
          buildTreeHtml(p.parentA, depth + 1, maxDepth, nextVisited, incSug) +
          (p.parentB !== p.parentA ? buildTreeHtml(p.parentB, depth + 1, maxDepth, nextVisited, incSug) : '') +
        '</div></div>';
    });
  }

  let html = '<div class="tree-node' + (depth === 0 ? ' root-node' : '') + '">';
  html += '<div class="tree-card" onclick="selectDragon(' + d.id + ')">' +
    (pairCount ? '<span class="tree-toggle" onclick="toggleTreeNode(event,this)" title="Thu gọn / Mở rộng">▾</span>' : '') +
    (d.avatarPath ? '<img src="' + d.avatarPath + '" alt="">' : '') +
    '<div><b>' + d.code + ' ' + d.name + '</b> <span class="badge tier-' + (d.tier || 'C') + '">' + (d.tier || '?') + '</span>' +
    (d.owned ? ' <span class="owned-pill" style="margin:0;padding:1px 6px;font-size:10px">✓ Có</span>' : '') +
    '<div style="font-size:11px;color:var(--muted)">' + (d.elements || []).join(' • ') + ' • ⏳ ' + (d.hatchText || (d.hatchMinutes + 'p')) +
    (d.isRoot ? ' • 🌱 Rồng gốc' : '') + (pairCount ? ' • ' + pairCount + ' cách lai' : '') + '</div></div></div>';

  if (pairCount) {
    html += '<div class="tree-children">' + pairsHtml + '</div>';
  }
  html += '</div>';
  return html;
}

function fmtRemainSec(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  if (s <= 0) return '✅ Sẵn sàng!';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
}

function renderBreedStateHtml(bm, extraStyle) {
  const bs = bm && bm.breeding_state;
  if (!bs) return '';
  const elapsed = bm.syncedAt ? Math.floor((Date.now() - bm.syncedAt) / 1000) : 0;
  const bSlots = Array.isArray(bs.breeding_slots) ? bs.breeding_slots : [];
  const hSlots = Array.isArray(bs.hatchery_slots) ? bs.hatchery_slots : [];

  const maxBreed = Math.max(bSlots.length, bs.max_breed_slots ?? 2);
  const maxHatch = Math.max(hSlots.length, bs.max_hatch_slots ?? 4);
  const pityBreed = bs.pity_breed ?? 0;
  const pityThresh = bs.pity_threshold ?? 10;

  const autoSt = (typeof window.getAutoBreedState === 'function') ? window.getAutoBreedState() : null;
  const slotDragonOpts = (selectedId) => DATA.dragons
    .filter(d => d.owned || d.id === selectedId)
    .concat(DATA.dragons.filter(d => !d.owned && d.id !== selectedId))
    .map(d => '<option value="' + d.id + '"' + (d.id === selectedId ? ' selected' : '') + '>' + d.code + ' ' + d.name + (d.owned ? ' (Lv.' + (d.owned.maxLevel || 1) + ')' : '') + '</option>')
    .join('');

  const resolveSlotParentId = (sl, num) => {
    if (!sl) return 0;
    const raw = num === 1 ? (sl.parent1_species_id ?? sl.parent1_id) : (sl.parent2_species_id ?? sl.parent2_id);
    const byRaw = parseInt(String(raw || '').replace(/[^0-9]/g, ''), 10);
    if (byRaw) return byRaw;
    const spr = String(num === 1 ? (sl.parent1_sprite || '') : (sl.parent2_sprite || ''));
    const m = spr.match(/\\/dragons\\/(\\d+)_/);
    if (m) return parseInt(m[1], 10);
    const nm = String(num === 1 ? (sl.parent1_name || '') : (sl.parent2_name || '')).trim();
    if (nm) {
      const found = DATA.dragons.find(d => d.name === nm);
      if (found) return found.id;
    }
    return 0;
  };

  const renderSlotBreedCtrl = (idx, sl) => {
    if (!autoSt) return '';
    const sc = autoSt.getBreedSlot(idx);
    const queue = Array.isArray(sc.queue) && sc.queue.length ? sc.queue : [{ p1Id: 1, p2Id: 2, useStone: false }];
    const curP1 = resolveSlotParentId(sl, 1);
    const curP2 = resolveSlotParentId(sl, 2);
    const queueHtml = sc.autoBreed
      ? '<div style="display:flex;flex-direction:column;gap:4px;width:100%;margin-top:4px">' +
          queue.map((it, qi) =>
            '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:4px">' +
              '<span style="color:var(--gold);font-weight:700;min-width:18px">#' + (qi + 1) + '</span>' +
              '<select style="padding:2px 5px;font-size:11px;max-width:145px" onchange="onSlotQueueEdit(' + idx + ',' + qi + ',1,this)">' + slotDragonOpts(it.p1Id || 1) + '</select>' +
              '<span>+</span>' +
              '<select style="padding:2px 5px;font-size:11px;max-width:145px" onchange="onSlotQueueEdit(' + idx + ',' + qi + ',2,this)">' + slotDragonOpts(it.p2Id || 2) + '</select>' +
              '<label style="display:inline-flex;align-items:center;gap:2px;cursor:pointer" title="Dùng Đá lai"><input type="checkbox" ' + (it.useStone ? 'checked' : '') + ' onchange="onSlotQueueEdit(' + idx + ',' + qi + ',3,this)"> 💎</label>' +
              (queue.length > 1 ? '<button type="button" class="breed-mini-btn" style="margin:0;padding:1px 6px;border-color:rgba(239,68,68,0.45);color:#fca5a5;background:rgba(239,68,68,0.12)" onclick="onSlotQueueRemove(' + idx + ',' + qi + ')" title="Xóa cặp này">✕</button>' : '') +
            '</div>'
          ).join('') +
        '</div>'
      : '';
    return '<div style="display:flex;flex-direction:column;gap:4px;padding-top:4px;border-top:1px dashed var(--border-subtle);font-size:11px;color:var(--muted)">' +
      '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px">' +
        '<label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;color:var(--text)"><input type="checkbox" ' + (sc.autoClaim ? 'checked' : '') + ' onchange="onSlotBreedClaim(' + idx + ',this)"> 🤖 Auto đem ấp</label>' +
        '<label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;color:var(--text)"><input type="checkbox" ' + (sc.autoBreed ? 'checked' : '') + ' onchange="onSlotBreedAuto(' + idx + ',this,' + curP1 + ',' + curP2 + ')"> 🔁 Auto lai ô này</label>' +
        (sc.autoBreed ? '<button type="button" class="breed-mini-btn" style="margin:0;padding:1px 7px" onclick="onSlotQueueAdd(' + idx + ')">+ Thêm cặp</button>' : '') +
      '</div>' +
      queueHtml +
    '</div>';
  };

  const renderSlotHatchCtrl = (idx) => {
    if (!autoSt) return '';
    const hc = autoSt.getHatchSlot(idx);
    return '<label style="display:inline-flex;align-items:center;gap:4px;font-size:11px;color:var(--text);cursor:pointer;white-space:nowrap">' +
      '<input type="checkbox" ' + (hc.autoHatch ? 'checked' : '') + ' onchange="onSlotHatchAuto(' + idx + ',this)"> 🤖 Auto nở</label>';
  };

  const bCards = [];
  for (let idx = 1; idx <= maxBreed; idx++) {
    const sl = bSlots.find(x => Number(x.slot_index) === idx) || (bSlots.every(x => x.slot_index == null) ? bSlots[idx - 1] : null);
    if (!sl) {
      bCards.push(
        '<div class="recipe-item" style="border-style:dashed;flex-direction:column;align-items:stretch;gap:5px;opacity:0.88">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px">' +
            '<span style="font-size:12px"><span class="badge" style="margin:0">Ô #' + idx + '</span> <span style="color:var(--muted)">Trống — Sẵn sàng lai tạo</span></span>' +
            '<span style="color:var(--green);font-size:11px;font-weight:600">● Sẵn sàng</span>' +
          '</div>' +
          renderSlotBreedCtrl(idx, null) +
        '</div>'
      );
      continue;
    }
    const rem = sl.ready ? 0 : Math.max(0, (sl.remaining_sec || 0) - elapsed);
    const pct = rem <= 0 ? 100 : (sl.total_sec ? Math.min(100, Math.round(((sl.total_sec - rem) / sl.total_sec) * 100)) : (sl.progress_pct || 0));
    const p1IdNum = resolveSlotParentId(sl, 1);
    const p2IdNum = resolveSlotParentId(sl, 2);
    const p1Code = p1IdNum ? ('#' + String(p1IdNum).padStart(3, '0') + ' ') : '';
    const p2Code = p2IdNum ? ('#' + String(p2IdNum).padStart(3, '0') + ' ') : '';
    bCards.push(
      '<div class="recipe-item" style="flex-direction:column;align-items:stretch;gap:5px">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">' +
          '<div style="display:flex;align-items:center;gap:6px;font-size:12px">' +
            '<span class="badge" style="margin:0">Ô #' + (sl.slot_index || idx) + '</span>' +
            (sl.parent1_sprite ? '<img src="' + sl.parent1_sprite + '" style="width:20px;height:20px;border-radius:50%;object-fit:cover" alt="">' : '') +
            '<b>' + (p1IdNum ? fmtDragonTitle({ id: p1IdNum, name_vi: sl.parent1_name }, true) : farmEsc(sl.parent1_name || '')) + '</b> <span style="color:var(--muted)">Lv.' + (sl.parent1_level || 1) + '</span>' +
            '<span style="color:var(--gold)">+</span>' +
            (sl.parent2_sprite ? '<img src="' + sl.parent2_sprite + '" style="width:20px;height:20px;border-radius:50%;object-fit:cover" alt="">' : '') +
            '<b>' + (p2IdNum ? fmtDragonTitle({ id: p2IdNum, name_vi: sl.parent2_name }, true) : farmEsc(sl.parent2_name || '')) + '</b> <span style="color:var(--muted)">Lv.' + (sl.parent2_level || 1) + '</span>' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:6px;font-size:11.5px">' +
            (sl.egg_sprite ? '<img src="' + sl.egg_sprite + '" style="width:18px;height:18px;object-fit:contain" alt="">' : '') +
            '<span>' + (sl.egg_element_emoji || '') + ' ' + (sl.egg_element_name || sl.egg_element || '') + '</span>' +
            (sl.is_legendary_hype ? '<span class="rate-pill" style="margin:0">🌟 Hype</span>' : '') +
            '<b data-breed-rem="' + (sl.remaining_sec || 0) + '" data-breed-sync="' + (bm.syncedAt || Date.now()) + '" style="color:' + (rem <= 0 ? 'var(--green)' : 'var(--gold-light)') + '">' + fmtRemainSec(rem) + '</b>' +
            (sl.slot_id && typeof window.claimBreedingSlot === 'function'
              ? '<button type="button" class="breed-mini-btn" data-ready-btn="1" style="' + (rem <= 0 ? '' : 'display:none;') + 'background:rgba(16,185,129,0.2);border-color:rgba(52,211,153,0.55);color:#a7f3d0" onclick="handleClaimSlot(' + sl.slot_id + ',this)">🥚 Đem ấp</button>'
              : '') +
          '</div>' +
        '</div>' +
        '<div style="height:4px;background:var(--inset);border-radius:999px;overflow:hidden"><div style="width:' + pct + '%;height:100%;background:' + (rem <= 0 ? 'var(--green)' : 'linear-gradient(90deg,#f59e0b,#eab308)') + '"></div></div>' +
        renderSlotBreedCtrl(idx, sl) +
      '</div>'
    );
  }
  const bHtml = bCards.join('');

  const hCards = [];
  for (let idx = 1; idx <= maxHatch; idx++) {
    const sl = hSlots.find(x => Number(x.slot_index) === idx) || (hSlots.every(x => x.slot_index == null) ? hSlots[idx - 1] : null);
    if (!sl) {
      hCards.push(
        '<div class="recipe-item" style="border-style:dashed;opacity:0.85;justify-content:space-between;gap:8px">' +
          '<span style="font-size:12px"><span class="badge" style="margin:0">Ấp #' + idx + '</span> <span style="color:var(--muted)">Trống — Sẵn sàng ấp trứng</span></span>' +
          '<span style="display:flex;align-items:center;gap:8px">' +
            renderSlotHatchCtrl(idx) +
            '<span style="color:var(--green);font-size:11px;font-weight:600">● Sẵn sàng</span>' +
          '</span>' +
        '</div>'
      );
      continue;
    }
    const rem = sl.ready ? 0 : Math.max(0, (sl.remaining_sec || 0) - elapsed);
    const pct = rem <= 0 ? 100 : (sl.total_sec ? Math.min(100, Math.round(((sl.total_sec - rem) / sl.total_sec) * 100)) : (sl.progress_pct || 0));
    hCards.push(
      '<div class="recipe-item" style="flex-direction:column;align-items:stretch;gap:5px">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">' +
          '<div style="display:flex;align-items:center;gap:6px;font-size:12px">' +
            '<span class="badge" style="margin:0">Ấp #' + (sl.slot_index || idx) + '</span>' +
            (sl.egg_sprite ? '<img src="' + sl.egg_sprite + '" style="width:20px;height:20px;object-fit:contain" alt="">' : '') +
            '<b>Trứng ' + (sl.egg_element_emoji || '') + ' ' + (sl.egg_element_name || sl.egg_element || '') + '</b>' +
            (sl.source ? '<span style="color:var(--muted);font-size:11px">(' + sl.source + ')</span>' : '') +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:8px">' +
            renderSlotHatchCtrl(idx) +
            '<b data-breed-rem="' + (sl.remaining_sec || 0) + '" data-breed-sync="' + (bm.syncedAt || Date.now()) + '" style="font-size:11.5px;color:' + (rem <= 0 ? 'var(--green)' : 'var(--gold-light)') + '">' + (rem <= 0 ? '✅ Sẵn sàng ấp!' : fmtRemainSec(rem)) + '</b>' +
            (sl.slot_id && typeof window.hatchEggSlot === 'function'
              ? '<button type="button" class="breed-mini-btn" data-ready-btn="1" style="' + (rem <= 0 ? '' : 'display:none;') + 'background:rgba(16,185,129,0.2);border-color:rgba(52,211,153,0.55);color:#a7f3d0" onclick="handleHatchSlot(' + sl.slot_id + ',this)">🐣 Nở' + (sl.hatch_cost_gold ? ' (' + Math.round(sl.hatch_cost_gold / 1000) + 'k)' : '') + '</button>'
              : '') +
          '</div>' +
        '</div>' +
        '<div style="height:4px;background:var(--inset);border-radius:999px;overflow:hidden"><div style="width:' + pct + '%;height:100%;background:' + (rem <= 0 ? 'var(--green)' : 'linear-gradient(90deg,#38bdf8,#0ea5e9)') + '"></div></div>' +
      '</div>'
    );
  }
  const hHtml = hCards.join('');

  return '<div class="calc-card breed-state-card" data-extra-style="' + (extraStyle || '') + '" style="grid-column:1 / -1;' + (extraStyle || '') + '">' +
    '<h3 style="display:flex;align-items:center;flex-wrap:wrap;gap:6px">' +
      '<span>🥚 Hang Lai &amp; Lò Ấp</span>' +
      '<span class="pbar-pill" style="font-size:11px">🥚 Hang Lai: <b>' + bSlots.length + '/' + maxBreed + '</b> (Max ' + maxBreed + ')</span>' +
      '<span class="pbar-pill" style="font-size:11px">🐣 Lò Ấp: <b>' + hSlots.length + '/' + maxHatch + '</b> (Max ' + maxHatch + ')</span>' +
      '<span class="pbar-pill" style="font-size:11px">✨ Pity Lai: <b>' + pityBreed + '/' + pityThresh + '</b></span>' +
      '<span class="breed-state-msg" style="margin-left:4px;font-size:11.5px;font-weight:600"></span>' +
    '</h3>' +
    '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:10px">' +
      '<div class="calc-list">' + bHtml + '</div>' +
      '<div class="calc-list">' + hHtml + '</div>' +
    '</div>' +
  '</div>';
}

function onSlotBreedClaim(idx, el) {
  if (typeof window.updateBreedSlotCfg === 'function') window.updateBreedSlotCfg(idx, { autoClaim: !!(el && el.checked) });
}
function onSlotBreedAuto(idx, el, curP1, curP2) {
  if (typeof window.updateBreedSlotCfg !== 'function' || typeof window.getAutoBreedState !== 'function') return;
  const checked = !!(el && el.checked);
  const patch = { autoBreed: checked };
  if (checked && curP1 && curP2) {
    const sc = window.getAutoBreedState().getBreedSlot(idx);
    const q = (sc.queue || []).slice();
    if (!q.length || (q.length === 1 && q[0].p1Id === 1 && q[0].p2Id === 2)) {
      patch.queue = [{ p1Id: curP1, p2Id: curP2, useStone: !!(q[0] && q[0].useStone) }];
    }
  }
  window.updateBreedSlotCfg(idx, patch);
}
function onSlotQueueEdit(idx, qi, field, el) {
  if (typeof window.updateBreedSlotCfg !== 'function' || typeof window.getAutoBreedState !== 'function') return;
  const sc = window.getAutoBreedState().getBreedSlot(idx);
  const q = (sc.queue || []).map(x => Object.assign({}, x));
  if (!q[qi]) return;
  if (field === 1) q[qi].p1Id = Number(el.value) || 1;
  else if (field === 2) q[qi].p2Id = Number(el.value) || 2;
  else if (field === 3) q[qi].useStone = !!(el && el.checked);
  window.updateBreedSlotCfg(idx, { queue: q });
}
function onSlotQueueAdd(idx) {
  if (typeof window.updateBreedSlotCfg !== 'function' || typeof window.getAutoBreedState !== 'function') return;
  const sc = window.getAutoBreedState().getBreedSlot(idx);
  const q = (sc.queue || []).map(x => Object.assign({}, x));
  const last = q[q.length - 1] || { p1Id: 1, p2Id: 2, useStone: false };
  q.push({ p1Id: last.p1Id, p2Id: last.p2Id, useStone: false });
  window.updateBreedSlotCfg(idx, { autoBreed: true, queue: q });
}
function onSlotQueueRemove(idx, qi) {
  if (typeof window.updateBreedSlotCfg !== 'function' || typeof window.getAutoBreedState !== 'function') return;
  const sc = window.getAutoBreedState().getBreedSlot(idx);
  const q = (sc.queue || []).filter((_, i) => i !== qi);
  if (!q.length) q.push({ p1Id: 1, p2Id: 2, useStone: false });
  window.updateBreedSlotCfg(idx, { queue: q });
}
function onSlotHatchAuto(idx, el) {
  if (typeof window.updateHatchSlotCfg === 'function') window.updateHatchSlotCfg(idx, { autoHatch: !!(el && el.checked) });
}
function onRecallChk(kind, el) {
  if (typeof window.updateRecallCfg !== 'function') return;
  const v = !!(el && el.checked);
  if (kind === 1) window.updateRecallCfg({ enabled: v });
  else if (kind === 2) window.updateRecallCfg({ keepShiny: v });
  else if (kind === 3) window.updateRecallCfg({ keepOnIsland: v });
}
async function handleRunRecallOnce(btn) {
  if (typeof window.runRecallOnce !== 'function') return;
  const orig = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Đang quét...'; }
  try { await window.runRecallOnce(); } finally {
    if (btn) { btn.disabled = false; btn.textContent = orig; }
  }
}

window.onAutoBreedUpdate = function() {
  if (!window.__PORTAL_BREED_META__) return;
  document.querySelectorAll('.breed-state-card').forEach(card => {
    const extra = card.getAttribute('data-extra-style') || '';
    const tmp = document.createElement('div');
    tmp.innerHTML = renderBreedStateHtml(window.__PORTAL_BREED_META__, extra);
    if (tmp.firstElementChild) card.replaceWith(tmp.firstElementChild);
  });
};

window.renderPortalPlayerBar = function() {
  const bar = document.getElementById('player-bar');
  if (!bar) return;
  const p = window.__PORTAL_PLAYER__;
  if (!p) { bar.style.display = 'none'; return; }
  const bm = window.__PORTAL_BREED_META__ || {};
  const bs = bm.breeding_state || {};
  const bUsed = Array.isArray(bs.breeding_slots) ? bs.breeding_slots.length : 0;
  const hUsed = Array.isArray(bs.hatchery_slots) ? bs.hatchery_slots.length : 0;
  const maxBreed = bs.max_breed_slots ?? 2;
  const maxHatch = bs.max_hatch_slots ?? 4;
  const pityBreed = bs.pity_breed ?? p.pity_breed ?? 0;
  const pityThresh = bs.pity_threshold ?? 10;
  const stones = bm.breed_stones ?? p.breed_stones ?? 0;

  const modes = (typeof window.getActiveAutoModes === 'function' ? window.getActiveAutoModes() : null);
  const logCnt = (typeof window.getAutoBreedState === 'function' ? (window.getAutoBreedState()?.logs?.length || 0) : 0);
  let autoPills = '';
  if (modes) {
    if (modes.breedCount > 0) autoPills += '<button type="button" data-tab="breed" onclick="switchTab(this.dataset.tab)" class="pbar-pill" style="cursor:pointer;border-color:rgba(52,211,153,.55);background:rgba(16,185,129,.14);color:#6ee7b7">🥚 Lai (' + modes.breedCount + ' ô)</button>';
    if (modes.hatchCount > 0) autoPills += '<button type="button" data-tab="breed" onclick="switchTab(this.dataset.tab)" class="pbar-pill" style="cursor:pointer;border-color:rgba(56,189,248,.55);background:rgba(56,189,248,.14);color:#7dd3fc">🐣 Ấp (' + modes.hatchCount + ' ô)</button>';
    if (modes.recallOn) autoPills += '<button type="button" data-tab="storage" onclick="switchTab(this.dataset.tab)" class="pbar-pill" style="cursor:pointer;border-color:rgba(167,139,250,.55);background:rgba(167,139,250,.14);color:#c4b5fd">🔮 Phân rã ≤' + farmEsc(modes.recallMax) + '</button>';
    if (modes.farmOn) autoPills += '<button type="button" data-tab="farm" onclick="switchTab(this.dataset.tab)" class="pbar-pill" style="cursor:pointer;border-color:rgba(52,211,153,.55);background:rgba(16,185,129,.14);color:#6ee7b7">🌱 Vườn Cây</button>';
    if (modes.islandOn) {
      const iv = Number(modes.islandIntervalSec || 180);
      const ivTxt = iv >= 3600
        ? (Math.round(iv / 3600 * 10) / 10) + 'g'
        : (iv >= 60 ? (Math.round(iv / 60 * 10) / 10) + 'p' : iv + 's');
      autoPills += '<button type="button" data-tab="island" onclick="switchTab(this.dataset.tab)" class="pbar-pill" style="cursor:pointer;border-color:rgba(251,191,36,.55);background:rgba(245,158,11,.14);color:#fcd34d">🪙 Thu vàng (' + ivTxt + ')</button>';
    }
    if (!modes.any) autoPills += '<span class="pbar-pill" style="color:var(--muted)">🤖 Auto: Đang tắt</span>';
    if (modes.needCaptcha) autoPills += '<button type="button" onclick="openCaptchaModal()" class="pbar-pill" style="cursor:pointer;border-color:rgba(248,113,113,.75);background:rgba(248,113,113,.18);color:#fca5a5;font-weight:700">🛡️ Cần CAPTCHA</button>';
    autoPills += '<button type="button" onclick="openAutoLogModal()" class="pbar-pill" style="cursor:pointer;border-color:var(--border-strong);background:var(--elevated);color:var(--gold-light)">📋 Log Auto' + (logCnt ? ' (' + logCnt + ')' : '') + '</button>';
  }

  bar.style.display = 'flex';
  bar.innerHTML =
    '<span class="pbar-pill">' + (p.vip_badge ? '<b>' + p.vip_badge + '</b> • ' : '👤 ') + '<b>' + (p.username || 'Player') + '</b> (' + ownedSet.size + '/' + DATA.count + ' loài)</span>' +
    '<span class="pbar-pill">🪙 Vàng: <b>' + Number(p.gold || 0).toLocaleString() + '</b></span>' +
    '<span class="pbar-pill">🍖 Food: <b>' + Number(p.food || 0).toLocaleString() + '</b></span>' +
    '<span class="pbar-pill">💎 Gems: <b>' + Number(p.gems || 0).toLocaleString() + '</b></span>' +
    '<span class="pbar-pill">🪨 Đá lai: <b>' + Number(stones).toLocaleString() + '</b></span>' +
    '<span class="pbar-pill">🏆 ELO: <b>' + Number(p.arena_elo || 0).toLocaleString() + '</b></span>' +
    '<span class="pbar-pill">🎲 Pity Gacha: <b>' + Number(p.pity_gacha || 0) + '</b></span>' +
    '<span class="pbar-pill">🥚 Hang Lai: <b>' + bUsed + '/' + maxBreed + '</b></span>' +
    '<span class="pbar-pill">🐣 Lò Ấp: <b>' + hUsed + '/' + maxHatch + '</b></span>' +
    '<span class="pbar-pill">✨ Pity Lai: <b>' + pityBreed + '/' + pityThresh + '</b></span>' +
    autoPills;
};

window.renderAutoLogModal = function() {
  const listEl = document.getElementById('auto-log-modal-list');
  const badgeEl = document.getElementById('auto-log-modal-badges');
  if (!listEl || !badgeEl) return;
  const modes = typeof window.getActiveAutoModes === 'function' ? window.getActiveAutoModes() : null;
  if (modes) {
    const mk = (on, lbl, col) => '<span style="padding:2px 8px;border-radius:999px;border:1px solid ' + (on ? col : 'var(--border)') + ';color:' + (on ? col : 'var(--muted)') + ';background:' + (on ? 'rgba(255,255,255,0.05)' : 'var(--inset)') + '">' + (on ? '● ' : '○ ') + lbl + '</span>';
    badgeEl.innerHTML =
      mk(modes.breedCount > 0, '🥚 Lai (' + modes.breedCount + ' ô)', '#6ee7b7') +
      mk(modes.hatchCount > 0, '🐣 Ấp (' + modes.hatchCount + ' ô)', '#7dd3fc') +
      mk(modes.recallOn, '🔮 Phân rã ≤' + farmEsc(modes.recallMax), '#c4b5fd') +
      mk(modes.farmOn, '🌱 Vườn Cây', '#6ee7b7');
  }
  const logs = typeof window.getAutoBreedState === 'function' ? (window.getAutoBreedState()?.logs || []) : [];
  const nextListHtml = logs.length
    ? logs.map(l => '<div style="padding:3px 6px;border-bottom:1px solid rgba(255,255,255,0.04)">' + farmEsc(l) + '</div>').join('')
    : '<div style="color:var(--muted)">Chưa có nhật ký Auto nào.</div>';
  window.setHtmlIfChanged(listEl, nextListHtml);
};
function openAutoLogModal() {
  window.renderAutoLogModal();
  const m = document.getElementById('auto-log-modal');
  if (m) m.classList.add('open');
  saveUiState();
}
function closeAutoLogModal() {
  const m = document.getElementById('auto-log-modal');
  if (m) m.classList.remove('open');
  saveUiState();
}
window.openCaptchaModal = function() {
  const cap = window.__PORTAL_CAPTCHA__;
  const m = document.getElementById('captcha-modal');
  if (!m || !cap) return;
  const pEl = document.getElementById('captcha-prompt');
  const imgEl = document.getElementById('captcha-img');
  const ansEl = document.getElementById('captcha-answer');
  const resChk = document.getElementById('captcha-resume-auto');
  const msgEl = document.getElementById('captcha-msg');
  if (pEl) pEl.textContent = cap.prompt || 'Nhập chính xác mã trong ảnh:';
  if (imgEl) imgEl.src = cap.image_uri || '';
  if (ansEl) { ansEl.value = ''; setTimeout(() => ansEl.focus(), 60); }
  if (resChk) resChk.checked = !!cap.resumeAuto;
  if (msgEl) msgEl.innerHTML = cap.error ? '<span style="color:#fca5a5">⚠️ ' + farmEsc(cap.error) + '</span>' : '';
  m.classList.add('open');
};
function closeCaptchaModal() {
  const m = document.getElementById('captcha-modal');
  if (m) m.classList.remove('open');
}
window.uiSubmitCaptcha = async function() {
  if (typeof window.verifyHarvestCaptcha !== 'function') return;
  const ansEl = document.getElementById('captcha-answer');
  const resChk = document.getElementById('captcha-resume-auto');
  const msgEl = document.getElementById('captcha-msg');
  const btn = document.getElementById('captcha-submit-btn');
  const ans = ansEl ? ansEl.value.trim() : '';
  const resumeAuto = !!(resChk && resChk.checked);
  if (!ans) {
    if (msgEl) msgEl.innerHTML = '<span style="color:#fca5a5">⚠️ Vui lòng nhập mã trong ảnh.</span>';
    return;
  }
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Đang gửi...'; }
  if (msgEl) msgEl.innerHTML = '<span style="color:var(--muted)">⏳ Đang xác minh...</span>';
  try {
    const res = await window.verifyHarvestCaptcha(ans, resumeAuto);
    if (res && res.ok) {
      closeCaptchaModal();
    } else if (res && res.newCaptcha) {
      window.openCaptchaModal();
    } else if (msgEl) {
      msgEl.innerHTML = '<span style="color:#fca5a5">❌ ' + farmEsc(res?.error || 'Xác minh thất bại') + '</span>';
    }
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '✅ Gửi xác minh'; }
  }
};

async function runSlotAction(fn, slotId, btn) {
  if (typeof fn !== 'function') return;
  const orig = btn ? btn.textContent : '';
  const msgEl = btn ? btn.closest('.calc-card')?.querySelector('.breed-state-msg') : null;
  if (btn) { btn.disabled = true; btn.textContent = '⏳...'; }
  if (msgEl) msgEl.innerHTML = '';
  try {
    const res = await fn(slotId);
    if (res && res.ok) {
      document.querySelectorAll('.breed-state-msg').forEach(el => {
        el.innerHTML = '<span style="color:var(--green)">✅ ' + (res.message || 'Thành công!') + '</span>';
      });
    } else {
      const err = res?.error || 'Thao tác thất bại';
      if (msgEl) msgEl.innerHTML = '<span style="color:var(--red)">⚠️ ' + err + '</span>';
      else alert('⚠️ ' + err);
    }
  } catch (e) {
    const err = e?.message || 'Lỗi kết nối';
    if (msgEl) msgEl.innerHTML = '<span style="color:var(--red)">⚠️ ' + err + '</span>';
    else alert('⚠️ ' + err);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = orig; }
  }
}

function handleClaimSlot(slotId, btn) { return runSlotAction(window.claimBreedingSlot, slotId, btn); }
function handleHatchSlot(slotId, btn) { return runSlotAction(window.hatchEggSlot, slotId, btn); }

if (!window.__BREED_TICKER__) {
  window.__BREED_TICKER__ = setInterval(() => {
    const tView = document.getElementById('view-tree');
    const cView = document.getElementById('view-calc');
    const bView = document.getElementById('view-breed');
    const fView = document.getElementById('view-farm');
    const breedActive = (tView && tView.classList.contains('active')) || (cView && cView.classList.contains('active')) || (bView && bView.classList.contains('active'));
    const farmActive = !!(fView && fView.classList.contains('active'));
    if (breedActive) {
      document.querySelectorAll('[data-breed-rem]').forEach(el => {
        const baseRem = parseInt(el.getAttribute('data-breed-rem') || '0', 10);
        const syncAt = parseInt(el.getAttribute('data-breed-sync') || '0', 10);
        const elapsed = syncAt ? Math.floor((Date.now() - syncAt) / 1000) : 0;
        const rem = Math.max(0, baseRem - elapsed);
        el.textContent = fmtRemainSec(rem);
        if (rem <= 0) {
          el.style.color = 'var(--green)';
          const rbtn = el.closest('.recipe-item')?.querySelector('[data-ready-btn]');
          if (rbtn) rbtn.style.display = '';
        }
      });
    }
    const stView = document.getElementById('view-storage');
    const storageActive = !!(stView && stView.classList.contains('active'));
    if (storageActive) {
      document.querySelectorAll('[data-train-rem]').forEach(el => {
        const baseRem = parseInt(el.getAttribute('data-train-rem') || '0', 10);
        const syncAt = parseInt(el.getAttribute('data-train-sync') || '0', 10);
        const elapsed = syncAt ? Math.floor((Date.now() - syncAt) / 1000) : 0;
        const rem = Math.max(0, baseRem - elapsed);
        if (rem <= 0) {
          el.textContent = '✅ Đã luyện xong!';
          el.style.color = 'var(--green)';
          const cBtn = document.getElementById('btn-claim-training');
          if (cBtn) cBtn.style.display = 'inline-block';
        } else {
          el.textContent = fmtRemainSec(rem);
        }
      });
    }
    if (farmActive) {
      document.querySelectorAll('[data-farm-rem]').forEach(el => {
        const baseRem = parseInt(el.getAttribute('data-farm-rem') || '0', 10);
        const syncAt = parseInt(el.getAttribute('data-farm-sync') || '0', 10);
        const elapsed = syncAt ? Math.floor((Date.now() - syncAt) / 1000) : 0;
        const rem = Math.max(0, baseRem - elapsed);
        if (rem <= 0) {
          el.textContent = '✅ Sẵn sàng thu hoạch!';
          el.style.color = 'var(--green)';
        } else {
          el.textContent = fmtRemainSec(rem);
        }
      });
    }
  }, 1000);
}

const farmEsc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmtDragonTitle = (d, isHtml) => {
  const rawId = d?.species_id ?? d?.speciesId ?? d?.id ?? '';
  const idNum = typeof rawId === 'number' ? rawId : parseInt(String(rawId).replace(/[^\\d]/g, ''), 10);
  const sid = idNum ? String(idNum).padStart(3, '0') : String(rawId || '000').padStart(3, '0');
  const sp = idNum ? BY_ID[idNum] : null;
  const speciesName = (sp && sp.name) || d?.species_name || d?.name || d?.name_vi || ('Rồng #' + sid);
  const rawNick = d?.nickname || d?.name_display || d?.name_vi || d?.dragon_name || '';
  const nick = (rawNick && String(rawNick).trim() && String(rawNick).trim() !== String(speciesName).trim()) ? String(rawNick).trim() : '';
  if (isHtml) {
    return '#' + farmEsc(sid) + ' ' + farmEsc(speciesName) + (nick ? ' <span style="color:var(--gold-light)">(' + farmEsc(nick) + ')</span>' : '');
  }
  return '#' + sid + ' ' + speciesName + (nick ? ' (' + nick + ')' : '');
};

window.uiHarvestFarm = async function() {
  const msgEl = document.getElementById('farm-action-msg');
  if (typeof window.harvestFarm !== 'function') return;
  if (msgEl) msgEl.innerHTML = '<span style="color:var(--muted)">⏳ Đang thu hoạch vườn cây...</span>';
  const res = await window.harvestFarm();
  const msg2 = document.getElementById('farm-action-msg');
  if (msg2) {
    msg2.innerHTML = res.ok
      ? '<span style="color:var(--green)">✅ ' + farmEsc(res.message) + '</span>'
      : '<span style="color:var(--red)">❌ ' + farmEsc(res.error) + '</span>';
  }
};

window.uiPlantFarm = async function(slotIndex, forceGarden) {
  const msgEl = document.getElementById('farm-action-msg');
  if (typeof window.plantFarm !== 'function') return;
  const cropSel = document.getElementById('farm-crop-sel');
  const gardenSel = document.getElementById('farm-garden-sel');
  const cropType = cropSel ? cropSel.value : 'berry_15m';
  const garden = forceGarden || (gardenSel ? gardenSel.value : 'normal');
  if (msgEl) msgEl.innerHTML = '<span style="color:var(--muted)">⏳ Đang gieo hạt...</span>';
  const res = await window.plantFarm(cropType, slotIndex, garden);
  const msg2 = document.getElementById('farm-action-msg');
  if (msg2) {
    msg2.innerHTML = res.ok
      ? '<span style="color:var(--green)">✅ ' + farmEsc(res.message) + '</span>'
      : '<span style="color:var(--red)">❌ ' + farmEsc(res.error) + '</span>';
  }
};

window.uiPlantFarmBtn = function(btn) {
  const s = btn.getAttribute('data-slot');
  const g = btn.getAttribute('data-garden') || 'normal';
  window.uiPlantFarm(s ? parseInt(s, 10) : null, g);
};

window.uiCollectIslandGold = async function(btn) {
  if (typeof window.collectIslandGold !== 'function') return;
  const orig = btn.textContent;
  btn.disabled = true; btn.textContent = '⏳ Đang thu...';
  const msgEl = document.getElementById('island-action-msg');
  try {
    const res = await window.collectIslandGold();
    if (msgEl) {
      msgEl.innerHTML = res.ok
        ? '<span style="color:var(--green)">✅ ' + farmEsc(res.message || 'Đã thu vàng!') + '</span>'
        : '<span style="color:var(--red)">⚠️ ' + farmEsc(res.error || 'Lỗi thu vàng') + '</span>';
    }
  } finally {
    btn.disabled = false; btn.textContent = orig;
  }
};

window.renderIslandTab = function() {
  const body = document.getElementById('island-body');
  if (!body) return;
  const df = window.__PORTAL_DRAGONS_FULL__;
  if (!df || !Array.isArray(df.dragons)) {
    const isUserscript = typeof window.collectIslandGold === 'function' || !!document.getElementById('btn-live-sync');
    if (isUserscript) {
      const errNote = window.__PORTAL_DRAGONS_FULL_ERR__
        ? '<div style="color:var(--red);margin-bottom:8px">⚠️ ' + farmEsc(window.__PORTAL_DRAGONS_FULL_ERR__) + '</div>'
        : '';
      body.innerHTML = '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:18px;text-align:center;color:var(--muted)">'
        + errNote
        + '⏳ Chưa có dữ liệu Đảo Rồng từ Portal. '
        + '<button onclick="document.getElementById(&quot;btn-live-sync&quot;)?.click()" style="margin-left:8px;background:#1a5a3e;color:#fff;border:1px solid #2a8a5e;border-radius:6px;padding:5px 12px;cursor:pointer;font-size:12px;font-weight:700">🔄 Đồng bộ ngay</button>'
        + '</div>';
    } else {
      body.innerHTML = '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:18px;text-align:center;color:var(--muted)">'
        + '🏝️ Tab <b>Đảo Rồng</b> chỉ hoạt động khi mở trực tiếp trên <b>Web Portal</b> qua Userscript.'
        + '</div>';
    }
    return;
  }

  const player = df.player || window.__PORTAL_PLAYER__ || {};
  const maxIslands = Number(player.max_islands || 1);
  const islandState = (typeof window.getIslandAutoState === 'function' ? window.getIslandAutoState() : null) || {};
  const cfg = islandState.cfg || {};
  const curInterval = Number(cfg.intervalSec || 180);
  const canAuto = typeof window.updateIslandAutoCfg === 'function';

  const islandDragons = df.dragons.filter(d => d && (d.habitat_info != null || d.habitat_id != null || d.on_island));
  const totalGoldPerMin = islandDragons.reduce((s, d) => s + Number(d.gold_per_min || 0), 0);

  // Group by island_slot -> habitat_id
  const islandMap = new Map();
  islandDragons.forEach(d => {
    const hi = d.habitat_info || {};
    const islSlot = Number(hi.island_slot || 1);
    const habId = Number(hi.habitat_id || d.habitat_id || 0);
    if (!islandMap.has(islSlot)) islandMap.set(islSlot, new Map());
    const habMap = islandMap.get(islSlot);
    if (!habMap.has(habId)) {
      habMap.set(habId, {
        habitat_id: habId,
        grid_slot: hi.grid_slot ?? '?',
        element_emoji: hi.element_emoji || '🏝️',
        element_name: hi.element_name || hi.element || 'Habitat',
        level: hi.level || 1,
        dragons: [],
      });
    }
    habMap.get(habId).dragons.push(d);
  });

  const sortedIslands = Array.from(islandMap.entries()).sort((a, b) => a[0] - b[0]);
  const ivPresets = [
    [30, '30 giây'],
    [60, '1 phút'],
    [180, '3 phút'],
    [300, '5 phút'],
    [600, '10 phút'],
    [900, '15 phút'],
    [1800, '30 phút'],
    [3600, '1 giờ'],
    [7200, '2 giờ'],
    [14400, '4 giờ'],
  ];
  const hasPreset = ivPresets.some(([sec]) => sec === curInterval);
  const ivOpts = ivPresets.map(([sec, lbl]) => '<option value="' + sec + '"' + (curInterval === sec ? ' selected' : '') + '>' + lbl + '</option>').join('')
    + (!hasPreset ? '<option value="' + curInterval + '" selected>Tùy chỉnh (' + curInterval + 's)</option>' : '');

  const nextStr = (islandState.enabled && islandState.nextAt > Date.now())
    ? ' • Lần tới: <b>' + Math.max(1, Math.ceil((islandState.nextAt - Date.now()) / 1000)) + 's</b>'
    : '';

  const controlsHtml =
    '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:12px 14px;display:flex;flex-direction:column;gap:8px">'
    + '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px">'
      + '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">'
        + '<span style="font-size:15px;font-weight:700;color:var(--gold-light)">🏝️ Đảo Rồng</span>'
        + '<span class="pbar-pill">🏝️ Đảo: <b>' + sortedIslands.length + '/' + maxIslands + '</b></span>'
        + '<span class="pbar-pill">🐉 Trên đảo: <b>' + islandDragons.length + '</b></span>'
        + '<span class="pbar-pill" style="border-color:rgba(251,191,36,.45);color:#fcd34d">🪙 Sản lượng: <b>' + totalGoldPerMin.toLocaleString() + '/phút</b> (~' + (totalGoldPerMin * 60).toLocaleString() + '/giờ)</span>'
      + '</div>'
      + '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">'
        + '<button type="button" onclick="uiCollectIslandGold(this)" style="background:rgba(245,158,11,.22);color:#fcd34d;border:1px solid rgba(251,191,36,.55);border-radius:6px;padding:5px 12px;cursor:pointer;font-size:12px;font-weight:700">🪙 Thu Vàng Ngay</button>'
        + (typeof window.setDragonHabitat === 'function'
            ? '<button type="button" onclick="uiPreviewIslandOptimize()" style="background:rgba(16,185,129,.2);color:#6ee7b7;border:1px solid rgba(52,211,153,.55);border-radius:6px;padding:5px 12px;cursor:pointer;font-size:12px;font-weight:700">✨ Tối Ưu Đảo</button>'
            : '')
        + (canAuto
            ? '<label style="display:inline-flex;align-items:center;gap:6px;background:var(--inset);border:1px solid ' + (islandState.enabled ? 'rgba(52,211,153,.6)' : 'var(--border)') + ';border-radius:6px;padding:4px 10px;cursor:pointer;font-size:12px;font-weight:700;color:' + (islandState.enabled ? '#6ee7b7' : 'var(--text)') + '">'
              + '<input type="checkbox" ' + (islandState.enabled ? 'checked' : '') + ' onchange="window.updateIslandAutoCfg({enabled:this.checked})"> 🤖 Auto Thu Vàng'
              + '</label>'
              + '<select onchange="window.updateIslandAutoCfg({intervalSec:parseInt(this.value,10)})" style="background:var(--inset);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:4px 8px;font-size:12px" title="Chu kỳ tự động thu vàng">'
              + ivOpts
              + '</select>'
              + '<label style="display:inline-flex;align-items:center;gap:4px;font-size:11.5px;color:var(--muted)" title="Nhập số giây tùy chỉnh (tối thiểu 15s)">'
                + '<input type="number" min="15" max="86400" step="15" value="' + curInterval + '" onchange="window.updateIslandAutoCfg({intervalSec:Math.max(15,parseInt(this.value,10)||180)})" style="width:62px;background:var(--inset);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:4px 6px;font-size:11.5px">'
                + '<span>giây</span>'
              + '</label>'
            : '')
      + '</div>'
    + '</div>'
    + '<div id="island-action-msg" style="font-size:11.5px;color:var(--muted)">'
      + (islandState.lastMsg ? farmEsc(islandState.lastMsg) : 'Mẹo: Bật Auto Thu Vàng để tự động thu vàng định kỳ trên toàn bộ các đảo.')
      + nextStr
    + '</div>'
    + '</div>';

  const islandsHtml = sortedIslands.length
    ? sortedIslands.map(([islSlot, habMap]) => {
        const habs = Array.from(habMap.values()).sort((a, b) => Number(a.grid_slot) - Number(b.grid_slot));
        const islGpm = habs.reduce((s, h) => s + h.dragons.reduce((ds, d) => ds + Number(d.gold_per_min || 0), 0), 0);
        const islDragCount = habs.reduce((s, h) => s + h.dragons.length, 0);
        const habCards = habs.map(h => {
          const hGpm = h.dragons.reduce((s, d) => s + Number(d.gold_per_min || 0), 0);
          const dragRows = h.dragons.map(d => {
            const st = String(d.status || 'IDLE').toUpperCase();
            const stColor = st === 'IDLE' ? '#6ee7b7' : (st === 'BREEDING' ? '#f472b6' : '#fcd34d');
            const stText = st === 'IDLE' ? 'Rảnh' : (st === 'BREEDING' ? 'Đang lai' : (st === 'EXPEDITION' ? 'Thám hiểm' : st));
            return '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 6px;background:var(--panel);border:1px solid var(--border-subtle);border-radius:6px;font-size:11.5px">'
              + '<div style="display:flex;align-items:center;gap:6px;min-width:0">'
                + (d.sprite ? '<img src="' + farmEsc(d.sprite) + '" style="width:24px;height:24px;border-radius:5px;object-fit:cover">' : '')
                + '<span style="font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="' + farmEsc(fmtDragonTitle(d, false)) + '">' + fmtDragonTitle(d, true) + '</span>'
                + '<span style="color:var(--muted);font-size:10.5px">Lv.' + Number(d.effective_level || d.level || 1) + '</span>'
              + '</div>'
              + '<div style="display:flex;align-items:center;gap:6px;flex-shrink:0">'
                + '<span style="color:#fcd34d;font-weight:700">🪙 ' + Number(d.gold_per_min || 0) + '/p</span>'
                + '<span style="color:' + stColor + ';font-size:10.5px">' + farmEsc(stText) + '</span>'
              + '</div>'
            + '</div>';
          }).join('');
          return '<div style="background:var(--inset);border:1px solid var(--border-subtle);border-radius:8px;padding:8px 10px;display:flex;flex-direction:column;gap:6px">'
            + '<div style="display:flex;align-items:center;justify-content:space-between;font-size:12px">'
              + '<span><b>' + farmEsc(h.element_emoji + ' ' + h.element_name) + '</b> <span style="color:var(--muted)">(Ô #' + farmEsc(String(h.grid_slot)) + ' • Lv.' + h.level + ')</span></span>'
              + '<span style="color:#fcd34d;font-weight:700">🪙 ' + hGpm + '/p</span>'
            + '</div>'
            + '<div style="display:flex;flex-direction:column;gap:4px">' + dragRows + '</div>'
          + '</div>';
        }).join('');
        return '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:12px 14px;display:flex;flex-direction:column;gap:10px">'
          + '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">'
            + '<span style="font-size:13.5px;font-weight:700;color:var(--text)">🏝️ Đảo #' + islSlot + ' <span style="color:var(--muted);font-weight:500;font-size:12px">(' + habs.length + ' habitat • ' + islDragCount + ' rồng)</span></span>'
            + '<span style="font-size:12px;color:#fcd34d;font-weight:700">🪙 ' + islGpm.toLocaleString() + '/phút</span>'
          + '</div>'
          + '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px">' + habCards + '</div>'
        + '</div>';
      }).join('')
    : '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:18px;text-align:center;color:var(--muted)">Chưa có rồng nào được đặt trên đảo.</div>';

  let optPanelHtml = '';
  if (window._islandOptOpen && typeof window.computeIslandOptimizePlan === 'function') {
    const plan = window.computeIslandOptimizePlan(df, window.__PORTAL_WORLD__);
    window._islandOptPlan = plan;
    const gain = plan.optGpm - plan.curGpm;
    const stepRows = plan.steps.length
      ? plan.steps.map((st, idx) => {
          const isOut = st.habitat_id == null;
          const badge = isOut
            ? '<span style="color:#fca5a5;font-weight:700">📦 Cất về kho</span>'
            : '<span style="color:#6ee7b7;font-weight:700">🏝️ Đảo ' + st.island_slot + ' • Ô #' + st.grid_slot + ' (' + farmEsc(st.element_emoji || '') + ' ' + farmEsc(st.element_name || st.element || '') + ')</span>';
          return '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 8px;background:var(--inset);border:1px solid var(--border-subtle);border-radius:6px;font-size:11.5px">'
            + '<span><b style="color:var(--muted)">#' + (idx + 1) + '</b> ' + fmtDragonTitle(st.dragon, true) + ' <span style="color:#fcd34d">(🪙 ' + Number(st.dragon.gold_per_min || 0) + '/p)</span></span>'
            + badge
            + '</div>';
        }).join('')
      : '<div style="color:#6ee7b7;font-size:12px;padding:4px 0">✅ Đảo Rồng của bạn đã tối ưu sản lượng vàng tối đa hiện tại!</div>';
    optPanelHtml = '<div id="island-optimize-panel" style="background:var(--panel);border:1px solid rgba(52,211,153,.5);border-radius:10px;padding:12px 14px;display:flex;flex-direction:column;gap:8px">'
      + '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">'
        + '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">'
          + '<b style="font-size:13.5px;color:#6ee7b7">✨ Kế Hoạch Tối Ưu Vàng Trên Đảo</b>'
          + '<span class="pbar-pill" style="font-size:11px">Hiện tại: <b>' + plan.curGpm.toLocaleString() + '</b> 🪙/p</span>'
          + '<span class="pbar-pill" style="font-size:11px;border-color:rgba(52,211,153,.5);color:#6ee7b7">Tối ưu: <b>' + plan.optGpm.toLocaleString() + '</b> 🪙/p (' + (gain >= 0 ? '+' : '') + gain.toLocaleString() + '/p • ' + (gain >= 0 ? '+' : '') + (gain * 60).toLocaleString() + '/giờ)</span>'
        + '</div>'
        + '<div style="display:flex;align-items:center;gap:6px">'
          + (plan.steps.length ? '<button type="button" onclick="uiApplyIslandOptimize(this)" style="background:#1a5a3e;color:#fff;border:1px solid #34d399;border-radius:6px;padding:5px 12px;cursor:pointer;font-size:12px;font-weight:700">🚀 Áp dụng (' + plan.steps.length + ' lệnh)</button>' : '')
          + '<button type="button" onclick="uiCloseIslandOptimize()" style="background:var(--inset);color:var(--muted);border:1px solid var(--border);border-radius:6px;padding:5px 10px;cursor:pointer;font-size:12px">✕ Đóng</button>'
        + '</div>'
      + '</div>'
      + '<div style="display:flex;flex-direction:column;gap:4px;max-height:240px;overflow-y:auto">' + stepRows + '</div>'
      + '</div>';
  }

  body.innerHTML = controlsHtml + optPanelHtml + islandsHtml;
};

window.computeIslandOptimizePlan = function(df, wd) {
  const dragons = (df?.dragons || []).slice();
  const habMap = new Map();
  const upsertHab = (raw, fromDragon) => {
    if (!raw) return;
    const hid = Number(raw.habitat_id ?? raw.id ?? 0);
    if (!hid) return;
    const cur = habMap.get(hid) || {
      habitat_id: hid,
      island_slot: Number(raw.island_slot || 1),
      grid_slot: Number(raw.grid_slot || 0),
      element: String(raw.element || '').toUpperCase(),
      element_emoji: raw.element_emoji || '',
      element_name: raw.element_name || raw.element || '',
      level: Number(raw.level || 1),
      capacity: 0,
      curCount: 0,
    };
    const cap = Number(raw.capacity ?? raw.max_dragons ?? raw.max_slots ?? raw.slots ?? 0);
    if (cap > cur.capacity) cur.capacity = cap;
    if (raw.island_slot) cur.island_slot = Number(raw.island_slot);
    if (raw.grid_slot != null) cur.grid_slot = Number(raw.grid_slot);
    if (raw.element) cur.element = String(raw.element).toUpperCase();
    if (raw.element_emoji) cur.element_emoji = raw.element_emoji;
    if (raw.element_name) cur.element_name = raw.element_name;
    if (raw.level) cur.level = Math.max(cur.level, Number(raw.level));
    if (fromDragon) cur.curCount++;
    habMap.set(hid, cur);
  };
  if (Array.isArray(wd?.habitats)) wd.habitats.forEach(h => upsertHab(h, false));
  if (Array.isArray(wd?.islands)) {
    wd.islands.forEach(isl => {
      if (Array.isArray(isl?.habitats)) {
        isl.habitats.forEach(h => upsertHab(Object.assign({ island_slot: isl.slot ?? isl.island_slot }, h), false));
      }
    });
  }
  dragons.forEach(d => {
    if (d && (d.habitat_info || d.habitat_id != null)) {
      upsertHab(Object.assign({ habitat_id: d.habitat_id }, d.habitat_info || {}), true);
    }
  });
  const habitats = Array.from(habMap.values()).filter(h => h.element);
  habitats.forEach(h => {
    if (!h.capacity) {
      h.capacity = Math.max(h.curCount, h.level >= 3 ? 4 : (h.level === 2 ? 3 : 2));
    }
  });

  const curGpm = dragons.reduce((s, d) => s + ((d.habitat_id != null || d.habitat_info != null) ? Number(d.gold_per_min || 0) : 0), 0);
  if (!habitats.length) return { curGpm, optGpm: curGpm, steps: [] };

  const habById = new Map();
  habitats.forEach(h => habById.set(h.habitat_id, h));
  const habSlots = new Map();
  habitats.forEach(h => habSlots.set(h.habitat_id, []));
  const assignedHab = new Map();

  const sortedDragons = dragons.slice().sort((a, b) =>
    (Number(b.gold_per_min || 0) - Number(a.gold_per_min || 0))
    || (Number(b.power || 0) - Number(a.power || 0))
  );
  const compatCountByHab = new Map();
  habitats.forEach(h => {
    compatCountByHab.set(h.habitat_id, sortedDragons.filter(d => (d.elements || []).map(e => String(e).toUpperCase()).includes(h.element)).length);
  });

  const getCompatHabs = (d) => {
    const els = (d.elements || []).map(e => String(e).toUpperCase());
    return habitats.filter(h => els.includes(h.element));
  };

  const tryAugment = (dragon, maxDepth) => {
    const queue = [{ d: dragon, path: [] }];
    const visitedHabs = new Set();
    while (queue.length) {
      const cur = queue.shift();
      if (cur.path.length >= maxDepth) continue;
      const cHabs = getCompatHabs(cur.d).sort((a, b) => {
        const aCur = a.habitat_id === Number(cur.d.habitat_id || 0) ? 0 : 1;
        const bCur = b.habitat_id === Number(cur.d.habitat_id || 0) ? 0 : 1;
        return aCur - bCur || ((compatCountByHab.get(a.habitat_id) || 0) - (compatCountByHab.get(b.habitat_id) || 0));
      });
      for (let i = 0; i < cHabs.length; i++) {
        const h = cHabs[i];
        const arr = habSlots.get(h.habitat_id);
        if (arr.length < h.capacity) {
          const fullPath = cur.path.concat([{ d: cur.d, toHab: h.habitat_id }]);
          fullPath.forEach(step => {
            const oldH = assignedHab.get(step.d.dragon_uid);
            if (oldH != null) {
              const oldArr = habSlots.get(oldH);
              const idx = oldArr.findIndex(x => x.dragon_uid === step.d.dragon_uid);
              if (idx >= 0) oldArr.splice(idx, 1);
            }
            habSlots.get(step.toHab).push(step.d);
            assignedHab.set(step.d.dragon_uid, step.toHab);
          });
          return true;
        }
        if (!visitedHabs.has(h.habitat_id)) {
          visitedHabs.add(h.habitat_id);
          arr.forEach(occ => {
            queue.push({ d: occ, path: cur.path.concat([{ d: cur.d, toHab: h.habitat_id }]) });
          });
        }
      }
    }
    return false;
  };

  sortedDragons.forEach(d => {
    if (Number(d.gold_per_min || 0) <= 0) return;
    if (!getCompatHabs(d).length) return;
    tryAugment(d, 3);
  });

  let optGpm = 0;
  assignedHab.forEach((hid, uid) => {
    const dr = dragons.find(x => x.dragon_uid === uid);
    if (dr) optGpm += Number(dr.gold_per_min || 0);
  });

  // Build minimal ordered steps without exceeding habitat capacity mid-transfer
  const simCount = new Map();
  habitats.forEach(h => simCount.set(h.habitat_id, 0));
  const curHabOf = new Map();
  dragons.forEach(d => {
    const ch = d.habitat_id != null ? Number(d.habitat_id) : (d.habitat_info?.habitat_id != null ? Number(d.habitat_info.habitat_id) : null);
    curHabOf.set(d.dragon_uid, ch);
    if (ch != null && simCount.has(ch)) simCount.set(ch, simCount.get(ch) + 1);
  });

  const steps = [];
  const pendingMoves = [];
  dragons.forEach(d => {
    const ch = curHabOf.get(d.dragon_uid) ?? null;
    const th = assignedHab.get(d.dragon_uid) ?? null;
    if (ch === th) return;
    if (ch != null && th == null) {
      steps.push({ dragon_uid: d.dragon_uid, habitat_id: null, dragon: d });
      if (simCount.has(ch)) simCount.set(ch, Math.max(0, simCount.get(ch) - 1));
      curHabOf.set(d.dragon_uid, null);
    } else if (th != null) {
      pendingMoves.push({ d, th });
    }
  });

  let guard = 0;
  while (pendingMoves.length && guard++ < 500) {
    let idx = pendingMoves.findIndex(m => {
      const h = habById.get(m.th);
      return h && (simCount.get(m.th) || 0) < h.capacity;
    });
    if (idx < 0) {
      // Break cycle: temporarily park first pending dragon that is currently on an island into storage
      const cycIdx = pendingMoves.findIndex(m => curHabOf.get(m.d.dragon_uid) != null);
      if (cycIdx < 0) break;
      const cyc = pendingMoves[cycIdx];
      const oldH = curHabOf.get(cyc.d.dragon_uid);
      steps.push({ dragon_uid: cyc.d.dragon_uid, habitat_id: null, dragon: cyc.d });
      if (oldH != null && simCount.has(oldH)) simCount.set(oldH, Math.max(0, simCount.get(oldH) - 1));
      curHabOf.set(cyc.d.dragon_uid, null);
      continue;
    }
    const mv = pendingMoves.splice(idx, 1)[0];
    const oldH = curHabOf.get(mv.d.dragon_uid);
    const hMeta = habById.get(mv.th);
    steps.push({
      dragon_uid: mv.d.dragon_uid,
      habitat_id: mv.th,
      island_slot: hMeta?.island_slot || 1,
      grid_slot: hMeta?.grid_slot ?? '?',
      element: hMeta?.element || '',
      element_emoji: hMeta?.element_emoji || '',
      element_name: hMeta?.element_name || '',
      dragon: mv.d,
    });
    if (oldH != null && simCount.has(oldH)) simCount.set(oldH, Math.max(0, simCount.get(oldH) - 1));
    simCount.set(mv.th, (simCount.get(mv.th) || 0) + 1);
    curHabOf.set(mv.d.dragon_uid, mv.th);
  }

  return { curGpm, optGpm, steps };
};

window.uiPreviewIslandOptimize = function() {
  window._islandOptOpen = true;
  renderIslandTab();
};

window.uiCloseIslandOptimize = function() {
  window._islandOptOpen = false;
  renderIslandTab();
};

window.uiApplyIslandOptimize = async function(btn) {
  const plan = window._islandOptPlan;
  if (!plan || !plan.steps.length || typeof window.applyIslandOptimizePlan !== 'function') return;
  const msgEl = document.getElementById('island-action-msg');
  const orig = btn.textContent;
  btn.disabled = true;
  try {
    const res = await window.applyIslandOptimizePlan(plan.steps, (cur, total, st) => {
      btn.textContent = '⏳ ' + cur + '/' + total;
      if (msgEl) msgEl.innerHTML = '<span style="color:var(--muted)">⏳ Đang xếp ' + cur + '/' + total + ': ' + fmtDragonTitle(st.dragon, true) + '...</span>';
    });
    window._islandOptOpen = false;
    renderIslandTab();
    const msg2 = document.getElementById('island-action-msg');
    if (msg2) {
      msg2.innerHTML = res.ok
        ? '<span style="color:var(--green)">✅ Đã tối ưu xong ' + res.done + ' bước!</span>'
        : '<span style="color:#fcd34d">⚠️ Hoàn thành ' + res.done + ' bước, lỗi ' + res.errors.length + ': ' + farmEsc(res.errors[0] || '') + '</span>';
    }
  } finally {
    btn.disabled = false;
    btn.textContent = orig;
  }
};

window.renderFarmTab = function() {
  const body = document.getElementById('farm-body');
  if (!body) return;
  const wd = window.__PORTAL_WORLD__;
  if (!wd || !Array.isArray(wd.farms)) {
    const isUserscript = typeof window.plantFarm === 'function' || !!document.getElementById('btn-live-sync');
    if (isUserscript) {
      const errNote = window.__PORTAL_WORLD_ERR__
        ? '<div style="color:var(--red);margin-bottom:8px">⚠️ ' + farmEsc(window.__PORTAL_WORLD_ERR__) + '</div>'
        : '';
      body.innerHTML = '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:18px;text-align:center;color:var(--muted)">'
        + errNote
        + '⏳ Chưa có dữ liệu Vườn Cây từ Portal. '
        + '<button onclick="document.getElementById(&quot;btn-live-sync&quot;)?.click()" style="margin-left:8px;background:#1a5a3e;color:#fff;border:1px solid #2a8a5e;border-radius:6px;padding:5px 12px;cursor:pointer;font-size:12px;font-weight:700">🔄 Đồng bộ ngay</button>'
        + '</div>';
    } else {
      body.innerHTML = '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:18px;text-align:center;color:var(--muted)">'
        + '🌱 Tab <b>Vườn Cây</b> chỉ hoạt động khi mở trực tiếp trên <b>Web Portal</b> qua Userscript.'
        + '</div>';
    }
    return;
  }

  const syncAt = wd.syncedAt || Date.now();
  const elapsed = Math.floor((Date.now() - syncAt) / 1000);
  const farms = wd.farms || [];
  const crops = wd.crops || [];
  const vip = wd.vip_farm || {};
  const farmAutoState = (typeof window.getFarmAutoState === 'function' ? window.getFarmAutoState() : null) || {};
  const autoCfg = farmAutoState.cfg || {};
  const curCrop = document.getElementById('farm-crop-sel')?.value || autoCfg.cropType || (crops[0]?.key || 'berry_15m');
  const curGarden = document.getElementById('farm-garden-sel')?.value || autoCfg.garden || 'all';

  let readyCnt = 0, growCnt = 0, emptyCnt = 0;
  farms.forEach(f => {
    const rem = f.state === 'GROWING' ? Math.max(0, (f.remaining_sec || 0) - elapsed) : 0;
    if (f.state === 'EMPTY') emptyCnt++;
    else if (f.state === 'READY' || (f.state === 'GROWING' && rem <= 0)) readyCnt++;
    else growCnt++;
  });

  const cropOpts = crops.map(c => {
    const sel = c.key === curCrop ? ' selected' : '';
    const label = farmEsc(c.name_vi || c.key) + ' (' + Number(c.cost_gold || 0).toLocaleString('en-US') + ' 🪙 → +' + Number(c.yield_food || 0).toLocaleString('en-US') + ' 🍖 • ' + fmtRemainSec(c.duration_sec || 0) + ')';
    return '<option value="' + farmEsc(c.key) + '"' + sel + '>' + label + '</option>';
  }).join('');

  const vipBadge = vip.unlocked
    ? '<span style="background:rgba(255,215,64,.14);border:1px solid var(--gold);color:var(--gold);padding:2px 8px;border-radius:12px;font-size:11px;font-weight:700">🌟 Vườn VIP (+' + (vip.speed_bonus_pct || 0) + '% tốc độ)</span>'
    : '<span style="background:var(--inset);border:1px solid var(--border);color:var(--muted);padding:2px 8px;border-radius:12px;font-size:11px">🔒 Vườn VIP chưa mở (' + (vip.cost_gems || 0) + ' 💎)</span>';

  const cardsHtml = farms.map(f => {
    const isVip = f.garden === 'vip';
    const rem = f.state === 'GROWING' ? Math.max(0, (f.remaining_sec || 0) - elapsed) : 0;
    const isReady = f.state === 'READY' || (f.state === 'GROWING' && rem <= 0);
    const gardenTag = isVip
      ? '<span style="color:var(--gold);font-size:11px;font-weight:700">🌟 VIP #' + (f.local_index || f.slot_index) + (f.speed_bonus_pct ? ' (+' + f.speed_bonus_pct + '%)' : '') + '</span>'
      : '<span style="color:var(--muted);font-size:11px;font-weight:700">🌿 Ô #' + (f.local_index || f.slot_index) + '</span>';

    let bodyHtml = '';
    if (f.state === 'EMPTY') {
      bodyHtml = '<div style="color:var(--muted);font-size:12px;margin:6px 0">🟫 Ô đất trống</div>'
        + '<button data-slot="' + Number(f.slot_index) + '" data-garden="' + (isVip ? 'vip' : 'normal') + '" onclick="uiPlantFarmBtn(this)" style="width:100%;background:#1a5a3e;color:#fff;border:1px solid #2a8a5e;border-radius:6px;padding:6px 10px;cursor:pointer;font-size:12px;font-weight:700">🌱 Gieo ô này</button>';
    } else if (isReady) {
      bodyHtml = '<div style="font-size:13px;font-weight:700;color:var(--green);margin:4px 0">🌾 ' + farmEsc(f.crop_name || f.crop_type) + '</div>'
        + '<div style="font-size:12px;color:var(--gold);margin-bottom:8px">+' + Number(f.yield_food || 0).toLocaleString('en-US') + ' 🍖 • <span style="color:var(--green);font-weight:700">✅ Sẵn sàng thu hoạch!</span></div>'
        + '<button onclick="uiHarvestFarm()" style="width:100%;background:linear-gradient(135deg,#2e7d32,#43a047);color:#fff;border:1px solid #66bb6a;border-radius:6px;padding:6px 10px;cursor:pointer;font-size:12px;font-weight:700">🌾 Thu hoạch</button>';
    } else {
      bodyHtml = '<div style="font-size:13px;font-weight:700;color:var(--text);margin:4px 0">🌱 ' + farmEsc(f.crop_name || f.crop_type) + '</div>'
        + '<div style="font-size:12px;color:var(--muted)">Sản lượng: <b style="color:var(--gold)">+' + Number(f.yield_food || 0).toLocaleString('en-US') + ' 🍖</b></div>'
        + '<div style="font-size:12px;margin-top:4px">⏳ Còn: <b data-farm-rem="' + Number(f.remaining_sec || 0) + '" data-farm-sync="' + syncAt + '" style="color:var(--accent)">' + fmtRemainSec(rem) + '</b></div>';
    }

    const borderCol = isReady ? 'var(--green)' : (isVip ? 'rgba(255,215,64,.4)' : 'var(--border)');
    return '<div style="background:var(--inset);border:1px solid ' + borderCol + ';border-radius:9px;padding:11px 12px;display:flex;flex-direction:column;justify-content:space-between">'
      + '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px">' + gardenTag + '<span style="font-size:10px;color:var(--muted)">Slot #' + Number(f.slot_index) + '</span></div>'
      + bodyHtml
      + '</div>';
  }).join('');

  const autoChecked = autoCfg.enabled ? ' checked' : '';
  const harvestStyle = readyCnt > 0
    ? 'background:linear-gradient(135deg,#2e7d32,#43a047);color:#fff;border:1px solid #66bb6a'
    : 'background:var(--inset);color:var(--text);border:1px solid var(--border)';

  body.innerHTML = '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:14px 16px;display:flex;flex-direction:column;gap:12px">'
    + '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">'
    +   '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">'
    +     '<b style="font-size:15px;color:var(--gold)">🌱 Vườn Cây &amp; Nông Trại</b>'
    +     '<span style="background:rgba(102,187,106,.15);border:1px solid var(--green);color:var(--green);padding:2px 8px;border-radius:12px;font-size:11px;font-weight:700">🌾 Chín: ' + readyCnt + '</span>'
    +     '<span style="background:rgba(79,195,247,.12);border:1px solid var(--accent);color:var(--accent);padding:2px 8px;border-radius:12px;font-size:11px">⏳ Đang trồng: ' + growCnt + '</span>'
    +     '<span style="background:var(--inset);border:1px solid var(--border);color:var(--muted);padding:2px 8px;border-radius:12px;font-size:11px">🟫 Trống: ' + emptyCnt + '</span>'
    +     vipBadge
    +   '</div>'
    +   '<label style="display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer;background:var(--inset);border:1px solid var(--border);padding:5px 10px;border-radius:7px">'
    +     '<input type="checkbox"' + autoChecked + ' onchange="window.updateFarmAutoCfg && window.updateFarmAutoCfg({enabled:this.checked,cropType:document.getElementById(&quot;farm-crop-sel&quot;).value,garden:document.getElementById(&quot;farm-garden-sel&quot;).value})"> 🤖 Auto Vườn Cây'
    +   '</label>'
    + '</div>'
    + '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">'
    +   '<select id="farm-crop-sel" onchange="window.updateFarmAutoCfg && window.updateFarmAutoCfg({cropType:this.value})" style="flex:1;min-width:240px;background:var(--inset);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:7px 10px;font-size:12px">' + cropOpts + '</select>'
    +   '<select id="farm-garden-sel" onchange="window.updateFarmAutoCfg && window.updateFarmAutoCfg({garden:this.value})" style="background:var(--inset);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:7px 10px;font-size:12px">'
    +     '<option value="all"' + (curGarden === 'all' ? ' selected' : '') + '>🌍 Cả 2 vườn (Thường + VIP)</option>'
    +     '<option value="normal"' + (curGarden === 'normal' ? ' selected' : '') + '>🌿 Chỉ Vườn Thường</option>'
    +     '<option value="vip"' + (curGarden === 'vip' ? ' selected' : '') + (vip.unlocked ? '' : ' disabled') + '>🌟 Chỉ Vườn VIP' + (vip.unlocked ? '' : ' (Khóa)') + '</option>'
    +   '</select>'
    +   '<button onclick="uiPlantFarm(null)" style="background:#1a5a3e;color:#fff;border:1px solid #2a8a5e;border-radius:6px;padding:7px 14px;cursor:pointer;font-size:12px;font-weight:700">🌱 Gieo tất cả ô trống</button>'
    +   '<button onclick="uiHarvestFarm()" style="' + harvestStyle + ';border-radius:6px;padding:7px 14px;cursor:pointer;font-size:12px;font-weight:700">🌾 Thu hoạch tất cả</button>'
    + '</div>'
    + '<div id="farm-action-msg" style="font-size:12px;min-height:16px">' + (farmAutoState.lastMsg ? '<span style="color:var(--muted)">' + farmEsc(farmAutoState.lastMsg) + '</span>' : '') + '</div>'
    + '</div>'
    + '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px">' + cardsHtml + '</div>';
};

window.uiRecallSingle = async function(btn) {
  if (typeof window.recallSingleDragon !== 'function') return;
  const uid = btn.getAttribute('data-uid');
  if (!uid) return;
  const orig = btn.textContent;
  btn.disabled = true;
  btn.textContent = '⏳...';
  try {
    const res = await window.recallSingleDragon(uid);
    const msgEl = document.getElementById('storage-action-msg');
    if (msgEl) {
      msgEl.innerHTML = res && res.ok
        ? '<span style="color:var(--green)">✅ ' + farmEsc(res.message) + '</span>'
        : '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Lỗi phân rã') + '</span>';
    }
  } finally {
    btn.disabled = false;
    btn.textContent = orig;
  }
};

window.uiStorageSwapSkill = async function(btn) {
  const uid = btn.getAttribute('data-uid');
  const slot = parseInt(btn.getAttribute('data-slot') || '0', 10);
  const sel = btn.parentElement?.querySelector('.st-skill-sel');
  const newId = sel ? sel.value : '';
  if (typeof window.swapDragonSkill !== 'function') {
    const msgEl = document.getElementById('storage-action-msg');
    if (msgEl) msgEl.innerHTML = '<span style="color:var(--red)">❌ Thiếu hàm swapDragonSkill (hãy cập nhật Userscript).</span>';
    return;
  }
  if (!uid || !newId) {
    const msgEl = document.getElementById('storage-action-msg');
    if (msgEl) msgEl.innerHTML = '<span style="color:var(--red)">❌ Thiếu uid hoặc skill_id để đổi.</span>';
    return;
  }
  const orig = btn.textContent;
  btn.disabled = true;
  btn.textContent = '⏳';
  try {
    const res = await window.swapDragonSkill(uid, slot, newId);
    const msgEl = document.getElementById('storage-action-msg');
    if (msgEl) {
      msgEl.innerHTML = res && res.ok
        ? '<span style="color:var(--green)">✅ ' + farmEsc(res.message) + '</span>'
        : '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Lỗi đổi skill') + '</span>';
    }
  } finally {
    btn.disabled = false;
    btn.textContent = orig;
  }
};

window.uiFeedDragon = async function(btn) {
  if (typeof window.feedDragon !== 'function') return;
  const uid = btn.getAttribute('data-uid');
  const lvs = parseInt(btn.getAttribute('data-levels') || '1', 10) || 1;
  if (!uid) return;
  const orig = btn.textContent;
  btn.disabled = true;
  btn.textContent = '⏳';
  try {
    const res = await window.feedDragon(uid, lvs);
    const msgEl = document.getElementById('storage-action-msg');
    if (msgEl) {
      msgEl.innerHTML = res && res.ok
        ? '<span style="color:var(--green)">✅ ' + farmEsc(res.message) + '</span>'
        : '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Lỗi cho ăn') + '</span>';
    }
  } finally {
    btn.disabled = false;
    btn.textContent = orig;
  }
};

window._lastResonanceMsgHtml = '';
window.uiFeedResonanceDragon = async function(btn) {
  if (typeof window.feedDragon !== 'function') return;
  const uid = btn.getAttribute('data-uid');
  const lvs = parseInt(btn.getAttribute('data-levels') || '1', 10) || 1;
  const dName = btn.getAttribute('data-name') || '';
  if (!uid) return;
  const orig = btn.innerHTML;
  btn.disabled = true;
  btn.textContent = '⏳';
  try {
    const res = await window.feedDragon(uid, lvs);
    window._lastResonanceMsgHtml = res && res.ok
      ? '<span style="color:var(--green)">✅ ' + farmEsc((dName ? dName + ': ' : '') + (res.message || ('Đã nâng +' + lvs + ' Lv!'))) + '</span>'
      : '<span style="color:var(--red)">❌ ' + farmEsc((dName ? dName + ': ' : '') + (res?.error || 'Lỗi nâng cấp Lv')) + '</span>';
    const msgEl = document.getElementById('resonance-action-msg');
    if (msgEl) msgEl.innerHTML = window._lastResonanceMsgHtml;
  } finally {
    btn.disabled = false;
    btn.innerHTML = orig;
  }
};

window.uiRefreshResonance = async function(btn) {
  if (typeof window.refreshResonance !== 'function') {
    document.getElementById('btn-live-sync')?.click();
    return;
  }
  const orig = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Đang tải...'; }
  try {
    await window.refreshResonance();
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = orig; }
  }
};

window.uiAssignResonanceSlot = async function(btn) {
  if (typeof window.assignResonanceSlot !== 'function') return;
  const slotIdx = parseInt(btn.getAttribute('data-slot') || '0', 10);
  const sel = btn.parentElement?.querySelector('.res-assign-sel');
  const uid = sel ? sel.value : '';
  const msgEl = document.getElementById('resonance-action-msg');
  if (!slotIdx || !uid) {
    if (msgEl) msgEl.innerHTML = '<span style="color:var(--red)">❌ Vui lòng chọn rồng để đặt vào ô!</span>';
    return;
  }
  const orig = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '⏳';
  try {
    const res = await window.assignResonanceSlot(slotIdx, uid);
    const html = res && res.ok
      ? '<span style="color:var(--green)">✅ ' + farmEsc(String(res.message || '').replace(/\\*\\*/g, '')) + '</span>'
      : '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Lỗi đặt rồng cộng hưởng') + '</span>';
    window._lastResonanceMsgHtml = html;
    const newMsgEl = document.getElementById('resonance-action-msg');
    if (newMsgEl) newMsgEl.innerHTML = html;
  } finally {
    if (document.body.contains(btn)) { btn.disabled = false; btn.innerHTML = orig; }
  }
};

function fmtCompactFood(n) {
  const v = Number(n || 0);
  if (v >= 1000000) return (v / 1000000).toFixed(v >= 10000000 ? 1 : 2).replace(/\\.0+$/, '') + 'M';
  if (v >= 10000) return (v / 1000).toFixed(v >= 100000 ? 0 : 1).replace(/\\.0$/, '') + 'k';
  return v.toLocaleString('en-US');
}

window.renderResonanceTab = function() {
  const body = document.getElementById('resonance-body');
  const rs = window.__PORTAL_RESONANCE__;
  const badgeEl = document.getElementById('res-sub-badge');
  if (badgeEl) {
    badgeEl.textContent = (rs && rs.crystal_level != null) ? ('(Lv.' + Number(rs.crystal_level) + ')') : '';
  }
  if (!body) return;

  if (!rs || !Array.isArray(rs.anchors)) {
    const isUserscript = typeof window.feedDragon === 'function' || !!document.getElementById('btn-live-sync');
    if (isUserscript) {
      const errNote = window.__PORTAL_RESONANCE_ERR__
        ? '<div style="color:var(--red);margin-bottom:8px">⚠️ ' + farmEsc(window.__PORTAL_RESONANCE_ERR__) + '</div>'
        : '';
      body.innerHTML = '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:18px;text-align:center;color:var(--muted)">'
        + errNote
        + '⏳ Chưa có dữ liệu <b>Đài Cộng Hưởng</b> từ Portal. '
        + '<button onclick="uiRefreshResonance(this)" style="margin-left:8px;background:#1a5a3e;color:#fff;border:1px solid #2a8a5e;border-radius:6px;padding:5px 12px;cursor:pointer;font-size:12px;font-weight:700">🔄 Tải ngay</button>'
        + '</div>';
    } else {
      body.innerHTML = '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:18px;text-align:center;color:var(--muted)">'
        + '🔮 <b>Đài Cộng Hưởng</b> chỉ hoạt động khi mở trực tiếp trên <b>Web Portal</b> qua Userscript.'
        + '</div>';
    }
    return;
  }

  const df = window.__PORTAL_DRAGONS_FULL__;
  const fullByUid = {};
  (df?.dragons || []).forEach(d => {
    if (d && d.dragon_uid) fullByUid[d.dragon_uid] = d;
  });
  const foodBalance = Number(df?.player?.food ?? window.__PORTAL_PLAYER__?.food ?? 0);
  const crystalLv = Number(rs.crystal_level || 1);
  const anchorCount = Number(rs.anchor_count || 9);
  const anchors = rs.anchors || [];
  const slots = rs.slots || [];
  const usedSlots = slots.filter(s => s && s.dragon).length;
  const unlockedSlots = Number(rs.unlocked_slots || slots.length || 0);
  const maxSlots = Number(rs.max_slots || 12);
  const syncAt = rs.syncedAt || Date.now();

  const bottleneckAnchors = anchors.filter(a => Number(a.own_level || 1) <= crystalLv && Number(a.own_level || 1) < Number(a.level_cap || 50));
  let nextCrystalFood = 0;
  let allCostsKnown = bottleneckAnchors.length > 0;
  bottleneckAnchors.forEach(a => {
    const fc = fullByUid[a.dragon_uid]?.feed_costs;
    if (fc && Number(fc.plus_1 || 0) > 0) nextCrystalFood += Number(fc.plus_1);
    else allCostsKnown = false;
  });

  const bottleneckHtml = bottleneckAnchors.length
    ? '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:8px 11px;border-radius:8px;background:rgba(229,184,92,0.10);border:1px solid rgba(246,213,142,0.34);font-size:12px">'
      + '<span>⚡ Đang có <b style="color:var(--gold-light)">' + bottleneckAnchors.length + '/' + anchors.length + ' trụ cột</b> giữ mốc <b>Lv.' + crystalLv + '</b> — nâng hết lên <b>Lv.' + (crystalLv + 1) + '</b> để tăng Cấp Pha Lê!</span>'
      + (allCostsKnown
          ? '<span style="font-weight:700;color:' + (foodBalance >= nextCrystalFood ? 'var(--green)' : '#fbbf24') + '" title="Tổng thịt cần để đẩy Pha Lê lên Lv.' + (crystalLv + 1) + '">🍖 Cần: ' + nextCrystalFood.toLocaleString('en-US') + ' / ' + foodBalance.toLocaleString('en-US') + '</span>'
          : '')
      + '</div>'
    : '<div style="padding:7px 11px;border-radius:8px;background:rgba(52,211,153,0.09);border:1px solid rgba(52,211,153,0.3);font-size:12px;color:#6ee7b7">✅ Các rồng giữ mốc Lv.' + crystalLv + ' đã đạt giới hạn cấp (Level Cap) — cần nâng sao để tăng giới hạn cấp.</div>';

  const canFeedGlobal = typeof window.feedDragon === 'function';
  const anchorCardsHtml = anchors.map((a, idx) => {
    const fd = fullByUid[a.dragon_uid] || null;
    const fc = fd?.feed_costs || {};
    const ownLv = Number(a.own_level || 1);
    const capLv = Number(a.level_cap || 40);
    const atCap = ownLv >= capLv;
    const isBottleneck = ownLv <= crystalLv && !atCap;
    const rarColor = a.rarity_color || '#f6d58e';
    const sprite = a.sprite ? (a.sprite.startsWith('http') ? a.sprite : 'https://daoverse.duckdns.org' + a.sprite) : '';
    const stars = Number(a.stars || 0);
    const starTxt = stars > 0 ? (' <span style="color:#fbbf24">' + '★'.repeat(stars) + '</span>') : '';
    const shinyTxt = a.is_shiny ? ' <span title="Shiny">✨</span>' : '';
    const elemsHtml = (a.elements || []).map(el => '<span title="' + farmEsc(el.name_vi || el.code) + '" style="font-size:12px">' + (el.emoji || el.code) + '</span>').join(' ');
    const pct = capLv > 0 ? Math.min(100, Math.round((ownLv / capLv) * 100)) : 0;
    const remCap = Math.max(0, capLv - ownLv);

    let feedBtnsHtml = '';
    if (atCap) {
      feedBtnsHtml = '<div style="margin-top:6px;padding:4px 8px;border-radius:6px;background:rgba(52,211,153,0.10);border:1px solid rgba(52,211,153,0.3);color:#6ee7b7;font-size:11px;font-weight:700;text-align:center">✅ Đạt giới hạn Lv.' + capLv + '</div>';
    } else if (canFeedGlobal) {
      const p1 = Number(fc.plus_1 || 0);
      const p5 = Number(fc.plus_5 || 0);
      const p5Lv = Number(fc.plus_5_levels || Math.min(5, remCap));
      const mLv = Number(fc.milestone_lv || 0);
      const mLvs = Number(fc.milestone_levels || 0);
      const mCost = Number(fc.milestone_cost || 0);
      const hasKnownCosts = p1 > 0;

      const btnStyle = (afford, accent) => {
        const op = afford ? '1' : '0.52';
        if (accent === 'green') {
          return 'flex:1.25;background:rgba(16,185,129,.16);color:#6ee7b7;border:1px solid rgba(52,211,153,.45);border-radius:6px;padding:4px 6px;cursor:pointer;font-size:11px;font-weight:700;white-space:nowrap;opacity:' + op;
        }
        if (accent === 'gold') {
          return 'flex:1.15;background:rgba(229,184,92,.18);color:#fef0c7;border:1px solid rgba(246,213,142,.5);border-radius:6px;padding:4px 6px;cursor:pointer;font-size:11px;font-weight:700;white-space:nowrap;opacity:' + op;
        }
        return 'flex:1;background:rgba(56,189,248,.14);color:#7dd3fc;border:1px solid rgba(56,189,248,.4);border-radius:6px;padding:4px 6px;cursor:pointer;font-size:11px;font-weight:700;white-space:nowrap;opacity:' + op;
      };

      if (hasKnownCosts) {
        const aff1 = foodBalance <= 0 || foodBalance >= p1;
        const b1 = '<button type="button" data-uid="' + farmEsc(a.dragon_uid) + '" data-name="' + farmEsc(a.name_vi) + '" data-levels="1" onclick="uiFeedResonanceDragon(this)" title="Nâng +1 Lv (' + p1.toLocaleString('en-US') + ' 🍖)" style="' + btnStyle(aff1, isBottleneck ? 'gold' : 'blue') + '">🍖 +1 <span style="opacity:.85;font-weight:600">(' + fmtCompactFood(p1) + ')</span></button>';
        const aff5 = foodBalance <= 0 || foodBalance >= p5;
        const b5 = p5 > 0
          ? '<button type="button" data-uid="' + farmEsc(a.dragon_uid) + '" data-name="' + farmEsc(a.name_vi) + '" data-levels="' + p5Lv + '" onclick="uiFeedResonanceDragon(this)" title="Nâng +' + p5Lv + ' Lv (' + p5.toLocaleString('en-US') + ' 🍖)" style="' + btnStyle(aff5, 'blue') + '">+' + p5Lv + ' <span style="opacity:.85;font-weight:600">(' + fmtCompactFood(p5) + ')</span></button>'
          : '';
        const affM = foodBalance <= 0 || foodBalance >= mCost;
        const bm = (mLv > ownLv && mLvs > 1 && mCost > 0 && mLvs !== p5Lv)
          ? '<button type="button" data-uid="' + farmEsc(a.dragon_uid) + '" data-name="' + farmEsc(a.name_vi) + '" data-levels="' + mLvs + '" onclick="uiFeedResonanceDragon(this)" title="Lên thẳng Lv.' + mLv + ' (' + mCost.toLocaleString('en-US') + ' 🍖)" style="' + btnStyle(affM, 'green') + '">⬆️ Lv.' + mLv + '</button>'
          : '';
        feedBtnsHtml = '<div style="display:flex;gap:4px;margin-top:6px;flex-wrap:wrap">' + b1 + b5 + bm + '</div>';
      } else {
        const b1 = '<button type="button" data-uid="' + farmEsc(a.dragon_uid) + '" data-name="' + farmEsc(a.name_vi) + '" data-levels="1" onclick="uiFeedResonanceDragon(this)" title="Cho ăn +1 Lv" style="' + btnStyle(true, isBottleneck ? 'gold' : 'blue') + '">🍖 +1 Lv</button>';
        const b5 = remCap >= 2
          ? '<button type="button" data-uid="' + farmEsc(a.dragon_uid) + '" data-name="' + farmEsc(a.name_vi) + '" data-levels="' + Math.min(5, remCap) + '" onclick="uiFeedResonanceDragon(this)" title="Cho ăn +' + Math.min(5, remCap) + ' Lv" style="' + btnStyle(true, 'blue') + '">+' + Math.min(5, remCap) + ' Lv</button>'
          : '';
        feedBtnsHtml = '<div style="display:flex;gap:4px;margin-top:6px">' + b1 + b5 + '</div>';
      }
    }

    const rankBadgeBg = idx < 3
      ? 'background:rgba(246,213,142,0.2);color:#fef0c7;border:1px solid rgba(246,213,142,0.55)'
      : 'background:rgba(255,255,255,0.06);color:var(--muted);border:1px solid var(--border-subtle)';
    const cardBorder = isBottleneck
      ? 'border:1.5px solid rgba(246,213,142,0.68);box-shadow:0 0 16px rgba(229,184,92,0.14)'
      : 'border:1px solid var(--border)';

    return '<div style="background:var(--panel2);' + cardBorder + ';border-radius:11px;padding:10px 11px;display:flex;flex-direction:column;gap:6px">'
      + '<div style="display:flex;align-items:center;gap:9px">'
      +   (sprite ? '<img src="' + farmEsc(sprite) + '" style="width:46px;height:46px;object-fit:contain;border-radius:9px;background:var(--inset);border:1.5px solid ' + farmEsc(rarColor) + ';flex-shrink:0">' : '')
      +   '<div style="flex:1;min-width:0">'
      +     '<div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap">'
      +       '<span style="font-size:10px;font-weight:800;padding:1px 5px;border-radius:5px;' + rankBadgeBg + '">#' + (idx + 1) + '</span>'
      +       '<span style="font-size:10px;font-weight:800;padding:1px 5px;border-radius:5px;background:rgba(255,255,255,0.06);border:1px solid ' + farmEsc(rarColor) + ';color:' + farmEsc(rarColor) + '">' + farmEsc(a.rarity || '?') + '</span>'
      +       '<b style="font-size:12.5px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:170px" title="' + farmEsc(fmtDragonTitle(a, false)) + '">' + fmtDragonTitle(a, true) + '</b>'
      +       starTxt + shinyTxt
      +     '</div>'
      +     '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:3px;font-size:11px">'
      +       '<span style="color:var(--muted)">' + elemsHtml + '</span>'
      +       (isBottleneck ? '<span style="font-size:10px;font-weight:700;padding:1px 6px;border-radius:999px;background:rgba(246,213,142,0.16);color:#f6d58e;border:1px solid rgba(246,213,142,0.45)">⚡ Giữ mốc</span>' : '')
      +     '</div>'
      +   '</div>'
      + '</div>'
      + '<div style="display:flex;flex-direction:column;gap:3px">'
      +   '<div style="display:flex;align-items:center;justify-content:space-between;font-size:11.5px">'
      +     '<span style="color:var(--muted)">Cấp độ: <b style="color:' + (isBottleneck ? '#f6d58e' : '#f6f2eb') + '">Lv.' + ownLv + '</b> / ' + capLv + '</span>'
      +     (fd && fd.power ? '<span style="font-size:10.5px;color:var(--muted)">⚔️ ' + Number(fd.power).toLocaleString('en-US') + '</span>' : '<span style="font-size:10.5px;color:var(--muted)">' + pct + '%</span>')
      +   '</div>'
      +   '<div style="height:4px;border-radius:999px;background:var(--inset);overflow:hidden">'
      +     '<div style="width:' + pct + '%;height:100%;background:' + (atCap ? 'linear-gradient(90deg,#34d399,#10b981)' : (isBottleneck ? 'linear-gradient(90deg,#e5b85c,#fef0c7)' : 'linear-gradient(90deg,#38bdf8,#a78bfa)')) + '"></div>'
      +   '</div>'
      + '</div>'
      + feedBtnsHtml
      + '</div>';
  }).join('');

  const anchorUids = new Set(anchors.map(a => a.dragon_uid).filter(Boolean));
  const slottedUids = new Set(slots.filter(s => s?.dragon?.dragon_uid).map(s => s.dragon.dragon_uid));
  const rarRank = { H: 7, M: 6, L: 5, E: 4, VR: 3, R: 2, C: 1 };
  const resAssignCands = (df?.dragons || []).filter(d =>
    d && d.dragon_uid && !anchorUids.has(d.dragon_uid) && !slottedUids.has(d.dragon_uid)
  ).sort((a, b) => {
    const aUnder = Number(a.own_level ?? a.level ?? 1) < crystalLv ? 1 : 0;
    const bUnder = Number(b.own_level ?? b.level ?? 1) < crystalLv ? 1 : 0;
    if (aUnder !== bUnder) return bUnder - aUnder;
    return (rarRank[b.rarity] || 0) - (rarRank[a.rarity] || 0) || (Number(b.power || 0) - Number(a.power || 0));
  });

  const slotCardsHtml = slots.map(sl => {
    const dr = sl?.dragon;
    const slotTag = sl?.is_free_slot
      ? '<span style="font-size:10px;padding:1px 6px;border-radius:999px;background:rgba(52,211,153,0.12);color:#6ee7b7;border:1px solid rgba(52,211,153,0.35)">Miễn phí</span>'
      : '<span style="font-size:10px;padding:1px 6px;border-radius:999px;background:rgba(167,139,250,0.12);color:#c4b5fd;border:1px solid rgba(167,139,250,0.35)">Đã mở</span>';
    if (!dr) {
      const elapsed = Math.floor((Date.now() - syncAt) / 1000);
      const rem = Math.max(0, Number(sl?.cooldown_left_sec || 0) - elapsed);
      const assignOpts = resAssignCands.map(d =>
        '<option value="' + farmEsc(d.dragon_uid) + '">[' + farmEsc(d.rarity || '?') + '] #' + farmEsc(d.species_id) + ' ' + farmEsc(d.name_display || d.name_vi) + ' (Lv.' + Number(d.own_level ?? d.level ?? 1) + ' • ' + Number(d.stars || 0) + '★)</option>'
      ).join('');
      return '<div style="background:var(--inset);border:1px dashed var(--border);border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:6px;justify-content:center">'
        + '<div style="display:flex;align-items:center;justify-content:space-between"><b style="font-size:12px;color:var(--muted)">Ô #' + Number(sl?.slot_index || 0) + '</b>' + slotTag + '</div>'
        + '<div style="font-size:11.5px;color:' + (rem > 0 ? '#fbbf24' : 'var(--muted)') + ';text-align:center;padding:4px 0">'
        +   (rem > 0 ? ('⏳ Đang hồi: <b>' + fmtRemainSec(rem) + '</b>') : '🟢 Ô trống — sẵn sàng đặt rồng')
        + '</div>'
        + (rem <= 0 && typeof window.assignResonanceSlot === 'function' && resAssignCands.length
            ? '<div style="display:flex;gap:5px;align-items:center">'
              + '<select class="res-assign-sel" style="flex:1;min-width:0;background:var(--panel);color:var(--text);border:1px solid var(--border);border-radius:5px;padding:4px 6px;font-size:11px">' + assignOpts + '</select>'
              + '<button type="button" data-slot="' + Number(sl?.slot_index || 0) + '" onclick="uiAssignResonanceSlot(this)" style="background:rgba(56,189,248,.2);color:#7dd3fc;border:1px solid rgba(56,189,248,.55);border-radius:5px;padding:4px 9px;cursor:pointer;font-size:11px;font-weight:700;white-space:nowrap">✨ Đặt</button>'
              + '</div>'
            : '')
        + '</div>';
    }
    const rarColor = dr.rarity_color || '#f6d58e';
    const sprite = dr.sprite ? (dr.sprite.startsWith('http') ? dr.sprite : 'https://daoverse.duckdns.org' + dr.sprite) : '';
    const stars = Number(dr.stars || 0);
    const starTxt = stars > 0 ? (' <span style="color:#fbbf24">' + '★'.repeat(stars) + '</span>') : '';
    const shinyTxt = dr.is_shiny ? ' ✨' : '';
    const elemsHtml = (dr.elements || []).map(el => '<span title="' + farmEsc(el.name_vi || el.code) + '">' + (el.emoji || el.code) + '</span>').join(' ');
    const ownLv = Number(dr.own_level || 1);
    const effLv = Number(dr.effective_level || crystalLv);
    return '<div style="background:var(--panel2);border:1px solid rgba(56,189,248,0.34);border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:6px">'
      + '<div style="display:flex;align-items:center;justify-content:space-between">'
      +   '<b style="font-size:11.5px;color:#7dd3fc">🔮 Ô #' + Number(sl.slot_index || 0) + '</b>'
      +   slotTag
      + '</div>'
      + '<div style="display:flex;align-items:center;gap:8px">'
      +   (sprite ? '<img src="' + farmEsc(sprite) + '" style="width:42px;height:42px;object-fit:contain;border-radius:8px;background:var(--inset);border:1.5px solid ' + farmEsc(rarColor) + ';flex-shrink:0">' : '')
      +   '<div style="flex:1;min-width:0">'
      +     '<div style="font-size:12px;font-weight:700;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="' + farmEsc(fmtDragonTitle(dr, false)) + '">'
      +       '<span style="color:' + farmEsc(rarColor) + '">[' + farmEsc(dr.rarity || '?') + ']</span> ' + fmtDragonTitle(dr, true) + starTxt + shinyTxt
      +     '</div>'
      +     '<div style="font-size:11px;color:var(--muted);margin-top:2px">' + elemsHtml + '</div>'
      +     '<div style="font-size:11.5px;margin-top:3px">Lv.' + ownLv + ' → <b style="color:#6ee7b7">⚡ Lv.' + effLv + '</b> <span style="font-size:10.5px;color:var(--muted)">(Cap ' + Number(dr.level_cap || 40) + ')</span></div>'
      +   '</div>'
      + '</div>'
      + '</div>';
  }).join('');

  body.innerHTML = '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:14px 16px;display:flex;flex-direction:column;gap:10px">'
    + '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">'
    +   '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">'
    +     '<b style="font-size:15px;color:var(--gold)">🔮 Đài Cộng Hưởng</b>'
    +     '<span class="pbar-pill" style="font-size:11.5px;border-color:rgba(246,213,142,0.5)">💎 Pha Lê: <b style="color:var(--gold-light)">Lv.' + crystalLv + '</b></span>'
    +     '<span class="pbar-pill" style="font-size:11px">🏛️ Trụ cột: <b>' + anchors.length + '/' + anchorCount + '</b></span>'
    +     '<span class="pbar-pill" style="font-size:11px">✨ Ô Cộng Hưởng: <b>' + usedSlots + '/' + unlockedSlots + '</b> (tối đa ' + maxSlots + ')</span>'
    +     '<span class="pbar-pill" style="font-size:11px">🍖 Food: <b style="color:#7dd3fc">' + foodBalance.toLocaleString('en-US') + '</b></span>'
    +   '</div>'
    +   '<button type="button" onclick="uiRefreshResonance(this)" style="background:rgba(246,213,142,0.14);color:var(--gold-light);border:1px solid rgba(246,213,142,0.45);border-radius:8px;padding:5px 11px;cursor:pointer;font-size:12px;font-weight:700">🔄 Làm mới</button>'
    + '</div>'
    + bottleneckHtml
    + '<div id="resonance-action-msg" style="font-size:12px;min-height:16px">' + (window._lastResonanceMsgHtml || '') + '</div>'
    + '</div>'
    + '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:14px 16px;display:flex;flex-direction:column;gap:10px">'
    +   '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px">'
    +     '<b style="font-size:13.5px;color:var(--gold-light)">🏛️ Top ' + anchorCount + ' Rồng Trụ Cột (Nâng cấp Lv trực tiếp)</b>'
    +     '<span style="font-size:11px;color:var(--muted)">Cấp Pha Lê = Lv thấp nhất trong Top ' + anchorCount + ' rồng này</span>'
    +   '</div>'
    +   '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(275px,1fr));gap:10px">' + anchorCardsHtml + '</div>'
    + '</div>'
    + '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:14px 16px;display:flex;flex-direction:column;gap:10px">'
    +   '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px">'
    +     '<b style="font-size:13.5px;color:#7dd3fc">✨ Ô Cộng Hưởng (' + usedSlots + '/' + unlockedSlots + ' ô đã mở)</b>'
    +     '<span style="font-size:11px;color:var(--muted)">'
    +       (rs.can_unlock_more ? ('Mở thêm ô: <b>' + Number(rs.next_slot_gem_cost || 0) + ' 💎</b> • ') : '')
    +       'Hồi ô khi gỡ: <b>' + Number(rs.cooldown_hours || 6) + 'h</b>'
    +     '</span>'
    +   '</div>'
    +   '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px">' + slotCardsHtml + '</div>'
    + '</div>';
};

window.uiEmpowerDragon = async function(btn) {
  if (typeof window.empowerDragon !== 'function') return;
  const uid = btn.getAttribute('data-uid');
  if (!uid) return;
  const orig = btn.textContent;
  btn.disabled = true;
  btn.textContent = '⏳ Đang nâng...';
  try {
    const res = await window.empowerDragon(uid);
    const msgEl = document.getElementById('storage-action-msg');
    if (msgEl) {
      msgEl.innerHTML = res && res.ok
        ? '<span style="color:var(--green)">' + farmEsc(res.message) + '</span>'
        : '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Lỗi nâng sao') + '</span>';
    }
  } finally {
    btn.disabled = false;
    btn.textContent = orig;
  }
};

function getJokerAndHappyInfo(df) {
  const rarList = ['C', 'R', 'VR', 'E', 'L', 'M', 'H'];
  const rarColors = { C: '#90A4AE', R: '#66BB6A', VR: '#29B6F6', E: '#AB47BC', L: '#FFA726', M: '#EC407A', H: '#FFD700' };
  const rawJoker = window.__PORTAL_JOKER_ORBS__ ?? df?.joker_orbs ?? df?.player?.joker_orbs;
  const jokerMap = {};
  if (rawJoker && typeof rawJoker === 'object' && !Array.isArray(rawJoker)) {
    rarList.forEach(r => {
      if (rawJoker[r] != null) jokerMap[r] = Number(rawJoker[r]) || 0;
    });
  }
  (df?.dragons || []).forEach(d => {
    const r = String(d?.rarity || '').toUpperCase();
    const jp = d?.empower_info?.joker_pool;
    if (r && jp != null && jokerMap[r] == null) jokerMap[r] = Number(jp) || 0;
  });
  const isHappy = !!(df?.happy_hour ?? window.__PORTAL_HAPPY_HOUR__);
  const pills = rarList
    .filter(r => jokerMap[r] != null && jokerMap[r] > 0)
    .map(r => '<span style="background:rgba(167,139,250,.12);border:1px solid rgba(167,139,250,.35);border-radius:5px;padding:1px 6px;font-size:11px"><b style="color:' + rarColors[r] + '">' + r + '</b>: <b>' + jokerMap[r].toLocaleString('en-US') + '</b></span>')
    .join('');
  const happyHtml = isHappy
    ? '<span style="background:rgba(16,185,129,.14);border:1px solid rgba(52,211,153,.45);color:#6ee7b7;border-radius:6px;padding:2px 8px;font-size:11px;font-weight:700" title="Thứ 7 &amp; Chủ Nhật (giờ VN): được dùng tối đa tới 99 Mảnh Vạn Năng cùng bậc cho /nangsao &amp; /trieuhoi (chỉ cần ≥ 1 mảnh thật)">🎉 Happy Hour Cuối Tuần: Tối đa 99 🃏/lần (cần ≥ 1 mảnh thật)</span>'
    : '<span style="background:rgba(255,255,255,.04);border:1px solid var(--border-subtle);color:var(--muted);border-radius:6px;padding:2px 8px;font-size:11px" title="Ngày thường (T2–T6): chỉ dùng tối đa 20% Mảnh Vạn Năng cùng bậc">🃏 Ngày thường: Tối đa 20% 🃏 cùng bậc</span>';
  const html = '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;font-size:11.5px;padding:6px 10px;background:var(--inset);border:1px solid var(--border-subtle);border-radius:8px">'
    + '<span style="color:#c4b5fd;font-weight:700">🃏 Mảnh Vạn Năng:</span>'
    + (pills || '<span style="color:var(--muted)">0</span>')
    + '<span style="margin-left:auto">' + happyHtml + '</span>'
    + '</div>';
  return { jokerMap, isHappy, html };
}

window.renderStorageTab = function() {
  const body = document.getElementById('storage-body');
  if (!body) return;
  const df = window.__PORTAL_DRAGONS_FULL__;
  if (!df || !Array.isArray(df.dragons)) {
    const isUserscript = typeof window.recallSingleDragon === 'function' || !!document.getElementById('btn-live-sync');
    if (isUserscript) {
      const errNote = window.__PORTAL_DRAGONS_FULL_ERR__
        ? '<div style="color:var(--red);margin-bottom:8px">⚠️ ' + farmEsc(window.__PORTAL_DRAGONS_FULL_ERR__) + '</div>'
        : '';
      body.innerHTML = '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:18px;text-align:center;color:var(--muted)">'
        + errNote
        + '⏳ Chưa có dữ liệu Kho Rồng từ Portal. '
        + '<button onclick="document.getElementById(&quot;btn-live-sync&quot;)?.click()" style="margin-left:8px;background:#1a5a3e;color:#fff;border:1px solid #2a8a5e;border-radius:6px;padding:5px 12px;cursor:pointer;font-size:12px;font-weight:700">🔄 Đồng bộ ngay</button>'
        + '</div>';
    } else {
      body.innerHTML = '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:18px;text-align:center;color:var(--muted)">'
        + '🎒 Tab <b>Kho Rồng</b> chỉ hoạt động khi mở trực tiếp trên <b>Web Portal</b> qua Userscript.'
        + '</div>';
    }
    return;
  }

  const allDragons = df.dragons || [];
  const pInfo = df.player || {};
  const isOnIsland = d => Boolean(d && (d.on_island || d.habitat_id != null || d.habitat_info != null));
  const inStorageCnt = allDragons.filter(d => !isOnIsland(d)).length;
  const onIslandCnt = allDragons.length - inStorageCnt;

  const stSearchEl = document.getElementById('st-search');
  const stLocEl = document.getElementById('st-loc');
  const stRarEl = document.getElementById('st-rarity');
  const stStatEl = document.getElementById('st-status');
  const stEmpEl = document.getElementById('st-emp-only');
  const stResEl = document.getElementById('st-res-only');
  const stAscEl = document.getElementById('st-asc-only');
  const savedSt = window.__DR_STORAGE_FILTER__ || {};
  const stKeepFocus = !!(stSearchEl && document.activeElement === stSearchEl);
  const stSelStart = stKeepFocus ? stSearchEl.selectionStart : null;
  const stSelEnd = stKeepFocus ? stSearchEl.selectionEnd : null;
  const rawQ = stSearchEl ? (stSearchEl.value || '') : (savedSt.q || '');
  const q = rawQ.trim().toLowerCase();
  const loc = stLocEl ? (stLocEl.value || 'all') : (savedSt.loc || 'all');
  const rar = stRarEl ? (stRarEl.value || '') : (savedSt.rar || '');
  const stFilter = stStatEl ? (stStatEl.value || '') : (savedSt.status || '');
  const empOnly = stEmpEl ? !!stEmpEl.checked : !!savedSt.empOnly;
  const resOnly = stResEl ? !!stResEl.checked : !!savedSt.resOnly;
  const ascOnly = stAscEl ? !!stAscEl.checked : !!savedSt.ascOnly;
  window.__DR_STORAGE_FILTER__ = { q: rawQ, loc, rar, status: stFilter, empOnly, resOnly, ascOnly };
  if (stSearchEl) scheduleSaveUiState();
  const resonantCnt = allDragons.filter(d => d.is_resonant).length;
  const ascReadyCnt = allDragons.filter(d => d.rank_progress?.ascension_ready).length;

  const trainingUid = df.active_training?.dragon_uid || '';
  const breedBusyUids = new Set();
  (window.__PORTAL_BREED_META__?.breeding_state?.breeding_slots || []).forEach(sl => {
    if (sl?.parent1_uid) breedBusyUids.add(sl.parent1_uid);
    if (sl?.parent2_uid) breedBusyUids.add(sl.parent2_uid);
  });
  const sqCache = window.__PORTAL_SQUADS_CACHE__ || {};
  const arenaUids = new Set();
  Object.values(sqCache.arena || {}).forEach(sq => Object.values(sq || {}).forEach(u => u && arenaUids.add(u)));
  const campUids = new Set();
  Object.values(sqCache.campaign || {}).forEach(sq => Object.values(sq || {}).forEach(u => u && campUids.add(u)));

  const getActivity = (d) => {
    const raw = String(d.status || 'IDLE').toUpperCase();
    const uid = d.dragon_uid;
    const isExp = raw === 'EXPEDITION' || raw === 'THAMHIEM' || !!d.on_expedition || !!d.in_expedition || !!d.expedition_id;
    const isTrain = raw === 'TRAINING' || (trainingUid && uid === trainingUid);
    const isBreed = raw === 'BREEDING' || !!d.is_breeding || (uid && breedBusyUids.has(uid));
    let key = 'OTHER', label = '⏳ ' + raw, color = 'var(--accent)';
    if (isExp) { key = 'EXPEDITION'; label = '🧭 Đang thám hiểm'; color = '#fbbf24'; }
    else if (isTrain) { key = 'TRAINING'; label = '🏋️ Đang luyện skill'; color = '#38bdf8'; }
    else if (isBreed) { key = 'BREEDING'; label = '💕 Đang lai'; color = '#f472b6'; }
    else if (raw === 'IDLE' || raw === 'STORAGE') { key = 'IDLE'; label = '🟢 Đang rảnh'; color = 'var(--green)'; }
    const tags = [];
    if (uid && arenaUids.has(uid)) tags.push('⚔️ Arena');
    if (uid && campUids.has(uid)) tags.push('🗺️ Ải');
    if (!tags.length && d.in_team) tags.push('⚔️ Trong đội');
    return { key, label, color, teamTags: tags };
  };

  const autoSt = typeof window.getAutoBreedState === 'function' ? window.getAutoBreedState() : null;
  const c = autoSt?.cfg || {};
  const rc = c.recall || { enabled: false, maxRarity: 'R', keepShiny: true, keepOnIsland: true };

  const filtered = allDragons.filter(d => {
    const onIsl = isOnIsland(d);
    if (loc === 'storage' && onIsl) return false;
    if (loc === 'island' && !onIsl) return false;
    if (rar && String(d.rarity || '').toUpperCase() !== rar) return false;
    if (stFilter && getActivity(d).key !== stFilter) return false;
    if (empOnly && !d.empower_info?.can_empower) return false;
    if (resOnly && !d.is_resonant) return false;
    if (ascOnly && !d.rank_progress?.ascension_ready) return false;
    if (q) {
      const txt = ('#' + (d.species_id || '') + ' ' + (d.name_display || '') + ' ' + (d.name_vi || '')).toLowerCase();
      if (!txt.includes(q)) return false;
    }
    return true;
  }).sort((a, b) =>
    (Number(String(a.species_id || '').replace(/\\D/g, '') || 0) - Number(String(b.species_id || '').replace(/\\D/g, '') || 0))
    || (Number(b.level || 1) - Number(a.level || 1))
    || (Number(b.power || 0) - Number(a.power || 0))
  );

  const renderDragonCard = (d) => {
    const onIsl = isOnIsland(d);
    const act = getActivity(d);
    const canRecall = act.key === 'IDLE' && !d.in_team && !d.is_breeding && !d.on_expedition && !d.in_expedition && d.can_recall !== false;
    const sprite = d.sprite ? (d.sprite.startsWith('http') ? d.sprite : 'https://daoverse.duckdns.org' + d.sprite) : '';
    const habEl = d.habitat_info?.element_emoji ? (d.habitat_info.element_emoji + ' ') : '';
    const locBadge = onIsl
      ? '<span style="color:#6ee7b7;font-size:10.5px">🏝️ Đảo ' + (d.habitat_info?.island_slot || '?') + (d.habitat_info?.grid_slot ? ' • Ô ' + d.habitat_info.grid_slot : '') + ' ' + habEl + '</span>'
      : '<span style="color:#fcd34d;font-size:10.5px">📦 Trong Kho</span>';
    const stBadge = '<span style="color:' + act.color + ';font-size:10.5px;font-weight:700">' + farmEsc(act.label) + '</span>';
    const teamLine = act.teamTags.length
      ? '<div style="font-size:10px;color:#c4b5fd">' + act.teamTags.map(t => '<span style="background:rgba(167,139,250,.14);border:1px solid rgba(167,139,250,.35);padding:1px 5px;border-radius:4px;margin-right:4px">' + t + '</span>').join('') + '</div>'
      : '';
    const recallBtn = canRecall
      ? '<button type="button" data-uid="' + farmEsc(d.dragon_uid) + '" onclick="uiRecallSingle(this)" style="margin-top:6px;width:100%;background:rgba(167,139,250,.15);color:#e9d5ff;border:1px solid rgba(167,139,250,.45);border-radius:6px;padding:4px 8px;cursor:pointer;font-size:11px;font-weight:700">🔮 Phân rã (+' + Number(d.recall_orbs || 0) + ' orb)</button>'
      : '<div style="margin-top:6px;font-size:10.5px;color:var(--muted);text-align:center">' + farmEsc(act.label) + '</div>';

    const ownLv = Number(d.own_level || d.level || 1);
    const curOrbs = Number(d.recall_orbs || (ownLv >= 30 ? 100 : (ownLv >= 20 ? 80 : (ownLv >= 10 ? 60 : 40))));
    let feedTipHtml = '';
    if (ownLv < 30) {
      const nextMile = ownLv < 10 ? 10 : (ownLv < 20 ? 20 : 30);
      const nextOrbs = nextMile === 10 ? 60 : (nextMile === 20 ? 80 : 100);
      const gainOrbs = Math.max(20, nextOrbs - curOrbs);
      const fc = d.feed_costs || {};
      const estStepFood = (lv) => {
        if (lv === 1) return 35;
        if (lv === 2) return 182;
        if (lv === 3) return 478;
        return Math.round(35 * Math.pow(lv, 2.38));
      };
      let mCost = (Number(fc.milestone_lv) === nextMile && Number(fc.milestone_cost) > 0) ? Number(fc.milestone_cost) : 0;
      let isExactCost = mCost > 0;
      if (mCost <= 0) {
        if (ownLv < 4 && nextMile === 10 && Number(fc.milestone_lv) === 4 && Number(fc.milestone_cost) > 0) {
          mCost = Number(fc.milestone_cost) + 20114;
          isExactCost = true;
        } else {
          for (let lv = ownLv; lv < nextMile; lv++) mCost += estStepFood(lv);
        }
      }
      if (mCost > 0) {
        const perOrb = Math.round(mCost / gainOrbs);
        const isGood = perOrb <= 2000;
        const prefix = isExactCost ? '' : '~';
        feedTipHtml = '<div style="font-size:10.5px;padding:3px 6px;border-radius:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:' + (isGood ? 'rgba(16,185,129,.1)' : 'rgba(255,255,255,.03)') + ';color:' + (isGood ? '#6ee7b7' : 'var(--muted)') + '" title="Lên Lv.' + nextMile + ' (+' + gainOrbs + ' orb): ' + prefix + mCost.toLocaleString() + ' 🍖 (~' + perOrb.toLocaleString() + ' 🍖/orb)">'
          + '💡 Lv.' + nextMile + ' (+' + gainOrbs + '): <b>' + prefix + mCost.toLocaleString() + '</b> 🍖 (~' + perOrb.toLocaleString() + '/orb)'
          + '</div>';
      }
    }

    const fc = d.feed_costs || {};
    const canFeed = typeof window.feedDragon === 'function' && Number(fc.plus_1 || 0) > 0;
    let feedBtnsHtml = '';
    if (canFeed) {
      const b1 = '<button type="button" data-uid="' + farmEsc(d.dragon_uid) + '" data-levels="1" onclick="uiFeedDragon(this)" title="Cho ăn +1 Lv (' + Number(fc.plus_1).toLocaleString() + ' 🍖)" style="flex:1;background:rgba(56,189,248,.14);color:#7dd3fc;border:1px solid rgba(56,189,248,.4);border-radius:5px;padding:3px 5px;cursor:pointer;font-size:10.5px;font-weight:700">🍖 +1</button>';
      const b5 = Number(fc.plus_5 || 0) > 0
        ? '<button type="button" data-uid="' + farmEsc(d.dragon_uid) + '" data-levels="' + (Number(fc.plus_5_levels) || 5) + '" onclick="uiFeedDragon(this)" title="Cho ăn +' + (Number(fc.plus_5_levels) || 5) + ' Lv (' + Number(fc.plus_5).toLocaleString() + ' 🍖)" style="flex:1;background:rgba(56,189,248,.14);color:#7dd3fc;border:1px solid rgba(56,189,248,.4);border-radius:5px;padding:3px 5px;cursor:pointer;font-size:10.5px;font-weight:700">+' + (Number(fc.plus_5_levels) || 5) + '</button>'
        : '';
      const bm = (Number(fc.milestone_lv || 0) > 0 && Number(fc.milestone_levels || 0) > 1 && Number(fc.milestone_cost || 0) > 0)
        ? '<button type="button" data-uid="' + farmEsc(d.dragon_uid) + '" data-levels="' + Number(fc.milestone_levels) + '" onclick="uiFeedDragon(this)" title="Lên thẳng Lv.' + Number(fc.milestone_lv) + ' (' + Number(fc.milestone_cost).toLocaleString() + ' 🍖)" style="flex:1.4;background:rgba(16,185,129,.15);color:#6ee7b7;border:1px solid rgba(52,211,153,.45);border-radius:5px;padding:3px 5px;cursor:pointer;font-size:10.5px;font-weight:700">⬆️ Lv.' + Number(fc.milestone_lv) + '</button>'
        : '';
      feedBtnsHtml = '<div style="display:flex;gap:4px;margin-top:4px">' + b1 + b5 + bm + '</div>';
    }

    let empowerHtml = '';
    const ei = d.empower_info;
    if (ei && ei.next_star && Number(ei.orb_cost || 0) > 0 && typeof window.empowerDragon === 'function') {
      const ownO = Number(ei.own_orbs || 0);
      const needO = Number(ei.orb_cost || 0);
      const jokO = Number(ei.usable_joker || 0);
      const gCost = Number(ei.gold_cost || 0);
      const canEmp = !!ei.can_empower;
      const empInfoTxt = '🔮 ' + ownO + '/' + needO + (jokO > 0 ? ' (+' + jokO + '🃏)' : '') + ' • 🪙 ' + gCost.toLocaleString('en-US');
      if (canEmp) {
        empowerHtml = '<button type="button" data-uid="' + farmEsc(d.dragon_uid) + '" onclick="uiEmpowerDragon(this)" title="' + farmEsc(empInfoTxt) + '" style="margin-top:4px;width:100%;background:rgba(251,191,36,.16);color:var(--gold-light);border:1px solid rgba(251,191,36,.5);border-radius:6px;padding:4px 8px;cursor:pointer;font-size:11px;font-weight:700">⭐ Nâng ' + Number(ei.next_star) + '★ (' + ownO + '/' + needO + ' orb • ' + gCost.toLocaleString('en-US') + '🪙)</button>';
      } else {
        empowerHtml = '<div style="margin-top:3px;font-size:10px;color:var(--muted);text-align:center" title="Chưa đủ điều kiện nâng ' + Number(ei.next_star) + '★">⭐ ' + Number(ei.next_star) + '★: ' + empInfoTxt + '</div>';
      }
    }

    const spId = parseInt(String(d.species_id || '').replace(/[^\\d]/g, ''), 10);
    const sp = BY_ID[spId];
    const effLv = Number(d.effective_level || d.level || 1);
    const unlocked = effLv >= 25 ? 4 : (effLv >= 10 ? 3 : 2);
    const isThisTraining = !!(df.active_training && df.active_training.dragon_uid === d.dragon_uid);

    const tp = d.tempering || {};
    const tpTotal = (Number(tp.hp_lv || 0) + Number(tp.atk_lv || 0) + Number(tp.spd_lv || 0) + Number(tp.crit_lv || 0));

    const rk = d.rank || {};
    const rp = d.rank_progress || {};
    const perksArr = Array.isArray(d.perks) ? d.perks : [];
    const rkColor = rk.color_primary || '#94a3b8';
    const perkFriendlyMap = {
      phoenix: '🔥 Phượng Hoàng', perk_phoenix: '🔥 Phượng Hoàng',
      damage: '⚔️ Công Phá', atk: '⚔️ Công Phá', perk_damage: '⚔️ Công Phá',
      health: '❤️ Sinh Mệnh', hp: '❤️ Sinh Mệnh', perk_health: '❤️ Sinh Mệnh',
      reaper: '💀 Tử Thần', perk_reaper: '💀 Tử Thần',
      breeding: '🥚 Lai Tạo', perk_breeding: '🥚 Lai Tạo',
    };
    const perksShortNames = perksArr.map(pk => {
      const isObj = pk && typeof pk === 'object';
      const rawKey = isObj ? String(pk.perk_type || pk.perk_key || pk.perk_id || pk.key || pk.type || pk.code || pk.id || '').trim() : String(pk || '').trim();
      const mapped = perkFriendlyMap[rawKey.toLowerCase()] || rawKey || 'Ngọc';
      const pLv = isObj ? (pk.perk_level ?? pk.level) : null;
      return mapped + (pLv ? (' Lv.' + pLv) : '');
    });

    const summaryPillsHtml = '<div style="display:flex;flex-wrap:wrap;gap:4px;font-size:10px">'
      + '<span style="background:rgba(255,255,255,.04);border:1px solid var(--border-subtle);border-radius:4px;padding:1px 5px;color:' + (isThisTraining ? '#38bdf8' : 'var(--muted)') + '">⚡ Skill ' + unlocked + '/4' + (isThisTraining ? ' 🏋️' : '') + '</span>'
      + '<span style="background:rgba(251,146,60,.08);border:1px solid rgba(251,146,60,.3);border-radius:4px;padding:1px 5px;color:#fdba74" title="HP:' + Number(tp.hp_lv || 0) + ' ATK:' + Number(tp.atk_lv || 0) + ' SPD:' + Number(tp.spd_lv || 0) + ' CRIT:' + Number(tp.crit_lv || 0) + '">🔥 Huyết Mạch +' + tpTotal + '</span>'
      + (perksArr.length
          ? '<span style="background:rgba(167,139,250,.12);border:1px solid rgba(167,139,250,.35);border-radius:4px;padding:1px 5px;color:#e9d5ff" title="' + farmEsc(perksShortNames.join(' • ')) + '">✧ ' + farmEsc(perksShortNames.join(', ')) + '</span>'
          : '<span style="background:rgba(255,255,255,.03);border:1px solid var(--border-subtle);border-radius:4px;padding:1px 5px;color:var(--muted)">✧ 0 ngọc</span>')
      + (rp.ascension_ready
          ? '<span style="background:rgba(251,191,36,.16);border:1px solid rgba(251,191,36,.45);border-radius:4px;padding:1px 5px;color:#fcd34d;font-weight:700">⬆️ Thăng ' + farmEsc(rp.ascension_target_name || 'Bậc') + '</span>'
          : '')
      + '</div>';

    const stStats = d.stats || {};
    const statsMiniHtml = '<div style="font-size:10.5px;color:var(--muted);display:flex;justify-content:space-between;gap:6px">'
      + '<span>❤️ ' + Number(stStats.hp || 0).toLocaleString('en-US') + ' • ⚔️ ' + Number(stStats.atk || 0).toLocaleString('en-US') + ' • ⚡ ' + Number(stStats.spd || 0) + '</span>'
      + (d.gold_per_min ? ('<span style="color:#fcd34d">🪙 ' + Number(d.gold_per_min) + '/p</span>') : '')
      + '</div>';

    const isRes = !!d.is_resonant;
    const lvDisp = isRes
      ? ('Lv.' + Number(d.own_level || d.level || 1) + ' → <b style="color:#6ee7b7">⚡ Lv.' + Number(d.effective_level || d.level || 1) + '</b>')
      : ('Lv.' + Number(d.level || 1));
    const resBadge = isRes
      ? ' <span style="background:rgba(56,189,248,.16);color:#7dd3fc;border:1px solid rgba(56,189,248,.4);padding:0 4px;border-radius:4px;font-size:9.5px;font-weight:700">🔮 Cộng hưởng</span>'
      : '';
    const rkMiniBadge = (rk.code && rk.code !== 'UNRANKED')
      ? ' • <span style="color:' + farmEsc(rkColor) + ';font-weight:700">' + farmEsc((rk.emoji ? rk.emoji + ' ' : '') + (rk.short_label || rk.name_vi)) + '</span>'
      : '';
    const empowerBtnsAndAsc = empowerHtml
      + (rp.ascension_ready && typeof window.ascendDragonRank === 'function'
          ? '<button type="button" data-uid="' + farmEsc(d.dragon_uid) + '" onclick="uiAscendDragonRank(this,false)" style="margin-top:2px;width:100%;background:rgba(56,189,248,.18);color:#7dd3fc;border:1px solid rgba(56,189,248,.5);border-radius:6px;padding:4px 8px;cursor:pointer;font-size:11px;font-weight:700">🏅 Thăng ' + farmEsc(rp.ascension_target_name || 'Rank') + ' (' + Number(rp.ascension_gold_cost || 0).toLocaleString('en-US') + '🪙)</button>'
          : '');
    return '<div onclick="uiCardClickInspect(event,&quot;' + farmEsc(d.dragon_uid) + '&quot;)" title="Bấm vào thẻ để xem chi tiết &amp; đổi skill (/inspect)" style="cursor:pointer;background:var(--inset);border:1px solid ' + (rp.ascension_ready ? 'rgba(251,191,36,.55)' : (isRes ? 'rgba(56,189,248,.5)' : (onIsl ? 'var(--border)' : 'rgba(251,191,36,.35)'))) + ';border-radius:9px;padding:10px;display:flex;flex-direction:column;gap:5px;height:100%">'
      + '<div style="display:flex;align-items:center;gap:8px">'
      +   (sprite ? '<img src="' + farmEsc(sprite) + '" style="width:42px;height:42px;object-fit:contain;border-radius:6px;background:rgba(255,255,255,.04)">' : '')
      +   '<div style="min-width:0;flex:1">'
      +     '<div style="display:flex;align-items:center;justify-content:space-between;gap:4px">'
      +       '<div style="font-size:12.5px;font-weight:700;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="' + farmEsc(fmtDragonTitle(d, false)) + '">' + fmtDragonTitle(d, true) + (d.is_shiny ? ' ✨' : '') + '</div>'
      +       '<button type="button" onclick="openDragonInspectModal(&quot;' + farmEsc(d.dragon_uid) + '&quot;)" title="Soi chi tiết (/inspect)" style="background:rgba(56,189,248,.12);color:#7dd3fc;border:1px solid rgba(56,189,248,.35);border-radius:5px;padding:1px 5px;cursor:pointer;font-size:10px;flex-shrink:0">🔍</button>'
      +     '</div>'
      +     '<div style="font-size:11px;color:var(--muted)">Bậc <b style="color:' + farmEsc(d.rarity_color || 'var(--gold)') + '">' + farmEsc(d.rarity) + '</b> • ' + lvDisp + (d.stars ? ' • ' + Number(d.stars) + '★' : '') + rkMiniBadge + resBadge + '</div>'
      +     '<div style="font-size:11px;color:var(--accent)">⚔️ CP: <b>' + Number(d.power || 0).toLocaleString() + '</b></div>'
      +   '</div>'
      + '</div>'
      + statsMiniHtml
      + '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px">' + locBadge + stBadge + '</div>'
      + teamLine
      + summaryPillsHtml
      + feedTipHtml
      + '<div style="margin-top:auto;display:flex;flex-direction:column;gap:4px;padding-top:2px">'
      +   feedBtnsHtml
      +   empowerBtnsAndAsc
      +   recallBtn
      + '</div>'
      + '</div>';
  };

  let contentHtml = '';
  if (!filtered.length) {
    contentHtml = '<div style="color:var(--muted);padding:14px">Không có rồng nào khớp bộ lọc.</div>';
  } else if (loc === 'island') {
    const worldIslands = window.__PORTAL_WORLD__?.islands || [];
    const groups = new Map();
    filtered.forEach(d => {
      const key = isOnIsland(d) ? ('isl_' + (d.habitat_info?.island_slot ?? 0)) : 'storage';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(d);
    });
    const keys = Array.from(groups.keys()).sort((a, b) => {
      if (a === 'storage') return -1;
      if (b === 'storage') return 1;
      return Number(a.slice(4)) - Number(b.slice(4));
    });
    contentHtml = keys.map(k => {
      const list = groups.get(k);
      let title = '📦 Trong Kho (' + list.length + ')';
      if (k !== 'storage') {
        const slotNo = Number(k.slice(4));
        const islMeta = worldIslands.find(x => Number(x.slot) === slotNo);
        title = '🏝️ Đảo #' + (slotNo || '?') + (islMeta?.name_vi ? ' · ' + farmEsc(islMeta.name_vi) : '') + ' (' + list.length + ' rồng)';
        list.sort((a, b) => ((a.habitat_info?.grid_slot || 99) - (b.habitat_info?.grid_slot || 99)) || (Number(b.power || 0) - Number(a.power || 0)));
      }
      return '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:12px 14px;display:flex;flex-direction:column;gap:10px">'
        + '<div style="font-size:13.5px;font-weight:700;color:var(--gold-light)">' + title + '</div>'
        + '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(255px,1fr));gap:10px">' + list.map(renderDragonCard).join('') + '</div>'
        + '</div>';
    }).join('');
  } else {
    contentHtml = '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(255px,1fr));gap:10px">' + filtered.map(renderDragonCard).join('') + '</div>';
  }

  const rarityOpts = ['', 'C', 'R', 'VR', 'E', 'L', 'M', 'H'].map(r => '<option value="' + r + '"' + (rar === r ? ' selected' : '') + '>' + (r ? 'Bậc ' + r : 'Tất cả Bậc') + '</option>').join('');

  const tr = df.active_training;
  const syncAt = df.syncedAt || Date.now();
  let trainingBannerHtml = '';
  if (tr && tr.dragon_uid) {
    const elapsed = Math.floor((Date.now() - syncAt) / 1000);
    const rem = Math.max(0, Number(tr.remaining_sec || 0) - elapsed);
    const pct = Math.min(100, Math.max(0, Number(tr.progress_pct || 0)));
    trainingBannerHtml = '<div style="padding:8px 10px;border-radius:8px;background:rgba(56,189,248,.1);border:1px solid rgba(56,189,248,.4);display:flex;flex-direction:column;gap:4px;font-size:12px">'
      + '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px">'
      +   '<span>🏋️ <b>Đang luyện Skill:</b> <b style="color:var(--gold-light)">#' + farmEsc(tr.species_id) + ' ' + farmEsc(tr.dragon_name) + '</b> • ' + farmEsc((tr.element_emoji || '⚡') + ' ' + tr.skill_name) + ' (Ô #' + (Number(tr.slot_index || 0) + 1) + ': Lv.' + Number(tr.from_level || 1) + ' → <b style="color:var(--green)">Lv.' + Number(tr.target_level || 2) + '</b> • P' + Number(tr.from_power || 0) + '→' + Number(tr.target_power || 0) + ')</span>'
      +   '<div style="display:flex;align-items:center;gap:8px">'
      +     '<span style="color:' + (rem <= 0 ? 'var(--green)' : 'var(--accent)') + ';font-weight:700" data-train-rem="' + Number(tr.remaining_sec || 0) + '" data-train-sync="' + syncAt + '">' + (rem <= 0 ? '✅ Đã luyện xong!' : fmtRemainSec(rem)) + '</span>'
      +     (typeof window.claimTrainingSkill === 'function' ? '<button type="button" id="btn-claim-training" onclick="uiClaimTrainingSkill(this, false)" style="display:' + (rem <= 0 ? 'inline-block' : 'none') + ';background:rgba(16,185,129,.22);color:#6ee7b7;border:1px solid rgba(52,211,153,.6);border-radius:6px;padding:3px 10px;cursor:pointer;font-size:11.5px;font-weight:700">🎓 Nhận Skill</button>' : '')
      +   '</div>'
      + '</div>'
      + '<div style="height:4px;background:var(--inset);border-radius:999px;overflow:hidden"><div style="width:' + pct + '%;height:100%;background:linear-gradient(90deg,#38bdf8,#34d399)"></div></div>'
      + '</div>';
  }

  const jokerHappy = getJokerAndHappyInfo(df);

  body.innerHTML = '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:14px 16px;display:flex;flex-direction:column;gap:10px">'
    + '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">'
    +   '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">'
    +     '<b style="font-size:15px;color:var(--gold)">🎒 Kho Rồng &amp; Auto Phân Rã</b>'
    +     '<span class="pbar-pill" style="font-size:11px">📦 Trong Kho: <b>' + inStorageCnt + '</b>' + (pInfo.max_storage_slots ? '/' + pInfo.max_storage_slots : '') + '</span>'
    +     '<span class="pbar-pill" style="font-size:11px">🏝️ Trên Đảo: <b>' + onIslandCnt + '</b></span>'
    +     '<span class="pbar-pill" style="font-size:11px">🐉 Tổng: <b>' + allDragons.length + '</b></span>'
    +     '<span class="pbar-pill" style="font-size:11px">⭐ Đủ nâng sao: <b style="color:var(--green)">' + allDragons.filter(d => d.empower_info?.can_empower).length + '</b></span>'
    +     '<span class="pbar-pill" style="font-size:11px">🔮 Cộng hưởng: <b style="color:#7dd3fc">' + resonantCnt + '</b></span>'
    +     '<span class="pbar-pill" style="font-size:11px">🏅 Đủ thăng hạng: <b style="color:#fcd34d">' + ascReadyCnt + '</b></span>'
    +     '<span class="pbar-pill" style="font-size:10.5px;color:var(--muted)">🔮 Mốc Mảnh: Lv.1–9=<b>40</b> • Lv.10–19=<b>60</b> • Lv.20–29=<b>80</b> • Lv.30+=<b>100</b></span>'
    +   '</div>'
    + '</div>'
    + jokerHappy.html
    + trainingBannerHtml
    + '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;font-size:12px;padding:8px 10px;background:var(--inset);border:1px solid var(--border-subtle);border-radius:8px">'
    +   '<label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;font-weight:700"><input type="checkbox" ' + (rc.enabled ? 'checked' : '') + ' onchange="onRecallChk(1,this)"> 🔮 Auto Phân Rã (Lv.1 &amp; dư &gt;1)</label>'
    +   '<select style="padding:3px 7px;font-size:11.5px" onchange="window.updateRecallCfg && window.updateRecallCfg({maxRarity:this.value})">'
    +     '<option value="C"' + (rc.maxRarity === 'C' ? ' selected' : '') + '>Bậc ≤ C</option>'
    +     '<option value="R"' + (!rc.maxRarity || rc.maxRarity === 'R' ? ' selected' : '') + '>Bậc ≤ R</option>'
    +     '<option value="VR"' + (rc.maxRarity === 'VR' ? ' selected' : '') + '>Bậc ≤ VR</option>'
    +     '<option value="E"' + (rc.maxRarity === 'E' ? ' selected' : '') + '>Bậc ≤ E</option>'
    +   '</select>'
    +   '<label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer"><input type="checkbox" ' + (rc.keepShiny !== false ? 'checked' : '') + ' onchange="onRecallChk(2,this)"> ✨ Giữ Shiny</label>'
    +   '<label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer"><input type="checkbox" ' + (rc.keepOnIsland !== false ? 'checked' : '') + ' onchange="onRecallChk(3,this)"> 🏝️ Giữ trên Đảo</label>'
    +   '<span style="display:inline-flex;align-items:center;gap:4px;color:var(--muted)">🪙 Giữ Vàng ≥ <input type="number" step="10000" min="0" value="' + (c.minGold || 0) + '" onchange="window.updateAutoBreedConfig && window.updateAutoBreedConfig({minGold:Math.max(0,Number(this.value)||0)})" style="width:86px;padding:3px 6px;font-size:11.5px;background:var(--panel);color:var(--text);border:1px solid var(--border);border-radius:6px"></span>'
    +   '<button type="button" class="breed-mini-btn" style="margin:0" onclick="handleRunRecallOnce(this)">⚡ Phân rã 1 lần</button>'
    + '</div>'
    + '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">'
    +   '<input id="st-search" type="text" value="' + farmEsc(q) + '" oninput="renderStorageTab()" placeholder="Tìm #mã hoặc tên rồng..." style="flex:1;min-width:180px;background:var(--inset);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:6px 10px;font-size:12px">'
    +   '<select id="st-loc" onchange="renderStorageTab()" style="background:var(--inset);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:6px 10px;font-size:12px">'
    +     '<option value="all"' + (loc === 'all' ? ' selected' : '') + '>🌍 Tất cả (' + allDragons.length + ')</option>'
    +     '<option value="storage"' + (loc === 'storage' ? ' selected' : '') + '>📦 Trong Kho (' + inStorageCnt + ')</option>'
    +     '<option value="island"' + (loc === 'island' ? ' selected' : '') + '>🏝️ Trên Đảo (' + onIslandCnt + ')</option>'
    +   '</select>'
    +   '<select id="st-rarity" onchange="renderStorageTab()" style="background:var(--inset);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:6px 10px;font-size:12px">' + rarityOpts + '</select>'
    +   '<select id="st-status" onchange="renderStorageTab()" style="background:var(--inset);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:6px 10px;font-size:12px">'
    +     '<option value=""' + (stFilter === '' ? ' selected' : '') + '>Tất cả trạng thái</option>'
    +     '<option value="IDLE"' + (stFilter === 'IDLE' ? ' selected' : '') + '>🟢 Đang rảnh</option>'
    +     '<option value="BREEDING"' + (stFilter === 'BREEDING' ? ' selected' : '') + '>💕 Đang lai</option>'
    +     '<option value="EXPEDITION"' + (stFilter === 'EXPEDITION' ? ' selected' : '') + '>🧭 Đang thám hiểm</option>'
    +     '<option value="TRAINING"' + (stFilter === 'TRAINING' ? ' selected' : '') + '>🏋️ Đang luyện skill</option>'
    +   '</select>'
    +   '<label style="display:inline-flex;align-items:center;gap:4px;font-size:12px;cursor:pointer;white-space:nowrap"><input id="st-emp-only" type="checkbox"' + (empOnly ? ' checked' : '') + ' onchange="renderStorageTab()"> ⭐ Đủ nâng sao</label>'
    +   '<label style="display:inline-flex;align-items:center;gap:4px;font-size:12px;cursor:pointer;white-space:nowrap"><input id="st-res-only" type="checkbox"' + (resOnly ? ' checked' : '') + ' onchange="renderStorageTab()"> 🔮 Cộng hưởng</label>'
    +   '<label style="display:inline-flex;align-items:center;gap:4px;font-size:12px;cursor:pointer;white-space:nowrap"><input id="st-asc-only" type="checkbox"' + (ascOnly ? ' checked' : '') + ' onchange="renderStorageTab()"> 🏅 Đủ thăng hạng</label>'
    + '</div>'
    + '<div id="storage-action-msg" style="font-size:12px;min-height:16px"></div>'
    + '</div>'
    + contentHtml;
  if (stKeepFocus) {
    const ns = document.getElementById('st-search');
    if (ns) { ns.focus(); if (stSelStart != null) ns.setSelectionRange(stSelStart, stSelEnd); }
  }
};

window.uiCardClickInspect = function(ev, uid) {
  if (ev && ev.target && ev.target.closest && ev.target.closest('button,select,input,a')) return;
  if (typeof window.openDragonInspectModal === 'function') window.openDragonInspectModal(uid);
};

window.closeDragonInspectModal = function() {
  const m = document.getElementById('dragon-inspect-modal');
  if (m) m.remove();
  saveUiState();
};

window.uiInspectSwapSkill = async function(btn) {
  if (typeof window.swapDragonSkill !== 'function') return;
  const uid = btn.getAttribute('data-uid');
  const slot = parseInt(btn.getAttribute('data-slot') || '0', 10);
  const sel = btn.parentElement?.querySelector('.ins-skill-sel');
  const newSkillId = sel ? sel.value : '';
  if (!uid || !newSkillId) return;
  const orig = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '⏳';
  try {
    const res = await window.swapDragonSkill(uid, slot, newSkillId);
    const msgEl = document.getElementById('inspect-action-msg');
    if (msgEl) {
      msgEl.innerHTML = res && res.ok
        ? '<span style="color:var(--green)">✅ ' + farmEsc(res.message) + '</span>'
        : '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Lỗi đổi skill') + '</span>';
    }
    if (res && res.ok) await window.openDragonInspectModal(uid, true);
  } finally {
    btn.disabled = false; btn.innerHTML = orig;
  }
};

window.uiTemperDragon = async function(btn) {
  if (typeof window.temperDragon !== 'function') return;
  const uid = btn.getAttribute('data-uid');
  const key = btn.getAttribute('data-key');
  const steps = parseInt(btn.getAttribute('data-steps') || '1', 10) || 1;
  if (!uid || !key) return;
  const orig = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '⏳';
  try {
    const res = await window.temperDragon(uid, key, steps);
    if (res && res.ok) {
      await window.openDragonInspectModal(uid, true);
      const msgEl = document.getElementById('inspect-action-msg');
      if (msgEl) msgEl.innerHTML = '<span style="color:var(--green)">' + farmEsc(res.message) + '</span>';
    } else {
      const msgEl = document.getElementById('inspect-action-msg');
      if (msgEl) msgEl.innerHTML = '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Lỗi rèn Huyết Mạch') + '</span>';
    }
  } finally {
    if (document.body.contains(btn)) { btn.disabled = false; btn.innerHTML = orig; }
  }
};

window.uiAscendDragonRank = async function(btn, fromInspect) {
  if (typeof window.ascendDragonRank !== 'function') return;
  const uid = btn.getAttribute('data-uid');
  if (!uid) return;
  const orig = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '⏳';
  try {
    const res = await window.ascendDragonRank(uid);
    if (fromInspect) {
      if (res && res.ok) await window.openDragonInspectModal(uid, true);
      const msgEl = document.getElementById('inspect-action-msg');
      if (msgEl) {
        msgEl.innerHTML = res && res.ok
          ? '<span style="color:var(--green)">' + farmEsc(res.message) + '</span>'
          : '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Lỗi thăng hạng Rank') + '</span>';
      }
    } else {
      const msgEl = document.getElementById('storage-action-msg');
      if (msgEl) {
        msgEl.innerHTML = res && res.ok
          ? '<span style="color:var(--green)">' + farmEsc(res.message) + '</span>'
          : '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Lỗi thăng hạng Rank') + '</span>';
      }
    }
  } finally {
    if (document.body.contains(btn)) { btn.disabled = false; btn.innerHTML = orig; }
  }
};

window.uiClaimTrainingSkill = async function(btn, fromInspect) {
  if (typeof window.claimTrainingSkill !== 'function') return;
  const uid = btn.getAttribute('data-uid') || '';
  const orig = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '⏳';
  try {
    const res = await window.claimTrainingSkill();
    if (fromInspect && uid) {
      if (res && res.ok) await window.openDragonInspectModal(uid, true);
      const msgEl = document.getElementById('inspect-action-msg');
      if (msgEl) {
        msgEl.innerHTML = res && res.ok
          ? '<span style="color:var(--green)">' + farmEsc(res.message) + '</span>'
          : '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Lỗi nhận Skill') + '</span>';
      }
    } else {
      const msgEl = document.getElementById('storage-action-msg');
      if (msgEl) {
        msgEl.innerHTML = res && res.ok
          ? '<span style="color:var(--green)">' + farmEsc(res.message) + '</span>'
          : '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Lỗi nhận Skill') + '</span>';
      }
    }
  } finally {
    if (document.body.contains(btn)) { btn.disabled = false; btn.innerHTML = orig; }
  }
};

window.uiTrainDragonSkill = async function(btn) {
  if (typeof window.trainDragonSkill !== 'function') return;
  const uid = btn.getAttribute('data-uid') || '';
  const slot = parseInt(btn.getAttribute('data-slot') || '0', 10);
  if (!uid) return;
  const orig = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '⏳';
  try {
    const res = await window.trainDragonSkill(uid, slot);
    if (res && res.ok) await window.openDragonInspectModal(uid, true);
    const msgEl = document.getElementById('inspect-action-msg');
    if (msgEl) {
      msgEl.innerHTML = res && res.ok
        ? '<span style="color:var(--green)">' + farmEsc(res.message) + '</span>'
        : '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Lỗi bắt đầu luyện Skill') + '</span>';
    }
  } finally {
    if (document.body.contains(btn)) { btn.disabled = false; btn.innerHTML = orig; }
  }
};

window.uiUnequipDragonPerk = async function(btn) {
  if (typeof window.unequipDragonPerk !== 'function') return;
  const uid = btn.getAttribute('data-uid');
  const slot = parseInt(btn.getAttribute('data-slot') || '1', 10);
  if (!uid || !slot) return;
  const orig = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '⏳';
  try {
    const res = await window.unequipDragonPerk(uid, slot);
    if (res && res.ok) {
      await window.openDragonInspectModal(uid, true);
      const msgEl = document.getElementById('inspect-action-msg');
      if (msgEl) msgEl.innerHTML = '<span style="color:var(--green)">' + farmEsc(res.message) + '</span>';
    } else {
      const msgEl = document.getElementById('inspect-action-msg');
      if (msgEl) msgEl.innerHTML = '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Lỗi tháo Ngọc') + '</span>';
    }
  } finally {
    if (document.body.contains(btn)) { btn.disabled = false; btn.innerHTML = orig; }
  }
};

window.uiAscendDragonRank = async function(btn, fromInspect) {
  if (typeof window.ascendDragonRank !== 'function') return;
  const uid = btn.getAttribute('data-uid');
  if (!uid) return;
  const orig = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '⏳';
  try {
    const res = await window.ascendDragonRank(uid);
    if (fromInspect) {
      if (res && res.ok) await window.openDragonInspectModal(uid, true);
      const msgEl = document.getElementById('inspect-action-msg');
      if (msgEl) {
        msgEl.innerHTML = res && res.ok
          ? '<span style="color:var(--green)">' + farmEsc(res.message) + '</span>'
          : '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Lỗi thăng hạng Rank') + '</span>';
      }
    } else {
      const msgEl = document.getElementById('storage-action-msg');
      if (msgEl) {
        msgEl.innerHTML = res && res.ok
          ? '<span style="color:var(--green)">' + farmEsc(res.message) + '</span>'
          : '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Lỗi thăng hạng Rank') + '</span>';
      }
    }
  } finally {
    if (document.body.contains(btn)) { btn.disabled = false; btn.innerHTML = orig; }
  }
};

window.uiEquipDragonPerk = async function(btn) {
  if (typeof window.equipDragonPerk !== 'function') return;
  const uid = btn.getAttribute('data-uid');
  const pType = btn.getAttribute('data-perk');
  if (!uid || !pType) return;
  const orig = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '⏳';
  try {
    const res = await window.equipDragonPerk(uid, pType);
    if (res && res.ok) {
      await window.openDragonInspectModal(uid, true);
      const msgEl = document.getElementById('inspect-action-msg');
      if (msgEl) msgEl.innerHTML = '<span style="color:var(--green)">' + farmEsc(res.message) + '</span>';
    } else {
      const msgEl = document.getElementById('inspect-action-msg');
      if (msgEl) msgEl.innerHTML = '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Lỗi khảm/nâng Ngọc') + '</span>';
    }
  } finally {
    if (document.body.contains(btn)) { btn.disabled = false; btn.innerHTML = orig; }
  }
};

window.uiAscendDragonRank = async function(btn, fromInspect) {
  if (typeof window.ascendDragonRank !== 'function') return;
  const uid = btn.getAttribute('data-uid');
  if (!uid) return;
  const orig = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '⏳';
  try {
    const res = await window.ascendDragonRank(uid);
    if (fromInspect) {
      if (res && res.ok) await window.openDragonInspectModal(uid, true);
      const msgEl = document.getElementById('inspect-action-msg');
      if (msgEl) {
        msgEl.innerHTML = res && res.ok
          ? '<span style="color:var(--green)">' + farmEsc(res.message) + '</span>'
          : '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Lỗi thăng hạng Rank') + '</span>';
      }
    } else {
      const msgEl = document.getElementById('storage-action-msg');
      if (msgEl) {
        msgEl.innerHTML = res && res.ok
          ? '<span style="color:var(--green)">' + farmEsc(res.message) + '</span>'
          : '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Lỗi thăng hạng Rank') + '</span>';
      }
    }
  } finally {
    if (document.body.contains(btn)) { btn.disabled = false; btn.innerHTML = orig; }
  }
};

window.uiClaimTrainingSkill = async function(btn, fromInspect) {
  if (typeof window.claimTrainingSkill !== 'function') return;
  const uid = btn.getAttribute('data-uid') || '';
  const orig = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '⏳';
  try {
    const res = await window.claimTrainingSkill();
    if (fromInspect && uid) {
      if (res && res.ok) await window.openDragonInspectModal(uid, true);
      const msgEl = document.getElementById('inspect-action-msg');
      if (msgEl) {
        msgEl.innerHTML = res && res.ok
          ? '<span style="color:var(--green)">' + farmEsc(res.message) + '</span>'
          : '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Lỗi nhận Skill') + '</span>';
      }
    } else {
      const msgEl = document.getElementById('storage-action-msg');
      if (msgEl) {
        msgEl.innerHTML = res && res.ok
          ? '<span style="color:var(--green)">' + farmEsc(res.message) + '</span>'
          : '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Lỗi nhận Skill') + '</span>';
      }
    }
  } finally {
    if (document.body.contains(btn)) { btn.disabled = false; btn.innerHTML = orig; }
  }
};

window.uiTrainDragonSkill = async function(btn) {
  if (typeof window.trainDragonSkill !== 'function') return;
  const uid = btn.getAttribute('data-uid') || '';
  const slot = parseInt(btn.getAttribute('data-slot') || '0', 10);
  if (!uid) return;
  const orig = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '⏳';
  try {
    const res = await window.trainDragonSkill(uid, slot);
    if (res && res.ok) await window.openDragonInspectModal(uid, true);
    const msgEl = document.getElementById('inspect-action-msg');
    if (msgEl) {
      msgEl.innerHTML = res && res.ok
        ? '<span style="color:var(--green)">' + farmEsc(res.message) + '</span>'
        : '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Lỗi bắt đầu luyện Skill') + '</span>';
    }
  } finally {
    if (document.body.contains(btn)) { btn.disabled = false; btn.innerHTML = orig; }
  }
};

window.uiUnequipDragonPerk = async function(btn) {
  if (typeof window.unequipDragonPerk !== 'function') return;
  const uid = btn.getAttribute('data-uid');
  const slot = parseInt(btn.getAttribute('data-slot') || '1', 10);
  if (!uid || !slot) return;
  const orig = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '⏳';
  try {
    const res = await window.unequipDragonPerk(uid, slot);
    if (res && res.ok) {
      await window.openDragonInspectModal(uid, true);
      const msgEl = document.getElementById('inspect-action-msg');
      if (msgEl) msgEl.innerHTML = '<span style="color:var(--green)">' + farmEsc(res.message) + '</span>';
    } else {
      const msgEl = document.getElementById('inspect-action-msg');
      if (msgEl) msgEl.innerHTML = '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Lỗi tháo Ngọc') + '</span>';
    }
  } finally {
    if (document.body.contains(btn)) { btn.disabled = false; btn.innerHTML = orig; }
  }
};

window.uiAscendDragonRank = async function(btn, fromInspect) {
  if (typeof window.ascendDragonRank !== 'function') return;
  const uid = btn.getAttribute('data-uid');
  if (!uid) return;
  const orig = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '⏳';
  try {
    const res = await window.ascendDragonRank(uid);
    if (fromInspect) {
      if (res && res.ok) await window.openDragonInspectModal(uid, true);
      const msgEl = document.getElementById('inspect-action-msg');
      if (msgEl) {
        msgEl.innerHTML = res && res.ok
          ? '<span style="color:var(--green)">' + farmEsc(res.message) + '</span>'
          : '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Lỗi thăng hạng Rank') + '</span>';
      }
    } else {
      const msgEl = document.getElementById('storage-action-msg');
      if (msgEl) {
        msgEl.innerHTML = res && res.ok
          ? '<span style="color:var(--green)">' + farmEsc(res.message) + '</span>'
          : '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Lỗi thăng hạng Rank') + '</span>';
      }
    }
  } finally {
    if (document.body.contains(btn)) { btn.disabled = false; btn.innerHTML = orig; }
  }
};

window.openDragonInspectModal = async function(uid, forceRefresh) {
  if (!uid) return;
  let modal = document.getElementById('dragon-inspect-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'dragon-inspect-modal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(4,7,14,.78);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px';
    modal.addEventListener('click', (e) => { if (e.target === modal) window.closeDragonInspectModal(); });
    document.body.appendChild(modal);
  }
  const existingCard = modal.querySelector('[data-inspect-card]');
  const isSameRefresh = !!(existingCard && modal.dataset.uid === String(uid));
  const prevScrollTop = existingCard ? existingCard.scrollTop : 0;
  const prevScrollLeft = existingCard ? existingCard.scrollLeft : 0;
  modal.dataset.uid = String(uid);
  saveUiState();

  if (isSameRefresh) {
    const refBtn = modal.querySelector('[data-inspect-refresh]');
    if (refBtn) {
      refBtn.disabled = true;
      refBtn.textContent = '⏳ Đang tải...';
    }
  } else {
    modal.innerHTML = '<div style="background:var(--panel);border:1px solid var(--border);border-radius:12px;padding:24px;max-width:1120px;width:95vw;color:var(--text);text-align:center">⏳ Đang tải thông tin chi tiết (/inspect)...</div>';
  }

  if (typeof window.inspectDragon !== 'function') {
    modal.innerHTML = '<div style="background:var(--panel);border:1px solid var(--border);border-radius:12px;padding:20px;max-width:460px;width:100%;color:var(--muted);text-align:center">Chức năng soi chi tiết chỉ hoạt động trên Portal qua Userscript.<br><button onclick="closeDragonInspectModal()" style="margin-top:10px;padding:5px 14px;border-radius:6px;cursor:pointer">Đóng</button></div>';
    return;
  }

  const res = await window.inspectDragon(uid, !!forceRefresh);
  if (!document.getElementById('dragon-inspect-modal')) return;
  if (!res || !res.ok || !res.data?.dragon) {
    const refBtn = modal.querySelector('[data-inspect-refresh]');
    if (isSameRefresh && refBtn) {
      refBtn.disabled = false;
      refBtn.textContent = '🔄 Làm mới';
      const msgEl = document.getElementById('inspect-action-msg');
      if (msgEl) msgEl.innerHTML = '<span style="color:var(--red)">❌ ' + farmEsc(res?.error || 'Không tải được dữ liệu /inspect') + '</span>';
      return;
    }
    modal.innerHTML = '<div style="background:var(--panel);border:1px solid var(--red);border-radius:12px;padding:20px;max-width:480px;width:100%;text-align:center">'
      + '<div style="color:var(--red);margin-bottom:10px">❌ ' + farmEsc(res?.error || 'Không tải được dữ liệu /inspect') + '</div>'
      + '<button onclick="closeDragonInspectModal()" style="padding:5px 14px;border-radius:6px;cursor:pointer">Đóng</button>'
      + '</div>';
    return;
  }

  const raw = res.data;
  const d = raw.dragon;
  const skillsArr = Array.isArray(raw.skills) ? raw.skills : (Array.isArray(d.skills) ? d.skills : []);
  const temperingArr = Array.isArray(raw.tempering) ? raw.tempering : (Array.isArray(d.tempering) ? d.tempering : []);
  const perksEqArr = Array.isArray(raw.perks_equipped) ? raw.perks_equipped : (Array.isArray(d.perks_equipped) ? d.perks_equipped : []);
  const perkCatArr = Array.isArray(raw.perk_catalog) ? raw.perk_catalog : (Array.isArray(d.perk_catalog) ? d.perk_catalog : []);
  const lb = raw.level_break || d.level_break || {};
  const maxPerkSlots = Number(raw.max_perk_slots ?? d.max_perk_slots ?? 2);
  const swapGoldCost = Number(raw.skill_swap_cost_gold ?? d.skill_swap_cost_gold ?? 2500);
  const activeTr = raw.active_training || d.active_training || null;
  const sprite = d.sprite ? (d.sprite.startsWith('http') ? d.sprite : 'https://daoverse.duckdns.org' + d.sprite) : '';
  const rk = d.rank || {};
  const rp = d.rank_progress || {};
  const bs = d.base_stats || {};
  const es = d.effective_stats || {};
  const elemsHtml = (d.elements || []).map(el => '<span style="background:rgba(255,255,255,.06);border:1px solid ' + farmEsc(el.color || 'var(--border)') + ';border-radius:5px;padding:1px 6px;font-size:11px">' + farmEsc((el.emoji || '') + ' ' + (el.name_vi || el.code)) + '</span>').join(' ');

  const skillsHtml = skillsArr.map(sk => {
    const unlocked = !!sk.unlocked;
    const isTraining = !!(activeTr && activeTr.dragon_uid === d.dragon_uid && Number(activeTr.slot_index) === Number(sk.slot_index));
    const trSyncAt = window.__PORTAL_DRAGONS_FULL__?.syncedAt || Date.now();
    const trRem = isTraining ? Math.max(0, Number(activeTr.remaining_sec || 0) - Math.floor((Date.now() - trSyncAt) / 1000)) : -1;
    const opts = (sk.swap_options || []).map(o =>
      '<option value="' + farmEsc(o.skill_id) + '"' + (o.skill_id === sk.skill_id ? ' selected' : '') + '>' + farmEsc((o.element_emoji || '⚡') + ' ' + o.name_vi) + ' (P' + Number(o.power || 0) + ' • CD' + Number(o.cooldown || 0) + ')</option>'
    ).join('');
    return '<div style="background:var(--inset);border:1px solid ' + (isTraining ? '#38bdf8' : 'var(--border-subtle)') + ';border-radius:8px;padding:8px 10px;display:flex;flex-direction:column;gap:4px;height:100%">'
      + '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">'
      +   '<span style="font-size:12px;font-weight:700;color:' + farmEsc(sk.element_color || 'var(--gold-light)') + '">#' + (Number(sk.slot_index || 0) + 1) + ' ' + farmEsc((sk.element_emoji || '⚡') + ' ' + sk.name_vi) + (sk.is_signature ? ' <span style="color:var(--gold);font-size:10px">[Sig]</span>' : '') + (isTraining ? ' <span style="color:#38bdf8">🏋️ Đang luyện</span>' : '') + '</span>'
      +   '<span style="font-size:11px;color:var(--muted);white-space:nowrap">Lv.<b>' + Number(sk.skill_level || 1) + '</b>/' + Number(sk.max_skill_level || 5) + ' • P<b style="color:var(--text)">' + Number(sk.effective_power || sk.base_power || 0) + '</b> • CD ' + Number(sk.cooldown || 0) + '</span>'
      + '</div>'
      + '<div style="font-size:11px;color:var(--muted);line-height:1.35">' + farmEsc(sk.description_vi || '') + '</div>'
      + '<div style="margin-top:auto;padding-top:4px;display:flex;flex-direction:column;gap:4px">'
      + (unlocked && opts && typeof window.swapDragonSkill === 'function'
          ? '<div style="display:flex;align-items:center;gap:5px">'
            + '<select class="ins-skill-sel" style="flex:1;min-width:0;background:var(--panel);color:var(--text);border:1px solid var(--border);border-radius:5px;padding:3px 6px;font-size:11px">' + (opts.includes('selected') ? opts : ('<option value="' + farmEsc(sk.skill_id) + '" selected>' + farmEsc((sk.element_emoji || '⚡') + ' ' + sk.name_vi) + '</option>' + opts)) + '</select>'
            + '<button type="button" data-uid="' + farmEsc(d.dragon_uid) + '" data-slot="' + Number(sk.slot_index || 0) + '" onclick="uiInspectSwapSkill(this)" style="background:rgba(16,185,129,.2);color:#6ee7b7;border:1px solid rgba(52,211,153,.5);border-radius:5px;padding:3px 8px;cursor:pointer;font-size:11px;font-weight:700;white-space:nowrap">💾 Đổi (' + swapGoldCost.toLocaleString('en-US') + '🪙)</button>'
            + '</div>'
          : (!unlocked ? '<div style="font-size:10.5px;color:#fca5a5">🔒 Mở khóa ở Lv.' + Number(sk.unlock_lv || 10) + '</div>' : ''))
      + (sk.next_cost_gold && Number(sk.skill_level || 1) < Number(sk.max_skill_level || 5)
          ? '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">'
            + '<span style="font-size:10px;color:var(--muted)">⬆️ Lên Lv.' + (Number(sk.skill_level || 1) + 1) + ': P' + Number(sk.next_power || 0) + ' • ' + Number(sk.next_cost_gold).toLocaleString('en-US') + ' 🪙 • ' + fmtRemainSec(Number(sk.next_duration_sec || 0)) + '</span>'
            + (unlocked && !isTraining && !activeTr && typeof window.trainDragonSkill === 'function'
                ? '<button type="button" data-uid="' + farmEsc(d.dragon_uid) + '" data-slot="' + Number(sk.slot_index || 0) + '" onclick="uiTrainDragonSkill(this)" style="background:rgba(56,189,248,.18);color:#7dd3fc;border:1px solid rgba(56,189,248,.5);border-radius:5px;padding:2px 8px;cursor:pointer;font-size:10.5px;font-weight:700;white-space:nowrap">🏋️ Luyện Lv.' + (Number(sk.skill_level || 1) + 1) + '</button>'
                : '')
            + '</div>'
          : '')
      + (isTraining && trRem <= 0 && typeof window.claimTrainingSkill === 'function'
          ? '<button type="button" data-uid="' + farmEsc(d.dragon_uid) + '" onclick="uiClaimTrainingSkill(this, true)" style="background:rgba(16,185,129,.22);color:#6ee7b7;border:1px solid rgba(52,211,153,.6);border-radius:5px;padding:3px 8px;cursor:pointer;font-size:11px;font-weight:700;margin-top:2px">🎓 Nhận Skill (Lv.' + Number(activeTr.target_level || 2) + ')</button>'
          : '')
      + '</div>'
      + '</div>';
  }).join('');

  const tpHtml = temperingArr.map(t => {
    const pct = Math.min(100, Math.round((Number(t.level || 0) / Math.max(1, Number(t.max_level || 1))) * 100));
    const deltaParts = [];
    if (t.delta_hp) deltaParts.push('+' + t.delta_hp + ' HP');
    if (t.delta_atk) deltaParts.push('+' + t.delta_atk + ' ATK');
    if (t.delta_spd) deltaParts.push('+' + t.delta_spd + ' SPD');
    if (t.delta_crit_pct) deltaParts.push('+' + t.delta_crit_pct + '% CRIT');
    if (t.delta_cp) deltaParts.push('+' + t.delta_cp + ' CP');
    const canTemper = !t.is_max && typeof window.temperDragon === 'function';
    const s5 = Number(t.steps_5 || 5);
    const temperBtnsHtml = canTemper
      ? '<div style="display:flex;gap:5px;margin-top:auto;padding-top:3px">'
        + '<button type="button" data-uid="' + farmEsc(d.dragon_uid) + '" data-key="' + farmEsc(t.key) + '" data-steps="1" onclick="uiTemperDragon(this)" style="flex:1;background:rgba(251,146,60,.16);color:#fdba74;border:1px solid rgba(251,146,60,.45);border-radius:5px;padding:3px 6px;cursor:pointer;font-size:10.5px;font-weight:700">🔥 +1 (' + Number(t.cost_1_gold || 0).toLocaleString('en-US') + '🪙)</button>'
        + (Number(t.cost_5_gold || 0) > 0 ? '<button type="button" data-uid="' + farmEsc(d.dragon_uid) + '" data-key="' + farmEsc(t.key) + '" data-steps="' + s5 + '" onclick="uiTemperDragon(this)" style="flex:1;background:rgba(251,146,60,.22);color:#fed7aa;border:1px solid rgba(251,146,60,.55);border-radius:5px;padding:3px 6px;cursor:pointer;font-size:10.5px;font-weight:700">🔥 +' + s5 + ' (' + Number(t.cost_5_gold || 0).toLocaleString('en-US') + '🪙)</button>' : '')
        + '</div>'
      : '';
    return '<div style="background:var(--inset);border:1px solid var(--border-subtle);border-radius:8px;padding:8px 10px;display:flex;flex-direction:column;gap:4px;height:100%">'
      + '<div style="display:flex;justify-content:space-between;align-items:center;font-size:12px">'
      +   '<b style="color:' + farmEsc(t.color || 'var(--gold-light)') + '">' + farmEsc(t.short_vi || t.name_vi) + '</b>'
      +   '<span>Lv.<b>' + Number(t.level || 0) + '</b>/' + Number(t.max_level || 30) + ' (+' + Number(t.current_bonus || 0) + farmEsc(t.unit || '') + ')</span>'
      + '</div>'
      + '<div style="height:4px;background:var(--panel);border-radius:999px;overflow:hidden"><div style="width:' + pct + '%;height:100%;background:' + farmEsc(t.color || '#38bdf8') + '"></div></div>'
      + '<div style="font-size:10.5px;color:var(--muted)">' + (t.is_max ? '✨ Đã đạt cấp tối đa' : ('+1 Lv: ' + deltaParts.join(', '))) + '</div>'
      + temperBtnsHtml
      + '</div>';
  }).join('');

  const eqPerksHtml = perksEqArr.length
    ? perksEqArr.map(pk =>
        '<div style="background:rgba(167,139,250,.12);border:1px solid rgba(167,139,250,.4);border-radius:7px;padding:6px 9px;font-size:11.5px;display:flex;justify-content:space-between;align-items:center;gap:6px">'
        + '<span><b>#' + Number(pk.slot_index || 1) + ' ' + farmEsc((pk.emoji || '💎') + ' ' + pk.name_vi) + '</b> Lv.' + Number(pk.perk_level || 1) + ' <span style="color:#6ee7b7">(' + farmEsc(pk.value_label || '') + ' ' + Number(pk.current_pct || 0) + '%)</span></span>'
        + (typeof window.unequipDragonPerk === 'function'
            ? '<button type="button" data-uid="' + farmEsc(d.dragon_uid) + '" data-slot="' + Number(pk.slot_index || 1) + '" onclick="uiUnequipDragonPerk(this)" style="background:rgba(248,113,113,.16);color:#fca5a5;border:1px solid rgba(248,113,113,.45);border-radius:5px;padding:2px 7px;cursor:pointer;font-size:10.5px;font-weight:700;white-space:nowrap">🔓 Tháo (' + Number(pk.unequip_gold_cost || 0).toLocaleString('en-US') + '🪙)</button>'
            : '<span style="font-size:10.5px;color:var(--muted)">Gỡ: ' + Number(pk.unequip_gold_cost || 0).toLocaleString('en-US') + ' 🪙</span>')
        + '</div>'
      ).join('')
    : '<div style="color:var(--muted);font-size:11.5px">Chưa khảm ngọc nào (tối đa ' + maxPerkSlots + ' ô).</div>';

  const catPerksHtml = perkCatArr.map(pk => {
    const canEquip = !!pk.can_act && typeof window.equipDragonPerk === 'function';
    const actHtml = canEquip
      ? '<button type="button" data-uid="' + farmEsc(d.dragon_uid) + '" data-perk="' + farmEsc(pk.perk_type) + '" onclick="uiEquipDragonPerk(this)" style="background:rgba(167,139,250,.22);color:#e9d5ff;border:1px solid rgba(167,139,250,.55);border-radius:5px;padding:3px 8px;cursor:pointer;font-size:10.5px;font-weight:700;white-space:nowrap">' + farmEsc(pk.action_label || 'Khảm') + (pk.gold_cost ? (' (' + Number(pk.gold_cost).toLocaleString('en-US') + '🪙)') : '') + '</button>'
      : '<span style="color:var(--muted);font-weight:700">' + farmEsc(pk.action_label || '') + (pk.gold_cost ? (' (' + Number(pk.gold_cost).toLocaleString('en-US') + '🪙)') : '') + '</span>';
    return '<div style="background:var(--inset);border:1px solid var(--border-subtle);border-radius:7px;padding:6px 8px;font-size:11px;display:flex;justify-content:space-between;align-items:center;gap:6px">'
      + '<div><b>' + farmEsc((pk.emoji || '💎') + ' ' + pk.name_vi) + '</b> <span style="color:var(--muted)">• Túi: <b style="color:' + (Number(pk.bag_amount || 0) > 0 ? '#6ee7b7' : 'var(--muted)') + '">' + Number(pk.bag_amount || 0) + '</b></span></div>'
      + actHtml
      + '</div>';
  }).join('');

  const roadmapArr = Array.isArray(raw.rank_roadmap) ? raw.rank_roadmap : (Array.isArray(d.rank_roadmap) ? d.rank_roadmap : []);
  const nextRk = rp.next_rank || {};
  const ascTarget = rp.ascension_target || {};
  const roadmapHtml = roadmapArr.length
    ? '<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:4px">' + roadmapArr.map(r => {
        const isCur = !!r.is_current;
        const isUnl = !!r.unlocked;
        const col = r.color_primary || '#94a3b8';
        return '<span title="' + farmEsc(r.name_vi + ': ' + r.min_kills + '–' + r.max_kills + ' kills (+' + r.min_bonus_pct + '%–+' + r.max_bonus_pct + '%)') + '" style="font-size:10px;padding:2px 6px;border-radius:5px;border:1px solid ' + (isCur ? col : (isUnl ? 'rgba(255,255,255,.18)' : 'var(--border-subtle)')) + ';background:' + (isCur ? 'rgba(56,189,248,.16)' : (isUnl ? 'rgba(255,255,255,.04)' : 'transparent')) + ';color:' + (isUnl ? col : 'var(--muted)') + ';opacity:' + (isUnl ? '1' : '.6') + ';font-weight:' + (isCur ? '700' : '500') + '">'
          + farmEsc((r.emoji ? r.emoji + ' ' : '') + r.name_vi) + (isCur ? ' ★' : '')
          + '</span>';
      }).join('') + '</div>'
    : '';
  const rankSectionHtml = '<div style="background:var(--inset);border:1px solid ' + (rp.ascension_ready ? 'rgba(251,191,36,.5)' : 'var(--border-subtle)') + ';border-radius:8px;padding:9px 11px;display:flex;flex-direction:column;gap:5px">'
    + '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px">'
    +   '<span style="font-size:12.5px;font-weight:700;color:' + farmEsc(rk.color_primary || 'var(--gold-light)') + '">🏅 Rank: ' + farmEsc((rk.emoji ? rk.emoji + ' ' : '') + (rk.name_vi || 'Tân Binh')) + ' (+' + Math.round(Number(rk.stat_bonus_pct || 0) * 100) + '% chỉ số)</span>'
    +   '<span style="font-size:11.5px;color:var(--muted)">⚔️ <b style="color:var(--text)">' + Number(rp.kills ?? d.kills ?? 0) + '</b> kills</span>'
    + '</div>'
    + (rp.is_max_rank
        ? '<div style="font-size:11px;color:var(--green)">✨ Đã đạt Rank tối đa!</div>'
        : '<div style="display:flex;flex-direction:column;gap:3px">'
          + '<div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;font-size:11px;color:var(--muted)">'
          +   '<span>Kế tiếp: <b style="color:' + farmEsc(nextRk.color_primary || 'var(--text)') + '">' + farmEsc((nextRk.emoji ? nextRk.emoji + ' ' : '') + (nextRk.name_vi || rp.next_rank_name || '?')) + '</b>' + (nextRk.stat_bonus_pct ? ' (+' + Math.round(Number(nextRk.stat_bonus_pct) * 100) + '%)' : '') + '</span>'
          +   '<span>Còn <b style="color:var(--text)">' + Number(rp.kills_to_next || 0) + '</b> kills (' + Number(rp.progress_pct || 0) + '%)</span>'
          + '</div>'
          + '<div style="height:5px;background:var(--panel);border-radius:999px;overflow:hidden"><div style="width:' + Math.min(100, Math.max(0, Number(rp.progress_pct || 0))) + '%;height:100%;background:linear-gradient(90deg,#38bdf8,#a78bfa)"></div></div>'
          + (ascTarget.name_vi
              ? '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;font-size:10.5px;color:' + (rp.ascension_ready ? '#fcd34d;font-weight:700' : 'var(--muted)') + '">'
                + '<span>' + (rp.ascension_ready ? '⬆️ Sẵn sàng thăng hạng: ' : '🎯 Mốc thăng hạng tiếp: ')
                + farmEsc((ascTarget.emoji ? ascTarget.emoji + ' ' : '') + ascTarget.name_vi) + ' (' + Number(ascTarget.min_kills || 0) + ' kills • ' + Number(rp.ascension_gold_cost || ascTarget.ascension_gold_cost || 0).toLocaleString('en-US') + ' 🪙)</span>'
                + (rp.ascension_ready && typeof window.ascendDragonRank === 'function'
                    ? '<button type="button" data-uid="' + farmEsc(d.dragon_uid) + '" onclick="uiAscendDragonRank(this,true)" style="background:rgba(56,189,248,.22);color:#7dd3fc;border:1px solid rgba(56,189,248,.55);border-radius:5px;padding:3px 10px;cursor:pointer;font-size:11px;font-weight:700">⚡ Thăng Hạng (' + Number(rp.ascension_gold_cost || ascTarget.ascension_gold_cost || 0).toLocaleString('en-US') + '🪙)</button>'
                    : '')
                + '</div>'
              : '')
          + '</div>')
    + roadmapHtml
    + '</div>';

  const lbHtml = lb.next_stage
    ? '<div style="font-size:11px;color:var(--muted);padding:6px 9px;background:var(--inset);border:1px solid var(--border-subtle);border-radius:7px">'
      + '🔓 <b>' + farmEsc(lb.next_stage.title_vi || 'Đột Phá') + '</b> (Cap ' + Number(lb.level_cap || 40) + ' → ' + Number(lb.next_stage.to_cap || 45) + '): '
      + Number(lb.next_stage.cost_gold || 0).toLocaleString('en-US') + ' 🪙 + ' + Number(lb.next_stage.cost_food || 0).toLocaleString('en-US') + ' 🍖'
      + (lb.block_reason ? (' • <span style="color:#fcd34d">' + farmEsc(lb.block_reason) + '</span>') : '')
      + '</div>'
    : '';

  const cardInnerHtml = '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;border-bottom:1px solid var(--border-subtle);padding-bottom:10px">'
    +   '<div style="display:flex;align-items:center;gap:10px;min-width:0">'
    +     (sprite ? '<img src="' + farmEsc(sprite) + '" style="width:54px;height:54px;object-fit:contain;border-radius:8px;background:var(--inset);border:1.5px solid ' + farmEsc(d.rarity_color || 'var(--gold)') + '">' : '')
    +     '<div style="min-width:0">'
    +       '<div style="font-size:15px;font-weight:700">' + fmtDragonTitle(d, true) + (d.is_shiny ? ' ✨' : '') + '</div>'
    +       '<div style="font-size:11.5px;color:var(--muted);margin-top:2px">Bậc <b style="color:' + farmEsc(d.rarity_color || 'var(--gold)') + '">' + farmEsc(d.rarity) + '</b> • Lv.' + Number(d.effective_level || d.level || 1) + '/' + Number(d.level_cap || 40) + ' • ' + Number(d.stars || 0) + '★ • <span style="color:' + farmEsc(rk.color_primary || '#94a3b8') + ';font-weight:700">' + farmEsc((rk.emoji ? rk.emoji + ' ' : '') + (rk.name_vi || 'Tân Binh')) + ' (+' + Math.round(Number(rk.stat_bonus_pct || 0) * 100) + '%)</span></div>'
    +       '<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:4px">' + elemsHtml + '</div>'
    +     '</div>'
    +   '</div>'
    +   '<div style="display:flex;gap:6px;flex-shrink:0">'
    +     '<button type="button" data-inspect-refresh="1" onclick="openDragonInspectModal(&quot;' + farmEsc(d.dragon_uid) + '&quot;,true)" style="background:var(--inset);color:#7dd3fc;border:1px solid var(--border);border-radius:6px;padding:5px 10px;cursor:pointer;font-size:12px">🔄 Làm mới</button>'
    +     '<button type="button" onclick="closeDragonInspectModal()" style="background:var(--inset);color:var(--muted);border:1px solid var(--border);border-radius:6px;padding:5px 10px;cursor:pointer;font-size:12px">✕ Đóng</button>'
    +   '</div>'
    + '</div>'
    + '<div style="display:flex;flex-wrap:wrap;gap:6px;font-size:11.5px">'
    +   '<span class="pbar-pill">⚔️ CP: <b>' + Number(d.power || 0).toLocaleString('en-US') + '</b> <span style="color:var(--muted)">(gốc ' + Number(d.base_power || 0).toLocaleString('en-US') + ')</span></span>'
    +   '<span class="pbar-pill">❤️ HP: <b>' + Number(es.hp || 0).toLocaleString('en-US') + '</b> <span style="color:var(--muted)">(' + Number(bs.hp || 0).toLocaleString('en-US') + ')</span></span>'
    +   '<span class="pbar-pill">⚔️ ATK: <b>' + Number(es.atk || 0).toLocaleString('en-US') + '</b> <span style="color:var(--muted)">(' + Number(bs.atk || 0).toLocaleString('en-US') + ')</span></span>'
    +   '<span class="pbar-pill">⚡ SPD: <b>' + Number(es.spd || 0) + '</b> <span style="color:var(--muted)">(' + Number(bs.spd || 0) + ')</span></span>'
    +   '<span class="pbar-pill">🎯 CRIT: <b>' + Number(d.crit_pct || 0) + '%</b></span>'
    +   (d.shrine_bonus_pct ? '<span class="pbar-pill">⛩️ Bệ Thần: <b>+' + Number(d.shrine_bonus_pct) + '%</b></span>' : '')
    + '</div>'
    + (d.passive ? '<div style="background:rgba(167,139,250,.1);border:1px solid rgba(167,139,250,.35);border-radius:8px;padding:7px 10px;font-size:11.5px">🛡️ <b>Nội tại — ' + farmEsc(d.passive.name_vi || '') + ':</b> ' + farmEsc(d.passive.description_vi || '') + '</div>' : '')
    + '<div id="inspect-action-msg" style="font-size:12px"></div>'
    + '<div><div style="font-size:12.5px;font-weight:700;color:var(--gold-light);margin-bottom:6px">⚡ Bộ Skill</div><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:8px">' + skillsHtml + '</div></div>'
    + '<div><div style="font-size:12.5px;font-weight:700;color:#fb923c;margin-bottom:6px">🔥 Huyết Mạch</div><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:8px">' + tpHtml + '</div></div>'
    + '<div><div style="font-size:12.5px;font-weight:700;color:#7dd3fc;margin-bottom:6px">🏅 Bậc Rank &amp; Lộ Trình</div>' + rankSectionHtml + '</div>'
    + '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px">'
    +   '<div style="display:flex;flex-direction:column;gap:5px"><div style="font-size:12.5px;font-weight:700;color:#c4b5fd">💎 Ngọc Đang Khảm (' + perksEqArr.length + '/' + maxPerkSlots + ')</div>' + eqPerksHtml + '</div>'
    +   '<div style="display:flex;flex-direction:column;gap:5px"><div style="font-size:12.5px;font-weight:700;color:#c4b5fd">🎒 Túi Ngọc</div>' + catPerksHtml + '</div>'
    + '</div>'
    + lbHtml;

  let card = isSameRefresh ? modal.querySelector('[data-inspect-card]') : null;
  if (!card) {
    modal.innerHTML = '<div data-inspect-card="1" style="background:var(--panel);border:1px solid var(--border-strong);border-radius:12px;max-width:1120px;width:95vw;max-height:92vh;overflow-y:auto;padding:18px 22px;display:flex;flex-direction:column;gap:12px;color:var(--text)"></div>';
    card = modal.querySelector('[data-inspect-card]');
  }
  window.setHtmlIfChanged(card, cardInnerHtml);
  if (isSameRefresh) {
    const refBtn = card.querySelector('[data-inspect-refresh]');
    if (refBtn) {
      refBtn.disabled = false;
      refBtn.textContent = '🔄 Làm mới';
    }
    card.scrollTop = prevScrollTop;
    card.scrollLeft = prevScrollLeft;
  }
};

window.renderBreedTab = function() {
  const body = document.getElementById('breed-body');
  if (!body) return;
  const bm = window.__PORTAL_BREED_META__;
  if (!bm || !bm.breeding_state) {
    const isUserscript = typeof window.breedViaPortal === 'function' || !!document.getElementById('btn-live-sync');
    if (isUserscript) {
      body.innerHTML = '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:18px;text-align:center;color:var(--muted)">'
        + '⏳ Chưa có dữ liệu Hang Lai &amp; Lò Ấp từ Portal. '
        + '<button onclick="document.getElementById(&quot;btn-live-sync&quot;)?.click()" style="margin-left:8px;background:#1a5a3e;color:#fff;border:1px solid #2a8a5e;border-radius:6px;padding:5px 12px;cursor:pointer;font-size:12px;font-weight:700">🔄 Đồng bộ ngay</button>'
        + '</div>';
    } else {
      body.innerHTML = '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:18px;text-align:center;color:var(--muted)">'
        + '🥚 Tab <b>Lai Ấp</b> chỉ hoạt động khi mở trực tiếp trên <b>Web Portal</b> qua Userscript.'
        + '</div>';
    }
    return;
  }
  body.innerHTML = renderBreedStateHtml(bm);
};

window.handleSummonDragon = async function(speciesId, btn) {
  if (!speciesId || typeof window.summonDragonFromOrbs !== 'function') return;
  const msgEl = document.getElementById('orbs-action-msg');
  const orig = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.innerHTML = '⏳ Đang triệu hồi...'; }
  if (msgEl) msgEl.innerHTML = '<span style="color:var(--muted)">⏳ Đang gửi lệnh ghép mảnh triệu hồi...</span>';
  const res = await window.summonDragonFromOrbs(speciesId);
  if (btn) { btn.disabled = false; btn.innerHTML = orig; }
  const msgEl2 = document.getElementById('orbs-action-msg');
  if (msgEl2) {
    msgEl2.innerHTML = res.ok
      ? '<span style="color:var(--green)">' + farmEsc(res.message) + '</span>'
      : '<span style="color:var(--red)">❌ ' + farmEsc(res.error || 'Lỗi triệu hồi') + '</span>';
  }
};

window.handleToggleSummonQueue = function(sid) {
  if (typeof window.getAutoBreedState !== 'function' || typeof window.updateSummonCfg !== 'function') return;
  const st = window.getAutoBreedState();
  const q = Array.isArray(st?.cfg?.summon?.queue) ? st.cfg.summon.queue.slice() : [];
  const norm = String(sid).padStart(3, '0');
  const idx = q.indexOf(norm);
  if (idx >= 0) q.splice(idx, 1);
  else q.push(norm);
  window.updateSummonCfg({ queue: q });
  if (typeof window.renderOrbsSubTab === 'function') window.renderOrbsSubTab();
};

window.handleRunSummonOnce = async function(btn) {
  if (typeof window.runSummonOnce !== 'function') return;
  const orig = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.innerHTML = '⏳ Đang chạy...'; }
  try {
    await window.runSummonOnce();
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = orig; }
    if (typeof window.renderOrbsSubTab === 'function') window.renderOrbsSubTab();
  }
};

window.renderOrbsSubTab = function() {
  const body = document.getElementById('storage-orbs-body');
  if (!body) return;
  const df = window.__PORTAL_DRAGONS_FULL__;
  const isUserscript = typeof window.summonDragonFromOrbs === 'function' || !!document.getElementById('btn-live-sync');
  if (!isUserscript) {
    body.innerHTML = '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:18px;text-align:center;color:var(--muted)">'
      + '🔮 Tab <b>Kho Mảnh</b> chỉ hoạt động khi mở trực tiếp trên <b>Web Portal</b> qua Userscript.'
      + '</div>';
    return;
  }
  if (!df || !Array.isArray(df.dragons)) {
    body.innerHTML = '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:18px;text-align:center;color:var(--muted)">'
      + '⏳ Chưa có dữ liệu Kho Rồng từ Portal. '
      + '<button onclick="document.getElementById(&quot;btn-live-sync&quot;)?.click()" style="margin-left:8px;background:#1a5a3e;color:#fff;border:1px solid #2a8a5e;border-radius:6px;padding:5px 12px;cursor:pointer;font-size:12px;font-weight:700">🔄 Đồng bộ ngay</button>'
      + '</div>';
    return;
  }

  const activeEl = document.activeElement;
  const activeId = activeEl ? activeEl.id : '';
  const selStart = activeId === 'orb-sum-search' ? activeEl.selectionStart : null;
  const selEnd = activeId === 'orb-sum-search' ? activeEl.selectionEnd : null;

  const sumQ = (document.getElementById('orb-sum-search')?.value || '').trim().toLowerCase();
  const sumRar = document.getElementById('orb-sum-rar')?.value || '';
  const sumUnowned = !!document.getElementById('orb-sum-unowned')?.checked;
  const sumReadyOnly = !!document.getElementById('orb-sum-ready')?.checked;

  const prevMsg = document.getElementById('orbs-action-msg')?.innerHTML || '';
  const pInfo = df.player || window.__PORTAL_PLAYER__ || {};
  const jokerHappy = getJokerAndHappyInfo(df);
  const autoSt = typeof window.getAutoBreedState === 'function' ? window.getAutoBreedState() : null;
  const cfgAll = autoSt?.cfg || {};
  const sc = Object.assign({ enabled: false, mode: 'queue', allowJoker: false, reserveHatchSlots: 0, queue: [] }, cfgAll.summon || {});
  const sQueue = Array.isArray(sc.queue) ? sc.queue.map(q => String(q).padStart(3, '0')) : [];
  const bs = window.__PORTAL_BREED_META__?.breeding_state || {};
  const hUsed = Array.isArray(bs.hatchery_slots) ? bs.hatchery_slots.length : 0;
  const hMax = Number(bs.max_hatch_slots || 4);
  const rarOrder = { H: 7, M: 6, L: 5, E: 4, VR: 3, R: 2, C: 1 };
  const rarOpts = (cur) => ['', 'C', 'R', 'VR', 'E', 'L', 'M', 'H'].map(r =>
    '<option value="' + r + '"' + (cur === r ? ' selected' : '') + '>' + (r ? 'Bậc ' + r : 'Tất cả Bậc') + '</option>'
  ).join('');
  const sumCostByRar = { C: 40, R: 60, VR: 80, E: 100, L: 120, M: 150, H: 200 };

  let rawItems = [];
  if (Array.isArray(df.summon_list)) {
    rawItems = df.summon_list.map(item => {
      const sid = String(item.species_id ?? item.id ?? '').padStart(3, '0');
      const idNum = parseInt(sid.replace(/[^\\d]/g, ''), 10) || 0;
      const sp = BY_ID[idNum];
      const rar = String(item.rarity || sp?.rarity || 'C').toUpperCase();
      const ownOrbs = Number(item.own_orbs ?? item.orbs ?? item.amount ?? 0) || 0;
      const orbCost = Number(item.orb_cost ?? item.cost_orbs ?? sumCostByRar[rar] ?? 100) || 100;
      const goldCost = item.gold_cost ?? item.cost_gold ?? null;
      const jAvail = Number(jokerHappy.jokerMap[rar] || 0);
      const usableJoker = item.usable_joker != null
        ? Number(item.usable_joker) || 0
        : (ownOrbs >= 1 ? Math.min(jAvail, jokerHappy.isHappy ? 99 : Math.floor(orbCost * 0.2), Math.max(0, orbCost - ownOrbs)) : 0);
      const canSummon = item.can_summon != null
        ? !!item.can_summon
        : (ownOrbs >= 1 && (ownOrbs + usableJoker >= orbCost));
      const ownedCnt = item.owned_count != null
        ? Number(item.owned_count) || 0
        : (item.owned === true ? 1 : (sp?.owned ? sp.owned.count : 0));
      return {
        idNum,
        sid,
        name: item.name_vi || item.name_display || item.name || sp?.name || ('Rồng #' + sid),
        rarity: rar,
        rarityColor: item.rarity_color || '',
        sprite: item.sprite || sp?.sprite || '',
        ownOrbs,
        orbCost,
        goldCost,
        usableJoker,
        canSummon,
        ownedCnt,
      };
    });
  } else {
    const knownOrbsBySid = {};
    (df.dragons || []).forEach(d => {
      const sid = parseInt(String(d.species_id || '').replace(/[^\\d]/g, ''), 10);
      if (d.empower_info && sid && d.empower_info.own_orbs != null) {
        knownOrbsBySid[sid] = Number(d.empower_info.own_orbs) || 0;
      }
    });
    rawItems = (DATA.dragons || []).map(d => {
      const sid = String(d.id).padStart(3, '0');
      const rar = d.rarity || 'C';
      const orbCost = sumCostByRar[rar] || 100;
      const ownOrbs = knownOrbsBySid[d.id] ?? null;
      const jAvail = Number(jokerHappy.jokerMap[rar] || 0);
      const usableJoker = (ownOrbs != null && ownOrbs >= 1)
        ? Math.min(jAvail, jokerHappy.isHappy ? 99 : Math.floor(orbCost * 0.2), Math.max(0, orbCost - ownOrbs))
        : 0;
      const canSummon = ownOrbs != null && ownOrbs >= 1 && (ownOrbs + usableJoker >= orbCost);
      return {
        idNum: d.id,
        sid,
        name: d.name,
        rarity: rar,
        rarityColor: '',
        sprite: d.sprite || '',
        ownOrbs,
        orbCost,
        goldCost: null,
        usableJoker,
        canSummon,
        ownedCnt: d.owned ? d.owned.count : 0,
      };
    });
  }

  const readySumCnt = rawItems.filter(x => x.canSummon).length;
  const sumList = rawItems.filter(x => {
    if (sumReadyOnly && !x.canSummon) return false;
    if (sumUnowned && x.ownedCnt > 0) return false;
    if (sumRar && x.rarity !== sumRar) return false;
    if (sumQ) {
      const hay = (x.sid + ' ' + x.idNum + ' ' + x.name).toLowerCase();
      if (!hay.includes(sumQ)) return false;
    }
    return true;
  }).sort((a, b) => {
    if (!!b.canSummon !== !!a.canSummon) return Number(!!b.canSummon) - Number(!!a.canSummon);
    const ra = ((a.ownOrbs ?? -1) + a.usableJoker) / Math.max(1, a.orbCost);
    const rb = ((b.ownOrbs ?? -1) + b.usableJoker) / Math.max(1, b.orbCost);
    if (Math.abs(rb - ra) > 0.001) return rb - ra;
    const roA = rarOrder[a.rarity] || 0, roB = rarOrder[b.rarity] || 0;
    if (roB !== roA) return roB - roA;
    return a.idNum - b.idNum;
  });
  const sumShown = sumList.slice(0, 80);

  const sumCardsHtml = sumShown.length ? sumShown.map(x => {
    const spUrl = x.sprite ? (x.sprite.startsWith('http') ? x.sprite : 'https://daoverse.duckdns.org' + x.sprite) : '';
    const ownedBadge = x.ownedCnt > 0
      ? '<span style="color:var(--green);font-size:10.5px">✅ Đã có (' + x.ownedCnt + ')</span>'
      : '<span style="color:#38bdf8;font-size:10.5px">🆕 Chưa sở hữu</span>';
    const pct = x.ownOrbs != null ? Math.min(100, Math.round(((x.ownOrbs + x.usableJoker) / Math.max(1, x.orbCost)) * 100)) : 0;
    const qIdx = sQueue.indexOf(x.sid);
    const qBtn = '<button type="button" onclick="handleToggleSummonQueue(&quot;' + x.sid + '&quot;)" title="' + (qIdx >= 0 ? 'Bỏ khỏi hàng đợi Auto' : 'Thêm vào hàng đợi Auto') + '" style="padding:5px 7px;border-radius:6px;font-size:11px;font-weight:700;cursor:pointer;border:1px solid ' + (qIdx >= 0 ? '#f59e0b' : 'var(--border)') + ';background:' + (qIdx >= 0 ? 'rgba(245,158,11,.18)' : 'var(--panel)') + ';color:' + (qIdx >= 0 ? '#fbbf24' : 'var(--muted)') + ';white-space:nowrap">' + (qIdx >= 0 ? ('📋 #' + (qIdx + 1)) : '+ Hàng đợi') + '</button>';
    return '<div style="background:var(--inset);border:1px solid ' + (x.canSummon ? '#34d399' : 'var(--border)') + ';border-radius:9px;padding:10px;display:flex;flex-direction:column;gap:7px">'
      + '<div style="display:flex;align-items:center;gap:8px">'
      +   (spUrl ? '<img src="' + farmEsc(spUrl) + '" style="width:38px;height:38px;object-fit:contain;border-radius:6px;background:rgba(255,255,255,.04)">' : '')
      +   '<div style="flex:1;min-width:0">'
      +     '<div style="font-size:12px;font-weight:700;color:var(--gold-light);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">#' + x.sid + ' ' + farmEsc(x.name) + '</div>'
      +     '<div style="font-size:11px;color:var(--muted);display:flex;gap:6px;align-items:center"><span>Bậc <b style="color:' + farmEsc(x.rarityColor || 'var(--text)') + '">' + farmEsc(x.rarity) + '</b></span>' + ownedBadge + '</div>'
      +   '</div>'
      + '</div>'
      + '<div style="font-size:11px;color:var(--muted);display:flex;justify-content:space-between;align-items:center">'
      +   (x.ownOrbs != null
          ? ('<span>🔮 Mảnh: <b style="color:' + (x.canSummon ? 'var(--green)' : 'var(--text)') + '">' + x.ownOrbs.toLocaleString('en-US') + '</b>/' + x.orbCost + (x.usableJoker > 0 ? ' <span style="color:#a78bfa">(+' + x.usableJoker + '🃏)</span>' : '') + '</span>')
          : '<span>🔮 Bấm Triệu hồi</span>')
      +   (x.goldCost != null ? '<span style="color:var(--gold)">🪙 ' + Number(x.goldCost).toLocaleString('en-US') + '</span>' : '')
      + '</div>'
      + (x.ownOrbs != null ? '<div style="height:4px;background:rgba(255,255,255,.08);border-radius:999px;overflow:hidden"><div style="width:' + pct + '%;height:100%;background:' + (x.canSummon ? 'var(--green)' : '#60a5fa') + '"></div></div>' : '')
      + '<div style="display:flex;gap:5px;align-items:center">'
      +   '<button type="button" ' + (Array.isArray(df.summon_list) && !x.canSummon ? 'disabled ' : '') + 'onclick="handleSummonDragon(&quot;' + x.sid + '&quot;,this)" style="flex:1;padding:6px 8px;border-radius:6px;font-size:11.5px;font-weight:700;cursor:' + (Array.isArray(df.summon_list) && !x.canSummon ? 'not-allowed' : 'pointer') + ';border:1px solid ' + (x.canSummon ? '#2a8a5e' : 'var(--border)') + ';background:' + (x.canSummon ? '#1e3a8a' : 'var(--panel)') + ';color:' + (x.canSummon || !Array.isArray(df.summon_list) ? '#fff' : 'var(--muted)') + '">' + (x.canSummon || !Array.isArray(df.summon_list) ? ('🔮 Triệu hồi #' + x.sid) : 'Chưa đủ mảnh') + '</button>'
      +   qBtn
      + '</div>'
      + '</div>';
  }).join('') : '<div style="color:var(--muted);font-size:12px;padding:10px">Không tìm thấy rồng phù hợp.</div>';

  const qPills = sQueue.length
    ? sQueue.map((sid, i) => {
        const sp = BY_ID[parseInt(sid, 10)];
        return '<span onclick="handleToggleSummonQueue(&quot;' + sid + '&quot;)" title="Bấm để bỏ khỏi hàng đợi" style="cursor:pointer;background:rgba(245,158,11,.14);border:1px solid rgba(245,158,11,.4);color:#fbbf24;border-radius:5px;padding:1px 6px;font-size:11px">#' + (i + 1) + ' ' + sid + (sp ? ' ' + farmEsc(sp.name) : '') + ' ✕</span>';
      }).join('')
    : '<span style="color:var(--muted);font-size:11px">Chưa chọn loài nào (bấm "+ Hàng đợi" trên thẻ rồng bên dưới).</span>';

  const sumAutoLogs = (autoSt?.logs || []).filter(l => String(l).includes('[Triệu hồi')).slice(-3).reverse();
  const sumLogHtml = sumAutoLogs.length
    ? '<div style="font-size:11px;color:var(--muted);display:flex;flex-direction:column;gap:2px;padding:4px 8px;background:rgba(0,0,0,.18);border-radius:6px">' + sumAutoLogs.map(l => '<div>' + farmEsc(l) + '</div>').join('') + '</div>'
    : '';

  body.innerHTML = ''
    + '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:14px 16px;display:flex;flex-direction:column;gap:8px">'
    +   '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">'
    +     '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">'
    +       '<b style="font-size:15px;color:var(--gold)">🔮 Kho Mảnh &amp; Triệu Hồi (Summon)</b>'
    +       '<span class="pbar-pill" style="font-size:11px">🥚 Lò ấp: <b>' + hUsed + '/' + hMax + '</b></span>'
    +       '<span class="pbar-pill" style="font-size:11px">🪙 Vàng: <b>' + Number(pInfo.gold || 0).toLocaleString('en-US') + '</b></span>'
    +       '<span class="pbar-pill" style="font-size:11px">🔮 Đủ triệu hồi: <b style="color:var(--green)">' + readySumCnt + '</b></span>'
    +     '</div>'
    +   '</div>'
    +   jokerHappy.html
    +   '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;font-size:12px;padding:8px 10px;background:var(--inset);border:1px solid var(--border-subtle);border-radius:8px">'
    +     '<label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;font-weight:700"><input type="checkbox" ' + (sc.enabled ? 'checked' : '') + ' onchange="window.updateSummonCfg && window.updateSummonCfg({enabled:this.checked}); renderOrbsSubTab();"> 🤖 Auto Triệu Hồi</label>'
    +     '<select style="padding:3px 7px;font-size:11.5px" onchange="window.updateSummonCfg && window.updateSummonCfg({mode:this.value}); renderOrbsSubTab();">'
    +       '<option value="queue"' + (sc.mode === 'queue' ? ' selected' : '') + '>📋 Theo hàng đợi</option>'
    +       '<option value="unowned"' + (sc.mode === 'unowned' ? ' selected' : '') + '>🆕 Tự chọn chưa sở hữu</option>'
    +       '<option value="low_rarity"' + (sc.mode === 'low_rarity' ? ' selected' : '') + '>⬇️ Tự chọn bậc thấp trước</option>'
    +       '<option value="high_rarity"' + (sc.mode === 'high_rarity' ? ' selected' : '') + '>⬆️ Tự chọn bậc cao trước</option>'
    +     '</select>'
    +     '<label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer" title="Nếu tắt, chỉ triệu hồi khi đủ 100% mảnh thật (không tiêu Mảnh Vạn Năng)"><input type="checkbox" ' + (sc.allowJoker ? 'checked' : '') + ' onchange="window.updateSummonCfg && window.updateSummonCfg({allowJoker:this.checked})"> 🃏 Dùng Vạn Năng</label>'
    +     '<span style="display:inline-flex;align-items:center;gap:4px;color:var(--muted)">🥚 Chừa ô ấp: <select style="padding:3px 6px;font-size:11.5px" onchange="window.updateSummonCfg && window.updateSummonCfg({reserveHatchSlots:Number(this.value)||0})">'
    +       [0, 1, 2, 3].map(n => '<option value="' + n + '"' + (Number(sc.reserveHatchSlots || 0) === n ? ' selected' : '') + '>' + n + ' ô</option>').join('')
    +     '</select></span>'
    +     '<span style="display:inline-flex;align-items:center;gap:4px;color:var(--muted)">🪙 Giữ Vàng ≥ <input type="number" step="10000" min="0" value="' + (cfgAll.minGold || 0) + '" onchange="window.updateAutoBreedConfig && window.updateAutoBreedConfig({minGold:Math.max(0,Number(this.value)||0)})" style="width:84px;padding:3px 6px;font-size:11.5px;background:var(--panel);color:var(--text);border:1px solid var(--border);border-radius:6px"></span>'
    +     '<button type="button" class="breed-mini-btn" style="margin:0" onclick="handleRunSummonOnce(this)">⚡ Chạy 1 lần</button>'
    +   '</div>'
    +   (sc.mode === 'queue' ? '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:5px;font-size:11.5px"><span style="color:var(--muted)">📋 Hàng đợi:</span>' + qPills + '</div>' : '')
    +   sumLogHtml
    +   '<div id="orbs-action-msg" style="font-size:12px;min-height:16px">' + prevMsg + '</div>'
    + '</div>'
    + '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:14px 16px;display:flex;flex-direction:column;gap:10px">'
    +   '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">'
    +     '<b style="font-size:14px;color:var(--gold-light)">🥚 Danh sách mảnh triệu hồi — ' + sumShown.length + '/' + sumList.length + ' loài</b>'
    +     '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">'
    +       '<input id="orb-sum-search" type="text" value="' + farmEsc(sumQ) + '" oninput="renderOrbsSubTab()" placeholder="Tìm #mã hoặc tên loài..." style="min-width:170px;background:var(--inset);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:5px 9px;font-size:12px">'
    +       '<select id="orb-sum-rar" onchange="renderOrbsSubTab()" style="background:var(--inset);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:5px 9px;font-size:12px">' + rarOpts(sumRar) + '</select>'
    +       '<label style="display:inline-flex;align-items:center;gap:4px;font-size:12px;cursor:pointer"><input id="orb-sum-ready" type="checkbox"' + (sumReadyOnly ? ' checked' : '') + ' onchange="renderOrbsSubTab()"> ⭐ Đủ triệu hồi</label>'
    +       '<label style="display:inline-flex;align-items:center;gap:4px;font-size:12px;cursor:pointer"><input id="orb-sum-unowned" type="checkbox"' + (sumUnowned ? ' checked' : '') + ' onchange="renderOrbsSubTab()"> 🆕 Chưa sở hữu</label>'
    +     '</div>'
    +   '</div>'
    +   '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px">' + sumCardsHtml + '</div>'
    + '</div>';

  if (activeId === 'orb-sum-search') {
    const el = document.getElementById(activeId);
    if (el) { el.focus(); if (selStart != null) el.setSelectionRange(selStart, selEnd); }
  }
};

window.renderSkillsTab = function() {
  const body = document.getElementById('skills-body');
  if (!body) return;
  const skillMap = new Map();
  const elemNames = new Map();

  (DATA.dragons || []).forEach(d => {
    (d.elements || []).forEach(elStr => {
      const m = String(elStr || '').trim().match(/^(\\S+)\\s+(.+)$/);
      if (m && !elemNames.has(m[1])) elemNames.set(m[1], m[2]);
    });
    (d.skills || []).forEach(s => {
      if (!s || (!s.id && !s.name)) return;
      const key = 'ACT:' + (s.id || s.name);
      const em = s.emoji || '✨';
      if (!skillMap.has(key)) {
        skillMap.set(key, {
          kind: s.isSignature ? 'signature' : 'active',
          id: s.id || '',
          name: s.name || s.id || '',
          power: Number(s.power) || 0,
          cooldown: Number(s.cooldown) || 0,
          emoji: em,
          elemLabel: (em === '✨' && !elemNames.has(em)) ? '✨ Khác' : (em + ' ' + (elemNames.get(em) || ('Hệ ' + em))),
          color: s.color || 'var(--gold)',
          description: s.description || '',
          archetype: '',
          dragons: [],
        });
      }
      skillMap.get(key).dragons.push(d);
    });
    if (d.passive && (d.passive.id || d.passive.name)) {
      const p = d.passive;
      const key = 'PAS:' + (p.id || p.name);
      if (!skillMap.has(key)) {
        skillMap.set(key, {
          kind: 'passive',
          id: p.id || '',
          name: p.name || p.id || '',
          power: 0,
          cooldown: 0,
          emoji: '🛡️',
          elemLabel: '🛡️ Nội tại',
          color: '#a78bfa',
          description: p.description || '',
          archetype: p.archetype || '',
          dragons: [],
        });
      }
      skillMap.get(key).dragons.push(d);
    }
  });

  SYNERGY_CATALOG.forEach(syn => {
    skillMap.set('SYN:' + syn.id, {
      kind: 'synergy',
      id: syn.id,
      name: syn.label,
      power: 0,
      cooldown: 0,
      emoji: syn.emoji,
      elemLabel: '🤝 Synergy',
      color: syn.color,
      description: syn.summary,
      archetype: syn.requirement,
      dragons: [],
    });
  });

  const allSkills = Array.from(skillMap.values());
  const skSearchEl = document.getElementById('sk-search');
  const skKeepFocus = !!(skSearchEl && document.activeElement === skSearchEl);
  const skSelStart = skKeepFocus ? skSearchEl.selectionStart : null;
  const skSelEnd = skKeepFocus ? skSearchEl.selectionEnd : null;
  const q = (skSearchEl?.value || '').trim().toLowerCase();
  const skType = document.getElementById('sk-type')?.value || '';
  const skElem = document.getElementById('sk-elem')?.value || '';
  const skCounterEl = document.getElementById('sk-counter-el')?.value || '';
  const skGroup = document.getElementById('sk-group')?.value || 'none';
  const skSort = document.getElementById('sk-sort')?.value || 'power';
  const kindRank = { active: 0, signature: 1, passive: 2, synergy: 3 };
  const kindTitle = { active: '⚡ Chiêu Thường', signature: '✨ Chiêu Signature', passive: '🛡️ Nội Tại (Passive)', synergy: '🤝 Synergy Đội Hình' };

  const filtered = allSkills.filter(s => {
    if (skType && s.kind !== skType) return false;
    if (skElem && s.emoji !== skElem) return false;
    if (skCounterEl) {
      if (s.kind === 'passive' || s.kind === 'synergy') return false;
      const elKey = getSkillElementKey(s);
      if (!elKey || getMultiplier(elKey, skCounterEl) !== 2) return false;
    }
    if (q) {
      const dTxt = s.dragons.map(d => d.code + ' ' + d.name).join(' ');
      const txt = (s.id + ' ' + s.name + ' ' + s.description + ' ' + s.archetype + ' ' + dTxt).toLowerCase();
      if (!txt.includes(q)) return false;
    }
    return true;
  }).sort((a, b) => {
    if (skSort === 'elem') return String(a.elemLabel).localeCompare(String(b.elemLabel)) || (b.power - a.power);
    if (skSort === 'type') return ((kindRank[a.kind] ?? 9) - (kindRank[b.kind] ?? 9)) || (b.power - a.power);
    if (skSort === 'id') return String(a.id || a.name).localeCompare(String(b.id || b.name));
    if (skSort === 'dragons') return (b.dragons.length - a.dragons.length) || (b.power - a.power);
    if (skSort === 'cd') return (a.cooldown - b.cooldown) || (b.power - a.power);
    return (b.power - a.power) || ((kindRank[a.kind] ?? 9) - (kindRank[b.kind] ?? 9)) || String(a.id || '').localeCompare(String(b.id || ''));
  });

  const sigCnt = allSkills.filter(s => s.kind === 'signature').length;
  const actCnt = allSkills.filter(s => s.kind === 'active').length;
  const pasCnt = allSkills.filter(s => s.kind === 'passive').length;
  const synCnt = allSkills.filter(s => s.kind === 'synergy').length;
  const uniqueElems = Array.from(new Set(allSkills.filter(s => s.kind !== 'synergy').map(s => s.emoji)));
  const elemOpts = '<option value=""' + (skElem === '' ? ' selected' : '') + '>Tất cả Hệ / Nguyên tố</option>' + uniqueElems.map(em => {
    const lbl = em === '🛡️' ? '🛡️ Nội tại' : (em + ' ' + (elemNames.get(em) || ('Hệ ' + em)));
    return '<option value="' + farmEsc(em) + '"' + (skElem === em ? ' selected' : '') + '>' + farmEsc(lbl) + '</option>';
  }).join('');

  const renderSkillCard = (s) => {
    const typeBadge = s.kind === 'signature'
      ? '<span style="background:rgba(245,158,11,.18);border:1px solid rgba(245,158,11,.5);color:#fcd34d;padding:1px 6px;border-radius:10px;font-size:10px;font-weight:700">✨ Signature</span>'
      : (s.kind === 'passive'
        ? '<span style="background:rgba(167,139,250,.18);border:1px solid rgba(167,139,250,.5);color:#ddd6fe;padding:1px 6px;border-radius:10px;font-size:10px;font-weight:700">🛡️ Nội tại</span>'
        : (s.kind === 'synergy'
          ? '<span style="background:rgba(16,185,129,.18);border:1px solid rgba(52,211,153,.55);color:#6ee7b7;padding:1px 6px;border-radius:10px;font-size:10px;font-weight:700">🤝 Synergy</span>'
          : '<span style="background:rgba(56,189,248,.12);border:1px solid rgba(56,189,248,.35);color:#7dd3fc;padding:1px 6px;border-radius:10px;font-size:10px">⚡ Thường</span>'));
    const statsLine = s.kind === 'synergy'
      ? '<span style="color:var(--gold-light);font-size:11px">Điều kiện: <b>' + farmEsc(s.archetype) + '</b></span>'
      : (s.kind === 'passive'
        ? (s.archetype ? '<span style="color:var(--muted);font-size:11px">Nhóm: <b>' + farmEsc(s.archetype) + '</b></span>' : '')
        : '<span style="font-size:11.5px;color:var(--gold)">⚔️ Power: <b>' + s.power + '</b></span><span style="font-size:11.5px;color:var(--accent)">⏳ CD: <b>' + s.cooldown + '</b> lượt</span>');
    const elKey = (s.kind !== 'passive' && s.kind !== 'synergy') ? getSkillElementKey(s) : '';
    const elMeta = elKey ? ELEM_BY_KEY[elKey] : null;
    const counterLine = (elMeta && Array.isArray(elMeta.strong))
      ? '<div style="font-size:11px;display:flex;flex-direction:column;gap:2px">'
        + '<div><span style="color:#6ee7b7;font-weight:700">⚔️ Đánh 2x:</span> ' + (elMeta.strong.map(elemLabel).join(' • ') || '—') + '</div>'
        + '<div><span style="color:#fca5a5;font-weight:700">🛡️ Kháng 0.5x:</span> ' + elemLabel(elKey) + '</div>'
        + '</div>'
      : '';
    return '<div style="background:var(--inset);border:1px solid ' + (s.kind === 'signature' ? 'rgba(245,158,11,.35)' : 'var(--border)') + ';border-radius:9px;padding:11px 12px;display:flex;flex-direction:column;gap:6px">'
      + '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px">'
      +   '<div style="font-size:13px;font-weight:700;color:var(--text)">' + farmEsc(s.emoji) + ' ' + farmEsc(s.name) + (s.id ? ' <span style="font-size:10.5px;color:var(--muted);font-weight:500">[' + farmEsc(s.id) + ']</span>' : '') + '</div>'
      +   typeBadge
      + '</div>'
      + (statsLine ? '<div style="display:flex;align-items:center;gap:12px">' + statsLine + '</div>' : '')
      + '<div style="font-size:12px;color:var(--muted);line-height:1.45">' + farmEsc(s.description || 'Chưa có mô tả.') + '</div>'
      + counterLine
      + '</div>';
  };

  let contentHtml = '';
  if (!filtered.length) {
    contentHtml = '<div style="color:var(--muted);padding:14px">Không tìm thấy skill nào khớp bộ lọc.</div>';
  } else if (skGroup === 'elem' || skGroup === 'type') {
    const groups = new Map();
    filtered.forEach(s => {
      const gk = skGroup === 'elem' ? s.elemLabel : (kindTitle[s.kind] || s.kind);
      if (!groups.has(gk)) groups.set(gk, []);
      groups.get(gk).push(s);
    });
    contentHtml = Array.from(groups.entries()).map(([gk, list]) =>
      '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:12px 14px;display:flex;flex-direction:column;gap:10px">'
      + '<div style="font-size:13.5px;font-weight:700;color:var(--gold-light)">' + farmEsc(gk) + ' (' + list.length + ')</div>'
      + '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:10px">' + list.map(renderSkillCard).join('') + '</div>'
      + '</div>'
    ).join('');
  } else {
    contentHtml = '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:10px">' + filtered.map(renderSkillCard).join('') + '</div>';
  }

  body.innerHTML = '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:14px 16px;display:flex;flex-direction:column;gap:10px">'
    + '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">'
    +   '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">'
    +     '<b style="font-size:15px;color:var(--gold)">✨ Skill, Nội Tại &amp; Synergy</b>'
    +     '<span class="pbar-pill" style="font-size:11px">⚡ Thường: <b>' + actCnt + '</b></span>'
    +     '<span class="pbar-pill" style="font-size:11px">✨ Signature: <b>' + sigCnt + '</b></span>'
    +     '<span class="pbar-pill" style="font-size:11px">🛡️ Nội tại: <b>' + pasCnt + '</b></span>'
    +     '<span class="pbar-pill" style="font-size:11px">🤝 Synergy: <b>' + synCnt + '</b></span>'
    +     '<span class="pbar-pill" style="font-size:11px">🔍 Đang hiện: <b>' + filtered.length + '</b></span>'
    +   '</div>'
    + '</div>'
    + '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">'
    +   '<input id="sk-search" type="text" value="' + farmEsc(q) + '" oninput="renderSkillsTab()" placeholder="Tìm tên skill, mã (FL1), hiệu ứng (hồi máu, choáng...), hoặc tên rồng..." style="flex:1;min-width:200px;background:var(--inset);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:6px 10px;font-size:12px">'
    +   '<select id="sk-type" onchange="renderSkillsTab()" style="background:var(--inset);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:6px 10px;font-size:12px">'
    +     '<option value=""' + (skType === '' ? ' selected' : '') + '>Tất cả loại (' + allSkills.length + ')</option>'
    +     '<option value="active"' + (skType === 'active' ? ' selected' : '') + '>⚡ Chiêu thường (' + actCnt + ')</option>'
    +     '<option value="signature"' + (skType === 'signature' ? ' selected' : '') + '>✨ Signature (' + sigCnt + ')</option>'
    +     '<option value="passive"' + (skType === 'passive' ? ' selected' : '') + '>🛡️ Nội tại (' + pasCnt + ')</option>'
    +     '<option value="synergy"' + (skType === 'synergy' ? ' selected' : '') + '>🤝 Synergy (' + synCnt + ')</option>'
    +   '</select>'
    +   '<select id="sk-elem" onchange="renderSkillsTab()" style="background:var(--inset);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:6px 10px;font-size:12px">' + elemOpts + '</select>'
    +   '<select id="sk-counter-el" onchange="renderSkillsTab()" style="background:var(--inset);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:6px 10px;font-size:12px">'
    +     '<option value=""' + (skCounterEl === '' ? ' selected' : '') + '>Khắc 2x vào hệ: Tất cả</option>'
    +     ELEM_META.map(m => '<option value="' + farmEsc(m.key) + '"' + (skCounterEl === m.key ? ' selected' : '') + '>⚔️ Khắc 2x: ' + farmEsc(m.emoji + ' ' + m.key) + '</option>').join('')
    +   '</select>'
    +   '<select id="sk-group" onchange="renderSkillsTab()" style="background:var(--inset);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:6px 10px;font-size:12px">'
    +     '<option value="none"' + (skGroup === 'none' ? ' selected' : '') + '>Group: Không nhóm</option>'
    +     '<option value="elem"' + (skGroup === 'elem' ? ' selected' : '') + '>Group: Theo Hệ</option>'
    +     '<option value="type"' + (skGroup === 'type' ? ' selected' : '') + '>Group: Theo Loại</option>'
    +   '</select>'
    +   '<select id="sk-sort" onchange="renderSkillsTab()" style="background:var(--inset);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:6px 10px;font-size:12px">'
    +     '<option value="power"' + (skSort === 'power' ? ' selected' : '') + '>Sắp xếp: Power cao → thấp</option>'
    +     '<option value="elem"' + (skSort === 'elem' ? ' selected' : '') + '>Sắp xếp: Theo Hệ</option>'
    +     '<option value="type"' + (skSort === 'type' ? ' selected' : '') + '>Sắp xếp: Theo Loại</option>'
    +     '<option value="id"' + (skSort === 'id' ? ' selected' : '') + '>Sắp xếp: Mã Skill (A→Z)</option>'
    +     '<option value="cd"' + (skSort === 'cd' ? ' selected' : '') + '>Sắp xếp: Cooldown thấp → cao</option>'
    +     '<option value="dragons"' + (skSort === 'dragons' ? ' selected' : '') + '>Sắp xếp: Nhiều rồng dùng nhất</option>'
    +   '</select>'
    + '</div>'
    + '</div>'
    + contentHtml;
  if (skKeepFocus) {
    const ns = document.getElementById('sk-search');
    if (ns) { ns.focus(); if (skSelStart != null) ns.setSelectionRange(skSelStart, skSelEnd); }
  }
};

window._squadEditor = { mode: 'arena', arena: null, campaign: null, compareBanner: '', strat: 'top' };

function getOwnedUidPool() {
  const byUid = new Map();
  const comb = window.__PORTAL_COMBAT__ || {};
  const df = window.__PORTAL_DRAGONS_FULL__ || {};
  (comb.squad_dragons || []).forEach(sd => {
    if (!sd?.dragon_uid) return;
    const sid = parseInt(String(sd.species_id || '').replace(/[^\\d]/g, ''), 10);
    byUid.set(sd.dragon_uid, {
      dragon_uid: sd.dragon_uid,
      speciesId: sid,
      name_vi: sd.name_vi || BY_ID[sid]?.name || ('#' + sid),
      level: Number(sd.level || 1),
      stars: Number(sd.stars || 0),
      cp: Number(sd.cp || 0),
      hp: Number(sd.hp || 0),
      atk: Number(sd.atk || 0),
      spd: Number(sd.spd || 0),
      banned: !!sd.banned,
      sprite: sd.sprite || BY_ID[sid]?.avatarPath || '',
      skills: null,
      skill_levels: [],
    });
  });
  (df.dragons || []).forEach(d => {
    if (!d?.dragon_uid) return;
    const sid = parseInt(String(d.species_id || '').replace(/[^\\d]/g, ''), 10);
    const prev = byUid.get(d.dragon_uid) || {};
    byUid.set(d.dragon_uid, Object.assign({}, prev, {
      dragon_uid: d.dragon_uid,
      speciesId: sid,
      name_vi: d.name_display || d.name_vi || prev.name_vi || BY_ID[sid]?.name || ('#' + sid),
      level: Number(d.effective_level || d.level || prev.level || 1),
      stars: Number(d.stars ?? prev.stars ?? 0),
      cp: Number(prev.cp || d.power || 0),
      hp: Number(prev.hp || d.stats?.hp || 0),
      atk: Number(prev.atk || d.stats?.atk || 0),
      spd: Number(prev.spd || d.stats?.spd || 0),
      crit_pct: Number(d.crit_pct || 0) + Number(d.guild_crit_add || 0),
      perks: Array.isArray(d.perks) ? d.perks : (prev.perks || []),
      is_resonant: !!(d.is_resonant || prev.is_resonant),
      rank_label: d.rank?.short_label || d.rank?.name_vi || prev.rank_label || '',
      banned: !!prev.banned,
      sprite: prev.sprite || d.sprite || BY_ID[sid]?.avatarPath || '',
      skills: Array.isArray(d.skills) ? d.skills : null,
      skill_levels: Array.isArray(d.skill_levels) ? d.skill_levels : [],
    }));
  });
  const list = Array.from(byUid.values()).sort((a, b) => (b.cp - a.cp) || (b.level - a.level));
  const map = new Map();
  list.forEach(x => map.set(x.dragon_uid, x));
  return { list, map };
}

function normalizeSquadsObj(raw) {
  const out = { '1': {}, '2': {}, '3': {} };
  if (!raw) return out;
  if (Array.isArray(raw)) {
    raw.forEach((sq, idx) => {
      if (!sq) return;
      const k = String(sq.squad_index || (idx + 1));
      if (!out[k]) return;
      if (Array.isArray(sq.slots)) {
        sq.slots.forEach((sl, sIdx) => {
          const uid = typeof sl === 'string' ? sl : sl?.dragon_uid;
          const sk = String(sl?.slot_index || (sIdx + 1));
          if (uid) out[k][sk] = uid;
        });
      } else if (typeof sq === 'object') {
        ['1', '2', '3'].forEach(sk => { if (sq[sk]) out[k][sk] = sq[sk]; });
      }
    });
    return out;
  }
  if (typeof raw === 'object') {
    ['1', '2', '3'].forEach(k => {
      const sq = raw[k];
      if (!sq) return;
      if (Array.isArray(sq)) {
        sq.forEach((sl, sIdx) => {
          const uid = typeof sl === 'string' ? sl : sl?.dragon_uid;
          const sk = String(sl?.slot_index || (sIdx + 1));
          if (uid) out[k][sk] = uid;
        });
      } else if (typeof sq === 'object') {
        ['1', '2', '3'].forEach(sk => { if (sq[sk]) out[k][sk] = sq[sk]; });
      }
    });
  }
  return out;
}

function getServerSquadsForMode(mode) {
  const cache = window.__PORTAL_SQUADS_CACHE__?.[mode];
  if (cache && typeof cache === 'object') {
    const out = normalizeSquadsObj(cache);
    if (Object.values(out).some(t => Object.values(t).some(Boolean))) return out;
  }
  const arenaRaw = window.__PORTAL_COMBAT__?.arena?.squads || window.__PORTAL_COMBAT__?.squads;
  if (mode === 'arena' && arenaRaw) {
    return normalizeSquadsObj(arenaRaw);
  }
  const campRaw = window.__PORTAL_CAMPAIGN__?.squads_out || window.__PORTAL_CAMPAIGN__?.squads;
  if (mode === 'campaign' && campRaw) {
    return normalizeSquadsObj(campRaw);
  }
  const out = { '1': {}, '2': {}, '3': {} };
  if (mode === 'campaign' && window.__PORTAL_TEAM_SLOTS__) {
    out['1'] = Object.assign({}, window.__PORTAL_TEAM_SLOTS__);
  }
  return out;
}

function ensureSquadEditorState(mode) {
  const cur = window._squadEditor[mode];
  const hasAny = cur && ['1', '2', '3'].some(k => cur[k] && Object.values(cur[k]).some(Boolean));
  if (!cur || !hasAny) {
    window._squadEditor[mode] = getServerSquadsForMode(mode);
  }
  return window._squadEditor[mode];
}

function analyzeSquadTrio(uids, uidMap, ctx) {
  const insts = uids.map(u => uidMap.get(u)).filter(Boolean);
  const speciesList = insts.map(x => BY_ID[x.speciesId]).filter(Boolean);
  const totalCp = insts.reduce((s, x) => s + (x.cp || 0), 0);
  const totalHp = insts.reduce((s, x) => s + (x.hp || 0), 0);
  const totalAtk = insts.reduce((s, x) => s + (x.atk || 0), 0);
  const avgSpd = insts.length ? Math.round(insts.reduce((s, x) => s + (x.spd || 0), 0) / insts.length) : 0;
  const syns = calcTeamSynergies(speciesList);
  const prefSyn = getPreferredSynergies();
  let prefBonus = 0;
  if (prefSyn.size) {
    (syns.list || []).forEach(sn => {
      if (matchesPreferredSynergy(sn.id, prefSyn)) prefBonus += 8000;
    });
    if (speciesList.length < 3) {
      const reqElems = getPreferredSynergyReqElems(prefSyn);
      if (reqElems.size) {
        speciesList.forEach(d => {
          if ((d.elementKeys || []).some(e => reqElems.has(e))) prefBonus += 650;
        });
      }
    }
  }
  const atkCov = new Set();
  const weakCnt = {};
  speciesList.forEach(d => {
    getOffenseTargets(getDragonAttackElements(d)).forEach(e => atkCov.add(e));
    getWeaknesses(d.primaryElement).forEach(w => { weakCnt[w] = (weakCnt[w] || 0) + 1; });
  });
  const sharedWeaks = Object.keys(weakCnt).filter(k => weakCnt[k] >= 2);
  let score = totalCp + syns.totalAiWeight * 1.15 + prefBonus + atkCov.size * 240 - sharedWeaks.length * 600;
  if (ctx?.campCounters?.size) {
    speciesList.forEach(d => {
      if ((d.elementKeys || []).some(e => ctx.campCounters.has(e))) score += 650;
    });
  }
  if (!(ctx && ctx.noShieldHeal)) {
    const roles = new Set();
    speciesList.forEach(d => getDragonEffects(d).matched.forEach(r => roles.add(r)));
    if (roles.has('heal')) score += 450;
    if (roles.has('shield')) score += 450;
  }
  return { insts, speciesList, totalCp, totalHp, totalAtk, avgSpd, syns, atkCovCount: atkCov.size, sharedWeaks, score };
}

window.uiSwitchSquadMode = function(mode) {
  window._squadEditor.mode = mode === 'campaign' ? 'campaign' : 'arena';
  window._squadEditor.compareBanner = '';
  ensureSquadEditorState(window._squadEditor.mode);
  renderSquadsTab();
};

window.uiResetSquadsFromServer = function() {
  const m = window._squadEditor.mode || 'arena';
  window._squadEditor[m] = getServerSquadsForMode(m);
  window._squadEditor.compareBanner = '';
  renderSquadsTab();
};

window.uiChangeSquadSlot = function(sqIdx, slotIdx, newUid) {
  const m = window._squadEditor.mode || 'arena';
  const sq = ensureSquadEditorState(m);
  const sk = String(sqIdx), sl = String(slotIdx);
  const oldUid = sq[sk]?.[sl] || '';
  if (newUid) {
    ['1', '2', '3'].forEach(k => {
      ['1', '2', '3'].forEach(s => {
        if (sq[k] && sq[k][s] === newUid && !(k === sk && s === sl)) {
          sq[k][s] = oldUid;
        }
      });
    });
  }
  if (!sq[sk]) sq[sk] = {};
  sq[sk][sl] = newUid || '';
  window._squadEditor.compareBanner = '';
  renderSquadsTab();
};

window.uiSwapWholeSquads = function(t1, t2) {
  const m = window._squadEditor.mode || 'arena';
  const sq = ensureSquadEditorState(m);
  const tmp = Object.assign({}, sq[String(t1)] || {});
  sq[String(t1)] = Object.assign({}, sq[String(t2)] || {});
  sq[String(t2)] = tmp;
  window._squadEditor.compareBanner = '';
  renderSquadsTab();
};

window.uiChangeSquadMinTier = function(val) {
  window._squadEditor.minTier = val || '';
  try { localStorage.setItem('dragon_sq_mintier', window._squadEditor.minTier); } catch {}
};

window.uiBuildStrongestSquads = function() {
  const m = window._squadEditor.mode || 'arena';
  const stratEl = document.getElementById('sq-strong-strat');
  const strat = stratEl ? stratEl.value : (window._squadEditor.strat || 'top');
  window._squadEditor.strat = strat;
  const minTierEl = document.getElementById('sq-mintier');
  const minTier = minTierEl ? minTierEl.value : (window._squadEditor.minTier || '');
  window._squadEditor.minTier = minTier;
  const minTierRank = minTier ? tierIdx(minTier) : -1;
  const { list, map } = getOwnedUidPool();
  const ctx = getBattleContextMeta(m);
  const avail = list.filter(x => {
    const r = String(x.rarity || BY_ID[x.speciesId]?.tier || '').toUpperCase();
    if (minTierRank >= 0 && tierIdx(r) < minTierRank) return false;
    if (m === 'arena' && (x.banned || (ctx.noHeroics && r === 'H'))) return false;
    return true;
  });
  const isMythicUid = (u) => {
    const it = map.get(u);
    return String(it?.rarity || BY_ID[it?.speciesId]?.tier || '').toUpperCase() === 'M';
  };
  const countMythicUids = (uids) => uids.reduce((c, u) => c + (isMythicUid(u) ? 1 : 0), 0);
  const numTeams = m === 'arena' ? 3 : Math.min(3, Math.max(1, Math.floor(avail.length / 3)));
  if (avail.length < 3) {
    window._squadEditor.compareBanner = '⚠️ Chưa đủ 3 rồng sở hữu' + (minTier ? ' (bậc từ ' + minTier + ' trở lên)' : '') + ' để xếp đội hình.';
    renderSquadsTab();
    return;
  }

  const prevServer = getServerSquadsForMode(m);
  let prevCp = 0, prevSyn = 0;
  for (let ti = 1; ti <= numTeams; ti++) {
    const a = analyzeSquadTrio(Object.values(prevServer[String(ti)] || {}), map, ctx);
    prevCp += a.totalCp;
    prevSyn += a.syns.list.length;
  }

  const prefSyn = getPreferredSynergies();
  const prefElems = getPreferredSynergyReqElems(prefSyn);
  const pickBestUidTrio = (pool) => {
    let top = pool.slice(0, Math.min(18, pool.length));
    if (prefElems.size && pool.length > 18) {
      const extra = pool.slice(18).filter(x => (BY_ID[x.speciesId]?.elementKeys || []).some(e => prefElems.has(e))).slice(0, 6);
      if (extra.length) top = top.concat(extra);
    }
    if (top.length <= 3) return top.map(x => x.dragon_uid);
    let best = [top[0].dragon_uid, top[1].dragon_uid, top[2].dragon_uid];
    let bestSc = -Infinity;
    for (let i = 0; i < top.length; i++) {
      for (let j = i + 1; j < top.length; j++) {
        for (let k = j + 1; k < top.length; k++) {
          if (ctx.maxMythicPerTeam < 99 && countMythicUids([top[i].dragon_uid, top[j].dragon_uid, top[k].dragon_uid]) > ctx.maxMythicPerTeam) continue;
          const an = analyzeSquadTrio([top[i].dragon_uid, top[j].dragon_uid, top[k].dragon_uid], map, ctx);
          if (an.score > bestSc) { bestSc = an.score; best = [top[i].dragon_uid, top[j].dragon_uid, top[k].dragon_uid]; }
        }
      }
    }
    return best;
  };

  let teamsUids = [];
  if (numTeams === 1) {
    teamsUids = [pickBestUidTrio(avail)];
  } else if (strat === 'balanced') {
    const tArr = [[], [], []];
    const used = new Set();
    const sorted = avail.slice();
    while (sorted.length && tArr.some(t => t.length < 3)) {
      const order = [0, 1, 2].sort((a, b) => {
        if (tArr[a].length !== tArr[b].length) return tArr[a].length - tArr[b].length;
        return analyzeSquadTrio(tArr[a], map, ctx).totalCp - analyzeSquadTrio(tArr[b], map, ctx).totalCp;
      });
      const ti = order.find(idx => tArr[idx].length < 3);
      if (ti === undefined) break;
      let bestIdx = 0, bestGain = -Infinity;
      const lim = Math.min(prefSyn.size ? 18 : 9, sorted.length);
      for (let r = 0; r < lim; r++) {
        if (ctx.maxMythicPerTeam < 99 && isMythicUid(sorted[r].dragon_uid) && countMythicUids(tArr[ti]) >= ctx.maxMythicPerTeam) continue;
        const scBefore = analyzeSquadTrio(tArr[ti], map, ctx).score;
        const scAfter = analyzeSquadTrio(tArr[ti].concat([sorted[r].dragon_uid]), map, ctx).score;
        if (scAfter - scBefore > bestGain) { bestGain = scAfter - scBefore; bestIdx = r; }
      }
      const picked = sorted.splice(bestIdx, 1)[0];
      if (!used.has(picked.dragon_uid)) { tArr[ti].push(picked.dragon_uid); used.add(picked.dragon_uid); }
    }
    let swapped = true;
    for (let p = 0; p < 3 && swapped; p++) {
      swapped = false;
      for (let t1 = 0; t1 < 3; t1++) {
        for (let t2 = t1 + 1; t2 < 3; t2++) {
          for (let i = 0; i < tArr[t1].length; i++) {
            for (let j = 0; j < tArr[t2].length; j++) {
              if (ctx.maxMythicPerTeam < 99) {
                const nt1 = tArr[t1].map((u, idx) => idx === i ? tArr[t2][j] : u);
                const nt2 = tArr[t2].map((u, idx) => idx === j ? tArr[t1][i] : u);
                if (countMythicUids(nt1) > ctx.maxMythicPerTeam || countMythicUids(nt2) > ctx.maxMythicPerTeam) continue;
              }
              const oldSum = analyzeSquadTrio(tArr[t1], map, ctx).score + analyzeSquadTrio(tArr[t2], map, ctx).score;
              const tmp = tArr[t1][i]; tArr[t1][i] = tArr[t2][j]; tArr[t2][j] = tmp;
              const newSum = analyzeSquadTrio(tArr[t1], map, ctx).score + analyzeSquadTrio(tArr[t2], map, ctx).score;
              if (newSum > oldSum + 50) swapped = true;
              else { tArr[t2][j] = tArr[t1][i]; tArr[t1][i] = tmp; }
            }
          }
        }
      }
    }
    teamsUids = tArr;
  } else {
    let rem = avail.slice();
    for (let ti = 0; ti < 3; ti++) {
      if (rem.length < 3) break;
      const trio = pickBestUidTrio(rem);
      teamsUids.push(trio);
      const uSet = new Set(trio);
      rem = rem.filter(x => !uSet.has(x.dragon_uid));
    }
  }

  const nextObj = { '1': {}, '2': {}, '3': {} };
  teamsUids.forEach((trio, ti) => {
    trio.forEach((u, si) => { nextObj[String(ti + 1)][String(si + 1)] = u; });
  });
  window._squadEditor[m] = nextObj;

  let newCp = 0, newSyn = 0;
  for (let ti = 1; ti <= numTeams; ti++) {
    const a = analyzeSquadTrio(Object.values(nextObj[String(ti)] || {}), map, ctx);
    newCp += a.totalCp;
    newSyn += a.syns.list.length;
  }
  const diffCp = newCp - prevCp;
  window._squadEditor.compareBanner = '🏆 Đã tạo Đội Hình Mạnh Nhất (' + (m === 'arena' ? 'Arena 3×3' : 'Campaign 1×3') + '): '
    + 'Server <b>' + prevCp.toLocaleString() + ' CP</b> (' + prevSyn + ' Synergy) → Đề xuất <b style="color:var(--green)">' + newCp.toLocaleString() + ' CP</b> (' + newSyn + ' Synergy • ' + (diffCp >= 0 ? '+' : '') + diffCp.toLocaleString() + ' CP). Bấm <b>💾 Lưu lên Portal</b> để áp dụng!';
  renderSquadsTab();
};

window.uiSaveSquadsEditor = async function(btn) {
  if (typeof window.saveExactSquadsToPortal !== 'function') return;
  const m = window._squadEditor.mode || 'arena';
  const sq = ensureSquadEditorState(m);
  const numTeams = 3;
  const used = new Set();
  for (let t = 1; t <= numTeams; t++) {
    const slotVals = [1, 2, 3].map(s => sq[String(t)]?.[String(s)] || '');
    const filled = slotVals.filter(Boolean).length;
    if (m === 'arena' || t === 1) {
      if (filled < 3) {
        const emptySlot = slotVals.findIndex(v => !v) + 1;
        const el = document.getElementById('squads-save-msg');
        if (el) el.innerHTML = '<span style="color:var(--red)">❌ Đội #' + t + ' Slot #' + emptySlot + ' đang trống!</span>';
        return;
      }
    } else if (filled > 0 && filled < 3) {
      const emptySlot = slotVals.findIndex(v => !v) + 1;
      const el = document.getElementById('squads-save-msg');
      if (el) el.innerHTML = '<span style="color:var(--red)">❌ Đội #' + t + ' chưa đủ 3 rồng (Slot #' + emptySlot + ' trống)!</span>';
      return;
    }
    for (let s = 1; s <= 3; s++) {
      const u = sq[String(t)]?.[String(s)];
      if (!u) continue;
      if (used.has(u)) {
        const el = document.getElementById('squads-save-msg');
        if (el) el.innerHTML = '<span style="color:var(--red)">❌ Có rồng bị trùng giữa các slot!</span>';
        return;
      }
      used.add(u);
    }
  }
  const orig = btn.textContent;
  btn.disabled = true; btn.textContent = '⏳ Đang lưu...';
  const msgEl = document.getElementById('squads-save-msg');
  try {
    const res = await window.saveExactSquadsToPortal(m, sq);
    if (msgEl) {
      msgEl.innerHTML = res.ok
        ? '<span style="color:var(--green)">✅ ' + farmEsc(res.message) + '</span>'
        : '<span style="color:var(--red)">❌ ' + farmEsc(res.error) + '</span>';
    }
  } finally {
    btn.disabled = false; btn.textContent = orig;
  }
};

window.uiSquadSwapSkill = async function(btn) {
  if (typeof window.swapDragonSkill !== 'function') return;
  const uid = btn.getAttribute('data-uid');
  const slot = parseInt(btn.getAttribute('data-slot') || '0', 10);
  const sel = btn.parentElement?.querySelector('.sq-skill-sel');
  const newId = sel ? sel.value : '';
  if (!uid || !newId) return;
  const orig = btn.textContent;
  btn.disabled = true; btn.textContent = '⏳';
  try {
    const res = await window.swapDragonSkill(uid, slot, newId);
    const msgEl = document.getElementById('squads-save-msg');
    if (msgEl) {
      msgEl.innerHTML = res.ok
        ? '<span style="color:var(--green)">✅ ' + farmEsc(res.message) + '</span>'
        : '<span style="color:var(--red)">❌ ' + farmEsc(res.error) + '</span>';
    }
  } finally {
    btn.disabled = false; btn.textContent = orig;
  }
};

window.loadCounterTeamsToSquadsManager = function() {
  const teams = window._lastCounterTeams || [];
  if (!teams.length) return;
  const mode = (document.getElementById('ct-battle-mode')?.value === 'arena' && teams.length >= 3) ? 'arena' : 'campaign';
  const { list } = getOwnedUidPool();
  if (!list.length) return;
  const used = new Set();
  const nextObj = { '1': {}, '2': {}, '3': {} };
  teams.slice(0, mode === 'arena' ? 3 : 1).forEach((trio, ti) => {
    (trio || []).slice(0, 3).forEach((d, si) => {
      const found = list.find(x => x.speciesId === d?.id && !used.has(x.dragon_uid));
      if (found) {
        used.add(found.dragon_uid);
        nextObj[String(ti + 1)][String(si + 1)] = found.dragon_uid;
      }
    });
  });
  window._squadEditor.mode = mode;
  window._squadEditor[mode] = nextObj;
  window._squadEditor.compareBanner = '📋 Đã nạp đội hình từ <b>⚔️ Khắc Chế 3v3</b> sang trình Quản Lý. Bạn có thể tinh chỉnh rồi bấm <b>💾 Lưu lên Portal</b>!';
  switchSquadsSubTab('manage');
};

window.renderSquadsTab = function() {
  const body = document.getElementById('squads-body');
  if (!body) return;
  const { list, map } = getOwnedUidPool();
  if (!list.length) {
    const isUserscript = typeof window.saveExactSquadsToPortal === 'function' || !!document.getElementById('btn-live-sync');
    body.innerHTML = '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:18px;text-align:center;color:var(--muted)">'
      + (isUserscript
          ? '⏳ Chưa có dữ liệu đội hình từ Portal. <button onclick="document.getElementById(&quot;btn-live-sync&quot;)?.click()" style="margin-left:8px;background:#1a5a3e;color:#fff;border:1px solid #2a8a5e;border-radius:6px;padding:5px 12px;cursor:pointer;font-size:12px;font-weight:700">🔄 Đồng bộ ngay</button>'
          : '🛡️ Tab <b>Đội Hình</b> chỉ hoạt động khi mở trực tiếp trên <b>Web Portal</b> qua Userscript.')
      + '</div>';
    return;
  }

  const m = window._squadEditor.mode || 'arena';
  const sq = ensureSquadEditorState(m);
  const numTeams = 3;
  const ctx = getBattleContextMeta(m);
  const cat = getSkillCatalog();

  const usedWhere = new Map();
  for (let t = 1; t <= numTeams; t++) {
    for (let s = 1; s <= 3; s++) {
      const u = sq[String(t)]?.[String(s)];
      if (u) usedWhere.set(u, 'Đội ' + t + ' #' + s);
    }
  }

  let grandCp = 0;
  const teamBlocks = [];
  for (let t = 1; t <= numTeams; t++) {
    const slotUids = [1, 2, 3].map(s => sq[String(t)]?.[String(s)] || '');
    const an = analyzeSquadTrio(slotUids, map, ctx);
    grandCp += an.totalCp;
    const teamTitle = m === 'arena'
      ? (t === 1 ? 'Đội Trước (#1)' : (t === 2 ? 'Đội Giữa (#2)' : 'Đội Sau (#3)'))
      : ('Đội Campaign #' + t + (t > 1 ? ' (Ải nhiều lane)' : ''));
    const swapBtns = [1, 2, 3].filter(o => o !== t).map(o =>
      '<button type="button" onclick="uiSwapWholeSquads(' + t + ',' + o + ')" style="background:var(--elevated);color:var(--muted);border:1px solid var(--border);border-radius:5px;padding:2px 7px;cursor:pointer;font-size:10.5px">⇅ Đổi Đội #' + o + '</button>'
    ).join('');

    const slotsHtml = [1, 2, 3].map(s => {
      const curUid = sq[String(t)]?.[String(s)] || '';
      const inst = map.get(curUid);
      const sp = inst ? BY_ID[inst.speciesId] : null;
      const selId = 'sq-pick-' + t + '-' + s;
      const optsHtml = '<option value="">-- Chọn rồng Slot #' + s + ' --</option>' + list.map(x => {
        const w = usedWhere.get(x.dragon_uid);
        const tag = w && x.dragon_uid !== curUid ? ' [' + w + ']' : '';
        const ban = (m === 'arena' && x.banned) ? ' [CẤM]' : '';
        return '<option value="' + farmEsc(x.dragon_uid) + '"' + (x.dragon_uid === curUid ? ' selected' : '') + '>'
          + farmEsc(fmtDragonTitle(x, false)) + ' • Lv.' + x.level + ' • ⚡' + x.cp.toLocaleString() + ban + tag
          + '</option>';
      }).join('');

      let detailHtml = '<div style="color:var(--muted);font-size:12px;padding:14px 0;text-align:center">Chưa chọn rồng cho ô này.</div>';
      if (inst && sp) {
        const sprite = inst.sprite ? (inst.sprite.startsWith('http') ? inst.sprite : 'https://daoverse.duckdns.org' + inst.sprite) : '';
        const unlocked = inst.level >= 25 ? 4 : (inst.level >= 10 ? 3 : 2);
        const allowedSkills = getAllowedSkillsForDragon(sp);
        const curSkills = Array.isArray(inst.skills) ? inst.skills : (sp.skills || []).map(x => x.id || x.name);
        const skillsHtml = [0, 1, 2, 3].map(si => {
          const locked = si >= unlocked;
          const reqLv = si === 2 ? 10 : (si === 3 ? 25 : 1);
          const sid = curSkills[si] || '';
          const meta = cat.byId.get(sid) || (sp.skills || []).find(x => x.id === sid);
          if (locked) {
            return '<div style="font-size:10.5px;color:var(--muted);opacity:.6;padding:2px 4px">#' + (si + 1) + ' 🔒 Mở ở Lv.' + reqLv + '</div>';
          }
          const skOpts = allowedSkills.map(a =>
            '<option value="' + farmEsc(a.id || a.name) + '"' + ((a.id || a.name) === sid ? ' selected' : '') + '>' + farmEsc((a.emoji || '⚡') + ' ' + a.name) + ' (P' + (a.power || 0) + ' • CD' + (a.cooldown || 0) + ')</option>'
          ).join('');
          const lvTxt = inst.skill_levels?.[si] ? 'Lv.' + inst.skill_levels[si] : '';
          const skTitle = meta?.description ? (' title="' + farmEsc(meta.description) + '"') : '';
          return '<div style="display:flex;align-items:center;gap:4px;font-size:10.5px"' + skTitle + '>'
            + '<span style="color:var(--muted);min-width:18px">#' + (si + 1) + '</span>'
            + '<select class="sq-skill-sel" style="flex:1;min-width:0;background:var(--panel);color:var(--text);border:1px solid var(--border);border-radius:4px;padding:3px 5px;font-size:10.5px">' + skOpts + '</select>'
            + (lvTxt ? '<span style="color:var(--gold);font-size:10px;white-space:nowrap">' + lvTxt + '</span>' : '')
            + '<button type="button" data-uid="' + farmEsc(inst.dragon_uid) + '" data-slot="' + si + '" onclick="uiSquadSwapSkill(this)" title="Lưu đổi skill" style="background:rgba(16,185,129,.18);color:#6ee7b7;border:1px solid rgba(52,211,153,.5);border-radius:4px;padding:2px 6px;cursor:pointer;font-size:10px;font-weight:700">💾</button>'
            + '</div>';
        }).join('');

        const metaBadges = [
          inst.is_resonant ? '<span style="background:rgba(139,92,246,.2);color:#c4b5fd;border:1px solid rgba(167,139,250,.45);border-radius:4px;padding:1px 5px;font-size:10px;font-weight:700">✨ Cộng hưởng</span>' : '',
          inst.rank_label ? '<span style="background:rgba(56,189,248,.14);color:#7dd3fc;border:1px solid rgba(56,189,248,.35);border-radius:4px;padding:1px 5px;font-size:10px">' + farmEsc(inst.rank_label) + '</span>' : '',
          (m === 'arena' && inst.banned) ? '<span style="background:rgba(239,68,68,.18);color:#fca5a5;border:1px solid rgba(239,68,68,.5);border-radius:4px;padding:1px 5px;font-size:10px;font-weight:700">🚫 BỊ CẤM</span>' : '',
        ].filter(Boolean).join(' ');

        const pasBox = sp.passive?.name
          ? '<div style="margin-top:6px;padding:4px 7px;border-radius:6px;background:rgba(139,92,246,.08);border:1px solid rgba(167,139,250,.22);font-size:10.5px;color:#c4b5fd;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="' + farmEsc(sp.passive.name + (sp.passive.description ? ': ' + sp.passive.description : '')) + '">✨ <b>' + farmEsc(sp.passive.name) + '</b>' + (sp.passive.description ? ': <span style="color:var(--muted)">' + farmEsc(sp.passive.description) + '</span>' : '') + '</div>'
          : '';

        detailHtml = '<div style="display:flex;align-items:center;gap:9px;margin-top:8px">'
          + (sprite ? '<img src="' + farmEsc(sprite) + '" onclick="selectDragon(' + sp.id + ')" title="Xem chi tiết rồng" style="width:46px;height:46px;border-radius:50%;object-fit:cover;border:2px solid var(--gold);cursor:pointer;flex-shrink:0">' : '')
          + '<div style="min-width:0;flex:1">'
          +   '<div style="font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="' + farmEsc(fmtDragonTitle(inst, false)) + '">' + fmtDragonTitle(inst, true) + ' <span class="badge tier-' + (sp.tier || 'C') + '">' + (sp.tier || '?') + '</span></div>'
          +   '<div style="font-size:11px;color:var(--gold-light);margin-top:1px">Lv.' + inst.level + (inst.stars ? ' • <span style="color:#fbbf24">' + inst.stars + '★</span>' : '') + ' • ⚡ CP <b>' + inst.cp.toLocaleString() + '</b></div>'
          +   '<div style="margin-top:3px;display:flex;align-items:center;gap:3px;flex-wrap:wrap">' + elemBadge(sp.primaryElement, true) + (sp.secondaryElements || []).map(k => elemBadge(k, false)).join('') + '</div>'
          +   (metaBadges ? '<div style="margin-top:3px;display:flex;gap:4px;flex-wrap:wrap">' + metaBadges + '</div>' : '')
          + '</div>'
          + '</div>'
          + '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:7px;font-size:10.5px">'
          +   '<span style="background:var(--panel);border:1px solid var(--border-subtle);border-radius:5px;padding:2px 6px">❤️ <b>' + inst.hp.toLocaleString() + '</b></span>'
          +   '<span style="background:var(--panel);border:1px solid var(--border-subtle);border-radius:5px;padding:2px 6px">⚔️ <b>' + inst.atk.toLocaleString() + '</b></span>'
          +   '<span style="background:var(--panel);border:1px solid var(--border-subtle);border-radius:5px;padding:2px 6px">⚡ <b>' + inst.spd + '</b></span>'
          +   (inst.crit_pct > 0 ? '<span style="background:var(--panel);border:1px solid var(--border-subtle);border-radius:5px;padding:2px 6px">🎯 <b>' + Math.round(inst.crit_pct * 10) / 10 + '%</b></span>' : '')
          + '</div>'
          + pasBox
          + '<div style="margin-top:7px;padding-top:6px;border-top:1px solid var(--border-subtle);display:flex;flex-direction:column;gap:4px">'
          +   '<div style="font-size:10.5px;color:var(--muted);font-weight:700">⚡ Bộ Skill (' + unlocked + '/4 ô):</div>'
          +   skillsHtml
          + '</div>';
      }

      const borderCol = (m === 'arena' && inst?.banned) ? 'rgba(239,68,68,.55)' : 'var(--border)';
      return '<div style="background:var(--inset);border:1px solid ' + borderCol + ';border-radius:9px;padding:10px;display:flex;flex-direction:column">'
        + '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:5px">'
        +   '<span style="font-size:11px;font-weight:700;color:var(--gold)">Slot #' + s + '</span>'
        +   (curUid ? '<button type="button" onclick="uiChangeSquadSlot(' + t + ',' + s + ',&quot;&quot;)" title="Bỏ trống slot này" style="background:transparent;color:var(--muted);border:1px solid var(--border-subtle);border-radius:4px;padding:1px 6px;cursor:pointer;font-size:10px">✕ Bỏ trống</button>' : '')
        + '</div>'
        + '<select id="' + selId + '" onchange="uiChangeSquadSlot(' + t + ',' + s + ',this.value)">' + optsHtml + '</select>'
        + detailHtml
        + '</div>';
    }).join('');

    teamBlocks.push(
      '<div class="ai-team-block">'
      + '<div class="ai-team-head" style="flex-direction:column;align-items:flex-start">'
      +   '<div style="display:flex;width:100%;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">'
      +     '<span class="ai-team-title">⚔️ ' + teamTitle + '</span>'
      +     '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">'
      +       '<span style="font-size:11.5px;color:var(--muted)">⚡ CP: <b style="color:var(--gold-light)">' + an.totalCp.toLocaleString() + '</b> • ❤️ ' + an.totalHp.toLocaleString() + ' • ⚔️ ' + an.totalAtk.toLocaleString() + ' • ⚡TB ' + an.avgSpd + ' • Phủ 2x: <b style="color:var(--green)">' + an.atkCovCount + '/12</b>' + (an.sharedWeaks.length ? ' • <span style="color:var(--red)">Yếu chung: ' + an.sharedWeaks.map(elemLabel).join(' ') + '</span>' : '') + '</span>'
      +       swapBtns
      +     '</div>'
      +   '</div>'
      +   renderSynergyBadgesHtml(an.syns)
      + '</div>'
      + '<div class="ai-team-grid">' + slotsHtml + '</div>'
      + '</div>'
    );
  }

  const arenaRuleHtml = (m === 'arena' && window.__PORTAL_COMBAT__?.arena?.rule_name)
    ? '<span class="pbar-pill" style="font-size:11px;border-color:rgba(251,191,36,.45);color:#fcd34d">⚖️ ' + farmEsc(window.__PORTAL_COMBAT__.arena.rule_name) + '</span>'
    : '';
  if (window._squadEditor.minTier === undefined) {
    try { window._squadEditor.minTier = localStorage.getItem('dragon_sq_mintier') || ''; } catch { window._squadEditor.minTier = ''; }
  }
  const sqMinTier = window._squadEditor.minTier || '';
  const minTierSelHtml = '<select id="sq-mintier" onchange="uiChangeSquadMinTier(this.value)" title="Bậc thấp nhất khi Tạo Đội Hình Mạnh Nhất" style="background:var(--inset);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:6px 9px;font-size:12px">'
    + '<option value=""' + (sqMinTier === '' ? ' selected' : '') + '>Bậc: Tất cả</option>'
    + '<option value="R"' + (sqMinTier === 'R' ? ' selected' : '') + '>Bậc: Từ R trở lên</option>'
    + '<option value="VR"' + (sqMinTier === 'VR' ? ' selected' : '') + '>Bậc: Từ VR trở lên</option>'
    + '<option value="E"' + (sqMinTier === 'E' ? ' selected' : '') + '>Bậc: Từ E trở lên</option>'
    + '<option value="L"' + (sqMinTier === 'L' ? ' selected' : '') + '>Bậc: Từ L trở lên</option>'
    + '<option value="M"' + (sqMinTier === 'M' ? ' selected' : '') + '>Bậc: Từ M trở lên</option>'
    + '</select>';
  const stratSelHtml = m === 'arena'
    ? '<select id="sq-strong-strat" style="background:var(--inset);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:6px 9px;font-size:12px">'
      + '<option value="top"' + (window._squadEditor.strat === 'top' ? ' selected' : '') + '>🥇 Đội 1 mạnh nhất → Đội 3</option>'
      + '<option value="balanced"' + (window._squadEditor.strat === 'balanced' ? ' selected' : '') + '>⚖️ Cân đều 3 đội + Synergy</option>'
      + '</select>'
    : '';

  body.innerHTML = '<div style="background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:14px 16px;display:flex;flex-direction:column;gap:10px">'
    + '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">'
    +   '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">'
    +     '<b style="font-size:15px;color:var(--gold)">🛡️ Quản Lý &amp; Tối Ưu Đội Hình</b>'
    +     '<span class="pbar-pill" style="font-size:11px">⚡ Tổng CP: <b>' + grandCp.toLocaleString() + '</b></span>'
    +     arenaRuleHtml
    +   '</div>'
    +   '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">'
    +     '<button type="button" onclick="uiSwitchSquadMode(&quot;arena&quot;)" class="tab-btn' + (m === 'arena' ? ' active' : '') + '" style="padding:5px 12px">🏟️ Arena</button>'
    +     '<button type="button" onclick="uiSwitchSquadMode(&quot;campaign&quot;)" class="tab-btn' + (m === 'campaign' ? ' active' : '') + '" style="padding:5px 12px">🗺️ Campaign</button>'
    +   '</div>'
    + '</div>'
    + '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">'
    +   stratSelHtml
    +   minTierSelHtml
    +   renderPrefSynergyPickerHtml('sq')
    +   '<button type="button" onclick="uiBuildStrongestSquads()" style="background:linear-gradient(135deg,#b45309,#d97706);color:#fff;border:1px solid #f59e0b;border-radius:6px;padding:6px 12px;cursor:pointer;font-size:12px;font-weight:700">🏆 Tạo Đội Hình Mạnh Nhất</button>'
    +   '<button type="button" onclick="uiResetSquadsFromServer()" style="background:var(--elevated);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:6px 12px;cursor:pointer;font-size:12px">↩️ Khôi phục Server</button>'
    +   '<button type="button" onclick="uiSaveSquadsEditor(this)" class="save-arena-btn" style="margin:0">💾 Lưu lên Portal</button>'
    +   '<span id="squads-save-msg" style="font-size:12px"></span>'
    + '</div>'
    + (window._squadEditor.compareBanner ? '<div style="font-size:12px;padding:7px 10px;border-radius:7px;background:rgba(16,185,129,.1);border:1px solid rgba(52,211,153,.35);color:var(--text)">' + window._squadEditor.compareBanner + '</div>' : '')
    + '</div>'
    + teamBlocks.join('');

  for (let t = 1; t <= numTeams; t++) {
    for (let s = 1; s <= 3; s++) {
      const sid = 'sq-pick-' + t + '-' + s;
      delete _dselRegistry[sid];
      if (document.getElementById(sid)) enhanceSquadUidSelect(sid, list, map, usedWhere, s, m);
    }
  }
};

function renderTree() {
  saveUiState();
  const id = parseInt(document.getElementById('t-select').value, 10);
  const maxDepth = parseInt(document.getElementById('t-depth').value, 10) || 3;
  const incSug = document.getElementById('t-inc-sug').checked;
  const body = document.getElementById('tree-body');
  if (!id || !BY_ID[id]) { body.innerHTML = '<div style="color:var(--muted)">Chưa có dữ liệu rồng.</div>'; return; }
  body.innerHTML = buildTreeHtml(id, 0, maxDepth, new Set(), incSug);
}

// TAB 3: CALCULATOR
function swapCalc() {
  const a = document.getElementById('c-a');
  const b = document.getElementById('c-b');
  const tmp = a.value; a.value = b.value; b.value = tmp;
  if (_dselRegistry['c-a']) _dselRegistry['c-a'].sync();
  if (_dselRegistry['c-b']) _dselRegistry['c-b'].sync();
  renderCalc();
}

function renderCalc() {
  saveUiState();
  const idA = parseInt(document.getElementById('c-a').value, 10);
  const idB = parseInt(document.getElementById('c-b').value, 10);
  const dA = BY_ID[idA], dB = BY_ID[idB];
  const body = document.getElementById('calc-body');
  if (!dA || !dB) { body.innerHTML = ''; return; }

  const unionElems = new Set([...(dA.elementKeys || []), ...(dB.elementKeys || [])]);
  const sigMatches = [];
  const freeMatches = [];

  DATA.dragons.forEach(d => {
    (d.breeding?.signatures || []).forEach(s => {
      if ((s.parentA === idA && s.parentB === idB) || (s.parentA === idB && s.parentB === idA)) {
        sigMatches.push({ dragon: d, rate: s.rate });
      }
    });
    const req = (d.breeding?.freeElements || []).map(e => e.replace(/[^\\p{L}\\s]/gu, '').trim()).filter(Boolean);
    if (req.length && req.every(el => unionElems.has(el))) {
      freeMatches.push(d);
    }
  });

  const sigHtml = sigMatches.length
    ? sigMatches.map(m => '<div class="recipe-item">' + dragonChip(m.dragon.id) + '<span class="rate-pill">' + (m.rate != null ? '~' + m.rate + '%' : 'Signature') + '</span></div>').join('')
    : '<div style="color:var(--muted)">Không có công thức Signature khớp cặp này.</div>';

  const freeHtml = freeMatches.length
    ? freeMatches.map(d => '<div class="recipe-item">' + dragonChip(d.id) + '<span class="badge tier-' + (d.tier || 'C') + '">' + (d.tier || '?') + ' • ' + (d.elements || []).join(' ') + '</span></div>').join('')
    : '<div style="color:var(--muted)">Không có rồng Lai Tự Do phù hợp.</div>';

  let breedBarHtml = '';
  let breedStateHtml = '';
  if (typeof window.breedViaPortal === 'function') {
    const bm = window.__PORTAL_BREED_META__ || {};
    const bs = bm.breeding_state;
    const slotText = bs ? ('Hang Lai: <b>' + (bs.breeding_slots?.length || 0) + '/' + (bs.max_breed_slots || 2) + '</b> • ') : '';
    const stones = bm.breed_stones || 0;
    const readyPair = canBreedPairNow(idA, idB);
    breedBarHtml =
      '<div class="calc-breed-bar">' +
        '<span style="font-size:12px;color:var(--muted)">' + slotText + 'Cặp: <b style="color:var(--gold-light)">' + dA.code + ' ' + dA.name + '</b> + <b style="color:var(--gold-light)">' + dB.code + ' ' + dB.name + '</b></span>' +
        '<label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;cursor:pointer"><input id="calc-breed-stone" type="checkbox"' + (stones <= 0 ? ' disabled' : '') + '> 💎 Dùng Đá Lai (còn ' + stones + ')</label>' +
        '<button type="button" class="save-arena-btn" onclick="handleBreedClick(' + idA + ',' + idB + ',this,\\'calc-breed-status\\',\\'calc-breed-stone\\')"' + (!readyPair ? ' disabled title="Cần sở hữu cả 2 rồng (Lv.4+) để lai"' : '') + '>🐣 Lai cặp này trên Portal</button>' +
        '<span id="calc-breed-status" style="font-size:12px"></span>' +
      '</div>';
  }

  body.innerHTML =
    breedBarHtml +
    '<div class="calc-card"><h3>✨ Kết quả Signature (' + sigMatches.length + ')</h3><div class="calc-list">' + sigHtml + '</div></div>' +
    '<div class="calc-card"><h3>🧬 Lai Tự Do Theo Hệ — Tổ hợp: ' + Array.from(unionElems).join(' + ') + ' (' + freeMatches.length + ')</h3><div class="calc-list">' + freeHtml + '</div></div>';
}

// TAB 4: 3v3 COUNTER TEAM
function toggleMatrix() {
  const el = document.getElementById('matrix-wrap');
  el.style.display = el.style.display === 'none' ? 'block' : 'none';
}

function renderMatrix() {
  const box = document.getElementById('matrix-wrap');
  if (!box) return;
  let html = '<div style="font-size:12px;font-weight:700;color:var(--gold);margin-bottom:6px">📊 Ma Trận Khắc Chế 12×12 (Hàng ngang = Hệ chiêu đánh ra • Cột dọc = Hệ Chính của mục tiêu)</div>';
  html += '<table class="matrix-tbl"><thead><tr><th>CÔNG \\ THỦ</th>';
  ELEM_META.forEach(m => { html += '<th>' + m.emoji + '<br>' + m.key + '</th>'; });
  html += '</tr></thead><tbody>';
  ELEM_META.forEach(atk => {
    html += '<tr><th style="text-align:left;white-space:nowrap">' + atk.emoji + ' ' + atk.key + '</th>';
    ELEM_META.forEach(def => {
      const mult = getMultiplier(atk.key, def.key);
      const cls = mult === 2 ? 'm-2x' : (mult === 0.5 ? 'm-05x' : 'm-1x');
      html += '<td class="' + cls + '">' + (mult === 1 ? '·' : mult + 'x') + '</td>';
    });
    html += '</tr>';
  });
  html += '</tbody></table>';
  box.innerHTML = html;
}

function openOwnedModal() {
  document.getElementById('owned-modal').classList.add('open');
  renderOwnedGrid();
  saveUiState();
}
function closeOwnedModal() {
  document.getElementById('owned-modal').classList.remove('open');
  renderCounter(true);
  saveUiState();
}

function openPortalImportModal() {
  document.getElementById('portal-import-msg').textContent = '';
  document.getElementById('portal-import-modal').classList.add('open');
  setTimeout(() => document.getElementById('portal-import-json')?.focus(), 0);
}
function closePortalImportModal() {
  document.getElementById('portal-import-modal').classList.remove('open');
}
function clearPortalImport() {
  ownedSet.clear();
  DATA.dragons.forEach(d => { d.owned = null; });
  try {
    localStorage.removeItem('dragon_owned_ids');
    localStorage.removeItem('dragon_owned_map');
    localStorage.removeItem('dragon_portal_dragons');
  } catch {}
  document.getElementById('owned-count').textContent = '0';
  document.getElementById('portal-import-msg').innerHTML = '<span style="color:var(--gold)">Đã xóa dữ liệu Portal đã lưu (F5 nếu muốn khôi phục danh sách rồng mặc định).</span>';
  renderCounter();
  renderTable();
  if (selectedId) selectDragon(selectedId);
}
function applyPortalImport() {
  const raw = (document.getElementById('portal-import-json')?.value || '').trim();
  const msgEl = document.getElementById('portal-import-msg');
  if (!raw) {
    msgEl.innerHTML = '<span style="color:var(--red)">⚠️ Bạn chưa dán JSON từ /api/portal/me hoặc /api/portal/dragons.</span>';
    return;
  }
  let parsed;
  try { parsed = JSON.parse(raw); } catch (e) {
    msgEl.innerHTML = '<span style="color:var(--red)">❌ JSON không hợp lệ: ' + e.message + '</span>';
    return;
  }

  // Distinguish /api/portal/me vs /api/portal/dragons accurately
  const isMePayload = parsed && (
    parsed.logged_in !== undefined ||
    parsed.player != null ||
    Array.isArray(parsed.owned_species_ids) ||
    (Array.isArray(parsed.dragons) && parsed.dragons[0] && parsed.dragons[0].dragon_uid != null)
  );
  const isDragonsCatalog = !isMePayload && parsed && Array.isArray(parsed.dragons) && parsed.dragons.length > 0 &&
    (parsed.dragons[0].slug || parsed.dragons[0].sprites || Array.isArray(parsed.elements));

  if (isDragonsCatalog) {
    const info = mergePortalDragonsClient(parsed);
    try { localStorage.setItem('dragon_portal_dragons', JSON.stringify(parsed)); } catch {}
    // Refresh native <select> options & searchable comboboxes
    ['t-select', 'c-a', 'c-b', 'en-0', 'en-1', 'en-2', 'en-3', 'en-4', 'en-5', 'en-6', 'en-7', 'en-8'].forEach(sid => {
      const sel = document.getElementById(sid);
      if (!sel) return;
      const curVal = sel.value;
      sel.innerHTML = '';
      DATA.dragons.forEach(d => {
        const o = document.createElement('option');
        o.value = d.id;
        o.textContent = d.code + ' ' + d.name + ' (' + (d.tier || '?') + ')';
        sel.appendChild(o);
      });
      if (curVal) sel.value = curVal;
      if (_dselRegistry[sid]) _dselRegistry[sid].sync();
    });
    const sigEdges = DATA.edges.filter(e => e.type === 'signature').length;
    document.getElementById('hdr-meta').textContent =
      DATA.count + ' rồng • ' + sigEdges + ' công thức Signature • Cập nhật Portal ' + new Date().toLocaleString('vi-VN');
    msgEl.innerHTML = '<span style="color:var(--green)">✅ Đã cập nhật danh sách <b>' + info.total + ' loài rồng</b> (+' + info.added + ' mới, cập nhật ' + info.updated + ') kèm 4 Skill, Nội tại &amp; Sprite!</span>';
    renderGraph();
    renderTree();
    renderCalc();
    renderCounter(true);
    renderTable();
    if (selectedId) selectDragon(selectedId);
    return;
  }

  // Otherwise treat as /api/portal/me
  const me = parsed;
  if (!me || (me.logged_in === false && !(me.dragons && me.dragons.length) && !(me.owned_species_ids && me.owned_species_ids.length))) {
    msgEl.innerHTML = '<span style="color:var(--red)">⚠️ Chưa đăng nhập (logged_in: false). Hãy đăng nhập ở tab 🌐 Web Portal trước rồi mở lại /api/portal/me.</span>';
    return;
  }
  const ownedMap = {};
  let bagCount = 0;
  const lists = [me.dragons, me.my_dragons, me.owned_dragons, me.collection].filter(Array.isArray);
  lists.forEach(arr => {
    arr.forEach(item => {
      if (!item) return;
      const rawId = item.species_id ?? item.dragon_id ?? item.species ?? item.id;
      const id = parseInt(String(rawId || '').replace(/[^\\d]/g, ''), 10);
      if (!id || id > 999) return;
      bagCount++;
      const lv = Number(item.level ?? item.lv ?? 1) || 1;
      const st = Number(item.stars ?? item.star ?? 0) || 0;
      const sh = !!(item.is_shiny ?? item.shiny);
      if (!ownedMap[id]) ownedMap[id] = { count: 1, maxLevel: lv, maxStars: st, shiny: sh };
      else {
        ownedMap[id].count++;
        if (lv > ownedMap[id].maxLevel) ownedMap[id].maxLevel = lv;
        if (st > ownedMap[id].maxStars) ownedMap[id].maxStars = st;
        if (sh) ownedMap[id].shiny = true;
      }
    });
  });
  const idLists = [me.owned_species_ids, me.owned_ids, me.owned_species].filter(Array.isArray);
  idLists.forEach(arr => {
    arr.forEach(rawId => {
      const id = parseInt(String(rawId || '').replace(/[^\\d]/g, ''), 10);
      if (id && id <= 999 && !ownedMap[id]) {
        ownedMap[id] = { count: 1, maxLevel: 1, maxStars: 0, shiny: false };
      }
    });
  });

  const ids = Object.keys(ownedMap).map(Number);
  if (!ids.length) {
    msgEl.innerHTML = '<span style="color:var(--red)">⚠️ Không tìm thấy rồng nào trong JSON vừa dán.</span>';
    return;
  }

  ownedSet = new Set(ids);
  DATA.dragons.forEach(d => { d.owned = ownedMap[d.id] || null; });
  try {
    localStorage.setItem('dragon_owned_ids', JSON.stringify(ids));
    localStorage.setItem('dragon_owned_map', JSON.stringify(ownedMap));
  } catch {}

  document.getElementById('owned-count').textContent = ownedSet.size;
  const chk = document.getElementById('ct-owned-only');
  if (chk) chk.checked = true;
  const playerName = me.player?.display_name || me.player?.username || me.player?.name || '';
  msgEl.innerHTML = '<span style="color:var(--green)">✅ Đã đồng bộ' + (playerName ? ' tài khoản <b>' + playerName + '</b>' : '') + ': <b>' + ids.length + ' loài</b>' + (bagCount ? ' (' + bagCount + ' con trong túi)' : '') + '! Đã tự bật lọc trong <b>⚔️ Khắc Chế 3v3</b>.</span>';
  renderCounter(true);
  renderTable();
  if (selectedId) selectDragon(selectedId);
}
function clearOwned() {
  ownedSet.clear();
  try { localStorage.setItem('dragon_owned_ids', '[]'); } catch {}
  document.getElementById('owned-count').textContent = '0';
  renderOwnedGrid();
}
function toggleOwnedDragon(id) {
  if (ownedSet.has(id)) ownedSet.delete(id);
  else ownedSet.add(id);
  try { localStorage.setItem('dragon_owned_ids', JSON.stringify(Array.from(ownedSet))); } catch {}
  document.getElementById('owned-count').textContent = ownedSet.size;
  renderOwnedGrid();
}
function renderOwnedGrid() {
  const q = (document.getElementById('owned-search')?.value || '').trim().toLowerCase();
  const list = DATA.dragons.filter(d => {
    if (!q) return true;
    return (d.code + ' ' + d.name + ' ' + (d.elements || []).join(' ')).toLowerCase().includes(q);
  });
  document.getElementById('owned-grid').innerHTML = list.map(d => {
    const chk = ownedSet.has(d.id);
    return '<div class="owned-item' + (chk ? ' checked' : '') + '" onclick="toggleOwnedDragon(' + d.id + ')">' +
      (d.avatarPath ? '<img src="' + d.avatarPath + '" alt="">' : '') +
      '<div style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><b>' + d.code + '</b> ' + d.name +
      '<div style="font-size:10px;color:var(--muted)">' + (d.tier || '?') + ' • ' + elemLabel(d.primaryElement) + '</div></div></div>';
  }).join('');
}

function calcSkillUptimeStats(skillItems, targetPrimaryEl) {
  let wSum = 0;
  let mWSum = 0;
  let w2 = 0;
  let w05 = 0;
  let best = 0.5;
  const arr = Array.isArray(skillItems) ? skillItems : [];
  arr.forEach(s => {
    const el = s.elemKey || getSkillElementKey(s);
    const mult = (el && targetPrimaryEl) ? getMultiplier(el, targetPrimaryEl) : 1;
    const cd = Math.max(0, Number(s.cooldown || 0));
    const w = 1 / (cd + 1);
    wSum += w;
    mWSum += mult * w;
    if (mult === 2) w2 += w;
    else if (mult === 0.5) w05 += w;
    if (mult > best) best = mult;
  });
  if (wSum <= 0) return { avgMult: 1, best: 1, ratio2x: 0, ratio05x: 0 };
  return {
    avgMult: mWSum / wSum,
    best,
    ratio2x: w2 / wSum,
    ratio05x: w05 / wSum,
  };
}

function analyze1v1(my, enemy) {
  const myElems = getDragonAttackElements(my);
  const enElems = getDragonAttackElements(enemy);
  const enPrim = enemy.primaryElement || '';
  const myPrim = my.primaryElement || '';
  const cat = getSkillCatalog();

  let bestOff = 0.5;
  const off2xBy = [];
  myElems.forEach(el => {
    const m = getMultiplier(el, enPrim);
    if (m > bestOff) bestOff = m;
    if (m === 2) off2xBy.push(el);
  });
  if (!myElems.length) bestOff = 1;

  // Actual equipped & unlocked skills of my (weighted by 1/(CD+1))
  let myActualSkills = [];
  if (my.owned) {
    const ownedSk = getDragonOwnedSkillsInfo(my, '');
    if (ownedSk && Array.isArray(ownedSk.ids) && ownedSk.ids.length) {
      const unlocked = ownedSk.level >= 25 ? 4 : (ownedSk.level >= 10 ? 3 : 2);
      myActualSkills = ownedSk.ids.slice(0, unlocked).map(sid => {
        const meta = cat.byId.get(sid) || (my.skills || []).find(s => s.id === sid) || { id: sid, cooldown: 0 };
        return meta;
      });
    }
  }
  if (!myActualSkills.length) myActualSkills = (my.skills || []).slice(0, 4);
  const myActualStats = myActualSkills.length
    ? calcSkillUptimeStats(myActualSkills, enPrim)
    : { avgMult: bestOff, best: bestOff, ratio2x: bestOff === 2 ? 1 : 0, ratio05x: bestOff === 0.5 ? 1 : 0 };

  let worstDef = 0.5;
  const def2xBy = [];
  const customSkillElems = enemy._customSkills
    ? Array.from(new Set((enemy.skills || []).map(s => getSkillElementKey(s)).filter(Boolean)))
    : null;
  const defElems = (customSkillElems && customSkillElems.length) ? customSkillElems : enElems;
  defElems.forEach(el => {
    const m = getMultiplier(el, myPrim);
    if (m > worstDef) worstDef = m;
    if (m === 2) def2xBy.push(el);
  });
  if (!defElems.length) worstDef = 1;

  const enActualSkills = Array.isArray(enemy.skills) && enemy.skills.length
    ? enemy.skills.slice(0, 4)
    : defElems.map(el => ({ elemKey: el, cooldown: 1 }));
  const enActualStats = calcSkillUptimeStats(enActualSkills, myPrim);
  const enWorstActual = enActualSkills.reduce((mx, s) => {
    const el = s.elemKey || getSkillElementKey(s);
    const m = (el && myPrim) ? getMultiplier(el, myPrim) : 1;
    return m > mx ? m : mx;
  }, 0.5);

  const off2xSkills = enPrim
    ? getAllowedSkillsForDragon(my).filter(s => getMultiplier(getSkillElementKey(s), enPrim) === 2)
    : [];
  const def2xSkills = myPrim
    ? (enemy.skills || []).filter(s => getMultiplier(getSkillElementKey(s), myPrim) === 2)
    : [];

  return {
    bestOff,
    off2xBy,
    worstDef,
    def2xBy,
    off2xSkills,
    def2xSkills,
    actualBestOff: myActualStats.best,
    offAvgMult: myActualStats.avgMult,
    off2xRatio: myActualStats.ratio2x,
    actualWorstDef: enActualSkills.length ? enWorstActual : worstDef,
    defAvgMult: enActualStats.avgMult,
    def2xRatio: enActualStats.ratio2x,
  };
}

function scorePassiveForContext(my, enemies, m1, effMatched, ctx) {
  if (!my || !my.passive) return 0;
  const pasText = String(my.passive.description || '') + ' ' + String(my.passive.name || '');
  if (!pasText.trim()) return 0;
  const noSH = !!(ctx && ctx.noShieldHeal);
  const isBoss = !!(ctx && ctx.isBoss);
  let pts = 0;

  // 1. Dodge & Karma
  if (/(\\d+)%\\s*né/i.test(pasText)) {
    const isKarma = /nghiệp\\s*lực|x2\\.0\\s*sát\\s*thương|phản\\s*x2/i.test(pasText);
    pts += isKarma ? (isBoss ? 14 : 28) : (isBoss ? 8 : 16);
  }
  // 2. Titan Shield (100% first-hit block)
  if (/chặn(?:\\s*hoàn\\s*toàn)?\\s*100%|khiên\\s*chặn\\s*100%/i.test(pasText)) {
    if (!noSH) {
      pts += isBoss ? 10 : 24;
      if (/phản\\s*ngược|đóng\\s*băng|hồi\\s*\\d+%\\s*HP/i.test(pasText)) pts += 5;
    }
  }
  // 3. Revive / Rewind / Low-HP emergency heal
  if (/ngã\\s*xuống\\s*lần\\s*đầu[^.]*hồi\\s*sinh|tụt\\s*về\\s*≤?\\s*20%[^.]*về\\s*\\d+%\\s*HP|dưới\\s*30%[^.]*hồi\\s*ngay/i.test(pasText)) {
    if (!noSH) pts += isBoss ? 6 : 22;
  }
  // 4. Lifesteal / End-of-turn heal
  if (/hút\\s*\\d+%|huyết\\s*tộc/i.test(pasText)) {
    if (!noSH) pts += isBoss ? 12 : 18;
  }
  if (/cuối\\s*(?:mỗi\\s*)?lượt[^.]*?hồi\\s*\\d+%|hồi\\s*\\d+%[^.]*?cuối\\s*(?:mỗi\\s*)?lượt/i.test(pasText)) {
    if (!noSH) pts += isBoss ? 10 : 18;
  }
  // 5. Damage reduction / CC immune / Slow attacker / Heal cut
  if (/không(?:\\s*phải)?\\s*(?:khắc\\s*hệ|khắc\\s*chế)|kháng\\s*\\d+%[^.]*4\\s*hệ|(?:giảm|kháng)\\s*\\d+%[^.]*khắc\\s*chế/i.test(pasText)) {
    pts += isBoss ? 8 : (noSH ? 20 : 16);
  }
  if (/(?:đánh\\s*trúng|tấn\\s*công)[^.]*giảm\\s*\\d+%\\s*SPD|miễn\\s*nhiễm\\s*choáng|giảm\\s*\\d+%[^.]*hồi\\s*máu/i.test(pasText)) {
    pts += isBoss ? 8 : 15;
  }
  // 6. Offensive / Scaling passives
  if (/mỗi\\s*lượt\\s*đứng\\s*sân[^.]*\\+\\d+%\\s*ATK/i.test(pasText)) {
    pts += isBoss ? 30 : 18;
  }
  if (/dưới\\s*50%\\s*HP/i.test(pasText)) {
    pts += isBoss ? 26 : 17;
  }
  if (/lượt\\s*(?:đầu|mở\\s*màn)|khi\\s*ra\\s*sân/i.test(pasText)) {
    pts += isBoss ? 12 : (noSH ? 22 : 17);
  }
  if (/khắc\\s*chế[^.]*giảm\\s*1\\s*lượt\\s*hồi\\s*chiêu/i.test(pasText)) {
    pts += (m1 && m1.bestOff === 2) ? (isBoss ? 28 : 20) : 10;
  }
  if (/ra\\s*đòn\\s*trước/i.test(pasText)) {
    pts += isBoss ? 20 : 15;
  }
  if (/mỗi\\s*debuff[^.]*\\+\\d+%/i.test(pasText)) {
    pts += isBoss ? 20 : 16;
  }
  if (/hạ\\s*gục\\s*1\\s*địch/i.test(pasText)) {
    pts += isBoss ? 0 : 15;
  }
  // 7. Context matchup bonuses against enemies
  if (/(?:độc\\s*hoặc\\s*thiêu\\s*đốt|thiêu\\s*đốt\\s*hoặc\\s*trúng\\s*độc)/i.test(pasText)) {
    const hasDot = Array.isArray(effMatched) && effMatched.includes('dot');
    pts += hasDot ? (isBoss ? 26 : 20) : 10;
  }
  if (/đang\\s*có\\s*khiên/i.test(pasText)) {
    const enHasShield = (enemies || []).some(en => {
      const ep = String(en?.passive?.description || '') + ' ' + (en?.skills || []).map(s => s.description || '').join(' ');
      return /khiên/i.test(ep);
    });
    pts += enHasShield ? 22 : 11;
  }
  if (/25%\\s*gieo\\s*thêm\\s*1\\s*debuff/i.test(pasText)) {
    pts += isBoss ? 16 : 14;
  }
  if (/bị\\s*hạ\\s*gục\\s*tặng\\s*khiên/i.test(pasText) && !noSH) {
    pts += isBoss ? 4 : 10;
  }

  return pts > 0 ? pts : 12;
}

function scoreCandidateForSlot(my, enemies, slotIdx, mode, ownedOnly, ctx) {
  const target = enemies[slotIdx] || enemies[0];
  const m1 = analyze1v1(my, target);

  // Element + CD-uptime score against direct target
  let elScore = 0;
  if (m1.actualBestOff === 2) {
    elScore += 78 + Math.round((m1.offAvgMult - 1) * 44) + Math.round(m1.off2xRatio * 22);
    if (m1.off2xSkills && m1.off2xSkills.some(s => s.isSignature)) elScore += 10;
    else if (m1.off2xSkills && m1.off2xSkills.some(s => (Number(s.power) || 0) >= 100)) elScore += 5;
  } else if (m1.bestOff === 2) {
    // Potential 2x if player swaps skills, scored lower than already-equipped 2x
    elScore += 54 + (m1.off2xBy.length > 1 ? 8 : 0);
    if (m1.off2xSkills && m1.off2xSkills.some(s => s.isSignature)) elScore += 6;
  } else if (m1.actualBestOff === 1 || m1.bestOff === 1) {
    elScore += 18 + Math.round((m1.offAvgMult - 1) * 32);
  } else {
    elScore -= 42;
  }

  const mySpd = my.owned?.bestSpd || my.stats?.spd || 0;
  const enSpd = target?.stats?.spd || 0;
  const fasterOrStrong = (mySpd > 0 && enSpd > 0 && mySpd >= enSpd) || (Number(my.owned?.bestCp || 0) >= 6500);

  if (m1.actualWorstDef === 2) {
    const basePen = fasterOrStrong ? 22 : 48;
    const freqPen = Math.round(m1.def2xRatio * (fasterOrStrong ? 24 : 42));
    elScore -= (basePen + freqPen);
  } else if (m1.actualWorstDef === 0.5) {
    elScore += 32;
  } else {
    elScore += 10 + Math.round((1 - m1.defAvgMult) * 24);
  }

  // Cross-team coverage bonus against the other 2 enemies
  let cover2x = m1.actualBestOff === 2 ? 1 : 0;
  let safeCount = m1.actualWorstDef < 2 ? 1 : 0;
  enemies.forEach((en, idx) => {
    if (idx === slotIdx) return;
    const mx = analyze1v1(my, en);
    if (mx.actualBestOff === 2) { elScore += 14 + Math.round(mx.off2xRatio * 8); cover2x++; }
    else if (mx.bestOff === 2) { elScore += 8; }
    if (mx.actualWorstDef < 2) { elScore += 8; safeCount++; }
    else elScore -= (6 + Math.round(mx.def2xRatio * 10));
  });

  // Campaign terrain bonus & Arena rule / SPD / Passive
  if (ctx && ctx.campCounters && ctx.campCounters.size) {
    const hitTerrain = (my.elementKeys || []).some(e => ctx.campCounters.has(e));
    elScore += hitTerrain ? 22 : -10;
  }
  if (mySpd > 0 && enSpd > 0) elScore += (mySpd >= enSpd ? 10 : -5);

  // Normalized stats power + skill/passive bonus
  const hp = my.stats?.hp5 || my.stats?.hp0 || 0;
  const atk = my.stats?.atk5 || my.stats?.atk0 || 0;
  const spd = my.stats?.spd || 0;
  const maxSkillPwr = Math.max(0, ...(my.skills || []).map(s => s.power || 0));
  const effMatched = getDragonEffects(my).matched;
  const passiveBonus = scorePassiveForContext(my, enemies, m1, effMatched, ctx);
  let roleBonus = 0;
  if (effMatched.includes('stun') || effMatched.includes('revive') || effMatched.includes('pierce')) roleBonus += 10;
  if (!(ctx && ctx.noShieldHeal) && (effMatched.includes('heal') || effMatched.includes('shield'))) roleBonus += 8;
  const statScore = (hp / 300) + (atk / 80) + (spd * 0.35) + (tierIdx(my.tier) * 8) + (maxSkillPwr * 0.06) + passiveBonus + roleBonus;

  const hasOwnedPower = !!(ownedOnly && my.owned);
  const offMult = m1.bestOff === 2 ? 1.65 : (m1.bestOff === 0.5 ? 0.6 : 1);
  const terrainMult = (ctx && ctx.campCounters && ctx.campCounters.size)
    ? ((my.elementKeys || []).some(e => ctx.campCounters.has(e)) ? 1.15 : 0.72)
    : 1;
  const defMult = m1.worstDef === 2 ? (fasterOrStrong ? 0.85 : 0.7) : (m1.worstDef === 0.5 ? 1.25 : 1);
  const baseCp = hasOwnedPower ? (my.owned.bestCp || ((my.owned.maxLevel || 1) * 180)) : 0;
  const effectiveCpScore = hasOwnedPower
    ? ((baseCp * offMult * terrainMult * defMult) / 110 + ((my.owned.maxLevel || 1) * 1.1))
    : 0;

  let total = 0;
  if (ctx && ctx.isBoss) {
    const myAtk = (hasOwnedPower && my.owned?.bestAtk) ? my.owned.bestAtk : atk;
    const bossOffMult = m1.bestOff === 2 ? 2.0 : (m1.bestOff === 0.5 ? 0.5 : 1.0);
    const hasVulnOrAtk = (my.skills || []).some(s => /dễ tổn thương|chịu thêm \+15%|tăng.*atk/i.test(s.description || ''));
    const dmgScale = myAtk * bossOffMult * (1 + maxSkillPwr / 350);
    total = (dmgScale / 18)
      + (m1.bestOff === 2 ? 120 : (m1.bestOff === 0.5 ? -35 : 20))
      + (m1.off2xSkills && m1.off2xSkills.some(s => s.isSignature) ? 20 : 0)
      + (hasVulnOrAtk ? 25 : 0)
      + (effMatched.includes('dot') ? 22 : 0)
      + (passiveBonus * 1.2)
      + (mySpd * 0.25)
      + (m1.worstDef === 2 ? -10 : 0);
  } else if (mode === 'element') {
    total = hasOwnedPower ? (elScore * 2.1 + effectiveCpScore * 0.5 + statScore * 0.15) : (elScore * 2.2 + statScore * 0.25);
  } else if (mode === 'stats') {
    total = hasOwnedPower ? (elScore * 0.5 + effectiveCpScore * 1.45 + statScore * 0.55) : (elScore * 0.55 + statScore * 1.8);
  } else if (mode === 'speed') {
    const spdFastBonus = (mySpd > 0 && enSpd > 0) ? (mySpd > enSpd ? 65 : (mySpd === enSpd ? 20 : -25)) : 0;
    const spdRawScore = mySpd * 0.65 + spdFastBonus;
    total = hasOwnedPower ? (elScore * 0.8 + effectiveCpScore * 0.9 + spdRawScore) : (elScore * 0.85 + statScore * 0.55 + spdRawScore);
  } else if (mode === 'synergy') {
    total = hasOwnedPower ? (elScore * 0.85 + effectiveCpScore * 0.9 + statScore * 0.3) : (elScore * 0.9 + statScore * 0.65);
  } else {
    total = hasOwnedPower ? (elScore * 1.1 + effectiveCpScore * 1.15 + statScore * 0.4) : (elScore * 1.2 + statScore * 0.85);
  }

  return { dragon: my, total, elScore, statScore, m1, cover2x, safeCount };
}

function getArenaOpponentCache() {
  try {
    const raw = localStorage.getItem('dr_arena_opp_cache_v1');
    const parsed = raw ? JSON.parse(raw) : {};
    return (parsed && typeof parsed === 'object') ? parsed : {};
  } catch (e) {
    return {};
  }
}

function findArenaCacheEntry(uid, name, cache) {
  const k = String(uid || '').trim();
  if (k && cache[k]) return { key: k, entry: cache[k] };
  const normN = String(name || '').trim().toLowerCase();
  if (!normN) return null;
  for (const ck of Object.keys(cache)) {
    if (ck.startsWith('camp:')) continue;
    const c = cache[ck];
    if (c && String(c.name || '').trim().toLowerCase() === normN) {
      return { key: ck, entry: c };
    }
  }
  return null;
}

function populateArenaOpponents(comb) {
  const sel = document.getElementById('ct-arena-opp');
  if (!sel) return;
  const curVal = sel.value;
  const cache = getArenaOpponentCache();
  const opps = Array.isArray(comb?.arena?.opponents) ? comb.arena.opponents : [];
  const seen = new Set();
  const matchedCacheKeys = new Set();
  sel.innerHTML = '<option value="">-- Chọn đối thủ Arena --</option>';

  const addOpt = (optKey, name, elo, extra, cacheEntry) => {
    const k = String(optKey || '');
    if (!k || seen.has(k)) return;
    seen.add(k);
    const c = cacheEntry || cache[k];
    const rCnt = c?.rounds ? Object.keys(c.rounds).filter(r => Array.isArray(c.rounds[r]) && c.rounds[r].length).length : 0;
    const tag = rCnt > 0 ? (' ✅ Đã lưu ' + rCnt + '/3 đội') : ' ○ Chưa đánh';
    const eloTxt = elo ? (' • ELO ' + Number(elo).toLocaleString()) : '';
    const o = document.createElement('option');
    o.value = k;
    o.textContent = (name || ('ID ' + k)) + eloTxt + (extra || '') + tag;
    sel.appendChild(o);
  };

  opps.forEach(op => {
    const uid = op.user_id ?? op.opponent_id ?? op.defender_id ?? op.player_id ?? op.id ?? op.target_user_id ?? op.uid;
    const name = op.display_name || op.username || op.name || op.p2_name || '';
    const elo = op.elo ?? op.arena_elo ?? 0;
    const cp = op.total_cp || op.cp || 0;
    const found = findArenaCacheEntry(uid, name, cache);
    if (found) matchedCacheKeys.add(found.key);
    addOpt(found ? found.key : uid, name, elo, cp ? (' • CP ' + Number(cp).toLocaleString()) : '', found ? found.entry : null);
  });

  Object.keys(cache).forEach(k => {
    if (k.startsWith('camp:') || matchedCacheKeys.has(k)) return;
    const c = cache[k];
    if (c && String(c.name || '').trim().toLowerCase() === 'đội hộ vệ arena') return;
    if (c && !seen.has(k)) addOpt(k, c.name || k, c.elo || 0, ' (Lịch sử)', c);
  });

  if (curVal && seen.has(curVal)) sel.value = curVal;
  else if (!curVal && window.__DR_RESTORED_SEL__?.ctArenaOpp && seen.has(window.__DR_RESTORED_SEL__.ctArenaOpp)) {
    sel.value = window.__DR_RESTORED_SEL__.ctArenaOpp;
  }
}

window.toggleArenaCloudConfig = function() {
  const box = document.getElementById('ct-arena-cloud-box');
  if (!box) return;
  const show = box.style.display === 'none';
  box.style.display = show ? 'flex' : 'none';
  if (show) {
    try {
      const cfg = JSON.parse(localStorage.getItem('dr_arena_supabase_cfg_v1') || '{}') || {};
      const u = document.getElementById('ct-sb-url');
      const k = document.getElementById('ct-sb-key');
      if (u && cfg.url) u.value = cfg.url;
      if (k && cfg.anonKey) k.value = cfg.anonKey;
    } catch (e) {}
  }
};

window.saveArenaCloudConfig = function() {
  const url = (document.getElementById('ct-sb-url')?.value || '').trim().replace(/\\/+$/, '');
  const anonKey = (document.getElementById('ct-sb-key')?.value || '').trim();
  const st = document.getElementById('ct-arena-cloud-status');
  try {
    localStorage.setItem('dr_arena_supabase_cfg_v1', JSON.stringify({ url, anonKey }));
  } catch (e) {}
  if (!url || !anonKey) {
    if (st) st.innerHTML = '<span style="color:#fcd34d">⚠️ Đã xóa cấu hình Cloud (chỉ dùng cache máy cá nhân).</span>';
    return;
  }
  if (st) st.innerHTML = '<span style="color:#7dd3fc">⏳ Đang đồng bộ từ Supabase...</span>';
  window.syncArenaCloudNow();
};

window.syncArenaCloudNow = function() {
  ['ct-arena-cloud-status', 'ct-camp-cloud-status'].forEach(id => {
    const st = document.getElementById(id);
    if (st) st.innerHTML = '<span style="color:#7dd3fc">⏳ Đang tải cache chung...</span>';
  });
  try { window.parent.postMessage({ type: 'DR_SYNC_ARENA_CLOUD', force: true }, '*'); } catch (e) {}
};

window.onArenaCloudStatus = function(payload) {
  ['ct-arena-cloud-status', 'ct-camp-cloud-status'].forEach(id => {
    const st = document.getElementById(id);
    if (!st) return;
    if (payload && payload.ok === false) {
      st.innerHTML = '<span style="color:var(--red)">❌ Lỗi: ' + farmEsc(payload.error || 'Không kết nối được') + '</span>';
    }
  });
};

window.onArenaCombatLoaded = function(comb, updatedUserId, meta) {
  populateArenaOpponents(comb || window.__PORTAL_COMBAT__);
  updateCampaignBarVisibility();
  if (meta && meta.cloudSynced) {
    ['ct-arena-cloud-status', 'ct-camp-cloud-status'].forEach(id => {
      const st = document.getElementById(id);
      if (st) st.innerHTML = '<span style="color:var(--green)">✅ Đã đồng bộ ' + Number(meta.cloudCount || 0) + ' mục!</span>';
    });
  }
  const sel = document.getElementById('ct-arena-opp');
  if (sel && sel.value && updatedUserId && sel.value === String(updatedUserId)) {
    onArenaOpponentChange(true);
  }
  if (window.__PORTAL_CAMPAIGN__?.ok && (meta?.cloudSynced || !updatedUserId || String(updatedUserId).startsWith('camp:'))) {
    const camp = window.__PORTAL_CAMPAIGN__;
    const nodeSel = document.getElementById('ct-camp-node');
    const prevNode = nodeSel?.value;
    populateCampaignNodes(camp);
    if (prevNode && nodeSel) nodeSel.value = prevNode;
    if ((document.getElementById('ct-battle-mode')?.value || 'campaign') === 'campaign') {
      const hasManual = manualCounterOverrides.some(Boolean);
      onCampaignNodeChange(hasManual);
    }
  }
};

window.onArenaOpponentChange = function(keepOverrides) {
  const sel = document.getElementById('ct-arena-opp');
  const infoEl = document.getElementById('ct-arena-opp-info');
  const uid = sel?.value || '';
  const cache = getArenaOpponentCache();
  const c = uid ? cache[uid] : null;
  if (!uid) {
    if (infoEl) infoEl.innerHTML = 'Chọn một đối thủ Arena để tự nạp đội hình &amp; skill đã thu thập từ các trận trước.';
    return;
  }
  if (!c || !c.rounds) {
    if (infoEl) infoEl.innerHTML = '<span style="color:#fcd34d">⚠️ Chưa có dữ liệu đội hình/skill của đối thủ này. Hãy đánh 1 trận với họ ở Arena Portal, tool sẽ tự động thu thập và lưu lại!</span>';
    return;
  }
  const rKeys = ['1', '2', '3'].filter(k => Array.isArray(c.rounds[k]) && c.rounds[k].length);
  let loadedCount = 0;
  ['1', '2', '3'].forEach((rKey, ti) => {
    const team = c.rounds[rKey];
    if (!Array.isArray(team)) return;
    team.slice(0, 3).forEach((u, si) => {
      const idx = ti * 3 + si;
      const sid = parseInt(String(u.speciesId || u.species_id || '').replace(/[^0-9]/g, ''), 10);
      const enSel = document.getElementById('en-' + idx);
      if (enSel && sid && BY_ID[sid]) {
        enSel.value = sid;
        if (_dselRegistry['en-' + idx]) _dselRegistry['en-' + idx].sync();
        enemyLastSpeciesIds[idx] = sid;
        if (Array.isArray(u.skills) && u.skills.length) {
          const skIds = u.skills.slice(0, 4).map(s => typeof s === 'string' ? s : (s?.id || s?.name_vi || '')).filter(Boolean);
          while (skIds.length < 4) skIds.push('');
          enemySkillOverrides[idx] = skIds;
        } else {
          enemySkillOverrides[idx] = null;
        }
        loadedCount++;
      }
    });
  });
  const ts = c.updatedAt ? new Date(c.updatedAt).toLocaleString('vi-VN') : '';
  if (infoEl) {
    infoEl.innerHTML = '<span style="color:#6ee7b7">✅ Đã nạp <b>' + rKeys.length + '/3 đội</b> (' + loadedCount + ' rồng kèm skill thực chiến) của <b>' + farmEsc(c.name || uid) + '</b>' + (ts ? ' • Cập nhật: ' + farmEsc(ts) : '') + '</span>'
      + (rKeys.length < 3 ? ' <span style="color:var(--muted)">(Trận trước kết thúc sớm nên chưa lộ Đội #' + [1,2,3].filter(n => !rKeys.includes(String(n))).join(', #') + ')</span>' : '');
  }
  window._ctOptimizedTeams = null;
  renderCounter(true);
};

function updateCampaignBarVisibility() {
  const mode = document.getElementById('ct-battle-mode')?.value || 'campaign';
  const isCamp = mode === 'campaign';
  const isArena = mode === 'arena';
  const isAbyss = mode === 'abyss';
  const bar = document.getElementById('ct-campaign-bar');
  if (bar) {
    bar.style.display = (isCamp && window.__PORTAL_CAMPAIGN__ && window.__PORTAL_CAMPAIGN__.ok) ? 'flex' : 'none';
  }
  const aBar = document.getElementById('ct-arena-bar');
  if (aBar) {
    const hasOpps = !!(window.__PORTAL_COMBAT__?.arena?.opponents?.length || Object.keys(getArenaOpponentCache()).length);
    aBar.style.display = (isArena && hasOpps) ? 'flex' : 'none';
  }
  const abBar = document.getElementById('ct-abyss-bar');
  if (abBar) {
    abBar.style.display = isAbyss ? 'flex' : 'none';
  }
}

function renderAbyssBarInfo() {
  const ab = window.__PORTAL_ABYSS__?.abyss;
  const titleEl = document.getElementById('ct-abyss-title');
  const infoEl = document.getElementById('ct-abyss-info');
  if (!titleEl || !infoEl) return;
  if (!ab) {
    titleEl.textContent = '🗼 Vực Thẳm Vô Tận (Abyss)';
    infoEl.innerHTML = '⏳ Chưa có dữ liệu Abyss. Bấm <b>🔄 Đồng bộ Portal</b> để tải tầng hiện tại.';
    return;
  }
  const spec = ab.next_floor_spec || {};
  titleEl.innerHTML = farmEsc(spec.title_vi || ('🗼 Tầng #' + (ab.next_floor || 1)))
    + ' <span style="color:var(--muted);font-weight:500">(' + Number(ab.highest_floor || 0) + '/' + Number(ab.max_floor || 150) + ' • Lượt: <b style="color:' + (ab.attempts_left > 0 ? '#6ee7b7' : '#fca5a5') + '">' + Number(ab.attempts_left || 0) + '/' + Number(ab.attempts_max || 5) + '</b>)</span>';
  const rw = spec.first_clear_reward || {};
  const rwParts = [];
  if (rw.gold) rwParts.push('🪙 ' + Number(rw.gold).toLocaleString());
  if (rw.food) rwParts.push('🍖 ' + Number(rw.food).toLocaleString());
  if (rw.arena_coins) rwParts.push('🏅 ' + rw.arena_coins + ' Xu');
  if (rw.gems) rwParts.push('💎 ' + rw.gems);
  if (rw.joker_qty) rwParts.push('🃏 ' + rw.joker_qty + ' (' + (rw.joker_rarity || '') + ')');
  infoEl.innerHTML = (rwParts.length ? ('🎁 Thưởng vượt tầng đầu: <b style="color:var(--gold-light)">' + rwParts.join(' • ') + '</b>') : '')
    + (ab.reset_info_vi ? (' <span style="margin-left:8px">• ' + farmEsc(ab.reset_info_vi) + '</span>') : '');
}

window.applyAbyssFloorToCounter = function(doRender) {
  renderAbyssBarInfo();
  const ab = window.__PORTAL_ABYSS__?.abyss;
  const enemies = ab?.next_floor_spec?.enemies || [];
  if (enemies.length) {
    for (let i = 0; i < 3; i++) {
      const enObj = enemies[i] || enemies[0];
      const sid = parseInt(String(enObj?.species_id || '').replace(/[^\\d]/g, ''), 10);
      const sel = document.getElementById('en-' + i);
      if (sid && sel && BY_ID[sid]) {
        sel.value = String(sid);
        if (_dselRegistry['en-' + i]) _dselRegistry['en-' + i].sync();
      }
    }
  }
  if (doRender) renderCounter();
};

window.onAbyssDataLoaded = function() {
  renderAbyssBarInfo();
  if ((document.getElementById('ct-battle-mode')?.value || 'campaign') === 'abyss') {
    window.applyAbyssFloorToCounter(true);
  }
};

function setEnemyLaneSlots(lanes) {
  const laneCount = Math.min(3, Math.max(1, lanes.length || 1));
  const t1 = document.getElementById('ct-enemy-team-1');
  const t2 = document.getElementById('ct-enemy-team-2');
  const s0 = document.getElementById('ct-enemy-subhead-0');
  if (t1) t1.style.display = laneCount >= 2 ? '' : 'none';
  if (t2) t2.style.display = laneCount >= 3 ? '' : 'none';
  if (s0) s0.style.display = laneCount >= 2 ? '' : 'none';
  for (let li = 0; li < laneCount; li++) {
    const drs = lanes[li]?.dragons || [];
    for (let si = 0; si < 3; si++) {
      const idx = li * 3 + si;
      const dr = drs[si];
      if (!dr) continue;
      const sid = parseInt(String(dr.species_id || '').replace(/[^0-9]/g, ''), 10);
      const sel = document.getElementById('en-' + idx);
      if (sel && sid && BY_ID[sid]) {
        sel.value = sid;
        if (_dselRegistry['en-' + idx]) _dselRegistry['en-' + idx].sync();
      }
    }
  }
}

function populateCampaignNodes(camp) {
  const nodeSel = document.getElementById('ct-camp-node');
  if (!nodeSel) return;
  const nodes = Array.isArray(camp?.nodes) ? camp.nodes : [];
  nodeSel.innerHTML = '';
  if (!nodes.length) {
    const o = document.createElement('option');
    o.value = '';
    o.textContent = 'Chưa mở khóa / Không có dữ liệu ải';
    nodeSel.appendChild(o);
    return;
  }
  const unlockedNodes = nodes.filter(n => n.unlocked === true);
  const latestUncleared = unlockedNodes.filter(n => !n.cleared).sort((a, b) => b.node_no - a.node_no)[0];
  const latestUnlocked = unlockedNodes.sort((a, b) => b.node_no - a.node_no)[0];
  let defaultNode = (latestUncleared && latestUncleared.node_no)
    || (latestUnlocked && latestUnlocked.node_no)
    || nodes.find(n => n.is_current)?.node_no
    || camp.progress?.current_target_node
    || nodes[0].node_no;
  if (!nodes.some(n => n.node_no === defaultNode)) defaultNode = nodes[0].node_no;

  const cache = getArenaOpponentCache();
  const mapId = Number(document.getElementById('ct-camp-map')?.value || camp.active_map?.map_id || 1);
  nodes.forEach(n => {
    const o = document.createElement('option');
    o.value = n.node_no;
    const tag = n.is_current ? ' ★ Đang đánh' : (n.cleared ? ' ✓' : (n.unlocked ? '' : ' 🔒'));
    const bossTag = n.is_boss ? ' 👑 Boss' : (n.is_milestone ? ' 🎁 Mốc' : '');
    const hasCache = !!(cache['camp:' + mapId + ':' + n.node_no]?.rounds);
    const cacheTag = hasCache ? ' ✅' : '';
    o.textContent = 'Ải ' + n.node_no + bossTag + tag + cacheTag + ' • CP ' + (n.total_enemy_cp || 0).toLocaleString();
    nodeSel.appendChild(o);
  });
  nodeSel.value = defaultNode;
}

let _campaignUiInited = false;
window.onCampaignDataLoaded = function(camp) {
  if (!camp || !camp.ok) return;
  const mapSel = document.getElementById('ct-camp-map');
  const nodeSel = document.getElementById('ct-camp-node');
  const prevMapId = _campaignUiInited && mapSel?.value ? parseInt(mapSel.value, 10) : (parseInt(window.__DR_RESTORED_SEL__?.ctCampMap || '0', 10) || 0);
  const prevNodeNo = _campaignUiInited && nodeSel?.value ? parseInt(nodeSel.value, 10) : (parseInt(window.__DR_RESTORED_SEL__?.ctCampNode || '0', 10) || 0);

  window.__PORTAL_CAMPAIGN__ = camp;
  window.__PORTAL_CAMPAIGN_CACHE__ = window.__PORTAL_CAMPAIGN_CACHE__ || {};
  const activeId = camp.active_map?.map_id || camp.progress?.highest_map || 1;
  window.__PORTAL_CAMPAIGN_CACHE__[activeId] = camp;

  const unlockedMaps = Array.isArray(camp.maps) ? camp.maps.filter(m => m.unlocked === true) : [];
  const latestUnlockedMap = unlockedMaps.sort((a, b) => b.map_id - a.map_id)[0];
  let targetMapId = latestUnlockedMap ? latestUnlockedMap.map_id : activeId;
  if (prevMapId && Array.isArray(camp.maps) && camp.maps.some(m => m.map_id === prevMapId)) {
    targetMapId = prevMapId;
  }

  if (mapSel && Array.isArray(camp.maps)) {
    const cacheKeys = Object.keys(getArenaOpponentCache());
    mapSel.innerHTML = '';
    camp.maps.forEach(m => {
      const o = document.createElement('option');
      o.value = m.map_id;
      const lockStr = m.unlocked ? (' (' + (m.cleared_count || 0) + '/' + (m.nodes_per_map || 40) + ')') : ' 🔒';
      const cCnt = cacheKeys.filter(k => k.startsWith('camp:' + m.map_id + ':')).length;
      o.textContent = (m.emoji ? m.emoji + ' ' : '') + m.name_vi + lockStr + (cCnt ? ' • 📊 ' + cCnt : '');
      mapSel.appendChild(o);
    });
    mapSel.value = targetMapId;
  }
  updateCampaignBarVisibility();
  const isResync = _campaignUiInited;
  _campaignUiInited = true;
  if (targetMapId !== activeId && typeof window.fetchCampaignMap === 'function') {
    if (!isResync) onCampaignMapChange();
    return;
  }
  populateCampaignNodes(camp);
  if (prevNodeNo && nodeSel && Array.isArray(camp.nodes) && camp.nodes.some(n => n.node_no === prevNodeNo)) {
    nodeSel.value = prevNodeNo;
  }
  if ((document.getElementById('ct-battle-mode')?.value || 'campaign') === 'campaign') {
    onCampaignNodeChange(isResync);
  }
};

async function onCampaignMapChange() {
  const mapSel = document.getElementById('ct-camp-map');
  const mapId = parseInt(mapSel?.value || '1', 10);
  const loadEl = document.getElementById('ct-camp-loading');
  let camp = window.__PORTAL_CAMPAIGN_CACHE__?.[mapId] || null;
  if (!camp && typeof window.fetchCampaignMap === 'function') {
    if (loadEl) loadEl.textContent = '⏳ Đang tải chương ' + mapId + '...';
    camp = await window.fetchCampaignMap(mapId);
    if (loadEl) loadEl.textContent = '';
    if (camp && camp.ok) {
      window.__PORTAL_CAMPAIGN_CACHE__ = window.__PORTAL_CAMPAIGN_CACHE__ || {};
      window.__PORTAL_CAMPAIGN_CACHE__[mapId] = camp;
    }
  }
  if (camp && camp.ok) {
    window.__PORTAL_CAMPAIGN__ = camp;
    populateCampaignNodes(camp);
    onCampaignNodeChange();
  }
}

function onCampaignNodeChange(keepOverrides) {
  const camp = window.__PORTAL_CAMPAIGN__;
  if (!camp || !camp.ok) return;
  const nodeNo = parseInt(document.getElementById('ct-camp-node')?.value || '0', 10);
  const node = (camp.nodes || []).find(n => n.node_no === nodeNo);
  const infoEl = document.getElementById('ct-camp-info');

  const am = camp.active_map || {};
  const mapId = Number(document.getElementById('ct-camp-map')?.value || am.map_id || 1);
  const campCached = getArenaOpponentCache()['camp:' + mapId + ':' + nodeNo] || null;
  const countersHtml = (am.recommended_counters || []).map(c => '<b>' + (c.emoji || '') + ' ' + c.name_vi + '</b>').join(' • ');
  let nodeMeta = '';
  if (node) {
    const rw = node.rewards || {};
    const rwParts = [];
    if (rw.gold) rwParts.push('🪙 ' + rw.gold.toLocaleString());
    if (rw.food) rwParts.push('🍖 ' + rw.food.toLocaleString());
    if (rw.orb_amount) rwParts.push('🔮 ' + rw.orb_amount + ' mảnh ' + (rw.orb_species_name || ''));
    if (rw.dragon_species_name) rwParts.push('🐉 ' + rw.dragon_species_name);
    const cacheTag = campCached?.rounds ? ' • <span style="color:var(--green);font-weight:700">✅ Đã có dữ liệu thực chiến</span>' : '';
    nodeMeta = '<div><b>Ải ' + node.node_no + ':</b> CP Địch <b style="color:var(--gold-light)">' + (node.total_enemy_cp || 0).toLocaleString() + '</b>' +
      (rwParts.length ? ' • Thưởng: ' + rwParts.join(' • ') : '') + cacheTag + '</div>';
  }
  if (infoEl) {
    infoEl.innerHTML =
      (am.terrain_name_vi ? '<div><b>🌋 Địa hình: ' + am.terrain_name_vi + '</b> — ' + (am.terrain_desc_vi || '') + (countersHtml ? ' • Khắc địa hình: ' + countersHtml : '') + '</div>' : '') +
      nodeMeta;
  }

  const campRounds = campCached?.rounds || null;
  const cachedLaneKeys = campRounds ? ['1', '2', '3'].filter(k => Array.isArray(campRounds[k]) && campRounds[k].length) : [];
  const hasCachedRounds = cachedLaneKeys.length > 0;
  if (hasCachedRounds && (document.getElementById('ct-battle-mode')?.value || 'campaign') === 'campaign') {
    if (!keepOverrides) {
      const effLanes = cachedLaneKeys.map(k => ({
        dragons: campRounds[k].map(u => ({ species_id: String(u.speciesId || u.species_id || '') })),
      }));
      setEnemyLaneSlots(effLanes);
      cachedLaneKeys.forEach((k, li) => {
        campRounds[k].slice(0, 3).forEach((cu, si) => {
          const idx = li * 3 + si;
          const sid = parseInt(String(cu.speciesId || cu.species_id || '').replace(/[^0-9]/g, ''), 10);
          if (sid && Array.isArray(cu.skills) && cu.skills.length) {
            const skIds = cu.skills.slice(0, 4).map(s => typeof s === 'string' ? s : (s?.id || '')).filter(Boolean);
            while (skIds.length < 4) skIds.push('');
            enemyLastSpeciesIds[idx] = sid;
            enemySkillOverrides[idx] = skIds;
          }
        });
      });
    }
    window._ctOptimizedTeams = null;
    renderCounter(true);
  } else if (node && Array.isArray(node.lanes) && node.lanes.length && (document.getElementById('ct-battle-mode')?.value || 'campaign') === 'campaign') {
    if (!keepOverrides) setEnemyLaneSlots(node.lanes);
    window._ctOptimizedTeams = null;
    renderCounter(true);
  }
}

window._ctRunOptimizeOnce = false;
window._ctOptimizedTeams = null;
window.runCounterOptimize = function() {
  window._ctRunOptimizeOnce = true;
  renderCounter(false);
};
window.resetCounterToCurrent = function() {
  window._ctRunOptimizeOnce = false;
  window._ctOptimizedTeams = null;
  renderCounter(false);
};

function onCounterBattleModeChange() {
  window._ctRunOptimizeOnce = false;
  window._ctOptimizedTeams = null;
  const mode = document.getElementById('ct-battle-mode')?.value || 'campaign';
  const isArena = mode === 'arena';
  const isBoss = mode === 'boss';
  const isAbyss = mode === 'abyss';
  updateCampaignBarVisibility();
  const t1 = document.getElementById('ct-enemy-team-1');
  const t2 = document.getElementById('ct-enemy-team-2');
  const s0 = document.getElementById('ct-enemy-subhead-0');
  if (t1) t1.style.display = isArena ? '' : 'none';
  if (t2) t2.style.display = isArena ? '' : 'none';
  if (s0) s0.style.display = isArena ? '' : 'none';
  const abLen = (isAbyss && Array.isArray(window.__PORTAL_ABYSS__?.abyss?.next_floor_spec?.enemies))
    ? window.__PORTAL_ABYSS__.abyss.next_floor_spec.enemies.length
    : 3;
  const slots0 = document.querySelectorAll('#ct-enemy-team-0 .enemy-slot');
  slots0.forEach((el, idx) => { el.style.display = ((isBoss && idx > 0) || (isAbyss && idx >= abLen)) ? 'none' : ''; });
  const eh = document.getElementById('ct-enemy-heading');
  const mh = document.getElementById('ct-matchup-heading');
  if (eh) eh.textContent = isBoss ? '👹 Chọn 1 Boss Đối Phương' : (isAbyss ? '🗼 Đội Hình Địch Tầng Abyss' : (isArena ? '🎯 Chọn 3 Đội Hình Đối Phương (3 × 3 = 9 Rồng)' : '🎯 Chọn Đội Hình Đối Phương (3 Rồng)'));
  if (mh) mh.textContent = isBoss ? '⚔️ Đội Hình Đánh Boss Tối Ưu (3 Slot — Khắc 1 Boss)' : (isAbyss ? '⚔️ Đội Hình Vượt Tầng Abyss Tối Ưu (3 Slot)' : (isArena ? '⚔️ 3 Đội Hình Khắc Chế Tối Ưu (Không trùng rồng — 9 Slot)' : '⚔️ Đội Hình Khắc Chế Tối Ưu (3 Rồng)'));
  if (isBoss) {
    const bossSid = parseInt(String(window.__PORTAL_COMBAT__?.world_boss?.species_id || '').replace(/[^\\d]/g, ''), 10);
    const en0 = document.getElementById('en-0');
    if (bossSid && en0 && BY_ID[bossSid]) {
      en0.value = String(bossSid);
      if (_dselRegistry['en-0']) _dselRegistry['en-0'].sync();
    }
  }
  if (isAbyss) {
    window.applyAbyssFloorToCounter(true);
    return;
  }
  if (mode === 'campaign' && window.__PORTAL_CAMPAIGN__?.ok) {
    onCampaignNodeChange();
    return;
  }
  renderCounter();
}

function overrideCounterSlot(globalSlotIdx, dragonId) {
  if (!dragonId) {
    manualCounterOverrides[globalSlotIdx] = null;
    manualCounterUidOverrides[globalSlotIdx] = '';
    renderCounter(true);
    return;
  }
  const prevFlat = (window._lastCounterTeams || []).flat();
  const oldDragon = prevFlat[globalSlotIdx];
  const dupIdx = prevFlat.findIndex((x, i) => i !== globalSlotIdx && x && x.id === dragonId);
  if (dupIdx >= 0 && oldDragon && oldDragon.id !== dragonId) {
    manualCounterOverrides[dupIdx] = oldDragon.id;
    manualCounterUidOverrides[dupIdx] = manualCounterUidOverrides[globalSlotIdx] || '';
  }
  for (let i = 0; i < manualCounterOverrides.length; i++) {
    if (i !== globalSlotIdx && i !== dupIdx && manualCounterOverrides[i] === dragonId) {
      manualCounterOverrides[i] = null;
      manualCounterUidOverrides[i] = '';
    }
  }
  manualCounterOverrides[globalSlotIdx] = dragonId;
  manualCounterUidOverrides[globalSlotIdx] = '';
  renderCounter(true);
}

function getEffectiveEnemyForSlot(en, idx) {
  const ov = enemySkillOverrides[idx];
  if (!en || !Array.isArray(ov)) return en;
  const cat = getSkillCatalog();
  const allowed = getAllowedSkillsForDragon(en);
  const resolved = ov.map((sid, sIdx) => {
    const found = cat.byId.get(sid) || allowed.find(s => (s.id || s.name) === sid) || (en.skills && en.skills[sIdx]);
    return found || { id: sid, name: sid, element: en.primaryElement, power: 0, cooldown: 0 };
  });
  return Object.assign({}, en, { skills: resolved, _customSkills: true });
}

window.overrideEnemySkill = function(enemyIdx, skillSlotIdx, skillId) {
  const id = parseInt(document.getElementById('en-' + enemyIdx)?.value, 10);
  const en = BY_ID[id];
  if (!en) return;
  if (!Array.isArray(enemySkillOverrides[enemyIdx])) {
    const defIds = (en.skills || []).slice(0, 4).map(s => s.id || s.name || '');
    while (defIds.length < 4) defIds.push('');
    enemySkillOverrides[enemyIdx] = defIds;
  }
  enemySkillOverrides[enemyIdx][skillSlotIdx] = skillId;
  renderCounter(true);
};

window.resetEnemySkills = function(enemyIdx) {
  enemySkillOverrides[enemyIdx] = null;
  renderCounter(true);
};

window.overrideCounterUid = function(globalSlotIdx, uid) {
  const cleanUid = uid || '';
  if (cleanUid) {
    for (let i = 0; i < manualCounterUidOverrides.length; i++) {
      if (i !== globalSlotIdx && manualCounterUidOverrides[i] === cleanUid) {
        manualCounterUidOverrides[i] = '';
      }
    }
  }
  manualCounterUidOverrides[globalSlotIdx] = cleanUid;
  renderCounter(true);
};

window.uiSwapSkillBtn = async function(btn) {
  if (typeof window.swapDragonSkill !== 'function') return;
  const uid = btn.getAttribute('data-uid');
  const sel = btn.parentElement?.querySelector('.swap-slot-sel');
  const slot = parseInt((sel ? sel.value : btn.getAttribute('data-slot')) || '0', 10);
  const skillId = btn.getAttribute('data-skill');
  const msgEl = btn.closest('.matchup-card')?.querySelector('.skill-swap-msg');
  const orig = btn.textContent;
  btn.disabled = true; btn.textContent = '⏳...';
  try {
    const res = await window.swapDragonSkill(uid, slot, skillId);
    if (msgEl) {
      msgEl.innerHTML = res.ok
        ? '<span style="color:var(--green)">✅ ' + farmEsc(res.message) + '</span>'
        : '<span style="color:var(--red)">❌ ' + farmEsc(res.error) + '</span>';
    }
  } finally {
    btn.disabled = false; btn.textContent = orig;
  }
};

window.uiApplyRecommendedSkills = async function(btn) {
  if (typeof window.applyRecommendedSkills !== 'function') return;
  const uid = btn.getAttribute('data-uid');
  let swaps = [];
  try { swaps = JSON.parse(btn.getAttribute('data-swaps') || '[]'); } catch (e) {}
  const msgEl = btn.closest('.matchup-card')?.querySelector('.skill-swap-msg');
  const orig = btn.textContent;
  btn.disabled = true; btn.textContent = '⏳ Đang đổi...';
  try {
    const res = await window.applyRecommendedSkills(uid, swaps);
    if (msgEl) {
      msgEl.innerHTML = res.ok
        ? '<span style="color:var(--green)">✅ ' + farmEsc(res.message) + '</span>'
        : '<span style="color:var(--red)">❌ ' + farmEsc(res.error) + '</span>';
    }
  } finally {
    btn.disabled = false; btn.textContent = orig;
  }
};

function scoreSynergiesForCtx(syns, ctx, mult) {
  const list = (syns && syns.list) || [];
  const prefSyn = getPreferredSynergies();
  let prefBonus = 0;
  if (prefSyn.size) {
    const boost = 58 * Math.max(1, mult || 1);
    list.forEach(sn => {
      if (matchesPreferredSynergy(sn.id, prefSyn)) prefBonus += boost;
    });
  }
  if (ctx && ctx.isBoss) {
    return prefBonus + list.reduce((acc, sn) => {
      if (sn.id === 'inferno_3') return acc + 55;
      if (sn.id === 'inferno_2') return acc + 36;
      if (sn.id === 'celestial_order') return acc + 34;
      if (sn.id === 'prismatic_harmony') return acc + 42;
      if (sn.id === 'storm_radiance') return acc + 28;
      return acc + 4;
    }, 0);
  }
  if (ctx && ctx.noShieldHeal) {
    return prefBonus + list.reduce((acc, sn) => {
      if (sn.id === 'frost_tide') return acc + 10 * mult;
      if (sn.id === 'verdant_earth') return acc + 12 * mult;
      return acc + (sn.w || 0) * mult;
    }, 0);
  }
  return prefBonus + (syns?.totalWeight || 0) * mult;
}

function solveOptimalTrio(enemies, pool, usedIds, mode, ownedOnly, ctx) {
  const isNotBanned = d => !(ctx && ctx.bannedSpeciesIds && ctx.bannedSpeciesIds.has(d.id));
  let avail = pool.filter(d => !usedIds.has(d.id) && isNotBanned(d));
  if (avail.length < 3) {
    avail = DATA.dragons.filter(d => !usedIds.has(d.id) && isNotBanned(d) && (!ownedOnly || ownedSet.size === 0 || ownedSet.has(d.id)));
  }
  if (avail.length < 3) avail = DATA.dragons.filter(d => !usedIds.has(d.id) && isNotBanned(d));
  if (avail.length < 3) avail = pool.filter(d => !usedIds.has(d.id));
  const maxM = ctx?.maxMythicPerTeam ?? 99;
  const rankedPerSlot = [0, 1, 2].map(si =>
    avail.map(d => scoreCandidateForSlot(d, enemies, si, mode, ownedOnly, ctx)).sort((a, b) => b.total - a.total)
  );
  const prefElems = getPreferredSynergyReqElems(getPreferredSynergies());
  const topK = rankedPerSlot.map(arr => {
    const base = arr.slice(0, 20);
    if (!prefElems.size || arr.length <= 20) return base;
    const seen = new Set(base.map(c => c.dragon.id));
    const extra = arr.slice(20).filter(c => !seen.has(c.dragon.id) && (c.dragon.elementKeys || []).some(e => prefElems.has(e))).slice(0, 6);
    return extra.length ? base.concat(extra) : base;
  });
  let bestCombo = null;
  let bestSum = -Infinity;
  const synMult = mode === 'synergy' ? 2.4 : 1.0;
  for (let i = 0; i < topK[0].length; i++) {
    const m0 = String(topK[0][i].dragon.rarity || topK[0][i].dragon.tier || '').toUpperCase() === 'M' ? 1 : 0;
    for (let j = 0; j < topK[1].length; j++) {
      if (topK[1][j].dragon.id === topK[0][i].dragon.id) continue;
      const m1 = m0 + (String(topK[1][j].dragon.rarity || topK[1][j].dragon.tier || '').toUpperCase() === 'M' ? 1 : 0);
      if (m1 > maxM) continue;
      for (let k = 0; k < topK[2].length; k++) {
        if (topK[2][k].dragon.id === topK[0][i].dragon.id || topK[2][k].dragon.id === topK[1][j].dragon.id) continue;
        const m2 = m1 + (String(topK[2][k].dragon.rarity || topK[2][k].dragon.tier || '').toUpperCase() === 'M' ? 1 : 0);
        if (m2 > maxM) continue;
        const syns = calcTeamSynergies([topK[0][i].dragon, topK[1][j].dragon, topK[2][k].dragon]);
        const synScore = scoreSynergiesForCtx(syns, ctx, synMult);
        const s = topK[0][i].total + topK[1][j].total + topK[2][k].total + synScore;
        if (s > bestSum) {
          bestSum = s;
          bestCombo = [topK[0][i], topK[1][j], topK[2][k]];
        }
      }
    }
  }
  if (!bestCombo) {
    bestCombo = [rankedPerSlot[0][0], rankedPerSlot[1][0], rankedPerSlot[2][0]];
  }
  return { bestCombo, rankedPerSlot };
}

function renderCounterCard(c, enemies, si, globalSlotIdx, rankedPerSlot) {
  const d = c.dragon;
  const en = enemies[si] || enemies[0];
  const m = c.m1;

  const uidCandidates = getOwnedUidPool().list
    .filter(x => x.speciesId === d.id)
    .sort((a, b) => (b.cp - a.cp) || (b.level - a.level) || (b.stars - a.stars));
  const selectedUid = (manualCounterUidOverrides[globalSlotIdx] && uidCandidates.some(x => x.dragon_uid === manualCounterUidOverrides[globalSlotIdx]))
    ? manualCounterUidOverrides[globalSlotIdx]
    : '';
  const activeUnit = selectedUid ? uidCandidates.find(x => x.dragon_uid === selectedUid) : null;
  const displayUnit = activeUnit || uidCandidates[0] || null;
  const skInfo = recommendCounterSkills(d, enemies, si, selectedUid);

  const mkSkillRow = (emoji, name, mult, isOff, locked, elemKey) => {
    const tone = mult === 2
      ? (isOff ? 'is-good' : 'is-warn')
      : (mult === 0.5 ? (isOff ? 'is-warn' : 'is-resist') : 'is-neutral');
    const txt = mult === 2 ? '2x' : (mult === 0.5 ? '0.5x' : '1x');
    const tip = (elemKey ? elemLabel(elemKey) + ' • ' : '') + name + ': ' + txt;
    return '<div class="mx-sk-row' + (locked ? ' is-locked' : '') + '" title="' + farmEsc(tip) + '">'
      + '<span class="mx-sk-name">' + farmEsc((emoji || '⚡') + ' ' + name) + (locked ? ' 🔒' : '') + '</span>'
      + '<span class="mx-pill ' + tone + '">' + txt + '</span>'
      + '</div>';
  };

  const mySkList = skInfo.currentSkills || [];
  const myUnlocked = mySkList.filter(s => !s.locked);
  const actualBestOff = myUnlocked.length
    ? Math.max(...myUnlocked.map(s => Number(s.mult) || 1))
    : m.bestOff;
  const offTone = actualBestOff === 2 ? 'is-good' : (actualBestOff === 0.5 ? 'is-warn' : 'is-neutral');
  const offPillTxt = actualBestOff === 2 ? '2x' : (actualBestOff === 0.5 ? '0.5x' : '1x');
  const offRowsHtml = mySkList.length
    ? mySkList.map(s => mkSkillRow(s.emoji || ELEM_BY_KEY[s.elemKey]?.emoji, s.name || s.id, s.mult, true, !!s.locked, s.elemKey)).join('')
    : (d.elementKeys || []).map(el => mkSkillRow(ELEM_BY_KEY[el]?.emoji, el, getMultiplier(el, en.primaryElement), true, false, el)).join('');

  const enSkList = Array.isArray(en.skills) ? en.skills.slice(0, 4) : [];
  const enMults = enSkList.length
    ? enSkList.map(s => {
        const el = getSkillElementKey(s);
        return (el && d.primaryElement) ? getMultiplier(el, d.primaryElement) : 1;
      })
    : [];
  const actualWorstDef = enMults.length ? Math.max(...enMults) : m.worstDef;
  const defTone = actualWorstDef === 2 ? 'is-warn' : (actualWorstDef === 0.5 ? 'is-resist' : 'is-neutral');
  const defPillTxt = actualWorstDef === 2 ? '2x' : (actualWorstDef === 0.5 ? '0.5x' : '1x');
  const defRowsHtml = enSkList.length
    ? enSkList.map((s, idx) => {
        const el = getSkillElementKey(s);
        return mkSkillRow(s.emoji || ELEM_BY_KEY[el]?.emoji, s.name || s.id || el, enMults[idx], false, false, el);
      }).join('')
    : getDragonAttackElements(en).map(el => mkSkillRow(ELEM_BY_KEY[el]?.emoji, el, getMultiplier(el, d.primaryElement), false, false, el)).join('');

  const matchupStripHtml = '<div class="mx-strip">'
    + '<div class="mx-box ' + offTone + '" title="Chi tiết từng chiêu của rồng mình đánh vào Hệ Chính địch (' + farmEsc(elemLabel(en.primaryElement)) + ')">'
    +   '<div class="mx-head"><span class="mx-lbl">⚔️ Mình → ' + farmEsc(ELEM_BY_KEY[en.primaryElement]?.emoji || '') + ' ' + farmEsc(en.primaryElement || '?') + '</span></div>'
    +   '<div class="mx-rows">' + offRowsHtml + '</div>'
    + '</div>'
    + '<div class="mx-box ' + defTone + '" title="Chi tiết từng chiêu của địch đánh vào Hệ Chính mình (' + farmEsc(elemLabel(d.primaryElement)) + ')">'
    +   '<div class="mx-head"><span class="mx-lbl">🛡️ Địch → ' + farmEsc(ELEM_BY_KEY[d.primaryElement]?.emoji || '') + ' ' + farmEsc(d.primaryElement || '?') + '</span></div>'
    +   '<div class="mx-rows">' + defRowsHtml + '</div>'
    + '</div>'
    + '</div>';

  const countMultBuckets = (mults) => {
    let c2 = 0, c1 = 0, c05 = 0;
    mults.forEach(v => {
      if (v === 2) c2++;
      else if (v === 0.5) c05++;
      else c1++;
    });
    return { c2, c1, c05 };
  };
  const renderCountGroup = (ico, b, isOff) => {
    const pills = [];
    if (b.c2 > 0) pills.push('<span class="mx-pill ' + (isOff ? 'is-good' : 'is-warn') + '">2x<span class="mx-cnt">(' + b.c2 + ')</span></span>');
    if (b.c1 > 0) pills.push('<span class="mx-pill is-neutral">1x<span class="mx-cnt">(' + b.c1 + ')</span></span>');
    if (b.c05 > 0) pills.push('<span class="mx-pill ' + (isOff ? 'is-warn' : 'is-resist') + '">0.5x<span class="mx-cnt">(' + b.c05 + ')</span></span>');
    if (!pills.length) pills.push('<span class="mx-pill is-neutral">—</span>');
    return '<span class="alt-meta-ico">' + ico + '</span><span class="alt-meta-pills">' + pills.join('') + '</span>';
  };

  const alts = rankedPerSlot[si].filter(x => x.dragon.id !== d.id).slice(0, 6);
  const altHtml = alts.map(a => {
    const ad = a.dragon;
    const adSkInfo = recommendCounterSkills(ad, enemies, si, '');
    const adUnlocked = (adSkInfo.currentSkills || []).filter(s => !s.locked);
    const adOffMults = adUnlocked.length
      ? adUnlocked.map(s => Number(s.mult) || 1)
      : (ad.elementKeys || []).map(el => getMultiplier(el, en.primaryElement));
    const adDefMults = enSkList.length
      ? enSkList.map(s => {
          const el = getSkillElementKey(s);
          return (el && ad.primaryElement) ? getMultiplier(el, ad.primaryElement) : 1;
        })
      : getDragonAttackElements(en).map(el => getMultiplier(el, ad.primaryElement));
    const offB = countMultBuckets(adOffMults);
    const defB = countMultBuckets(adDefMults);
    const offPill = renderCountGroup('⚔️', offB, true);
    const defPill = renderCountGroup('🛡️', defB, false);
    const fmtBucketTip = (b) => {
      const parts = [];
      if (b.c2) parts.push(b.c2 + ' chiêu 2x');
      if (b.c1) parts.push(b.c1 + ' chiêu 1x');
      if (b.c05) parts.push(b.c05 + ' chiêu 0.5x');
      return parts.join(', ') || '—';
    };
    const tipParts = [
      'Hệ chính (Thủ): ' + elemLabel(ad.primaryElement),
      'Mình đánh: ' + fmtBucketTip(offB),
      'Địch đánh: ' + fmtBucketTip(defB),
      ...(ad.passive && ad.passive.name ? ['Nội tại: ' + ad.passive.name + (ad.passive.description ? ' — ' + ad.passive.description : '')] : []),
      'Bấm để thay vào Slot ' + (si + 1),
    ];
    const pasMini = (ad.passive && ad.passive.name)
      ? '<div style="display:flex;align-items:center;gap:4px"><span style="color:#c4b5fd;font-size:10px;background:rgba(167,139,250,.10);border:1px solid rgba(167,139,250,.28);border-radius:4px;padding:1px 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%" title="' + farmEsc(ad.passive.name + (ad.passive.description ? ': ' + ad.passive.description : '')) + '">✨ ' + farmEsc(ad.passive.name) + '</span></div>'
      : '';
    const ownMini = ad.owned
      ? ' <span style="color:#6ee7b7;font-size:10px">Lv.' + (ad.owned.maxLevel || 1) + (ad.owned.bestCp ? '•' + ad.owned.bestCp.toLocaleString() : '') + '</span>'
      : '';
    const usedInfo = window._counterUsedWhere?.get(ad.id);
    const usedTag = (usedInfo && usedInfo.gIdx !== globalSlotIdx)
      ? ' <span style="color:#fcd34d;font-size:9.5px;background:rgba(245,158,11,.15);border:1px solid rgba(245,158,11,.35);border-radius:4px;padding:0 4px">' + usedInfo.label + '</span>'
      : '';
    return '<div class="alt-row" onclick="overrideCounterSlot(' + globalSlotIdx + ',' + ad.id + ')" title="' + farmEsc(tipParts.join(' • ')) + '">' +
      '<div style="display:flex;align-items:center;gap:6px;min-width:0;flex:1">' +
        (ad.avatarPath ? '<img src="' + ad.avatarPath + '" alt="" style="flex-shrink:0">' : '') +
        '<div style="display:flex;flex-direction:column;gap:3px;min-width:0">' +
          '<div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap">' +
            '<b>' + ad.code + ' ' + ad.name + '</b> <span class="badge tier-' + (ad.tier || 'C') + '" style="margin:0">' + (ad.tier || '?') + '</span> <span class="alt-elem" title="Hệ chính (Thủ)">' + elemLabel(ad.primaryElement) + '</span>' + ownMini + usedTag +
          '</div>' +
          pasMini +
        '</div>' +
      '</div>' +
      '<span class="alt-meta">' + offPill + defPill + '</span>' +
    '</div>';
  }).join('');

  const dispLv = activeUnit ? activeUnit.level : (d.owned?.maxLevel || 1);
  const dispStars = activeUnit ? activeUnit.stars : (d.owned?.maxStars || 0);
  const dispCp = activeUnit ? activeUnit.cp : (d.owned?.bestCp || 0);
  const dispHp = activeUnit ? activeUnit.hp : (d.owned?.bestHp || 0);
  const dispAtk = activeUnit ? activeUnit.atk : (d.owned?.bestAtk || 0);
  const dispSpd = activeUnit ? activeUnit.spd : (d.owned?.bestSpd || 0);

  const ownedInfoHtml = d.owned
    ? '<div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center">' +
        '<span class="owned-pill" style="margin:0;padding:2px 8px;font-size:11px">✓ Sở hữu • Lv.' + dispLv + (dispStars ? ' ' + dispStars + '★' : '') + (dispCp ? ' • ⚡ CP ' + dispCp.toLocaleString() : '') + (activeUnit ? ' • #' + activeUnit.dragon_uid.slice(0, 6) : '') + '</span>' +
      '</div>'
    : '';
  const statsBlockHtml = (d.owned && dispCp)
    ? '<div style="font-size:11px;color:var(--gold-light);font-weight:600">Hiện tại: ❤️ ' + (dispHp || 0).toLocaleString() + ' • ⚔️ ' + (dispAtk || 0).toLocaleString() + ' • ⚡ ' + dispSpd + '</div>' +
      '<div style="font-size:10.5px;color:var(--muted)">Max Lv.40: ❤️ ' + (d.stats?.hp5 || 0).toLocaleString() + ' • ⚔️ ' + (d.stats?.atk5 || 0).toLocaleString() + ' • ⚡ ' + (d.stats?.spd || 0) + '</div>'
    : '<div style="font-size:11px;color:var(--muted)">❤️ ' + (d.stats?.hp5 || 0).toLocaleString() + ' • ⚔️ ' + (d.stats?.atk5 || 0).toLocaleString() + ' • ⚡ ' + (d.stats?.spd || 0) + '</div>';

  const multBadge = (mult) => mult === 2
    ? '<span style="color:#6ee7b7;font-weight:700">2x</span>'
    : (mult === 0.5 ? '<span style="color:#fca5a5">0.5x</span>' : '<span style="color:var(--muted)">1x</span>');
  const curSkillsHtml = skInfo.currentSkills.length
    ? '<div style="background:var(--inset);border:1px solid var(--border-subtle);border-radius:7px;padding:6px 8px;font-size:11px;display:flex;flex-direction:column;gap:3px">'
      + '<div style="color:var(--muted);font-weight:700">📦 Skill hiện có' + (skInfo.isLiveOwned ? ' (của bạn • Mở ' + skInfo.unlockedSlots + '/4 ô)' : ' (mặc định)') + ':</div>'
      + '<div style="display:flex;flex-wrap:wrap;gap:4px">'
      + skInfo.currentSkills.map(s =>
          '<span style="background:var(--panel);border:1px solid ' + (s.locked ? 'rgba(255,255,255,.08)' : 'var(--border)') + ';border-radius:5px;padding:2px 6px;font-size:10.5px;' + (s.locked ? 'opacity:.55;' : '') + '">'
          + '<span style="color:var(--muted)">#' + (s.slotIndex + 1) + '</span> '
          + (s.locked ? '🔒 Lv.' + s.reqLv : (farmEsc((s.emoji || '⚡') + ' ' + (s.name || s.id))
            + (skInfo.isLiveOwned && s.skillLv ? ' <span style="color:var(--gold)">Lv.' + s.skillLv + '</span>' : '')
            + ' • <span style="color:#94a3b8">CD ' + Number(s.cooldown || 0) + '</span>'
            + ' • ' + multBadge(s.mult)))
          + '</span>'
        ).join('')
      + '</div></div>'
    : '';
  const canSwapLive = !!(skInfo.isLiveOwned && skInfo.dragonUid && typeof window.swapDragonSkill === 'function');
  const swapsJson = canSwapLive && skInfo.swaps.length ? farmEsc(JSON.stringify(skInfo.swaps)) : '';
  const recSkillsHtml = skInfo.recommended4.length
    ? '<div style="background:rgba(16,185,129,.06);border:1px solid rgba(52,211,153,.28);border-radius:7px;padding:6px 8px;font-size:11px;display:flex;flex-direction:column;gap:4px">'
      + '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">'
      +   '<span style="color:#6ee7b7;font-weight:700">🎯 Đề xuất Skill (' + skInfo.unlockedSlots + ' ô đang mở):</span>'
      +   (canSwapLive && skInfo.swaps.length
            ? '<button type="button" data-uid="' + farmEsc(skInfo.dragonUid) + '" data-swaps="' + swapsJson + '" onclick="uiApplyRecommendedSkills(this)" style="background:rgba(16,185,129,.22);color:#6ee7b7;border:1px solid rgba(52,211,153,.55);border-radius:5px;padding:2px 8px;cursor:pointer;font-size:10.5px;font-weight:700">⚡ Đổi tất cả (' + skInfo.swaps.length + ')</button>'
            : '')
      + '</div>'
      + skInfo.recommended4.map((s, rIdx) => {
          const slotOpts = Array.from({ length: skInfo.unlockedSlots }, (_, idx) =>
            '<option value="' + idx + '"' + (idx === (s.targetSlot ?? rIdx) ? ' selected' : '') + '>Ô #' + (idx + 1) + '</option>'
          ).join('');
          const swapBtn = (!s.isEquipped && canSwapLive && s.id)
            ? '<span style="display:inline-flex;align-items:center;gap:3px;flex-shrink:0">'
              + '<select class="swap-slot-sel" style="background:var(--inset);color:var(--text);border:1px solid rgba(245,158,11,.45);border-radius:4px;padding:1px 4px;font-size:10px">' + slotOpts + '</select>'
              + '<button type="button" data-uid="' + farmEsc(skInfo.dragonUid) + '" data-skill="' + farmEsc(s.id) + '" onclick="uiSwapSkillBtn(this)" title="Lưu đổi skill" style="background:rgba(16,185,129,.18);color:#6ee7b7;border:1px solid rgba(52,211,153,.5);border-radius:4px;padding:1px 6px;cursor:pointer;font-size:10px;font-weight:700">💾 Lưu</button>'
              + '</span>'
            : (s.isEquipped
                ? '<span style="color:#6ee7b7;font-size:10px;font-weight:700">✓ Đã có</span>'
                : '<span style="color:#fcd34d;font-size:10px;font-weight:700">🔄 Nên đổi</span>');
          const sigBadge = s.isSignature ? ' <span style="color:var(--gold-light);font-weight:700">Sig</span>' : '';
          const extraCover = (s.cover2Slots && s.cover2Slots.length)
            ? (s.mDirect === 2
              ? ' <span style="color:#7dd3fc" title="Cũng khắc 2x vào ' + farmEsc((s.cover2Names || []).join(', ')) + '">(+2x Địch ' + s.cover2Slots.join(', ') + ')</span>'
              : ' <span style="color:#7dd3fc" title="Đánh slot hiện tại ' + s.mDirect + 'x, nhưng khắc 2x vào ' + farmEsc((s.cover2Names || []).join(', ')) + '">(2x Địch ' + s.cover2Slots.join(', ') + ')</span>')
            : '';
          const recChip = '<span style="background:var(--panel);border:1px solid var(--border);border-radius:5px;padding:2px 7px;font-size:10.5px;display:inline-flex;align-items:center;gap:4px;flex-wrap:wrap">'
            + '<span style="color:var(--text);font-weight:600">' + farmEsc((s.emoji || '⚡') + ' ' + (s.name || s.id)) + '</span>'
            + sigBadge
            + ' <span style="color:var(--muted)">• P' + (Number(s.power) || 0) + '</span>'
            + ' <span style="color:#94a3b8">• CD ' + (Number(s.cooldown) || 0) + '</span>'
            + ' • ' + multBadge(s.mDirect)
            + extraCover
            + '</span>';
          return '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:10.5px;border-top:1px solid rgba(255,255,255,.04);padding-top:3px">'
            + recChip
            + swapBtn
            + '</div>';
        }).join('')
      + '<div class="skill-swap-msg" style="font-size:10.5px"></div>'
      + '</div>'
    : '';
  const defWarnHtml = (m.def2xSkills && m.def2xSkills.length)
    ? '<div style="font-size:10.5px;color:#fca5a5">⚠️ Chiêu địch đánh 2x: ' + m.def2xSkills.map(s => farmEsc((s.emoji || '⚡') + ' ' + s.name)).join(', ') + '</div>'
    : '';

  const isManual = !!manualCounterOverrides[globalSlotIdx];
  const pickOptsHtml = DATA.dragons.slice().sort((a, b) =>
    (Number(!!b.owned) - Number(!!a.owned))
    || ((b.owned?.bestCp || 0) - (a.owned?.bestCp || 0))
    || ((b.owned?.maxLevel || 0) - (a.owned?.maxLevel || 0))
    || (a.id - b.id)
  ).map(x => '<option value="' + x.id + '"' + (x.id === d.id ? ' selected' : '') + '>' + farmEsc(x.code + ' ' + x.name) + '</option>').join('');

  const uidPickHtml = uidCandidates.length >= 2
    ? '<div style="margin-top:5px">' +
        '<div style="font-size:10.5px;color:#7dd3fc;font-weight:700;margin-bottom:3px">🆔 Chọn cá thể (' + uidCandidates.length + ' con cùng loài):</div>' +
        '<select onchange="overrideCounterUid(' + globalSlotIdx + ',this.value)" style="width:100%;background:var(--inset);color:var(--text);border:1px solid rgba(56,189,248,.45);border-radius:6px;padding:4px 7px;font-size:11px">' +
          '<option value="">✨ Tự động (mạnh nhất)</option>' +
          uidCandidates.map(u =>
            '<option value="' + farmEsc(u.dragon_uid) + '"' + (u.dragon_uid === selectedUid ? ' selected' : '') + '>' +
              (u.banned ? '🚫 ' : '') + farmEsc(fmtDragonTitle({ speciesId: d.id, name_vi: u.name_vi }, false)) + ' • Lv.' + u.level + ' • ' + u.stars + '★ • ⚡' + (u.cp || 0).toLocaleString() +
            '</option>'
          ).join('') +
        '</select>' +
      '</div>'
    : '';

  const pasObj = d.passive;
  const pasName = pasObj?.name || pasObj?.name_vi || '';
  const pasDesc = pasObj?.description || pasObj?.description_vi || '';
  const passiveCardHtml = pasName
    ? '<div style="background:rgba(167,139,250,.09);border:1px solid rgba(167,139,250,.32);border-radius:7px;padding:5px 8px;font-size:10.5px;line-height:1.38">'
      + '<span style="color:#c4b5fd;font-weight:700">✨ Nội tại — <span style="color:var(--gold-light)">' + farmEsc(pasName) + '</span>:</span> '
      + '<span style="color:#e2e8f0">' + farmEsc(pasDesc) + '</span>'
      + '</div>'
    : '';

  return '<div class="matchup-card">' +
    '<div style="font-size:11px;color:var(--muted);display:flex;justify-content:space-between">' +
      '<span>Slot #' + (si + 1) + ' khắc <b style="color:#fff">' + en.name + '</b></span>' +
      '<span>Phủ 2x: <b>' + c.cover2x + '/' + enemies.length + '</b> • An toàn: <b>' + c.safeCount + '/' + enemies.length + '</b></span>' +
    '</div>' +
    '<div class="matchup-top" onclick="selectDragon(' + d.id + ')">' +
      (d.avatarPath ? '<img src="' + d.avatarPath + '" alt="">' : '') +
      '<div>' +
        '<div style="font-size:14px;font-weight:700">' + fmtDragonTitle({ id: d.id, name: d.name, name_vi: displayUnit?.name_vi }, true) + ' <span class="badge tier-' + (d.tier || 'C') + '">' + (d.tier || '?') + '</span></div>' +
        '<div style="margin-top:3px">' +
          elemBadge(d.primaryElement, true) +
          (d.secondaryElements || []).map(k => elemBadge(k, false)).join('') +
        '</div>' +
      '</div>' +
    '</div>' +
    ownedInfoHtml +
    matchupStripHtml +
    defWarnHtml +
    statsBlockHtml +
    passiveCardHtml +
    curSkillsHtml +
    recSkillsHtml +
    '<div class="alt-list"><div style="font-size:10px;color:var(--muted);margin-bottom:2px">Phương án thay thế (bấm để đổi):</div>' + altHtml + '</div>' +
    '<div style="margin-top:6px;padding-top:6px;border-top:1px solid var(--border-subtle)">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px">' +
        '<span style="font-size:10.5px;color:var(--muted);font-weight:700">🎯 Chọn tay rồng khác (ưu tiên Lv/CP cao):</span>' +
        (isManual ? '<button type="button" onclick="overrideCounterSlot(' + globalSlotIdx + ',null)" style="background:var(--elevated);color:var(--gold-light);border:1px solid var(--border);border-radius:4px;padding:1px 6px;cursor:pointer;font-size:10px">↩️ Tự động</button>' : '') +
      '</div>' +
      '<select id="ct-pick-' + globalSlotIdx + '" onchange="overrideCounterSlot(' + globalSlotIdx + ',parseInt(this.value,10))">' + pickOptsHtml + '</select>' +
      uidPickHtml +
    '</div>' +
  '</div>';
}

function renderCounter(keepOverrides) {
  syncPrefSynergyPickers();
  const isOpt = !!window._ctRunOptimizeOnce;
  window._ctRunOptimizeOnce = false;
  saveUiState();
  if (!keepOverrides) {
    manualCounterOverrides = new Array(9).fill(null);
    manualCounterUidOverrides = new Array(9).fill('');
  }
  const battleMode = document.getElementById('ct-battle-mode')?.value || 'campaign';
  const isBossMode = battleMode === 'boss';
  const isAbyssMode = battleMode === 'abyss';
  if (isAbyssMode) renderAbyssBarInfo();
  const abEnemies = isAbyssMode ? (window.__PORTAL_ABYSS__?.abyss?.next_floor_spec?.enemies || []) : [];
  const enemyCount = isBossMode ? 1 : (isAbyssMode && abEnemies.length ? Math.min(3, abEnemies.length) : 3);
  const slots0 = document.querySelectorAll('#ct-enemy-team-0 .enemy-slot');
  slots0.forEach((el, idx) => { el.style.display = ((isBossMode && idx > 0) || (isAbyssMode && idx >= enemyCount)) ? 'none' : ''; });
  let numTeams = battleMode === 'arena' ? 3 : 1;
  if (battleMode === 'campaign' && window.__PORTAL_CAMPAIGN__?.ok) {
    const mId = Number(document.getElementById('ct-camp-map')?.value || window.__PORTAL_CAMPAIGN__?.active_map?.map_id || 1);
    const nodeNo = parseInt(document.getElementById('ct-camp-node')?.value || '0', 10);
    const campNode = (window.__PORTAL_CAMPAIGN__.nodes || []).find(n => n.node_no === nodeNo);
    const campCache = (mId && nodeNo) ? getArenaOpponentCache()['camp:' + mId + ':' + nodeNo] : null;
    const cachedLanesCnt = campCache?.rounds ? ['1', '2', '3'].filter(k => Array.isArray(campCache.rounds[k]) && campCache.rounds[k].length).length : 0;
    const nodeLanesCnt = (campNode && Array.isArray(campNode.lanes)) ? campNode.lanes.length : 1;
    const maxLanes = Math.max(nodeLanesCnt, cachedLanesCnt);
    if (maxLanes > 1) numTeams = Math.min(3, maxLanes);
  }

  const enemyTeams = [];
  for (let ti = 0; ti < numTeams; ti++) {
    const trio = [];
    for (let si = 0; si < enemyCount; si++) {
      const idx = ti * 3 + si;
      const id = parseInt(document.getElementById('en-' + idx)?.value, 10);
      const en = BY_ID[id];
      if (!en) return;
      if (enemyLastSpeciesIds[idx] !== en.id) {
        enemySkillOverrides[idx] = null;
        enemyLastSpeciesIds[idx] = en.id;
      }
      const effEn = getEffectiveEnemyForSlot(en, idx);
      let cachedUnit = null;
      if (battleMode === 'arena') {
        const oppUid = document.getElementById('ct-arena-opp')?.value || '';
        const oppCache = oppUid ? getArenaOpponentCache()[oppUid] : null;
        const cu = oppCache?.rounds?.[String(ti + 1)]?.[si];
        if (cu && Number(cu.speciesId || 0) === en.id) cachedUnit = cu;
      } else if (battleMode === 'abyss') {
        const abEn = abEnemies[si];
        const abSid = abEn ? parseInt(String(abEn.species_id || '').replace(/[^\\d]/g, ''), 10) : 0;
        if (abEn && abSid === en.id) {
          cachedUnit = {
            speciesId: abSid,
            name_vi: abEn.name_vi || en.name,
            level: Number(abEn.level || 1),
            stars: Number(abEn.stars || 0),
            max_hp: Number(abEn.hp_preview || 0),
            atk: Number(abEn.atk_preview || 0),
            spd: Number(en.stats?.spd || 100),
          };
        }
      } else if (battleMode === 'campaign') {
        const mId = document.getElementById('ct-camp-map')?.value || window.__PORTAL_CAMPAIGN__?.active_map?.map_id || 1;
        const nNo = document.getElementById('ct-camp-node')?.value || 0;
        const campCache = (mId && nNo) ? getArenaOpponentCache()['camp:' + mId + ':' + nNo] : null;
        const cu = campCache?.rounds?.[String(ti + 1)]?.[si];
        if (cu && Number(cu.speciesId || 0) === en.id) cachedUnit = cu;
      }
      if (cachedUnit) effEn._cachedUnit = cachedUnit;
      trio.push(effEn);
      const weaks = getWeaknesses(en.primaryElement);
      const wkEl = document.getElementById('en-weak-' + idx);
      if (wkEl) wkEl.textContent = 'Yếu 2x: ' + (weaks.map(elemLabel).join(' / ') || '—');
      const allowedEnSkills = getAllowedSkillsForDragon(en);
      const curEnSkills = (effEn.skills || []).slice(0, 4);
      const isEnSkCustom = Array.isArray(enemySkillOverrides[idx]);
      const cachedSkillById = new Map();
      if (cachedUnit && Array.isArray(cachedUnit.skills)) {
        cachedUnit.skills.forEach(sk => {
          if (sk && typeof sk === 'object' && sk.id) cachedSkillById.set(sk.id, sk);
        });
      }
      const enSkillsHtml = '<div style="margin-top:6px;padding-top:5px;border-top:1px solid var(--border-subtle);width:100%">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px">' +
          '<span style="font-size:10.5px;color:var(--muted);font-weight:700">⚡ Skill địch (có thể đổi):</span>' +
          (isEnSkCustom ? '<button type="button" onclick="resetEnemySkills(' + idx + ')" style="background:var(--elevated);color:var(--gold-light);border:1px solid var(--border);border-radius:4px;padding:1px 6px;cursor:pointer;font-size:10px">↩️ Mặc định</button>' : '') +
        '</div>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:4px">' +
          [0, 1, 2, 3].map(skIdx => {
            const curSk = curEnSkills[skIdx];
            const curSkId = curSk ? (curSk.id || curSk.name || '') : '';
            const opts = allowedEnSkills.map(s => {
              const sid = s.id || s.name || '';
              const cSk = cachedSkillById.get(sid);
              const cdVal = cSk && cSk.cooldown != null ? Number(cSk.cooldown) : Number(s.cooldown || 0);
              const lvTag = cSk
                ? (' Lv.' + (cSk.skill_level || 1) + '•P' + (cSk.power || s.power || 0) + '•CD' + cdVal + (cSk.unlocked === false ? '🔒' : ''))
                : (' • P' + (Number(s.power) || 0) + '•CD' + cdVal);
              return '<option value="' + farmEsc(sid) + '"' + (sid === curSkId ? ' selected' : '') + '>' +
                farmEsc((s.emoji || '⚡') + ' ' + (s.name || sid) + (s.isSignature ? ' (Sig)' : '') + lvTag) +
              '</option>';
            }).join('');
            return '<select title="Skill #' + (skIdx + 1) + ' của địch" onchange="overrideEnemySkill(' + idx + ',' + skIdx + ',this.value)" style="width:100%;min-width:0;background:var(--panel);color:var(--text);border:1px solid ' + (isEnSkCustom ? 'rgba(245,158,11,.45)' : 'var(--border)') + ';border-radius:5px;padding:3px 5px;font-size:10.5px">' +
              (curSkId && !allowedEnSkills.some(s => (s.id || s.name) === curSkId) ? '<option value="' + farmEsc(curSkId) + '" selected>' + farmEsc((curSk?.emoji || '⚡') + ' ' + (curSk?.name || curSkId)) + '</option>' : '') +
              opts +
            '</select>';
          }).join('') +
        '</div>' +
      '</div>';
      const cachedMetaParts = [];
      if (cachedUnit) {
        if (cachedUnit.is_shiny) cachedMetaParts.push('✨ Shiny');
        if (cachedUnit.stars) cachedMetaParts.push(cachedUnit.stars + '★');
        if (cachedUnit.rank_label) cachedMetaParts.push(cachedUnit.rank_label);
        if (cachedUnit.crit_chance) cachedMetaParts.push('🎯 ' + cachedUnit.crit_chance + '%');
      }
      const cachedMetaLine = cachedMetaParts.length
        ? '<div style="font-size:10.5px;color:#7dd3fc;margin-top:2px">' + farmEsc(cachedMetaParts.join(' • ')) + '</div>'
        : '';
      const cachedNick = (cachedUnit && cachedUnit.name_vi && cachedUnit.name_vi !== en.name)
        ? ' <span style="color:#fcd34d;font-size:10.5px">(' + farmEsc(cachedUnit.name_vi) + ')</span>'
        : '';
      const enPasName = (cachedUnit && cachedUnit.passive_name) || en.passive?.name || en.passive?.name_vi || '';
      const enPasDesc = en.passive?.description || en.passive?.description_vi || '';
      const cachedPassive = enPasName
        ? '<div style="background:rgba(167,139,250,.08);border:1px solid rgba(167,139,250,.28);border-radius:6px;padding:4px 7px;font-size:10px;line-height:1.35;margin-top:4px">'
          + '<span style="color:#c4b5fd;font-weight:700">✨ Nội tại — <span style="color:var(--gold-light)">' + farmEsc(enPasName) + '</span>' + (enPasDesc ? ':' : '') + '</span> '
          + (enPasDesc ? '<span style="color:#e2e8f0">' + farmEsc(enPasDesc) + '</span>' : '')
          + '</div>'
        : '';
      const infoEl = document.getElementById('en-info-' + idx);
      if (infoEl) infoEl.innerHTML =
        '<div style="display:flex;align-items:center;gap:8px;width:100%">' +
          (en.avatarPath ? '<img src="' + en.avatarPath + '" alt="" onclick="selectDragon(' + en.id + ')" style="cursor:pointer">' : '') +
          '<div style="min-width:0">' +
            '<div style="font-weight:700;font-size:12px">' + en.code + ' ' + en.name + cachedNick + ' <span class="badge tier-' + (en.tier || 'C') + '">' + (en.tier || '?') + '</span></div>' +
            '<div style="margin-top:3px">' +
              elemBadge(en.primaryElement, true) +
              (en.secondaryElements || []).map(k => elemBadge(k, false)).join('') +
            '</div>' +
            '<div style="font-size:11px;color:' + (cachedUnit && cachedUnit.max_hp ? 'var(--gold-light);font-weight:600' : 'var(--muted)') + '">' +
              (cachedUnit && cachedUnit.max_hp
                ? 'Lv.' + (cachedUnit.level || 1) + ' • ❤️ ' + Number(cachedUnit.max_hp).toLocaleString() + ' • ⚔️ ' + Number(cachedUnit.atk || 0).toLocaleString() + ' • ⚡ ' + Number(cachedUnit.spd || 0)
                : '❤️ ' + (en.stats?.hp5 || 0).toLocaleString() + ' • ⚔️ ' + (en.stats?.atk5 || 0).toLocaleString() + ' • ⚡ ' + (en.stats?.spd || 0)) +
            '</div>' +
            cachedMetaLine +
            cachedPassive +
          '</div>' +
        '</div>' +
        enSkillsHtml;
    }
    enemyTeams.push(trio);
    const enSynEl = document.getElementById('ct-enemy-syn-' + ti);
    if (enSynEl) enSynEl.innerHTML = renderSynergyBadgesHtml(calcTeamSynergies(trio));
  }

  const minTier = document.getElementById('ct-mintier')?.value || '';
  const minTierRank = minTier ? tierIdx(minTier) : -1;
  const mode = document.getElementById('ct-mode')?.value || 'balanced';
  const ownedOnly = document.getElementById('ct-owned-only')?.checked;

  let pool = DATA.dragons.filter(d => {
    if (minTierRank >= 0 && tierIdx(d.tier) < minTierRank) return false;
    if (ownedOnly && ownedSet.size > 0 && !ownedSet.has(d.id)) return false;
    return true;
  });
  const neededCount = numTeams * 3;
  if (pool.length < neededCount) pool = DATA.dragons.slice();

  const ctx = getBattleContextMeta(battleMode);
  const usedIds = new Set();
  for (let gi = 0; gi < neededCount; gi++) {
    const ovId = manualCounterOverrides[gi];
    if (ovId && BY_ID[ovId] && !(ctx.bannedSpeciesIds && ctx.bannedSpeciesIds.has(ovId))) {
      usedIds.add(ovId);
    }
  }
  const hasOptSnapshot = !isOpt && Array.isArray(window._ctOptimizedTeams) && window._ctOptimizedTeams.length === numTeams;
  const showOptState = isOpt || hasOptSnapshot;
  const optBtn = document.getElementById('btn-ct-optimize');
  if (optBtn) optBtn.textContent = showOptState ? '⚡ Tối Ưu Lại' : '⚡ Tối Ưu Khắc Chế';
  const curBtn = document.getElementById('btn-ct-current');
  if (curBtn) curBtn.style.display = showOptState ? '' : 'none';

  const srvMode = battleMode === 'campaign' ? 'campaign' : 'arena';
  const srvSquads = (!showOptState && typeof getServerSquadsForMode === 'function') ? getServerSquadsForMode(srvMode) : {};
  const uidPool = !showOptState ? getOwnedUidPool() : null;
  const uidPoolMap = uidPool ? uidPool.map : null;
  const uidPoolList = uidPool ? uidPool.list : [];

  const teamResults = enemyTeams.map((enemies, ti) => {
    let bestCombo, rankedPerSlot;
    if (isOpt) {
      ({ bestCombo, rankedPerSlot } = solveOptimalTrio(enemies, pool, usedIds, mode, ownedOnly, ctx));
    } else {
      rankedPerSlot = [0, 1, 2].map(si =>
        pool.map(d => scoreCandidateForSlot(d, enemies, si, mode, ownedOnly, ctx)).sort((a, b) => b.total - a.total)
      );
      const localUsed = new Set(usedIds);
      bestCombo = [0, 1, 2].map(si => {
        if (hasOptSnapshot) {
          const snapId = window._ctOptimizedTeams[ti]?.[si];
          const snapD = snapId ? BY_ID[snapId] : null;
          if (snapD) { localUsed.add(snapD.id); return scoreCandidateForSlot(snapD, enemies, si, mode, ownedOnly, ctx); }
        }
        const uid = srvSquads[String(ti + 1)]?.[String(si + 1)] || '';
        const inst = (uid && uidPoolMap) ? uidPoolMap.get(uid) : null;
        const sp = inst ? BY_ID[inst.speciesId] : null;
        if (sp) { localUsed.add(sp.id); return scoreCandidateForSlot(sp, enemies, si, mode, ownedOnly, ctx); }
        const ownedFallback = uidPoolList.find(x => BY_ID[x.speciesId] && !localUsed.has(x.speciesId));
        if (ownedFallback) { localUsed.add(ownedFallback.speciesId); return scoreCandidateForSlot(BY_ID[ownedFallback.speciesId], enemies, si, mode, ownedOnly, ctx); }
        const staticFallback = pool.find(d => !localUsed.has(d.id)) || pool[0];
        if (staticFallback) localUsed.add(staticFallback.id);
        return scoreCandidateForSlot(staticFallback, enemies, si, mode, ownedOnly, ctx);
      });
    }
    const chosen = bestCombo.map((c, si) => {
      const gIdx = ti * 3 + si;
      const ovId = manualCounterOverrides[gIdx];
      if (ovId && BY_ID[ovId] && !(ctx.bannedSpeciesIds && ctx.bannedSpeciesIds.has(ovId))) {
        return scoreCandidateForSlot(BY_ID[ovId], enemies, si, mode, ownedOnly, ctx);
      }
      return c;
    });
    chosen.forEach(c => usedIds.add(c.dragon.id));
    return { enemies, chosen, rankedPerSlot, syns: calcTeamSynergies(chosen.map(c => c.dragon)) };
  });

  // Cross-team swap pass to avoid greedy locking across multiple teams
  const swapSynMult = mode === 'synergy' ? 2.4 : 1.0;
  if (isOpt && teamResults.length > 1) {
    let improved = true;
    for (let pass = 0; pass < 4 && improved; pass++) {
      improved = false;
      for (let t1 = 0; t1 < teamResults.length; t1++) {
        for (let t2 = t1 + 1; t2 < teamResults.length; t2++) {
          for (let s1 = 0; s1 < 3; s1++) {
            if (manualCounterOverrides[t1 * 3 + s1]) continue;
            for (let s2 = 0; s2 < 3; s2++) {
              if (manualCounterOverrides[t2 * 3 + s2]) continue;
              const r1 = teamResults[t1], r2 = teamResults[t2];
              const d1 = r1.chosen[s1].dragon, d2 = r2.chosen[s2].dragon;
              const oldSyn1 = scoreSynergiesForCtx(calcTeamSynergies(r1.chosen.map(c => c.dragon)), ctx, swapSynMult);
              const oldSyn2 = scoreSynergiesForCtx(calcTeamSynergies(r2.chosen.map(c => c.dragon)), ctx, swapSynMult);
              const oldSum = r1.chosen[s1].total + r2.chosen[s2].total + oldSyn1 + oldSyn2;

              const cand1 = scoreCandidateForSlot(d2, r1.enemies, s1, mode, ownedOnly, ctx);
              const cand2 = scoreCandidateForSlot(d1, r2.enemies, s2, mode, ownedOnly, ctx);
              const newTrio1 = r1.chosen.map((c, idx) => idx === s1 ? d2 : c.dragon);
              const newTrio2 = r2.chosen.map((c, idx) => idx === s2 ? d1 : c.dragon);
              if (ctx.maxMythicPerTeam < 99) {
                const m1c = newTrio1.filter(x => String(x.rarity || x.tier || '').toUpperCase() === 'M').length;
                const m2c = newTrio2.filter(x => String(x.rarity || x.tier || '').toUpperCase() === 'M').length;
                if (m1c > ctx.maxMythicPerTeam || m2c > ctx.maxMythicPerTeam) continue;
              }
              const newSum = cand1.total + cand2.total + scoreSynergiesForCtx(calcTeamSynergies(newTrio1), ctx, swapSynMult) + scoreSynergiesForCtx(calcTeamSynergies(newTrio2), ctx, swapSynMult);
              if (newSum > oldSum + 0.5) {
                r1.chosen[s1] = cand1;
                r2.chosen[s2] = cand2;
                r1.syns = calcTeamSynergies(newTrio1);
                r2.syns = calcTeamSynergies(newTrio2);
                improved = true;
              }
            }
          }
        }
      }
    }
  }

  window._lastCounterTeams = teamResults.map(r => r.chosen.map(c => c.dragon));
  window._counterUsedWhere = new Map();
  teamResults.forEach((r, ti) => {
    r.chosen.forEach((c, si) => {
      if (c?.dragon?.id) {
        window._counterUsedWhere.set(c.dragon.id, {
          gIdx: ti * 3 + si,
          label: numTeams > 1 ? ('Đội ' + (ti + 1) + ' #' + (si + 1)) : ('Slot #' + (si + 1)),
        });
      }
    });
  });
  const totalSlots = numTeams * 3;
  const perfectCount = teamResults.reduce((s, r) => s + r.chosen.filter(c => c.m1.bestOff === 2 && c.m1.worstDef < 2).length, 0);
  const off2xCount = teamResults.reduce((s, r) => s + r.chosen.filter(c => c.m1.bestOff === 2).length, 0);
  const totalRealCp = teamResults.reduce((s, r) => s + r.chosen.reduce((ts, c) => ts + (c.dragon.owned?.bestCp || 0), 0), 0);

  const canSave = (typeof window.savePortalSquads === 'function' || typeof window.saveArenaSquadsToPortal === 'function');
  const ctSaveHtml = canSave
    ? ' <span style="margin-left:8px;display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap">' +
        '<button type="button" class="save-arena-btn" style="padding:4px 11px;font-size:11.5px" onclick="handleSaveCounterTeam(this)">' +
          (battleMode === 'arena' ? '💾 Lưu 3 Đội lên Arena Portal' : (battleMode === 'boss' ? '💾 Lưu Đội Boss lên Arena Portal' : (battleMode === 'abyss' ? '💾 Lưu Đội Abyss lên Arena Portal' : (numTeams > 1 ? '💾 Lưu ' + numTeams + ' Đội lên Campaign Portal' : '💾 Lưu Đội lên Campaign Portal')))) +
        '</button>' +
        '<span id="ct-save-status" style="font-size:11.5px"></span>' +
      '</span>'
    : '';

  const arenaRuleHtml = (battleMode === 'arena' && window.__PORTAL_COMBAT__?.arena?.rule_name)
    ? '<div style="font-size:11px;color:#fcd34d;margin-top:3px">⚖️ Luật Arena tuần: <b>' + farmEsc(window.__PORTAL_COMBAT__.arena.rule_name) + '</b> — ' + farmEsc(window.__PORTAL_COMBAT__.arena.rule_desc || '') + '</div>'
    : '';
  const singleSynHtml = numTeams === 1 ? renderSynergyBadgesHtml(teamResults[0]?.syns) : '';

  const buildSimSide = (dragonsList, isPlayer, teamIdx, playerAvgStats) => {
    const uidPool = isPlayer ? getOwnedUidPool().list : [];
    const cat = getSkillCatalog();
    const syns = calcTeamSynergies(dragonsList);
    const synIds = new Set((syns.list || []).map(s => s.id));
    let atkMult = 1, hpMult = 1, spdMult = 1, critBonus = 0, startShieldPct = 0, endHealPct = 0;
    let skillDmgMult = 1, superEffMult = 1, dmgTakenMult = 1, startBurn = false;
    if (synIds.has('inferno_3')) { atkMult += 0.28; startBurn = true; }
    else if (synIds.has('inferno_2')) atkMult += 0.18;
    if (synIds.has('verdant_earth')) { hpMult += 0.15; endHealPct += 0.05; }
    if (synIds.has('frost_tide')) { startShieldPct += 0.18; dmgTakenMult *= 0.88; }
    if (synIds.has('storm_radiance')) { spdMult += 0.18; critBonus += 12; }
    if (synIds.has('celestial_order')) { spdMult += 0.10; skillDmgMult *= 1.15; }
    if (synIds.has('prismatic_harmony')) { hpMult += 0.12; atkMult += 0.12; spdMult += 0.12; superEffMult *= 1.15; }

    return dragonsList.map((d, si) => {
      let maxHp = Number(d.stats?.hp5 || d.stats?.hp0 || 6000);
      let atk = Number(d.stats?.atk5 || d.stats?.atk0 || 1200);
      let spd = Number(d.stats?.spd || 90);
      let crit = 5;
      let phoenixPct = 0;
      let rawSkills = (d.skills || []).slice(0, 4);
      let hasSynHp = false, hasSynAtk = false, hasSynSpd = false, hasSynCrit = false;

      if (isPlayer) {
        const gIdx = teamIdx * 3 + si;
        const prefUid = manualCounterUidOverrides[gIdx];
        const cands = uidPool.filter(x => x.speciesId === d.id).sort((a, b) => (b.cp - a.cp) || (b.level - a.level));
        const unit = (prefUid && cands.find(x => x.dragon_uid === prefUid)) || cands[0] || null;
        if (unit && unit.hp > 0) {
          maxHp = unit.hp;
          atk = unit.atk || atk;
          spd = unit.spd || spd;
          if (unit.crit_pct != null) crit = Number(unit.crit_pct || 0);
          if (Array.isArray(unit.perks)) {
            const ph = unit.perks.find(pk => String(pk?.perk_type || '').toLowerCase() === 'phoenix');
            if (ph) {
              const plv = Number(ph.perk_level || 1);
              phoenixPct = plv >= 3 ? 0.30 : (plv === 2 ? 0.22 : 0.15);
            }
          }
          const skOwned = getDragonOwnedSkillsInfo(d, unit.dragon_uid);
          if (skOwned && skOwned.ids.length) {
            const unlocked = skOwned.level >= 25 ? 4 : (skOwned.level >= 10 ? 3 : 2);
            rawSkills = skOwned.ids.slice(0, unlocked).map((sid, idx) => {
              const meta = cat.byId.get(sid) || (d.skills || []).find(s => s.id === sid) || { id: sid, power: 95, cooldown: 0 };
              const slv = skOwned.levels[idx] || 1;
              return Object.assign({}, meta, { power: Math.round((Number(meta.power) || 95) * (1 + (slv - 1) * 0.1)) });
            });
          }
        }
      } else if (d._cachedUnit && d._cachedUnit.max_hp > 0) {
        const cu = d._cachedUnit;
        const refHp = Number(d.stats?.hp5 || d.stats?.hp0 || maxHp || 1);
        maxHp = Number(cu.max_hp || maxHp);
        hasSynHp = true;
        if (Number(cu.atk || 0) > 0) {
          atk = Number(cu.atk);
          hasSynAtk = true;
        } else {
          const hpRatio = Math.max(0.45, Math.min(1.5, maxHp / Math.max(1, refHp)));
          atk = Math.round(atk * hpRatio);
          hasSynAtk = true;
        }
        if (Number(cu.spd || 0) > 0) {
          spd = Number(cu.spd);
          hasSynSpd = true;
        }
        if (Number(cu.crit_chance || 0) > 0) {
          crit = Number(cu.crit_chance);
          hasSynCrit = true;
        } else {
          crit = 12;
        }
        if (Number(cu.phoenix_pct || 0) > 0) phoenixPct = Number(cu.phoenix_pct);
        if (!d._customSkills && Array.isArray(cu.skills) && cu.skills.length) {
          rawSkills = cu.skills.filter(sk => typeof sk === 'string' || sk.unlocked !== false).map(sk => {
            if (typeof sk === 'string') return cat.byId.get(sk) || { id: sk, power: 100, cooldown: 1 };
            const meta = cat.byId.get(sk.id) || {};
            return Object.assign({}, meta, sk);
          });
        }
      } else if (playerAvgStats && playerAvgStats.hpScale < 0.95) {
        // Scale Lv.40 5* reference stats down to match player's current progression tier when enemy has no combat cache
        maxHp = Math.round(maxHp * playerAvgStats.hpScale);
        atk = Math.round(atk * playerAvgStats.atkScale);
        spd = Math.round(spd * playerAvgStats.spdScale);
      }

      const simSkills = rawSkills.map(s => ({
        elem: getSkillElementKey(s) || d.primaryElement,
        power: Number(s.power || s.base_power || 100),
        cd: Math.max(0, Number(s.cooldown || 0)),
        cdLeft: 0,
        desc: String(s.description || s.description_vi || '') + ' ' + (Array.isArray(s.effect_tags) ? s.effect_tags.join(' ') : ''),
      }));
      if (!simSkills.length) simSkills.push({ elem: d.primaryElement, power: 95, cd: 0, cdLeft: 0, desc: '' });

      const effHp = hasSynHp ? Math.round(maxHp) : Math.round(maxHp * hpMult);
      const effAtk = hasSynAtk ? Math.round(atk) : Math.round(atk * atkMult);
      const effSpd = hasSynSpd ? Math.round(spd) : Math.round(spd * spdMult);
      const effCrit = hasSynCrit ? Math.min(60, crit) : Math.min(60, crit + critBonus);
      const pasText = String(d.passive?.description || '') + ' ' + String(d.passive?.name || '') + ' ' + String(d._cachedUnit?.passive_name || '');

      const isEntry = /lượt\\s*(?:đầu|mở màn)|khi ra sân/i.test(pasText);
      const entrySpdM = isEntry ? pasText.match(/\\+(\\d+)\\s*SPD/i) : null;
      const entryAtkM = isEntry ? pasText.match(/\\+(\\d+)%\\s*ATK/i) : null;
      const lowHpM = /dưới\\s*50%\\s*HP/i.test(pasText) ? pasText.match(/\\+(\\d+)%/i) : null;
      const pasHealM = pasText.match(/cuối\\s*(?:mỗi\\s*)?lượt[^.]*?hồi\\s*(\\d+)%|hồi\\s*(\\d+)%[^.]*?cuối\\s*(?:mỗi\\s*)?lượt/i);
      const pasHealPct = pasHealM ? Number(pasHealM[1] || pasHealM[2] || 0) / 100 : 0;
      const hitSlowM = /(?:đánh\\s*trúng|tấn\\s*công)[^.]*giảm\\s*(\\d+)%\\s*SPD/i.test(pasText) ? pasText.match(/giảm\\s*(\\d+)%\\s*SPD/i) : null;
      const lsM = pasText.match(/hút\\s*(\\d+)%/i);
      const titanShield = /chặn(?:\\s*hoàn\\s*toàn)?\\s*100%|khiên\\s*chặn\\s*100%/i.test(pasText);
      const titanReflectM = titanShield ? pasText.match(/phản\\s*ngược\\s*(\\d+)%\\s*ATK/i) : null;
      const titanFreezeM = titanShield ? pasText.match(/(\\d+)%\\s*đóng\\s*băng/i) : null;
      const titanTeamHealM = titanShield ? pasText.match(/khiên\\s*vỡ[^.]*hồi\\s*(\\d+)%\\s*HP/i) : null;
      const dodgeM = pasText.match(/(\\d+)%\\s*né/i);
      const karmaCounter = /nghiệp\\s*lực|x2\\.0\\s*sát\\s*thương|phản\\s*x2/i.test(pasText);
      const nonSuperM = /không(?:\\s*phải)?\\s*(?:khắc\\s*hệ|khắc\\s*chế)/i.test(pasText) ? pasText.match(/giảm\\s*(\\d+)%/i) : null;
      const superTakenM = !nonSuperM && /(?:giảm|kháng)\\s*(\\d+)%[^.]*khắc\\s*chế/i.test(pasText) ? pasText.match(/(?:giảm|kháng)\\s*(\\d+)%/i) : null;
      const elemResist4M = /kháng\\s*(\\d+)%[^.]*4\\s*hệ/i.test(pasText) ? pasText.match(/kháng\\s*(\\d+)%/i) : null;
      const dotResistM = /giảm\\s*(\\d+)%[^.]*(?:độc|thiêu\\s*đốt)/i.test(pasText) ? pasText.match(/giảm\\s*(\\d+)%/i) : null;
      const vsDotM = /(?:độc\\s*hoặc\\s*thiêu\\s*đốt|thiêu\\s*đốt\\s*hoặc\\s*trúng\\s*độc)/i.test(pasText) ? pasText.match(/\\+(\\d+)%/i) : null;
      const vsShieldM = /đang\\s*có\\s*khiên/i.test(pasText) ? pasText.match(/\\+(\\d+)%/i) : null;
      const perDebuffM = pasText.match(/mỗi\\s*debuff[^.]*\\+(\\d+)%/i);
      const stackAtkM = pasText.match(/mỗi\\s*lượt\\s*đứng\\s*sân[^.]*\\+(\\d+)%\\s*ATK/i);
      const firstStrikeM = /ra\\s*đòn\\s*trước/i.test(pasText) ? pasText.match(/\\+(\\d+)%/i) : null;
      const healCutM = /giảm\\s*(\\d+)%[^.]*hồi\\s*máu/i.test(pasText) ? pasText.match(/giảm\\s*(\\d+)%/i) : null;
      const rebirthM = /dưới\\s*30%[^.]*hồi\\s*ngay\\s*(\\d+)%/i.test(pasText) ? pasText.match(/hồi\\s*ngay\\s*(\\d+)%/i) : null;
      const rewindM = /tụt\\s*về\\s*≤?\\s*20%[^.]*về\\s*(\\d+)%\\s*HP/i.test(pasText) ? pasText.match(/về\\s*(\\d+)%\\s*HP/i) : null;
      const onKillHealM = /hạ\\s*gục\\s*1\\s*địch/i.test(pasText) ? pasText.match(/hồi\\s*(\\d+)%\\s*HP/i) : null;
      const onKillAtkM = /hạ\\s*gục\\s*1\\s*địch/i.test(pasText) ? pasText.match(/\\+(\\d+)%\\s*ATK/i) : null;
      const deathShieldM = pasText.match(/bị\\s*hạ\\s*gục\\s*tặng\\s*khiên\\s*(\\d+)%/i);
      const deathReviveM = pasText.match(/ngã\\s*xuống\\s*lần\\s*đầu[^.]*hồi\\s*sinh[^.]*(\\d+)%/i);

      return {
        hp: effHp,
        maxHp: effHp,
        atk: effAtk,
        spd: effSpd,
        crit: effCrit,
        primElem: d.primaryElement,
        shield: (ctx && ctx.noShieldHeal) ? 0 : Math.round(effHp * startShieldPct),
        endHealPct: (ctx && ctx.noShieldHeal) ? 0 : (endHealPct + pasHealPct),
        skillDmgMult,
        superEffMult,
        dmgTakenMult,
        startBurn,
        lifesteal: lsM ? Number(lsM[1]) / 100 : (/huyết tộc/i.test(pasText) ? 0.18 : 0),
        entrySpd: entrySpdM ? Number(entrySpdM[1]) : 0,
        entryAtkPct: entryAtkM ? Number(entryAtkM[1]) / 100 : 0,
        lowHpDmgPct: lowHpM ? Number(lowHpM[1]) / 100 : 0,
        rebirthHealPct: rebirthM ? Number(rebirthM[1]) / 100 : (/tái sinh tro tàn/i.test(pasText) ? 0.25 : 0),
        rewindHpPct: rewindM ? Number(rewindM[1]) / 100 : 0,
        phoenixPct,
        titanShield: !(ctx && ctx.noShieldHeal) && titanShield,
        titanReflectPct: titanReflectM ? Number(titanReflectM[1]) / 100 : 0,
        titanFreezePct: titanFreezeM ? Number(titanFreezeM[1]) / 100 : 0,
        titanTeamHealPct: titanTeamHealM ? Number(titanTeamHealM[1]) / 100 : 0,
        dodgePct: dodgeM ? Number(dodgeM[1]) / 100 : 0,
        karmaCounter,
        karmaCharged: false,
        nonSuperDmgMult: nonSuperM ? (1 - Number(nonSuperM[1]) / 100) : 1,
        superTakenMult: superTakenM ? (1 - Number(superTakenM[1]) / 100) : 1,
        elemResist4Pct: elemResist4M ? Number(elemResist4M[1]) / 100 : 0,
        dotResistPct: dotResistM ? Number(dotResistM[1]) / 100 : 0,
        bonusVsDotPct: vsDotM ? Number(vsDotM[1]) / 100 : 0,
        bonusVsShieldPct: vsShieldM ? Number(vsShieldM[1]) / 100 : 0,
        bonusPerDebuffPct: perDebuffM ? Number(perDebuffM[1]) / 100 : 0,
        stackAtkPerTurnPct: stackAtkM ? Number(stackAtkM[1]) / 100 : 0,
        firstStrikeBonusPct: firstStrikeM ? Number(firstStrikeM[1]) / 100 : 0,
        enemyHealCutPct: healCutM ? Number(healCutM[1]) / 100 : 0,
        ccImmuneOnce: /miễn\\s*nhiễm\\s*choáng/i.test(pasText),
        bonusDebuffChance: /25%\\s*gieo\\s*thêm\\s*1\\s*debuff/i.test(pasText) ? 0.25 : 0,
        onKillHealPct: onKillHealM ? Number(onKillHealM[1]) / 100 : 0,
        onKillAtkPct: onKillAtkM ? Number(onKillAtkM[1]) / 100 : 0,
        deathPassShieldPct: deathShieldM ? Number(deathShieldM[1]) / 100 : 0,
        revivePct: deathReviveM ? Number(deathReviveM[1]) / 100 : 0,
        usedDeathPass: false,
        usedRevive: false,
        usedPhoenix: false,
        usedCcImmune: false,
        firstTurnDone: false,
        turnsOnField: 0,
        killAtkBonus: 0,
        atkBuffTurns: 0,
        atkBuffPct: 0,
        spdBuffTurns: 0,
        vulnTurns: 0,
        atkDebuffTurns: 0,
        spdDebuffTurns: 0,
        stunned: false,
        dot: 0,
        skills: simSkills,
      };
    });
  };

  const calcPlayerAvgStats = (baseMy, myDragons) => {
    const topAvgRatio = (arr, refArr, getter) => {
      const ratios = arr.map((u, i) => {
        const ref = getter(refArr[i]);
        return ref > 0 ? Math.min(1, u / ref) : 1;
      }).sort((a, b) => b - a);
      const top = ratios.slice(0, Math.min(2, ratios.length));
      const avg = top.length ? (top.reduce((a, b) => a + b, 0) / top.length) : 1;
      return Math.max(0.72, avg);
    };
    return {
      hpScale: topAvgRatio(baseMy.map(u => u.maxHp), myDragons, d => Number(d.stats?.hp5 || d.stats?.hp0 || 1)),
      atkScale: topAvgRatio(baseMy.map(u => u.atk), myDragons, d => Number(d.stats?.atk5 || d.stats?.atk0 || 1)),
      spdScale: topAvgRatio(baseMy.map(u => u.spd), myDragons, d => Number(d.stats?.spd || 1)),
    };
  };

  const simulateTrioMatch = (myDragons, enDragons, teamIdx, trials, returnBossDmg) => {
    const baseMy = buildSimSide(myDragons, true, teamIdx, null);
    const playerAvgStats = calcPlayerAvgStats(baseMy, myDragons);
    const baseEn = buildSimSide(enDragons, false, teamIdx, playerAvgStats);
    const dmgRuleMult = (ctx && ctx.noShieldHeal) ? 1.2 : 1.0;
    const noSH = !!(ctx && ctx.noShieldHeal);
    let wins = 0;
    let totalBossDmg = 0;

    for (let t = 0; t < trials; t++) {
      const s1 = baseMy.map(u => Object.assign({}, u, { skills: u.skills.map(sk => Object.assign({}, sk)) }));
      const s2 = baseEn.map(u => Object.assign({}, u, { skills: u.skills.map(sk => Object.assign({}, sk)) }));
      if (returnBossDmg && s2[0]) {
        s2[0].maxHp = 100000000;
        s2[0].hp = 100000000;
        s2[0].shield = 0;
      }
      if (s1[0]?.startBurn && s2[0]) s2[0].dot = Math.round(s2[0].maxHp * 0.08);
      if (s2[0]?.startBurn && s1[0]) s1[0].dot = Math.round(s1[0].maxHp * 0.08);
      let i1 = 0, i2 = 0;
      for (let turn = 0; turn < 35 && i1 < s1.length && i2 < s2.length; turn++) {
        const u1 = s1[i1], u2 = s2[i2];
        const effSpd = (u) => u.spd * (u.spdBuffTurns > 0 ? 1.15 : 1) * (u.spdDebuffTurns > 0 ? 0.8 : 1) + (!u.firstTurnDone ? u.entrySpd : 0);
        const sp1 = effSpd(u1), sp2 = effSpd(u2);
        const firstIs1 = sp1 !== sp2 ? (sp1 > sp2) : (Math.random() < 0.5);
        const order = firstIs1 ? [[u1, u2, s1, i1, s2, i2, true], [u2, u1, s2, i2, s1, i1, false]] : [[u2, u1, s2, i2, s1, i1, true], [u1, u2, s1, i1, s2, i2, false]];
        for (const [atkU, defU, atkArr, atkIdx, defArr, defIdx, wentFirst] of order) {
          if (atkU.hp <= 0 || defU.hp <= 0) continue;
          if (atkU.stunned) { atkU.stunned = false; atkU.firstTurnDone = true; atkU.turnsOnField++; continue; }
          let bestSk = atkU.skills[0], bestEst = -1;
          for (const sk of atkU.skills) {
            if (sk.cdLeft > 0) continue;
            const em = getMultiplier(sk.elem, defU.primElem);
            const est = sk.power * em;
            if (est > bestEst) { bestEst = est; bestSk = sk; }
          }
          atkU.skills.forEach(sk => { if (sk.cdLeft > 0) sk.cdLeft--; });
          if (bestSk.cd > 0) bestSk.cdLeft = bestSk.cd;

          if (defU.dodgePct > 0 && Math.random() < defU.dodgePct) {
            if (defU.karmaCounter) defU.karmaCharged = true;
            atkU.firstTurnDone = true;
            atkU.turnsOnField++;
            continue;
          }

          const em = getMultiplier(bestSk.elem, defU.primElem);
          const isCrit = Math.random() * 100 < atkU.crit;
          let atkCur = atkU.atk;
          if (!atkU.firstTurnDone && atkU.entryAtkPct > 0) atkCur *= (1 + atkU.entryAtkPct);
          if (atkU.stackAtkPerTurnPct > 0) atkCur *= (1 + Math.min(0.24, atkU.turnsOnField * atkU.stackAtkPerTurnPct));
          if (atkU.killAtkBonus > 0) atkCur *= (1 + atkU.killAtkBonus);
          if (atkU.atkBuffTurns > 0) atkCur *= (1 + atkU.atkBuffPct);
          if (atkU.atkDebuffTurns > 0) atkCur *= 0.85;
          if (atkU.lowHpDmgPct > 0 && atkU.hp < atkU.maxHp * 0.5) atkCur *= (1 + atkU.lowHpDmgPct);
          if (atkU.bonusVsDotPct > 0 && defU.dot > 0) atkCur *= (1 + atkU.bonusVsDotPct);
          if (atkU.bonusVsShieldPct > 0 && (defU.shield > 0 || defU.titanShield)) atkCur *= (1 + atkU.bonusVsShieldPct);
          if (atkU.bonusPerDebuffPct > 0) {
            const dc = (defU.vulnTurns > 0 ? 1 : 0) + (defU.atkDebuffTurns > 0 ? 1 : 0) + (defU.spdDebuffTurns > 0 ? 1 : 0) + (defU.dot > 0 ? 1 : 0);
            if (dc > 0) atkCur *= (1 + Math.min(0.30, dc * atkU.bonusPerDebuffPct));
          }
          if (atkU.firstStrikeBonusPct > 0 && wentFirst) atkCur *= (1 + atkU.firstStrikeBonusPct);

          const emDmgMult = em * (em === 2 ? (atkU.superEffMult * (defU.superTakenMult || 1)) : (defU.nonSuperDmgMult || 1));
          const elem4Mult = (defU.elemResist4Pct > 0 && ['FL', 'SE', 'NA', 'TE'].includes(bestSk.elem)) ? (1 - defU.elemResist4Pct) : 1;
          const karmaMult = atkU.karmaCharged ? 2.0 : 1.0;
          atkU.karmaCharged = false;
          const vulnMult = defU.vulnTurns > 0 ? 1.15 : 1;
          const pierceShield = /xuyên\\s*(?:qua\\s*)?khiên|xé toạc.*khiên/i.test(bestSk.desc);
          let dmg = Math.round(atkCur * (bestSk.power / 100) * 1.15 * emDmgMult * elem4Mult * karmaMult * (isCrit ? 1.5 : 1) * atkU.skillDmgMult * defU.dmgTakenMult * vulnMult * dmgRuleMult * (0.94 + Math.random() * 0.12));
          if (defU.titanShield) {
            defU.titanShield = false;
            dmg = 0;
            if (defU.titanReflectPct > 0) atkU.hp = Math.max(0, atkU.hp - Math.round(defU.atk * defU.titanReflectPct));
            if (defU.titanFreezePct > 0 && Math.random() < defU.titanFreezePct) {
              if (atkU.ccImmuneOnce && !atkU.usedCcImmune) atkU.usedCcImmune = true;
              else atkU.stunned = true;
            }
            if (!noSH && defU.titanTeamHealPct > 0) {
              defArr.forEach(ally => { if (ally.hp > 0) ally.hp = Math.min(ally.maxHp, ally.hp + Math.round(ally.maxHp * defU.titanTeamHealPct)); });
            }
          } else if (!noSH && !pierceShield && defU.shield > 0) {
            const abs = Math.min(defU.shield, dmg);
            defU.shield -= abs;
            dmg -= abs;
          }
          const wasAlive = defU.hp > 0;
          defU.hp = Math.max(0, defU.hp - dmg);
          if (returnBossDmg && defArr === s2) totalBossDmg += dmg;
          if (!noSH && defU.hp <= 0 && defU.phoenixPct > 0 && !defU.usedPhoenix) {
            defU.usedPhoenix = true;
            defU.vulnTurns = 0; defU.atkDebuffTurns = 0; defU.spdDebuffTurns = 0; defU.dot = 0; defU.stunned = false;
            defU.hp = Math.max(1, Math.round(defU.maxHp * defU.phoenixPct));
          } else if (!noSH && defU.rewindHpPct > 0 && !defU.usedRewind && defU.hp > 0 && defU.hp <= defU.maxHp * 0.2) {
            defU.usedRewind = true;
            defU.vulnTurns = 0; defU.atkDebuffTurns = 0; defU.spdDebuffTurns = 0; defU.dot = 0;
            defU.hp = Math.max(defU.hp, Math.round(defU.maxHp * defU.rewindHpPct));
          } else if (!noSH && defU.rebirthHealPct > 0 && !defU.usedRebirth && defU.hp > 0 && defU.hp < defU.maxHp * 0.3) {
            defU.usedRebirth = true;
            defU.vulnTurns = 0; defU.atkDebuffTurns = 0; defU.spdDebuffTurns = 0; defU.dot = 0;
            defU.hp = Math.min(defU.maxHp, defU.hp + Math.round(defU.maxHp * defU.rebirthHealPct));
          }
          if (wasAlive && defU.hp <= 0) {
            if (atkU.onKillHealPct > 0 && !noSH) atkU.hp = Math.min(atkU.maxHp, atkU.hp + Math.round(atkU.maxHp * atkU.onKillHealPct));
            if (atkU.onKillAtkPct > 0) atkU.killAtkBonus += atkU.onKillAtkPct;
            if (!noSH && defU.deathPassShieldPct > 0 && !defU.usedDeathPass && defIdx + 1 < defArr.length) {
              defU.usedDeathPass = true;
              defArr[defIdx + 1].shield += Math.round(defArr[defIdx + 1].maxHp * defU.deathPassShieldPct);
            }
            if (!noSH && defU.deathReviveAllyPct > 0 && !defU.usedDeathPass) {
              defU.usedDeathPass = true;
              const deadAlly = defArr.find((a, idx) => idx !== defIdx && a.hp <= 0);
              if (deadAlly) deadAlly.hp = Math.round(deadAlly.maxHp * defU.deathReviveAllyPct);
              else {
                const liveAlly = defArr.find((a, idx) => idx !== defIdx && a.hp > 0);
                if (liveAlly) liveAlly.hp = Math.min(liveAlly.maxHp, liveAlly.hp + Math.round(liveAlly.maxHp * 0.30));
              }
            }
          }
          if (/lan\\s*15%|lan dự bị/i.test(bestSk.desc) && dmg > 0 && defIdx + 1 < defArr.length && defArr[defIdx + 1]?.hp > 0) {
            defArr[defIdx + 1].hp = Math.max(1, defArr[defIdx + 1].hp - Math.round(dmg * 0.15));
          }
          if (!noSH) {
            const healCut = defU.enemyHealCutPct > 0 ? (1 - defU.enemyHealCutPct) : 1;
            const ascBoost = (atkU.ascendHealBoost && atkU.hp < atkU.maxHp * 0.3) ? 1.3 : 1;
            const ls = atkU.lifesteal + (/hút\\s*70%/i.test(bestSk.desc) ? 0.7 : (/hút\\s*25%/i.test(bestSk.desc) ? 0.25 : 0));
            if (ls > 0 && dmg > 0) atkU.hp = Math.min(atkU.maxHp, atkU.hp + Math.round(dmg * ls * healCut));
            if (/hồi.*hp|nhựa sống|thánh hiến/i.test(bestSk.desc)) {
              const hPct = /thánh hiến/i.test(bestSk.desc) ? 0.25 : 0.14;
              atkU.hp = Math.min(atkU.maxHp, atkU.hp + Math.round(atkU.maxHp * hPct * ascBoost * healCut));
            }
            if (!pierceShield && /tạo\\s*khiên|khiên\\s*bằng|🛡️\\s*tạo\\s*khiên/i.test(bestSk.desc)) atkU.shield += Math.round(atkU.maxHp * 0.12);
          }
          if (/thanh tẩy|xóa toàn bộ debuff/i.test(bestSk.desc)) {
            atkU.vulnTurns = 0; atkU.atkDebuffTurns = 0; atkU.spdDebuffTurns = 0; atkU.dot = 0;
          }
          if (/dễ tổn thương|chịu thêm \\+15%/i.test(bestSk.desc)) defU.vulnTurns = 2;
          if (/tăng.*atk|\\+15%\\s*atk|\\+20%\\s*atk/i.test(bestSk.desc)) {
            atkU.atkBuffTurns = 2;
            atkU.atkBuffPct = /\\+20%\\s*atk/i.test(bestSk.desc) ? 0.2 : 0.15;
          }
          if (/tăng.*spd|\\+15%\\s*spd/i.test(bestSk.desc)) atkU.spdBuffTurns = 2;
          if (/giảm.*15%.*atk|giảm atk/i.test(bestSk.desc)) defU.atkDebuffTurns = 2;
          if (/giảm.*20%.*spd|giảm spd/i.test(bestSk.desc)) defU.spdDebuffTurns = 2;
          if (defU.hitSlowPct > 0) atkU.spdDebuffTurns = Math.max(atkU.spdDebuffTurns, 2);
          if (atkU.cdOn2x && em === 2) atkU.skills.forEach(sk => { if (sk.cdLeft > 0) sk.cdLeft--; });
          if (/choáng|đóng băng/i.test(bestSk.desc) && Math.random() < 0.25) {
            if (defU.ccImmuneOnce && !defU.usedCcImmune) defU.usedCcImmune = true;
            else defU.stunned = true;
          }
          if (/thiêu đốt|trúng độc/i.test(bestSk.desc)) defU.dot = Math.max(defU.dot, Math.round(defU.maxHp * 0.08 * (1 - (defU.dotResistPct || 0))));
          if (atkU.bonusDebuffChance > 0 && Math.random() < atkU.bonusDebuffChance) {
            defU.vulnTurns = Math.max(defU.vulnTurns, 2);
          }
          atkU.firstTurnDone = true;
          atkU.turnsOnField++;
        }
        for (const u of [u1, u2]) {
          if (u.hp > 0 && u.dot > 0) {
            u.hp = Math.max(0, u.hp - u.dot);
            u.dot = Math.round(u.dot * 0.5);
            if (!noSH && u.hp <= 0 && u.phoenixPct > 0 && !u.usedPhoenix) {
              u.usedPhoenix = true;
              u.vulnTurns = 0; u.atkDebuffTurns = 0; u.spdDebuffTurns = 0; u.dot = 0; u.stunned = false;
              u.hp = Math.max(1, Math.round(u.maxHp * u.phoenixPct));
            }
          }
          if (u.hp > 0 && u.endHealPct > 0) u.hp = Math.min(u.maxHp, u.hp + Math.round(u.maxHp * u.endHealPct));
          if (u.vulnTurns > 0) u.vulnTurns--;
          if (u.atkBuffTurns > 0) u.atkBuffTurns--;
          if (u.spdBuffTurns > 0) u.spdBuffTurns--;
          if (u.atkDebuffTurns > 0) u.atkDebuffTurns--;
          if (u.spdDebuffTurns > 0) u.spdDebuffTurns--;
        }
        while (i1 < s1.length && s1[i1].hp <= 0) i1++;
        while (i2 < s2.length && s2[i2].hp <= 0) i2++;
      }
      if (i1 < s1.length && i2 >= s2.length) wins++;
    }
    return returnBossDmg ? Math.round(totalBossDmg / trials) : (wins / trials);
  };

  const calcTotalWinFromTeamProbs = (probs) => probs.length === 3
    ? (probs[0] * probs[1] * (1 - probs[2])
      + probs[0] * (1 - probs[1]) * probs[2]
      + (1 - probs[0]) * probs[1] * probs[2]
      + probs[0] * probs[1] * probs[2])
    : (probs.length === 2 ? (probs[0] * probs[1]) : probs[0]);

  if (isOpt && mode === 'winrate') {
    const fastTrials = 60;
    const calcTeamP = (ti) => simulateTrioMatch(teamResults[ti].chosen.map(c => c.dragon), teamResults[ti].enemies, ti, fastTrials, isBossMode);
    let curProbs = teamResults.map((_, ti) => calcTeamP(ti));
    // Refine each non-overridden slot with top ranked alternatives
    for (let ti = 0; ti < teamResults.length; ti++) {
      const r = teamResults[ti];
      for (let si = 0; si < 3; si++) {
        if (manualCounterOverrides[ti * 3 + si]) continue;
        const cands = (r.rankedPerSlot[si] || []).filter(x => !usedIds.has(x.dragon.id)).slice(0, 5);
        let bestAlt = null;
        let bestP = curProbs[ti];
        for (const alt of cands) {
          const testDragons = r.chosen.map((c, idx) => idx === si ? alt.dragon : c.dragon);
          const p = simulateTrioMatch(testDragons, r.enemies, ti, fastTrials);
          if (p > bestP + 0.03) {
            bestP = p;
            bestAlt = alt;
          }
        }
        if (bestAlt) {
          usedIds.delete(r.chosen[si].dragon.id);
          r.chosen[si] = bestAlt;
          usedIds.add(bestAlt.dragon.id);
          r.syns = calcTeamSynergies(r.chosen.map(c => c.dragon));
          curProbs[ti] = bestP;
        }
      }
    }
    // Refine by swapping slots across teams for higher overall Bo3 winrate
    if (teamResults.length > 1) {
      let curTotal = calcTotalWinFromTeamProbs(curProbs);
      for (let t1 = 0; t1 < teamResults.length; t1++) {
        for (let t2 = t1 + 1; t2 < teamResults.length; t2++) {
          for (let s1 = 0; s1 < 3; s1++) {
            if (manualCounterOverrides[t1 * 3 + s1]) continue;
            for (let s2 = 0; s2 < 3; s2++) {
              if (manualCounterOverrides[t2 * 3 + s2]) continue;
              const r1 = teamResults[t1], r2 = teamResults[t2];
              const d1 = r1.chosen[s1].dragon, d2 = r2.chosen[s2].dragon;
              const p1New = simulateTrioMatch(r1.chosen.map((c, idx) => idx === s1 ? d2 : c.dragon), r1.enemies, t1, fastTrials);
              const p2New = simulateTrioMatch(r2.chosen.map((c, idx) => idx === s2 ? d1 : c.dragon), r2.enemies, t2, fastTrials);
              const nextProbs = curProbs.slice();
              nextProbs[t1] = p1New; nextProbs[t2] = p2New;
              const nextTotal = calcTotalWinFromTeamProbs(nextProbs);
              if (nextTotal > curTotal + 0.025) {
                r1.chosen[s1] = scoreCandidateForSlot(d2, r1.enemies, s1, mode, ownedOnly, ctx);
                r2.chosen[s2] = scoreCandidateForSlot(d1, r2.enemies, s2, mode, ownedOnly, ctx);
                r1.syns = calcTeamSynergies(r1.chosen.map(c => c.dragon));
                r2.syns = calcTeamSynergies(r2.chosen.map(c => c.dragon));
                curProbs = nextProbs;
                curTotal = nextTotal;
              }
            }
          }
        }
      }
    }
    // Rebuild _lastCounterTeams & _counterUsedWhere after winrate refinement
    window._lastCounterTeams = teamResults.map(r => r.chosen.map(c => c.dragon));
    window._counterUsedWhere = new Map();
    teamResults.forEach((r, ti) => {
      r.chosen.forEach((c, si) => {
        if (c?.dragon?.id) {
          window._counterUsedWhere.set(c.dragon.id, {
            gIdx: ti * 3 + si,
            label: numTeams > 1 ? ('Đội ' + (ti + 1) + ' #' + (si + 1)) : ('Slot #' + (si + 1)),
          });
        }
      });
    });
  }

  if (isOpt) {
    window._ctOptimizedTeams = teamResults.map(r => r.chosen.map(c => c.dragon.id));
  }

  const explainTeamLowWinrate = (r, teamIdx, winPct) => {
    if (isBossMode || winPct >= 75) return '';
    const myDragons = r.chosen.map(c => c.dragon);
    const enDragons = r.enemies;
    const baseMy = buildSimSide(myDragons, true, teamIdx, null);
    const baseEn = buildSimSide(enDragons, false, teamIdx, calcPlayerAvgStats(baseMy, myDragons));
    const reasons = [];

    const no2x = r.chosen.filter(c => c.m1.bestOff < 2).length;
    const weakDef = r.chosen.filter(c => c.m1.worstDef >= 2).length;
    if (no2x > 0) reasons.push('Thiếu chiêu 2x ở ' + no2x + '/' + r.chosen.length + ' slot');
    if (weakDef > 0) reasons.push('Bị địch khắc 2x ở ' + weakDef + '/' + r.chosen.length + ' slot');

    const myHp = baseMy.reduce((s, u) => s + u.maxHp, 0);
    const enHp = baseEn.reduce((s, u) => s + u.maxHp, 0);
    if (enHp > 0 && myHp < enHp * 0.90) {
      reasons.push('HP tổng thua ' + Math.round((1 - myHp / enHp) * 100) + '% (' + myHp.toLocaleString() + ' vs ' + enHp.toLocaleString() + ')');
    }
    const myAtk = baseMy.reduce((s, u) => s + u.atk, 0);
    const enAtk = baseEn.reduce((s, u) => s + u.atk, 0);
    if (enAtk > 0 && myAtk < enAtk * 0.90) {
      reasons.push('ATK tổng thua ' + Math.round((1 - myAtk / enAtk) * 100) + '% (' + myAtk.toLocaleString() + ' vs ' + enAtk.toLocaleString() + ')');
    }
    const mySpd = baseMy.length ? baseMy.reduce((s, u) => s + u.spd, 0) / baseMy.length : 0;
    const enSpd = baseEn.length ? baseEn.reduce((s, u) => s + u.spd, 0) / baseEn.length : 0;
    if (enSpd > 0 && mySpd + 3 < enSpd) {
      reasons.push('SPD chậm hơn địch (TB ' + Math.round(mySpd) + ' vs ' + Math.round(enSpd) + ' → dễ bị đánh trước)');
    }

    const mySynCnt = (r.syns?.list || []).length;
    const enSynCnt = (calcTeamSynergies(enDragons).list || []).length;
    if (enSynCnt > mySynCnt) reasons.push('Địch hơn cộng hưởng (' + mySynCnt + ' vs ' + enSynCnt + ')');
    else if (mySynCnt === 0 && r.chosen.length >= 2) reasons.push('Chưa kích cộng hưởng đội');

    const enPhoenix = baseEn.filter(u => u.phoenixPct > 0 || u.revivePct > 0).length;
    if (enPhoenix > 0) reasons.push('Địch có ' + enPhoenix + ' rồng hồi sinh');
    const enDodge = baseEn.filter(u => u.dodgePct > 0).length;
    if (enDodge > 0) reasons.push('Địch có né đòn');
    const enShield = baseEn.filter(u => u.titanShield || u.startShield > 0).length;
    if (enShield > 0 && baseMy.every(u => !u.titanShield && u.startShield === 0)) reasons.push('Địch có khiên đầu trận');

    const unowned = r.chosen.filter(c => !c.dragon.owned).length;
    if (unowned > 0) reasons.push('Chưa sở hữu ' + unowned + '/' + r.chosen.length + ' rồng');
    const lowLv = r.chosen.filter(c => c.dragon.owned && (c.dragon.owned.maxLevel || 0) < 25).length;
    if (lowLv > 0) reasons.push(lowLv + ' rồng dưới Lv.25 (chưa mở đủ 4 skill)');

    if (!reasons.length) reasons.push('Chênh lệch nhỏ, dễ dao động bởi Crit/Choáng/Thứ tự lượt');
    return '<div style="font-size:11px;color:#fca5a5;margin-top:3px;line-height:1.4">⚠️ <b>Lý do Win thấp:</b> ' + reasons.slice(0, 4).join(' • ') + '</div>';
  };

  const bossEstDmg = isBossMode ? simulateTrioMatch(teamResults[0].chosen.map(c => c.dragon), teamResults[0].enemies, 0, 120, true) : 0;
  const teamWinProbs = isBossMode ? [1] : teamResults.map((r, ti) => simulateTrioMatch(r.chosen.map(c => c.dragon), r.enemies, ti, 160));
  const totalWinProb = calcTotalWinFromTeamProbs(teamWinProbs);
  const totalWinPct = Math.round((totalWinProb || 0) * 100);
  const winColor = (pct) => pct >= 65 ? 'var(--green)' : (pct >= 45 ? 'var(--gold-light)' : 'var(--red)');
  const hasRealEnemyStats = enemyTeams.some(t => t.some(e => e._cachedUnit && e._cachedUnit.max_hp > 0));
  const singleLowWinHtml = numTeams === 1 ? explainTeamLowWinrate(teamResults[0], 0, Math.round((teamWinProbs[0] || 0) * 100)) : '';

  const ctModeBadge = showOptState
    ? '<span style="background:rgba(245,158,11,.18);color:#fcd34d;border:1px solid rgba(245,158,11,.45);border-radius:5px;padding:1px 7px;font-size:10.5px;font-weight:700;margin-right:6px">⚡ Đã Tối Ưu</span>'
    : '<span style="background:rgba(56,189,248,.14);color:#7dd3fc;border:1px solid rgba(56,189,248,.35);border-radius:5px;padding:1px 7px;font-size:10.5px;font-weight:700;margin-right:6px">🛡️ Team Hiện Tại</span>';

  document.getElementById('ct-summary').innerHTML =
    ctModeBadge +
    'Khắc hoàn hảo: <b style="color:var(--green)">' + perfectCount + '/' + totalSlots + '</b> • Có chiêu 2x: <b style="color:var(--gold)">' + off2xCount + '/' + totalSlots + '</b>' +
    (totalRealCp > 0 ? ' • Tổng CP thật: <b style="color:var(--gold-light)">⚡ ' + totalRealCp.toLocaleString() + '</b>' : '') +
    (isBossMode
      ? (' • 💥 Sát thương Boss ước tính: <b style="color:#fb923c">~' + bossEstDmg.toLocaleString() + '</b>')
      : (' • 🏆 ' + (numTeams === 3 ? 'Thắng Bo3' : 'Tỉ lệ thắng') + ': <b style="color:' + winColor(totalWinPct) + '">' + totalWinPct + '%</b>')) +
    ' <span style="font-size:10.5px;color:var(--muted)">(' + (hasRealEnemyStats ? 'chỉ số thực chiến' : 'ước lượng') + ')</span>' +
    ctSaveHtml + arenaRuleHtml + singleSynHtml + singleLowWinHtml;

  const mgEl = document.getElementById('matchup-grid');
  if (numTeams === 1) {
    mgEl.className = 'matchup-grid';
    mgEl.style.cssText = '';
    const r = teamResults[0];
    mgEl.innerHTML = r.chosen.map((c, si) => renderCounterCard(c, r.enemies, si, si, r.rankedPerSlot)).join('');
  } else {
    mgEl.className = '';
    mgEl.style.cssText = 'display:flex;flex-direction:column;gap:12px';
    mgEl.innerHTML = teamResults.map((r, ti) => {
      const pCnt = r.chosen.filter(c => c.m1.bestOff === 2 && c.m1.worstDef < 2).length;
      const oCnt = r.chosen.filter(c => c.m1.bestOff === 2).length;
      const tCp = r.chosen.reduce((s, c) => s + (c.dragon.owned?.bestCp || 0), 0);
      const tWinPct = Math.round((teamWinProbs[ti] || 0) * 100);
      const lowWinHtml = explainTeamLowWinrate(r, ti, tWinPct);
      const cardsHtml = r.chosen.map((c, si) => renderCounterCard(c, r.enemies, si, ti * 3 + si, r.rankedPerSlot)).join('');
      return '<div class="ai-team-block">' +
        '<div class="ai-team-head" style="flex-direction:column;align-items:flex-start">' +
          '<div style="display:flex;width:100%;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">' +
            '<span class="ai-team-title">⚔️ Đội Khắc Chế #' + (ti + 1) + ' (vs Đội Địch #' + (ti + 1) + ')</span>' +
            '<span style="font-size:11.5px;color:var(--muted)">Khắc hoàn hảo: <b style="color:var(--green)">' + pCnt + '/3</b> • Có chiêu 2x: <b style="color:var(--gold)">' + oCnt + '/3</b>' + (tCp > 0 ? ' • CP thật: <b style="color:var(--gold-light)">⚡ ' + tCp.toLocaleString() + '</b>' : '') + ' • 🏆 Win: <b style="color:' + winColor(tWinPct) + '">' + tWinPct + '%</b></span>' +
          '</div>' +
          renderSynergyBadgesHtml(r.syns) +
          lowWinHtml +
        '</div>' +
        '<div class="matchup-grid">' + cardsHtml + '</div>' +
      '</div>';
    }).join('');
  }
  for (let pi = 0; pi < totalSlots; pi++) {
    delete _dselRegistry['ct-pick-' + pi];
    if (document.getElementById('ct-pick-' + pi)) enhanceDragonSelect('ct-pick-' + pi);
  }
}

// TAB 5: TABLE
function sortTable(key) {
  if (tableSort.key === key) tableSort.asc = !tableSort.asc;
  else { tableSort.key = key; tableSort.asc = (key === 'id' || key === 'name' || key === 'primaryElement'); }
  renderTable();
  scheduleSaveUiState();
}

function getMetric(d, key) {
  if (key === 'hp5') return d.stats?.hp5 || 0;
  if (key === 'atk5') return d.stats?.atk5 || 0;
  if (key === 'spd') return d.stats?.spd || 0;
  if (key === 'sigCount') return (d.breeding?.signatures || []).length;
  if (key === 'owned') return d.owned ? ((d.owned.bestCp || 0) * 100 + (d.owned.maxLevel || 1)) : 0;
  if (key === 'passive') return d.passive?.name || '';
  return d[key] ?? '';
}

function uiQuickTreeFromTable(id) {
  const tSel = document.getElementById('t-select');
  if (tSel) {
    tSel.value = String(id);
    if (_dselRegistry['t-select']) _dselRegistry['t-select'].sync();
  }
  switchTab('tree');
}

function renderTable() {
  const q = document.getElementById('tb-search').value.trim().toLowerCase();
  const tier = document.getElementById('tb-tier').value;
  const elem = document.getElementById('tb-elem').value;
  const elemMode = document.getElementById('tb-elem-mode')?.value || 'any';
  const ownFilter = document.getElementById('tb-owned')?.value || '';
  const hasPas = !!document.getElementById('tb-has-passive')?.checked;
  let rows = DATA.dragons.filter(d => {
    if (tier && d.tier !== tier) return false;
    if (!matchesElemFilter(d, elem, elemMode)) return false;
    if (ownFilter === 'owned' && !d.owned) return false;
    if (ownFilter === 'missing' && d.owned) return false;
    if (hasPas && !(d.passive && d.passive.name)) return false;
    if (q) {
      const hay = (d.code + ' ' + d.name + ' ' + (d.englishName || '') + ' ' + (d.elements || []).join(' ') + ' ' + (d.passive?.name || '')).toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  rows.sort((a, b) => {
    const va = getMetric(a, tableSort.key);
    const vb = getMetric(b, tableSort.key);
    const cmp = typeof va === 'number' && typeof vb === 'number'
      ? va - vb
      : String(va).localeCompare(String(vb), 'vi');
    return tableSort.asc ? cmp : -cmp;
  });
  document.getElementById('tb-rows').innerHTML = rows.map(d => {
    const ownBadge = d.owned
      ? '<span style="color:#6ee7b7;font-size:11px;font-weight:700;white-space:nowrap">✓ Lv.' + (d.owned.maxLevel || 1) + (d.owned.bestCp ? ' • ⚡' + d.owned.bestCp.toLocaleString() : '') + '</span>'
      : '<span style="color:var(--muted);font-size:11px">✗</span>';
    const pasCell = (d.passive && d.passive.name)
      ? '<span title="' + farmEsc(d.passive.description || '') + '" style="color:#ddd6fe;font-size:11px">' + farmEsc(d.passive.name) + '</span>'
      : '<span style="color:var(--muted)">—</span>';
    return '<tr onclick="selectDragon(' + d.id + ')">' +
      '<td>' + d.code + '</td>' +
      '<td>' + (d.avatarPath ? '<img class="tbl-av" src="' + d.avatarPath + '" alt="">' : '') + '<b>' + d.name + '</b></td>' +
      '<td><span class="badge tier-' + (d.tier || 'C') + '">' + (d.tier || '?') + '</span></td>' +
      '<td>' + ownBadge + '</td>' +
      '<td>' + elemBadge(d.primaryElement, true) + '</td>' +
      '<td>' + ((d.secondaryElements || []).map(k => elemBadge(k, false)).join('') || '<span style="color:var(--muted)">—</span>') + '</td>' +
      '<td>' + pasCell + '</td>' +
      '<td>' + (d.stats?.hp5 || 0).toLocaleString() + '</td>' +
      '<td>' + (d.stats?.atk5 || 0).toLocaleString() + '</td>' +
      '<td>' + (d.stats?.spd || 0) + '</td>' +
      '<td>' + (d.goldPerMin || 0) + '</td>' +
      '<td>' + (d.hatchMinutes || 0) + '</td>' +
      '<td>' + (d.breeding?.signatures || []).length + '</td>' +
      '<td><b style="color:var(--gold)">' + (d.hubScore || 0) + '</b></td>' +
      '<td>' + (d.totalUseScore || 0) + '</td>' +
      '<td><button type="button" onclick="event.stopPropagation();uiQuickTreeFromTable(' + d.id + ')" title="Xem Lộ Trình Lai" style="background:rgba(16,185,129,.16);color:#6ee7b7;border:1px solid rgba(52,211,153,.4);border-radius:5px;padding:2px 7px;cursor:pointer;font-size:11px">🌳</button></td>' +
    '</tr>';
  }).join('');
}

function downloadFile(name, content, mime) {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

function exportJSON() {
  downloadFile('dragon_dex_synthesized.json', JSON.stringify(DATA, null, 2), 'application/json');
}

function exportCSV() {
  const header = ['ID', 'Code', 'Name', 'Tier', 'PrimaryElement', 'SecondaryElements', 'HP5', 'ATK5', 'SPD', 'GoldPerMin', 'HatchMin', 'Signatures', 'HubScore'];
  const lines = [header.join(',')];
  DATA.dragons.forEach(d => {
    const sigStr = (d.breeding?.signatures || []).map(s => '#' + s.parentA + '+#' + s.parentB + (s.rate != null ? '(' + s.rate + '%)' : '')).join(' | ');
    const cols = [
      d.id, d.code, d.name, d.tier, d.primaryElement || '', (d.secondaryElements || []).join(' / '),
      d.stats?.hp5 || 0, d.stats?.atk5 || 0, d.stats?.spd || 0,
      d.goldPerMin || 0, d.hatchMinutes || 0, sigStr, d.hubScore || 0
    ].map(v => '"' + String(v ?? '').replace(/"/g, '""') + '"');
    lines.push(cols.join(','));
  });
  downloadFile('dragon_dex.csv', '\\uFEFF' + lines.join('\\n'), 'text/csv;charset=utf-8');
}

// TAB 6: AI SEARCH & SMART TEAM BUILDER
const AI_EFFECTS = [
  { key: 'revive',  label: 'Hồi sinh',       kw: ['hoi sinh', 'tai sinh', 'bat tu', 'khong the chet'], re: /hồi sinh|tái sinh|bất tử|không thể chết/i },
  { key: 'heal',    label: 'Hồi máu / Hút HP', kw: ['hoi mau', 'hoi hp', 'hut mau', 'hut hp', 'hap thu'], re: /hồi.*hp|hồi máu|hút.*hp|hấp thụ/i },
  { key: 'shield',  label: 'Tạo Khiên',      kw: ['khien', 'giap', 'chan sat thuong', 'chan don', 'trau'], re: /khiên|giáp|chặn.*sát thương/i },
  { key: 'stun',    label: 'Choáng / Khống chế', kw: ['choang', 'dong bang', 'khong che', 'te liet', 'bo qua luot'], re: /choáng|đóng băng|bỏ qua.*lượt|tê liệt/i },
  { key: 'pierce',  label: 'Xuyên khiên',    kw: ['xuyen khien', 'xuyen giap', 'bo qua giam sat thuong'], re: /xuyên khiên|bỏ qua.*giảm sát thương/i },
  { key: 'cleanse', label: 'Thanh tẩy',      kw: ['thanh tay', 'xoa debuff', 'giai tru'], re: /xóa.*debuff|thanh tẩy|giải trừ/i },
  { key: 'reflect', label: 'Phản sát thương', kw: ['phan don', 'phan sat thuong', 'phan nguoc'], re: /phản.*sát thương|phản ngược/i },
  { key: 'dot',     label: 'Thiêu đốt / Độc', kw: ['thieu dot', 'doc', 'chay mau', 'rut mau'], re: /thiêu đốt|độc|chảy máu/i },
  { key: 'buffAtk', label: 'Tăng ATK',       kw: ['tang atk', 'buff atk', 'buff cong', 'tang sat thuong'], re: /tăng.*atk|tăng.*sát thương/i },
  { key: 'speed',   label: 'Tốc độ / Đi trước', kw: ['toc do', 'di truoc', 'tang spd', 'nhanh'], re: /tốc độ|spd|đi trước/i },
];

const _effectsCache = new Map();
const _powerScoreCache = new Map();
window.clearDragonScoreCache = function() {
  _effectsCache.clear();
  _powerScoreCache.clear();
};

function getDragonEffects(d) {
  if (!d) return { matched: [], highlights: [] };
  if (_effectsCache.has(d.id)) return _effectsCache.get(d.id);
  const matched = [];
  const highlights = [];
  const skills = Array.isArray(d.skills) ? d.skills : [];
  AI_EFFECTS.forEach(ef => {
    let hit = false;
    skills.forEach(sk => {
      const txt = (sk.name || '') + ' ' + (sk.description || '');
      if (ef.re.test(txt)) {
        hit = true;
        highlights.push({ effect: ef.label, title: (sk.emoji ? sk.emoji + ' ' : '') + sk.name + ' (P' + sk.power + '/CD' + sk.cooldown + ')', desc: sk.description || '' });
      }
    });
    if (d.passive && ef.re.test((d.passive.name || '') + ' ' + (d.passive.description || ''))) {
      hit = true;
      highlights.push({ effect: ef.label, title: '✨ Nội tại: ' + d.passive.name, desc: d.passive.description || '' });
    }
    if (hit) matched.push(ef.key);
  });
  const res = { matched, highlights };
  _effectsCache.set(d.id, res);
  return res;
}

function dragonPowerScore(d) {
  if (!d) return 0;
  if (_powerScoreCache.has(d.id)) return _powerScoreCache.get(d.id);
  const hp = d.stats?.hp5 || d.stats?.hp0 || 0;
  const atk = d.stats?.atk5 || d.stats?.atk0 || 0;
  const spd = d.stats?.spd || 0;
  const lvBonus = d.owned ? ((d.owned.maxLevel || 1) * 18 + (d.owned.maxStars || 0) * 85 + (d.owned.bestCp ? d.owned.bestCp * 0.45 : 0)) : 0;
  const maxPwr = Math.max(0, ...(d.skills || []).map(s => s.power || 0));
  const passiveBonus = d.passive ? 350 : 0;
  const val = Math.round(hp * 0.45 + atk * 1.9 + spd * 18 + tierIdx(d.tier) * 420 + maxPwr * 3 + passiveBonus + lvBonus);
  _powerScoreCache.set(d.id, val);
  return val;
}

function parseAiQuery(raw) {
  const q = normVN(raw || '').trim();
  const isBuildTeam = /(team|doi\\s*hinh|doi|build|sap\\s*xep|lap\\s*doi|tot\\s*nhat|manh\\s*nhat)/.test(q);
  const want3Teams = /\\b3\\s*(team|doi|doi\\s*hinh)\\b|\\b9\\s*(rong|slot|con)\\b/.test(q);
  const want1Team = /\\b1\\s*(team|doi|doi\\s*hinh)\\b/.test(q);
  const wantOwned = /(hien\\s*co|cua\\s*toi|dang\\s*co|so\\s*huu|trong\\s*tui|toi\\s*co)/.test(q);
  const wantPassive = /noi\\s*tai|passive/.test(q);

  const effects = [];
  AI_EFFECTS.forEach(ef => {
    if (ef.kw.some(k => q.includes(k))) effects.push(ef.key);
  });

  let tierFilter = '';
  const tm = q.match(/bac\\s+(c|r|vr|e|l|m|h)\\b/);
  if (tm) tierFilter = tm[1].toUpperCase();

  let elemFilter = '';
  ELEM_META.forEach(m => {
    if (q.includes(normVN(m.key))) elemFilter = m.key;
  });

  let sortBy = 'power';
  if (/vang|gold|farm/.test(q)) sortBy = 'gold';
  else if (/nhanh|spd|toc\\s*do/.test(q)) sortBy = 'spd';
  else if (/mau|hp|trau/.test(q) && !effects.includes('heal')) sortBy = 'hp';
  else if (/cong|atk|dame|sat\\s*thuong/.test(q) && !effects.includes('buffAtk') && !effects.includes('reflect')) sortBy = 'atk';
  else if (/lai|tru\\s*cot/.test(q)) sortBy = 'hub';

  return { raw, q, isBuildTeam, want3Teams, want1Team, wantOwned, wantPassive, effects, tierFilter, elemFilter, sortBy };
}

function useAiPrompt(text, teamCount, forceOwned) {
  const qEl = document.getElementById('ai-query');
  const tcEl = document.getElementById('ai-team-count');
  const owEl = document.getElementById('ai-owned-only');
  if (qEl) qEl.value = text;
  if (tcEl && teamCount) tcEl.value = String(teamCount);
  if (owEl && typeof forceOwned === 'boolean') owEl.checked = forceOwned && ownedSet.size > 0;
  runAiAssistant();
}

function scoreTeamCombo(trio, wantEffects, ctx) {
  let sum = trio.reduce((s, d) => s + dragonPowerScore(d), 0);
  const coveredEff = new Set();
  const teamRoles = new Set();
  trio.forEach(d => {
    const ef = getDragonEffects(d).matched;
    ef.forEach(x => teamRoles.add(x));
    wantEffects.forEach(w => { if (ef.includes(w)) coveredEff.add(w); });
  });
  sum += coveredEff.size * 3800;
  if (!(ctx && ctx.noShieldHeal)) {
    if (teamRoles.has('heal')) sum += 550;
    if (teamRoles.has('shield')) sum += 550;
  }
  if (teamRoles.has('stun') || teamRoles.has('revive') || teamRoles.has('pierce')) sum += 500;

  const atkSet = new Set();
  const weakCount = {};
  trio.forEach(d => {
    getOffenseTargets(getDragonAttackElements(d)).forEach(t => atkSet.add(t));
    getWeaknesses(d.primaryElement).forEach(w => { weakCount[w] = (weakCount[w] || 0) + 1; });
  });
  sum += atkSet.size * 220;
  Object.values(weakCount).forEach(cnt => { if (cnt >= 2) sum -= (cnt - 1) * 450; });

  const syns = calcTeamSynergies(trio);
  sum += syns.totalAiWeight;
  return { score: sum, coveredCount: coveredEff.size, atkCount: atkSet.size, syns };
}

function pickBestTrio(pool, wantEffects, ctx) {
  if (pool.length <= 3) return pool.slice();
  const scored = pool.map(d => {
    const ef = getDragonEffects(d).matched;
    const matchCnt = wantEffects.filter(w => ef.includes(w)).length;
    return { d, s: dragonPowerScore(d) + matchCnt * 2600 };
  }).sort((a, b) => b.s - a.s);

  const candSet = new Set(scored.slice(0, 15).map(x => x.d));
  wantEffects.forEach(w => {
    scored.filter(x => getDragonEffects(x.d).matched.includes(w)).slice(0, 4).forEach(x => candSet.add(x.d));
  });
  const cands = Array.from(candSet);
  if (cands.length <= 3) return cands;

  let best = cands.slice(0, 3);
  let bestScore = -Infinity;
  for (let i = 0; i < cands.length; i++) {
    for (let j = i + 1; j < cands.length; j++) {
      for (let k = j + 1; k < cands.length; k++) {
        const res = scoreTeamCombo([cands[i], cands[j], cands[k]], wantEffects, ctx);
        if (res.score > bestScore) {
          bestScore = res.score;
          best = [cands[i], cands[j], cands[k]];
        }
      }
    }
  }
  return best;
}

function buildAiTeams(pool, wantEffects, numTeams, strat, ctx) {
  const cleanPool = (ctx && ctx.bannedSpeciesIds && ctx.bannedSpeciesIds.size)
    ? pool.filter(d => !ctx.bannedSpeciesIds.has(d.id))
    : pool;
  const remaining = (cleanPool.length >= numTeams * 3 ? cleanPool : pool).slice();
  if (numTeams === 1) {
    return [pickBestTrio(remaining, wantEffects, ctx)];
  }
  if (strat === 'balanced') {
    const teams = [[], [], []];
    const used = new Set();
    const sortedPool = remaining.slice().sort((a, b) => dragonPowerScore(b) - dragonPowerScore(a));
    wantEffects.forEach((ef, eIdx) => {
      for (let t = 0; t < 3; t++) {
        const teamIdx = (t + eIdx) % 3;
        if (teams[teamIdx].length >= 3) continue;
        const pick = sortedPool.find(d => !used.has(d.id) && getDragonEffects(d).matched.includes(ef));
        if (pick) {
          teams[teamIdx].push(pick);
          used.add(pick.id);
        }
      }
    });
    const rest = sortedPool.filter(d => !used.has(d.id));
    while (rest.length && teams.some(t => t.length < 3)) {
      const idxOrder = [0, 1, 2].sort((a, b) => {
        if (teams[a].length !== teams[b].length) return teams[a].length - teams[b].length;
        const pa = teams[a].reduce((s, d) => s + dragonPowerScore(d), 0);
        const pb = teams[b].reduce((s, d) => s + dragonPowerScore(d), 0);
        return pa - pb;
      });
      const target = idxOrder.find(i => teams[i].length < 3);
      if (target === undefined) break;
      let bestIdx = 0;
      let bestGain = -Infinity;
      const checkLim = Math.min(8, rest.length);
      for (let ri = 0; ri < checkLim; ri++) {
        const candTeam = teams[target].concat([rest[ri]]);
        const g = scoreTeamCombo(candTeam, wantEffects, ctx).score - scoreTeamCombo(teams[target], wantEffects, ctx).score;
        if (g > bestGain) { bestGain = g; bestIdx = ri; }
      }
      teams[target].push(rest.splice(bestIdx, 1)[0]);
    }
    const finalTeams = teams.filter(t => t.length > 0);
    // 2-way local swap pass to maximize synergies while preserving balance
    let swapped = true;
    for (let pass = 0; pass < 3 && swapped && finalTeams.length > 1; pass++) {
      swapped = false;
      for (let t1 = 0; t1 < finalTeams.length; t1++) {
        for (let t2 = t1 + 1; t2 < finalTeams.length; t2++) {
          for (let i = 0; i < finalTeams[t1].length; i++) {
            for (let j = 0; j < finalTeams[t2].length; j++) {
              const oldSum = scoreTeamCombo(finalTeams[t1], wantEffects, ctx).score + scoreTeamCombo(finalTeams[t2], wantEffects, ctx).score;
              const tmp = finalTeams[t1][i];
              finalTeams[t1][i] = finalTeams[t2][j];
              finalTeams[t2][j] = tmp;
              const newSum = scoreTeamCombo(finalTeams[t1], wantEffects, ctx).score + scoreTeamCombo(finalTeams[t2], wantEffects, ctx).score;
              if (newSum > oldSum + 80) {
                swapped = true;
              } else {
                finalTeams[t2][j] = finalTeams[t1][i];
                finalTeams[t1][i] = tmp;
              }
            }
          }
        }
      }
    }
    return finalTeams;
  }

  const teams = [];
  for (let ti = 0; ti < numTeams; ti++) {
    if (!remaining.length) break;
    const trio = pickBestTrio(remaining, wantEffects, ctx);
    if (!trio.length) break;
    teams.push(trio);
    const chosenIds = new Set(trio.map(d => d.id));
    for (let i = remaining.length - 1; i >= 0; i--) {
      if (chosenIds.has(remaining[i].id)) remaining.splice(i, 1);
    }
  }
  return teams;
}

function runAiAssistant() {
  saveUiState();
  const cntBadge = document.getElementById('ai-owned-cnt');
  if (cntBadge) cntBadge.textContent = ownedSet.size;
  const out = document.getElementById('ai-results');
  if (!out) return;

  const raw = (document.getElementById('ai-query')?.value || '').trim();
  const parsed = parseAiQuery(raw);
  const tcEl = document.getElementById('ai-team-count');
  if (parsed.want3Teams && tcEl) tcEl.value = '3';
  else if (parsed.want1Team && tcEl) tcEl.value = '1';

  const numTeams = parseInt(tcEl?.value || '1', 10) || 1;
  const stratWrap = document.getElementById('ai-strat-wrap');
  if (stratWrap) stratWrap.style.display = numTeams === 3 ? 'inline-flex' : 'none';
  const strat = document.getElementById('ai-team-strat')?.value || 'top';
  const minTier = document.getElementById('ai-mintier')?.value || '';
  const minTierRank = minTier ? tierIdx(minTier) : -1;
  const owEl = document.getElementById('ai-owned-only');
  let ownedOnly = !!owEl?.checked;
  if (parsed.wantOwned && ownedSet.size > 0 && owEl && !owEl.checked) {
    owEl.checked = true;
    ownedOnly = true;
  }

  let pool = DATA.dragons.filter(d => {
    if (minTierRank >= 0 && tierIdx(d.tier) < minTierRank) return false;
    if (parsed.tierFilter && String(d.tier || '').toUpperCase() !== parsed.tierFilter) return false;
    if (parsed.elemFilter && !(d.elementKeys || []).includes(parsed.elemFilter)) return false;
    if (parsed.wantPassive && (!d.passive || !d.passive.name)) return false;
    if (ownedOnly && ownedSet.size > 0 && !ownedSet.has(d.id)) return false;
    return true;
  });

  if (ownedOnly && ownedSet.size === 0) {
    out.innerHTML = '<div class="ai-summary" style="border-color:var(--red)">⚠️ Bạn đang bật <b>Chỉ rồng tôi có</b> nhưng chưa có danh sách rồng sở hữu (hãy bấm <b>📥 Đồng bộ Portal</b> hoặc <b>🎒 Chọn rồng sở hữu</b> ở tab Khắc Chế 3v3).</div>';
    return;
  }

  if (parsed.isBuildTeam || !raw) {
    if (!pool.length) {
      out.innerHTML = '<div class="ai-summary" style="border-color:var(--red)">Không có rồng nào thỏa mãn bộ lọc hiện tại.</div>';
      return;
    }
    const aiCtx = getBattleContextMeta(numTeams === 3 ? 'arena' : 'campaign');
    const teams = buildAiTeams(pool, parsed.effects, numTeams, strat, aiCtx);
    const saveMode = teams.length === 3 ? 'arena' : 'campaign';
    window._lastAiTeams = teams;
    const effLabels = parsed.effects.map(k => AI_EFFECTS.find(e => e.key === k)?.label || k);
    const warnNeed = (numTeams === 3 && pool.length < 9)
      ? '<div style="color:var(--gold-light);margin-top:4px">⚠️ Hiện có ' + pool.length + ' rồng thỏa điều kiện (chưa đủ 9 con để xếp đủ 3 đội × 3 slot).</div>'
      : '';
    const arenaRuleNote = (saveMode === 'arena' && window.__PORTAL_COMBAT__?.arena?.rule_name)
      ? '<div style="color:#fcd34d;margin-top:3px;font-size:11.5px">⚖️ Luật Arena tuần: <b>' + farmEsc(window.__PORTAL_COMBAT__.arena.rule_name) + '</b> — ' + farmEsc(window.__PORTAL_COMBAT__.arena.rule_desc || '') + '</div>'
      : '';
    const saveBarHtml = ((typeof window.savePortalSquads === 'function' || typeof window.saveArenaSquadsToPortal === 'function') && teams.length >= 1)
      ? '<div class="save-arena-bar">' +
          '<button type="button" class="save-arena-btn" data-save-mode="' + saveMode + '" onclick="handleSaveAiTeams(this)">' +
            (saveMode === 'arena' ? '💾 Lưu 3 Đội lên Arena Portal' : '💾 Lưu Đội lên Campaign Portal') +
          '</button>' +
          '<span id="ai-save-status" style="font-size:12px"></span>' +
        '</div>'
      : '';

    const summaryHtml = '<div class="ai-summary">' +
      '<b>🤖 Phân tích AI:</b> Đề xuất <b>' + teams.length + ' đội hình</b> (không trùng rồng' + (ownedOnly ? ', từ ' + pool.length + ' rồng bạn đang có' : '') + ')' +
      (effLabels.length ? ' • Ưu tiên kỹ năng: <b>' + effLabels.join(' + ') + '</b>' : ' • Tối ưu Power + Synergy + Phủ hệ 2x + Cân bằng điểm yếu') +
      (numTeams === 3 ? ' • Kiểu xếp: <b>' + (strat === 'balanced' ? 'Cân đều 3 đội' : 'Đội 1 mạnh nhất → Đội 3') + '</b>' : '') +
      arenaRuleNote + warnNeed + saveBarHtml + '</div>';

    const teamsHtml = teams.map((trio, ti) => {
      const totalPwr = trio.reduce((s, d) => s + dragonPowerScore(d), 0);
      const atkCov = new Set();
      const weaks = new Set();
      trio.forEach(d => {
        getOffenseTargets(getDragonAttackElements(d)).forEach(x => atkCov.add(x));
        getWeaknesses(d.primaryElement).forEach(w => weaks.add(w));
      });
      const teamRealCp = trio.reduce((s, d) => s + (d.owned?.bestCp || 0), 0);
      const teamSyns = calcTeamSynergies(trio);
      const cardsHtml = trio.map((d, si) => {
        const ef = getDragonEffects(d);
        const matchHls = parsed.effects.length
          ? ef.highlights.filter(h => parsed.effects.some(k => AI_EFFECTS.find(e => e.key === k)?.label === h.effect))
          : ef.highlights.slice(0, 2);
        const roles = ef.matched.map(k => AI_EFFECTS.find(e => e.key === k)?.label).filter(Boolean).slice(0, 3);
        const cpTag = (d.owned && d.owned.bestCp) ? ' • ⚡ CP ' + d.owned.bestCp.toLocaleString() : '';
        const aiStatsLine = (d.owned && d.owned.bestCp)
          ? '<div style="font-size:11px;color:var(--gold-light);font-weight:600">Hiện tại: ❤️ ' + (d.owned.bestHp || 0).toLocaleString() + ' • ⚔️ ' + (d.owned.bestAtk || 0).toLocaleString() + ' • ⚡ ' + (d.owned.bestSpd || 0) + '</div>'
          : '<div style="font-size:11px;color:var(--muted)">❤️ ' + (d.stats?.hp5 || 0).toLocaleString() + ' • ⚔️ ' + (d.stats?.atk5 || 0).toLocaleString() + ' • ⚡ ' + (d.stats?.spd || 0) + '</div>';
        return '<div class="ai-slot-card" onclick="selectDragon(' + d.id + ')">' +
          '<div style="display:flex;align-items:center;gap:9px">' +
            (d.avatarPath ? '<img src="' + d.avatarPath + '" style="width:46px;height:46px;border-radius:50%;object-fit:cover;border:2px solid var(--gold);flex-shrink:0" alt="">' : '') +
            '<div style="min-width:0;flex:1">' +
              '<div style="font-size:10.5px;color:var(--gold);font-weight:700">Slot #' + (si + 1) + (d.owned ? ' • Lv.' + (d.owned.maxLevel || 1) + (d.owned.maxStars ? ' ' + d.owned.maxStars + '★' : '') + cpTag : '') + '</div>' +
              '<div style="font-weight:700;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + d.code + ' ' + d.name + ' <span class="badge tier-' + (d.tier || 'C') + '">' + (d.tier || '?') + '</span></div>' +
              '<div style="margin-top:2px">' + elemBadge(d.primaryElement, true) + (d.secondaryElements || []).map(k => elemBadge(k, false)).join('') + '</div>' +
            '</div>' +
          '</div>' +
          aiStatsLine +
          (roles.length ? '<div style="display:flex;flex-wrap:wrap;gap:4px">' + roles.map(r => '<span class="tag-safe" style="font-size:10px;padding:1px 6px">' + r + '</span>').join('') + '</div>' : '') +
          renderAiPassiveAndSkills(d, matchHls) +
        '</div>';
      }).join('');

      return '<div class="ai-team-block">' +
        '<div class="ai-team-head" style="flex-direction:column;align-items:flex-start">' +
          '<div style="display:flex;width:100%;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">' +
            '<span class="ai-team-title">⚔️ Đội Hình #' + (ti + 1) + '</span>' +
            '<span style="font-size:11.5px;color:var(--muted)">' + (teamRealCp > 0 ? 'CP thật: <b style="color:var(--gold-light)">⚡ ' + teamRealCp.toLocaleString() + '</b> • ' : '') + 'Điểm tổng: <b style="color:var(--gold-light)">' + totalPwr.toLocaleString() + '</b> • Phủ 2x: <b style="color:var(--green)">' + atkCov.size + '/12 hệ</b> • Điểm yếu chính: <span style="color:var(--red)">' + Array.from(weaks).slice(0, 4).map(elemLabel).join(' ') + '</span></span>' +
          '</div>' +
          renderSynergyBadgesHtml(teamSyns) +
        '</div>' +
        '<div class="ai-team-grid">' + cardsHtml + '</div>' +
      '</div>';
    }).join('');

    out.innerHTML = summaryHtml + teamsHtml;
    return;
  }

  let hits = pool.map(d => {
    const ef = getDragonEffects(d);
    const matchEffCount = parsed.effects.filter(k => ef.matched.includes(k)).length;
    const textHay = normVN(d.code + ' ' + d.name + ' ' + (d.englishName || '') + ' ' + (d.skills || []).map(s => s.name + ' ' + s.description).join(' ') + ' ' + (d.passive?.name || '') + ' ' + (d.passive?.description || ''));
    const matchText = parsed.q && !parsed.effects.length && !parsed.tierFilter && !parsed.elemFilter && parsed.sortBy === 'power'
      ? textHay.includes(parsed.q)
      : true;
    return { d, ef, matchEffCount, matchText };
  }).filter(x => {
    if (parsed.effects.length && x.matchEffCount < parsed.effects.length) return false;
    if (!x.matchText) return false;
    return true;
  });

  hits.sort((a, b) => {
    if (parsed.sortBy === 'gold') return (b.d.goldPerMin || 0) - (a.d.goldPerMin || 0);
    if (parsed.sortBy === 'spd') return (b.d.stats?.spd || 0) - (a.d.stats?.spd || 0);
    if (parsed.sortBy === 'hp') return (b.d.stats?.hp5 || 0) - (a.d.stats?.hp5 || 0);
    if (parsed.sortBy === 'atk') return (b.d.stats?.atk5 || 0) - (a.d.stats?.atk5 || 0);
    if (parsed.sortBy === 'hub') return (b.d.hubScore || 0) - (a.d.hubScore || 0);
    return dragonPowerScore(b.d) - dragonPowerScore(a.d);
  });

  const effLabels = parsed.effects.map(k => AI_EFFECTS.find(e => e.key === k)?.label || k);
  const summaryHtml = '<div class="ai-summary"><b>🤖 Kết quả tìm kiếm:</b> Tìm thấy <b>' + hits.length + ' rồng</b>' +
    (effLabels.length ? ' có đủ hiệu ứng <b>' + effLabels.join(' + ') + '</b>' : '') +
    (parsed.tierFilter ? ' • Bậc <b>' + parsed.tierFilter + '</b>' : '') +
    (parsed.elemFilter ? ' • Hệ <b>' + elemLabel(parsed.elemFilter) + '</b>' : '') +
    '.</div>';

  if (!hits.length) {
    out.innerHTML = summaryHtml + '<div class="sec" style="color:var(--muted)">Không tìm thấy rồng phù hợp. Thử bỏ bớt điều kiện hoặc giảm bậc tối thiểu.</div>';
    return;
  }

  const cardsHtml = hits.slice(0, 36).map(({ d, ef }) => {
    const hls = parsed.effects.length
      ? ef.highlights.filter(h => parsed.effects.some(k => AI_EFFECTS.find(e => e.key === k)?.label === h.effect))
      : ef.highlights.slice(0, 2);
    return '<div class="ai-hit-card" onclick="selectDragon(' + d.id + ')">' +
      '<div style="display:flex;align-items:center;gap:9px">' +
        (d.avatarPath ? '<img src="' + d.avatarPath + '" style="width:42px;height:42px;border-radius:50%;object-fit:cover;border:2px solid ' + tierColor(d.tier) + ';flex-shrink:0" alt="">' : '') +
        '<div style="min-width:0;flex:1">' +
          '<div style="font-weight:700;font-size:13px">' + d.code + ' ' + d.name + ' <span class="badge tier-' + (d.tier || 'C') + '">' + (d.tier || '?') + '</span>' +
          (d.owned ? ' <span class="owned-pill" style="margin:0;padding:1px 6px;font-size:10px">✓ Có</span>' : '') + '</div>' +
          '<div style="margin-top:2px">' + elemBadge(d.primaryElement, true) + (d.secondaryElements || []).map(k => elemBadge(k, false)).join('') + '</div>' +
        '</div>' +
      '</div>' +
      '<div style="font-size:11px;color:var(--muted)">❤️ ' + (d.stats?.hp5 || 0).toLocaleString() + ' • ⚔️ ' + (d.stats?.atk5 || 0).toLocaleString() + ' • ⚡ ' + (d.stats?.spd || 0) + ' • 🪙 ' + (d.goldPerMin || 0) + '/p</div>' +
      renderAiPassiveAndSkills(d, hls) +
    '</div>';
  }).join('');

  out.innerHTML = summaryHtml + '<div class="ai-search-grid">' + cardsHtml + '</div>';
}

function renderAiPassiveAndSkills(d, hls) {
  const pas = d.passive && d.passive.name
    ? '<div style="background:rgba(167,139,250,.1);border:1px solid rgba(167,139,250,.35);border-radius:6px;padding:5px 8px;font-size:11px">'
      + '<div style="color:#ddd6fe;font-weight:700">🛡️ Nội Tại: ' + farmEsc(d.passive.name) + '</div>'
      + (d.passive.description ? '<div style="color:var(--muted);margin-top:2px;line-height:1.35">' + farmEsc(d.passive.description) + '</div>' : '')
      + '</div>'
    : '<div style="font-size:10.5px;color:var(--muted);padding:2px 0">🛡️ Nội Tại: <i>Không có</i></div>';

  const hlNames = new Set((hls || []).map(h => String(h.title || '').replace(/^[^:]+:\\s*/, '').trim()));
  const skills = (d.skills || []).slice().sort((a, b) => Number(hlNames.has(b.name)) - Number(hlNames.has(a.name)) || Number(!!b.isSignature) - Number(!!a.isSignature));
  const skillsHtml = skills.length
    ? '<div style="background:rgba(56,189,248,.07);border:1px solid rgba(56,189,248,.25);border-radius:6px;padding:5px 8px;font-size:11px;display:flex;flex-direction:column;gap:4px">'
      + '<div style="color:#7dd3fc;font-weight:700">⚡ Kỹ Năng (' + skills.length + '):</div>'
      + skills.map(s => {
          const isHl = hlNames.has(s.name);
          return '<div style="border-top:1px solid rgba(255,255,255,.05);padding-top:3px">'
            + '<div style="display:flex;align-items:center;justify-content:space-between;gap:4px">'
            +   '<span style="font-weight:700;color:' + (s.isSignature ? '#fcd34d' : (isHl ? 'var(--green)' : 'var(--text)')) + '">' + farmEsc(s.emoji || '⚡') + ' ' + farmEsc(s.name) + (s.isSignature ? ' ✨' : '') + '</span>'
            +   '<span style="font-size:10px;color:var(--muted);white-space:nowrap">⚔️' + (Number(s.power) || 0) + ' • ⏳' + (Number(s.cooldown) || 0) + '</span>'
            + '</div>'
            + (s.description ? '<div style="color:var(--muted);font-size:10.5px;line-height:1.35">' + farmEsc(s.description) + '</div>' : '')
            + '</div>';
        }).join('')
      + '</div>'
    : '';
  return pas + skillsHtml;
}

async function saveTeamsViaPortal(teams, mode, squadIndex, btn, statusEl) {
  const fn = window.savePortalSquads || window.saveArenaSquadsToPortal;
  if (typeof fn !== 'function') return;
  const origText = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Đang lưu...'; }
  if (statusEl) statusEl.innerHTML = '';
  try {
    const res = await fn(teams, { mode, squadIndex });
    if (res && res.ok) {
      if (statusEl) statusEl.innerHTML = '<span style="color:var(--green)">✅ ' + (res.message || 'Đã lưu đội hình lên Portal!') + '</span>';
    } else {
      if (statusEl) statusEl.innerHTML = '<span style="color:var(--red)">⚠️ ' + (res?.error || 'Lưu thất bại') + '</span>';
    }
  } catch (err) {
    if (statusEl) statusEl.innerHTML = '<span style="color:var(--red)">⚠️ ' + (err?.message || 'Lỗi kết nối') + '</span>';
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = origText; }
  }
}

function handleSaveAiTeams(btn) {
  const teams = window._lastAiTeams || [];
  const mode = (btn && btn.dataset && btn.dataset.saveMode) || (teams.length === 3 ? 'arena' : 'campaign');
  saveTeamsViaPortal(teams, mode, '1', btn, document.getElementById('ai-save-status'));
}

async function handleSaveCounterTeam(btn) {
  const teams = window._lastCounterTeams || [];
  const mode = document.getElementById('ct-battle-mode')?.value || 'campaign';
  const saveApiMode = (mode === 'arena' || mode === 'boss' || mode === 'abyss') ? 'arena' : 'campaign';
  const statusEl = document.getElementById('ct-save-status');
  const { list } = getOwnedUidPool();
  if (typeof window.saveExactSquadsToPortal === 'function' && list.length > 0) {
    const numTeams = (mode === 'boss' || mode === 'abyss') ? 1 : Math.min(3, Math.max(1, teams.length || (mode === 'arena' ? 3 : 1)));
    const squadsObj = { '1': {}, '2': {}, '3': {} };
    const used = new Set();
    const sortedPool = list.slice().sort((a, b) => (b.cp - a.cp) || (b.level - a.level) || (b.stars - a.stars));
    // First pass: honor explicit dragon_uid overrides
    teams.slice(0, numTeams).forEach((trio, ti) => {
      (trio || []).slice(0, 3).forEach((d, si) => {
        const gIdx = ti * 3 + si;
        const prefUid = manualCounterUidOverrides[gIdx];
        if (prefUid && d) {
          const exact = sortedPool.find(x => x.dragon_uid === prefUid && x.speciesId === d.id && !used.has(x.dragon_uid));
          if (exact) {
            used.add(exact.dragon_uid);
            squadsObj[String(ti + 1)][String(si + 1)] = exact.dragon_uid;
          }
        }
      });
    });
    // Second pass: fill remaining slots with strongest unused matching species
    teams.slice(0, numTeams).forEach((trio, ti) => {
      (trio || []).slice(0, 3).forEach((d, si) => {
        const tKey = String(ti + 1), sKey = String(si + 1);
        if (!squadsObj[tKey][sKey] && d) {
          const found = sortedPool.find(x => x.speciesId === d.id && !used.has(x.dragon_uid));
          if (found) {
            used.add(found.dragon_uid);
            squadsObj[tKey][sKey] = found.dragon_uid;
          }
        }
      });
    });
    if (mode === 'boss' || mode === 'abyss') {
      const prevArena = getServerSquadsForMode('arena');
      ['2', '3'].forEach(tk => {
        if (prevArena && prevArena[tk]) {
          ['1', '2', '3'].forEach(sk => {
            const uid = prevArena[tk][sk];
            if (uid && !used.has(uid)) {
              used.add(uid);
              squadsObj[tk][sk] = uid;
            }
          });
        }
      });
    }
    const origText = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Đang lưu...'; }
    if (statusEl) statusEl.innerHTML = '';
    try {
      const res = await window.saveExactSquadsToPortal(saveApiMode, squadsObj);
      if (res && res.ok) {
        if (statusEl) statusEl.innerHTML = '<span style="color:var(--green)">✅ ' + (res.message || 'Đã lưu đội hình lên Portal!') + '</span>';
      } else {
        if (statusEl) statusEl.innerHTML = '<span style="color:var(--red)">⚠️ ' + (res?.error || 'Lưu thất bại') + '</span>';
      }
    } catch (err) {
      if (statusEl) statusEl.innerHTML = '<span style="color:var(--red)">⚠️ ' + (err?.message || 'Lỗi kết nối') + '</span>';
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = origText; }
    }
    return;
  }
  saveTeamsViaPortal(teams, saveApiMode, '1', btn, statusEl);
}

init();
</script>
</body>
</html>`;

    fs.writeFileSync(outputPath, html, 'utf8');
    return { count: data.count, edges: data.edges.length, outputPath };
}

module.exports = {
    parseOrderedElements,
    parseDragonEmbed,
    saveAndCropDragonImage,
    synthesizeDex,
    generateBreedingMapHtml,
};
