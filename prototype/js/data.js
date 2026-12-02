'use strict';
// =====================================================================
// GAME DATA: everything tunable lives here (→ src/data/*.ts later).
// =====================================================================

const CONFIG = {
  startingCoins: 10,
  bagSize: 9,               // max rocks you can carry
  digSeconds: 0.7,          // time to find one rock
  shinyChance: 1 / 50,      // per non-cracked result (before set bonuses)
  shinyMultiplier: 5,       // value multiplier for shinies
  // A rock's hidden quality (0..1) scales Rare/Epic/Legendary odds by this range.
  qualityLuck: { min: 0.6, max: 1.4 },
  pityTumbles: 10,          // guarantee at least one Rare+ every N tumbles
  comboBonusPerExtra: 0.25, // 2 Rare+ in one barrel: +25% of their value, 3: +50%, ...
  luckyRock: { minQuality: 0.85, luckMult: 2, crackMult: 0.5 }, // daily free rock
  requests: {
    slots: 3,
    payoutMult: 3,          // reward = item value × finish × qty × this
    rarityWeights: { common: 5, uncommon: 4, rare: 2, epic: 1 },
    qty: { common: [2, 3], uncommon: [1, 2], rare: [1, 1], epic: [1, 1] },
    minFinish: { any: 3, smooth: 3, polished: 2 },
  },
  revealSpeeds: {
    normal:  { charge: 1,    gap: 500 },
    fast:    { charge: 0.45, gap: 250 },
    instant: { charge: 0,    gap: 90 },
  },
  devFast: false,           // set by ?fast: 2-second tumbles
  saveKey: 'rockTumbler.save.v1',
  saveVersion: 2,
};

const RARITIES = {
  //            display name      color       anticipation before the flip (ms)
  common:    { name: 'Common',    color: '#bdb6aa', chargeMs: 0 },
  uncommon:  { name: 'Uncommon',  color: '#72d17f', chargeMs: 250 },
  rare:      { name: 'Rare',      color: '#5aa9ff', chargeMs: 550 },
  epic:      { name: 'Epic',      color: '#b77cff', chargeMs: 950 },
  legendary: { name: 'Legendary', color: '#ffbf3c', chargeMs: 1600 },
};
const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

const FINISHES = {
  rough:    { name: 'Rough',         mult: 0.8 },
  smooth:   { name: 'Smooth',        mult: 1.0 },
  polished: { name: 'Polished',      mult: 1.5 },
  mirror:   { name: 'Mirror Polish', mult: 2.5 },
};
const FINISH_ORDER = ['rough', 'smooth', 'polished', 'mirror'];

// crack chance = (crackBase + crackRoughness × (1 − quality)²) × modifiers
const GRITS = {
  coarse: {
    name: 'Coarse', blurb: 'Safe shaping. Never fancy.', cost: 0, durationMult: 1,
    finishes: { rough: 50, smooth: 50 }, crackBase: 0.01, crackRoughness: 0,
  },
  medium: {
    name: 'Medium', blurb: 'Smooths things out.', cost: 2, durationMult: 1,
    finishes: { rough: 10, smooth: 60, polished: 30 }, crackBase: 0.015, crackRoughness: 0.1,
  },
  fine: {
    name: 'Fine Polish', blurb: 'Big shine. Rough rocks may crack!', cost: 5, durationMult: 1,
    finishes: { smooth: 30, polished: 55, mirror: 15 }, crackBase: 0.02, crackRoughness: 0.25,
  },
  cycle: {
    name: 'Full Cycle', blurb: 'Coarse → Medium → Fine. Slow, safe, shiny.', cost: 9, durationMult: 2.5,
    stages: ['coarse', 'medium', 'fine'],
    finishes: { polished: 55, mirror: 45 }, crackBase: 0.01, crackRoughness: 0.04,
  },
};

// values[level] is the effect; costs[level] is the price of the NEXT level.
const UPGRADES = {
  barrel:    { name: 'Bigger Barrel',    values: [3, 4, 5, 6],   costs: [60, 180, 450],  format: v => `${v} rocks per tumble` },
  motor:     { name: 'Faster Motor',     values: [10, 8, 6, 4],  costs: [80, 250, 650],  format: v => `${v}s per tumble` },
  tumblers:  { name: 'Extra Tumbler',    values: [1, 2, 3],      costs: [300, 1200],     format: v => `${v} tumbler${v > 1 ? 's' : ''}` },
  shelf:     { name: 'Shelf Expansion',  values: [8, 12, 16],    costs: [200, 700],      format: v => `${v} shelf slots` },
  magnifier: { name: 'Magnifying Glass', values: [0, 1],         costs: [150],           format: v => (v ? 'See rock quality & crack risk' : 'Rock quality hidden') },
};

// shape: pebble | gem | crystal | spiral | trilobite | tooth | geode | cube | fern | shard
// colors: [light/main, dark]  (geode: [exterior, crystals])
// flags: bands (striped pebble), round (smoother outline), opal/fire (color flecks), star (star rays)
const ITEM_LIST = [
  // --- Backyard Gravel ---
  { id: 'gray_pebble',   name: 'Gray Pebble',   rarity: 'common',    kind: 'stone',   shape: 'pebble', value: 2,   colors: ['#9a958e', '#55514c'], flavor: 'Perfectly ordinary. Perfectly round-ish.' },
  { id: 'milky_quartz',  name: 'Milky Quartz',  rarity: 'common',    kind: 'mineral', shape: 'pebble', value: 4,   colors: ['#f1ece4', '#a9a196'], flavor: 'Cloudy as a winter morning.' },
  { id: 'red_jasper',    name: 'Red Jasper',    rarity: 'common',    kind: 'mineral', shape: 'pebble', value: 5,   colors: ['#c0583f', '#6a2618'], flavor: 'Grandpa called these "lucky reds."' },
  { id: 'carnelian',     name: 'Carnelian',     rarity: 'uncommon',  kind: 'gem',     shape: 'gem',    value: 10,  colors: ['#ff9248', '#a8370f'], flavor: 'Hold it to the sun and it glows like an ember.' },
  { id: 'tigers_eye',    name: "Tiger's Eye",   rarity: 'uncommon',  kind: 'mineral', shape: 'pebble', value: 14,  colors: ['#d79a3a', '#5a3510'], bands: true, flavor: 'Tilt it and a stripe of light blinks back at you.' },
  { id: 'rose_quartz',   name: 'Rose Quartz',   rarity: 'uncommon',  kind: 'gem',     shape: 'gem',    value: 12,  colors: ['#f7bfd0', '#c27791'], round: true, flavor: 'A blush-pink keepsake from the flowerbed.' },
  { id: 'amethyst',      name: 'Amethyst',      rarity: 'rare',      kind: 'mineral', shape: 'crystal',value: 30,  colors: ['#c29bff', '#5a2a9c'], flavor: 'A tiny purple castle grew in the dark.' },
  { id: 'ammonite',      name: 'Ammonite',      rarity: 'rare',      kind: 'fossil',  shape: 'spiral', value: 40,  colors: ['#d2b07f', '#7a5833'], flavor: 'Curled up for a nap 80 million years ago.' },
  { id: 'crystal_geode', name: 'Crystal Geode', rarity: 'epic',      kind: 'mineral', shape: 'geode',  value: 100, colors: ['#8d8276', '#9fd6ff'], flavor: 'Lumpy outside. A whole glittering cave inside.' },
  { id: 'fire_opal',     name: 'Fire Opal',     rarity: 'epic',      kind: 'gem',     shape: 'gem',    value: 90,  colors: ['#ff7a45', '#c2261b'], opal: true, flavor: "Flickers with colors that shouldn't fit inside a stone." },
  { id: 'trilobite',     name: 'Trilobite',     rarity: 'epic',      kind: 'fossil',  shape: 'trilobite', value: 120, colors: ['#7c6f60', '#3b332b'], flavor: 'An ancient sea bug. Still looks a little grumpy.' },
  { id: 'star_garnet',   name: 'Star Garnet',   rarity: 'legendary', kind: 'gem',     shape: 'gem',    value: 400, colors: ['#c41a45', '#4a0616'], star: true, round: true, flavor: 'Six rays of light, trapped in a ruby-dark heart.' },
  { id: 'raptor_tooth',  name: 'Raptor Tooth',  rarity: 'legendary', kind: 'fossil',  shape: 'tooth',  value: 500, colors: ['#efe3c6', '#7d6541'], flavor: 'Something hungry lost this. Something fast.' },
  // --- Riverbed ---
  { id: 'river_stone',     name: 'River Stone',     rarity: 'common',    kind: 'stone',   shape: 'pebble', value: 3,   colors: ['#8c9aa3', '#46535c'], round: true, flavor: 'Smoothed by a thousand years of current.' },
  { id: 'sandstone',       name: 'Sandstone',       rarity: 'common',    kind: 'stone',   shape: 'pebble', value: 3,   colors: ['#d9b98a', '#8a6a3e'], bands: true, flavor: 'A beach, squished flat and left to think about it.' },
  { id: 'green_jasper',    name: 'Green Jasper',    rarity: 'common',    kind: 'mineral', shape: 'pebble', value: 6,   colors: ['#7fa36a', '#2f4a26'], flavor: 'Mossy-green and pleasantly heavy.' },
  { id: 'jade_pebble',     name: 'Jade Pebble',     rarity: 'uncommon',  kind: 'gem',     shape: 'pebble', value: 16,  colors: ['#6fc28e', '#1f5e3a'], round: true, flavor: 'Cool to the touch, even in summer.' },
  { id: 'blue_lace_agate', name: 'Blue Lace Agate', rarity: 'uncommon',  kind: 'mineral', shape: 'pebble', value: 15,  colors: ['#a9cdf0', '#3d5f86'], bands: true, flavor: 'Ripples frozen mid-splash.' },
  { id: 'citrine',         name: 'Citrine',         rarity: 'uncommon',  kind: 'gem',     shape: 'gem',    value: 14,  colors: ['#ffd65c', '#b07b10'], flavor: 'A drop of honey that forgot to melt.' },
  { id: 'aquamarine',      name: 'Aquamarine',      rarity: 'rare',      kind: 'gem',     shape: 'gem',    value: 45,  colors: ['#8fe3e8', '#2a8a96'], flavor: 'The river kept a little of itself in here.' },
  { id: 'petrified_wood',  name: 'Petrified Wood',  rarity: 'rare',      kind: 'fossil',  shape: 'pebble', value: 50,  colors: ['#b08a63', '#5a3d24'], bands: true, flavor: 'A tree that very slowly decided to become a rock.' },
  { id: 'gold_nugget',     name: 'Gold Nugget',     rarity: 'epic',      kind: 'mineral', shape: 'pebble', value: 150, colors: ['#ffd86b', '#a8740c'], flavor: 'Somewhere, an old prospector just sat up in bed.' },
  { id: 'sapphire',        name: 'Sapphire',        rarity: 'epic',      kind: 'gem',     shape: 'gem',    value: 140, colors: ['#5a86ff', '#0f2a8c'], flavor: 'Deep blue, like the bottom of the swimming hole.' },
  { id: 'river_pearl',     name: 'River Pearl',     rarity: 'legendary', kind: 'gem',     shape: 'pebble', value: 450, colors: ['#fbf7f0', '#cfc3b6'], round: true, flavor: 'A freshwater pearl, rolled smooth and a little shy.' },
  { id: 'megalodon_tooth', name: 'Megalodon Tooth', rarity: 'legendary', kind: 'fossil',  shape: 'tooth',  value: 600, colors: ['#8a878c', '#2a2522'], flavor: 'From a shark the size of a school bus. Best not to ask.' },
  // --- Mountain Quarry ---
  { id: 'granite_chunk',   name: 'Granite Chunk',   rarity: 'common',    kind: 'stone',   shape: 'pebble', value: 5,   colors: ['#b9a9a3', '#5f5551'], flavor: 'Salt-and-pepper, like a good countertop.' },
  { id: 'slate_chip',      name: 'Slate Chip',      rarity: 'common',    kind: 'stone',   shape: 'pebble', value: 5,   colors: ['#6b7480', '#2e333a'], bands: true, flavor: 'Flat enough to skip. Too nice to throw.' },
  { id: 'mica_flake',      name: 'Mica Flake',      rarity: 'common',    kind: 'mineral', shape: 'pebble', value: 7,   colors: ['#d8cfae', '#8a7d55'], flavor: 'Peels apart in shiny little pages.' },
  { id: 'pyrite',          name: 'Pyrite',          rarity: 'uncommon',  kind: 'mineral', shape: 'cube',   value: 20,  colors: ['#e8d17a', '#7d6420'], flavor: "Fool's gold. Still makes you smile." },
  { id: 'malachite',       name: 'Malachite',       rarity: 'uncommon',  kind: 'mineral', shape: 'pebble', value: 22,  colors: ['#3fbf7f', '#0f4a2c'], bands: true, flavor: 'Swirls of green, like a forest seen from above.' },
  { id: 'obsidian',        name: 'Obsidian',        rarity: 'uncommon',  kind: 'mineral', shape: 'pebble', value: 18,  colors: ['#4a4458', '#0d0b12'], flavor: 'Volcano glass. Sharp edges, smooth temper.' },
  { id: 'emerald',         name: 'Emerald',         rarity: 'rare',      kind: 'gem',     shape: 'gem',    value: 70,  colors: ['#3fd68a', '#0b5e35'], flavor: 'Green fire, mountain-born.' },
  { id: 'quartz_cluster',  name: 'Quartz Cluster',  rarity: 'rare',      kind: 'mineral', shape: 'crystal',value: 60,  colors: ['#f4f7ff', '#9aa8c4'], flavor: 'A bundle of tiny frozen icicles.' },
  { id: 'fluorite',        name: 'Fluorite',        rarity: 'rare',      kind: 'mineral', shape: 'cube',   value: 65,  colors: ['#a58bff', '#2d8a7a'], flavor: "Purple on one side, green on the other. Can't decide." },
  { id: 'fern_fossil',     name: 'Fern Fossil',     rarity: 'epic',      kind: 'fossil',  shape: 'fern',   value: 200, colors: ['#a39581', '#3d3326'], flavor: 'A leaf pressed in a very, very old book.' },
  { id: 'imperial_topaz',  name: 'Imperial Topaz',  rarity: 'epic',      kind: 'gem',     shape: 'gem',    value: 220, colors: ['#ffb36b', '#b4561c'], flavor: 'Sunset-colored and very aware of it.' },
  { id: 'mountain_diamond',name: 'Mountain Diamond',rarity: 'legendary', kind: 'gem',     shape: 'gem',    value: 900, colors: ['#f2fbff', '#9fb8cc'], fire: true, flavor: 'Hard enough to scratch anything. Bright enough to make you gasp.' },
  { id: 'painite',         name: 'Painite',         rarity: 'legendary', kind: 'gem',     shape: 'gem',    value: 1000,colors: ['#c2553a', '#4a160c'], round: true, flavor: 'Once the rarest gem on Earth. Now it lives on your shelf.' },
  // Not collectible: what you get when a rock cracks.
  { id: 'cracked_shards', name: 'Cracked Shards', rarity: 'common', kind: 'junk', shape: 'shard', value: 1, colors: ['#8d867e', '#4f4a45'], collectible: false, flavor: 'Too much grit, too soon. At least they clink nicely.' },
];
const ITEMS = Object.fromEntries(ITEM_LIST.map(i => [i.id, i]));
const CRACKED_ID = 'cracked_shards';
const COLLECTIBLE_IDS = ITEM_LIST.filter(i => i.collectible !== false).map(i => i.id);

// unlock: null (start) | {type:'shelfCount', count} | {type:'coins', cost}
const SOURCES = {
  backyard: {
    name: 'Backyard Gravel', short: 'Backyard',
    blurb: 'Free to dig. Mostly pebbles… mostly.',
    digCost: 0,
    rarityWeights: { common: 60, uncommon: 25, rare: 10, epic: 4, legendary: 1 },
    pool: { // within a rarity, which item drops (weights)
      common:    { gray_pebble: 5, milky_quartz: 3, red_jasper: 2 },
      uncommon:  { carnelian: 1, tigers_eye: 1, rose_quartz: 1 },
      rare:      { amethyst: 1, ammonite: 1 },
      epic:      { crystal_geode: 1, fire_opal: 1, trilobite: 1 },
      legendary: { star_garnet: 1, raptor_tooth: 1 },
    },
    rockTints: ['#8a8178', '#7a6e62', '#90857a', '#6f675e', '#857563'],
    theme: ['#4a3f33', '#3a312a'],
    unlock: null,
  },
  riverbed: {
    name: 'Riverbed', short: 'Riverbed',
    blurb: 'Cold water, smooth stones, better odds.',
    digCost: 0,
    rarityWeights: { common: 50, uncommon: 28, rare: 14, epic: 6, legendary: 2 },
    pool: {
      common:    { river_stone: 5, sandstone: 3, green_jasper: 2 },
      uncommon:  { jade_pebble: 1, blue_lace_agate: 1, citrine: 1 },
      rare:      { aquamarine: 1, petrified_wood: 1 },
      epic:      { gold_nugget: 1, sapphire: 1 },
      legendary: { river_pearl: 1, megalodon_tooth: 1 },
    },
    rockTints: ['#7d8a92', '#6a777f', '#8a959b', '#5f6b72', '#76848a'],
    theme: ['#33495a', '#27343f'],
    unlock: { type: 'shelfCount', count: 8 },
  },
  quarry: {
    name: 'Mountain Quarry', short: 'Quarry',
    blurb: 'Pricey to dig, but the mountain keeps its best stuff here.',
    digCost: 2,
    rarityWeights: { common: 45, uncommon: 30, rare: 15, epic: 7.5, legendary: 2.5 },
    pool: {
      common:    { granite_chunk: 4, slate_chip: 3, mica_flake: 3 },
      uncommon:  { pyrite: 1, malachite: 1, obsidian: 1 },
      rare:      { emerald: 1, quartz_cluster: 1, fluorite: 1 },
      epic:      { fern_fossil: 1, imperial_topaz: 1 },
      legendary: { mountain_diamond: 1, painite: 1 },
    },
    rockTints: ['#9b8f88', '#7c7470', '#a49890', '#6d6562'],
    theme: ['#5a4a52', '#3a3036'],
    unlock: { type: 'coins', cost: 1500 },
  },
};

const sourceItems = id => [...new Set(Object.values(SOURCES[id].pool).flatMap(p => Object.keys(p)))];
const kindItems = kind => COLLECTIBLE_IDS.filter(id => ITEMS[id].kind === kind);

// Completing a set grants a permanent bonus (added to the base multiplier of 1).
const SETS = [
  { id: 'backyard_all', name: 'Backyard Collector', items: sourceItems('backyard'), bonus: { value: 0.05 }, desc: '+5% sell value' },
  { id: 'riverbed_all', name: 'River Runner',       items: sourceItems('riverbed'), bonus: { value: 0.05 }, desc: '+5% sell value' },
  { id: 'quarry_all',   name: 'Mountain Climber',   items: sourceItems('quarry'),   bonus: { value: 0.05 }, desc: '+5% sell value' },
  { id: 'fossils',      name: 'Fossil Hunter',      items: kindItems('fossil'),     bonus: { luck: 0.1 },   desc: '+10% Rare+ luck' },
  { id: 'gems',         name: 'Gem Cutter',         items: kindItems('gem'),        bonus: { crack: -0.25 },desc: '25% fewer cracks' },
  { id: 'rainbow',      name: 'Rainbow Hoard',      shinies: 5,                     bonus: { shiny: 0.5 },  desc: '+50% shiny chance (find 5 different shinies)' },
];

// check() runs against the save state; logic helpers are defined in logic.js.
const ACHIEVEMENTS = [
  { id: 'first_tumble',    name: 'Rock On',              desc: 'Start your first tumble.',          check: s => s.stats.tumbles >= 1 },
  { id: 'first_rare',      name: 'Ooh, Shiny-ish',       desc: 'Find a Rare.',                      check: s => s.stats.rarityFound.rare > 0 },
  { id: 'first_epic',      name: 'Epic Pebbles',         desc: 'Find an Epic.',                     check: s => s.stats.rarityFound.epic > 0 },
  { id: 'first_legendary', name: 'Legend of the Barrel', desc: 'Find a Legendary.',                 check: s => s.stats.rarityFound.legendary > 0 },
  { id: 'first_shiny',     name: 'Prismatic',            desc: 'Find a Shiny.',                     check: s => s.stats.shinies > 0 },
  { id: 'cracked',         name: 'Oops',                 desc: 'Crack a rock.',                     check: s => s.stats.cracked > 0 },
  { id: 'combo',           name: 'Double Trouble',       desc: 'Get a combo find.',                 check: s => s.stats.combos > 0 },
  { id: 'shelf_full',      name: 'Proud Display',        desc: 'Fill your shelf.',                  check: s => s.kept.length >= shelfSlots(s) },
  { id: 'riverbed',        name: 'Down by the River',    desc: 'Unlock the Riverbed.',              check: s => !!s.unlocked.riverbed },
  { id: 'quarry',          name: 'Rock Climber',         desc: 'Unlock the Mountain Quarry.',       check: s => !!s.unlocked.quarry },
  { id: 'request',         name: 'Special Delivery',     desc: 'Fill a rock request.',              check: s => s.stats.requestsFilled > 0 },
  { id: 'daily',           name: 'Lucky Day',            desc: 'Claim a Lucky Rock.',               check: s => s.stats.luckyClaimed > 0 },
  { id: 'first_set',       name: 'Set Collector',        desc: 'Complete a collection set.',        check: s => completedSets(s).length > 0 },
  { id: 'all_sets',        name: 'Curator',              desc: 'Complete every collection set.',    check: s => completedSets(s).length === SETS.length },
  { id: 'max_upgrades',    name: 'Tinkerer',             desc: 'Max out every upgrade.',            check: s => allUpgradesMaxed(s) },
  { id: 'rich',            name: 'Rock-Solid Savings',   desc: 'Earn 5,000 coins in total.',        check: s => s.stats.coinsEarned >= 5000 },
  { id: 'hundred',         name: 'Grinder',              desc: 'Run 100 tumbles.',                  check: s => s.stats.tumbles >= 100 },
  { id: 'everything',      name: 'The Whole Rock Show',  desc: 'Discover every find.',              check: s => COLLECTIBLE_IDS.every(id => s.discovered[id]) },
];
