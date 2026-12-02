'use strict';
// =====================================================================
// GAME LOGIC: pure rules on the save state, no DOM (→ src/game/*.ts later).
// =====================================================================
const rand = Math.random;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const randInt = (a, b) => a + Math.floor(rand() * (b - a + 1));

function weightedPick(weights) {
  let total = 0;
  for (const k in weights) total += weights[k];
  let r = rand() * total;
  for (const k in weights) { r -= weights[k]; if (r < 0) return k; }
  return Object.keys(weights).pop();
}

const rarityIdx = itemId => RARITY_ORDER.indexOf(ITEMS[itemId].rarity);
const isRarePlus = r => !r.cracked && rarityIdx(r.itemId) >= 2;
const finishOk = (finish, min) => !min || FINISH_ORDER.indexOf(finish) >= FINISH_ORDER.indexOf(min);

// ---------- state ----------
function newState(now = Date.now()) {
  return {
    version: CONFIG.saveVersion,
    coins: CONFIG.startingCoins,
    nextUid: 1,
    bag: [],                         // [{uid, source, seed, quality, lucky}]
    tumblers: [{ status: 'idle' }],  // each: idle | {status:'running', startedAt, duration, gritId, rockCount, results}
    reveal: null,                    // results being revealed (survives reloads)
    kept: [],                        // shelf, in display order: [{uid, itemId, finish, shiny, seed, value}]
    discovered: {},                  // itemId -> times found
    discoveredShiny: {},             // itemId -> true
    unlocked: { backyard: true },
    currentSource: 'backyard',
    upgrades: Object.fromEntries(Object.keys(UPGRADES).map(k => [k, 0])),
    pity: 0,                         // tumbles since the last Rare+
    requests: [],
    lastDaily: null,                 // 'YYYY-MM-DD'
    achievements: {},                // id -> timestamp
    settings: { muted: false, volume: 0.8, reducedMotion: false, revealSpeed: 'normal' },
    stats: {
      tumbles: 0, rocksTumbled: 0, coinsEarned: 0, cracked: 0, shinies: 0, combos: 0,
      requestsFilled: 0, luckyClaimed: 0, bestFind: null, startedAt: now,
      rarityFound: Object.fromEntries(RARITY_ORDER.map(r => [r, 0])),
    },
  };
}

/** Upgrade an older save to the current shape; returns null if unusable. */
function migrateSave(data) {
  if (!data || typeof data !== 'object') return null;
  if (data.version === 1) {
    data.tumblers = [data.tumbler || { status: 'idle' }];
    delete data.tumbler;
    data.version = 2;
  }
  if (data.version !== CONFIG.saveVersion) return null;
  const base = newState();
  const s = {
    ...base, ...data,
    settings: { ...base.settings, ...data.settings },
    upgrades: { ...base.upgrades, ...data.upgrades },
    unlocked: { ...base.unlocked, ...data.unlocked },
    stats: { ...base.stats, ...data.stats, rarityFound: { ...base.stats.rarityFound, ...(data.stats || {}).rarityFound } },
  };
  if (!SOURCES[s.currentSource] || !s.unlocked[s.currentSource]) s.currentSource = 'backyard';
  syncTumblers(s);
  refillRequests(s);
  return s;
}

// ---------- upgrades ----------
const upgradeLevel = (s, id) => s.upgrades[id] || 0;
const upgradeValue = (s, id) => UPGRADES[id].values[upgradeLevel(s, id)];
function upgradeCost(s, id) { const c = UPGRADES[id].costs[upgradeLevel(s, id)]; return c === undefined ? null : c; }
function buyUpgrade(s, id) {
  const cost = upgradeCost(s, id);
  if (cost === null || s.coins < cost) return false;
  s.coins -= cost;
  s.upgrades[id] = upgradeLevel(s, id) + 1;
  syncTumblers(s);
  return true;
}
function syncTumblers(s) { while (s.tumblers.length < upgradeValue(s, 'tumblers')) s.tumblers.push({ status: 'idle' }); }
const barrelCapacity = s => upgradeValue(s, 'barrel');
const tumbleSeconds = s => (CONFIG.devFast ? 2 : upgradeValue(s, 'motor'));
const shelfSlots = s => upgradeValue(s, 'shelf');
const hasMagnifier = s => upgradeValue(s, 'magnifier') > 0;
const allUpgradesMaxed = s => Object.keys(UPGRADES).every(id => upgradeCost(s, id) === null);

// ---------- sets & modifiers ----------
function setProgress(s, set) {
  if (set.shinies) return { have: Math.min(set.shinies, Object.keys(s.discoveredShiny).length), need: set.shinies };
  return { have: set.items.filter(id => s.discovered[id]).length, need: set.items.length };
}
function completedSets(s) { return SETS.filter(set => { const p = setProgress(s, set); return p.have >= p.need; }); }
function getModifiers(s) {
  const m = { value: 1, luck: 1, crack: 1, shiny: 1 };
  for (const set of completedSets(s)) for (const k in set.bonus) m[k] += set.bonus[k];
  return m;
}

// ---------- sources ----------
function sourceUnlockCost(id) { const u = SOURCES[id].unlock; return u && u.type === 'coins' ? u.cost : null; }
function buySource(s, id) {
  const cost = sourceUnlockCost(id);
  if (s.unlocked[id] || cost === null || s.coins < cost) return false;
  s.coins -= cost;
  s.unlocked[id] = true;
  return true;
}
/** Unlock sources whose free condition is met. Returns newly unlocked ids. */
function checkUnlocks(s) {
  const newly = [];
  for (const [id, src] of Object.entries(SOURCES)) {
    if (s.unlocked[id] || !src.unlock) continue;
    if (src.unlock.type === 'shelfCount' && s.kept.length >= src.unlock.count) { s.unlocked[id] = true; newly.push(id); }
  }
  return newly;
}

// ---------- rocks ----------
function makeRock(s, sourceId, { lucky = false } = {}) {
  const quality = lucky ? lerp(CONFIG.luckyRock.minQuality, 1, rand()) : rand();
  return { uid: s.nextUid++, source: sourceId, seed: Math.floor(rand() * 2 ** 31), quality, lucky };
}
function canDig(s, sourceId) {
  return !!s.unlocked[sourceId] && s.bag.length < CONFIG.bagSize && s.coins >= SOURCES[sourceId].digCost;
}
function digRock(s, sourceId) {
  if (!canDig(s, sourceId)) return null;
  s.coins -= SOURCES[sourceId].digCost;
  const rock = makeRock(s, sourceId);
  s.bag.push(rock);
  return rock;
}
function todayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const dailyAvailable = (s, today = todayKey()) => s.lastDaily !== today;
function claimDaily(s, today = todayKey()) {
  if (!dailyAvailable(s, today) || s.bag.length >= CONFIG.bagSize) return null;
  const rock = makeRock(s, s.currentSource, { lucky: true });
  s.bag.push(rock);
  s.lastDaily = today;
  s.stats.luckyClaimed++;
  return rock;
}
const qualityStars = q => clamp(1 + Math.floor(q * 5), 1, 5);

// ---------- rolling ----------
function crackChance(rock, gritId, mods = { crack: 1 }) {
  const g = GRITS[gritId];
  let c = (g.crackBase + g.crackRoughness * (1 - rock.quality) ** 2) * mods.crack;
  if (rock.lucky) c *= CONFIG.luckyRock.crackMult;
  return c;
}
function rollRarity(source, quality, luckMult = 1, minIdx = 0) {
  const w = {};
  RARITY_ORDER.forEach((r, i) => {
    if (i < minIdx) return;
    let x = source.rarityWeights[r];
    if (i >= 2) x *= lerp(CONFIG.qualityLuck.min, CONFIG.qualityLuck.max, quality) * luckMult;
    w[r] = x;
  });
  return weightedPick(w);
}
function rollResult(rock, gritId, mods, { minRarity = 0, noCrack = false } = {}) {
  if (!noCrack && rand() < crackChance(rock, gritId, mods)) {
    return { itemId: CRACKED_ID, finish: 'rough', shiny: false, cracked: true, seed: rock.seed };
  }
  const source = SOURCES[rock.source];
  const luck = mods.luck * (rock.lucky ? CONFIG.luckyRock.luckMult : 1);
  const rarity = rollRarity(source, rock.quality, luck, minRarity);
  return {
    itemId: weightedPick(source.pool[rarity]),
    finish: weightedPick(GRITS[gritId].finishes),
    shiny: rand() < CONFIG.shinyChance * mods.shiny,
    cracked: false,
    seed: rock.seed,
  };
}
function resultValue(r, mods = { value: 1 }) {
  const base = ITEMS[r.itemId].value;
  const finish = r.cracked ? 1 : FINISHES[r.finish].mult;
  return Math.max(1, Math.round(base * finish * (r.shiny ? CONFIG.shinyMultiplier : 1) * mods.value));
}

// ---------- tumblers ----------
const idleTumblerIndex = s => s.tumblers.findIndex(t => t.status === 'idle');
function canStartTumble(s, uids, gritId, ti = idleTumblerIndex(s)) {
  return ti >= 0 && !!s.tumblers[ti] && s.tumblers[ti].status === 'idle' &&
    uids.length > 0 && uids.length <= barrelCapacity(s) && s.coins >= GRITS[gritId].cost;
}
// Results are rolled up front and stored, so reloading can't re-roll them,
// and offline progress is just "is now past startedAt + duration?".
/** Start tumbler `ti` (default: first idle one). Returns its index, or -1. */
function startTumble(s, uids, gritId, now, ti = idleTumblerIndex(s)) {
  if (!canStartTumble(s, uids, gritId, ti)) return -1;
  const grit = GRITS[gritId], mods = getModifiers(s);
  const rocks = s.bag.filter(r => uids.includes(r.uid));
  s.bag = s.bag.filter(r => !uids.includes(r.uid));
  s.coins -= grit.cost;
  const results = rocks.map(r => ({ ...rollResult(r, gritId, mods), uid: s.nextUid++ }));
  // Pity timer: after N-1 tumbles without a Rare+, this one is guaranteed one.
  if (!results.some(isRarePlus) && s.pity + 1 >= CONFIG.pityTumbles) {
    results[0] = { ...rollResult(rocks[0], gritId, mods, { minRarity: 2, noCrack: true }), uid: results[0].uid };
  }
  s.pity = results.some(isRarePlus) ? 0 : s.pity + 1;
  s.tumblers[ti] = {
    status: 'running', startedAt: now, duration: tumbleSeconds(s) * 1000 * grit.durationMult,
    gritId, rockCount: rocks.length, results,
  };
  s.stats.tumbles++;
  s.stats.rocksTumbled += rocks.length;
  return ti;
}
function tumblerProgress(t, now) { return t.status === 'running' ? clamp((now - t.startedAt) / t.duration, 0, 1) : 0; }
const tumblerDone = (t, now) => t.status === 'running' && now >= t.startedAt + t.duration;
function tumblerStage(t, now) {
  const stages = GRITS[t.gritId] && GRITS[t.gritId].stages;
  if (!stages) return null;
  const index = Math.min(stages.length - 1, Math.floor(tumblerProgress(t, now) * stages.length));
  return { index, count: stages.length, gritId: stages[index] };
}

// ---------- reveal ----------
const shelfFree = s => Math.max(0, shelfSlots(s) - s.kept.length);
const wantedByRequest = (s, r) => s.requests.some(q => q.itemId === r.itemId && finishOk(r.finish, q.minFinish));

function openTumbler(s, ti, now) {
  const t = s.tumblers[ti];
  if (s.reveal || !t || !tumblerDone(t, now)) return false;
  const mods = getModifiers(s);
  s.reveal = t.results.map(r => {
    const isNew = !r.cracked && !s.discovered[r.itemId];
    const value = resultValue(r, mods);
    if (r.cracked) s.stats.cracked++;
    else {
      s.discovered[r.itemId] = (s.discovered[r.itemId] || 0) + 1;
      s.stats.rarityFound[ITEMS[r.itemId].rarity]++;
      if (r.shiny) { s.stats.shinies++; s.discoveredShiny[r.itemId] = true; }
      if (!s.stats.bestFind || value > s.stats.bestFind.value) {
        s.stats.bestFind = { itemId: r.itemId, finish: r.finish, shiny: r.shiny, seed: r.seed, value };
      }
    }
    return {
      ...r, isNew, value, revealed: false,
      // Smart default: keep new finds, shinies, Rare+ and request matches; sell the rest.
      keep: !r.cracked && (isNew || r.shiny || rarityIdx(r.itemId) >= 2 || wantedByRequest(s, r)),
    };
  });
  // Only default-keep as many as fit on the shelf, most valuable first.
  const free = shelfFree(s);
  s.reveal.map((r, i) => i).filter(i => s.reveal[i].keep)
    .sort((a, b) => s.reveal[b].value - s.reveal[a].value)
    .forEach((i, n) => { if (n >= free) s.reveal[i].keep = false; });
  s.tumblers[ti] = { status: 'idle' };
  return true;
}

/** Toggle keep/sell on a revealed result. Returns false if the shelf has no room. */
function setKeep(s, i, keep) {
  const r = s.reveal[i];
  if (keep && !r.keep && s.reveal.filter(x => x.keep).length >= shelfFree(s)) return false;
  r.keep = keep;
  return true;
}

function revealCombo(reveal) {
  const hits = reveal.filter(isRarePlus);
  const bonus = hits.length >= 2
    ? Math.round(hits.reduce((a, r) => a + r.value, 0) * CONFIG.comboBonusPerExtra * (hits.length - 1)) : 0;
  return { count: hits.length, bonus };
}

function finalizeReveal(s) {
  if (!s.reveal) return { sold: 0, coins: 0, kept: 0, combo: 0 };
  let sold = 0, coins = 0, kept = 0;
  const combo = revealCombo(s.reveal).bonus;
  for (const r of s.reveal) {
    if (r.keep && s.kept.length < shelfSlots(s)) {
      s.kept.push({ uid: r.uid, itemId: r.itemId, finish: r.finish, shiny: r.shiny, seed: r.seed, value: r.value });
      kept++;
    } else { sold++; coins += r.value; }
  }
  coins += combo;
  if (combo) s.stats.combos++;
  s.coins += coins;
  s.stats.coinsEarned += coins;
  s.reveal = null;
  return { sold, coins, kept, combo };
}

// ---------- shelf ----------
function sellKept(s, uid) {
  const i = s.kept.findIndex(k => k.uid === uid);
  if (i < 0) return 0;
  const [k] = s.kept.splice(i, 1);
  s.coins += k.value;
  s.stats.coinsEarned += k.value;
  return k.value;
}
/** Drag-and-drop: swap with another item, or move to the end when dropped on an empty slot. */
function moveKept(s, from, to) {
  if (from === to || !s.kept[from]) return;
  if (to >= s.kept.length) s.kept.push(s.kept.splice(from, 1)[0]);
  else [s.kept[from], s.kept[to]] = [s.kept[to], s.kept[from]];
}

// ---------- requests ----------
function requestCandidates(s) {
  const ids = new Set();
  for (const [sid, src] of Object.entries(SOURCES)) {
    if (!s.unlocked[sid]) continue;
    for (const r in src.pool) if (CONFIG.requests.rarityWeights[r]) for (const id in src.pool[r]) ids.add(id);
  }
  const all = [...ids];
  const known = all.filter(id => s.discovered[id]);
  return known.length ? known : all.filter(id => ITEMS[id].rarity === 'common');
}
function generateRequest(s) {
  const taken = new Set(s.requests.map(q => q.itemId));
  let cands = requestCandidates(s).filter(id => !taken.has(id));
  if (!cands.length) cands = requestCandidates(s);
  const byRarity = {};
  for (const id of cands) (byRarity[ITEMS[id].rarity] = byRarity[ITEMS[id].rarity] || []).push(id);
  const w = {};
  for (const r in byRarity) w[r] = CONFIG.requests.rarityWeights[r];
  const rarity = weightedPick(w), list = byRarity[rarity];
  const itemId = list[Math.floor(rand() * list.length)];
  const [a, b] = CONFIG.requests.qty[rarity];
  const qty = randInt(a, b);
  const mf = weightedPick(CONFIG.requests.minFinish);
  const minFinish = mf === 'any' ? null : mf;
  const reward = Math.round(ITEMS[itemId].value * FINISHES[minFinish || 'smooth'].mult * qty * CONFIG.requests.payoutMult);
  return { id: s.nextUid++, itemId, qty, minFinish, reward };
}
function refillRequests(s) { while (s.requests.length < CONFIG.requests.slots) s.requests.push(generateRequest(s)); }
function requestMatches(s, q) {
  return s.kept.filter(k => k.itemId === q.itemId && finishOk(k.finish, q.minFinish)).sort((a, b) => a.value - b.value);
}
const canDeliver = (s, qi) => !!s.requests[qi] && requestMatches(s, s.requests[qi]).length >= s.requests[qi].qty;
function deliverRequest(s, qi) {
  if (!canDeliver(s, qi)) return 0;
  const q = s.requests[qi];
  const use = new Set(requestMatches(s, q).slice(0, q.qty).map(k => k.uid)); // cheapest matches first
  s.kept = s.kept.filter(k => !use.has(k.uid));
  s.coins += q.reward;
  s.stats.coinsEarned += q.reward;
  s.stats.requestsFilled++;
  s.requests.splice(qi, 1);
  refillRequests(s);
  return q.reward;
}
function skipRequest(s, qi) {
  if (!s.requests[qi]) return;
  s.requests.splice(qi, 1);
  refillRequests(s);
}

// ---------- achievements ----------
function checkAchievements(s) {
  const newly = [];
  for (const a of ACHIEVEMENTS) {
    if (!s.achievements[a.id] && a.check(s)) { s.achievements[a.id] = Date.now(); newly.push(a.id); }
  }
  return newly;
}
