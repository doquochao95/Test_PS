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

    // Inject live same-origin Portal sync script right before </body>
    const liveScript = `
<script>
(function() {
  async function liveSyncPortal(manual) {
    const btn = document.getElementById('btn-live-sync');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Đang sync...'; }
    try {
      // 1. Live dragons catalog (/api/portal/dragons)
      try {
        const rDrag = await fetch('/api/portal/dragons', { credentials: 'include' });
        if (rDrag.ok) {
          const pd = await rDrag.json();
          if (pd && Array.isArray(pd.dragons) && pd.dragons.length) {
            mergePortalDragonsClient(pd);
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
      } catch (e) {}

      // 2. Live player profile & owned dragons (/api/portal/me)
      let userTag = 'Chưa đăng nhập Portal';
      try {
        const rMe = await fetch('/api/portal/me', { credentials: 'include' });
        if (rMe.ok) {
          const me = await rMe.json();
          if (me && (me.logged_in || me.player || (Array.isArray(me.dragons) && me.dragons.length))) {
            if (me.csrf_token) window.__PORTAL_CSRF__ = me.csrf_token;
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

      const sigEdges = DATA.edges.filter(e => e.type === 'signature').length;
      document.getElementById('hdr-meta').textContent =
        DATA.count + ' rồng • ' + sigEdges + ' Signature • ' + userTag;
      if (typeof window.clearDragonScoreCache === 'function') window.clearDragonScoreCache();
      if (typeof window.renderPortalPlayerBar === 'function') window.renderPortalPlayerBar();
      if (typeof window.renderFarmTab === 'function') window.renderFarmTab();
      if (typeof window.renderIslandTab === 'function') window.renderIslandTab();
      if (typeof window.renderStorageTab === 'function') window.renderStorageTab();
      if (typeof window.renderBreedTab === 'function') window.renderBreedTab();
      if (typeof window.renderOrbsSubTab === 'function') window.renderOrbsSubTab();
      if (typeof window.renderSkillsTab === 'function') window.renderSkillsTab();
      if (typeof window.renderSquadsTab === 'function') window.renderSquadsTab();

      renderGraph();
      renderTree();
      renderCalc();
      const ctEl = document.getElementById('squads-sub-counter');
      const isPickingCounter = ctEl && (ctEl.contains(document.activeElement) || ctEl.querySelector('.dsel-wrap.open'));
      if (!isPickingCounter) renderCounter(true);
      renderTable();
      runAiAssistant();
      if (selectedId) selectDragon(selectedId);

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
    }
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
      if (res.status === 403) { await liveSyncPortal(false); res = await send(); }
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
      await liveSyncPortal(false);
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
      if (res.status === 403) { await liveSyncPortal(false); res = await send(); }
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
  window.feedDragon = async function(dragonUid, levels) {
    if (!dragonUid) return { ok: false, error: 'Thiếu dragon_uid.' };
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
      if (res.status === 403) { await liveSyncPortal(false); res = await send(); }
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
  window.swapDragonSkill = async function(dragonUid, slotIndex, newSkillId, skipSync) {
    if (!dragonUid || slotIndex == null || !newSkillId) return { ok: false, error: 'Thiếu thông tin đổi skill.' };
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
      if (res.status === 403) { await liveSyncPortal(false); res = await send(); }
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
      if (res.status === 403) { await liveSyncPortal(false); res = await send(); }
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
  };

  window.verifyHarvestCaptcha = async function(answer, resumeAuto) {
    const ans = String(answer || '').trim();
    if (!ans) return { ok: false, error: 'Vui lòng nhập mã xác minh trong ảnh.' };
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
      if (res.status === 403) { await liveSyncPortal(false); res = await send(); }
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
    if (typeof window.onAutoBreedUpdate === 'function') window.onAutoBreedUpdate();
    if (typeof window.renderPortalPlayerBar === 'function') window.renderPortalPlayerBar();
    if (typeof window.renderStorageTab === 'function') window.renderStorageTab();
    if (typeof window.renderAutoLogModal === 'function') window.renderAutoLogModal();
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

  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') window.parent.postMessage('DR_HELPER_CLOSE', '*');
  });
  window.addEventListener('message', e => {
    if (e.data === 'DR_HELPER_REFRESH') liveSyncPortal(false);
    if (e.data && e.data.type === 'DR_ARENA_CACHE_UPDATED' && typeof window.onArenaCombatLoaded === 'function') {
      window.onArenaCombatLoaded(window.__PORTAL_COMBAT__, e.data.userId || '', e.data);
    }
    if (e.data && e.data.type === 'DR_ARENA_CLOUD_STATUS' && typeof window.onArenaCloudStatus === 'function') {
      window.onArenaCloudStatus(e.data);
    }
  });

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
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';
  if (window.__DR_HELPER_INSTALLED__) return;
  window.__DR_HELPER_INSTALLED__ = true;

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

  const _rawFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;

  async function pushArenaOpponentToSupabase(key, entry) {
    const cfg = getSupabaseCfg();
    if (!cfg.configured || !_rawFetch || !entry || !entry.rounds) return;
    try {
      await _rawFetch(cfg.url + '/rest/v1/rpc/upsert_arena_opponent', {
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
    if (!cfg.configured || !_rawFetch) return;
    if (!force && (Date.now() - _lastCloudSyncAt) < 12000) return;
    _lastCloudSyncAt = Date.now();
    try {
      const res = await _rawFetch(cfg.url + '/rest/v1/arena_opponent_cache?select=user_id,name,elo,rounds,updated_at&order=updated_at.desc&limit=300', {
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
  const _mapArenaTeamUnits = (arr) => arr.map(u => ({
    speciesId: parseInt(String(u.species_id || '').replace(/[^0-9]/g, ''), 10) || 0,
    name_vi: u.name_vi || '',
    level: Number(u.level || 1),
    stars: Number(u.stars || 0),
    is_shiny: !!u.is_shiny,
    rank_label: u.rank_label || '',
    max_hp: Number(u.max_hp || 0),
    atk: Number(u.atk || 0),
    spd: Number(u.spd || 0),
    crit_chance: Number(u.crit_chance || 0),
    passive_name: u.passive_name || '',
    skills: Array.isArray(u.skills) ? u.skills.map(sk => {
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
    }).filter(x => (typeof x === 'string' ? !!x : !!x.id)) : [],
  }));
  const _saveArenaRounds = (targetUid, p2Name, eloVal, newRoundsObj) => {
    const key = targetUid || (p2Name ? ('name:' + p2Name) : '');
    if (!key || !newRoundsObj || !Object.keys(newRoundsObj).length) return;
    const sig = key + '|' + JSON.stringify(newRoundsObj);
    if (_pushedArenaRoundSigs[key] === sig) return;
    _pushedArenaRoundSigs[key] = sig;
    let cache = {};
    try { cache = JSON.parse(localStorage.getItem(ARENA_CACHE_KEY) || '{}') || {}; } catch (e) { cache = {}; }
    const prev = (cache[key] && typeof cache[key] === 'object') ? cache[key] : {};
    const roundsObj = Object.assign({}, prev.rounds || {}, newRoundsObj);
    cache[key] = {
      user_id: targetUid || prev.user_id || '',
      name: p2Name || prev.name || key,
      elo: Number(eloVal || prev.elo || 0),
      updatedAt: Date.now(),
      rounds: roundsObj,
    };
    try { localStorage.setItem(ARENA_CACHE_KEY, JSON.stringify(cache)); } catch (e) {}
    pushArenaOpponentToSupabase(key, cache[key]);
    if (iframe && iframe.contentWindow) {
      try { iframe.contentWindow.postMessage({ type: 'DR_ARENA_CACHE_UPDATED', userId: key }, '*'); } catch (e) {}
    }
  };

  if (_rawFetch && !window.__DR_ARENA_FETCH_HOOKED__) {
    window.__DR_ARENA_FETCH_HOOKED__ = true;
    const _origFetch = _rawFetch;
    window.fetch = async function(input, init) {
      const res = await _origFetch(input, init);
      try {
        const url = typeof input === 'string' ? input : (input && input.url ? input.url : '');
        const isFight = url.includes('/api/portal/me/arena/fight');
        const isCardBattle = url.includes('/api/portal/me/arena/card_battle/');
        const isCampaignFight = url.includes('/api/portal/me/campaign/fight');
        if (isFight || isCardBattle || isCampaignFight) {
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
            if (isCampaignFight && data.replay && Array.isArray(data.replay.rounds)) {
              const mId = Number(data.replay.map_id || reqMapId || 0);
              const nNo = Number(data.replay.node_no || reqNodeNo || 0);
              if (mId > 0 && nNo > 0) {
                const newRounds = {};
                data.replay.rounds.forEach(r => {
                  const p2 = r.replay && Array.isArray(r.replay.p2_team) ? r.replay.p2_team : null;
                  if (p2 && p2.length) newRounds[String(r.round_no || 1)] = _mapArenaTeamUnits(p2);
                });
                _saveArenaRounds('camp:' + mId + ':' + nNo, data.replay.p2_name || ('Ải ' + mId + '-' + nNo), 0, newRounds);
              }
              return;
            }
            if (data.replay && Array.isArray(data.replay.rounds)) {
              const newRounds = {};
              data.replay.rounds.forEach(r => {
                const p2 = r.replay && Array.isArray(r.replay.p2_team) ? r.replay.p2_team : null;
                if (p2 && p2.length) newRounds[String(r.round_no || 1)] = _mapArenaTeamUnits(p2);
              });
              _saveArenaRounds(targetUid, data.replay.p2_name || '', eloVal, newRounds);
            }
            if (isCardBattle && data.board) {
              const b = data.board;
              const sessId = b.session_id || reqSessionId || '';
              if (targetUid && sessId) _setCbSessUid(sessId, targetUid);
              const resolvedUid = targetUid || _getCbSessUid(sessId) || '';
              if (b.round_no && Array.isArray(b.p2_team) && b.p2_team.length) {
                const newRounds = {};
                newRounds[String(b.round_no)] = _mapArenaTeamUnits(b.p2_team);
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

  // Floating toggle button
  const fab = document.createElement('button');
  fab.id = 'dr-helper-fab';
  fab.type = 'button';
  fab.textContent = '🐉 Trợ Lý Rồng';
  fab.title = 'Mở Trợ Lý Dragon Realm (Alt+D)';
  Object.assign(fab.style, {
    position: 'fixed',
    right: '18px',
    bottom: '18px',
    zIndex: '2147483640',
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
    iframe.srcdoc = INNER_HTML;
    overlay.appendChild(iframe);
    return true;
  }

  function openOverlay() {
    const created = mountIframe();
    syncSharedArenaCacheFromSupabase(false);
    if (!created && iframe && iframe.contentWindow) {
      iframe.contentWindow.postMessage({ type: 'DR_ARENA_CACHE_UPDATED' }, '*');
      iframe.contentWindow.postMessage('DR_HELPER_REFRESH', '*');
    }
    overlay.style.display = 'flex';
    captchaToast.style.display = 'none';
    try { localStorage.setItem('dr_overlay_open', '1'); } catch (e) {}
  }

  function closeOverlay() {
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
    else if (e.data && e.data.type === 'DR_SYNC_ARENA_CLOUD') syncSharedArenaCacheFromSupabase(!!e.data.force);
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
  window.addEventListener('keydown', (e) => {
    if (e.altKey && (e.key === 'd' || e.key === 'D')) {
      e.preventDefault();
      toggleOverlay();
    } else if (e.key === 'Escape' && overlay.style.display === 'flex') {
      closeOverlay();
    }
  });

  document.body.appendChild(overlay);
  document.body.appendChild(captchaToast);
  document.body.appendChild(fab);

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
