'use strict';
// =====================================================================
// UI: rendering + input. Reads/writes `state` via logic.js functions.
// =====================================================================
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fmtTime = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const coinHTML = n => `<i class="coin-icon sm"></i>${n}`;
const cap1 = s => s[0].toUpperCase() + s.slice(1);

let state = Store.load() || newState();
const ui = {
  loads: {},              // tumbler index -> Set of rock uids loaded into that (empty) tumbler
  gritId: 'coarse',
  digging: false, digStart: 0,
  popUid: null,
  doneFor: new Set(),
  rumbling: false,
  displayCoins: state.coins, coinsHeld: false,
  target: null,           // tumbler index the player chose to load
  revealing: new Set(), autoRevealing: false, comboShown: false,
  freshTab: null,
  dragFrom: null,
  modal: null, bookTab: 'backyard',
};

/** Save, and (outside of a reveal, so nothing gets spoiled) award achievements. */
function afterChange() {
  if (!state.reveal) announceAchievements(checkAchievements(state));
  Store.save(state);
}
function announceAchievements(ids, quiet = false) {
  for (const id of ids) Platform.unlockAchievement(id);
  if (!ids.length) return;
  if (quiet || ids.length > 3) toast(`🏆 ${ids.length} achievements unlocked. See Stats.`);
  else ids.forEach((id, k) => setTimeout(() => achievementToast(ACHIEVEMENTS.find(a => a.id === id)), k * 350));
}
function applyMotion() {
  Motion.reduced = state.settings.reducedMotion;
  document.body.classList.toggle('reduced-motion', Motion.reduced);
}

// =====================================================================
// Render
// =====================================================================
// Each panel renders independently: if one ever throws, the others still update
// and the player sees a message instead of a silently frozen screen.
function safely(fn) {
  try { fn(); } catch (e) { reportError(e); }
}
let lastErrorToast = 0;
function reportError(e) {
  console.error(e);
  if (Date.now() - lastErrorToast > 4000) { lastErrorToast = Date.now(); toast(`Oops, something broke: ${e && e.message ? e.message : e}`); }
}
window.addEventListener('error', e => reportError(e.error || e.message));

function render() {
  [renderHeader, renderSource, renderTumblers, renderWorkshop, renderShelf, renderRequests].forEach(safely);
  if (ui.modal) safely(renderModal);
}

/** The tumbler the player is loading: their chosen one if it's still empty, else the first empty one. */
function targetTumbler() {
  const t = state.tumblers[ui.target];
  return t && t.status === 'idle' ? ui.target : idleTumblerIndex(state);
}
/** Each empty tumbler keeps its own load, so switching machines never moves your rocks. */
function loadOf(i) { return ui.loads[i] || (ui.loads[i] = new Set()); }
function loadedIn(uid) { for (const i in ui.loads) if (ui.loads[i].has(uid)) return Number(i); return -1; }
function cleanLoads() {
  for (const i in ui.loads) {
    const t = state.tumblers[i];
    if (!t || t.status !== 'idle') { delete ui.loads[i]; continue; }
    for (const uid of [...ui.loads[i]]) if (!state.bag.some(r => r.uid === uid)) ui.loads[i].delete(uid);
  }
}
function addToTarget(uid) {
  const ti = targetTumbler();
  if (ti >= 0 && loadOf(ti).size < barrelCapacity(state)) loadOf(ti).add(uid);
}

function renderHeader() {
  $('#muteBtn').textContent = state.settings.muted ? '🔇' : '🔊';
  $('#bookBtn .badge').textContent = `${Object.keys(state.discovered).length}/${COLLECTIBLE_IDS.length}`;
}

function oddsPct(src, r) {
  const total = Object.values(src.rarityWeights).reduce((a, b) => a + b, 0);
  const p = (src.rarityWeights[r] / total) * 100;
  return (p < 10 && p % 1 ? p.toFixed(1) : Math.round(p)) + '%';
}

function renderSource() {
  const src = SOURCES[state.currentSource];
  const full = state.bag.length >= CONFIG.bagSize;
  const tabs = Object.entries(SOURCES).map(([id, s]) => {
    if (state.unlocked[id]) {
      return `<button class="tab ${id === state.currentSource ? 'active' : ''} ${ui.freshTab === id ? 'fresh' : ''}" data-action="source" data-source="${id}">${s.short}</button>`;
    }
    const cost = sourceUnlockCost(id);
    if (cost !== null) {
      return `<button class="tab buy" data-action="buy-source" data-source="${id}" ${state.coins < cost ? 'disabled' : ''} title="Unlock ${s.name} for ${cost} coins">🔒 ${s.short}<small>${coinHTML(cost)}</small></button>`;
    }
    return `<button class="tab" disabled title="Keep ${s.unlock.count} finds on your shelf to unlock">🔒 ${s.short}<small>${s.unlock.count} on shelf</small></button>`;
  }).join('');

  cleanLoads();
  const mag = hasMagnifier(state), mods = getModifiers(state), canSelect = idleTumblerIndex(state) >= 0;
  const target = targetTumbler(), many = state.tumblers.length > 1;
  let slots = '';
  for (let i = 0; i < CONFIG.bagSize; i++) {
    const r = state.bag[i];
    if (!r) { slots += '<div class="slot"></div>'; continue; }
    const q = qualityStars(r.quality);
    const li = loadedIn(r.uid);
    const cls = ['slot', 'filled', li >= 0 && li === target ? 'selected' : li >= 0 ? 'reserved' : '', canSelect ? '' : 'locked',
      ui.popUid === r.uid ? 'pop' : '', r.lucky ? 'lucky' : ''].join(' ');
    const tag = li >= 0 && li !== target && many ? `<span class="load-tag">T${li + 1}</span>` : '';
    const stars = mag ? `<div class="stars">${'★'.repeat(q)}<span>${'★'.repeat(5 - q)}</span></div>` : '';
    const title = `${r.lucky ? 'Lucky Rock! ' : ''}${SOURCES[r.source].name} rock` +
      (mag ? ` · Quality ${q}/5 · Fine Polish crack risk ${Math.round(crackChance(r, 'fine', mods) * 100)}%` : '');
    slots += `<div class="${cls}" data-action="toggle-rock" data-uid="${r.uid}" title="${title}">${rockSVG(r.seed, SOURCES[r.source].rockTints)}${stars}${tag}</div>`;
  }
  ui.popUid = null;

  const digLabel = full ? 'Rock bag is full' : ui.digging ? 'Digging…'
    : state.coins < src.digCost ? `Need ${src.digCost} coins to dig`
    : `Dig for a rock${src.digCost ? ` · ${src.digCost} coins` : ''}`;
  const daily = dailyAvailable(state)
    ? `<button class="btn lucky block" data-action="daily" ${full ? 'disabled' : ''}><span>✦ Claim today's Lucky Rock</span></button>`
    : `<div class="daily-done">✦ Today's Lucky Rock claimed. See you tomorrow!</div>`;

  $('#sourcePanel').innerHTML = `
    <h2><span>Rock Source</span></h2>
    <div class="tabs">${tabs}</div>
    <div class="source-card" style="background:linear-gradient(135deg,${src.theme[0]},${src.theme[1]})">
      <div class="source-name">${src.name}</div>
      <div class="source-blurb">${src.blurb}</div>
      <div class="odds">${RARITY_ORDER.map(r => `<span class="chip" style="--rc:${RARITIES[r].color}">${RARITIES[r].name} ${oddsPct(src, r)}</span>`).join('')}</div>
    </div>
    <button class="btn primary block" id="digBtn" data-action="dig" ${!canDig(state, state.currentSource) || ui.digging ? 'disabled' : ''}>
      <span class="fill"></span><span>${digLabel}</span>
    </button>
    ${daily}
    <h2 class="bag-title"><span>Rock bag</span><span>${state.bag.length}/${CONFIG.bagSize}</span></h2>
    <div class="bag">${slots}</div>
    <p class="sub">${mag ? 'Stars show rock quality. Better rocks are luckier and crack less.' : 'Every rock hides a quality. The Magnifying Glass upgrade reveals it.'}</p>`;
}

function renderTumblers() {
  const now = Date.now(), wrap = $('#machines'), n = state.tumblers.length;
  if (wrap.children.length !== n) {
    wrap.style.setProperty('--n', n);
    wrap.innerHTML = state.tumblers.map((_, i) =>
      `<div class="mc" data-tumbler="${i}">${machineSVG(i)}<div class="mc-label">${n > 1 ? `Tumbler ${i + 1}` : ''}</div><div class="mc-status"></div></div>`).join('');
  }
  cleanLoads();
  const target = targetTumbler(), cap = barrelCapacity(state);
  state.tumblers.forEach((t, i) => {
    const el = wrap.children[i], done = tumblerDone(t, now), running = t.status === 'running' && !done;
    const idle = t.status === 'idle', isTarget = idle && i === target;
    el.classList.toggle('running', running);
    el.classList.toggle('done', done);
    el.classList.toggle('pickable', idle && !isTarget);
    el.classList.toggle('target', isTarget && n > 1);
    // Clicking an empty machine makes it the one you're loading.
    if (idle) { el.dataset.action = 'target'; } else delete el.dataset.action;
    const cnt = idle ? loadOf(i).size : 0;
    const canGo = idle && canStartTumble(state, [...loadOf(i)], ui.gritId, i);
    const key = running ? 'run' + t.startedAt : done ? 'done' + (state.reveal ? 'x' : '')
      : `idle${isTarget ? 'T' : ''}${cnt}/${cap}${canGo}`;
    if (el.dataset.key === key) return;
    el.dataset.key = key;
    const st = el.querySelector('.mc-status');
    if (running) st.innerHTML = '<div class="progress"><i></i></div><div class="mc-timer"></div>';
    else if (done) st.innerHTML = `<button class="btn primary block pulse" data-action="open" data-tumbler="${i}" ${state.reveal ? 'disabled' : ''}><span>${n > 1 ? 'Open!' : 'Open the barrel!'}</span></button>`;
    else if (isTarget) {
      st.innerHTML = cnt
        ? `<div class="mc-idle loading">Loading ${cnt}/${cap} rocks. Press <b>Start</b> below</div>`
        : `<div class="mc-idle loading">Ready to load. Pick rocks from your bag</div>`;
    } else if (cnt) {
      st.innerHTML = `<div class="mc-idle">Loaded ${cnt}/${cap} rocks. Click to add more</div>
        <button class="btn small primary block" data-action="start" data-tumbler="${i}" ${canGo ? '' : 'disabled'}><span>Start Tumbler ${i + 1}</span></button>`;
    } else st.innerHTML = '<div class="mc-idle">Empty. Click to load this one</div>';
  });
  updateTumblerProgress(now);
  renderLoadControls();
}

function updateTumblerProgress(now) {
  state.tumblers.forEach((t, i) => {
    if (t.status !== 'running' || tumblerDone(t, now)) return;
    const el = document.querySelector(`.mc[data-tumbler="${i}"]`);
    if (!el) return;
    const bar = el.querySelector('.progress i'), tm = el.querySelector('.mc-timer');
    if (bar) bar.style.width = (tumblerProgress(t, now) * 100).toFixed(2) + '%';
    if (tm) {
      const stg = tumblerStage(t, now);
      const what = stg ? `${GRITS[stg.gritId].name} ${stg.index + 1}/${stg.count}` : (GRITS[t.gritId] || GRITS.coarse).name;
      tm.textContent = `${fmtTime(t.startedAt + t.duration - now)} · ${what}`;
    }
  });
}

function renderLoadControls() {
  cleanLoads();
  if (state.coins < GRITS[ui.gritId].cost) ui.gritId = 'coarse';
  const ti = targetTumbler(), load = ti >= 0 ? loadOf(ti) : new Set();
  const cap = barrelCapacity(state), sel = load.size, grit = GRITS[ui.gritId];
  const canStart = canStartTumble(state, [...load], ui.gritId, ti);
  let risk = '';
  if (hasMagnifier(state) && sel) {
    const mods = getModifiers(state), rocks = state.bag.filter(r => load.has(r.uid));
    const avg = rocks.reduce((a, r) => a + crackChance(r, ui.gritId, mods), 0) / rocks.length;
    risk = `<span class="risk ${avg > 0.08 ? 'high' : ''}">crack risk ~${Math.round(avg * 100)}%</span>`;
  }
  const secs = Math.round(tumbleSeconds(state) * grit.durationMult);
  const label = ti < 0 ? 'All tumblers are busy' : !sel ? 'Pick rocks to tumble'
    : `Start ${state.tumblers.length > 1 ? `Tumbler ${ti + 1}` : 'tumbling'} · ${secs}s${grit.cost ? ` · ${grit.cost} coins` : ''}`;
  const pityLeft = CONFIG.pityTumbles - state.pity;
  $('#tumblerControls').innerHTML = `
    <div class="label">Grit</div>
    <div class="grits">${Object.entries(GRITS).map(([gid, g]) => `
      <button class="grit ${ui.gritId === gid ? 'active' : ''}" data-action="grit" data-grit="${gid}" ${state.coins < g.cost ? 'disabled' : ''}>
        <i class="${gid}"></i><b>${g.name}</b><span>${g.blurb}</span>
        <em class="cost">${g.cost ? g.cost + ' coins' : 'free'}</em>
      </button>`).join('')}
    </div>
    <div class="load-row">
      <span>Barrel: <b>${sel}/${cap}</b> rocks ${risk}</span>
      <button class="btn small" data-action="autofill" ${state.bag.length && ti >= 0 ? '' : 'disabled'}>Auto-fill</button>
    </div>
    <button class="btn primary block big" data-action="start" ${canStart ? '' : 'disabled'}><span>${label}</span></button>
    ${pityLeft <= 3 ? `<p class="sub center">✦ Feeling lucky… a Rare or better is guaranteed within ${pityLeft} tumble${pityLeft > 1 ? 's' : ''}.</p>` : ''}`;
}

function renderWorkshop() {
  const rows = Object.entries(UPGRADES).map(([id, u]) => {
    const lvl = upgradeLevel(state, id), cost = upgradeCost(state, id);
    const cur = u.format(upgradeValue(state, id));
    const next = cost === null ? '' : ` → <em>${u.format(u.values[lvl + 1])}</em>`;
    const pips = u.values.map((_, i) => `<i class="${i <= lvl ? 'on' : ''}"></i>`).join('');
    const btn = cost === null ? '<span class="max">MAX</span>'
      : `<button class="btn small ${state.coins >= cost ? 'primary' : ''}" data-action="buy-upgrade" data-upgrade="${id}" ${state.coins < cost ? 'disabled' : ''}>${coinHTML(cost)}</button>`;
    return `<div class="upg"><div class="upg-info"><b>${u.name}</b><span>${cur}${next}</span><div class="pips">${pips}</div></div>${btn}</div>`;
  }).join('');
  $('#workshopPanel').innerHTML = `<h2><span>Workshop</span><span>Upgrades</span></h2>${rows}`;
}

function renderShelf() {
  const slots = shelfSlots(state), total = Math.max(slots, state.kept.length);
  const cells = [];
  for (let i = 0; i < total; i++) {
    const k = state.kept[i];
    if (!k) { cells.push(`<div class="shelf-slot empty" data-index="${i}"></div>`); continue; }
    const it = ITEMS[k.itemId];
    cells.push(`<div class="shelf-slot ${k.shiny ? 'shiny' : ''}" draggable="true" data-index="${i}" style="--rc:${RARITIES[it.rarity].color}"
      title="${it.name}${k.shiny ? ' (Shiny)' : ''} · ${FINISHES[k.finish].name} · ${k.value} coins">${itemSVG(k)}<button class="tile-sell" data-action="sell-kept" data-uid="${k.uid}">Sell ${k.value}</button></div>`);
  }
  let rows = '';
  for (let i = 0; i < cells.length; i += 4) rows += `<div class="shelf-row">${cells.slice(i, i + 4).join('')}</div>`;
  const locked = Object.entries(SOURCES).filter(([id, s]) => !state.unlocked[id] && s.unlock && s.unlock.type === 'shelfCount');
  const hint = locked.map(([, s]) =>
    `<div class="unlock-hint">Keep ${s.unlock.count} finds on your shelf to unlock <b>${s.name}</b> (${Math.min(state.kept.length, s.unlock.count)}/${s.unlock.count})</div>`).join('')
    || (state.kept.length >= slots ? '<div class="unlock-hint">Shelf full. Sell a find or expand it in the Workshop.</div>' : '');
  $('#shelfPanel').innerHTML = `
    <h2><span>Display Shelf</span><span>${state.kept.length}/${slots}</span></h2>
    <div class="shelf">${rows}</div>${hint}
    <p class="sub">Drag finds to rearrange. Hover one to sell it.</p>`;
}

function renderRequests() {
  const cards = state.requests.map((q, i) => {
    const it = ITEMS[q.itemId], have = requestMatches(state, q).length, ready = have >= q.qty;
    return `<div class="req ${ready ? 'ready' : ''}" style="--rc:${RARITIES[it.rarity].color}">
      <div class="req-art">${itemSVG({ itemId: q.itemId, finish: q.minFinish || 'smooth', seed: hashStr(q.itemId) })}</div>
      <div class="req-info"><b>${q.qty}× ${it.name}</b><span>${q.minFinish ? FINISHES[q.minFinish].name + ' or better' : 'Any finish'} · shelf ${Math.min(have, q.qty)}/${q.qty}</span></div>
      <div class="req-actions">
        <button class="btn small ${ready ? 'primary' : ''}" data-action="deliver" data-req="${i}" ${ready ? '' : 'disabled'} title="Deliver for ${q.reward} coins">${coinHTML(q.reward)}</button>
        <button class="req-skip" data-action="skip-req" data-req="${i}" title="Skip this request">✕</button>
      </div></div>`;
  }).join('');
  $('#requestsPanel').innerHTML = `<h2><span>Rock Requests</span><span>pays ${CONFIG.requests.payoutMult}×</span></h2>${cards}
    <p class="sub">Keep matching finds on your shelf, then deliver.</p>`;
}

// =====================================================================
// Modals: collection book, stats, settings
// =====================================================================
function openModal(name) { ui.modal = name; $('#modal').classList.add('show'); renderModal(); syncScrollLock(); }
function closeModal() { ui.modal = null; $('#modal').classList.remove('show'); syncScrollLock(); }
/** Lock page scrolling while the reveal or a popup covers it (no stray scrollbars behind overlays). */
function syncScrollLock() { document.documentElement.classList.toggle('overlay-open', !!document.querySelector('.overlay.show')); }
function renderModal() {
  const titles = { book: '📖 Collection Book', stats: '🏆 Stats & Achievements', settings: '⚙ Settings' };
  $('#modalTitle').textContent = titles[ui.modal];
  $('#modalBody').innerHTML = ui.modal === 'book' ? bookHTML() : ui.modal === 'stats' ? statsHTML() : settingsHTML();
}

function bookHTML() {
  const sets = SETS.map(set => {
    const p = setProgress(state, set), done = p.have >= p.need;
    return `<div class="set ${done ? 'done' : ''}"><div class="set-top"><b>${set.name}</b><em>${done ? '✓ Active' : `${p.have}/${p.need}`}</em></div>
      <span>${set.desc}</span><div class="set-prog"><i style="width:${(p.have / p.need) * 100}%"></i></div></div>`;
  }).join('');
  const tabs = Object.entries(SOURCES).map(([id, s]) => {
    const ids = sourceItems(id), n = ids.filter(x => state.discovered[x]).length;
    return `<button class="tab ${ui.bookTab === id ? 'active' : ''}" data-action="book-tab" data-source="${id}">${s.name}<small>${n}/${ids.length}</small></button>`;
  }).join('');
  const entries = sourceItems(ui.bookTab).sort((a, b) => rarityIdx(a) - rarityIdx(b)).map(id => {
    const it = ITEMS[id], found = state.discovered[id], shiny = state.discoveredShiny[id];
    return `<div class="entry ${found ? '' : 'unknown'}" style="--rc:${RARITIES[it.rarity].color}">
      <span class="shiny-star ${shiny ? 'on' : ''}" title="${shiny ? 'Shiny found!' : 'Shiny not found yet'}">✦</span>
      <div class="entry-art ${shiny ? 'shiny' : ''}">${itemSVG({ itemId: id, finish: found ? 'polished' : 'smooth', seed: hashStr(id) })}</div>
      <div class="entry-name">${found ? it.name : '???'}</div>
      <div class="entry-meta"><span class="r">${RARITIES[it.rarity].name}</span>${found ? ` · found ×${found}` : ''}</div>
      ${found ? `<p>${it.flavor}</p>` : ''}
    </div>`;
  }).join('');
  return `<div class="book-summary">Discovered <b>${Object.keys(state.discovered).length}/${COLLECTIBLE_IDS.length}</b> · Shinies <b>${Object.keys(state.discoveredShiny).length}</b></div>
    <h3>Collection sets</h3><div class="sets">${sets}</div>
    <div class="tabs book-tabs">${tabs}</div>
    <div class="book-grid">${entries}</div>`;
}

function statsHTML() {
  const st = state.stats;
  const tiles = [
    ['Tumbles', st.tumbles], ['Rocks tumbled', st.rocksTumbled], ['Coins earned', st.coinsEarned],
    ['Discovered', `${Object.keys(state.discovered).length}/${COLLECTIBLE_IDS.length}`], ['Shinies', st.shinies],
    ['Cracked', st.cracked], ['Combos', st.combos], ['Requests filled', st.requestsFilled], ['Lucky Rocks', st.luckyClaimed],
    ...RARITY_ORDER.map(r => [`${RARITIES[r].name} finds`, st.rarityFound[r]]),
  ].map(([k, v]) => `<div class="stat"><small>${k}</small><b>${v}</b></div>`).join('');
  const b = st.bestFind;
  const best = b ? `<div class="best"><div class="best-art ${b.shiny ? 'shiny' : ''}">${itemSVG(b)}</div>
    <div><small>Best find ever</small><b>${b.shiny ? 'Shiny ' : ''}${ITEMS[b.itemId].name}</b><span>${FINISHES[b.finish].name} · ${coinHTML(b.value)}</span></div></div>` : '';
  const got = Object.keys(state.achievements).length;
  const achs = ACHIEVEMENTS.map(a => {
    const on = state.achievements[a.id];
    return `<div class="ach ${on ? 'on' : ''}"><span>${on ? '🏆' : '🔒'}</span><div><b>${a.name}</b><small>${a.desc}</small></div></div>`;
  }).join('');
  return `<h3>Stats</h3><div class="stat-grid">${tiles}</div>${best ? `<h3>Best find</h3>${best}` : ''}
    <h3>Achievements · ${got}/${ACHIEVEMENTS.length}</h3><div class="achs">${achs}</div>`;
}

function settingsHTML() {
  const s = state.settings;
  return `
    <div class="setting"><span>Volume</span><input type="range" min="0" max="1" step="0.05" value="${s.volume}" data-setting="volume"></div>
    <div class="setting"><span>Sound effects</span><label class="switch"><input type="checkbox" data-setting="sound" ${s.muted ? '' : 'checked'}><i></i></label></div>
    <div class="setting"><span>Reduced motion<small>Fewer particles, no shaking or flashes</small></span>
      <label class="switch"><input type="checkbox" data-setting="reducedMotion" ${s.reducedMotion ? 'checked' : ''}><i></i></label></div>
    <div class="setting"><span>Reveal speed<small>How long rare finds build up before flipping</small></span>
      <div class="seg">${Object.keys(CONFIG.revealSpeeds).map(k => `<button data-action="reveal-speed" data-speed="${k}" class="${s.revealSpeed === k ? 'on' : ''}">${cap1(k)}</button>`).join('')}</div></div>
    <div class="setting"><span>Save data<small>Progress saves automatically in this browser</small></span><button class="btn small" data-action="reset">Reset save</button></div>`;
}

$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
$('#modal').addEventListener('input', e => {
  if (e.target.dataset.setting !== 'volume') return;
  state.settings.volume = Number(e.target.value);
  Sound.setVolume(state.settings.volume);
  Store.save(state);
});
$('#modal').addEventListener('change', e => {
  const k = e.target.dataset.setting;
  if (k === 'sound') { state.settings.muted = !e.target.checked; Sound.setMuted(state.settings.muted); renderHeader(); }
  else if (k === 'reducedMotion') { state.settings.reducedMotion = e.target.checked; applyMotion(); }
  else return;
  Store.save(state);
});

// =====================================================================
// Actions (event delegation via data-action)
// =====================================================================
const actions = {
  dig() {
    if (ui.digging || !canDig(state, state.currentSource)) return;
    ui.digging = true; ui.digStart = performance.now();
    Sound.dig();
    renderSource();
    setTimeout(() => {
      ui.digging = false;
      const rock = digRock(state, state.currentSource);
      if (rock) {
        ui.popUid = rock.uid;
        addToTarget(rock.uid);
        Sound.clack(); Sound.clack();
        afterChange();
      }
      render();
    }, CONFIG.digSeconds * 1000);
  },
  daily() {
    const rock = claimDaily(state);
    if (!rock) return;
    ui.popUid = rock.uid;
    addToTarget(rock.uid);
    Sound.sparkle(8);
    toast('A Lucky Rock! Double luck, half the cracks.');
    afterChange(); render();
  },
  source(el) {
    const id = el.dataset.source;
    if (!state.unlocked[id] || id === state.currentSource) return;
    state.currentSource = id;
    if (ui.freshTab === id) ui.freshTab = null;
    Sound.select(); Store.save(state); render();
  },
  'buy-source'(el) {
    const id = el.dataset.source;
    if (!buySource(state, id)) return;
    state.currentSource = id;
    Sound.buy(); Sound.fanfare();
    banner('NEW LOCATION!', '#8fe3e8', '#5ad1ffaa');
    Particles.confetti(innerWidth / 2, innerHeight * 0.3, 120);
    toast(`Welcome to the ${SOURCES[id].name}!`);
    afterChange(); render();
  },
  'toggle-rock'(el) {
    const ti = targetTumbler();
    if (ti < 0) { toast('All tumblers are busy.'); return; }
    const uid = Number(el.dataset.uid), load = loadOf(ti), li = loadedIn(uid);
    if (li === ti) load.delete(uid);
    else if (load.size < barrelCapacity(state)) { if (li >= 0) loadOf(li).delete(uid); load.add(uid); } // takes it from another tumbler
    else { toast(`The barrel fits ${barrelCapacity(state)} rocks. Upgrade it in the Workshop!`); return; }
    Sound.select(); renderSource(); renderTumblers();
  },
  autofill() {
    // With the magnifier, best rocks first; otherwise bag order.
    const rocks = hasMagnifier(state) ? [...state.bag].sort((a, b) => b.quality - a.quality) : state.bag;
    const ti = targetTumbler();
    if (ti < 0) return;
    const load = loadOf(ti);
    load.clear();
    for (const r of rocks) {
      if (load.size >= barrelCapacity(state)) break;
      if (loadedIn(r.uid) < 0) load.add(r.uid); // don't steal rocks loaded in another tumbler
    }
    Sound.select(); renderSource(); renderTumblers();
  },
  grit(el) { ui.gritId = el.dataset.grit; Sound.select(); renderLoadControls(); },
  target(el) {
    const i = Number(el.dataset.tumbler);
    if (!state.tumblers[i] || state.tumblers[i].status !== 'idle' || i === targetTumbler()) return;
    ui.target = i;
    Sound.select(); renderSource(); renderTumblers();
  },
  start(el) {
    // Main Start button loads the outlined tumbler; a machine's own Start button names its tumbler.
    const ti = el.dataset.tumbler !== undefined ? Number(el.dataset.tumbler) : targetTumbler();
    if (ti < 0 || startTumble(state, [...loadOf(ti)], ui.gritId, Date.now(), ti) < 0) return;
    delete ui.loads[ti];
    Sound.pop();
    afterChange(); render();
  },
  open(el) {
    if (!openTumbler(state, Number(el.dataset.tumbler), Date.now())) return;
    Sound.pop();
    Store.save(state); // no achievement check until collect, so nothing is spoiled
    render();
    showReveal();
  },
  'sell-kept'(el) {
    if (!sellKept(state, Number(el.dataset.uid))) return;
    Sound.coin(); bumpCoins(); afterChange(); render();
  },
  'buy-upgrade'(el) {
    const id = el.dataset.upgrade, rect = el.getBoundingClientRect();
    if (!buyUpgrade(state, id)) return;
    Sound.buy();
    Particles.burst(rect.left + rect.width / 2, rect.top + rect.height / 2, { count: 24, colors: ['#ffd86b', '#fff3c4'], speed: 4 });
    toast(`${UPGRADES[id].name}: ${UPGRADES[id].format(upgradeValue(state, id))}`);
    afterChange(); render();
  },
  deliver(el) {
    const reward = deliverRequest(state, Number(el.dataset.req));
    if (!reward) return;
    Sound.buy(); bumpCoins();
    toast(`Delivered! +${reward} coins`);
    afterChange(); render();
  },
  'skip-req'(el) { skipRequest(state, Number(el.dataset.req)); Sound.select(); Store.save(state); renderRequests(); },
  modal(el) { openModal(el.dataset.modal); },
  'close-modal'() { closeModal(); },
  'book-tab'(el) { ui.bookTab = el.dataset.source; renderModal(); },
  'reveal-speed'(el) { state.settings.revealSpeed = el.dataset.speed; Store.save(state); renderModal(); },
  mute() {
    state.settings.muted = !state.settings.muted;
    Sound.setMuted(state.settings.muted);
    Store.save(state); renderHeader();
    if (ui.modal === 'settings') renderModal();
  },
  reset() {
    if (!confirm('Erase your save and start over?')) return;
    Store.clear(); location.reload();
  },
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (el && !el.disabled && actions[el.dataset.action]) actions[el.dataset.action](el, e);
});
document.addEventListener('pointerdown', () => Sound.unlock(), { capture: true });

// ---------- shelf drag & drop ----------
const shelfEl = $('#shelfPanel');
shelfEl.addEventListener('dragstart', e => {
  const s = e.target.closest('.shelf-slot[draggable]');
  if (!s) return;
  ui.dragFrom = Number(s.dataset.index);
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', s.dataset.index);
  s.classList.add('dragging');
});
shelfEl.addEventListener('dragover', e => {
  const s = e.target.closest('.shelf-slot');
  if (!s || ui.dragFrom === null) return;
  e.preventDefault();
  $$('.shelf-slot.drop', shelfEl).forEach(x => x !== s && x.classList.remove('drop'));
  s.classList.add('drop');
});
shelfEl.addEventListener('drop', e => {
  const s = e.target.closest('.shelf-slot');
  if (!s || ui.dragFrom === null) return;
  e.preventDefault();
  moveKept(state, ui.dragFrom, Number(s.dataset.index));
  ui.dragFrom = null;
  Sound.clack();
  Store.save(state);
  renderShelf();
});
shelfEl.addEventListener('dragend', () => {
  ui.dragFrom = null;
  $$('.shelf-slot', shelfEl).forEach(x => x.classList.remove('dragging', 'drop'));
});

// =====================================================================
// Reveal
// =====================================================================
const revealSpeed = () => CONFIG.revealSpeeds[state.settings.revealSpeed] || CONFIG.revealSpeeds.normal;

function showReveal() {
  $('#reveal').classList.add('show'); syncScrollLock();
  ui.comboShown = state.reveal.every(r => r.revealed);
  $('#cards').innerHTML = state.reveal.map((r, i) => {
    const hint = !r.cracked && rarityIdx(r.itemId) >= 3 ? 'hint' : '';
    const fin = r.cracked ? '' : 'f-' + r.finish;
    return `<div class="card ${hint} ${fin}" data-i="${i}" style="--i:${i}">
      <div class="rays-wrap"><div class="rays"></div></div>
      <div class="card-shake"><div class="card-inner">
        <div class="card-face card-back">${rockSVG(r.seed, ['#6b5a4c', '#5d5047', '#74624f'])}<div class="q">?</div><div class="tap">Click to rinse</div></div>
        <div class="card-face card-front"></div>
      </div></div>
    </div>`;
  }).join('');
  state.reveal.forEach((r, i) => { if (r.revealed) fillFront(i, true); });
  updateRevealFooter();
}

function fillFront(i, instant = false) {
  const r = state.reveal[i], it = ITEMS[r.itemId];
  const rarity = r.cracked ? 'cracked' : it.rarity;
  const card = $(`#cards .card[data-i="${i}"]`);
  card.style.setProperty('--rc', r.cracked ? '#8d867e' : RARITIES[it.rarity].color);
  card.classList.add('r-' + rarity);
  if (['epic', 'legendary'].includes(rarity) || r.shiny) card.classList.add('big');
  if (r.isNew) card.insertAdjacentHTML('beforeend', '<div class="new-badge">NEW!</div>');
  const wanted = !r.cracked && wantedByRequest(state, r);
  card.querySelector('.card-front').innerHTML = `
    <div class="rarity-tag">${r.cracked ? 'Cracked!' : RARITIES[it.rarity].name}</div>
    <div class="art ${r.shiny ? 'shiny' : ''}">${itemSVG(r)}</div>
    <div class="name">${r.shiny ? 'Shiny ' : ''}${it.name}</div>
    <div class="tags">${r.cracked ? '<span>Broke in the barrel</span>' : `<span>${FINISHES[r.finish].name}</span>`}${r.shiny ? '<span class="shiny-tag">✦ Shiny</span>' : ''}${wanted ? '<span class="req-tag">Requested!</span>' : ''}</div>
    <p class="flavor">${it.flavor}</p>
    <div class="value"><i class="coin-icon"></i>${r.value}</div>
    <div class="choice"><button data-keep="1" class="${r.keep ? 'on' : ''}">Keep</button><button data-keep="0" class="${r.keep ? '' : 'on'}">Sell</button></div>`;
  if (instant) {
    card.style.animation = 'none';
    card.querySelector('.card-inner').style.transition = 'none';
    card.classList.add('flipped');
  }
}

/** While charging, the card's glow climbs through the rarities, sometimes flickering one tier too high. */
function teaseGlow(card, rarity, ms) {
  const top = RARITY_ORDER.indexOf(rarity);
  const steps = RARITY_ORDER.slice(1, top + 1);
  if (top >= 2 && top <= 3 && Math.random() < 0.35) steps.push(RARITY_ORDER[top + 1], rarity); // near miss!
  const dt = ms / (steps.length + 1);
  steps.forEach((r, k) => setTimeout(() => card.style.setProperty('--glow', RARITIES[r].color + 'cc'), dt * (k + 1)));
}

function revealCard(i) {
  const r = state.reveal && state.reveal[i];
  if (!r || r.revealed || ui.revealing.has(i)) return Promise.resolve();
  ui.revealing.add(i);
  const card = $(`#cards .card[data-i="${i}"]`);
  const rarity = r.cracked ? null : resultRarity(r);
  const base = r.cracked ? 450 : RARITIES[rarity].chargeMs + (r.shiny ? 300 : 0);
  const chargeMs = Math.round(base * revealSpeed().charge);
  if (chargeMs > 0) {
    card.style.setProperty('--cd', chargeMs + 'ms');
    card.classList.add('charging');
    if (chargeMs >= 500) Sound.charge(chargeMs);
    if (rarity && chargeMs >= 400) teaseGlow(card, rarity, chargeMs);
  }
  return sleep(chargeMs).then(() => {
    card.classList.remove('charging');
    fillFront(i);
    Sound.flip();
    card.classList.add('flipped');
    r.revealed = true;
    ui.revealing.delete(i);
    Store.save(state);
    updateRevealFooter();
    if (state.reveal.every(x => x.revealed)) maybeCombo(r);
    return sleep(260).then(() => revealEffects(card, r));
  });
}

function resultRarity(r) { return ITEMS[r.itemId].rarity; }

function revealEffects(card, r) {
  const rect = card.getBoundingClientRect();
  const x = rect.left + rect.width / 2, y = rect.top + rect.height * 0.33;
  const rarity = r.cracked ? 'cracked' : resultRarity(r);
  const C = RARITIES[r.cracked ? 'common' : rarity].color;
  switch (rarity) {
    case 'cracked':
      Sound.crumble();
      Particles.burst(x, y, { count: 26, colors: ['#8a8178', '#6b635b', '#a79c90'], type: 'dust', speed: 3.5 });
      break;
    case 'common':
      Sound.clink(1);
      Particles.burst(x, y, { count: 10, colors: ['#e6ddd0', '#bdb6aa'], type: 'dust', speed: 2.5 });
      break;
    case 'uncommon':
      Sound.clink(1.15); setTimeout(() => Sound.clink(1.5), 90);
      Particles.burst(x, y, { count: 20, colors: [C, '#c9ffd0'], speed: 3.5 });
      break;
    case 'rare':
      Sound.clink(1.3); Sound.sparkle(6);
      Particles.burst(x, y, { count: 40, colors: [C, '#cfe6ff', '#ffffff'], speed: 5.5 });
      break;
    case 'epic':
      Sound.whoosh(); Sound.sparkle(9, 1, 0.1);
      Particles.burst(x, y, { count: 80, colors: [C, '#e8d6ff', '#ffffff'], speed: 7.5 });
      shake();
      break;
    case 'legendary':
      flash(); Sound.fanfare();
      Particles.burst(x, y, { count: 70, colors: [C, '#fff3c4', '#ffffff'], speed: 9 });
      Particles.confetti(x, rect.top, 170);
      shake();
      banner('LEGENDARY!', '#ffcf5c', '#ffbf3caa');
      break;
  }
  if (r.shiny) {
    setTimeout(() => {
      Sound.sparkle(12, 1.5);
      Particles.burst(x, y, { count: 60, colors: ['#ff8fb1', '#ffe28a', '#8affc1', '#8fd0ff', '#d49bff'], speed: 7 });
      banner('✦ SHINY ✦', '#ffffff', '#c9a6ffcc');
    }, rarity === 'legendary' ? 1900 : 450);
  }
}

function maybeCombo(lastCard) {
  if (ui.comboShown) return;
  const c = revealCombo(state.reveal);
  if (c.count < 2) return;
  ui.comboShown = true;
  const bigLast = lastCard.shiny || (!lastCard.cracked && resultRarity(lastCard) === 'legendary');
  setTimeout(() => {
    const words = { 2: 'DOUBLE FIND!', 3: 'TRIPLE FIND!' };
    banner(words[c.count] || `${c.count}× MEGA FIND!`, '#7ee0ff', '#4fc3ffaa');
    Sound.sparkle(10, 1.2);
    Particles.burst(innerWidth / 2, innerHeight * 0.2, { count: 60, colors: ['#7ee0ff', '#ffffff', '#ffd86b'], speed: 7 });
  }, bigLast ? 2600 : 900);
}

async function revealNext() {
  const i = state.reveal.findIndex((r, idx) => !r.revealed && !ui.revealing.has(idx));
  if (i >= 0) await revealCard(i);
}
async function revealAll() {
  if (ui.autoRevealing) return;
  ui.autoRevealing = true;
  updateRevealFooter();
  while (state.reveal && state.reveal.some((r, idx) => !r.revealed && !ui.revealing.has(idx))) {
    await revealNext();
    await sleep(revealSpeed().gap);
  }
  ui.autoRevealing = false;
  updateRevealFooter();
}

function updateRevealFooter() {
  if (!state.reveal) return;
  const left = state.reveal.filter(r => !r.revealed).length;
  const f = $('#revealFooter');
  refreshKeepButtons();
  const slots = shelfSlots(state);
  const note = shelfFree(state) === 0
    ? `<div class="shelf-note">Your shelf is full (${state.kept.length}/${slots}), so finds can't be kept right now.
        Close this, sell finds from the shelf (hover → Sell) or buy <b>Shelf Expansion</b> in the Workshop, then open your next barrel.</div>`
    : '';
  if (left > 0) {
    f.innerHTML = `${note}<button class="btn primary" data-reveal="next" ${ui.autoRevealing ? 'disabled' : ''}><span>Reveal next</span></button>
      <button class="btn" data-reveal="all" ${ui.autoRevealing ? 'disabled' : ''}><span>Reveal all (${left})</span></button>`;
    return;
  }
  const sell = state.reveal.filter(r => !r.keep), keep = state.reveal.filter(r => r.keep);
  const coins = sell.reduce((a, r) => a + r.value, 0), combo = revealCombo(state.reveal).bonus;
  const room = shelfFree(state) - keep.length;
  f.innerHTML = `${note}<div class="summary">${sell.length ? `Sell <b>${sell.length}</b> for <b>${coins}</b> coins` : 'Selling nothing'} · Keep <b>${keep.length}</b>
      ${combo ? ` · <b class="combo">+${combo} combo bonus</b>` : ''} · shelf space left <b>${Math.max(0, room)}</b></div>
    <button class="btn primary big" data-reveal="collect" id="collectBtn"><span>Collect</span></button>`;
}

/** Keep buttons say "Shelf full" when there's no room left for another kept find. */
function refreshKeepButtons() {
  const room = shelfFree(state) - state.reveal.filter(r => r.keep).length;
  $$('#cards .card').forEach(card => {
    const r = state.reveal[Number(card.dataset.i)], b = card.querySelector('[data-keep="1"]');
    if (!b || !r) return;
    const full = !r.keep && room <= 0;
    b.classList.toggle('full', full);
    b.textContent = full ? 'Shelf full' : 'Keep';
    b.title = full ? 'Your shelf is full. Sell a find from it, or buy Shelf Expansion in the Workshop.' : '';
  });
}

$('#reveal').addEventListener('click', e => {
  const keepBtn = e.target.closest('[data-keep]');
  if (keepBtn) {
    const i = Number(keepBtn.closest('.card').dataset.i);
    if (!setKeep(state, i, keepBtn.dataset.keep === '1')) { toast('Your shelf is full. Sell a find from it first.'); return; }
    keepBtn.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === keepBtn));
    Sound.select(); Store.save(state); updateRevealFooter();
    return;
  }
  const rb = e.target.closest('[data-reveal]');
  if (rb) {
    if (rb.dataset.reveal === 'next') revealNext();
    else if (rb.dataset.reveal === 'all') revealAll();
    else if (rb.dataset.reveal === 'collect') collect();
    return;
  }
  const card = e.target.closest('.card');
  if (card && !ui.autoRevealing) revealCard(Number(card.dataset.i));
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && ui.modal) { closeModal(); return; }
  if (!state.reveal || (e.key !== ' ' && e.key !== 'Enter')) return;
  e.preventDefault();
  Sound.unlock();
  if (state.reveal.some(r => !r.revealed)) { if (!ui.autoRevealing) revealNext(); }
  else collect();
});

function collect() {
  if (!state.reveal || state.reveal.some(r => !r.revealed)) return;
  const btn = $('#collectBtn');
  const from = btn ? btn.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 };
  const res = finalizeReveal(state);
  const newly = checkUnlocks(state);
  afterChange();
  $('#reveal').classList.remove('show'); syncScrollLock();
  render();
  if (res.coins > 0) flyCoins(from, Math.min(14, 3 + Math.ceil(res.coins / 8)));
  else ui.displayCoins = state.coins;
  if (res.combo) toast(`Combo bonus +${res.combo} coins!`);
  else if (res.kept) toast(`${res.kept} find${res.kept > 1 ? 's' : ''} added to your shelf`);
  if (newly.length) {
    ui.freshTab = newly[0];
    setTimeout(() => {
      banner('NEW LOCATION!', '#8fe3e8', '#5ad1ffaa');
      Sound.fanfare();
      Particles.confetti(innerWidth / 2, innerHeight * 0.3, 120);
      toast(`Unlocked: ${newly.map(id => SOURCES[id].name).join(', ')}! Pick it under Rock Source.`);
      render();
    }, 900);
  }
}

function flyCoins(fromRect, n) {
  const to = $('#coins .coin-icon').getBoundingClientRect();
  const sx = fromRect.left + fromRect.width / 2, sy = fromRect.top + fromRect.height / 2;
  const startCoins = ui.displayCoins, target = state.coins;
  ui.coinsHeld = true;
  let landed = 0;
  for (let k = 0; k < n; k++) {
    const c = document.createElement('i');
    c.className = 'coin-icon fly-coin';
    document.body.appendChild(c);
    const mx = sx + (Math.random() - 0.5) * 160, my = sy - 60 - Math.random() * 120;
    const anim = c.animate([
      { transform: `translate(${sx - 11}px,${sy - 11}px) scale(.6)`, opacity: 0 },
      { transform: `translate(${mx - 11}px,${my - 11}px) scale(1.1)`, opacity: 1, offset: 0.35 },
      { transform: `translate(${to.left}px,${to.top}px) scale(.9)`, opacity: 1 },
    ], { duration: 650 + k * 55, easing: 'cubic-bezier(.5,0,.6,1)', delay: k * 25 });
    anim.onfinish = () => {
      c.remove();
      landed++;
      Sound.coin();
      ui.displayCoins = Math.round(lerp(startCoins, target, landed / n));
      $('#coinVal').textContent = ui.displayCoins;
      bumpCoins();
      if (landed === n) ui.coinsHeld = false;
    };
  }
}
function bumpCoins() { restartClass($('#coins'), 'bump'); }
