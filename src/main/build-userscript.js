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
            if (Array.isArray(comb.squads)) {
              const sqCache = {};
              comb.squads.forEach(sq => {
                const idx = String(sq.squad_index || '');
                if (!idx) return;
                sqCache[idx] = {};
                (sq.slots || []).forEach(sl => {
                  if (sl && sl.dragon_uid) sqCache[idx][String(sl.slot_index)] = sl.dragon_uid;
                });
              });
              window.__PORTAL_SQUADS_CACHE__ = window.__PORTAL_SQUADS_CACHE__ || {};
              window.__PORTAL_SQUADS_CACHE__.arena = sqCache;
            }
          }
        }
      } catch (e) {}

      const sigEdges = DATA.edges.filter(e => e.type === 'signature').length;
      document.getElementById('hdr-meta').textContent =
        DATA.count + ' rồng • ' + sigEdges + ' Signature • ' + userTag;
      if (typeof window.renderPortalPlayerBar === 'function') window.renderPortalPlayerBar();

      renderGraph();
      renderTree();
      renderCalc();
      renderCounter();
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
    const usedUids = new Set();
    const pickBreedUid = (speciesId) => {
      const list = (instMap[speciesId] || []).slice().sort((a, b) => {
        const aReady = (a.level || 1) >= 4 ? 1 : 0;
        const bReady = (b.level || 1) >= 4 ? 1 : 0;
        return (bReady - aReady) || ((b.level || 1) - (a.level || 1)) || ((b.cp || 0) - (a.cp || 0));
      });
      const ready = list.find(x => !usedUids.has(x.dragon_uid) && (x.level || 1) >= 4);
      const any = ready || list.find(x => !usedUids.has(x.dragon_uid));
      if (!any) return { uid: null, level: 0, missing: true };
      usedUids.add(any.dragon_uid);
      return { uid: any.dragon_uid, level: any.level || 1, missing: false };
    };

    const p1 = pickBreedUid(idA);
    if (p1.missing) return { ok: false, error: 'Bạn chưa sở hữu ' + (BY_ID[idA]?.code || '#' + idA) + ' ' + (BY_ID[idA]?.name || '') + '.' };
    const p2 = pickBreedUid(idB);
    if (p2.missing) return { ok: false, error: 'Thiếu cá thể thứ 2 cho ' + (BY_ID[idB]?.code || '#' + idB) + ' ' + (BY_ID[idB]?.name || '') + '.' };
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

  // ================= AUTO HANG LAI & LO AP (PER-SLOT) =================
  const AUTO_CFG_KEY = 'dr_auto_breed_cfg_v3';
  const defaultBreedSlot = () => ({ autoClaim: false, autoBreed: false, queue: [{ p1Id: 1, p2Id: 2, useStone: false }] });
  const defaultHatchSlot = () => ({ autoHatch: false });
  const defaultRecallCfg = () => ({ enabled: false, maxRarity: 'R', keepShiny: true, keepOnIsland: true });
  const loadAutoCfg = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(AUTO_CFG_KEY) || '{}');
      return {
        enabled: !!saved.enabled,
        minGold: Math.max(0, Number(saved.minGold) || 0),
        breedSlots: (saved.breedSlots && typeof saved.breedSlots === 'object') ? saved.breedSlots : {},
        hatchSlots: (saved.hatchSlots && typeof saved.hatchSlots === 'object') ? saved.hatchSlots : {},
        recall: Object.assign(defaultRecallCfg(), (saved.recall && typeof saved.recall === 'object') ? saved.recall : {}),
      };
    } catch (e) {
      return { enabled: false, minGold: 0, breedSlots: {}, hatchSlots: {}, recall: defaultRecallCfg() };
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
  const notifyAutoUi = () => {
    try { window.parent.postMessage({ type: 'DR_AUTO_STATUS', enabled: autoState.enabled }, '*'); } catch (e) {}
    if (typeof window.onAutoBreedUpdate === 'function') window.onAutoBreedUpdate();
  };
  const pushAutoLog = (msg) => {
    const t = new Date().toLocaleTimeString('vi-VN', { hour12: false });
    autoState.logs.unshift('[' + t + '] ' + msg);
    if (autoState.logs.length > 25) autoState.logs.length = 25;
    notifyAutoUi();
  };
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
        if (d.in_team || d.is_breeding || d.busy || d.on_expedition || d.can_recall === false) continue;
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
        pushAutoLog('⚠️ Dừng phân rã #' + d.species_id + ': ' + res.error);
        break;
      }
    }
    if (done > 0) await liveSyncPortal(false);
    return done;
  }

  window.updateRecallCfg = (patch) => {
    autoState.cfg.recall = Object.assign(defaultRecallCfg(), autoState.cfg.recall || {}, patch || {});
    saveAutoCfg();
    notifyAutoUi();
  };
  window.runRecallOnce = () => runRecallPass(true);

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
    notifyAutoUi();
  };
  window.updateHatchSlotCfg = (slotIdx, patch) => {
    const k = String(slotIdx);
    autoState.cfg.hatchSlots[k] = Object.assign(getHatchSlotCfg(k), patch || {});
    saveAutoCfg();
    notifyAutoUi();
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
  });

  // Auto-sync on initial open and resume Auto if it was enabled before reload
  setTimeout(async () => {
    await liveSyncPortal(false);
    if (autoState.cfg.enabled && !autoState.enabled) {
      window.toggleAutoBreed(true);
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

  const INNER_HTML = ${JSON.stringify(innerHtml)};

  // Floating toggle button
  const fab = document.createElement('button');
  fab.id = 'dr-helper-fab';
  fab.type = 'button';
  fab.textContent = '🐉 Sơ Đồ & 3v3';
  fab.title = 'Mở Sơ Đồ Lai Tạo & Khắc Chế 3v3 (Alt+D)';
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

  let iframe = null;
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
    if (!created && iframe && iframe.contentWindow) {
      iframe.contentWindow.postMessage('DR_HELPER_REFRESH', '*');
    }
    overlay.style.display = 'flex';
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

  fab.addEventListener('click', toggleOverlay);
  window.addEventListener('message', (e) => {
    if (e.data === 'DR_HELPER_CLOSE') closeOverlay();
    else if (e.data && e.data.type === 'DR_AUTO_STATUS') {
      if (e.data.enabled) {
        fab.textContent = '🐉 Sơ Đồ & 3v3 • 🤖 Auto ON';
        fab.style.borderColor = 'rgba(52, 211, 153, 0.85)';
        fab.style.color = '#6ee7b7';
      } else {
        fab.textContent = '🐉 Sơ Đồ & 3v3';
        fab.style.borderColor = 'rgba(246, 213, 142, 0.55)';
        fab.style.color = '#f6d58e';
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
  document.body.appendChild(fab);

  // Restore overlay / background Auto state after page reload
  try {
    const wasOpen = localStorage.getItem('dr_overlay_open') === '1';
    const autoCfg = JSON.parse(localStorage.getItem('dr_auto_breed_cfg_v3') || '{}');
    if (wasOpen) {
      openOverlay();
    } else if (autoCfg && autoCfg.enabled) {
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
