const fs = require('fs');
const path = require('path');
const { generateBreedingMapHtml } = require('./dragon-map');

const ROOT_DIR = path.join(__dirname, '..', '..');
const DEX_PATH = path.join(ROOT_DIR, 'dragon_dex.json');
const OUT_USERSCRIPT = path.join(ROOT_DIR, 'dragon_realm_helper.user.js');

function buildUserscript() {
    if (!fs.existsSync(DEX_PATH)) {
        throw new Error('Không tìm thấy dragon_dex.json — hãy chạy node src/main/build-dragon-map.js trước.');
    }
    const dex = JSON.parse(fs.readFileSync(DEX_PATH, 'utf8'));

    // Generate clean HTML in-memory using a temp path
    const tmpHtmlPath = path.join(ROOT_DIR, '.userscript_inner_tmp.html');
    generateBreedingMapHtml(dex, tmpHtmlPath, { source: 'userscript', syncedAt: new Date().toISOString() });
    let innerHtml = fs.readFileSync(tmpHtmlPath, 'utf8');
    fs.unlinkSync(tmpHtmlPath);

    // Inject compact Mini BGM player styles right before </head>
    innerHtml = innerHtml.replace(
        '</head>',
        `<style>
@keyframes drMiniEq { 0%,100% { transform: scaleY(0.28); } 50% { transform: scaleY(1); } }
.dr-mini-bgm {
  position: fixed;
  right: 18px;
  bottom: 18px;
  z-index: 95;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 8px 0 11px;
  border-radius: 999px;
  border: 1.5px solid rgba(246, 213, 142, 0.42);
  background: linear-gradient(135deg, rgba(23, 19, 35, 0.94) 0%, rgba(32, 26, 48, 0.94) 100%);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  color: #f6f2eb;
  font-size: 12px;
  overflow: hidden;
  box-shadow: 0 8px 26px rgba(0, 0, 0, 0.65), 0 0 14px rgba(229, 184, 92, 0.16);
  transition: opacity 0.18s ease, transform 0.18s ease, visibility 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
}
.dr-mini-bgm:hover {
  transform: translateY(-2px);
  border-color: rgba(246, 213, 142, 0.78);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.75), 0 0 18px rgba(229, 184, 92, 0.28);
}
.dr-mini-bgm.panel-open {
  opacity: 0;
  transform: translateY(8px) scale(0.95);
  pointer-events: none;
  visibility: hidden;
}
.dr-mini-bgm-prog {
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 0;
  height: 2px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.07);
  overflow: hidden;
  pointer-events: none;
}
.dr-mini-bgm-prog > i {
  display: block;
  height: 100%;
  width: 0%;
  background: linear-gradient(90deg, #e5b85c, #fef0c7);
  transition: width 0.25s linear;
}
.dr-mini-bgm-info {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: transparent;
  border: none;
  color: inherit;
  cursor: pointer;
  padding: 2px 3px 2px 0;
  font: 600 11.5px/1 var(--font-body);
  min-width: 0;
}
.dr-mini-bgm-name {
  width: 112px;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #f6d58e;
}
.dr-mini-bgm-time {
  width: 38px;
  text-align: right;
  font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
  font-size: 10.5px;
  color: #9e96b0;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  flex-shrink: 0;
}
.dr-mini-bgm-time:empty { display: none; }
.dr-mini-eq {
  display: inline-flex;
  align-items: flex-end;
  gap: 1.8px;
  height: 11px;
  width: 11px;
  flex-shrink: 0;
}
.dr-mini-eq i {
  display: block;
  width: 2px;
  height: 100%;
  border-radius: 2px;
  background: linear-gradient(180deg, #fef0c7 0%, #e5b85c 100%);
  transform-origin: bottom;
  transform: scaleY(0.32);
}
.dr-mini-eq i:nth-child(2) { transform: scaleY(0.62); }
.dr-mini-eq i:nth-child(3) { transform: scaleY(0.42); }
.dr-mini-eq.playing i { animation: drMiniEq 0.85s ease-in-out infinite; }
.dr-mini-eq.playing i:nth-child(2) { animation-delay: 0.22s; animation-duration: 0.72s; }
.dr-mini-eq.playing i:nth-child(3) { animation-delay: 0.44s; animation-duration: 0.94s; }
.dr-mini-bgm-btns {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding-left: 4px;
  border-left: 1px solid rgba(246, 213, 142, 0.16);
}
.dr-mini-btn {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: none;
  background: transparent;
  color: #cfc9dc;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  transition: background 0.14s ease, color 0.14s ease, transform 0.12s ease;
}
.dr-mini-btn:hover { background: rgba(255, 255, 255, 0.09); color: #fef0c7; }
.dr-mini-btn:active { transform: scale(0.9); }
.dr-mini-btn.play {
  background: linear-gradient(145deg, #f6d58e 0%, #d49b38 100%);
  color: #14101d;
  box-shadow: 0 2px 8px rgba(229, 184, 92, 0.3);
}
.dr-mini-btn.play:hover { filter: brightness(1.08); color: #14101d; }
</style>
</head>`
    );

    // Remove manual copy-paste import button in userscript (liveSyncPortal runs automatically)
    // and add Live Sync + Close buttons in the header for the overlay mode.
    innerHtml = innerHtml.replace(
        '<div class="header-meta" id="hdr-meta"></div>',
        `<div class="header-meta" id="hdr-meta"></div>
  <button onclick="liveSyncPortal(true)" id="btn-live-sync" style="background:rgba(16,185,129,0.18);color:#6ee7b7;border:1px solid rgba(52,211,153,0.45);border-radius:999px;padding:5px 12px;cursor:pointer;font-size:12px;font-weight:700;white-space:nowrap" title="Đồng bộ trực tiếp từ phiên đăng nhập Portal">🔄 Sync Live</button>
  <button onclick="window.parent.postMessage('DR_HELPER_CLOSE','*')" style="background:rgba(248,113,113,0.16);color:#fca5a5;border:1px solid rgba(248,113,113,0.45);border-radius:999px;padding:5px 12px;cursor:pointer;font-size:12px;font-weight:700;white-space:nowrap" title="Đóng (Esc)">✕ Đóng</button>`
    );

    innerHtml = innerHtml.replace(
        '<button id="btn-portal-import" onclick="openPortalImportModal()" style="background:rgba(16,185,129,0.16);border-color:rgba(52,211,153,0.45);color:#6ee7b7">📥 Đồng bộ Portal</button>',
        ''
    );

    // Floating Mini BGM widget pinned at bottom-right inside the tool + live Portal sync script
    const liveScript = `
<div id="dr-mini-bgm" class="dr-mini-bgm" title="Trình phát nhạc nền — Bấm tên bài để mở bảng chọn nhạc">
  <button type="button" class="dr-mini-bgm-info" id="dr-mini-bgm-info" title="Mở bảng chọn nhạc &amp; tua thời gian">
    <span id="dr-mini-bgm-ico" class="dr-mini-eq"><i></i><i></i><i></i></span>
    <span id="dr-mini-bgm-name" class="dr-mini-bgm-name">Nhạc nền</span>
    <span id="dr-mini-bgm-time" class="dr-mini-bgm-time"></span>
  </button>
  <div class="dr-mini-bgm-btns" id="dr-mini-bgm-btns">
    <button type="button" class="dr-mini-btn" data-mini-bgm="prev" title="Bài trước"><svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h2v12H6zm3.5 6 8.5 6V6z"/></svg></button>
    <button type="button" class="dr-mini-btn play" id="dr-mini-bgm-play" data-mini-bgm="toggle" title="Phát / Tạm dừng"><svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" style="transform:translateX(0.8px)"><polygon points="6 4 20 12 6 20 6 4"/></svg></button>
    <button type="button" class="dr-mini-btn" data-mini-bgm="next" title="Bài tiếp"><svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z"/></svg></button>
  </div>
  <span class="dr-mini-bgm-prog"><i id="dr-mini-bgm-bar"></i></span>
</div>
<script>
(function() {
  let _liveSyncInFlight = null;
  let _lastDragonCatalogSig = '';
  async function ensurePortalCsrf(forceRefresh) {
    if (forceRefresh) window.__PORTAL_CSRF__ = '';
    if (window.__PORTAL_CSRF__) return window.__PORTAL_CSRF__;
    const saveTok = (tok) => {
      const t = String(tok || '').trim();
      if (!t) return '';
      window.__PORTAL_CSRF__ = t;
      try { localStorage.setItem('dr_portal_csrf_v1', t); } catch (e) {}
      return t;
    };
    try {
      const ckStr = String(document.cookie || '') + ';' + String((window.parent && window.parent.document && window.parent.document.cookie) || '');
      const cm = ckStr.match(/(?:^|;\\s*)(?:dr_csrf|csrf_token|csrftoken|XSRF-TOKEN)=([^;]+)/i);
      if (cm && cm[1]) return saveTok(decodeURIComponent(cm[1]));
    } catch (e) {}
    if (!forceRefresh) {
      try {
        const cap = window.parent && window.parent.__DR_CAPTURED_CSRF__;
        if (cap) return saveTok(cap);
      } catch (e) {}
      try {
        const cached = localStorage.getItem('dr_portal_csrf_v1');
        if (cached) return saveTok(cached);
      } catch (e) {}
    }
    try {
      const pDoc = window.parent && window.parent.document;
      const meta = pDoc && pDoc.querySelector('meta[name="csrf-token"], meta[name="csrf_token"], input[name="csrf_token"]');
      const mv = meta && (meta.content || meta.value);
      if (mv) return saveTok(mv);
    } catch (e) {}
    try {
      const rMe = await fetch('/api/portal/me', { credentials: 'include', cache: 'no-store' });
      const hdrTok = rMe.headers && (rMe.headers.get('x-csrf-token') || rMe.headers.get('x-csrftoken'));
      if (hdrTok) return saveTok(hdrTok);
      if (rMe.ok) {
        const m = await rMe.json().catch(() => null);
        const tok = m && (m.csrf_token || m.csrf || m.token || m.player?.csrf_token);
        if (tok) return saveTok(tok);
      }
    } catch (e) {}
    try {
      const rHtml = await fetch('/portal?tab=my', { credentials: 'include', cache: 'no-store' });
      if (rHtml.ok) {
        const html = await rHtml.text();
        const hm = html.match(/csrf[_-]?token["']?\\s*[:=]\\s*["']([a-f0-9]{16,}|[^"'\\s<]+)["']/i)
          || html.match(/<meta[^>]+name=["']csrf[-_]?token["'][^>]+content=["']([^"']+)["']/i);
        if (hm && hm[1]) return saveTok(hm[1]);
      }
    } catch (e) {}
    return '';
  }
  async function liveSyncPortal(manual) {
    if (_liveSyncInFlight) return _liveSyncInFlight;
    _liveSyncInFlight = (async () => {
    const btn = document.getElementById('btn-live-sync');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Đang sync...'; }
    try {
      // 1. Live dragons catalog (/api/portal/dragons)
      try {
        const rDrag = await fetch('/api/portal/dragons', { credentials: 'include' });
        if (rDrag.ok) {
          const pd = await rDrag.json();
          if (pd && Array.isArray(pd.dragons) && pd.dragons.length) {
            const sig = pd.dragons.length + ':' + (pd.dragons[pd.dragons.length - 1]?.id || '');
            mergePortalDragonsClient(pd);
            if (sig !== _lastDragonCatalogSig) {
              _lastDragonCatalogSig = sig;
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
            }
          }
        }
      } catch (e) {}

      // 2. Live player profile & owned dragons (/api/portal/me)
      let userTag = 'Chưa đăng nhập Portal';
      try {
        const rMe = await fetch('/api/portal/me', { credentials: 'include' });
        if (rMe.ok) {
          const me = await rMe.json();
          if (me && (me.logged_in || me.player || (Array.isArray(me.dragons) && me.dragons.length))) {
            if (me.csrf_token || me.csrf) {
              const tk = String(me.csrf_token || me.csrf);
              window.__PORTAL_CSRF__ = tk;
              try { localStorage.setItem('dr_portal_csrf_v1', tk); } catch (e) {}
            } else {
              await ensurePortalCsrf(false);
            }
            if (me.team_slots) window.__PORTAL_TEAM_SLOTS__ = me.team_slots;
            window.__PORTAL_PLAYER__ = me.player || null;
            window.__PORTAL_ORBS__ = me.orbs || me.orb_inventory || me.dragon_orbs || me.player?.orbs || window.__PORTAL_ORBS__ || null;
            window.__PORTAL_JOKER_ORBS__ = me.joker_orbs ?? me.player?.joker_orbs ?? window.__PORTAL_JOKER_ORBS__ ?? null;
            if (me.happy_hour != null) window.__PORTAL_HAPPY_HOUR__ = !!me.happy_hour;
            window.__PORTAL_BREED_PLAN__ = me.breeding_plan || null;
            window.__PORTAL_BREED_META__ = {
              breed_stones: Number(me.player?.breed_stones) || 0,
              breeding_state: me.breeding_state || null,
              syncedAt: Date.now(),
            };
            const ownedMap = {};
            const instanceMap = {};
            const lists = [me.dragons, me.my_dragons, me.owned_dragons].filter(Array.isArray);
            lists.forEach(arr => {
              arr.forEach(item => {
                if (!item) return;
                const rawId = item.species_id ?? item.dragon_id ?? item.species ?? item.id;
                const id = parseInt(String(rawId || '').replace(/[^\\d]/g, ''), 10);
                if (!id || id > 999) return;
                const lv = Number(item.level ?? item.lv ?? 1) || 1;
                const st = Number(item.stars ?? item.star ?? 0) || 0;
                const sh = !!(item.is_shiny ?? item.shiny);
                const uid = item.dragon_uid || item.uid || '';
                if (uid) {
                  if (!instanceMap[id]) instanceMap[id] = [];
                  instanceMap[id].push({
                    dragon_uid: String(uid),
                    speciesId: id,
                    name_vi: item.name_vi || '',
                    level: lv,
                    stars: st,
                    is_shiny: sh,
                    on_island: !!item.on_island,
                  });
                }
                if (!ownedMap[id]) ownedMap[id] = { count: 1, maxLevel: lv, maxStars: st, shiny: sh };
                else {
                  ownedMap[id].count++;
                  if (lv > ownedMap[id].maxLevel) ownedMap[id].maxLevel = lv;
                  if (st > ownedMap[id].maxStars) ownedMap[id].maxStars = st;
                  if (sh) ownedMap[id].shiny = true;
                }
              });
            });
            Object.keys(instanceMap).forEach(k => {
              instanceMap[k].sort((a, b) => (b.level - a.level) || (b.stars - a.stars) || (Number(b.is_shiny) - Number(a.is_shiny)));
            });
            window.__PORTAL_INSTANCES__ = instanceMap;
            (Array.isArray(me.owned_species_ids) ? me.owned_species_ids : []).forEach(rawId => {
              const id = parseInt(String(rawId || '').replace(/[^\\d]/g, ''), 10);
              if (id && id <= 999 && !ownedMap[id]) ownedMap[id] = { count: 1, maxLevel: 1, maxStars: 0, shiny: false };
            });
            const ids = Object.keys(ownedMap).map(Number);
            ownedSet = new Set(ids);
            DATA.dragons.forEach(d => { d.owned = ownedMap[d.id] || null; });
            document.getElementById('owned-count').textContent = ownedSet.size;
            const chk = document.getElementById('ct-owned-only');
            if (chk && ids.length > 0 && !manual) chk.checked = true;
            const uname = me.player?.display_name || me.player?.username || me.player?.name || 'Đã đăng nhập';
            userTag = '👤 ' + uname + ' (' + ids.length + '/' + DATA.count + ' loài)';
          }
        }
      } catch (e) {}

      const mergeSquadDragons = (list) => {
        if (!Array.isArray(list) || !list.length) return;
        const instMap = window.__PORTAL_INSTANCES__ || {};
        const byUid = {};
        Object.values(instMap).forEach(arr => arr.forEach(x => { if (x.dragon_uid) byUid[x.dragon_uid] = x; }));
        list.forEach(sd => {
          if (!sd) return;
          const sid = parseInt(String(sd.species_id || '').replace(/[^\\d]/g, ''), 10);
          if (!sid || sid > 999) return;
          const uid = sd.dragon_uid || '';
          const existing = uid ? byUid[uid] : null;
          if (existing) {
            existing.cp = Number(sd.cp) || 0;
            existing.hp = Number(sd.hp) || 0;
            existing.atk = Number(sd.atk) || 0;
            existing.spd = Number(sd.spd) || 0;
            if (sd.name_vi) existing.name_vi = sd.name_vi;
            if (sd.level) existing.level = Number(sd.level) || existing.level;
            if (sd.stars != null) existing.stars = Number(sd.stars) || 0;
          } else if (uid) {
            if (!instMap[sid]) instMap[sid] = [];
            instMap[sid].push({
              dragon_uid: String(uid),
              speciesId: sid,
              name_vi: sd.name_vi || '',
              level: Number(sd.level) || 1,
              stars: Number(sd.stars) || 0,
              is_shiny: !!sd.is_shiny,
              cp: Number(sd.cp) || 0,
              hp: Number(sd.hp) || 0,
              atk: Number(sd.atk) || 0,
              spd: Number(sd.spd) || 0,
            });
          }
        });
        Object.keys(instMap).forEach(k => {
          instMap[k].sort((a, b) => ((b.cp || 0) - (a.cp || 0)) || (b.level - a.level) || (b.stars - a.stars));
        });
        window.__PORTAL_INSTANCES__ = instMap;
        DATA.dragons.forEach(d => {
          const best = (instMap[d.id] || [])[0];
          if (d.owned && best && best.cp) {
            d.owned.bestCp = best.cp;
            d.owned.bestHp = best.hp || 0;
            d.owned.bestAtk = best.atk || 0;
            d.owned.bestSpd = best.spd || 0;
            d.owned.customName = best.name_vi || '';
            if (best.level > (d.owned.maxLevel || 0)) d.owned.maxLevel = best.level;
          }
        });
      };

      // 3. Live Campaign state (/api/portal/me/campaign)
      try {
        const rCamp = await fetch('/api/portal/me/campaign', { credentials: 'include' });
        if (rCamp.ok) {
          const camp = await rCamp.json();
          if (camp && camp.ok) {
            mergeSquadDragons(camp.squad_dragons);
            const campSquads = camp.squads_out || camp.squads;
            if (campSquads) {
              window.__PORTAL_SQUADS_CACHE__ = window.__PORTAL_SQUADS_CACHE__ || {};
              if (Array.isArray(campSquads)) {
                const sqC = {};
                campSquads.forEach((sq, idx) => {
                  const k = String(sq.squad_index || (idx + 1));
                  sqC[k] = {};
                  (sq.slots || []).forEach((sl, sIdx) => {
                    if (sl && sl.dragon_uid) sqC[k][String(sl.slot_index || (sIdx + 1))] = sl.dragon_uid;
                  });
                });
                window.__PORTAL_SQUADS_CACHE__.campaign = sqC;
              } else {
                window.__PORTAL_SQUADS_CACHE__.campaign = campSquads;
              }
            }
            if (typeof window.onCampaignDataLoaded === 'function') {
              window.onCampaignDataLoaded(camp);
            }
          }
        }
      } catch (e) {}

      // 4. Live Combat / Arena state (/api/portal/me/combat) — freshest CP & Arena squads
      try {
        const rComb = await fetch('/api/portal/me/combat', { credentials: 'include' });
        if (rComb.ok) {
          const comb = await rComb.json();
          if (comb && comb.ok) {
            mergeSquadDragons(comb.squad_dragons);
            window.__PORTAL_COMBAT__ = comb;
            if (typeof window.onArenaCombatLoaded === 'function') {
              window.onArenaCombatLoaded(comb);
            }
            const arenaSquads = comb.arena?.squads || comb.squads;
            if (Array.isArray(arenaSquads)) {
              const sqCache = {};
              arenaSquads.forEach((sq, idx) => {
                const k = String(sq.squad_index || (idx + 1));
                sqCache[k] = {};
                (sq.slots || []).forEach((sl, sIdx) => {
                  if (sl && sl.dragon_uid) sqCache[k][String(sl.slot_index || (sIdx + 1))] = sl.dragon_uid;
                });
              });
              window.__PORTAL_SQUADS_CACHE__ = window.__PORTAL_SQUADS_CACHE__ || {};
              window.__PORTAL_SQUADS_CACHE__.arena = sqCache;
            } else if (arenaSquads && typeof arenaSquads === 'object') {
              window.__PORTAL_SQUADS_CACHE__ = window.__PORTAL_SQUADS_CACHE__ || {};
              window.__PORTAL_SQUADS_CACHE__.arena = arenaSquads;
            }
          }
        }
      } catch (e) {}

      // 4.5. Live Abyss state (/api/portal/me/abyss)
      try {
        const abRes = await fetch('/api/portal/me/abyss', { credentials: 'include' });
        if (abRes.ok) {
          const abData = await abRes.json();
          if (abData && abData.ok) {
            window.__PORTAL_ABYSS__ = abData;
            if (typeof window.onAbyssDataLoaded === 'function') {
              window.onAbyssDataLoaded(abData);
            }
          }
        }
      } catch (e) {}

      // 5. Đồng bộ Vườn Cây & Thế Giới (/api/portal/me/world)
      try {
        window.__PORTAL_WORLD_ERR__ = '';
        const wRes = await fetch('/api/portal/me/world', { credentials: 'include' });
        if (wRes.ok) {
          const wData = await wRes.json();
          if (wData && wData.ok) {
            window.__PORTAL_WORLD__ = Object.assign({ syncedAt: Date.now() }, wData);
          } else {
            window.__PORTAL_WORLD_ERR__ = (wData && (wData.detail || wData.message || wData.error)) || 'Dữ liệu /api/portal/me/world không hợp lệ';
          }
        } else {
          window.__PORTAL_WORLD_ERR__ = 'HTTP ' + wRes.status + ' khi tải /api/portal/me/world';
        }
      } catch (e) {
        window.__PORTAL_WORLD_ERR__ = e?.message || String(e);
      }

      // 6. Đồng bộ Kho Rồng đầy đủ (/api/portal/me/dragons_full)
      try {
        window.__PORTAL_DRAGONS_FULL_ERR__ = '';
        const dfRes = await fetch('/api/portal/me/dragons_full', { credentials: 'include' });
        if (dfRes.ok) {
          const dfData = await dfRes.json();
          if (dfData && (Array.isArray(dfData.dragons) || dfData.ok)) {
            window.__PORTAL_DRAGONS_FULL__ = Object.assign({ syncedAt: Date.now() }, dfData);
            if (dfData.orbs || dfData.orb_inventory) window.__PORTAL_ORBS__ = dfData.orbs || dfData.orb_inventory;
            if (dfData.joker_orbs != null || dfData.player?.joker_orbs != null) window.__PORTAL_JOKER_ORBS__ = dfData.joker_orbs ?? dfData.player?.joker_orbs;
            if (dfData.happy_hour != null) window.__PORTAL_HAPPY_HOUR__ = !!dfData.happy_hour;
          } else {
            window.__PORTAL_DRAGONS_FULL_ERR__ = (dfData && (dfData.detail || dfData.message || dfData.error)) || 'Dữ liệu /api/portal/me/dragons_full không hợp lệ';
          }
        } else {
          window.__PORTAL_DRAGONS_FULL_ERR__ = 'HTTP ' + dfRes.status + ' khi tải /api/portal/me/dragons_full';
        }
      } catch (e) {
        window.__PORTAL_DRAGONS_FULL_ERR__ = e?.message || String(e);
      }

      // 7. Đồng bộ Đài Cộng Hưởng (/api/portal/me/resonance)
      try {
        window.__PORTAL_RESONANCE_ERR__ = '';
        const rsRes = await fetch('/api/portal/me/resonance', { credentials: 'include' });
        if (rsRes.ok) {
          const rsData = await rsRes.json();
          if (rsData && rsData.ok && rsData.resonance) {
            window.__PORTAL_RESONANCE__ = Object.assign({ syncedAt: Date.now() }, rsData.resonance);
          } else {
            window.__PORTAL_RESONANCE_ERR__ = (rsData && (rsData.detail || rsData.message || rsData.error)) || 'Dữ liệu /api/portal/me/resonance không hợp lệ';
          }
        } else {
          window.__PORTAL_RESONANCE_ERR__ = 'HTTP ' + rsRes.status + ' khi tải /api/portal/me/resonance';
        }
      } catch (e) {
        window.__PORTAL_RESONANCE_ERR__ = e?.message || String(e);
      }

      const sigEdges = DATA.edges.filter(e => e.type === 'signature').length;
      document.getElementById('hdr-meta').textContent =
        DATA.count + ' rồng • ' + sigEdges + ' Signature • ' + userTag;
      if (typeof window.clearDragonScoreCache === 'function') window.clearDragonScoreCache();

      const runSyncRender = () => {
        if (typeof window.renderPortalPlayerBar === 'function') window.renderPortalPlayerBar();

        const activeTab = (typeof getCurrentActiveTab === 'function') ? getCurrentActiveTab() : 'graph';
        const d = window.__DR_UI_DIRTY__ = window.__DR_UI_DIRTY__ || {};
        ['graph', 'table:dragons', 'table:skills', 'ai', 'farm', 'island', 'storage:list', 'storage:resonance', 'orbs', 'breed:slots', 'breed:tree', 'breed:calc', 'squads:manage', 'squads:counter'].forEach(k => {
          d[k] = true;
        });

        const isVis = (el) => !!(el && el.style.display !== 'none');
        if (activeTab === 'graph') {
          delete d['graph'];
          renderGraph();
        } else if (activeTab === 'table') {
          if (isVis(document.getElementById('table-sub-skills'))) {
            delete d['table:skills'];
            if (typeof window.renderSkillsTab === 'function') window.renderSkillsTab();
          } else {
            delete d['table:dragons'];
            renderTable();
          }
        } else if (activeTab === 'ai') {
          delete d['ai'];
          runAiAssistant();
        } else if (activeTab === 'farm') {
          delete d['farm'];
          if (typeof window.renderFarmTab === 'function') window.renderFarmTab();
        } else if (activeTab === 'island') {
          delete d['island'];
          if (typeof window.renderIslandTab === 'function') window.renderIslandTab();
        } else if (activeTab === 'storage') {
          if (isVis(document.getElementById('storage-sub-resonance'))) {
            delete d['storage:resonance'];
            if (typeof window.renderResonanceTab === 'function') window.renderResonanceTab();
          } else {
            delete d['storage:list'];
            if (typeof window.renderStorageTab === 'function') window.renderStorageTab();
          }
        } else if (activeTab === 'orbs') {
          delete d['orbs'];
          if (typeof window.renderOrbsSubTab === 'function') window.renderOrbsSubTab();
        } else if (activeTab === 'breed') {
          if (isVis(document.getElementById('breed-sub-tree'))) {
            delete d['breed:tree'];
            renderTree();
          } else if (isVis(document.getElementById('breed-sub-calc'))) {
            delete d['breed:calc'];
            renderCalc();
          } else {
            delete d['breed:slots'];
            if (typeof window.renderBreedTab === 'function') window.renderBreedTab();
          }
        } else if (activeTab === 'squads') {
          if (isVis(document.getElementById('squads-sub-counter'))) {
            delete d['squads:counter'];
            const ctEl = document.getElementById('squads-sub-counter');
            const isPickingCounter = ctEl && (ctEl.contains(document.activeElement) || ctEl.querySelector('.dsel-wrap.open'));
            if (!isPickingCounter) renderCounter(true);
          } else {
            delete d['squads:manage'];
            if (typeof window.renderSquadsTab === 'function') window.renderSquadsTab();
          }
        }

        if (selectedId && !document.getElementById('drawer')?.classList.contains('empty')) {
          selectDragon(selectedId);
        }
        if (document.getElementById('owned-modal')?.classList.contains('open') && typeof renderOwnedGrid === 'function') {
          renderOwnedGrid();
        }
        if (document.getElementById('auto-log-modal')?.classList.contains('open') && typeof window.renderAutoLogModal === 'function') {
          window.renderAutoLogModal();
        }
      };

      if (typeof window.withPreservedUi === 'function') window.withPreservedUi(runSyncRender);
      else runSyncRender();

      if (btn) {
        btn.textContent = '✅ Đã sync';
        setTimeout(() => { btn.textContent = '🔄 Sync Live'; }, 2000);
      }
    } catch (err) {
      if (btn) {
        btn.textContent = '⚠️ Lỗi sync';
        setTimeout(() => { btn.textContent = '🔄 Sync Live'; }, 2500);
      }
    } finally {
      if (btn) btn.disabled = false;
      _liveSyncInFlight = null;
    }
    })();
    return _liveSyncInFlight;
  }

  // On-demand lookup for brand-new species (#127+) that don't have embedded sources/recipes yet
  const _origSelectDragon = window.selectDragon;
  const _fetchedLookup = new Set();
  window.selectDragon = function(id) {
    _origSelectDragon(id);
    const d = BY_ID[id];
    if (d && (!d.sources || !d.sources.length) && !_fetchedLookup.has(id)) {
      _fetchedLookup.add(id);
      const padId = String(id).padStart(3, '0');
      fetch('/api/portal/lookup/' + padId, { credentials: 'include' })
        .then(r => r.ok ? r.json() : null)
        .then(lk => {
          if (!lk || !lk.ok) return;
          d.breeding = d.breeding || { signatures: [], freeRuleText: '', freeElements: [], suggested: [], raw: '' };
          d.breeding.signatures = (lk.signature_recipes || []).map(r => ({
            parentA: parseInt(String(r.p1_id || '').replace(/[^\\d]/g, ''), 10),
            parentAName: r.p1_name || '',
            parentB: parseInt(String(r.p2_id || '').replace(/[^\\d]/g, ''), 10),
            parentBName: r.p2_name || '',
            rate: r.pct != null ? Number(r.pct) : null,
          })).filter(s => s.parentA && s.parentB);
          d.sources = [...(lk.obtain_lines || []), ...(lk.drop_sources || [])]
            .map(s => String(s).replace(/\`|\\*\\*/g, '').trim()).filter(Boolean);
          if (selectedId === id) _origSelectDragon(id);
        }).catch(() => {});
    }
  };

  window.fetchCampaignMap = async function(mapId) {
    try {
      const r = await fetch('/api/portal/me/campaign?map_id=' + encodeURIComponent(mapId), { credentials: 'include' });
      if (!r.ok) return null;
      return await r.json();
    } catch (e) {
      return null;
    }
  };
  window.liveSyncPortal = liveSyncPortal;
  window.savePortalSquads = async function(teams, opts) {
    if (!Array.isArray(teams) || !teams.length) {
      return { ok: false, error: 'Không có đội hình để lưu.' };
    }
    if (!window.__PORTAL_CSRF__ || !window.__PORTAL_INSTANCES__) {
      await liveSyncPortal(false);
    }
    if (!window.__PORTAL_CSRF__) {
      return { ok: false, error: 'Chưa đăng nhập Portal (thiếu CSRF token).' };
    }
    const mode = (opts && opts.mode === 'campaign') ? 'campaign' : 'arena';
    const endpoint = '/api/portal/me/' + mode + '/squads';
    const modeLabel = mode === 'campaign' ? 'Campaign' : 'Arena';

    const instMap = window.__PORTAL_INSTANCES__ || {};
    const usedUids = new Set();
    const pickUid = (dragon) => {
      const list = instMap[dragon?.id] || [];
      const found = list.find(x => !usedUids.has(x.dragon_uid));
      if (!found) return null;
      usedUids.add(found.dragon_uid);
      return found.dragon_uid;
    };

    const squads = { '1': {}, '2': {}, '3': {} };
    const targetIdx = String((opts && opts.squadIndex) || '1');

    if (teams.length === 1) {
      const trio = teams[0] || [];
      if (trio.length !== 3) return { ok: false, error: 'Đội hình phải đủ 3 rồng.' };
      const slotMap = {};
      for (let si = 0; si < 3; si++) {
        const d = trio[si];
        const uid = pickUid(d);
        if (!uid) return { ok: false, error: 'Bạn chưa sở hữu đủ ' + (d ? d.code + ' ' + d.name : 'rồng') + ' (hoặc trùng cá thể).' };
        slotMap[String(si + 1)] = uid;
      }
      if (mode === 'campaign') {
        squads['1'] = slotMap;
      } else {
        window.__PORTAL_SQUADS_CACHE__ = window.__PORTAL_SQUADS_CACHE__ || {};
        let existing = window.__PORTAL_SQUADS_CACHE__[mode] || null;
        if (!existing) {
          try {
            const rGet = await fetch(endpoint, { credentials: 'include' });
            if (rGet.ok) {
              const g = await rGet.json();
              if (g && g.squads) existing = g.squads;
            }
          } catch (e) {}
        }
        if (existing && typeof existing === 'object') {
          ['1', '2', '3'].forEach(k => {
            if (existing[k] && k !== targetIdx) squads[k] = Object.assign({}, existing[k]);
          });
        } else if (window.__PORTAL_TEAM_SLOTS__ && targetIdx !== '1') {
          squads['1'] = Object.assign({}, window.__PORTAL_TEAM_SLOTS__);
        }
        squads[targetIdx] = slotMap;
      }
    } else {
      for (let ti = 0; ti < Math.min(3, teams.length); ti++) {
        const trio = teams[ti] || [];
        if (trio.length !== 3) return { ok: false, error: 'Đội #' + (ti + 1) + ' chưa đủ 3 rồng.' };
        const slotMap = {};
        for (let si = 0; si < 3; si++) {
          const d = trio[si];
          const uid = pickUid(d);
          if (!uid) return { ok: false, error: 'Đội #' + (ti + 1) + ': thiếu cá thể sở hữu cho ' + (d ? d.code + ' ' + d.name : 'slot #' + (si + 1)) + '.' };
          slotMap[String(si + 1)] = uid;
        }
        squads[String(ti + 1)] = slotMap;
      }
    }

    const postSave = async () => fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'accept': '*/*',
        'content-type': 'application/json',
        'x-csrf-token': window.__PORTAL_CSRF__,
      },
      body: JSON.stringify({ action: 'save', squads }),
    });

    let resp = await postSave();
    if (resp.status === 403) {
      await liveSyncPortal(false);
      resp = await postSave();
    }
    let data = null;
    try { data = await resp.json(); } catch (e) {}
    if (!resp.ok || (data && data.ok === false)) {
      if (data && data.code === 'NEED_CAPTCHA') {
        return {
          ok: false,
          needCaptcha: true,
          captcha: data.captcha || null,
          error: data.error || data.message || 'Cần xác minh CAPTCHA!',
        };
      }
      return { ok: false, error: (data && (data.error || data.message)) || ('HTTP ' + resp.status) };
    }
    window.__PORTAL_SQUADS_CACHE__ = window.__PORTAL_SQUADS_CACHE__ || {};
    window.__PORTAL_SQUADS_CACHE__[mode] = squads;
    return {
      ok: true,
      message: teams.length === 1
        ? 'Đã lưu vào Đội ' + targetIdx + ' (' + modeLabel + ')!'
        : 'Đã lưu cả ' + teams.length + ' đội hình (' + modeLabel + ')!',
      data,
    };
  };
  window.saveArenaSquadsToPortal = (teams, opts) => window.savePortalSquads(teams, Object.assign({}, opts, { mode: 'arena' }));
  window.saveExactSquadsToPortal = async function(mode, squadsObj) {
    const m = mode === 'campaign' ? 'campaign' : 'arena';
    if (!window.__PORTAL_CSRF__) await ensurePortalCsrf(false);
    if (!window.__PORTAL_CSRF__) await liveSyncPortal(false);
    if (!window.__PORTAL_CSRF__) return { ok: false, error: 'Chưa đăng nhập Portal (thiếu CSRF token).' };
    const endpoint = '/api/portal/me/' + m + '/squads';
    const send = async () => fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', 'x-csrf-token': window.__PORTAL_CSRF__ },
      body: JSON.stringify({ action: 'save', squads: squadsObj }),
    });
    try {
      let res = await send();
      if (res.status === 403) { await ensurePortalCsrf(true); res = await send(); }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        return { ok: false, error: data.detail || data.message || data.error || ('HTTP ' + res.status) };
      }
      window.__PORTAL_SQUADS_CACHE__ = window.__PORTAL_SQUADS_CACHE__ || {};
      window.__PORTAL_SQUADS_CACHE__[m] = squadsObj;
      await liveSyncPortal(false);
      return { ok: true, message: data.message || ('Đã lưu đội hình ' + (m === 'arena' ? 'Arena' : 'Campaign') + ' lên Portal!'), data };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  };
  window.breedViaPortal = async function(parent1Id, parent2Id, opts) {
    const idA = parseInt(parent1Id, 10);
    const idB = parseInt(parent2Id, 10);
    if (!idA || !idB) return { ok: false, error: 'Thiếu ID bố/mẹ.' };
    if (!window.__PORTAL_CSRF__ || !window.__PORTAL_INSTANCES__) {
      await liveSyncPortal(false);
    }
    if (!window.__PORTAL_CSRF__) {
      return { ok: false, error: 'Chưa đăng nhập Portal (thiếu CSRF token).' };
    }
    const instMap = window.__PORTAL_INSTANCES__ || {};
    const busyUids = new Set();
    (window.__PORTAL_BREED_META__?.breeding_state?.breeding_slots || []).forEach(sl => {
      if (sl?.parent1_uid) busyUids.add(sl.parent1_uid);
      if (sl?.parent2_uid) busyUids.add(sl.parent2_uid);
    });
    const df = window.__PORTAL_DRAGONS_FULL__;
    if (df?.active_training?.dragon_uid) busyUids.add(df.active_training.dragon_uid);
    (df?.dragons || []).forEach(d => {
      if (!d?.dragon_uid) return;
      const st = String(d.status || 'IDLE').toUpperCase();
      if ((st !== 'IDLE' && st !== 'STORAGE') || d.is_breeding || d.on_expedition || d.in_expedition || d.is_expedition || d.expedition_id) {
        busyUids.add(d.dragon_uid);
      }
    });

    const usedUids = new Set();
    const pickBreedUid = (speciesId) => {
      const list = (instMap[speciesId] || []).slice().sort((a, b) => {
        const aFree = !busyUids.has(a.dragon_uid) ? 1 : 0;
        const bFree = !busyUids.has(b.dragon_uid) ? 1 : 0;
        const aReady = (a.level || 1) >= 4 ? 1 : 0;
        const bReady = (b.level || 1) >= 4 ? 1 : 0;
        return (bFree - aFree) || (bReady - aReady) || ((b.level || 1) - (a.level || 1)) || ((b.cp || 0) - (a.cp || 0));
      });
      const freeReady = list.find(x => !usedUids.has(x.dragon_uid) && !busyUids.has(x.dragon_uid) && (x.level || 1) >= 4);
      const freeLow = list.find(x => !usedUids.has(x.dragon_uid) && !busyUids.has(x.dragon_uid));
      const any = freeReady || freeLow || list.find(x => !usedUids.has(x.dragon_uid));
      if (!any) return { uid: null, level: 0, missing: true, allBusy: false };
      usedUids.add(any.dragon_uid);
      return { uid: any.dragon_uid, level: any.level || 1, missing: false, allBusy: busyUids.has(any.dragon_uid) };
    };

    const p1 = pickBreedUid(idA);
    if (p1.missing) return { ok: false, error: 'Bạn chưa sở hữu ' + (BY_ID[idA]?.code || '#' + idA) + ' ' + (BY_ID[idA]?.name || '') + '.' };
    if (p1.allBusy) return { ok: false, error: (BY_ID[idA]?.name || '#' + idA) + ' hiện tất cả cá thể đều đang bận (lai/thám hiểm/luyện skill).' };
    const p2 = pickBreedUid(idB);
    if (p2.missing) return { ok: false, error: 'Thiếu cá thể thứ 2 cho ' + (BY_ID[idB]?.code || '#' + idB) + ' ' + (BY_ID[idB]?.name || '') + '.' };
    if (p2.allBusy) return { ok: false, error: (BY_ID[idB]?.name || '#' + idB) + ' hiện tất cả cá thể đều đang bận (lai/thám hiểm/luyện skill).' };
    if (p1.level < 4) return { ok: false, error: (BY_ID[idA]?.name || '#' + idA) + ' mới Lv.' + p1.level + ' (cần Lv.4+ để lai).' };
    if (p2.level < 4) return { ok: false, error: (BY_ID[idB]?.name || '#' + idB) + ' mới Lv.' + p2.level + ' (cần Lv.4+ để lai).' };

    const useStone = !!(opts && opts.useBreedStone);
    const postBreed = async () => fetch('/api/portal/me/breed', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'accept': '*/*',
        'content-type': 'application/json',
        'x-csrf-token': window.__PORTAL_CSRF__,
      },
      body: JSON.stringify({
        parent1_uid: p1.uid,
        parent2_uid: p2.uid,
        use_breed_stone: useStone,
      }),
    });

    let resp = await postBreed();
    if (resp.status === 403) {
      await liveSyncPortal(false);
      resp = await postBreed();
    }
    let data = null;
    try { data = await resp.json(); } catch (e) {}
    if (!resp.ok || (data && data.ok === false)) {
      if (data && data.code === 'NEED_CAPTCHA') {
        return {
          ok: false,
          needCaptcha: true,
          captcha: data.captcha || null,
          error: data.error || data.message || 'Cần xác minh CAPTCHA!',
        };
      }
      return { ok: false, error: (data && (data.error || data.message)) || ('HTTP ' + resp.status) };
    }
    await liveSyncPortal(false);
    return {
      ok: true,
      message: (data && (data.message || data.result_text)) || 'Đã gửi lệnh lai tạo lên Portal!',
      data,
    };
  };

  async function postPortalEmptyAction(url, fallbackMsg, skipSync) {
    if (!window.__PORTAL_CSRF__) await ensurePortalCsrf(false);
    if (!window.__PORTAL_CSRF__) await liveSyncPortal(false);
    if (!window.__PORTAL_CSRF__) return { ok: false, error: 'Chưa đăng nhập Portal (thiếu CSRF token).' };
    const doPost = () => fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'accept': '*/*',
        'x-csrf-token': window.__PORTAL_CSRF__,
      },
      body: null,
    });
    let resp = await doPost();
    if (resp.status === 403) {
      await ensurePortalCsrf(true);
      resp = await doPost();
    }
    let data = null;
    try { data = await resp.json(); } catch (e) {}
    if (!resp.ok || (data && data.ok === false)) {
      if (data && data.code === 'NEED_CAPTCHA') {
        return {
          ok: false,
          needCaptcha: true,
          captcha: data.captcha || null,
          error: data.error || data.message || 'Cần xác minh CAPTCHA!',
        };
      }
      return { ok: false, error: (data && (data.error || data.message)) || ('HTTP ' + resp.status) };
    }
    if (!skipSync) await liveSyncPortal(false);
    const dragonName = data?.dragon?.name_vi || data?.hatched?.name_vi || data?.dragon_name || '';
    return {
      ok: true,
      message: (data && (data.message || data.result_text)) || (dragonName ? fallbackMsg + ' (' + dragonName + ')' : fallbackMsg),
      data,
    };
  }

  window.claimBreedingSlot = (slotId) => postPortalEmptyAction('/api/portal/me/breeding/' + encodeURIComponent(slotId) + '/claim', 'Đã chuyển trứng vào Lò Ấp!');
  window.hatchEggSlot = (slotId) => postPortalEmptyAction('/api/portal/me/hatchery/' + encodeURIComponent(slotId) + '/hatch', 'Đã nở trứng thành công!');
  window.harvestFarm = async () => {
    const res = await postPortalEmptyAction('/api/portal/me/farm/harvest', 'Đã thu hoạch vườn cây!');
    if (res && res.needCaptcha && typeof window.handleFarmCaptchaRequired === 'function') {
      window.handleFarmCaptchaRequired(res, false);
    }
    return res;
  };
  window.collectIslandGold = async () => {
    const res = await postPortalEmptyAction('/api/portal/me/island/collect_gold', 'Đã thu vàng trên đảo!');
    if (res && res.needCaptcha && typeof window.handleFarmCaptchaRequired === 'function') {
      window.handleFarmCaptchaRequired(res, false);
    }
    return res;
  };
  window.recallSingleDragon = (uid) => postPortalEmptyAction('/api/portal/me/dragons/' + encodeURIComponent(uid) + '/recall', 'Đã phân rã rồng!');
  window.empowerDragon = (uid) => postPortalEmptyAction('/api/portal/me/dragons/' + encodeURIComponent(uid) + '/empower', 'Đã nâng sao rồng thành công!');
  window.summonDragonFromOrbs = async function(speciesId) {
    const sid = String(speciesId || '').trim().padStart(3, '0');
    if (!sid || sid === '000') return { ok: false, error: 'Thiếu species_id.' };
    if (!window.__PORTAL_CSRF__) await ensurePortalCsrf(false);
    if (!window.__PORTAL_CSRF__) await liveSyncPortal(false);
    if (!window.__PORTAL_CSRF__) return { ok: false, error: 'Chưa đăng nhập Portal (thiếu CSRF token).' };
    const send = async () => fetch('/api/portal/me/dragons/summon', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'accept': '*/*',
        'content-type': 'application/json',
        'x-csrf-token': window.__PORTAL_CSRF__,
      },
      body: JSON.stringify({ species_id: sid }),
    });
    try {
      let res = await send();
      if (res.status === 403) { await ensurePortalCsrf(true); res = await send(); }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        return { ok: false, error: data.detail || data.message || data.error || ('HTTP ' + res.status) };
      }
      await liveSyncPortal(false);
      return { ok: true, message: data.message || ('🔮 Triệu hồi thành công #' + sid + '!'), data };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  };
  window.setDragonHabitat = async function(dragonUid, habitatId, skipSync) {
    if (!dragonUid) return { ok: false, error: 'Thiếu dragon_uid.' };
    if (!window.__PORTAL_CSRF__) await ensurePortalCsrf(false);
    if (!window.__PORTAL_CSRF__) await liveSyncPortal(false);
    if (!window.__PORTAL_CSRF__) return { ok: false, error: 'Chưa đăng nhập Portal (thiếu CSRF token).' };
    const payload = { habitat_id: (habitatId == null || habitatId === '') ? null : Number(habitatId) };
    const send = async () => fetch('/api/portal/me/dragons/' + encodeURIComponent(dragonUid) + '/habitat', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'accept': '*/*',
        'content-type': 'application/json',
        'x-csrf-token': window.__PORTAL_CSRF__,
      },
      body: JSON.stringify(payload),
    });
    try {
      let res = await send();
      if (res.status === 403) { await ensurePortalCsrf(true); res = await send(); }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        return { ok: false, error: data.detail || data.message || data.error || ('HTTP ' + res.status) };
      }
      if (!skipSync) await liveSyncPortal(false);
      return { ok: true, message: data.message || (payload.habitat_id == null ? 'Đã cất rồng về kho!' : 'Đã đưa rồng lên đảo!'), data };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  };
  window.applyIslandOptimizePlan = async function(steps, onProgress) {
    if (!Array.isArray(steps) || !steps.length) return { ok: true, done: 0, errors: [] };
    let done = 0;
    const errors = [];
    for (let i = 0; i < steps.length; i++) {
      const st = steps[i];
      if (typeof onProgress === 'function') onProgress(i + 1, steps.length, st);
      const res = await window.setDragonHabitat(st.dragon_uid, st.habitat_id, true);
      if (res && res.ok) done++;
      else errors.push((st.label || st.dragon_uid) + ': ' + (res?.error || 'Lỗi'));
      if (i < steps.length - 1) await sleepMs(350);
    }
    await liveSyncPortal(false);
    return { ok: errors.length === 0, done, errors };
  };
  window.__PORTAL_INSPECT_CACHE__ = window.__PORTAL_INSPECT_CACHE__ || {};
  window.inspectDragon = async function(dragonUid, forceRefresh) {
    if (!dragonUid) return { ok: false, error: 'Thiếu dragon_uid.' };
    const cached = window.__PORTAL_INSPECT_CACHE__[dragonUid];
    if (!forceRefresh && cached && (Date.now() - cached.syncedAt) < 60000) {
      return { ok: true, data: cached.data, cached: true };
    }
    try {
      const res = await fetch('/api/portal/me/dragons/' + encodeURIComponent(dragonUid) + '/inspect', { credentials: 'include' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false || !data.dragon) {
        return { ok: false, error: data.detail || data.message || data.error || ('HTTP ' + res.status) };
      }
      window.__PORTAL_INSPECT_CACHE__[dragonUid] = { syncedAt: Date.now(), data };
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  };
  window.temperDragon = async function(dragonUid, statKey, steps) {
    if (!dragonUid || !statKey) return { ok: false, error: 'Thiếu thông tin rèn Huyết Mạch.' };
    if (!window.__PORTAL_CSRF__) await ensurePortalCsrf(false);
    if (!window.__PORTAL_CSRF__) await liveSyncPortal(false);
    if (!window.__PORTAL_CSRF__) return { ok: false, error: 'Chưa đăng nhập Portal (thiếu CSRF token).' };
    const stSteps = Math.max(1, parseInt(steps, 10) || 1);
    const send = async () => fetch('/api/portal/me/dragons/' + encodeURIComponent(dragonUid) + '/temper', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'accept': '*/*',
        'content-type': 'application/json',
        'x-csrf-token': window.__PORTAL_CSRF__,
      },
      body: JSON.stringify({ stat_key: String(statKey), steps: stSteps }),
    });
    try {
      let res = await send();
      if (res.status === 403) { await ensurePortalCsrf(true); res = await send(); }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        return { ok: false, error: data.detail || data.message || data.error || ('HTTP ' + res.status) };
      }
      if (window.__PORTAL_INSPECT_CACHE__) delete window.__PORTAL_INSPECT_CACHE__[dragonUid];
      await liveSyncPortal(false);
      return { ok: true, message: data.message || ('🔥 Đã rèn Huyết Mạch +' + stSteps + ' bậc!'), data };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  };
  window.equipDragonPerk = async function(dragonUid, perkType) {
    if (!dragonUid || !perkType) return { ok: false, error: 'Thiếu thông tin khảm/nâng Ngọc.' };
    if (!window.__PORTAL_CSRF__) await ensurePortalCsrf(false);
    if (!window.__PORTAL_CSRF__) await liveSyncPortal(false);
    if (!window.__PORTAL_CSRF__) return { ok: false, error: 'Chưa đăng nhập Portal (thiếu CSRF token).' };
    const send = async () => fetch('/api/portal/me/dragons/' + encodeURIComponent(dragonUid) + '/perk/equip', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'accept': '*/*',
        'content-type': 'application/json',
        'x-csrf-token': window.__PORTAL_CSRF__,
      },
      body: JSON.stringify({ perk_type: String(perkType) }),
    });
    try {
      let res = await send();
      if (res.status === 403) { await ensurePortalCsrf(true); res = await send(); }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        return { ok: false, error: data.detail || data.message || data.error || ('HTTP ' + res.status) };
      }
      if (window.__PORTAL_INSPECT_CACHE__) delete window.__PORTAL_INSPECT_CACHE__[dragonUid];
      await liveSyncPortal(false);
      return { ok: true, message: data.message || '💎 Đã khảm/nâng Ngọc thành công!', data };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  };
  window.unequipDragonPerk = async function(dragonUid, slotIndex) {
    if (!dragonUid || slotIndex == null) return { ok: false, error: 'Thiếu thông tin tháo Ngọc.' };
    if (!window.__PORTAL_CSRF__) await ensurePortalCsrf(false);
    if (!window.__PORTAL_CSRF__) await liveSyncPortal(false);
    if (!window.__PORTAL_CSRF__) return { ok: false, error: 'Chưa đăng nhập Portal (thiếu CSRF token).' };
    const send = async () => fetch('/api/portal/me/dragons/' + encodeURIComponent(dragonUid) + '/perk/unequip', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'accept': '*/*',
        'content-type': 'application/json',
        'x-csrf-token': window.__PORTAL_CSRF__,
      },
      body: JSON.stringify({ slot_index: Number(slotIndex) }),
    });
    try {
      let res = await send();
      if (res.status === 403) { await ensurePortalCsrf(true); res = await send(); }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        return { ok: false, error: data.detail || data.message || data.error || ('HTTP ' + res.status) };
      }
      if (window.__PORTAL_INSPECT_CACHE__) delete window.__PORTAL_INSPECT_CACHE__[dragonUid];
      await liveSyncPortal(false);
      return { ok: true, message: data.message || '🔓 Đã tháo Ngọc thành công!', data };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  };
  window.ascendDragonRank = async function(dragonUid) {
    if (!dragonUid) return { ok: false, error: 'Thiếu dragon_uid.' };
    const res = await postPortalEmptyAction('/api/portal/me/dragons/' + encodeURIComponent(dragonUid) + '/rank/ascend', '⚡ Thăng hạng Rank thành công!', true);
    if (res && res.ok) {
      if (window.__PORTAL_INSPECT_CACHE__) delete window.__PORTAL_INSPECT_CACHE__[dragonUid];
      await liveSyncPortal(false);
    }
    return res;
  };
  window.claimTrainingSkill = async function() {
    const res = await postPortalEmptyAction('/api/portal/me/training/claim', '🎓 Hoàn tất rèn kỹ năng!', true);
    if (res && res.ok) {
      if (window.__PORTAL_INSPECT_CACHE__ && res.data?.dragon_uid) delete window.__PORTAL_INSPECT_CACHE__[res.data.dragon_uid];
      await liveSyncPortal(false);
    }
    return res;
  };
  window.trainDragonSkill = async function(dragonUid, slotIndex) {
    if (!dragonUid || slotIndex == null) return { ok: false, error: 'Thiếu thông tin luyện skill.' };
    if (!window.__PORTAL_CSRF__) await ensurePortalCsrf(false);
    if (!window.__PORTAL_CSRF__) await liveSyncPortal(false);
    if (!window.__PORTAL_CSRF__) return { ok: false, error: 'Chưa đăng nhập Portal (thiếu CSRF token).' };
    const send = async () => fetch('/api/portal/me/dragons/' + encodeURIComponent(dragonUid) + '/skill/train', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', 'x-csrf-token': window.__PORTAL_CSRF__ },
      body: JSON.stringify({ slot_index: Number(slotIndex) }),
    });
    try {
      let res = await send();
      if (res.status === 403) { await ensurePortalCsrf(true); res = await send(); }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        return { ok: false, error: data.detail || data.message || data.error || ('HTTP ' + res.status) };
      }
      if (window.__PORTAL_INSPECT_CACHE__) delete window.__PORTAL_INSPECT_CACHE__[dragonUid];
      await liveSyncPortal(false);
      return { ok: true, message: data.message || '🏋️ Đã bắt đầu rèn kỹ năng!', data };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  };
  window.feedDragon = async function(dragonUid, levels) {
    if (!dragonUid) return { ok: false, error: 'Thiếu dragon_uid.' };
    if (!window.__PORTAL_CSRF__) await ensurePortalCsrf(false);
    if (!window.__PORTAL_CSRF__) await liveSyncPortal(false);
    if (!window.__PORTAL_CSRF__) return { ok: false, error: 'Chưa đăng nhập Portal (thiếu CSRF token).' };
    const lvCount = Math.max(1, parseInt(levels, 10) || 1);
    const send = async () => fetch('/api/portal/me/dragons/' + encodeURIComponent(dragonUid) + '/feed', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', 'x-csrf-token': window.__PORTAL_CSRF__ },
      body: JSON.stringify({ levels: lvCount }),
    });
    try {
      let res = await send();
      if (res.status === 403) { await ensurePortalCsrf(true); res = await send(); }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        return { ok: false, error: data.detail || data.message || data.error || ('HTTP ' + res.status) };
      }
      await liveSyncPortal(false);
      return { ok: true, message: data.message || ('Đã cho ăn +' + lvCount + ' Lv!'), data };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  };
  window.refreshResonance = async function() {
    try {
      window.__PORTAL_RESONANCE_ERR__ = '';
      const [rsRes, dfRes] = await Promise.all([
        fetch('/api/portal/me/resonance', { credentials: 'include' }),
        fetch('/api/portal/me/dragons_full', { credentials: 'include' }).catch(() => null),
      ]);
      if (dfRes && dfRes.ok) {
        const dfData = await dfRes.json().catch(() => null);
        if (dfData && (Array.isArray(dfData.dragons) || dfData.ok)) {
          window.__PORTAL_DRAGONS_FULL__ = Object.assign({ syncedAt: Date.now() }, dfData);
        }
      }
      if (rsRes.ok) {
        const rsData = await rsRes.json().catch(() => null);
        if (rsData && rsData.ok && rsData.resonance) {
          window.__PORTAL_RESONANCE__ = Object.assign({ syncedAt: Date.now() }, rsData.resonance);
        } else {
          window.__PORTAL_RESONANCE_ERR__ = (rsData && (rsData.detail || rsData.message || rsData.error)) || 'Dữ liệu Đài Cộng Hưởng không hợp lệ';
        }
      } else {
        window.__PORTAL_RESONANCE_ERR__ = 'HTTP ' + rsRes.status + ' khi tải Đài Cộng Hưởng';
      }
    } catch (e) {
      window.__PORTAL_RESONANCE_ERR__ = e?.message || String(e);
    }
    const runResRender = () => {
      if (typeof window.renderPortalPlayerBar === 'function') window.renderPortalPlayerBar();
      const activeTab = (typeof getCurrentActiveTab === 'function') ? getCurrentActiveTab() : '';
      const d = window.__DR_UI_DIRTY__ = window.__DR_UI_DIRTY__ || {};
      const resEl = document.getElementById('storage-sub-resonance');
      const listEl = document.getElementById('storage-sub-list');
      if (activeTab === 'storage' && resEl && resEl.style.display !== 'none') {
        delete d['storage:resonance'];
        if (typeof window.renderResonanceTab === 'function') window.renderResonanceTab();
      } else {
        d['storage:resonance'] = true;
      }
      if (activeTab === 'storage' && listEl && listEl.style.display !== 'none') {
        delete d['storage:list'];
        if (typeof window.renderStorageTab === 'function') window.renderStorageTab();
      } else {
        d['storage:list'] = true;
      }
    };
    if (typeof window.withPreservedUi === 'function') window.withPreservedUi(runResRender);
    else runResRender();
  };
  window.assignResonanceSlot = async function(slotIndex, dragonUid) {
    if (slotIndex == null || !dragonUid) return { ok: false, error: 'Thiếu thông tin ô hoặc rồng cộng hưởng.' };
    if (!window.__PORTAL_CSRF__) await ensurePortalCsrf(false);
    if (!window.__PORTAL_CSRF__) await liveSyncPortal(false);
    if (!window.__PORTAL_CSRF__) return { ok: false, error: 'Chưa đăng nhập Portal (thiếu CSRF token).' };
    const send = async () => fetch('/api/portal/me/resonance/assign', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', 'x-csrf-token': window.__PORTAL_CSRF__ },
      body: JSON.stringify({ slot_index: Number(slotIndex), dragon_uid: String(dragonUid) }),
    });
    try {
      let res = await send();
      if (res.status === 403) { await ensurePortalCsrf(true); res = await send(); }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        return { ok: false, error: data.detail || data.message || data.error || ('HTTP ' + res.status) };
      }
      await window.refreshResonance();
      return { ok: true, message: data.message || ('✨ Đã đặt rồng vào Ô #' + slotIndex + '!'), data };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  };
  window.swapDragonSkill = async function(dragonUid, slotIndex, newSkillId, skipSync) {
    if (!dragonUid || slotIndex == null || !newSkillId) return { ok: false, error: 'Thiếu thông tin đổi skill.' };
    if (!window.__PORTAL_CSRF__) await ensurePortalCsrf(false);
    if (!window.__PORTAL_CSRF__) await liveSyncPortal(false);
    if (!window.__PORTAL_CSRF__) return { ok: false, error: 'Chưa đăng nhập Portal (thiếu CSRF token).' };
    const send = async () => fetch('/api/portal/me/dragons/' + encodeURIComponent(dragonUid) + '/skill/swap', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', 'x-csrf-token': window.__PORTAL_CSRF__ },
      body: JSON.stringify({ slot_index: Number(slotIndex), new_skill_id: String(newSkillId) }),
    });
    try {
      let res = await send();
      if (res.status === 403) { await ensurePortalCsrf(true); res = await send(); }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        return { ok: false, error: data.detail || data.message || data.error || ('HTTP ' + res.status) };
      }
      if (!skipSync) await liveSyncPortal(false);
      return { ok: true, message: data.message || 'Đã đổi skill thành công!', data };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  };
  window.applyRecommendedSkills = async function(dragonUid, swaps) {
    if (!dragonUid || !Array.isArray(swaps) || !swaps.length) return { ok: false, error: 'Không có skill cần đổi.' };
    let done = 0;
    for (let i = 0; i < swaps.length; i++) {
      const sw = swaps[i];
      const res = await window.swapDragonSkill(dragonUid, sw.slot_index, sw.new_skill_id, true);
      if (!res.ok) {
        if (done > 0) await liveSyncPortal(false);
        return { ok: false, error: res.error + ' (đã đổi ' + done + '/' + swaps.length + ')' };
      }
      done++;
      if (i < swaps.length - 1) await sleepMs(450);
    }
    await liveSyncPortal(false);
    return { ok: true, message: 'Đã đổi xong ' + done + ' skill!' };
  };
  window.plantFarm = async function(cropType, slotIndex, garden) {
    if (!window.__PORTAL_CSRF__) await ensurePortalCsrf(false);
    if (!window.__PORTAL_CSRF__) await liveSyncPortal(false);
    if (!window.__PORTAL_CSRF__) return { ok: false, error: 'Chưa đăng nhập Portal (thiếu CSRF token).' };
    if (garden === 'all' && (slotIndex == null || slotIndex === '')) {
      const wd = window.__PORTAL_WORLD__ || {};
      const farms = Array.isArray(wd.farms) ? wd.farms : [];
      const targets = ['normal'];
      if (wd.vip_farm && wd.vip_farm.unlocked) targets.push('vip');
      const msgs = [];
      for (const g of targets) {
        if (farms.length && !farms.some(f => f.state === 'EMPTY' && (f.garden || 'normal') === g)) continue;
        const r = await window.plantFarm(cropType, null, g);
        if (!r.ok) return r;
        if (r.message) msgs.push(r.message);
      }
      if (!msgs.length) return { ok: false, error: 'Không có ô đất trống nào để gieo.' };
      return { ok: true, message: msgs.join(' • ') };
    }
    const bodyObj = {
      crop_type: String(cropType || 'berry_15m'),
      slot_index: (slotIndex == null || slotIndex === '') ? null : Number(slotIndex),
      garden: garden === 'vip' ? 'vip' : 'normal',
    };
    const send = async () => fetch('/api/portal/me/farm/plant', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', 'x-csrf-token': window.__PORTAL_CSRF__ },
      body: JSON.stringify(bodyObj),
    });
    try {
      let res = await send();
      if (res.status === 403) { await ensurePortalCsrf(true); res = await send(); }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        if (data && data.code === 'NEED_CAPTCHA') {
          const out = { ok: false, needCaptcha: true, captcha: data.captcha || null, error: data.error || data.message || 'Cần xác minh CAPTCHA!' };
          if (typeof window.handleFarmCaptchaRequired === 'function') window.handleFarmCaptchaRequired(out, false);
          return out;
        }
        return { ok: false, error: data.detail || data.message || data.error || ('HTTP ' + res.status) };
      }
      await liveSyncPortal(false);
      return { ok: true, message: data.message || 'Đã gieo hạt thành công!', data };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  };

  window.handleFarmCaptchaRequired = (res, fromAuto) => {
    const wasAuto = !!fromAuto || !!farmAutoState.enabled;
    const wasIslandAuto = !!islandAutoState.enabled;
    if (farmAutoState.enabled) {
      farmAutoState.enabled = false;
      farmAutoState.cfg.enabled = false;
      saveFarmAutoCfg();
      if (farmAutoState.timerId) { clearTimeout(farmAutoState.timerId); farmAutoState.timerId = null; }
    }
    if (islandAutoState.enabled) {
      islandAutoState.enabled = false;
      islandAutoState.cfg.enabled = false;
      saveIslandAutoCfg();
      if (islandAutoState.timerId) { clearTimeout(islandAutoState.timerId); islandAutoState.timerId = null; }
      islandAutoState.nextAt = 0;
      islandAutoState.lastMsg = '🛡️ Cần xác minh CAPTCHA — đã tạm dừng Auto!';
    }
    window.__PORTAL_CAPTCHA__ = Object.assign({
      resumeAuto: wasAuto,
      resumeIslandAuto: wasIslandAuto,
      error: res?.error || 'Cần xác minh người thật để tiếp tục!',
    }, res?.captcha || {});
    farmAutoState.lastMsg = '🛡️ Cần xác minh CAPTCHA — đã tạm dừng Auto!';
    pushAutoLog('🛡️ Cần xác minh CAPTCHA — đã tạm dừng Auto!');
    if (typeof window.renderFarmTab === 'function') window.renderFarmTab();
    if (typeof window.renderIslandTab === 'function') window.renderIslandTab();
    if (typeof window.openCaptchaModal === 'function') window.openCaptchaModal();
    try {
      window.parent.postMessage({
        type: 'DR_CAPTCHA_NOTIFY',
        text: window.__PORTAL_CAPTCHA__?.instruction || window.__PORTAL_CAPTCHA__?.error || 'Auto đã tạm dừng — bấm để nhập CAPTCHA!',
      }, '*');
    } catch (e) {}
  };

  window.verifyHarvestCaptcha = async function(answer, resumeAuto) {
    const ans = String(answer || '').trim();
    if (!ans) return { ok: false, error: 'Vui lòng nhập mã xác minh trong ảnh.' };
    if (!window.__PORTAL_CSRF__) await ensurePortalCsrf(false);
    if (!window.__PORTAL_CSRF__) await liveSyncPortal(false);
    if (!window.__PORTAL_CSRF__) return { ok: false, error: 'Thiếu CSRF token.' };
    const send = async () => fetch('/api/portal/me/harvest_guard/verify', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', 'x-csrf-token': window.__PORTAL_CSRF__ },
      body: JSON.stringify({ answer: ans }),
    });
    try {
      let res = await send();
      if (res.status === 403) { await ensurePortalCsrf(true); res = await send(); }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        if (data && data.captcha) {
          window.__PORTAL_CAPTCHA__ = Object.assign({
            resumeAuto: !!resumeAuto,
            error: data.error || data.message || 'Mã chưa đúng, vui lòng thử lại!',
          }, data.captcha);
        }
        return { ok: false, error: data.error || data.message || ('HTTP ' + res.status), newCaptcha: !!data.captcha };
      }
      const prevCap = window.__PORTAL_CAPTCHA__ || {};
      window.__PORTAL_CAPTCHA__ = null;
      farmAutoState.lastMsg = '✅ Xác minh CAPTCHA thành công!';
      pushAutoLog('✅ Xác minh CAPTCHA thành công!');
      const hRes = await window.harvestFarm();
      if (hRes && hRes.ok) {
        farmAutoState.lastMsg = '🌾 ' + hRes.message;
        pushAutoLog('🌾 [Vườn Cây] ' + hRes.message);
      } else if (!hRes?.needCaptcha) {
        await liveSyncPortal(false);
      }
      if (resumeAuto && !window.__PORTAL_CAPTCHA__) {
        window.updateFarmAutoCfg({ enabled: true });
      }
      if (prevCap.resumeIslandAuto && !window.__PORTAL_CAPTCHA__) {
        window.updateIslandAutoCfg({ enabled: true });
      }
      if (!resumeAuto && !prevCap.resumeIslandAuto) {
        notifyAutoUi();
        if (typeof window.renderFarmTab === 'function') window.renderFarmTab();
        if (typeof window.renderIslandTab === 'function') window.renderIslandTab();
      }
      return { ok: true, message: data.message || 'Xác minh thành công!' };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  };

  // ================= AUTO HANG LAI & LO AP (PER-SLOT) =================
  const AUTO_CFG_KEY = 'dr_auto_breed_cfg_v3';
  const defaultBreedSlot = () => ({ autoClaim: false, autoBreed: false, queue: [{ p1Id: 1, p2Id: 2, useStone: false }] });
  const defaultHatchSlot = () => ({ autoHatch: false });
  const defaultRecallCfg = () => ({ enabled: false, maxRarity: 'R', keepShiny: true, keepOnIsland: true });
  const defaultSummonCfg = () => ({ enabled: false, mode: 'queue', allowJoker: false, reserveHatchSlots: 0, queue: [] });
  const defaultFarmCfg = () => ({ enabled: false, cropType: 'berry_15m', garden: 'all' });
  const loadAutoCfg = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(AUTO_CFG_KEY) || '{}');
      return {
        enabled: !!saved.enabled,
        minGold: Math.max(0, Number(saved.minGold) || 0),
        breedSlots: (saved.breedSlots && typeof saved.breedSlots === 'object') ? saved.breedSlots : {},
        hatchSlots: (saved.hatchSlots && typeof saved.hatchSlots === 'object') ? saved.hatchSlots : {},
        recall: Object.assign(defaultRecallCfg(), (saved.recall && typeof saved.recall === 'object') ? saved.recall : {}),
        summon: Object.assign(defaultSummonCfg(), (saved.summon && typeof saved.summon === 'object') ? saved.summon : {}),
        farm: Object.assign(defaultFarmCfg(), (saved.farm && typeof saved.farm === 'object') ? saved.farm : {}),
      };
    } catch (e) {
      return { enabled: false, minGold: 0, breedSlots: {}, hatchSlots: {}, recall: defaultRecallCfg(), summon: defaultSummonCfg(), farm: defaultFarmCfg() };
    }
  };
  const autoState = {
    enabled: false,
    busy: false,
    timerId: null,
    nextAt: 0,
    cfg: loadAutoCfg(),
    logs: [],
  };
  const getBreedSlotCfg = (idx) => {
    const raw = autoState.cfg.breedSlots[String(idx)] || {};
    const cfg = Object.assign(defaultBreedSlot(), raw);
    if (!Array.isArray(cfg.queue) || !cfg.queue.length) {
      cfg.queue = [{ p1Id: Number(raw.p1Id) || 1, p2Id: Number(raw.p2Id) || 2, useStone: !!raw.useStone }];
    }
    return cfg;
  };
  const getHatchSlotCfg = (idx) => Object.assign(defaultHatchSlot(), autoState.cfg.hatchSlots[String(idx)] || {});
  const saveAutoCfg = () => {
    try { localStorage.setItem(AUTO_CFG_KEY, JSON.stringify(autoState.cfg)); } catch (e) {}
  };
  const getActiveAutoModes = () => {
    const bSlots = autoState.cfg.breedSlots || {};
    const hSlots = autoState.cfg.hatchSlots || {};
    const bCnt = autoState.enabled ? Object.keys(bSlots).filter(k => bSlots[k] && (bSlots[k].autoClaim || bSlots[k].autoBreed)).length : 0;
    const hCnt = autoState.enabled ? Object.keys(hSlots).filter(k => hSlots[k] && hSlots[k].autoHatch).length : 0;
    const rc = autoState.cfg.recall || {};
    const recallOn = !!(autoState.enabled && rc.enabled);
    const sumOn = !!(autoState.enabled && autoState.cfg.summon && autoState.cfg.summon.enabled);
    const farmOn = !!farmAutoState.enabled;
    const islandOn = !!islandAutoState.enabled;
    const labels = [];
    if (bCnt > 0) labels.push('Lai(' + bCnt + ')');
    if (hCnt > 0) labels.push('Ấp(' + hCnt + ')');
    if (sumOn) labels.push('Triệu hồi');
    if (recallOn) labels.push('Phân rã');
    if (farmOn) labels.push('Vườn');
    if (islandOn) labels.push('Thu vàng');
    return {
      any: labels.length > 0,
      breedCount: bCnt,
      hatchCount: hCnt,
      recallOn,
      recallMax: rc.maxRarity || 'R',
      farmOn,
      farmCrop: farmAutoState.cfg?.cropType || 'berry_15m',
      islandOn,
      islandIntervalSec: Number(islandAutoState.cfg?.intervalSec || 180),
      needCaptcha: !!window.__PORTAL_CAPTCHA__,
      labels,
    };
  };
  const notifyAutoUi = () => {
    const modes = getActiveAutoModes();
    try { window.parent.postMessage({ type: 'DR_AUTO_STATUS', enabled: modes.any, modes }, '*'); } catch (e) {}
    const runNotify = () => {
      if (typeof window.onAutoBreedUpdate === 'function') window.onAutoBreedUpdate();
      if (typeof window.renderPortalPlayerBar === 'function') window.renderPortalPlayerBar();
      const activeTab = (typeof getCurrentActiveTab === 'function') ? getCurrentActiveTab() : '';
      const stListEl = document.getElementById('storage-sub-list');
      if (activeTab === 'storage' && stListEl && stListEl.style.display !== 'none') {
        if (typeof window.renderStorageTab === 'function') window.renderStorageTab();
      } else {
        window.__DR_UI_DIRTY__ = window.__DR_UI_DIRTY__ || {};
        window.__DR_UI_DIRTY__['storage:list'] = true;
      }
      if (document.getElementById('auto-log-modal')?.classList.contains('open') && typeof window.renderAutoLogModal === 'function') {
        window.renderAutoLogModal();
      }
    };
    if (typeof window.withPreservedUi === 'function') window.withPreservedUi(runNotify);
    else runNotify();
  };
  const pushAutoLog = (msg) => {
    const t = new Date().toLocaleTimeString('vi-VN', { hour12: false });
    autoState.logs.unshift('[' + t + '] ' + msg);
    if (autoState.logs.length > 60) autoState.logs.length = 60;
    notifyAutoUi();
  };
  window.clearAutoLogs = () => {
    autoState.logs = [];
    notifyAutoUi();
  };
  window.getActiveAutoModes = getActiveAutoModes;
  const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));

  function scheduleNextAutoTick(delayMs) {
    if (autoState.timerId) { clearTimeout(autoState.timerId); autoState.timerId = null; }
    if (!autoState.enabled) { autoState.nextAt = 0; return; }
    let ms = delayMs;
    if (ms == null) {
      const bm = window.__PORTAL_BREED_META__ || {};
      const bs = bm.breeding_state || {};
      const elapsed = bm.syncedAt ? Math.floor((Date.now() - bm.syncedAt) / 1000) : 0;
      const rems = [];
      (bs.hatchery_slots || []).forEach(s => {
        if (getHatchSlotCfg(s.slot_index || 1).autoHatch) {
          rems.push(s.ready ? 0 : Math.max(0, (s.remaining_sec || 0) - elapsed));
        }
      });
      (bs.breeding_slots || []).forEach(s => {
        if (getBreedSlotCfg(s.slot_index || 1).autoClaim) {
          rems.push(s.ready ? 0 : Math.max(0, (s.remaining_sec || 0) - elapsed));
        }
      });
      const posRems = rems.filter(r => r > 0);
      if (posRems.length) {
        const minSec = Math.min(...posRems);
        ms = Math.min(60000, Math.max(4000, (minSec + 2) * 1000));
      } else {
        ms = 20000;
      }
    }
    autoState.nextAt = Date.now() + ms;
    autoState.timerId = setTimeout(() => runAutoCycle(false), ms);
  }

  async function runAutoCycle(forceSync) {
    if (!autoState.enabled || autoState.busy) return;
    autoState.busy = true;
    notifyAutoUi();
    let backoffMs = null;
    try {
      const age = Date.now() - (window.__PORTAL_BREED_META__?.syncedAt || 0);
      if (forceSync || !window.__PORTAL_BREED_META__?.breeding_state || age >= 12000) {
        await liveSyncPortal(false);
      }

      const getMeta = () => {
        const bm = window.__PORTAL_BREED_META__ || {};
        const bs = bm.breeding_state || {};
        const p = window.__PORTAL_PLAYER__ || {};
        const elapsed = bm.syncedAt ? Math.floor((Date.now() - bm.syncedAt) / 1000) : 0;
        return { bm, bs, p, gold: Number(p.gold || 0), elapsed };
      };

      // 1. Auto Hatch (per hatchery slot)
      for (let guard = 0; guard < 6 && autoState.enabled; guard++) {
        const { bs, gold, elapsed } = getMeta();
        const readyHatch = (bs.hatchery_slots || []).find(s =>
          s.slot_id &&
          getHatchSlotCfg(s.slot_index || 1).autoHatch &&
          (s.ready || Math.max(0, (s.remaining_sec || 0) - elapsed) <= 0)
        );
        if (!readyHatch) break;
        const cost = Number(readyHatch.hatch_cost_gold || 0);
        if (gold < cost || (gold - cost) < autoState.cfg.minGold) {
          pushAutoLog('⏸️ [Ấp #' + readyHatch.slot_index + '] Không đủ Vàng giữ ngưỡng (' + gold.toLocaleString() + '/' + (cost + autoState.cfg.minGold).toLocaleString() + ').');
          backoffMs = 30000;
          break;
        }
        const res = await window.hatchEggSlot(readyHatch.slot_id);
        if (res.ok) {
          pushAutoLog('🐣 [Ấp #' + readyHatch.slot_index + '] ' + res.message);
          await sleepMs(1600);
        } else {
          pushAutoLog('⚠️ [Ấp #' + readyHatch.slot_index + '] ' + res.error);
          backoffMs = 30000;
          break;
        }
      }

      // 2. Auto Claim (per breeding slot -> Hatchery)
      for (let guard = 0; guard < 4 && autoState.enabled; guard++) {
        const { bs, elapsed } = getMeta();
        const hUsed = (bs.hatchery_slots || []).length;
        const hMax = bs.max_hatch_slots || 4;
        if (hUsed >= hMax) break;
        const readyClaim = (bs.breeding_slots || []).find(s =>
          s.slot_id &&
          getBreedSlotCfg(s.slot_index || 1).autoClaim &&
          (s.ready || Math.max(0, (s.remaining_sec || 0) - elapsed) <= 0)
        );
        if (!readyClaim) break;
        const res = await window.claimBreedingSlot(readyClaim.slot_id);
        if (res.ok) {
          pushAutoLog('🥚 [Ô #' + readyClaim.slot_index + '] ' + res.message);
          await sleepMs(1600);
        } else {
          pushAutoLog('⚠️ [Ô #' + readyClaim.slot_index + '] ' + res.error);
          backoffMs = 30000;
          break;
        }
      }

      // 2.5 Auto Summon (Ghép mảnh vào Lò Ấp còn trống)
      if (autoState.cfg.summon && autoState.cfg.summon.enabled && autoState.enabled) {
        const sRan = await runSummonPass(false);
        if (sRan === 'backoff') backoffMs = 30000;
      }

      // 3. Auto Breed (per empty breeding slot, iterating pair queue)
      const { bs: bsInit } = getMeta();
      const bMax = bsInit.max_breed_slots || 2;
      for (let slotIdx = 1; slotIdx <= bMax && autoState.enabled; slotIdx++) {
        const { bs, gold } = getMeta();
        const bSlots = bs.breeding_slots || [];
        if (bSlots.length >= bMax) break;
        const occupied = bSlots.some(s => Number(s.slot_index) === slotIdx);
        if (occupied) continue;

        const sc = getBreedSlotCfg(slotIdx);
        if (!sc.autoBreed) continue;
        if (gold <= autoState.cfg.minGold) {
          pushAutoLog('⏸️ [Ô #' + slotIdx + '] Vàng hiện tại (' + gold.toLocaleString() + ') ≤ ngưỡng giữ (' + autoState.cfg.minGold.toLocaleString() + ').');
          backoffMs = 30000;
          continue;
        }

        const queue = Array.isArray(sc.queue) ? sc.queue : [];
        let bred = false;
        for (let qi = 0; qi < queue.length && autoState.enabled; qi++) {
          const item = queue[qi];
          const p1 = Number(item && item.p1Id) || 0;
          const p2 = Number(item && item.p2Id) || 0;
          if (!p1 || !p2) continue;
          const res = await window.breedViaPortal(p1, p2, { useBreedStone: !!(item && item.useStone) });
          if (res.ok) {
            pushAutoLog('❤️ [Ô #' + slotIdx + '] Lai cặp #' + (qi + 1) + ' (#' + p1 + ' + #' + p2 + '): ' + res.message);
            bred = true;
            await sleepMs(1600);
            break;
          } else {
            pushAutoLog('⏭️ [Ô #' + slotIdx + '] Bỏ qua cặp #' + (qi + 1) + ' (#' + p1 + ' + #' + p2 + '): ' + res.error);
          }
        }
        if (!bred) backoffMs = 30000;
      }

      // 4. Auto Recall (Phân rã rồng dư Lv.1)
      if (autoState.cfg.recall && autoState.cfg.recall.enabled && autoState.enabled) {
        await runRecallPass(false);
      }
    } catch (err) {
      pushAutoLog('⚠️ Lỗi chu kỳ Auto: ' + (err?.message || err));
      backoffMs = 30000;
    } finally {
      autoState.busy = false;
      scheduleNextAutoTick(backoffMs);
      notifyAutoUi();
    }
  }

  const RECALL_RARITY_ORDER = ['C', 'R', 'VR', 'E', 'L', 'M', 'H'];
  const isDragonOnIsland = (d) => Boolean(d && (d.on_island || d.habitat_id != null || d.habitat_info != null));
  function findRecallCandidates(dragons, rc, trainingUid) {
    const maxIdx = Math.max(0, RECALL_RARITY_ORDER.indexOf(String(rc.maxRarity || 'R').toUpperCase()));
    const groups = {};
    (dragons || []).forEach(d => {
      if (!d || !d.dragon_uid) return;
      const sid = String(d.species_id || '').trim();
      if (!sid) return;
      if (!groups[sid]) groups[sid] = [];
      groups[sid].push(d);
    });
    const out = [];
    Object.values(groups).forEach(arr => {
      if (arr.length <= 1) return;
      // Sort descending so index 0 (the strongest/most valuable) is always preserved
      arr.sort((a, b) =>
        ((Number(b.level) || 1) - (Number(a.level) || 1)) ||
        ((Number(b.stars) || 0) - (Number(a.stars) || 0)) ||
        (Number(!!b.is_shiny) - Number(!!a.is_shiny)) ||
        (Number(isDragonOnIsland(b)) - Number(isDragonOnIsland(a))) ||
        (Number(!!b.trade_locked) - Number(!!a.trade_locked))
      );
      for (let i = 1; i < arr.length; i++) {
        const d = arr[i];
        if ((Number(d.level) || 1) !== 1) continue;
        if ((Number(d.stars) || 0) > 0) continue;
        const rIdx = RECALL_RARITY_ORDER.indexOf(String(d.rarity || '').toUpperCase());
        if (rIdx < 0 || rIdx > maxIdx) continue;
        if (rc.keepShiny && d.is_shiny) continue;
        if (rc.keepOnIsland && isDragonOnIsland(d)) continue;
        if (d.status && String(d.status).toUpperCase() !== 'IDLE') continue;
        if (trainingUid && d.dragon_uid === trainingUid) continue;
        if (d.in_team || d.is_breeding || d.busy || d.on_expedition || d.in_expedition || d.is_expedition || d.expedition_id || d.can_recall === false) continue;
        out.push(d);
      }
    });
    return out;
  }

  async function runRecallPass(manualTrigger) {
    const rc = Object.assign(defaultRecallCfg(), autoState.cfg.recall || {});
    let dragons = [];
    let trainingUid = '';
    try {
      const r = await fetch('/api/portal/me/dragons_full', { credentials: 'include' });
      if (!r.ok) {
        if (manualTrigger) pushAutoLog('⚠️ Không tải được kho rồng (HTTP ' + r.status + ').');
        return 0;
      }
      const j = await r.json();
      dragons = Array.isArray(j?.dragons) ? j.dragons : (Array.isArray(j) ? j : []);
      trainingUid = j?.active_training?.dragon_uid || '';
    } catch (e) {
      if (manualTrigger) pushAutoLog('⚠️ Lỗi tải /api/portal/me/dragons_full.');
      return 0;
    }
    const cands = findRecallCandidates(dragons, rc, trainingUid);
    if (!cands.length) {
      if (manualTrigger) pushAutoLog('ℹ️ Không có rồng dư (Lv.1, ≤ ' + rc.maxRarity + ') đủ điều kiện phân rã.');
      return 0;
    }
    let gold = Number(window.__PORTAL_PLAYER__?.gold || 0);
    let done = 0;
    for (let i = 0; i < cands.length; i++) {
      if (!manualTrigger && !autoState.enabled) break;
      const d = cands[i];
      const cost = Number(d.recall_cost_gold || 0);
      if (cost > 0 && (gold < cost || (gold - cost) < autoState.cfg.minGold)) {
        pushAutoLog('⏸️ Dừng phân rã: Vàng hiện tại (' + gold.toLocaleString() + ') dưới ngưỡng giữ.');
        break;
      }
      const res = await postPortalEmptyAction('/api/portal/me/dragons/' + encodeURIComponent(d.dragon_uid) + '/recall', 'Đã phân rã', true);
      if (res.ok) {
        done++;
        gold = Math.max(0, gold - cost);
        pushAutoLog('🔮 Phân rã #' + d.species_id + ' ' + (d.name_vi || '') + ': ' + res.message);
        await sleepMs(1300);
      } else {
        pushAutoLog('⏭️ [Phân rã] Bỏ qua #' + d.species_id + ': ' + res.error);
        if (String(res.error || '').toLowerCase().includes('vàng') || String(res.error || '').includes('HTTP 429')) break;
      }
    }
    if (done > 0) await liveSyncPortal(false);
    return done;
  }

  const FARM_CFG_KEY = 'dr_auto_farm_cfg_v1';
  const loadFarmAutoCfg = () => {
    try {
      const s = JSON.parse(localStorage.getItem(FARM_CFG_KEY) || '{}');
      return Object.assign(defaultFarmCfg(), (s && typeof s === 'object') ? s : {});
    } catch (e) {
      return defaultFarmCfg();
    }
  };
  const farmAutoState = {
    enabled: false,
    busy: false,
    timerId: null,
    cfg: loadFarmAutoCfg(),
    lastMsg: '',
  };
  const saveFarmAutoCfg = () => {
    try { localStorage.setItem(FARM_CFG_KEY, JSON.stringify(farmAutoState.cfg)); } catch (e) {}
  };

  function scheduleNextFarmTick(delayMs) {
    if (farmAutoState.timerId) { clearTimeout(farmAutoState.timerId); farmAutoState.timerId = null; }
    if (!farmAutoState.enabled) return;
    let ms = delayMs;
    if (ms == null) {
      const wd = window.__PORTAL_WORLD__ || {};
      const wEl = wd.syncedAt ? Math.floor((Date.now() - wd.syncedAt) / 1000) : 0;
      const rems = (wd.farms || []).map(f => {
        if (f.state === 'READY') return 0;
        if (f.state === 'GROWING') return Math.max(0, (f.remaining_sec || 0) - wEl);
        return -1;
      }).filter(r => r >= 0);
      const posRems = rems.filter(r => r > 0);
      if (rems.includes(0)) ms = 4000;
      else if (posRems.length) ms = Math.min(60000, Math.max(4000, (Math.min(...posRems) + 2) * 1000));
      else ms = 20000;
    }
    farmAutoState.timerId = setTimeout(() => runFarmAutoCycle(false), ms);
  }

  async function runFarmAutoPass() {
    let wd = window.__PORTAL_WORLD__;
    if (!wd || !Array.isArray(wd.farms)) return;
    const wElapsed = wd.syncedAt ? Math.floor((Date.now() - wd.syncedAt) / 1000) : 0;
    const hasReady = wd.farms.some(f => f.state === 'READY' || (f.state === 'GROWING' && Math.max(0, (f.remaining_sec || 0) - wElapsed) <= 0));
    if (hasReady) {
      const hRes = await window.harvestFarm();
      if (hRes.ok) {
        farmAutoState.lastMsg = '🌾 ' + hRes.message;
        pushAutoLog('🌾 [Vườn Cây] ' + hRes.message);
        await sleepMs(1200);
        wd = window.__PORTAL_WORLD__ || wd;
      } else if (hRes.needCaptcha) {
        return;
      } else {
        farmAutoState.lastMsg = '⚠️ ' + hRes.error;
        pushAutoLog('⚠️ [Vườn Cây] ' + hRes.error);
      }
    }
    const fc = farmAutoState.cfg;
    const vipUnlocked = !!(wd.vip_farm && wd.vip_farm.unlocked);
    const gardensToPlant = (fc.garden === 'vip' && vipUnlocked)
      ? ['vip']
      : (fc.garden === 'normal' ? ['normal'] : (vipUnlocked ? ['normal', 'vip'] : ['normal']));
    const crop = (wd.crops || []).find(c => c.key === fc.cropType) || (wd.crops || [])[0];
    if (!crop) return;

    for (const targetGarden of gardensToPlant) {
      if (!farmAutoState.enabled) break;
      const empties = (wd.farms || []).filter(f => f.state === 'EMPTY' && (f.garden || 'normal') === targetGarden);
      if (!empties.length) continue;
      const totalCost = Number(crop.cost_gold || 0) * empties.length;
      const gold = Number(window.__PORTAL_PLAYER__?.gold || 0);
      const minGold = Number(autoState.cfg.minGold || 0);
      if (gold < totalCost || (gold - totalCost) < minGold) {
        farmAutoState.lastMsg = '⏸️ Không đủ Vàng giữ ngưỡng (' + gold.toLocaleString() + '/' + (totalCost + minGold).toLocaleString() + ').';
        pushAutoLog('⏸️ [Vườn Cây] ' + farmAutoState.lastMsg);
        break;
      }
      const pRes = await window.plantFarm(crop.key, null, targetGarden);
      if (pRes.ok) {
        farmAutoState.lastMsg = '🌱 ' + pRes.message;
        pushAutoLog('🌱 [Vườn Cây] ' + pRes.message);
        wd = window.__PORTAL_WORLD__ || wd;
        await sleepMs(1200);
      } else {
        farmAutoState.lastMsg = '⚠️ ' + pRes.error;
        pushAutoLog('⚠️ [Vườn Cây] ' + pRes.error);
        if (pRes.needCaptcha) break;
      }
    }
  }

  async function runFarmAutoCycle(forceSync) {
    if (!farmAutoState.enabled || farmAutoState.busy) return;
    farmAutoState.busy = true;
    let backoffMs = null;
    try {
      const age = Date.now() - (window.__PORTAL_WORLD__?.syncedAt || 0);
      if (forceSync || !window.__PORTAL_WORLD__?.farms || age >= 12000) {
        await liveSyncPortal(false);
      }
      await runFarmAutoPass();
    } catch (err) {
      farmAutoState.lastMsg = '⚠️ Lỗi Auto Vườn: ' + (err?.message || err);
      pushAutoLog('⚠️ [Vườn Cây] Lỗi: ' + (err?.message || err));
      backoffMs = 30000;
    } finally {
      farmAutoState.busy = false;
      if (typeof window.renderFarmTab === 'function') window.renderFarmTab();
      scheduleNextFarmTick(backoffMs);
    }
  }

  window.getFarmAutoState = () => ({
    enabled: farmAutoState.enabled,
    busy: farmAutoState.busy,
    cfg: Object.assign({}, farmAutoState.cfg),
    lastMsg: farmAutoState.lastMsg,
  });

  window.updateFarmAutoCfg = (patch) => {
    farmAutoState.cfg = Object.assign(defaultFarmCfg(), farmAutoState.cfg || {}, patch || {});
    saveFarmAutoCfg();
    if (patch && typeof patch.enabled === 'boolean') {
      farmAutoState.enabled = patch.enabled;
      if (patch.enabled) {
        farmAutoState.lastMsg = '▶️ Đã BẬT Auto Vườn Cây (độc lập với Hang Lai/Ấp).';
        pushAutoLog('▶️ [Vườn Cây] Đã BẬT Auto Vườn Cây.');
        runFarmAutoCycle(true);
      } else {
        if (farmAutoState.timerId) { clearTimeout(farmAutoState.timerId); farmAutoState.timerId = null; }
        farmAutoState.lastMsg = '⏹️ Đã DỪNG Auto Vườn Cây.';
        pushAutoLog('⏹️ [Vườn Cây] Đã DỪNG Auto Vườn Cây.');
      }
    } else {
      notifyAutoUi();
    }
    if (typeof window.renderFarmTab === 'function') window.renderFarmTab();
  };

  // ================= AUTO THU VANG DAO RONG =================
  const ISLAND_CFG_KEY = 'dr_auto_island_cfg_v1';
  const defaultIslandCfg = () => ({ enabled: false, intervalSec: 180 });
  const loadIslandAutoCfg = () => {
    try {
      const s = JSON.parse(localStorage.getItem(ISLAND_CFG_KEY) || '{}');
      return Object.assign(defaultIslandCfg(), (s && typeof s === 'object') ? s : {});
    } catch (e) {
      return defaultIslandCfg();
    }
  };
  const islandAutoState = {
    enabled: false,
    busy: false,
    timerId: null,
    nextAt: 0,
    cfg: loadIslandAutoCfg(),
    lastMsg: '',
  };
  const saveIslandAutoCfg = () => {
    try { localStorage.setItem(ISLAND_CFG_KEY, JSON.stringify(islandAutoState.cfg)); } catch (e) {}
  };

  function scheduleNextIslandTick(delayMs) {
    if (islandAutoState.timerId) { clearTimeout(islandAutoState.timerId); islandAutoState.timerId = null; }
    if (!islandAutoState.enabled) { islandAutoState.nextAt = 0; return; }
    const ivSec = Math.max(15, Number(islandAutoState.cfg?.intervalSec || 180));
    const ms = delayMs != null ? delayMs : (ivSec * 1000);
    islandAutoState.nextAt = Date.now() + ms;
    islandAutoState.timerId = setTimeout(() => runIslandAutoCycle(), ms);
  }

  async function runIslandAutoCycle() {
    if (!islandAutoState.enabled || islandAutoState.busy) return;
    islandAutoState.busy = true;
    let backoffMs = null;
    try {
      const res = await window.collectIslandGold();
      if (res && res.ok) {
        const goldTxt = res.data?.collected_gold != null ? (' (+' + Number(res.data.collected_gold).toLocaleString() + ' Vàng)') : '';
        islandAutoState.lastMsg = '🪙 ' + (res.message || 'Đã thu vàng trên đảo!') + goldTxt;
        pushAutoLog('🪙 [Đảo Rồng] ' + (res.message || 'Đã thu vàng trên đảo!') + goldTxt);
      } else if (res && res.needCaptcha) {
        return;
      } else {
        islandAutoState.lastMsg = '⚠️ ' + (res?.error || 'Lỗi thu vàng');
        pushAutoLog('⚠️ [Đảo Rồng] ' + (res?.error || 'Lỗi thu vàng'));
        backoffMs = 30000;
      }
    } catch (err) {
      islandAutoState.lastMsg = '⚠️ Lỗi Auto Đảo: ' + (err?.message || err);
      pushAutoLog('⚠️ [Đảo Rồng] Lỗi: ' + (err?.message || err));
      backoffMs = 30000;
    } finally {
      islandAutoState.busy = false;
      scheduleNextIslandTick(backoffMs);
      if (typeof window.renderIslandTab === 'function') window.renderIslandTab();
      notifyAutoUi();
    }
  }

  window.getIslandAutoState = () => ({
    enabled: islandAutoState.enabled,
    busy: islandAutoState.busy,
    nextAt: islandAutoState.nextAt,
    cfg: Object.assign({}, islandAutoState.cfg),
    lastMsg: islandAutoState.lastMsg,
  });

  window.updateIslandAutoCfg = (patch) => {
    islandAutoState.cfg = Object.assign(defaultIslandCfg(), islandAutoState.cfg || {}, patch || {});
    saveIslandAutoCfg();
    if (patch && typeof patch.enabled === 'boolean') {
      islandAutoState.enabled = patch.enabled;
      if (patch.enabled) {
        islandAutoState.lastMsg = '▶️ Đã BẬT Auto Thu Vàng Đảo Rồng.';
        pushAutoLog('▶️ [Đảo Rồng] Đã BẬT Auto Thu Vàng.');
        runIslandAutoCycle();
      } else {
        if (islandAutoState.timerId) { clearTimeout(islandAutoState.timerId); islandAutoState.timerId = null; }
        islandAutoState.nextAt = 0;
        islandAutoState.lastMsg = '⏹️ Đã DỪNG Auto Thu Vàng.';
        pushAutoLog('⏹️ [Đảo Rồng] Đã DỪNG Auto Thu Vàng.');
        notifyAutoUi();
      }
    } else {
      if (islandAutoState.enabled) scheduleNextIslandTick();
      notifyAutoUi();
    }
    if (typeof window.renderIslandTab === 'function') window.renderIslandTab();
  };

  async function runSummonPass(manualTrigger) {
    const sc = Object.assign(defaultSummonCfg(), autoState.cfg.summon || {});
    const bm = window.__PORTAL_BREED_META__;
    const df = window.__PORTAL_DRAGONS_FULL__;
    const bs = bm?.breeding_state;
    if (!bs || !df || !Array.isArray(df.summon_list)) {
      if (manualTrigger) pushAutoLog('⚠️ [Triệu hồi] Chưa có dữ liệu summon_list hoặc Lò Ấp.');
      return false;
    }
    const rarOrder = { C: 1, R: 2, VR: 3, E: 4, L: 5, M: 6, H: 7 };
    const maxLoops = manualTrigger ? 1 : 4;
    let didAny = false;
    for (let i = 0; i < maxLoops; i++) {
      if (!manualTrigger && !autoState.enabled) break;
      const curBs = window.__PORTAL_BREED_META__?.breeding_state || bs;
      const curDf = window.__PORTAL_DRAGONS_FULL__ || df;
      const hUsed = (curBs.hatchery_slots || []).length;
      const hMax = curBs.max_hatch_slots || 4;
      const reserve = Math.max(0, Math.min(3, Number(sc.reserveHatchSlots) || 0));
      const allowedMax = Math.max(0, hMax - reserve);
      if (hUsed >= allowedMax) {
        if (manualTrigger && !didAny) pushAutoLog('⏸️ [Triệu hồi] Lò ấp đã đầy ngưỡng (' + hUsed + '/' + hMax + ', chừa ' + reserve + ' ô).');
        break;
      }
      const gold = Number(curDf.player?.gold ?? window.__PORTAL_PLAYER__?.gold ?? 0) || 0;
      const minGold = Number(autoState.cfg.minGold || 0);
      const valid = (curDf.summon_list || []).filter(item => {
        const sid = String(item.species_id ?? item.id ?? '').padStart(3, '0');
        if (!sid || sid === '000') return false;
        const ownOrbs = Number(item.own_orbs ?? item.orbs ?? 0) || 0;
        const orbCost = Number(item.orb_cost ?? item.cost_orbs ?? 100) || 100;
        const usableJoker = Number(item.usable_joker || 0);
        const okOrbs = sc.allowJoker
          ? (item.can_summon != null ? !!item.can_summon : (ownOrbs >= 1 && ownOrbs + usableJoker >= orbCost))
          : (ownOrbs >= orbCost);
        if (!okOrbs) return false;
        const gCost = Number(item.gold_cost ?? item.cost_gold ?? 0) || 0;
        if (gCost > 0 && (gold < gCost || (gold - gCost) < minGold)) return false;
        return true;
      });
      if (!valid.length) {
        if (manualTrigger && !didAny) pushAutoLog('ℹ️ [Triệu hồi] Không có loài nào đủ điều kiện (mảnh / vàng).');
        break;
      }
      let target = null;
      const queue = Array.isArray(sc.queue) ? sc.queue.map(x => String(x).padStart(3, '0')) : [];
      if (sc.mode === 'queue') {
        for (let qi = 0; qi < queue.length; qi++) {
          const found = valid.find(v => String(v.species_id ?? v.id ?? '').padStart(3, '0') === queue[qi]);
          if (found) { target = found; break; }
        }
        if (!target) {
          if (manualTrigger && !didAny) pushAutoLog('ℹ️ [Triệu hồi] Không có loài nào trong hàng đợi đủ mảnh/vàng.');
          break;
        }
      } else {
        const sorted = valid.slice().sort((a, b) => {
          const rA = rarOrder[String(a.rarity || 'C').toUpperCase()] || 0;
          const rB = rarOrder[String(b.rarity || 'C').toUpperCase()] || 0;
          if (sc.mode === 'unowned') {
            const oA = Number(a.owned_count || (a.owned ? 1 : 0)) > 0 ? 1 : 0;
            const oB = Number(b.owned_count || (b.owned ? 1 : 0)) > 0 ? 1 : 0;
            if (oA !== oB) return oA - oB;
            return rB - rA;
          }
          if (sc.mode === 'low_rarity') return rA - rB;
          return rB - rA;
        });
        target = sorted[0];
      }
      const tSid = String(target.species_id ?? target.id ?? '').padStart(3, '0');
      const res = await window.summonDragonFromOrbs(tSid);
      if (res && res.ok) {
        didAny = true;
        pushAutoLog('🔮 [Triệu hồi #' + tSid + '] ' + res.message);
        await sleepMs(1500);
      } else {
        pushAutoLog('⚠️ [Triệu hồi #' + tSid + '] ' + (res?.error || 'Lỗi triệu hồi'));
        return 'backoff';
      }
    }
    return didAny;
  }

  const hasAnyBreedLoopEnabled = () => {
    const bSlots = autoState.cfg.breedSlots || {};
    const hSlots = autoState.cfg.hatchSlots || {};
    return Object.keys(bSlots).some(k => bSlots[k] && (bSlots[k].autoClaim || bSlots[k].autoBreed))
      || Object.keys(hSlots).some(k => hSlots[k] && hSlots[k].autoHatch)
      || !!(autoState.cfg.recall && autoState.cfg.recall.enabled)
      || !!(autoState.cfg.summon && autoState.cfg.summon.enabled);
  };
  const syncAutoMasterFromChecks = () => {
    const anyOn = hasAnyBreedLoopEnabled();
    if (anyOn && !autoState.enabled) window.toggleAutoBreed(true);
    else if (!anyOn && autoState.enabled) window.toggleAutoBreed(false);
    else notifyAutoUi();
  };

  window.updateRecallCfg = (patch) => {
    autoState.cfg.recall = Object.assign(defaultRecallCfg(), autoState.cfg.recall || {}, patch || {});
    saveAutoCfg();
    syncAutoMasterFromChecks();
  };
  window.runRecallOnce = () => runRecallPass(true);
  window.updateSummonCfg = (patch) => {
    autoState.cfg.summon = Object.assign(defaultSummonCfg(), autoState.cfg.summon || {}, patch || {});
    saveAutoCfg();
    syncAutoMasterFromChecks();
  };
  window.runSummonOnce = () => runSummonPass(true);

  window.getAutoBreedState = () => ({
    enabled: autoState.enabled,
    busy: autoState.busy,
    nextAt: autoState.nextAt,
    cfg: Object.assign({}, autoState.cfg),
    getBreedSlot: getBreedSlotCfg,
    getHatchSlot: getHatchSlotCfg,
    logs: autoState.logs.slice(),
  });
  window.updateAutoBreedConfig = (patch) => {
    Object.assign(autoState.cfg, patch || {});
    saveAutoCfg();
    notifyAutoUi();
  };
  window.updateBreedSlotCfg = (slotIdx, patch) => {
    const k = String(slotIdx);
    autoState.cfg.breedSlots[k] = Object.assign(getBreedSlotCfg(k), patch || {});
    saveAutoCfg();
    syncAutoMasterFromChecks();
  };
  window.updateHatchSlotCfg = (slotIdx, patch) => {
    const k = String(slotIdx);
    autoState.cfg.hatchSlots[k] = Object.assign(getHatchSlotCfg(k), patch || {});
    saveAutoCfg();
    syncAutoMasterFromChecks();
  };
  window.toggleAutoBreed = (force) => {
    const next = typeof force === 'boolean' ? force : !autoState.enabled;
    autoState.enabled = next;
    autoState.cfg.enabled = next;
    saveAutoCfg();
    if (next) {
      pushAutoLog('▶️ Đã BẬT Auto Hang Lai & Lò Ấp.');
      runAutoCycle(true);
    } else {
      if (autoState.timerId) { clearTimeout(autoState.timerId); autoState.timerId = null; }
      autoState.nextAt = 0;
      pushAutoLog('⏹️ Đã DỪNG Auto.');
      notifyAutoUi();
    }
  };
  window.runAutoBreedNow = () => runAutoCycle(true);

  // Mini BGM widget sync inside Trợ Lý Rồng header
  let _miniBgmPanelOpen = false;
  const _miniPlaySvg = '<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" style="transform:translateX(0.8px)"><polygon points="6 4 20 12 6 20 6 4"/></svg>';
  const _miniPauseSvg = '<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>';
  const _fmtMiniTime = (sec) => {
    if (!isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  };
  function updateMiniBgmUi(st) {
    if (!st) return;
    _miniBgmPanelOpen = !!st.panelOpen;
    const wrap = document.getElementById('dr-mini-bgm');
    const ico = document.getElementById('dr-mini-bgm-ico');
    const nameEl = document.getElementById('dr-mini-bgm-name');
    const timeEl = document.getElementById('dr-mini-bgm-time');
    const playBtn = document.getElementById('dr-mini-bgm-play');
    const barEl = document.getElementById('dr-mini-bgm-bar');
    const prevBtn = wrap ? wrap.querySelector('[data-mini-bgm="prev"]') : null;
    const nextBtn = wrap ? wrap.querySelector('[data-mini-bgm="next"]') : null;
    if (!wrap) return;
    wrap.classList.toggle('panel-open', _miniBgmPanelOpen);
    const isSupa = st.mode === 'supabase' && st.trackCount > 0;
    const playing = !!st.playing;
    if (ico) ico.classList.toggle('playing', playing);
    if (nameEl) {
      nameEl.textContent = isSupa ? (st.trackName || 'Supabase BGM') : (st.mode === 'original' ? 'Nhạc gốc' : 'Nhạc nền');
    }
    const dur = Number(st.dur) || 0;
    const cur = Number(st.cur) || 0;
    if (timeEl) {
      timeEl.textContent = (isSupa && dur > 0) ? _fmtMiniTime(cur) : '';
    }
    if (barEl) {
      const pct = (isSupa && dur > 0) ? Math.min(100, Math.max(0, (cur / dur) * 100)) : 0;
      barEl.style.width = pct.toFixed(1) + '%';
    }
    if (playBtn) {
      playBtn.innerHTML = playing ? _miniPauseSvg : _miniPlaySvg;
      playBtn.title = playing ? 'Tạm dừng' : 'Phát nhạc';
    }
    if (prevBtn) prevBtn.style.display = isSupa ? '' : 'none';
    if (nextBtn) nextBtn.style.display = isSupa ? '' : 'none';
    const infoBtn = document.getElementById('dr-mini-bgm-info');
    if (infoBtn) {
      const timeTip = (isSupa && dur > 0) ? (' (' + _fmtMiniTime(cur) + ' / ' + _fmtMiniTime(dur) + ')') : '';
      infoBtn.title = (isSupa ? (st.trackName || 'Supabase BGM') + timeTip : (st.mode === 'original' ? 'Đang dùng Nhạc nền Fantasy gốc' : 'Chưa có bài nhạc')) + ' — Bấm để mở trình phát đầy đủ';
    }
  }
  const _miniWrap = document.getElementById('dr-mini-bgm');
  if (_miniWrap) {
    const _miniInfo = document.getElementById('dr-mini-bgm-info');
    if (_miniInfo) {
      _miniInfo.addEventListener('click', () => {
        window.parent.postMessage({ type: 'DR_BGM_CMD', cmd: 'togglePanel' }, '*');
      });
    }
    _miniWrap.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mini-bgm]');
      if (!btn) return;
      e.stopPropagation();
      window.parent.postMessage({ type: 'DR_BGM_CMD', cmd: btn.getAttribute('data-mini-bgm') }, '*');
    });
  }
  document.addEventListener('mousedown', (e) => {
    if (!_miniBgmPanelOpen) return;
    if (e.target && e.target.closest && e.target.closest('#dr-mini-bgm')) return;
    window.parent.postMessage({ type: 'DR_BGM_CMD', cmd: 'closePanel' }, '*');
  });

  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') window.parent.postMessage('DR_HELPER_ESC', '*');
  });
  window.addEventListener('message', e => {
    if (e.data === 'DR_HELPER_REFRESH') liveSyncPortal(false);
    if (e.data && e.data.type === 'DR_BGM_STATE') updateMiniBgmUi(e.data);
    if (e.data && e.data.type === 'DR_ARENA_CACHE_UPDATED' && typeof window.onArenaCombatLoaded === 'function') {
      window.onArenaCombatLoaded(window.__PORTAL_COMBAT__, e.data.userId || '', e.data);
    }
    if (e.data && e.data.type === 'DR_ARENA_CLOUD_STATUS' && typeof window.onArenaCloudStatus === 'function') {
      window.onArenaCloudStatus(e.data);
    }
  });
  window.parent.postMessage({ type: 'DR_BGM_CMD', cmd: 'sync' }, '*');

  // Auto-sync on initial open and resume Auto if it was enabled before reload
  setTimeout(async () => {
    await liveSyncPortal(false);
    if (autoState.cfg.enabled && !autoState.enabled) {
      window.toggleAutoBreed(true);
    }
    if (farmAutoState.cfg.enabled && !farmAutoState.enabled) {
      farmAutoState.enabled = true;
      runFarmAutoCycle(false);
    }
    if (islandAutoState.cfg.enabled && !islandAutoState.enabled) {
      islandAutoState.enabled = true;
      runIslandAutoCycle();
    }
  }, 120);
})();
</script>`;

    innerHtml = innerHtml.replace('</body>', liveScript + '\n</body>');

    const userscript = `// ==UserScript==
// @name         Dragon Realm — Sơ Đồ Lai Tạo & Khắc Chế 3v3
// @namespace    https://daoverse.duckdns.org/
// @version      1.0.0
// @description  Tích hợp Sơ Đồ Phả Hệ, Lộ Trình Lai, Ghép Cặp Ngược, Khắc Chế 3v3 (Ma trận 12x12) & Hồ Sơ đồng bộ real-time ngay trên Dragon Realm Web Portal
// @match        https://daoverse.duckdns.org/*
// @grant        GM_xmlhttpRequest
// @grant        GM_notification
// @grant        unsafeWindow
// @connect      vcxroiwdbmrosvtzbiwv.supabase.co
// @connect      *
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';
  const pageWin = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;
  if (pageWin.__DR_HELPER_INSTALLED__) return;
  pageWin.__DR_HELPER_INSTALLED__ = true;

  let iframe = null;
  const ARENA_CACHE_KEY = 'dr_arena_opp_cache_v1';
  const SUPABASE_CFG_KEY = 'dr_arena_supabase_cfg_v1';
  const DEFAULT_SUPABASE_URL = 'https://vcxroiwdbmrosvtzbiwv.supabase.co';
  const DEFAULT_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZjeHJvaXdkYm1yb3N2dHpiaXd2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwMzU1ODgsImV4cCI6MjExMjYxMTU4OH0.yVc0T4XQYz3xgL4GvFEZrfkEo1i2Ku36_DQu2Vl7Ig0';

  function getSupabaseCfg() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(SUPABASE_CFG_KEY) || '{}') || {}; } catch (e) { saved = {}; }
    const url = String(saved.url || DEFAULT_SUPABASE_URL || '').trim().replace(/\\/+$/, '');
    const key = String(saved.anonKey || DEFAULT_SUPABASE_ANON_KEY || '').trim();
    return { url, key, configured: !!(url && key) };
  }

  const _rawFetch = typeof pageWin.fetch === 'function' ? pageWin.fetch.bind(pageWin) : (typeof window.fetch === 'function' ? window.fetch.bind(window) : null);

  function _supaRequest(url, opts) {
    const o = opts || {};
    if (typeof GM_xmlhttpRequest === 'function') {
      return new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
          method: o.method || 'GET',
          url,
          headers: o.headers || {},
          data: o.body != null ? o.body : undefined,
          onload: (res) => {
            const txt = res.responseText || '';
            resolve({
              ok: res.status >= 200 && res.status < 300,
              status: res.status,
              text: async () => txt,
              json: async () => JSON.parse(txt || 'null'),
            });
          },
          onerror: (err) => reject(new Error(err?.error || 'Network error')),
          ontimeout: () => reject(new Error('Timeout')),
        });
      });
    }
    if (!_rawFetch) return Promise.reject(new Error('No fetch'));
    return _rawFetch(url, o);
  }

  async function pushArenaOpponentToSupabase(key, entry) {
    const cfg = getSupabaseCfg();
    if (!cfg.configured || !entry || !entry.rounds) return;
    try {
      await _supaRequest(cfg.url + '/rest/v1/rpc/upsert_arena_opponent', {
        method: 'POST',
        headers: {
          'apikey': cfg.key,
          'Authorization': 'Bearer ' + cfg.key,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          p_user_id: String(entry.user_id || key),
          p_name: String(entry.name || ''),
          p_elo: Number(entry.elo || 0) || 0,
          p_rounds: entry.rounds,
        }),
      });
    } catch (e) {}
  }

  let _lastCloudSyncAt = 0;
  async function syncSharedArenaCacheFromSupabase(force) {
    const cfg = getSupabaseCfg();
    if (!cfg.configured) return;
    if (!force && (Date.now() - _lastCloudSyncAt) < 12000) return;
    _lastCloudSyncAt = Date.now();
    try {
      const res = await _supaRequest(cfg.url + '/rest/v1/arena_opponent_cache?select=user_id,name,elo,rounds,updated_at&order=updated_at.desc&limit=300', {
        method: 'GET',
        headers: {
          'apikey': cfg.key,
          'Authorization': 'Bearer ' + cfg.key,
        },
      });
      if (!res.ok) {
        if (iframe && iframe.contentWindow) {
          iframe.contentWindow.postMessage({ type: 'DR_ARENA_CLOUD_STATUS', ok: false, error: 'HTTP ' + res.status }, '*');
        }
        return;
      }
      const rows = await res.json();
      if (!Array.isArray(rows)) return;
      let cache = {};
      try { cache = JSON.parse(localStorage.getItem(ARENA_CACHE_KEY) || '{}') || {}; } catch (e) { cache = {}; }
      rows.forEach(row => {
        const k = String(row.user_id || '').trim();
        if (!k || !row.rounds || typeof row.rounds !== 'object') return;
        if (String(row.name || '').trim().toLowerCase() === 'đội hộ vệ arena') return;
        const prev = (cache[k] && typeof cache[k] === 'object') ? cache[k] : {};
        const rowTs = row.updated_at ? Date.parse(row.updated_at) || 0 : 0;
        const prevTs = Number(prev.updatedAt || 0);
        const mergedRounds = (rowTs >= prevTs)
          ? Object.assign({}, prev.rounds || {}, row.rounds || {})
          : Object.assign({}, row.rounds || {}, prev.rounds || {});
        cache[k] = {
          user_id: k,
          name: row.name || prev.name || k,
          elo: Number(row.elo || prev.elo || 0),
          updatedAt: Math.max(rowTs, prevTs, Date.now()),
          rounds: mergedRounds,
        };
      });
      try { localStorage.setItem(ARENA_CACHE_KEY, JSON.stringify(cache)); } catch (e) {}
      if (iframe && iframe.contentWindow) {
        iframe.contentWindow.postMessage({ type: 'DR_ARENA_CACHE_UPDATED', cloudSynced: true, cloudCount: rows.length }, '*');
      }
    } catch (e) {
      if (iframe && iframe.contentWindow) {
        iframe.contentWindow.postMessage({ type: 'DR_ARENA_CLOUD_STATUS', ok: false, error: e?.message || 'Lỗi kết nối' }, '*');
      }
    }
  }

  // Passive listener on Portal's own fetch() to cache Arena opponent teams & skills after each fight / card_battle (start, act, ...)
  const CB_SESS_KEY = 'dr_cb_sess_map_v1';
  const _getCbSessUid = (sessId) => {
    if (!sessId) return '';
    try {
      const m = JSON.parse(sessionStorage.getItem(CB_SESS_KEY) || '{}') || {};
      return m[sessId] || '';
    } catch (e) { return ''; }
  };
  const _setCbSessUid = (sessId, uid) => {
    if (!sessId || !uid) return;
    try {
      const m = JSON.parse(sessionStorage.getItem(CB_SESS_KEY) || '{}') || {};
      m[sessId] = uid;
      const ks = Object.keys(m);
      if (ks.length > 20) delete m[ks[0]];
      sessionStorage.setItem(CB_SESS_KEY, JSON.stringify(m));
    } catch (e) {}
  };
  const _pushedArenaRoundSigs = {};
  const _mapArenaTeamUnits = (arr, events, frames, p1Team, p1Syns, p2Syns) => {
    const phByUid = {};
    const phByName = {};
    const skByIdx = {};
    const atkSamplesByIdx = {};
    const minSpdByIdx = {};
    const maxSpdByIdx = {};
    const p1HasFrost = Array.isArray(p1Syns) && p1Syns.some(s => s && s.synergy_id === 'frost_tide');
    const p2HasCel = Array.isArray(p2Syns) && p2Syns.some(s => s && s.synergy_id === 'celestial_order');
    const dmgTakenMult = p1HasFrost ? 0.88 : 1;
    const skillDmgMult = p2HasCel ? 1.15 : 1;
    const allEvs = [];
    if (Array.isArray(events)) allEvs.push(...events);
    if (Array.isArray(frames)) {
      frames.forEach(fr => {
        if (!fr || !Array.isArray(fr.events)) return;
        allEvs.push(...fr.events);
        const hasCc = fr.events.some(ev => ev && ev.kind === 'cc_skip');
        if (!hasCc && Array.isArray(p1Team)) {
          const atks = fr.events.filter(ev => ev && ev.kind === 'attack');
          if (atks.length >= 2 && Number(atks[0].atk_side) !== Number(atks[1].atk_side)) {
            if (Number(atks[0].atk_side) === 2) {
              const eIdx = Number(atks[0].atk_idx);
              const pSpd = Number(p1Team[Number(atks[1].atk_idx)]?.spd || 0);
              if (pSpd > 0) minSpdByIdx[eIdx] = Math.max(minSpdByIdx[eIdx] || 0, pSpd + 1);
            } else {
              const eIdx = Number(atks[1].atk_idx);
              const pSpd = Number(p1Team[Number(atks[0].atk_idx)]?.spd || 0);
              if (pSpd > 0) maxSpdByIdx[eIdx] = Math.min(maxSpdByIdx[eIdx] || 999, pSpd - 1);
            }
          }
        }
      });
    }
    allEvs.forEach(ev => {
      if (!ev) return;
      if (ev.effect === 'phoenix_revive' || /phượng hoàng/i.test(String(ev.passive_name || ''))) {
        const uid = String(ev.unit_uid || ev.dragon_uid || ev.uid || ev.actor_uid || ev.target_uid || '');
        const nm = String(ev.unit_name || ev.name_vi || ev.actor_name || '').trim();
        const heal = Number(ev.heal || ev.amount || 0);
        if (uid) phByUid[uid] = heal || 1;
        if (nm) phByName[nm] = heal || 1;
      }
      if (ev.kind === 'attack' && Number(ev.atk_side) === 2 && ev.atk_idx != null && ev.skill_id) {
        const idx = Number(ev.atk_idx);
        if (!skByIdx[idx]) skByIdx[idx] = {};
        const sid = String(ev.skill_id);
        if (!skByIdx[idx][sid]) {
          skByIdx[idx][sid] = {
            id: sid,
            element: ev.element || '',
            power: Number(ev.skill_power || 100),
            skill_level: 1,
            cooldown: sid.startsWith('SIG_') ? 3 : 1,
            unlocked: true,
            effect_tags: [],
          };
        }
        const dmgVal = Number(ev.damage || 0);
        const pwrVal = Number(ev.skill_power || 0);
        if (dmgVal > 0 && pwrVal > 0 && !ev.blocked_by_titan) {
          const denom = (pwrVal / 100) * 1.15 * Number(ev.elem_mult || 1) * (ev.bloodline_crit ? 1.5 : 1) * (ev.karma_fired ? 2.0 : 1) * skillDmgMult * dmgTakenMult;
          const est = Math.round(dmgVal / Math.max(0.2, denom));
          if (est > 200 && est < 30000) {
            if (!atkSamplesByIdx[idx]) atkSamplesByIdx[idx] = [];
            atkSamplesByIdx[idx].push(est);
          }
        }
      }
    });
    return arr.map((u, uIdx) => {
      const uid = String(u.uid || u.dragon_uid || '');
      const nm = String(u.name_vi || '').trim();
      const phHeal = (uid && phByUid[uid]) || (nm && phByName[nm]) || 0;
      const maxHp = Number(u.max_hp || 0);
      let phoenixPct = 0;
      if (phHeal > 0) {
        if (phHeal > 1 && maxHp > 0) {
          const ratio = phHeal / maxHp;
          phoenixPct = ratio >= 0.26 ? 0.30 : (ratio >= 0.18 ? 0.22 : 0.15);
        } else {
          phoenixPct = 0.22;
        }
      }
      let mappedSkills = Array.isArray(u.skills) ? u.skills.map(sk => {
        if (typeof sk === 'string') return sk;
        return {
          id: sk?.id || sk?.name_vi || '',
          element: sk?.element || '',
          power: Number(sk?.power || sk?.base_power || 90),
          skill_level: Number(sk?.skill_level || 1),
          cooldown: Number(sk?.cooldown || 0),
          unlocked: sk?.unlocked !== false,
          effect_tags: Array.isArray(sk?.effect_tags) ? sk.effect_tags : [],
        };
      }).filter(x => (typeof x === 'string' ? !!x : !!x.id)) : [];
      if (!mappedSkills.length && skByIdx[uIdx]) {
        mappedSkills = Object.values(skByIdx[uIdx]);
      }
      let atkVal = Number(u.atk || 0);
      if (!atkVal && atkSamplesByIdx[uIdx] && atkSamplesByIdx[uIdx].length) {
        const sorted = atkSamplesByIdx[uIdx].slice().sort((a, b) => a - b);
        atkVal = sorted[Math.floor(sorted.length / 2)];
      }
      let spdVal = Number(u.spd || 0);
      if (!spdVal) {
        const mn = minSpdByIdx[uIdx] || 0;
        const mx = maxSpdByIdx[uIdx] || 999;
        if (mn > 0 && mx < 999 && mn <= mx) spdVal = Math.round((mn + mx) / 2);
        else if (mn > 0) spdVal = mn;
        else if (mx < 999) spdVal = Math.min(mx, 130);
      }
      return {
        speciesId: parseInt(String(u.species_id || '').replace(/[^0-9]/g, ''), 10) || 0,
        name_vi: u.name_vi || '',
        level: Number(u.level || 1),
        stars: Number(u.stars || 0),
        is_shiny: !!u.is_shiny,
        rank_label: u.rank_label || '',
        max_hp: maxHp,
        atk: atkVal,
        spd: spdVal,
        crit_chance: Number(u.crit_chance || 0),
        phoenix_pct: phoenixPct,
        passive_name: u.passive_name || '',
        skills: mappedSkills,
      };
    });
  };
  const _saveArenaRounds = (targetUid, p2Name, eloVal, newRoundsObj) => {
    const cleanName = String(p2Name || '').trim();
    if (cleanName.toLowerCase() === 'đội hộ vệ arena') return;
    let cache = {};
    try { cache = JSON.parse(localStorage.getItem(ARENA_CACHE_KEY) || '{}') || {}; } catch (e) { cache = {}; }
    let resolvedKey = String(targetUid || '').trim();
    let resolvedElo = Number(eloVal || 0) || 0;
    const normName = cleanName.toLowerCase();
    const oppLists = [
      ...(Array.isArray(window.__PORTAL_COMBAT__?.arena?.opponents) ? window.__PORTAL_COMBAT__.arena.opponents : []),
      ...(Array.isArray(window.__PORTAL_COMBAT__?.arena?.elo_war?.bounty_targets) ? window.__PORTAL_COMBAT__.arena.elo_war.bounty_targets : []),
    ];
    if (!resolvedKey && normName) {
      const matchedOpp = oppLists.find(o => o && String(o.username || '').trim().toLowerCase() === normName && (o.user_id_str || o.user_id));
      if (matchedOpp) {
        resolvedKey = String(matchedOpp.user_id_str || matchedOpp.user_id).trim();
        if (!resolvedElo && matchedOpp.arena_elo) resolvedElo = Number(matchedOpp.arena_elo) || 0;
      }
    }
    if (!resolvedKey && normName) {
      let fallbackNameKey = '';
      for (const ck of Object.keys(cache)) {
        if (ck.startsWith('camp:')) continue;
        const c = cache[ck];
        if (c && String(c.name || '').trim().toLowerCase() === normName) {
          if (!ck.startsWith('name:')) { resolvedKey = ck; break; }
          if (!fallbackNameKey) fallbackNameKey = ck;
        }
      }
      if (!resolvedKey && fallbackNameKey) resolvedKey = fallbackNameKey;
    }
    if (resolvedKey && !resolvedKey.startsWith('name:') && !resolvedElo) {
      const matchedById = oppLists.find(o => o && String(o.user_id_str || o.user_id || '').trim() === resolvedKey);
      if (matchedById && matchedById.arena_elo) resolvedElo = Number(matchedById.arena_elo) || 0;
    }
    const key = resolvedKey || (cleanName ? ('name:' + cleanName) : '');
    if (!key || !newRoundsObj || !Object.keys(newRoundsObj).length) return;
    const sig = key + '|' + JSON.stringify(newRoundsObj);
    if (_pushedArenaRoundSigs[key] === sig) return;
    _pushedArenaRoundSigs[key] = sig;
    const staleNameKey = (!key.startsWith('name:') && cleanName) ? ('name:' + cleanName) : '';
    const staleRounds = (staleNameKey && cache[staleNameKey] && typeof cache[staleNameKey].rounds === 'object') ? cache[staleNameKey].rounds : {};
    if (staleNameKey && cache[staleNameKey]) delete cache[staleNameKey];
    const prev = (cache[key] && typeof cache[key] === 'object') ? cache[key] : {};
    const baseRounds = Object.assign({}, staleRounds, prev.rounds || {});
    const mergedNew = {};
    Object.keys(newRoundsObj).forEach(rk => {
      const oldArr = Array.isArray(baseRounds[rk]) ? baseRounds[rk] : [];
      mergedNew[rk] = (newRoundsObj[rk] || []).map((nu, idx) => {
        const ou = oldArr[idx];
        if (!ou || Number(ou.speciesId) !== Number(nu.speciesId)) return nu;
        const out = Object.assign({}, nu);
        if (!out.atk && ou.atk > 0 && Number(ou.level) === Number(nu.level)) out.atk = ou.atk;
        if (!out.spd && ou.spd > 0 && Number(ou.level) === Number(nu.level)) out.spd = ou.spd;
        if (!out.crit_chance && ou.crit_chance > 0) out.crit_chance = ou.crit_chance;
        if (!out.phoenix_pct && ou.phoenix_pct > 0) out.phoenix_pct = ou.phoenix_pct;
        if ((!out.skills || !out.skills.length) && Array.isArray(ou.skills) && ou.skills.length) {
          out.skills = ou.skills;
        } else if (Array.isArray(ou.skills) && ou.skills.length > (out.skills?.length || 0)) {
          const byId = new Map((out.skills || []).map(s => [typeof s === 'string' ? s : s.id, s]));
          ou.skills.forEach(s => {
            const sid = typeof s === 'string' ? s : s.id;
            if (sid && !byId.has(sid)) byId.set(sid, s);
          });
          out.skills = Array.from(byId.values()).slice(0, 4);
        }
        return out;
      });
    });
    const roundsObj = Object.assign({}, baseRounds, mergedNew);
    cache[key] = {
      user_id: targetUid || prev.user_id || (resolvedKey && !resolvedKey.startsWith('name:') ? resolvedKey : ''),
      name: cleanName || prev.name || key,
      elo: Number(resolvedElo || prev.elo || 0),
      updatedAt: Date.now(),
      rounds: roundsObj,
    };
    try { localStorage.setItem(ARENA_CACHE_KEY, JSON.stringify(cache)); } catch (e) {}
    pushArenaOpponentToSupabase(key, cache[key]);
    if (iframe && iframe.contentWindow) {
      try { iframe.contentWindow.postMessage({ type: 'DR_ARENA_CACHE_UPDATED', userId: key }, '*'); } catch (e) {}
    }
  };

  if (_rawFetch && !pageWin.__DR_ARENA_FETCH_HOOKED__) {
    pageWin.__DR_ARENA_FETCH_HOOKED__ = true;
    const _origFetch = _rawFetch;
    pageWin.fetch = async function(input, init) {
      try {
        const hdrs = init && init.headers;
        let csrfHdr = '';
        if (hdrs) {
          if (typeof hdrs.get === 'function') csrfHdr = hdrs.get('x-csrf-token') || hdrs.get('X-CSRF-Token') || '';
          else if (typeof hdrs === 'object') csrfHdr = hdrs['x-csrf-token'] || hdrs['X-CSRF-Token'] || '';
        }
        if (csrfHdr) {
          pageWin.__DR_CAPTURED_CSRF__ = String(csrfHdr);
          try { localStorage.setItem('dr_portal_csrf_v1', String(csrfHdr)); } catch (e) {}
        }
      } catch (e) {}
      const res = await _origFetch(input, init);
      try {
        const url = typeof input === 'string' ? input : (input && input.url ? input.url : '');
        const isFight = url.includes('/api/portal/me/arena/fight');
        const isCardBattle = url.includes('/api/portal/me/arena/card_battle/');
        const isCampaignFight = url.includes('/api/portal/me/campaign/fight');
        const isGuildMineAttack = url.includes('/api/portal/me/guild/mines/attack');
        if (isFight || isCardBattle || isCampaignFight || isGuildMineAttack) {
          let targetUid = '';
          let reqSessionId = '';
          let reqMapId = 0, reqNodeNo = 0;
          if (init && typeof init.body === 'string') {
            try {
              const reqJson = JSON.parse(init.body);
              if (reqJson && reqJson.target_user_id != null) targetUid = String(reqJson.target_user_id);
              if (reqJson && reqJson.session_id) reqSessionId = String(reqJson.session_id);
              if (reqJson && reqJson.map_id != null) reqMapId = Number(reqJson.map_id) || 0;
              if (reqJson && reqJson.node_no != null) reqNodeNo = Number(reqJson.node_no) || 0;
            } catch (e) {}
          }
          const clone = res.clone();
          clone.json().then(data => {
            if (!data || !data.ok) return;
            const eloVal = data.settled?.p2_elo_after || data.settled?.p2_elo_before || 0;
            if (isCampaignFight && data.replay) {
              const mId = Number(data.replay.map_id || reqMapId || 0);
              const nNo = Number(data.replay.node_no || reqNodeNo || 0);
              if (mId > 0 && nNo > 0) {
                const newRounds = {};
                if (Array.isArray(data.replay.rounds) && data.replay.rounds.length) {
                  data.replay.rounds.forEach(r => {
                    const p2 = r.replay && Array.isArray(r.replay.p2_team) ? r.replay.p2_team : null;
                    if (p2 && p2.length) newRounds[String(r.round_no || 1)] = _mapArenaTeamUnits(p2, r.replay.events, r.replay.frames, r.replay.p1_team, r.replay.p1_synergies, r.replay.p2_synergies);
                  });
                } else if (Array.isArray(data.replay.p2_team) && data.replay.p2_team.length) {
                  newRounds['1'] = _mapArenaTeamUnits(data.replay.p2_team, data.replay.events, data.replay.frames, data.replay.p1_team, data.replay.p1_synergies, data.replay.p2_synergies);
                }
                if (Object.keys(newRounds).length) _saveArenaRounds('camp:' + mId + ':' + nNo, data.replay.p2_name || ('Ải ' + mId + '-' + nNo), 0, newRounds);
              }
              return;
            }
            if (data.replay && Array.isArray(data.replay.rounds) && data.replay.rounds.length) {
              const newRounds = {};
              data.replay.rounds.forEach(r => {
                const p2 = r.replay && Array.isArray(r.replay.p2_team) ? r.replay.p2_team : null;
                if (p2 && p2.length) newRounds[String(r.round_no || 1)] = _mapArenaTeamUnits(p2, r.replay.events, r.replay.frames, r.replay.p1_team, r.replay.p1_synergies, r.replay.p2_synergies);
              });
              _saveArenaRounds(targetUid, data.replay.p2_name || '', eloVal, newRounds);
            } else if (data.replay && Array.isArray(data.replay.p2_team) && data.replay.p2_team.length) {
              _saveArenaRounds(targetUid, data.replay.p2_name || '', eloVal, { '1': _mapArenaTeamUnits(data.replay.p2_team, data.replay.events, data.replay.frames, data.replay.p1_team, data.replay.p1_synergies, data.replay.p2_synergies) });
            }
            if (isCardBattle && data.board) {
              const b = data.board;
              const sessId = b.session_id || reqSessionId || '';
              if (targetUid && sessId) _setCbSessUid(sessId, targetUid);
              const resolvedUid = targetUid || _getCbSessUid(sessId) || '';
              if (b.round_no && Array.isArray(b.p2_team) && b.p2_team.length) {
                const cbEvs = Array.isArray(data.turn_events) ? data.turn_events.slice() : [];
                if (b.enemy_intent && b.enemy_intent.skill_id && b.p2_active != null) {
                  cbEvs.push({
                    kind: 'attack',
                    atk_side: 2,
                    atk_idx: Number(b.p2_active),
                    skill_id: b.enemy_intent.skill_id,
                    element: b.enemy_intent.element || '',
                    skill_power: Number(b.enemy_intent.power || 100),
                    damage: 0,
                  });
                }
                const cbFrames = Array.isArray(data.turn_events) && data.turn_events.length ? [{ events: data.turn_events }] : null;
                const newRounds = {};
                newRounds[String(b.round_no)] = _mapArenaTeamUnits(b.p2_team, cbEvs, cbFrames, b.p1_team, b.p1_synergies, b.p2_synergies);
                _saveArenaRounds(resolvedUid, b.p2_name || '', eloVal, newRounds);
              }
            }
          }).catch(() => {});
        }
      } catch (e) {}
      return res;
    };
  }

  const INNER_HTML = ${JSON.stringify(innerHtml)};

  // ==================== CUSTOM BGM PLAYER (SUPABASE STORAGE) ====================
  const BGM_CFG_KEY = 'dr_custom_bgm_cfg_v1';
  const BGM_BUCKET = 'bgm';
  const AUDIO_EXT_RE = /\\.(mp3|ogg|wav|m4a|aac|flac|webm|opus)(\\?.*)?$/i;

  function loadBgmCfg() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(BGM_CFG_KEY) || '{}') || {}; } catch (e) { saved = {}; }
    return {
      mode: saved.mode === 'original' ? 'original' : 'supabase',
      enabled: saved.enabled !== false,
      volume: (typeof saved.volume === 'number' && !isNaN(saved.volume)) ? Math.min(1, Math.max(0, saved.volume)) : 0.45,
      loopMode: (saved.loopMode === 'one' || saved.loopMode === 'shuffle') ? saved.loopMode : 'all',
      currentUrl: String(saved.currentUrl || ''),
    };
  }

  let bgmCfg = loadBgmCfg();
  function saveBgmCfg() {
    try { localStorage.setItem(BGM_CFG_KEY, JSON.stringify(bgmCfg)); } catch (e) {}
  }

  const bgmAudio = new Audio();
  bgmAudio.preload = 'auto';
  bgmAudio.volume = bgmCfg.volume;

  let bgmTracks = [];          // [{ name, url, source: 'supabase'|'manual' }]
  let bgmTrackIdx = 0;
  let bgmStatusText = '';
  let bgmLoading = false;
  let bgmUnlockArmed = false;
  let bgmErrorStreak = 0;
  let bgmPanelOpen = false;
  let _daHooked = false;
  let _daOrig = {};
  let _portalBgmSilencedOnce = false;
  let _portalInitialActive = null;
  let _syncingPortalBtn = false;

  function capturePortalInitialBtnState() {
    if (_portalInitialActive !== null) return;
    const btn = document.querySelector('[data-bgm-toggle]');
    if (btn) _portalInitialActive = btn.classList.contains('active');
  }

  function isCustomBgmActive() {
    return bgmCfg.mode === 'supabase' && bgmTracks.length > 0;
  }

  function cleanTrackName(rawName) {
    let s = String(rawName || '').split('/').pop().split('?')[0];
    try { s = decodeURIComponent(s); } catch (e) {}
    return s.replace(/\\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\\s+/g, ' ').trim() || 'Untitled BGM';
  }

  function parseBucketSpec(spec) {
    const parts = String(spec || 'bgm').trim().replace(/^\\/+|\\/+$/g, '').split('/').filter(Boolean);
    return {
      bucket: parts[0] || 'bgm',
      prefix: parts.slice(1).join('/'),
    };
  }

  function buildSupabasePublicUrl(baseUrl, bucket, objectPath) {
    const encodedPath = String(objectPath || '')
      .split('/')
      .filter(Boolean)
      .map(seg => encodeURIComponent(seg))
      .join('/');
    return baseUrl + '/storage/v1/object/public/' + encodeURIComponent(bucket) + '/' + encodedPath;
  }

  function detectPortalOriginalBgmOn() {
    const da = pageWin.DragonAudio;
    if (da) {
      try {
        if (typeof _daOrig.isBgmEnabled === 'function') return !!_daOrig.isBgmEnabled.call(da);
        if (typeof _daOrig.isBgmOn === 'function') return !!_daOrig.isBgmOn.call(da);
        if (typeof _daOrig.getBgmEnabled === 'function') return !!_daOrig.getBgmEnabled.call(da);
        if (typeof da.bgmEnabled === 'boolean') return da.bgmEnabled;
        if (typeof da.bgmOn === 'boolean') return da.bgmOn;
        if (typeof da.isPlayingBgm === 'boolean') return da.isPlayingBgm;
        if (typeof da.bgmPlaying === 'boolean') return da.bgmPlaying;
      } catch (e) {}
    }
    if (!_portalBgmSilencedOnce) {
      capturePortalInitialBtnState();
      if (_portalInitialActive === true) return true;
      const btn = document.querySelector('[data-bgm-toggle]');
      if (btn && btn.classList.contains('active')) return true;
    }
    return false;
  }

  function silenceOriginalBgm() {
    const da = pageWin.DragonAudio;
    if (!da) return;
    let stoppedDirectly = false;
    try {
      if (typeof _daOrig.stopBgm === 'function') { _daOrig.stopBgm.call(da); stoppedDirectly = true; }
      if (typeof _daOrig.pauseBgm === 'function') { _daOrig.pauseBgm.call(da); stoppedDirectly = true; }
      if (typeof _daOrig.disableBgm === 'function') { _daOrig.disableBgm.call(da); stoppedDirectly = true; }
      if (typeof _daOrig.setBgmEnabled === 'function') { _daOrig.setBgmEnabled.call(da, false); stoppedDirectly = true; }
      else if (typeof _daOrig.setBgm === 'function') { _daOrig.setBgm.call(da, false); stoppedDirectly = true; }
      ['bgmAudio', 'audio', '_audio', '_bgm', 'bgmEl', 'music'].forEach(k => {
        const el = da[k];
        if (el && typeof el.pause === 'function') {
          try { el.pause(); stoppedDirectly = true; } catch (e) {}
        }
      });
      if (!stoppedDirectly && typeof _daOrig.toggleBgm === 'function' && detectPortalOriginalBgmOn()) {
        _daOrig.toggleBgm.call(da);
      }
      _portalBgmSilencedOnce = true;
    } catch (e) {}
  }

  function resumeOriginalBgmIfNeeded() {
    const da = pageWin.DragonAudio;
    if (!da) return;
    try {
      if (typeof _daOrig.setBgmEnabled === 'function') _daOrig.setBgmEnabled.call(da, true);
      else if (typeof _daOrig.setBgm === 'function') _daOrig.setBgm.call(da, true);
      else if (typeof _daOrig.startBgm === 'function') _daOrig.startBgm.call(da);
      else if (typeof _daOrig.playBgm === 'function') _daOrig.playBgm.call(da);
      else if (typeof _daOrig.toggleBgm === 'function' && !detectPortalOriginalBgmOn()) _daOrig.toggleBgm.call(da);
      _portalBgmSilencedOnce = false;
    } catch (e) {}
  }

  function syncPortalBgmButtons() {
    if (!isCustomBgmActive()) return;
    capturePortalInitialBtnState();
    _syncingPortalBtn = true;
    try {
      const cur = bgmTracks[bgmTrackIdx];
      const titleSuffix = cur ? (' — ' + cur.name) : '';
      const btns = document.querySelectorAll('[data-bgm-toggle]');
      btns.forEach(btn => {
        btn.classList.toggle('active', !!bgmCfg.enabled);
        btn.title = bgmCfg.enabled
          ? ('Nhạc nền Supabase: BẬT' + titleSuffix + ' (Chuột trái: tắt | Chuột phải: chọn nhạc)')
          : ('Nhạc nền Supabase: TẮT (Chuột trái: bật | Chuột phải: chọn nhạc)');
        const spans = btn.querySelectorAll('span');
        if (spans.length >= 2) {
          spans[0].textContent = '🎵';
          spans[1].textContent = bgmCfg.enabled ? 'BGM: BẬT' : 'BGM: TẮT';
        }
      });
    } catch (e) {}
    setTimeout(() => { _syncingPortalBtn = false; }, 0);
  }

  const _unlockEvts = ['pointerdown', 'click', 'keydown'];
  let _iframeUnlockBoundWin = null;

  function disarmAutoplayUnlock() {
    bgmUnlockArmed = false;
    _unlockEvts.forEach(ev => window.removeEventListener(ev, tryUnlockBgmOnGesture, true));
    if (_iframeUnlockBoundWin) {
      try {
        _unlockEvts.forEach(ev => _iframeUnlockBoundWin.removeEventListener(ev, tryUnlockBgmOnGesture, true));
      } catch (e) {}
      _iframeUnlockBoundWin = null;
    }
  }

  function bindIframeAutoplayUnlock() {
    if (!bgmUnlockArmed || !iframe || !iframe.contentWindow) return;
    if (_iframeUnlockBoundWin === iframe.contentWindow) return;
    try {
      if (_iframeUnlockBoundWin) {
        _unlockEvts.forEach(ev => _iframeUnlockBoundWin.removeEventListener(ev, tryUnlockBgmOnGesture, true));
      }
      _iframeUnlockBoundWin = iframe.contentWindow;
      _unlockEvts.forEach(ev => _iframeUnlockBoundWin.addEventListener(ev, tryUnlockBgmOnGesture, true));
    } catch (e) {}
  }

  const _bgmBlobCache = Object.create(null);
  const _bgmBlobPending = Object.create(null);
  let _bgmPlaySeq = 0;

  function resolveBgmPlayableSrc(url) {
    if (!url) return Promise.resolve('');
    if (url.startsWith('blob:') || url.startsWith('data:') || url.startsWith(location.origin + '/')) {
      return Promise.resolve(url);
    }
    if (_bgmBlobCache[url]) return Promise.resolve(_bgmBlobCache[url]);
    if (_bgmBlobPending[url]) return _bgmBlobPending[url];
    if (typeof GM_xmlhttpRequest !== 'function') return Promise.resolve(url);
    _bgmBlobPending[url] = new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'GET',
        url,
        responseType: 'blob',
        onload: (res) => {
          delete _bgmBlobPending[url];
          if (res.status >= 200 && res.status < 300 && res.response) {
            const bUrl = URL.createObjectURL(res.response);
            _bgmBlobCache[url] = bUrl;
            resolve(bUrl);
          } else {
            reject(new Error('HTTP ' + res.status));
          }
        },
        onerror: () => { delete _bgmBlobPending[url]; reject(new Error('Network error')); },
        ontimeout: () => { delete _bgmBlobPending[url]; reject(new Error('Timeout')); },
      });
    });
    return _bgmBlobPending[url];
  }

  async function tryUnlockBgmOnGesture() {
    if (!bgmUnlockArmed) return;
    if (!isCustomBgmActive() || !bgmCfg.enabled) {
      disarmAutoplayUnlock();
      return;
    }
    silenceOriginalBgm();
    const track = bgmTracks[bgmTrackIdx] || bgmTracks[0];
    if (!track) return;
    bgmAudio.volume = bgmCfg.volume;
    const seq = ++_bgmPlaySeq;
    try {
      const srcUrl = await resolveBgmPlayableSrc(track.url);
      if (seq !== _bgmPlaySeq || !bgmCfg.enabled) return;
      if (bgmAudio.src !== srcUrl) {
        bgmAudio.src = srcUrl;
        bgmAudio.dataset.origSrc = track.url;
      }
    } catch (e) { return; }
    const p = bgmAudio.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        disarmAutoplayUnlock();
        bgmErrorStreak = 0;
        bgmStatusText = '';
        syncPortalBgmButtons();
        updateBgmDockBtn();
        renderBgmPanel();
      }).catch(() => {});
    } else {
      disarmAutoplayUnlock();
    }
  }

  function armAutoplayUnlock() {
    if (!bgmUnlockArmed) {
      bgmUnlockArmed = true;
      _unlockEvts.forEach(ev => window.addEventListener(ev, tryUnlockBgmOnGesture, true));
    }
    bindIframeAutoplayUnlock();
  }

  async function playCurrentBgmTrack(forceReload) {
    if (!isCustomBgmActive()) {
      bgmAudio.pause();
      renderBgmPanel();
      return;
    }
    silenceOriginalBgm();
    if (!bgmCfg.enabled) {
      bgmAudio.pause();
      syncPortalBgmButtons();
      updateBgmDockBtn();
      renderBgmPanel();
      return;
    }
    const track = bgmTracks[bgmTrackIdx] || bgmTracks[0];
    if (!track) return;
    if (bgmTrackIdx >= bgmTracks.length) bgmTrackIdx = 0;
    bgmCfg.currentUrl = track.url;
    saveBgmCfg();
    bgmAudio.volume = bgmCfg.volume;
    const seq = ++_bgmPlaySeq;
    if (forceReload || bgmAudio.dataset.origSrc !== track.url || !bgmAudio.src) {
      try {
        const srcUrl = await resolveBgmPlayableSrc(track.url);
        if (seq !== _bgmPlaySeq || !bgmCfg.enabled) return;
        bgmAudio.src = srcUrl;
        bgmAudio.dataset.origSrc = track.url;
      } catch (err) {
        if (seq !== _bgmPlaySeq) return;
        bgmStatusText = 'Lỗi tải nhạc: ' + (err && err.message ? err.message : 'không tải được file');
        updateBgmDockBtn();
        renderBgmPanel();
        return;
      }
    }
    const p = bgmAudio.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        disarmAutoplayUnlock();
        bgmErrorStreak = 0;
        bgmStatusText = '';
        syncPortalBgmButtons();
        updateBgmDockBtn();
        renderBgmPanel();
      }).catch(err => {
        if (err && err.name === 'NotAllowedError') {
          bgmStatusText = 'Bấm vào trang để bắt đầu phát nhạc...';
          armAutoplayUnlock();
        } else {
          bgmStatusText = 'Lỗi phát nhạc: ' + (err && err.message ? err.message : 'không tải được file');
        }
        syncPortalBgmButtons();
        updateBgmDockBtn();
        renderBgmPanel();
      });
    } else {
      syncPortalBgmButtons();
      updateBgmDockBtn();
      renderBgmPanel();
    }
  }

  function nextBgmTrack(manual) {
    if (!bgmTracks.length) return;
    if (!manual && bgmCfg.loopMode === 'one') {
      bgmAudio.currentTime = 0;
      playCurrentBgmTrack(false);
      return;
    }
    if (bgmCfg.loopMode === 'shuffle' && bgmTracks.length > 1) {
      let next = bgmTrackIdx;
      while (next === bgmTrackIdx) next = Math.floor(Math.random() * bgmTracks.length);
      bgmTrackIdx = next;
    } else {
      bgmTrackIdx = (bgmTrackIdx + 1) % bgmTracks.length;
    }
    bgmCfg.enabled = true;
    saveBgmCfg();
    playCurrentBgmTrack(true);
  }

  function prevBgmTrack() {
    if (!bgmTracks.length) return;
    bgmTrackIdx = (bgmTrackIdx - 1 + bgmTracks.length) % bgmTracks.length;
    bgmCfg.enabled = true;
    saveBgmCfg();
    playCurrentBgmTrack(true);
  }

  function toggleCustomBgm() {
    if (!isCustomBgmActive()) {
      if (pageWin.DragonAudio && typeof _daOrig.toggleBgm === 'function') {
        _daOrig.toggleBgm.call(pageWin.DragonAudio);
      } else if (pageWin.DragonAudio && typeof pageWin.DragonAudio.toggleBgm === 'function') {
        pageWin.DragonAudio.toggleBgm();
      }
      setTimeout(() => { broadcastBgmState(); }, 60);
      return;
    }
    if (bgmCfg.enabled && bgmAudio.paused) {
      silenceOriginalBgm();
      playCurrentBgmTrack(false);
      return;
    }
    bgmCfg.enabled = !bgmCfg.enabled;
    saveBgmCfg();
    silenceOriginalBgm();
    if (bgmCfg.enabled) {
      playCurrentBgmTrack(false);
    } else {
      disarmAutoplayUnlock();
      bgmAudio.pause();
      bgmStatusText = '';
      syncPortalBgmButtons();
      updateBgmDockBtn();
      renderBgmPanel();
    }
  }

  bgmAudio.addEventListener('ended', () => {
    if (!isCustomBgmActive() || !bgmCfg.enabled) return;
    nextBgmTrack(false);
  });

  bgmAudio.addEventListener('error', () => {
    if (!isCustomBgmActive() || !bgmCfg.enabled) return;
    const cur = bgmTracks[bgmTrackIdx];
    bgmStatusText = 'Không phát được: ' + (cur ? cur.name : 'file');
    bgmErrorStreak++;
    renderBgmPanel();
    if (bgmTracks.length > 1 && bgmErrorStreak < bgmTracks.length) {
      setTimeout(() => {
        if (isCustomBgmActive() && bgmCfg.enabled) nextBgmTrack(true);
      }, 900);
    }
  });

  function hookDragonAudio() {
    const da = pageWin.DragonAudio;
    if (!da || _daHooked) return;
    _daHooked = true;
    const keys = new Set([
      ...Object.keys(da),
      ...Object.getOwnPropertyNames(Object.getPrototypeOf(da) || {}),
    ]);
    keys.forEach(k => {
      if (k === 'constructor' || !/bgm/i.test(k)) return;
      if (typeof da[k] === 'function') _daOrig[k] = da[k];
    });

    if (typeof _daOrig.toggleBgm === 'function') {
      da.toggleBgm = function () {
        if (isCustomBgmActive()) {
          toggleCustomBgm();
          return;
        }
        bgmAudio.pause();
        return _daOrig.toggleBgm.apply(da, arguments);
      };
    }

    ['startBgm', 'playBgm', 'resumeBgm', 'ensureBgm', 'enableBgm', 'initBgm'].forEach(fn => {
      if (typeof _daOrig[fn] === 'function') {
        da[fn] = function () {
          if (isCustomBgmActive()) {
            silenceOriginalBgm();
            if (bgmCfg.enabled && bgmAudio.paused) playCurrentBgmTrack(false);
            return;
          }
          return _daOrig[fn].apply(da, arguments);
        };
      }
    });

    ['setBgm', 'setBgmEnabled'].forEach(fn => {
      if (typeof _daOrig[fn] === 'function') {
        da[fn] = function (val) {
          if (isCustomBgmActive()) {
            bgmCfg.enabled = !!val;
            saveBgmCfg();
            silenceOriginalBgm();
            if (bgmCfg.enabled) playCurrentBgmTrack(false);
            else {
              bgmAudio.pause();
              syncPortalBgmButtons();
              updateBgmDockBtn();
              renderBgmPanel();
            }
            return;
          }
          return _daOrig[fn].apply(da, arguments);
        };
      }
    });

    if (isCustomBgmActive()) {
      silenceOriginalBgm();
      syncPortalBgmButtons();
    }
  }

  async function fetchSupabaseBgmTracks(autoPlayAfter) {
    const cfg = getSupabaseCfg();
    const spec = parseBucketSpec(BGM_BUCKET);
    const list = [];
    bgmLoading = true;
    bgmStatusText = '';
    renderBgmPanel();

    if (cfg.configured && _rawFetch) {
      try {
        const res = await _supaRequest(cfg.url + '/storage/v1/object/list/' + encodeURIComponent(spec.bucket), {
          method: 'POST',
          headers: {
            'apikey': cfg.key,
            'Authorization': 'Bearer ' + cfg.key,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            prefix: spec.prefix,
            limit: 100,
            offset: 0,
            sortBy: { column: 'name', order: 'asc' },
          }),
        });
        if (res.ok) {
          const items = await res.json();
          if (Array.isArray(items)) {
            items.forEach(it => {
              if (!it || !it.name || it.name === '.emptyFolderPlaceholder') return;
              const mime = String(it.metadata && it.metadata.mimetype || '');
              if (!AUDIO_EXT_RE.test(it.name) && !mime.startsWith('audio/')) return;
              const objPath = spec.prefix ? (spec.prefix + '/' + it.name) : it.name;
              list.push({
                name: cleanTrackName(it.name),
                url: buildSupabasePublicUrl(cfg.url, spec.bucket, objPath),
              });
            });
          }
          if (!list.length) {
            bgmStatusText = 'Bucket "bgm" trống (hoặc chưa chạy policy SELECT).';
          }
        } else {
          bgmStatusText = 'Lỗi Supabase Storage (HTTP ' + res.status + ').';
        }
      } catch (e) {
        bgmStatusText = 'Lỗi kết nối Supabase: ' + (e && e.message ? e.message : 'network error');
      }
    } else {
      bgmStatusText = 'Chưa cấu hình Supabase URL / Anon Key.';
    }

    bgmTracks = list;
    bgmLoading = false;

    if (bgmTracks.length) {
      const savedIdx = bgmTracks.findIndex(t => t.url === bgmCfg.currentUrl);
      bgmTrackIdx = savedIdx >= 0 ? savedIdx : Math.min(bgmTrackIdx, bgmTracks.length - 1);
      if (bgmCfg.mode === 'supabase') {
        hookDragonAudio();
        silenceOriginalBgm();
        syncPortalBgmButtons();
        if (autoPlayAfter && bgmCfg.enabled) playCurrentBgmTrack(false);
      }
    }
    updateBgmDockBtn();
    renderBgmPanel();
  }

  // Right-click on Portal's native [data-bgm-toggle] opens BGM popover
  document.addEventListener('contextmenu', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('[data-bgm-toggle]') : null;
    if (!btn) return;
    e.preventDefault();
    toggleBgmPanel();
  });

  // Keep Portal's [data-bgm-toggle] synced if the SPA re-renders it
  try {
    const bgmDomObserver = new MutationObserver(() => {
      if (_syncingPortalBtn || !isCustomBgmActive()) return;
      const btn = document.querySelector('[data-bgm-toggle]');
      if (!btn) return;
      const hasActive = btn.classList.contains('active');
      if (hasActive !== !!bgmCfg.enabled) {
        syncPortalBgmButtons();
      }
    });
    if (document.body) {
      bgmDomObserver.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    }
  } catch (e) {}

  // Scoped Glassmorphism & Arcane Gold CSS for BGM Panel + Dock Button
  (function injectBgmStyles() {
    if (document.getElementById('dr-bgm-styles')) return;
    const st = document.createElement('style');
    st.id = 'dr-bgm-styles';
    st.textContent = [
      '@keyframes drBgmEq { 0%,100% { transform: scaleY(0.28); } 50% { transform: scaleY(1); } }',
      '@keyframes drBgmSpin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }',
      '@keyframes drBgmPulse { 0%,100% { box-shadow: 0 0 0 0 rgba(229,184,92,0.34); } 50% { box-shadow: 0 0 0 6px rgba(229,184,92,0); } }',
      '#dr-bgm-dock-btn {',
      '  height: 36px; min-width: 38px; padding: 0 11px; border-radius: 999px;',
      '  border: 1.5px solid rgba(246,213,142,0.45);',
      '  background: linear-gradient(135deg, rgba(23,19,35,0.96) 0%, rgba(32,26,48,0.96) 100%);',
      '  color: #f6d58e; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px;',
      '  font: 700 12.5px/1 "Be Vietnam Pro", "Segoe UI", system-ui, sans-serif;',
      '  box-shadow: 0 8px 26px rgba(0,0,0,0.65), 0 0 14px rgba(229,184,92,0.18);',
      '  transition: transform 0.16s ease, border-color 0.2s ease, box-shadow 0.2s ease;',
      '}',
      '#dr-bgm-dock-btn:hover { transform: translateY(-2px); border-color: rgba(246,213,142,0.85); box-shadow: 0 10px 28px rgba(0,0,0,0.72), 0 0 18px rgba(229,184,92,0.32); }',
      '#dr-bgm-dock-btn.is-playing { border-color: rgba(246,213,142,0.85); box-shadow: 0 8px 26px rgba(0,0,0,0.65), 0 0 18px rgba(229,184,92,0.34); }',
      '.dr-bgm-eq { display: inline-flex; align-items: flex-end; justify-content: center; gap: 2px; height: 13px; width: 13px; flex-shrink: 0; }',
      '.dr-bgm-eq i { display: block; width: 2.5px; height: 100%; border-radius: 2px; background: linear-gradient(180deg, #fef0c7 0%, #e5b85c 100%); transform-origin: bottom; transform: scaleY(0.32); transition: transform 0.2s ease; }',
      '.dr-bgm-eq i:nth-child(2) { transform: scaleY(0.62); }',
      '.dr-bgm-eq i:nth-child(3) { transform: scaleY(0.42); }',
      '.dr-bgm-eq.playing i { animation: drBgmEq 0.85s ease-in-out infinite; }',
      '.dr-bgm-eq.playing i:nth-child(2) { animation-delay: 0.22s; animation-duration: 0.72s; }',
      '.dr-bgm-eq.playing i:nth-child(3) { animation-delay: 0.44s; animation-duration: 0.94s; }',
      '#dr-bgm-panel {',
      '  position: fixed; right: 18px; bottom: 68px; z-index: 2147483647;',
      '  width: 316px; max-width: calc(100vw - 36px); max-height: 76vh;',
      '  display: flex; flex-direction: column; gap: 11px; padding: 14px;',
      '  border-radius: 18px; border: 1px solid rgba(246,213,142,0.24);',
      '  background: radial-gradient(125% 70% at 50% -18%, rgba(229,184,92,0.16) 0%, transparent 60%), radial-gradient(85% 55% at 95% 108%, rgba(124,58,237,0.15) 0%, transparent 60%), rgba(15,12,25,0.92);',
      '  backdrop-filter: blur(18px) saturate(145%); -webkit-backdrop-filter: blur(18px) saturate(145%);',
      '  color: #f6f2eb; font: 500 12.5px/1.4 "Be Vietnam Pro", "Segoe UI", system-ui, -apple-system, sans-serif;',
      '  box-shadow: 0 22px 54px rgba(0,0,0,0.82), 0 0 0 1px rgba(255,255,255,0.04) inset, 0 1px 0 rgba(246,213,142,0.18) inset;',
      '  opacity: 0; transform: translateY(10px) scale(0.97); pointer-events: none; visibility: hidden;',
      '  transition: opacity 0.2s cubic-bezier(0.22,1,0.36,1), transform 0.22s cubic-bezier(0.22,1,0.36,1), visibility 0.2s;',
      '  box-sizing: border-box;',
      '}',
      '#dr-bgm-panel.in-tool { bottom: 18px; }',
      '#dr-bgm-panel * { box-sizing: border-box; }',
      '#dr-bgm-panel.open { opacity: 1; transform: translateY(0) scale(1); pointer-events: auto; visibility: visible; }',
      '#dr-bgm-panel .dr-bgm-hdr { display: flex; align-items: center; justify-content: space-between; gap: 8px; }',
      '#dr-bgm-panel .dr-bgm-title { display: inline-flex; align-items: center; gap: 7px; font-weight: 700; font-size: 13.5px; letter-spacing: 0.2px; color: #f6d58e; }',
      '#dr-bgm-panel .dr-bgm-title svg { color: #e5b85c; flex-shrink: 0; }',
      '#dr-bgm-panel .dr-bgm-hdr-acts { display: inline-flex; align-items: center; gap: 3px; }',
      '#dr-bgm-panel .dr-bgm-icon-btn {',
      '  width: 28px; height: 28px; border-radius: 50%; border: 1px solid transparent; background: transparent;',
      '  color: #b6aec4; cursor: pointer; display: inline-flex; align-items: center; justify-content: center;',
      '  transition: background 0.16s ease, color 0.16s ease, transform 0.12s ease, border-color 0.16s ease;',
      '}',
      '#dr-bgm-panel .dr-bgm-icon-btn:hover { background: rgba(255,255,255,0.07); color: #f6f2eb; }',
      '#dr-bgm-panel .dr-bgm-icon-btn:active { transform: scale(0.92); }',
      '#dr-bgm-panel .dr-bgm-icon-btn.is-active { color: #f6d58e; background: rgba(229,184,92,0.14); border-color: rgba(229,184,92,0.28); }',
      '#dr-bgm-panel .dr-bgm-icon-btn.is-spinning svg { animation: drBgmSpin 0.85s linear infinite; }',
      '#dr-bgm-panel .dr-bgm-seg {',
      '  display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 3px; border-radius: 11px;',
      '  background: rgba(8,7,14,0.68); border: 1px solid rgba(255,255,255,0.06);',
      '}',
      '#dr-bgm-panel .dr-bgm-seg button {',
      '  padding: 6px 8px; border-radius: 8px; border: 1px solid transparent; background: transparent;',
      '  color: #9e96b0; font: 600 12px/1 "Be Vietnam Pro", "Segoe UI", system-ui, sans-serif; cursor: pointer;',
      '  transition: all 0.18s ease;',
      '}',
      '#dr-bgm-panel .dr-bgm-seg button:hover { color: #ede9fe; }',
      '#dr-bgm-panel .dr-bgm-seg button.active {',
      '  background: linear-gradient(135deg, rgba(229,184,92,0.22) 0%, rgba(246,213,142,0.12) 100%);',
      '  border-color: rgba(246,213,142,0.42); color: #fef0c7;',
      '  box-shadow: 0 2px 10px rgba(0,0,0,0.35), 0 0 12px rgba(229,184,92,0.14);',
      '}',
      '#dr-bgm-panel .dr-bgm-hero {',
      '  display: flex; flex-direction: column; gap: 10px; padding: 11px 12px; border-radius: 13px;',
      '  background: linear-gradient(155deg, rgba(255,255,255,0.045) 0%, rgba(255,255,255,0.015) 100%);',
      '  border: 1px solid rgba(246,213,142,0.14);',
      '}',
      '#dr-bgm-panel .dr-bgm-now { display: flex; align-items: center; gap: 10px; min-width: 0; }',
      '#dr-bgm-panel .dr-bgm-disc {',
      '  width: 36px; height: 36px; border-radius: 10px; flex-shrink: 0;',
      '  display: flex; align-items: center; justify-content: center; color: #f6d58e;',
      '  background: radial-gradient(circle at 30% 25%, rgba(246,213,142,0.26), rgba(229,184,92,0.07) 70%);',
      '  border: 1px solid rgba(246,213,142,0.32);',
      '}',
      '#dr-bgm-panel .dr-bgm-disc.playing { animation: drBgmPulse 2.2s ease-in-out infinite; }',
      '#dr-bgm-panel .dr-bgm-meta { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }',
      '#dr-bgm-panel .dr-bgm-track-name { font-weight: 700; font-size: 13px; color: #f6f2eb; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '#dr-bgm-panel .dr-bgm-track-sub { font-size: 11px; color: #9e96b0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '#dr-bgm-panel .dr-bgm-prog { display: flex; flex-direction: column; gap: 5px; }',
      '#dr-bgm-panel .dr-bgm-times { display: flex; justify-content: space-between; font-size: 10.5px; color: #9e96b0; font-variant-numeric: tabular-nums; }',
      '#dr-bgm-panel .dr-bgm-range {',
      '  -webkit-appearance: none; appearance: none; width: 100%; height: 4px; border-radius: 999px; outline: none; cursor: pointer; margin: 0;',
      '  background: linear-gradient(90deg, #e5b85c 0%, #f6d58e var(--pct, 0%), rgba(255,255,255,0.11) var(--pct, 0%), rgba(255,255,255,0.11) 100%);',
      '}',
      '#dr-bgm-panel .dr-bgm-range::-webkit-slider-thumb {',
      '  -webkit-appearance: none; appearance: none; width: 11px; height: 11px; border-radius: 50%;',
      '  background: #fef0c7; border: 1.5px solid #e5b85c; box-shadow: 0 0 8px rgba(229,184,92,0.6);',
      '  transition: transform 0.14s ease, box-shadow 0.14s ease;',
      '}',
      '#dr-bgm-panel .dr-bgm-range:hover::-webkit-slider-thumb { transform: scale(1.24); box-shadow: 0 0 12px rgba(246,213,142,0.85); }',
      '#dr-bgm-panel .dr-bgm-range::-moz-range-thumb {',
      '  width: 11px; height: 11px; border-radius: 50%; background: #fef0c7; border: 1.5px solid #e5b85c;',
      '  box-shadow: 0 0 8px rgba(229,184,92,0.6); transition: transform 0.14s ease;',
      '}',
      '#dr-bgm-panel .dr-bgm-range:disabled { opacity: 0.45; cursor: not-allowed; }',
      '#dr-bgm-panel .dr-bgm-ctrl { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 0 4px; }',
      '#dr-bgm-panel .dr-bgm-ctrl-mid { display: inline-flex; align-items: center; gap: 10px; }',
      '#dr-bgm-panel .dr-bgm-play-btn {',
      '  width: 40px; height: 40px; border-radius: 50%; border: 1px solid rgba(254,240,199,0.55);',
      '  background: linear-gradient(145deg, #f6d58e 0%, #d49b38 100%);',
      '  color: #14101d; cursor: pointer; display: inline-flex; align-items: center; justify-content: center;',
      '  box-shadow: 0 6px 18px rgba(229,184,92,0.34), 0 1px 0 rgba(255,255,255,0.45) inset;',
      '  transition: transform 0.14s ease, filter 0.16s ease, box-shadow 0.16s ease;',
      '}',
      '#dr-bgm-panel .dr-bgm-play-btn:hover { filter: brightness(1.07); transform: scale(1.05); box-shadow: 0 8px 22px rgba(229,184,92,0.48); }',
      '#dr-bgm-panel .dr-bgm-play-btn:active { transform: scale(0.95); }',
      '#dr-bgm-panel .dr-bgm-vol { display: flex; align-items: center; gap: 8px; padding: 0 2px; }',
      '#dr-bgm-panel .dr-bgm-vol-pct { min-width: 32px; text-align: right; font-size: 11px; font-weight: 600; color: #f6d58e; font-variant-numeric: tabular-nums; }',
      '#dr-bgm-panel .dr-bgm-err { font-size: 11.5px; color: #fca5a5; background: rgba(248,113,113,0.10); border: 1px solid rgba(248,113,113,0.28); border-radius: 9px; padding: 6px 9px; }',
      '#dr-bgm-panel .dr-bgm-sec-lbl { display: flex; align-items: center; justify-content: space-between; font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.7px; color: #8c84a0; padding: 0 3px; }',
      '#dr-bgm-panel .dr-bgm-list { display: flex; flex-direction: column; gap: 3px; max-height: 185px; overflow-y: auto; padding-right: 3px; scrollbar-width: thin; scrollbar-color: rgba(229,184,92,0.28) transparent; }',
      '#dr-bgm-panel .dr-bgm-list::-webkit-scrollbar { width: 4px; }',
      '#dr-bgm-panel .dr-bgm-list::-webkit-scrollbar-track { background: transparent; }',
      '#dr-bgm-panel .dr-bgm-list::-webkit-scrollbar-thumb { background: rgba(229,184,92,0.28); border-radius: 999px; }',
      '#dr-bgm-panel .dr-bgm-item {',
      '  position: relative; display: flex; align-items: center; gap: 9px; padding: 7px 9px; border-radius: 9px;',
      '  cursor: pointer; color: #cfc9dc; background: transparent; border: 1px solid transparent;',
      '  transition: background 0.14s ease, color 0.14s ease, border-color 0.14s ease;',
      '}',
      '#dr-bgm-panel .dr-bgm-item:hover { background: rgba(255,255,255,0.05); color: #f6f2eb; }',
      '#dr-bgm-panel .dr-bgm-item.active {',
      '  background: linear-gradient(90deg, rgba(229,184,92,0.16) 0%, rgba(229,184,92,0.04) 100%);',
      '  border-color: rgba(246,213,142,0.22); color: #fef0c7;',
      '}',
      '#dr-bgm-panel .dr-bgm-item.active::before {',
      '  content: ""; position: absolute; left: 0; top: 6px; bottom: 6px; width: 2.5px; border-radius: 0 3px 3px 0;',
      '  background: linear-gradient(180deg, #fef0c7 0%, #e5b85c 100%);',
      '}',
      '#dr-bgm-panel .dr-bgm-idx { width: 18px; text-align: center; font-size: 11px; color: #78708a; font-variant-numeric: tabular-nums; flex-shrink: 0; }',
      '#dr-bgm-panel .dr-bgm-item-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.2px; }',
      '#dr-bgm-panel .dr-bgm-empty { padding: 14px 10px; border-radius: 10px; background: rgba(255,255,255,0.03); border: 1px dashed rgba(246,213,142,0.2); color: #9e96b0; font-size: 12px; text-align: center; line-height: 1.5; }',
      '#dr-bgm-panel .dr-bgm-orig-note { padding: 12px; border-radius: 12px; background: rgba(229,184,92,0.08); border: 1px solid rgba(246,213,142,0.2); color: #f6d58e; font-size: 12px; line-height: 1.5; }',
    ].join('\\n');
    (document.head || document.documentElement).appendChild(st);
  })();

  const BGM_SVG = {
    note: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
    reload: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>',
    close: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    prev: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h2v12H6zm3.5 6 8.5 6V6z"/></svg>',
    next: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z"/></svg>',
    play: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" style="transform:translateX(1px)"><polygon points="6 4 20 12 6 20 6 4"/></svg>',
    pause: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>',
    loopAll: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>',
    loopOne: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/><path d="M11 10h1v5"/></svg>',
    shuffle: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>',
    volOn: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>',
    volLow: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>',
    volMute: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>',
  };

  function getVolIconSvg(vol) {
    if (vol <= 0) return BGM_SVG.volMute;
    if (vol < 0.45) return BGM_SVG.volLow;
    return BGM_SVG.volOn;
  }

  function formatBgmTime(sec) {
    if (!isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  let bgmSeeking = false;
  let bgmSeekPendingSec = null;
  let bgmLastNonZeroVol = bgmCfg.volume > 0 ? bgmCfg.volume : 0.45;

  function isBgmActuallyPlaying() {
    return isCustomBgmActive() && bgmCfg.enabled && !bgmAudio.paused;
  }

  function broadcastBgmState() {
    if (!iframe || !iframe.contentWindow) return;
    try {
      const curTrack = bgmTracks[bgmTrackIdx] || null;
      const dur = isFinite(bgmAudio.duration) && bgmAudio.duration > 0 ? bgmAudio.duration : 0;
      const cur = isFinite(bgmAudio.currentTime) && bgmAudio.currentTime > 0 ? bgmAudio.currentTime : 0;
      const origBtn = document.querySelector('[data-bgm-toggle]');
      const origPlaying = !isCustomBgmActive() && (origBtn ? origBtn.classList.contains('active') : detectPortalOriginalBgmOn());
      iframe.contentWindow.postMessage({
        type: 'DR_BGM_STATE',
        mode: bgmCfg.mode,
        enabled: !!bgmCfg.enabled,
        playing: isCustomBgmActive() ? isBgmActuallyPlaying() : origPlaying,
        trackName: curTrack ? curTrack.name : '',
        trackCount: bgmTracks.length,
        cur: cur,
        dur: dur,
        panelOpen: !!bgmPanelOpen,
      }, '*');
    } catch (e) {}
  }

  function commitBgmSeek(targetSec) {
    const dur = isFinite(bgmAudio.duration) && bgmAudio.duration > 0 ? bgmAudio.duration : 0;
    bgmSeeking = false;
    bgmSeekPendingSec = null;
    if (dur <= 0 || !isFinite(targetSec)) return;
    const clamped = Math.min(Math.max(0, targetSec), Math.max(0, dur - 0.05));
    try { bgmAudio.currentTime = clamped; } catch (err) {}
    const seekEl = bgmPanel.querySelector('[data-bgm-seek]');
    const curEl = bgmPanel.querySelector('[data-bgm-cur]');
    const pct = dur > 0 ? Math.min(100, Math.max(0, (clamped / dur) * 100)) : 0;
    if (seekEl) {
      seekEl.value = String(Math.floor(clamped * 10));
      seekEl.style.setProperty('--pct', pct.toFixed(2) + '%');
    }
    if (curEl) curEl.textContent = formatBgmTime(clamped);
    broadcastBgmState();
  }

  function updateBgmProgressUi() {
    if (bgmSeeking || bgmAudio.seeking) return;
    if (bgmPanelOpen) {
      const seekEl = bgmPanel.querySelector('[data-bgm-seek]');
      const curEl = bgmPanel.querySelector('[data-bgm-cur]');
      const durEl = bgmPanel.querySelector('[data-bgm-dur]');
      const dur = isFinite(bgmAudio.duration) && bgmAudio.duration > 0 ? bgmAudio.duration : 0;
      const cur = isFinite(bgmAudio.currentTime) && bgmAudio.currentTime > 0 ? bgmAudio.currentTime : 0;
      const pct = dur > 0 ? Math.min(100, Math.max(0, (cur / dur) * 100)) : 0;
      if (seekEl) {
        seekEl.disabled = dur <= 0;
        seekEl.max = String(Math.floor(dur * 10) || 100);
        seekEl.value = String(Math.floor(cur * 10));
        seekEl.style.setProperty('--pct', pct.toFixed(2) + '%');
      }
      if (curEl) curEl.textContent = formatBgmTime(cur);
      if (durEl) durEl.textContent = formatBgmTime(dur);
    }
    if (typeof overlay !== 'undefined' && overlay && overlay.style.display === 'flex') {
      broadcastBgmState();
    }
  }

  bgmAudio.addEventListener('timeupdate', updateBgmProgressUi);
  bgmAudio.addEventListener('loadedmetadata', updateBgmProgressUi);
  bgmAudio.addEventListener('durationchange', updateBgmProgressUi);
  bgmAudio.addEventListener('seeked', updateBgmProgressUi);
  bgmAudio.addEventListener('play', () => { updateBgmDockBtn(); renderBgmPanel(); });
  bgmAudio.addEventListener('pause', () => { updateBgmDockBtn(); renderBgmPanel(); });

  // Floating dock container (BGM mini-button + Trợ Lý Rồng button)
  const dock = document.createElement('div');
  dock.id = 'dr-helper-dock';
  Object.assign(dock.style, {
    position: 'fixed',
    right: '18px',
    bottom: '18px',
    zIndex: '2147483640',
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  });

  const bgmDockBtn = document.createElement('button');
  bgmDockBtn.id = 'dr-bgm-dock-btn';
  bgmDockBtn.type = 'button';

  function updateBgmDockBtn() {
    const playing = isBgmActuallyPlaying();
    bgmDockBtn.classList.toggle('is-playing', playing);
    if (playing) {
      bgmDockBtn.innerHTML = '<span class="dr-bgm-eq playing"><i></i><i></i><i></i></span>';
      const cur = bgmTracks[bgmTrackIdx];
      bgmDockBtn.title = 'Đang phát: ' + (cur ? cur.name : 'Supabase BGM') + ' (Bấm để mở trình phát)';
    } else {
      bgmDockBtn.innerHTML = BGM_SVG.note;
      bgmDockBtn.title = 'Trình phát nhạc BGM (Supabase)';
    }
    broadcastBgmState();
  }

  // Floating BGM Popover Panel
  const bgmPanel = document.createElement('div');
  bgmPanel.id = 'dr-bgm-panel';

  function toggleBgmPanel(force) {
    bgmPanelOpen = typeof force === 'boolean' ? force : !bgmPanelOpen;
    const inOverlay = typeof overlay !== 'undefined' && overlay && overlay.style.display === 'flex';
    bgmPanel.classList.toggle('in-tool', inOverlay);
    bgmPanel.classList.toggle('open', bgmPanelOpen);
    if (bgmPanelOpen) {
      renderBgmPanel();
      updateBgmProgressUi();
    }
    broadcastBgmState();
  }

  bgmDockBtn.addEventListener('click', () => toggleBgmPanel());

  function escapeHtmlBgm(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function renderBgmPanel() {
    if (!bgmPanelOpen) return;
    const prevList = bgmPanel.querySelector('.dr-bgm-list');
    const prevScroll = prevList ? prevList.scrollTop : 0;

    const isSupa = bgmCfg.mode === 'supabase';
    const playing = isBgmActuallyPlaying();
    const curTrack = bgmTracks[bgmTrackIdx] || null;
    const volPct = Math.round(bgmCfg.volume * 100);
    const loopIcon = bgmCfg.loopMode === 'one' ? BGM_SVG.loopOne : (bgmCfg.loopMode === 'shuffle' ? BGM_SVG.shuffle : BGM_SVG.loopAll);
    const loopTitle = bgmCfg.loopMode === 'one' ? 'Lặp 1 bài (bấm để đổi)' : (bgmCfg.loopMode === 'shuffle' ? 'Phát ngẫu nhiên (bấm để đổi)' : 'Lặp danh sách (bấm để đổi)');
    const loopActive = bgmCfg.loopMode !== 'all';

    const dur = isFinite(bgmAudio.duration) && bgmAudio.duration > 0 ? bgmAudio.duration : 0;
    const cur = isFinite(bgmAudio.currentTime) && bgmAudio.currentTime > 0 ? bgmAudio.currentTime : 0;
    const progPct = dur > 0 ? Math.min(100, Math.max(0, (cur / dur) * 100)) : 0;

    const trackListHtml = bgmTracks.length
      ? bgmTracks.map((t, i) => {
          const active = i === bgmTrackIdx && isSupa;
          const idxNum = (i + 1) < 10 ? ('0' + (i + 1)) : String(i + 1);
          const leading = active
            ? '<span class="dr-bgm-eq' + (playing ? ' playing' : '') + '"><i></i><i></i><i></i></span>'
            : '<span class="dr-bgm-idx">' + idxNum + '</span>';
          return '<div class="dr-bgm-item' + (active ? ' active' : '') + '" data-track-idx="' + i + '">'
            + leading
            + '<span class="dr-bgm-item-name" title="' + escapeHtmlBgm(t.name) + '">' + escapeHtmlBgm(t.name) + '</span>'
            + '</div>';
        }).join('')
      : '<div class="dr-bgm-empty">Chưa có bài nhạc nào trong bucket <b>bgm</b> trên Supabase Storage.</div>';

    const statusHtml = bgmStatusText
      ? '<div class="dr-bgm-err">' + escapeHtmlBgm(bgmStatusText) + '</div>'
      : '';

    const subText = curTrack
      ? ('Bài ' + (bgmTrackIdx + 1) + ' / ' + bgmTracks.length + (playing ? ' • Đang phát' : ' • Tạm dừng'))
      : 'Supabase Storage • bucket bgm';

    bgmPanel.innerHTML = ''
      + '<div class="dr-bgm-hdr">'
      +   '<div class="dr-bgm-title">' + BGM_SVG.note + '<span>Nhạc Nền</span></div>'
      +   '<div class="dr-bgm-hdr-acts">'
      +     (isSupa ? '<button type="button" class="dr-bgm-icon-btn' + (bgmLoading ? ' is-spinning' : '') + '" data-bgm-act="reload" ' + (bgmLoading ? 'disabled' : '') + ' title="Tải lại danh sách từ Supabase">' + BGM_SVG.reload + '</button>' : '')
      +     '<button type="button" class="dr-bgm-icon-btn" data-bgm-act="close" title="Đóng (Esc)">' + BGM_SVG.close + '</button>'
      +   '</div>'
      + '</div>'
      + '<div class="dr-bgm-seg">'
      +   '<button type="button" class="' + (isSupa ? 'active' : '') + '" data-bgm-mode="supabase">Supabase</button>'
      +   '<button type="button" class="' + (!isSupa ? 'active' : '') + '" data-bgm-mode="original">Nhạc gốc</button>'
      + '</div>'
      + (isSupa
        ? ('<div class="dr-bgm-hero">'
          +   '<div class="dr-bgm-now">'
          +     '<div class="dr-bgm-disc' + (playing ? ' playing' : '') + '">' + BGM_SVG.note + '</div>'
          +     '<div class="dr-bgm-meta">'
          +       '<div class="dr-bgm-track-name" title="' + escapeHtmlBgm(curTrack ? curTrack.name : '') + '">' + escapeHtmlBgm(curTrack ? curTrack.name : 'Chưa chọn bài') + '</div>'
          +       '<div class="dr-bgm-track-sub">' + escapeHtmlBgm(subText) + '</div>'
          +     '</div>'
          +   '</div>'
          +   '<div class="dr-bgm-prog">'
          +     '<input type="range" class="dr-bgm-range" data-bgm-seek="1" min="0" max="' + (Math.floor(dur * 10) || 100) + '" value="' + Math.floor(cur * 10) + '" ' + (dur <= 0 ? 'disabled' : '') + ' style="--pct:' + progPct.toFixed(2) + '%">'
          +     '<div class="dr-bgm-times"><span data-bgm-cur="1">' + formatBgmTime(cur) + '</span><span data-bgm-dur="1">' + formatBgmTime(dur) + '</span></div>'
          +   '</div>'
          +   '<div class="dr-bgm-ctrl">'
          +     '<button type="button" class="dr-bgm-icon-btn' + (loopActive ? ' is-active' : '') + '" data-bgm-act="loop" title="' + loopTitle + '">' + loopIcon + '</button>'
          +     '<div class="dr-bgm-ctrl-mid">'
          +       '<button type="button" class="dr-bgm-icon-btn" data-bgm-act="prev" title="Bài trước">' + BGM_SVG.prev + '</button>'
          +       '<button type="button" class="dr-bgm-play-btn" data-bgm-act="toggle" title="' + (playing ? 'Tạm dừng' : 'Phát nhạc') + '">' + (playing ? BGM_SVG.pause : BGM_SVG.play) + '</button>'
          +       '<button type="button" class="dr-bgm-icon-btn" data-bgm-act="next" title="Bài tiếp">' + BGM_SVG.next + '</button>'
          +     '</div>'
          +     '<button type="button" class="dr-bgm-icon-btn' + (bgmCfg.volume <= 0 ? ' is-active' : '') + '" data-bgm-act="mute" data-bgm-mute-btn="1" title="' + (bgmCfg.volume <= 0 ? 'Bật tiếng' : 'Tắt tiếng nhanh') + '">' + getVolIconSvg(bgmCfg.volume) + '</button>'
          +   '</div>'
          + '</div>'
          + '<div class="dr-bgm-vol">'
          +   '<span style="color:#9e96b0;display:inline-flex" data-bgm-vol-ico="1">' + getVolIconSvg(bgmCfg.volume) + '</span>'
          +   '<input type="range" class="dr-bgm-range" data-bgm-vol="1" min="0" max="100" value="' + volPct + '" style="--pct:' + volPct + '%">'
          +   '<span class="dr-bgm-vol-pct" data-bgm-vol-lbl="1">' + volPct + '%</span>'
          + '</div>'
          + statusHtml
          + '<div class="dr-bgm-sec-lbl"><span>Danh sách phát</span><span>' + bgmTracks.length + ' bài</span></div>'
          + '<div class="dr-bgm-list">' + trackListHtml + '</div>')
        : '<div class="dr-bgm-orig-note">Đang phát <b>nhạc nền Fantasy gốc</b> của Portal. Bấm nút <b>BGM</b> trên HUD để bật/tắt như bình thường.</div>');

    const newList = bgmPanel.querySelector('.dr-bgm-list');
    if (newList && prevScroll > 0) newList.scrollTop = prevScroll;
  }

  bgmPanel.addEventListener('click', (e) => {
    const modeBtn = e.target.closest('[data-bgm-mode]');
    if (modeBtn) {
      const nextMode = modeBtn.getAttribute('data-bgm-mode');
      if (nextMode !== bgmCfg.mode) {
        bgmCfg.mode = nextMode;
        saveBgmCfg();
        if (nextMode === 'supabase') {
          if (!bgmTracks.length) fetchSupabaseBgmTracks(true);
          else {
            silenceOriginalBgm();
            playCurrentBgmTrack(false);
          }
        } else {
          bgmAudio.pause();
          resumeOriginalBgmIfNeeded();
          updateBgmDockBtn();
          renderBgmPanel();
        }
      }
      return;
    }
    const trackEl = e.target.closest('[data-track-idx]');
    if (trackEl) {
      const idx = parseInt(trackEl.getAttribute('data-track-idx'), 10);
      if (!isNaN(idx) && bgmTracks[idx]) {
        bgmTrackIdx = idx;
        bgmCfg.enabled = true;
        saveBgmCfg();
        playCurrentBgmTrack(true);
      }
      return;
    }
    const actBtn = e.target.closest('[data-bgm-act]');
    if (!actBtn) return;
    const act = actBtn.getAttribute('data-bgm-act');
    if (act === 'close') toggleBgmPanel(false);
    else if (act === 'toggle') toggleCustomBgm();
    else if (act === 'next') nextBgmTrack(true);
    else if (act === 'prev') prevBgmTrack();
    else if (act === 'loop') {
      bgmCfg.loopMode = bgmCfg.loopMode === 'all' ? 'one' : (bgmCfg.loopMode === 'one' ? 'shuffle' : 'all');
      saveBgmCfg();
      renderBgmPanel();
    } else if (act === 'reload') {
      fetchSupabaseBgmTracks(true);
    } else if (act === 'mute') {
      if (bgmCfg.volume > 0) {
        bgmLastNonZeroVol = bgmCfg.volume;
        bgmCfg.volume = 0;
      } else {
        bgmCfg.volume = bgmLastNonZeroVol > 0 ? bgmLastNonZeroVol : 0.45;
      }
      bgmAudio.volume = bgmCfg.volume;
      saveBgmCfg();
      renderBgmPanel();
    }
  });

  bgmPanel.addEventListener('pointerdown', (e) => {
    if (e.target && e.target.closest && e.target.closest('[data-bgm-seek]')) {
      bgmSeeking = true;
      bgmSeekPendingSec = null;
    }
  });

  const finishPointerSeek = () => {
    if (!bgmSeeking) return;
    if (bgmSeekPendingSec !== null) {
      commitBgmSeek(bgmSeekPendingSec);
    } else {
      setTimeout(() => {
        if (!bgmSeeking) return;
        bgmSeeking = false;
        updateBgmProgressUi();
      }, 0);
    }
  };
  window.addEventListener('pointerup', finishPointerSeek);
  window.addEventListener('pointercancel', finishPointerSeek);

  bgmPanel.addEventListener('input', (e) => {
    const seekEl = e.target.closest('[data-bgm-seek]');
    if (seekEl) {
      const dur = isFinite(bgmAudio.duration) && bgmAudio.duration > 0 ? bgmAudio.duration : 0;
      const targetSec = Math.min(dur, Math.max(0, (Number(seekEl.value) || 0) / 10));
      const pct = dur > 0 ? (targetSec / dur) * 100 : 0;
      seekEl.style.setProperty('--pct', pct.toFixed(2) + '%');
      const curEl = bgmPanel.querySelector('[data-bgm-cur]');
      if (curEl) curEl.textContent = formatBgmTime(targetSec);
      if (bgmSeeking) {
        bgmSeekPendingSec = targetSec;
      } else {
        commitBgmSeek(targetSec);
      }
      return;
    }
    const volEl = e.target.closest('[data-bgm-vol]');
    if (!volEl) return;
    const pct = Math.min(100, Math.max(0, Number(volEl.value) || 0));
    bgmCfg.volume = pct / 100;
    if (bgmCfg.volume > 0) bgmLastNonZeroVol = bgmCfg.volume;
    bgmAudio.volume = bgmCfg.volume;
    volEl.style.setProperty('--pct', pct + '%');
    const lbl = bgmPanel.querySelector('[data-bgm-vol-lbl]');
    if (lbl) lbl.textContent = pct + '%';
    const ico = bgmPanel.querySelector('[data-bgm-vol-ico]');
    if (ico) ico.innerHTML = getVolIconSvg(bgmCfg.volume);
    const muteBtn = bgmPanel.querySelector('[data-bgm-mute-btn]');
    if (muteBtn) {
      muteBtn.innerHTML = getVolIconSvg(bgmCfg.volume);
      muteBtn.classList.toggle('is-active', bgmCfg.volume <= 0);
    }
  });

  bgmPanel.addEventListener('change', (e) => {
    const seekEl = e.target.closest('[data-bgm-seek]');
    if (seekEl) {
      const targetSec = bgmSeekPendingSec !== null
        ? bgmSeekPendingSec
        : Math.max(0, (Number(seekEl.value) || 0) / 10);
      commitBgmSeek(targetSec);
      return;
    }
    const volEl = e.target.closest('[data-bgm-vol]');
    if (volEl) {
      saveBgmCfg();
    }
  });

  // Floating toggle button
  const fab = document.createElement('button');
  fab.id = 'dr-helper-fab';
  fab.type = 'button';
  fab.textContent = '🐉 Trợ Lý Rồng';
  fab.title = 'Mở Trợ Lý Dragon Realm (Alt+D)';
  Object.assign(fab.style, {
    padding: '10px 18px',
    borderRadius: '999px',
    border: '1.5px solid rgba(246, 213, 142, 0.55)',
    background: 'linear-gradient(135deg, #171323 0%, #201a30 100%)',
    color: '#f6d58e',
    font: '700 13px/1 "Be Vietnam Pro", "Segoe UI", system-ui, sans-serif',
    cursor: 'pointer',
    boxShadow: '0 8px 26px rgba(0,0,0,0.65), 0 0 14px rgba(229,184,92,0.22)',
    transition: 'transform 0.15s ease, box-shadow 0.15s ease',
  });
  fab.addEventListener('mouseenter', () => { fab.style.transform = 'translateY(-2px)'; });
  fab.addEventListener('mouseleave', () => { fab.style.transform = 'translateY(0)'; });

  dock.appendChild(bgmDockBtn);
  dock.appendChild(fab);

  // Fullscreen overlay container
  const overlay = document.createElement('div');
  overlay.id = 'dr-helper-overlay';
  Object.assign(overlay.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '2147483645',
    background: 'rgba(8, 7, 13, 0.94)',
    display: 'none',
    flexDirection: 'column',
  });

  function mountIframe() {
    if (iframe) return false;
    iframe = document.createElement('iframe');
    Object.assign(iframe.style, {
      width: '100%',
      height: '100%',
      border: 'none',
      background: '#08070d',
    });
    iframe.addEventListener('load', () => {
      bindIframeAutoplayUnlock();
      broadcastBgmState();
    });
    iframe.srcdoc = INNER_HTML;
    overlay.appendChild(iframe);
    return true;
  }

  function openOverlay() {
    if (bgmPanelOpen) toggleBgmPanel(false);
    const created = mountIframe();
    syncSharedArenaCacheFromSupabase(false);
    if (!created && iframe && iframe.contentWindow) {
      iframe.contentWindow.postMessage({ type: 'DR_ARENA_CACHE_UPDATED' }, '*');
      iframe.contentWindow.postMessage('DR_HELPER_REFRESH', '*');
    }
    overlay.style.display = 'flex';
    captchaToast.style.display = 'none';
    broadcastBgmState();
    try { localStorage.setItem('dr_overlay_open', '1'); } catch (e) {}
  }

  function closeOverlay() {
    if (bgmPanelOpen) toggleBgmPanel(false);
    overlay.style.display = 'none';
    try { localStorage.setItem('dr_overlay_open', '0'); } catch (e) {}
  }

  function toggleOverlay() {
    if (overlay.style.display === 'flex') closeOverlay();
    else openOverlay();
  }

  const captchaToast = document.createElement('div');
  captchaToast.id = 'dr-captcha-toast';
  Object.assign(captchaToast.style, {
    position: 'fixed',
    right: '18px',
    bottom: '66px',
    zIndex: '2147483641',
    display: 'none',
    alignItems: 'center',
    gap: '10px',
    padding: '10px 14px',
    borderRadius: '12px',
    border: '1.5px solid rgba(248, 113, 113, 0.9)',
    background: 'linear-gradient(135deg, #2a1018 0%, #1a0c14 100%)',
    color: '#fecaca',
    font: '600 12.5px/1.35 "Be Vietnam Pro", "Segoe UI", system-ui, sans-serif',
    boxShadow: '0 10px 28px rgba(0,0,0,0.75)',
  });
  captchaToast.innerHTML = '<span>🛡️ <b>Cần xác minh CAPTCHA</b> (Auto Vườn đã tạm dừng)</span>'
    + '<button type="button" style="background:#dc2626;color:#fff;border:1px solid #f87171;border-radius:8px;padding:5px 10px;cursor:pointer;font:700 12px inherit;white-space:nowrap">Nhập ngay</button>';
  captchaToast.querySelector('button').addEventListener('click', () => {
    openOverlay();
  });

  fab.addEventListener('click', toggleOverlay);
  window.addEventListener('message', (e) => {
    if (e.data === 'DR_HELPER_CLOSE') closeOverlay();
    else if (e.data === 'DR_HELPER_ESC') {
      if (bgmPanelOpen) toggleBgmPanel(false);
      else closeOverlay();
    } else if (e.data && e.data.type === 'DR_BGM_CMD') {
      const cmd = e.data.cmd;
      if (cmd === 'toggle') toggleCustomBgm();
      else if (cmd === 'prev') prevBgmTrack();
      else if (cmd === 'next') nextBgmTrack(true);
      else if (cmd === 'togglePanel') toggleBgmPanel();
      else if (cmd === 'closePanel') { if (bgmPanelOpen) toggleBgmPanel(false); }
      else if (cmd === 'sync') broadcastBgmState();
    } else if (e.data && e.data.type === 'DR_SYNC_ARENA_CLOUD') syncSharedArenaCacheFromSupabase(!!e.data.force);
    else if (e.data && e.data.type === 'DR_CAPTCHA_NOTIFY') {
      const now = Date.now();
      if (!window.__DR_LAST_CAPTCHA_NOTIF_AT__ || (now - window.__DR_LAST_CAPTCHA_NOTIF_AT__) > 4000) {
        window.__DR_LAST_CAPTCHA_NOTIF_AT__ = now;
        const msg = String(e.data.text || 'Cần xác minh người thật để tiếp tục Auto!');
        const focusPortal = () => {
          try { pageWin.focus(); } catch (err) {}
          try { window.focus(); } catch (err) {}
          try { if (overlay && overlay.style.display !== 'flex') openOverlay(); } catch (err) {}
        };
        if (typeof GM_notification === 'function') {
          try {
            GM_notification({
              title: '🛡️ Dragon Realm — Cần CAPTCHA!',
              text: msg,
              timeout: 0,
              highlight: true,
              onclick: focusPortal,
            });
          } catch (err) {}
        } else if (typeof Notification === 'function' && Notification.permission === 'granted') {
          try {
            const n = new Notification('🛡️ Dragon Realm — Cần CAPTCHA!', { body: msg });
            n.onclick = focusPortal;
          } catch (err) {}
        }
      }
    }
    else if (e.data && e.data.type === 'DR_AUTO_STATUS') {
      const m = e.data.modes;
      if (m && m.needCaptcha) {
        fab.textContent = '🛡️ Trợ Lý Rồng • Cần CAPTCHA';
        fab.title = 'Vườn Cây cần xác minh người thật (Alt+D)';
        fab.style.borderColor = 'rgba(248, 113, 113, 0.9)';
        fab.style.color = '#fca5a5';
        if (overlay.style.display !== 'flex') captchaToast.style.display = 'flex';
      } else {
        captchaToast.style.display = 'none';
        if (e.data.enabled && m && Array.isArray(m.labels) && m.labels.length) {
          fab.textContent = '🐉 Trợ Lý Rồng • 🤖 ' + m.labels.join(' • ');
          fab.title = 'Auto đang chạy: ' + m.labels.join(', ') + ' (Alt+D)';
          fab.style.borderColor = 'rgba(52, 211, 153, 0.85)';
          fab.style.color = '#6ee7b7';
        } else if (e.data.enabled) {
          fab.textContent = '🐉 Trợ Lý Rồng • 🤖 Auto ON';
          fab.title = 'Mở Trợ Lý Dragon Realm (Alt+D)';
          fab.style.borderColor = 'rgba(52, 211, 153, 0.85)';
          fab.style.color = '#6ee7b7';
        } else {
          fab.textContent = '🐉 Trợ Lý Rồng';
          fab.title = 'Mở Trợ Lý Dragon Realm (Alt+D)';
          fab.style.borderColor = 'rgba(246, 213, 142, 0.55)';
          fab.style.color = '#f6d58e';
        }
      }
    }
  });
  document.addEventListener('mousedown', (e) => {
    if (!bgmPanelOpen) return;
    if (bgmPanel.contains(e.target) || bgmDockBtn.contains(e.target)) return;
    if (e.target && e.target.closest && e.target.closest('[data-bgm-toggle]')) return;
    toggleBgmPanel(false);
  });

  window.addEventListener('keydown', (e) => {
    if (e.altKey && (e.key === 'd' || e.key === 'D')) {
      e.preventDefault();
      toggleOverlay();
    } else if (e.key === 'Escape') {
      if (bgmPanelOpen) toggleBgmPanel(false);
      else if (overlay.style.display === 'flex') closeOverlay();
    }
  });

  document.body.appendChild(overlay);
  document.body.appendChild(captchaToast);
  document.body.appendChild(bgmPanel);
  document.body.appendChild(dock);

  // Initialize Supabase BGM Player & hook window.DragonAudio
  updateBgmDockBtn();
  hookDragonAudio();
  let _daHookTries = 0;
  const _daHookTimer = setInterval(() => {
    hookDragonAudio();
    _daHookTries++;
    if (_daHooked || _daHookTries >= 40) clearInterval(_daHookTimer);
  }, 500);
  if (bgmCfg.mode === 'supabase') {
    fetchSupabaseBgmTracks(true);
  } else {
    fetchSupabaseBgmTracks(false);
  }

  // Restore overlay / background Auto state after page reload
  try {
    const wasOpen = localStorage.getItem('dr_overlay_open') === '1';
    const autoCfg = JSON.parse(localStorage.getItem('dr_auto_breed_cfg_v3') || '{}');
    const farmCfg = JSON.parse(localStorage.getItem('dr_auto_farm_cfg_v1') || '{}');
    if (wasOpen) {
      openOverlay();
    } else if ((autoCfg && autoCfg.enabled) || (farmCfg && farmCfg.enabled)) {
      mountIframe();
    }
  } catch (e) {}
})();
`;

    fs.writeFileSync(OUT_USERSCRIPT, userscript, 'utf8');
    const sizeKB = (fs.statSync(OUT_USERSCRIPT).size / 1024).toFixed(1);
    console.log(`[USERSCRIPT] Generated ${OUT_USERSCRIPT} (${sizeKB} KB)`);
    return { outputPath: OUT_USERSCRIPT, sizeKB };
}

if (require.main === module) {
    buildUserscript();
}

module.exports = { buildUserscript };
