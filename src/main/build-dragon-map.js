const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { parseOrderedElements, generateBreedingMapHtml } = require('./dragon-map');

const PORTAL_ORIGIN = 'https://daoverse.duckdns.org';
const ROOT_DIR = path.join(__dirname, '..', '..');
const DEX_PATH = path.join(ROOT_DIR, 'dragon_dex.json');
const HTML_PATH = path.join(ROOT_DIR, 'dragon_breeding_map.html');

function absUrl(u) {
    if (!u || typeof u !== 'string') return '';
    if (/^https?:\/\//i.test(u)) return u;
    return PORTAL_ORIGIN + (u.startsWith('/') ? u : '/' + u);
}

function stripMd(s) {
    return String(s || '')
        .replace(/`([^`]*)`/g, '$1')
        .replace(/\*\*([^*]*)\*\*/g, '$1')
        .replace(/\*([^*]*)\*/g, '$1')
        .trim();
}

function cleanName(s) {
    return stripMd(s)
        .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function parseFreePairs(lines) {
    const out = [];
    for (const raw of (Array.isArray(lines) ? lines : [])) {
        const line = stripMd(raw);
        const m = line.match(/#(\d+)\s+([^+\n]+?)\s*\+\s*#(\d+)\s+([^\n(]+)/);
        if (m) {
            out.push({
                parentA: parseInt(m[1], 10),
                parentAName: cleanName(m[2]),
                parentB: parseInt(m[3], 10),
                parentBName: cleanName(m[4]),
            });
        }
    }
    return out;
}

function fetchAllFromPortalViaPS() {
    const tmpOut = path.join(ROOT_DIR, '.portal_fetch_tmp.json');
    const psScript = `
$ErrorActionPreference = 'Stop'
$base = '${PORTAL_ORIGIN}'
$wc = New-Object System.Net.WebClient
$wc.Encoding = [System.Text.Encoding]::UTF8
$dragonsText = $wc.DownloadString("$base/api/portal/dragons")
$dragonsObj = $dragonsText | ConvertFrom-Json
$lookups = @{}
$okCount = 0
$failIds = @()
foreach ($d in $dragonsObj.dragons) {
    $sid = [string]$d.id
    $got = $null
    for ($try = 1; $try -le 5; $try++) {
        try {
            $lt = $wc.DownloadString("$base/api/portal/lookup/$sid")
            $got = ($lt | ConvertFrom-Json)
            if ($got -and $got.ok) { break }
        } catch {
            Start-Sleep -Milliseconds (4000 * $try)
        }
    }
    $lookups[$sid] = $got
    if ($got) { $okCount++ } else { $failIds += $sid }
    Start-Sleep -Milliseconds 150
}
Write-Host "[BUILD] Lookups OK: $okCount / $($dragonsObj.dragons.Count)" $(if ($failIds.Count -gt 0) { "| FAILED: $($failIds -join ',')" } else { "| 0 missed" })
$bundle = @{ dragons_api = $dragonsObj; lookups = $lookups }
$json = $bundle | ConvertTo-Json -Depth 12 -Compress
[System.IO.File]::WriteAllText('${tmpOut.replace(/'/g, "''")}', $json, (New-Object System.Text.UTF8Encoding($false)))
`;
    execFileSync('powershell', ['-NoProfile', '-Command', psScript], { stdio: 'inherit', maxBuffer: 50 * 1024 * 1024 });
    const raw = fs.readFileSync(tmpOut, 'utf8').replace(/^\uFEFF/, '');
    fs.unlinkSync(tmpOut);
    return JSON.parse(raw);
}

function buildDexFromPortalBundle(bundle) {
    const dragons = Array.isArray(bundle?.dragons_api?.dragons) ? bundle.dragons_api.dragons : [];
    const lookups = bundle?.lookups || {};
    const dex = {};

    for (const pd of dragons) {
        const sid = String(pd.id || '').padStart(3, '0');
        const id = parseInt(sid, 10);
        if (!id) continue;
        const lk = lookups[sid] || lookups[String(pd.id)] || {};
        const code = '#' + sid;

        const rawEls = Array.isArray(pd.elements)
            ? pd.elements.map(e => (e.emoji ? `${e.emoji} ` : '') + (e.name_vi || e.name_en || e.code || ''))
            : [];
        const parsedEl = parseOrderedElements(rawEls);

        const sprites = {};
        if (pd.sprites && typeof pd.sprites === 'object') {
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
        })) : [];

        const passive = pd.passive ? {
            id: pd.passive.id || '',
            name: pd.passive.name_vi || pd.passive.name_en || '',
            archetype: pd.passive.archetype || '',
            description: pd.passive.description_vi || pd.passive.description_en || '',
        } : null;

        const signatures = (Array.isArray(lk.signature_recipes) ? lk.signature_recipes : []).map(r => ({
            parentA: parseInt(String(r.p1_id || '').replace(/[^\d]/g, ''), 10),
            parentAName: r.p1_name || '',
            parentB: parseInt(String(r.p2_id || '').replace(/[^\d]/g, ''), 10),
            parentBName: r.p2_name || '',
            rate: r.pct != null ? Number(r.pct) : null,
        })).filter(s => s.parentA && s.parentB);

        const suggested = parseFreePairs(lk.free_pairs);
        const freeElements = parsedEl.displays.slice();
        const freeRuleText = freeElements.length
            ? `Dùng 2 rồng (Lv.4+) có tổng nguyên tố chứa đủ ${freeElements.join(' • ')}.`
            : '';

        const sources = [];
        for (const l of (Array.isArray(lk.obtain_lines) ? lk.obtain_lines : [])) {
            const t = stripMd(l);
            if (t) sources.push(t);
        }
        for (const l of (Array.isArray(lk.drop_sources) ? lk.drop_sources : [])) {
            const t = stripMd(l);
            if (t && !sources.includes(t)) sources.push(t);
        }

        const hatchMinutes = pd.hatch_hours != null ? Math.round(Number(pd.hatch_hours) * 60) : 0;

        dex[String(id)] = {
            id,
            code,
            slug: pd.slug || '',
            name: pd.name_vi || code,
            englishName: pd.name_en || '',
            tier: pd.rarity || '',
            tierLabel: pd.rarity_name || '',
            elements: parsedEl.displays,
            primaryElement: parsedEl.primary,
            secondaryElements: parsedEl.secondaries,
            strongAgainst: (Array.isArray(lk.strong_against) ? lk.strong_against : []).map(e => `${e.emoji || ''} ${e.name_vi || ''}`.trim()),
            weakAgainst: (Array.isArray(lk.weak_against) ? lk.weak_against : []).map(e => `${e.emoji || ''} ${e.name_vi || ''}`.trim()),
            stats: {
                hp0: Number(lk.stats_lv40_0s?.hp ?? pd.stats_lv40?.hp) || 0,
                hp5: Number(lk.stats_lv40_5s?.hp ?? pd.stats_lv40_5s?.hp) || 0,
                atk0: Number(lk.stats_lv40_0s?.atk ?? pd.stats_lv40?.atk) || 0,
                atk5: Number(lk.stats_lv40_5s?.atk ?? pd.stats_lv40_5s?.atk) || 0,
                spd: Number(lk.stats_lv40_5s?.spd ?? pd.stats_lv40_5s?.spd ?? pd.stats_lv40?.spd) || 0,
            },
            goldPerMin: Number(lk.gold_per_min_lv40 ?? pd.gold_per_min) || 0,
            hatchMinutes,
            hatchText: lk.hatch_time_str || (hatchMinutes >= 60 ? `${Math.floor(hatchMinutes / 60)} giờ${hatchMinutes % 60 ? ` ${hatchMinutes % 60} phút` : ''}` : `${hatchMinutes} phút`),
            summonOrbs: Number(lk.summon_orbs) || 0,
            breeding: {
                signatures,
                freeRuleText,
                freeElements,
                suggested,
                raw: '',
            },
            sources,
            skills,
            passive,
            sprites,
            avatarPath: sprites.lord || sprites.warrior || sprites.baby || '',
            cardPath: '',
            updatedAt: Date.now(),
        };
    }
    return dex;
}

if (require.main === module) {
    console.log('[BUILD] Fetching /api/portal/dragons + /api/portal/lookup/001..126 ...');
    const bundle = fetchAllFromPortalViaPS();
    const dex = buildDexFromPortalBundle(bundle);
    fs.writeFileSync(DEX_PATH, JSON.stringify(dex, null, 2), 'utf8');
    const res = generateBreedingMapHtml(dex, HTML_PATH, { source: 'portal', syncedAt: new Date().toISOString() });
    const sizeKB = (fs.statSync(HTML_PATH).size / 1024).toFixed(1);
    const sigTotal = Object.values(dex).reduce((acc, d) => acc + (d.breeding?.signatures?.length || 0), 0);
    console.log(`[BUILD] Done! ${res.count} dragons, ${sigTotal} signature recipes, ${res.edges} total links, HTML = ${sizeKB} KB`);
}

module.exports = { buildDexFromPortalBundle };
