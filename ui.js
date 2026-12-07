(function () {
  'use strict';

  const { CARDS, CARD_IDS, RARITIES, STARTER_CARDS } = window.DaunCards;
  const PROGRESS_KEY = 'daun-royale-progress-v1';
  const MAX_CARD_LEVEL = 16;
  const MAX_TOWER_LEVEL = 16;
  const BATTLE_PASS_LEVELS = 30;
  const BATTLE_PASS_XP_PER_LEVEL = 30;
  const EVOLUTION_SHARDS_REQUIRED = 6;
  const HEROISM_SHARDS_REQUIRED = 200;
  const EVOLUTION_STAT_BONUS = 1.18;
  const HEROIC_STAT_BONUS = 1.12;
  const STARTER_CARD_IDS = (STARTER_CARDS && STARTER_CARDS.length ? STARTER_CARDS : [
    'knight', 'archer', 'golem', 'skeletons', 'minion_horde', 'fireball', 'arrows', 'cannon'
  ]).slice(0, 8);
  const DEFAULT_DECK = STARTER_CARD_IDS.slice(0, 8);
  const TABS = [
    { id: 'battle',     label: 'Бой',             icon: '⚔' },
    { id: 'deck',       label: 'Колода',          icon: '▤' },
    { id: 'shop',       label: 'Магазин/Сундуки', icon: '$' },
    { id: 'collection', label: 'Коллекция',       icon: '✦' },
    { id: 'battlepass', label: 'Батл Пасс',       icon: '🎫' },
    { id: 'profile',    label: 'Профиль',         icon: '👤' },
    { id: 'friends',    label: 'Друзья',          icon: '👥' },
    { id: 'clans',      label: 'Клан',            icon: '🛡' }
  ];

  /* Profile customization catalogs. `unlock` = free | trophies | battlePass;
   * `amount` = threshold. Battle Pass rewards can also grant `granted`. */
  const COSMETICS = {
    avatar: [
      { id: 'king', name: 'Король', emoji: '👑', unlock: 'free' },
      { id: 'knight', name: 'Рыцарь', emoji: '⚔️', unlock: 'free' },
      { id: 'princess', name: 'Принцесса', emoji: '👸', unlock: 'free' },
      { id: 'goblin', name: 'Гоблин с кубком', emoji: '👺', unlock: 'trophies', amount: 50 },
      { id: 'dragon', name: 'Дракон', emoji: '🐉', unlock: 'trophies', amount: 300 },
      { id: 'pekka', name: 'П.Е.К.К.А.', emoji: '🤖', unlock: 'trophies', amount: 600 },
      { id: 'wizard', name: 'Колдун', emoji: '🧙', unlock: 'battlePass', amount: 8 },
      { id: 'hero', name: 'Герой', emoji: '🦸', unlock: 'battlePass', amount: 20 }
    ],
    background: [
      { id: 'royal', name: 'Королевский синий', emoji: '🏰', unlock: 'free', color: '#123a7a' },
      { id: 'forest', name: 'Лесной замок', emoji: '🌲', unlock: 'trophies', amount: 50, color: '#173d2b' },
      { id: 'winter', name: 'Ледяная цитадель', emoji: '❄️', unlock: 'trophies', amount: 600, color: '#1e3f42' },
      { id: 'sunset', name: 'Осенний замок', emoji: '🍂', unlock: 'trophies', amount: 300, color: '#343d29' },
      { id: 'violet', name: 'Небесные руины', emoji: '✨', unlock: 'battlePass', amount: 12, color: '#30334a' },
      { id: 'gold', name: 'Королевское золото', emoji: '👑', unlock: 'battlePass', amount: 25, color: '#3a2d14' }
    ],
    frame: [
      { id: 'bronze', name: 'Бронзовая рамка', emoji: '🥉', unlock: 'free', color: '#b58a54' },
      { id: 'silver', name: 'Серебряная рамка', emoji: '🥈', unlock: 'trophies', amount: 100, color: '#c7d3dc' },
      { id: 'gold', name: 'Золотая рамка', emoji: '🥇', unlock: 'trophies', amount: 300, color: '#ffc94f' },
      { id: 'crystal', name: 'Кристальный герб', emoji: '💎', unlock: 'trophies', amount: 600, color: '#8fd8ff' },
      { id: 'evolution', name: 'Эволюционный герб', emoji: '🌀', unlock: 'battlePass', amount: 15, color: '#b56cff' },
      { id: 'hero', name: 'Героический герб', emoji: '🦸', unlock: 'battlePass', amount: 30, color: '#ffd66e' }
    ]
  };

  const CHEST_TYPES = {
    silver: {
      id: 'silver', name: 'Серебряный', shortName: 'Серебро', color: '#c7d3dc', dark: '#596873',
      minGold: 50, maxGold: 90, minCards: 1, maxCards: 3, crystals: 5,
      priceCrystals: 80, rarityWeights: { common: 72, rare: 24, epic: 4, legendary: 0 }
    },
    gold: {
      id: 'gold', name: 'Золотой', shortName: 'Золото', color: '#ffc94f', dark: '#9a6615',
      minGold: 100, maxGold: 180, minCards: 3, maxCards: 5, crystals: 12,
      priceCrystals: 180, rarityWeights: { common: 38, rare: 42, epic: 18, legendary: 2 }
    },
    magic: {
      id: 'magic', name: 'Магический', shortName: 'Магия', color: '#b56cff', dark: '#563087',
      minGold: 200, maxGold: 350, minCards: 5, maxCards: 8, crystals: 30,
      priceCrystals: 420, rarityWeights: { common: 15, rare: 32, epic: 43, legendary: 10 }
    }
  };

  const CHEST_IDS = Object.keys(CHEST_TYPES);
  const RARITY_COST = { common: 1, rare: 1.25, epic: 1.65, legendary: 2.2 };
  const TARGET_LABEL = { ground: 'земля', any: 'земля + воздух', buildings: 'здания', air: 'воздух' };

  /* Six trophy arenas. `theme` is consumed by the canvas renderer; `label`
   * keeps the required arena number + threshold readable in menus. */
  const ARENAS = [
    {
      id: 'arena_1', number: 1, name: 'Луговая роща', label: 'Арена 1 (0+)', minTrophies: 0,
      theme: { grassTop: '#61a95a', grassMid: '#579e50', grassBottom: '#61a95a', stripeDark: 'rgba(0,0,0,.035)', stripeLight: 'rgba(255,255,255,.035)', riverTop: '#35a9c4', riverMid: '#238fb2', riverBottom: '#35a9c4', frame: '#26533a', accent: '#b8f5c5', background: '#173d2b', tint: '#61a95a' }
    },
    {
      id: 'arena_2', number: 2, name: 'Осенний замок', label: 'Арена 2 (300+)', minTrophies: 300,
      theme: { grassTop: '#6ca65c', grassMid: '#5d9550', grassBottom: '#75a95c', stripeDark: 'rgba(79,48,15,.055)', stripeLight: 'rgba(255,235,170,.045)', riverTop: '#4ba7bd', riverMid: '#348da8', riverBottom: '#4ba7bd', frame: '#6d5935', accent: '#ffe0a0', background: '#343d29', tint: '#d7a84f' }
    },
    {
      id: 'arena_3', number: 3, name: 'Ледяная цитадель', label: 'Арена 3 (600+)', minTrophies: 600,
      theme: { grassTop: '#66a78d', grassMid: '#589b82', grassBottom: '#69ad94', stripeDark: 'rgba(17,64,75,.055)', stripeLight: 'rgba(220,255,255,.055)', riverTop: '#4bc0d4', riverMid: '#2c9dbd', riverBottom: '#4bc0d4', frame: '#3f6f78', accent: '#d8fbff', background: '#1e3f42', tint: '#79d9e8' }
    },
    {
      id: 'arena_4', number: 4, name: 'Пепельные руины', label: 'Арена 4 (1000+)', minTrophies: 1000,
      theme: { grassTop: '#6b965f', grassMid: '#5c8853', grassBottom: '#71945e', stripeDark: 'rgba(55,25,25,.065)', stripeLight: 'rgba(255,180,120,.04)', riverTop: '#439bb1', riverMid: '#2e7f99', riverBottom: '#439bb1', frame: '#6c4640', accent: '#ffc49a', background: '#34302a', tint: '#d66f55' }
    },
    {
      id: 'arena_5', number: 5, name: 'Королевский дворец', label: 'Арена 5 (1500+)', minTrophies: 1500,
      theme: { grassTop: '#69a46f', grassMid: '#598f61', grassBottom: '#6fa973', stripeDark: 'rgba(67,35,85,.055)', stripeLight: 'rgba(255,220,255,.045)', riverTop: '#558fc9', riverMid: '#3d72ac', riverBottom: '#558fc9', frame: '#5b4a76', accent: '#ead8ff', background: '#30334a', tint: '#a77be0' }
    },
    {
      id: 'arena_6', number: 6, name: 'Небесные руины', label: 'Арена 6 (2000+)', minTrophies: 2000,
      theme: { grassTop: '#65a68c', grassMid: '#55977e', grassBottom: '#6aac93', stripeDark: 'rgba(22,54,88,.055)', stripeLight: 'rgba(226,244,255,.055)', riverTop: '#47aac8', riverMid: '#3187aa', riverBottom: '#47aac8', frame: '#38668b', accent: '#c8efff', background: '#183744', tint: '#5ebfe0' }
    }
  ];

  function getCurrentArena(trophies = (progress ? progress.trophies : 0)) {
    const value = Math.max(0, Number.isFinite(+trophies) ? +trophies : 0);
    let current = ARENAS[0];
    for (const arena of ARENAS) if (value >= arena.minTrophies) current = arena;
    return current;
  }
  function getNextArena(trophies = (progress ? progress.trophies : 0)) {
    const current = getCurrentArena(trophies);
    return ARENAS.find(arena => arena.number === current.number + 1) || null;
  }
  function arenaForNumber(number) {
    const n = Math.max(1, Math.min(ARENAS.length, Math.floor(+number || 1)));
    return ARENAS[n - 1] || ARENAS[0];
  }
  function getCardArena(id) { const card = CARDS[id]; return arenaForNumber(card ? card.unlockArena : 1); }
  function arenaRequirementLabel(id) {
    const arena = getCardArena(id);
    return arena.label + ' · ' + arena.name;
  }

  function blankMap(value) {
    const out = {};
    for (const id of CARD_IDS) out[id] = value;
    return out;
  }
  function levelMap() { return blankMap(1); }
  function copyMap() { return blankMap(0); }
  function boolMap() { return blankMap(false); }
  function starterUnlockedMap() {
    const out = blankMap(false);
    for (const id of STARTER_CARD_IDS) if (CARDS[id]) out[id] = true;
    return out;
  }
  function chestMap() { return { silver: 0, gold: 0, magic: 0 }; }

  function sanitizeDeck(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    const deck = [];
    for (const id of value) {
      if (!CARDS[id] || seen.has(id)) continue;
      seen.add(id); deck.push(id);
      if (deck.length >= 8) break;
    }
    return deck;
  }
  function isCardUnlocked(id) {
    if (!CARDS[id]) return false;
    if (STARTER_CARD_IDS.includes(id)) return true;
    return !!(progress && progress.unlocked && progress.unlocked[id] === true);
  }
  function unlockedCardIds() { return CARD_IDS.filter(isCardUnlocked); }
  function playableDeck() {
    const deck = getActiveDeck();
    for (const id of DEFAULT_DECK.concat(unlockedCardIds(), CARD_IDS)) {
      if (deck.length >= 8) break;
      if (!deck.includes(id) && isCardUnlocked(id)) deck.push(id);
    }
    return deck.slice(0, 8);
  }
  function intIn(v, min, max, fallback) {
    const n = Number.isFinite(+v) ? Math.floor(+v) : fallback;
    return Math.max(min, Math.min(max, n));
  }

  function loadProgress() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(PROGRESS_KEY) || 'null'); } catch (_) { saved = null; }
    const p = saved && typeof saved === 'object' ? saved : {};
    const savedUnlocked = p.unlocked && typeof p.unlocked === 'object' ? p.unlocked : {};
    const unlocked = starterUnlockedMap();
    for (const id of CARD_IDS) if (savedUnlocked[id] === true) unlocked[id] = true;

    const rawSavedDeck = Array.isArray(p.activeDeck) ? p.activeDeck : [];
    const savedDeck = sanitizeDeck(rawSavedDeck.filter(id => unlocked[id] === true || STARTER_CARD_IDS.includes(id)));
    let activeDeck = savedDeck.length ? savedDeck : DEFAULT_DECK.slice(0, 8);
    // Repair partially locked/full legacy decks without inserting locked cards.
    for (const id of DEFAULT_DECK.concat(CARD_IDS)) {
      if (activeDeck.length >= 8) break;
      if (!activeDeck.includes(id) && (unlocked[id] === true || STARTER_CARD_IDS.includes(id))) activeDeck.push(id);
    }
    activeDeck = activeDeck.slice(0, 8);

    const merged = {
      version: 1,
      trophies: Math.max(0, Math.floor(+p.trophies || 0)),
      towerLevel: intIn(p.towerLevel, 1, MAX_TOWER_LEVEL, 1),
      gold: Math.max(0, Math.floor(+p.gold || 0)),
      crystals: Math.max(0, Math.floor(+p.crystals || 0)),
      activeDeck,
      unlocked,
      cardLevels: levelMap(),
      cardCopies: copyMap(),
      chests: chestMap(),
      /* Evolutions + Heroism (max card level 16). */
      evolutionShards: copyMap(),
      evolutionJokers: Math.max(0, Math.floor(+p.evolutionJokers || 0)),
      evolutions: boolMap(),
      heroismShards: copyMap(),
      heroic: boolMap(),
      /* Battle Pass: 30 levels, 30 XP per level. */
      battlePassXp: Math.max(0, Math.floor(+p.battlePassXp || 0)),
      battlePassClaimed: Array.isArray(p.battlePassClaimed) ? p.battlePassClaimed.map(n => Math.floor(+n || 0)).filter(n => n >= 1 && n <= BATTLE_PASS_LEVELS) : [],
      /* Profile customization. */
      avatarId: typeof p.avatarId === 'string' ? p.avatarId : 'king',
      backgroundId: typeof p.backgroundId === 'string' ? p.backgroundId : 'royal',
      frameId: typeof p.frameId === 'string' ? p.frameId : 'bronze',
      cosmeticsUnlocked: { avatar: {}, background: {}, frame: {} },
      wins: Math.max(0, Math.floor(+p.wins || 0)),
      losses: Math.max(0, Math.floor(+p.losses || 0)),
      totalMatches: Math.max(0, Math.floor(+p.totalMatches || 0)),
      lastChest: null
    };
    for (const id of CARD_IDS) {
      merged.cardLevels[id] = intIn(p.cardLevels && p.cardLevels[id], 1, MAX_CARD_LEVEL, 1);
      merged.cardCopies[id] = Math.max(0, Math.floor((p.cardCopies && +p.cardCopies[id]) || (p.duplicates && +p.duplicates[id]) || 0));
      merged.evolutionShards[id] = Math.max(0, Math.floor((p.evolutionShards && +p.evolutionShards[id]) || 0));
      merged.evolutions[id] = !!(p.evolutions && p.evolutions[id] === true);
      merged.heroismShards[id] = Math.max(0, Math.floor((p.heroismShards && +p.heroismShards[id]) || 0));
      merged.heroic[id] = !!(p.heroic && p.heroic[id] === true);
    }
    const pCosm = p.cosmeticsUnlocked && typeof p.cosmeticsUnlocked === 'object' ? p.cosmeticsUnlocked : {};
    for (const kind of Object.keys(merged.cosmeticsUnlocked)) {
      const src = pCosm[kind] && typeof pCosm[kind] === 'object' ? pCosm[kind] : {};
      for (const key of Object.keys(src)) if (src[key] === true) merged.cosmeticsUnlocked[kind][key] = true;
    }
    if (p.chests && typeof p.chests === 'object') {
      for (const type of CHEST_IDS) merged.chests[type] = Math.max(0, Math.floor(+p.chests[type] || 0));
    }
    return merged;
  }

  let progress = loadProgress();
  let lastSyncedTab = null;

  function saveProgress() {
    try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress)); } catch (_) { /* private mode */ }
    // Mirror all progress to the multiplayer server when signed in.
    if (window.DaunMultiplayer && window.DaunMultiplayer.isAuthed && window.DaunMultiplayer.isAuthed() && window.DaunMultiplayer.syncProgress) {
      window.DaunMultiplayer.syncProgress(progress);
    }
    return progress;
  }
  function getProgress() { return progress; }
  /* Replace in-memory + local progress from an authoritative source
   * (server profile, match result, clan donation…). `pushServer` re-syncs. */
  function replaceProgress(incoming, opts = {}) {
    try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(incoming || {})); } catch (_) { /* private mode */ }
    progress = loadProgress();
    try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress)); } catch (_) { /* private mode */ }
    if (opts.pushServer && window.DaunMultiplayer && window.DaunMultiplayer.syncProgress) window.DaunMultiplayer.syncProgress(progress);
    return progress;
  }
  function resetProgress() {
    try { localStorage.removeItem(PROGRESS_KEY); } catch (_) { /* private mode */ }
    progress = loadProgress();
    saveProgress();
    return progress;
  }

  function getCardLevel(id) { return (progress.cardLevels && progress.cardLevels[id]) || 1; }
  function getCardCopies(id) { return (progress.cardCopies && progress.cardCopies[id]) || 0; }
  function getActiveDeck() { return sanitizeDeck((progress.activeDeck || []).filter(isCardUnlocked)); }
  function getPlayableDeck() { return playableDeck(); }
  function setActiveDeck(deck) { progress.activeDeck = sanitizeDeck((deck || []).filter(isCardUnlocked)); saveProgress(); return progress.activeDeck.slice(); }

  function toggleDeckCard(id) {
    if (!CARDS[id] || !isCardUnlocked(id)) return false;
    // Start from the raw saved list, but never carry locked cards forward.
    const deck = sanitizeDeck((progress.activeDeck || []).filter(isCardUnlocked));
    const index = deck.indexOf(id);
    if (index >= 0) deck.splice(index, 1);
    else if (deck.length < 8) deck.push(id);
    else return false;
    progress.activeDeck = deck;
    saveProgress();
    return true;
  }

  function averageElixir(deck = getActiveDeck()) {
    const list = sanitizeDeck((deck || []).filter(isCardUnlocked));
    if (!list.length) return 0;
    const total = list.reduce((sum, id) => sum + (CARDS[id] ? CARDS[id].cost : 0), 0);
    return total / list.length;
  }

  function unlockCard(id) {
    if (!CARDS[id]) return false;
    if (isCardUnlocked(id)) return false;
    progress.unlocked[id] = true;
    saveProgress();
    return true;
  }

  function getCardUnlockCost(id) {
    const card = CARDS[id]; if (!card) return null;
    const rarityFactor = RARITY_COST[card.rarity] || 1;
    const arenaFactor = 1 + ((card.unlockArena || 1) - 1) * 0.22;
    return {
      gold: Math.round(240 * rarityFactor * arenaFactor),
      crystals: Math.round(48 * rarityFactor * arenaFactor),
      rarityFactor, arenaFactor
    };
  }

  function buyCard(id, currency = 'gold') {
    if (!CARDS[id] || isCardUnlocked(id)) return false;
    const cost = getCardUnlockCost(id); if (!cost) return false;
    if (currency === 'gold') {
      if (progress.gold < cost.gold) return false;
      progress.gold -= cost.gold;
    } else if (currency === 'crystals' || currency === 'crystal' || currency === 'diamonds') {
      if (progress.crystals < cost.crystals) return false;
      progress.crystals -= cost.crystals;
    } else return false;
    progress.unlocked[id] = true;
    saveProgress();
    return true;
  }
  function buyCardWithGold(id) { return buyCard(id, 'gold'); }
  function buyCardWithCrystals(id) { return buyCard(id, 'crystals'); }

  function levelScale(level) { return 1 + (Math.max(1, level) - 1) * 0.12; }
  function roundStat(value, factor) { return value ? Math.round(value * factor) : value; }

  function isEvolutionUnlocked(id) { return !!(progress.evolutions && progress.evolutions[id]); }
  function isHeroic(id) { return !!(progress.heroic && progress.heroic[id]); }
  function getEvolutionShards(id) { return (progress.evolutionShards && progress.evolutionShards[id]) || 0; }
  function getEvolutionJokers() { return progress.evolutionJokers || 0; }
  function getHeroismShards(id) { return (progress.heroismShards && progress.heroismShards[id]) || 0; }

  function getScaledCard(id) {
    const card = CARDS[id];
    if (!card) return null;
    let factor = levelScale(getCardLevel(id));
    const heroic = isHeroic(id);
    if (heroic) factor *= HEROIC_STAT_BONUS;          // permanent heroic bonus
    const out = { ...card };
    if (card.type === 'unit') {
      out.hp = roundStat(card.hp, factor);
      out.damage = roundStat(card.damage, factor);
      if (card.infernoMaxDamage) out.infernoMaxDamage = roundStat(card.infernoMaxDamage, factor);
    } else if (card.type === 'spell') {
      out.damage = roundStat(card.damage, factor);
      if (card.poisonDps) out.poisonDps = roundStat(card.poisonDps, factor);
    }
    out.level = getCardLevel(id);
    out.heroic = heroic;
    out.evolutionUnlocked = isEvolutionUnlocked(id);
    out.evolutionShards = getEvolutionShards(id);
    out.heroismShards = getHeroismShards(id);
    return out;
  }

  /* Evolution shards: 6 per card; wild joker can replace any missing shard. */
  function claimEvolution(id) {
    if (!CARDS[id] || !isCardUnlocked(id)) return false;
    if (isEvolutionUnlocked(id)) return false;
    let shards = getEvolutionShards(id);
    let jokers = progress.evolutionJokers || 0;
    if (shards + jokers < EVOLUTION_SHARDS_REQUIRED) return false;
    let need = EVOLUTION_SHARDS_REQUIRED;
    const own = Math.min(shards, need); shards -= own; need -= own;
    if (need > 0) { jokers = Math.max(0, jokers - need); need = 0; }
    progress.evolutionShards[id] = shards;
    progress.evolutionJokers = jokers;
    progress.evolutions[id] = true;
    saveProgress();
    return true;
  }

  /* Heroism shards: 200 for a specific card; no jokers. */
  function claimHeroism(id) {
    if (!CARDS[id] || !isCardUnlocked(id)) return false;
    if (isHeroic(id)) return false;
    if (getHeroismShards(id) < HEROISM_SHARDS_REQUIRED) return false;
    progress.heroismShards[id] = Math.max(0, getHeroismShards(id) - HEROISM_SHARDS_REQUIRED);
    progress.heroic[id] = true;
    saveProgress();
    return true;
  }

  function upgradeRequirements(id) {
    const card = CARDS[id];
    if (!card) return null;
    const level = getCardLevel(id);
    if (level >= MAX_CARD_LEVEL) return null;
    const rarityFactor = RARITY_COST[card.rarity] || 1;
    return {
      level,
      nextLevel: level + 1,
      gold: Math.round(100 * level * rarityFactor),
      duplicates: level,
      copies: getCardCopies(id)
    };
  }

  function canUpgradeCard(id) {
    const req = upgradeRequirements(id);
    return !!req && isCardUnlocked(id) && progress.gold >= req.gold && getCardCopies(id) >= req.duplicates;
  }

  function upgradeCard(id) {
    if (!canUpgradeCard(id)) return false;
    const req = upgradeRequirements(id);
    progress.gold -= req.gold;
    progress.cardCopies[id] = Math.max(0, getCardCopies(id) - req.duplicates);
    progress.cardLevels[id] = getCardLevel(id) + 1;
    saveProgress();
    return true;
  }

  function towerUpgradeCost() {
    if (progress.towerLevel >= MAX_TOWER_LEVEL) return null;
    return Math.round(250 * progress.towerLevel * (1 + progress.towerLevel * 0.18));
  }
  function canUpgradeTower() { const cost = towerUpgradeCost(); return cost != null && progress.gold >= cost; }
  function upgradeTower() {
    if (!canUpgradeTower()) return false;
    progress.gold -= towerUpgradeCost();
    progress.towerLevel += 1;
    saveProgress();
    return true;
  }

  function randInt(min, max) { return min + Math.floor(Math.random() * (max - min + 1)); }

  /* ---------------- Battle Pass (30 levels) ---------------- */
  function battlePassLevel(p = progress) { return Math.max(0, Math.min(BATTLE_PASS_LEVELS, Math.floor(((p && p.battlePassXp) || 0) / BATTLE_PASS_XP_PER_LEVEL))); }
  function battlePassProgress(p = progress) {
    const xp = (p && p.battlePassXp) || 0;
    const level = battlePassLevel(p);
    const into = level >= BATTLE_PASS_LEVELS ? BATTLE_PASS_XP_PER_LEVEL : (xp % BATTLE_PASS_XP_PER_LEVEL);
    return { xp, level, into, needed: BATTLE_PASS_XP_PER_LEVEL, maxLevel: BATTLE_PASS_LEVELS };
  }
  function makeBattlePassRewards() {
    const frames = COSMETICS.frame || []; const backgrounds = COSMETICS.background || []; const avatars = COSMETICS.avatar || [];
    const rewards = [];
    for (let level = 1; level <= BATTLE_PASS_LEVELS; level++) {
      let reward;
      if (level === 30) reward = { type: 'frame', id: 'hero', label: 'Героический герб' };
      else if (level % 10 === 0) reward = { type: 'chest', chest: level === 30 ? 'magic' : 'magic', label: 'Магический сундук' };
      else if (level % 6 === 0) reward = { type: 'heroism', cardId: CARD_IDS[level % CARD_IDS.length], amount: 25, label: 'Осколки героизма' };
      else if (level % 5 === 0) reward = { type: 'evolution', amount: 1, label: 'Осколок эволюции' };
      else if (level % 9 === 0) reward = { type: 'evolutionJoker', amount: 1, label: 'Дикий осколок-джокер' };
      else if (level % 4 === 0) reward = { type: 'chest', chest: 'gold', label: 'Золотой сундук' };
      else if (level % 3 === 0) reward = { type: 'chest', chest: 'silver', label: 'Серебряный сундук' };
      else if (level % 8 === 0) reward = { type: 'frame', id: (frames[level % frames.length] || {}).id || 'silver', label: 'Украшение / рамка' };
      else if (level % 12 === 0) reward = { type: 'background', id: (backgrounds[level % backgrounds.length] || {}).id || 'forest', label: 'Фон профиля' };
      else if (level % 15 === 0) reward = { type: 'avatar', id: (avatars[level % avatars.length] || {}).id || 'king', label: 'Аватарка' };
      else if (level % 2 === 0) reward = { type: 'gold', amount: 120 + level * 10, label: 'Монеты' };
      else reward = { type: 'gold', amount: 60 + level * 5, label: 'Монеты' };
      reward.level = level;
      rewards.push(reward);
    }
    return rewards;
  }
  const BATTLE_PASS_REWARDS = makeBattlePassRewards();

  function grantCosmetic(kind, id) {
    if (!id || !COSMETICS[kind]) return;
    if (!progress.cosmeticsUnlocked) progress.cosmeticsUnlocked = { avatar: {}, background: {}, frame: {} };
    if (!progress.cosmeticsUnlocked[kind]) progress.cosmeticsUnlocked[kind] = {};
    progress.cosmeticsUnlocked[kind][id] = true;
  }

  function claimBattlePass(level) {
    level = Math.floor(+level || 0);
    if (level < 1 || level > BATTLE_PASS_LEVELS) return false;
    if (battlePassLevel(progress) < level) return false;
    if (!progress.battlePassClaimed) progress.battlePassClaimed = [];
    if (progress.battlePassClaimed.includes(level)) return false;
    const reward = BATTLE_PASS_REWARDS[level - 1]; if (!reward) return false;
    if (reward.type === 'gold') progress.gold += reward.amount || 0;
    else if (reward.type === 'chest') { const c = reward.chest || 'silver'; progress.chests[c] = (progress.chests[c] || 0) + 1; }
    else if (reward.type === 'evolution') { const id = CARD_IDS[Math.floor(Math.random() * CARD_IDS.length)]; progress.evolutionShards[id] = (progress.evolutionShards[id] || 0) + (reward.amount || 1); }
    else if (reward.type === 'evolutionJoker') progress.evolutionJokers = (progress.evolutionJokers || 0) + (reward.amount || 1);
    else if (reward.type === 'heroism') { const id = reward.cardId || CARD_IDS[0]; progress.heroismShards[id] = (progress.heroismShards[id] || 0) + (reward.amount || 10); }
    else if (reward.type === 'avatar' || reward.type === 'background' || reward.type === 'frame' || reward.type === 'emblem') { grantCosmetic(reward.type === 'emblem' ? 'frame' : reward.type, reward.id); }
    progress.battlePassClaimed.push(level); progress.battlePassClaimed.sort((a, b) => a - b);
    saveProgress();
    return true;
  }

  /* ---------------- profile ---------------- */
  function cosmeticList(kind) { return (COSMETICS[kind] || []).slice(); }
  function isCosmeticUnlocked(kind, id) {
    const item = (COSMETICS[kind] || []).find(c => c.id === id); if (!item) return false;
    if (item.unlock === 'free') return true;
    if (progress.cosmeticsUnlocked && progress.cosmeticsUnlocked[kind] && progress.cosmeticsUnlocked[kind][id] === true) return true;
    if (item.unlock === 'trophies') return (progress.trophies || 0) >= (item.amount || 0);
    if (item.unlock === 'battlePass') return battlePassLevel(progress) >= (item.amount || 0);
    return false;
  }
  function setCosmetic(kind, id) {
    if (!isCosmeticUnlocked(kind, id)) return false;
    const field = kind + 'Id'; progress[field] = id; saveProgress(); return true;
  }
  function getProfile() {
    const mp = window.DaunMultiplayer; const clan = mp && mp.clan;
    const user = mp && mp.currentUser;
    return {
      id: user ? user.id : 'local', username: user ? user.username : 'Игрок',
      avatarId: progress.avatarId || 'king', backgroundId: progress.backgroundId || 'royal', frameId: progress.frameId || 'bronze',
      clanName: clan ? clan.name : '', clanIcon: clan ? (clan.avatar || clan.icon || '⚔') : '',
      trophies: progress.trophies || 0, level: 1 + Math.floor((progress.trophies || 0) / 100),
      wins: progress.wins || 0, losses: progress.losses || 0,
      battlePassLevel: battlePassLevel(progress)
    };
  }

  function currentArenaNumber() { return getCurrentArena().number || 1; }
  function pickRewardCard(type) {
    const config = CHEST_TYPES[type] || CHEST_TYPES.silver;
    const arenaNumber = currentArenaNumber();
    // Chests can only reveal cards bound to this arena or an earlier one.
    const available = CARD_IDS.filter(cardId => (CARDS[cardId].unlockArena || 1) <= arenaNumber);
    if (!available.length) return STARTER_CARD_IDS[Math.floor(Math.random() * STARTER_CARD_IDS.length)];

    // Give cards that are still locked a gentle extra chance; duplicates of
    // already-opened cards remain perfectly valid chest rewards.
    const lockedAvailable = available.filter(cardId => !isCardUnlocked(cardId));
    if (lockedAvailable.length && Math.random() < 0.32) {
      return lockedAvailable[Math.floor(Math.random() * lockedAvailable.length)];
    }

    const weights = config.rarityWeights || {};
    const total = Object.keys(weights).reduce((sum, key) => sum + Math.max(0, +weights[key] || 0), 0);
    let roll = Math.random() * total;
    let rarity = 'common';
    for (const key of Object.keys(weights)) {
      roll -= Math.max(0, +weights[key] || 0);
      if (roll <= 0 && weights[key] > 0) { rarity = key; break; }
    }
    let pool = available.filter(cardId => CARDS[cardId].rarity === rarity);
    if (!pool.length) pool = available;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function openChest(type) {
    if (!CHEST_TYPES[type] || !progress.chests[type]) return null;
    const config = CHEST_TYPES[type];
    progress.chests[type] -= 1;
    const goldAmount = randInt(config.minGold, config.maxGold);
    const cardCount = randInt(config.minCards, config.maxCards);
    const counts = {};
    for (let i = 0; i < cardCount; i++) {
      const id = pickRewardCard(type);
      counts[id] = (counts[id] || 0) + 1;
    }
    const cards = Object.keys(counts).map(id => {
      const isNew = !isCardUnlocked(id);
      progress.cardCopies[id] = getCardCopies(id) + counts[id];
      progress.unlocked[id] = true;
      return { id, name: CARDS[id].name, rarity: CARDS[id].rarity, count: counts[id], isNew, unlockArena: CARDS[id].unlockArena || 1 };
    });
    progress.gold += goldAmount;
    progress.crystals += config.crystals || 0;

    /* Evolution + Heroism shard drops from every chest. */
    if (!progress.evolutionShards) progress.evolutionShards = copyMap();
    if (!progress.heroismShards) progress.heroismShards = copyMap();
    let evolutionShard = null; let evolutionJoker = false;
    const jokerChance = type === 'magic' ? 0.08 : type === 'gold' ? 0.05 : 0.02;
    if (Math.random() < jokerChance) {
      progress.evolutionJokers = (progress.evolutionJokers || 0) + 1; evolutionJoker = true;
    } else {
      const id = CARD_IDS[Math.floor(Math.random() * CARD_IDS.length)];
      progress.evolutionShards[id] = (progress.evolutionShards[id] || 0) + 1;
      evolutionShard = { id, name: CARDS[id] ? CARDS[id].name : id, count: 1 };
    }
    const heroismCardId = CARD_IDS[Math.floor(Math.random() * CARD_IDS.length)];
    const heroismAmount = randInt(10, 30);
    progress.heroismShards[heroismCardId] = (progress.heroismShards[heroismCardId] || 0) + heroismAmount;
    const heroismShard = { id: heroismCardId, name: CARDS[heroismCardId] ? CARDS[heroismCardId].name : heroismCardId, amount: heroismAmount };

    const reward = { type, name: config.name, gold: goldAmount, cards, crystals: config.crystals || 0, evolutionShard, evolutionJoker, heroismShard, at: Date.now() };
    progress.lastChest = reward;
    saveProgress();
    return reward;
  }

  function addChest(type, count = 1) {
    if (!CHEST_TYPES[type]) return false;
    progress.chests[type] = (progress.chests[type] || 0) + count;
    saveProgress(); return true;
  }
  function buyChest(type) {
    if (!CHEST_TYPES[type]) return false;
    const cost = CHEST_TYPES[type].priceCrystals;
    if (progress.crystals < cost) return false;
    progress.crystals -= cost;
    progress.chests[type] += 1;
    saveProgress(); return true;
  }

  function chooseVictoryChest() {
    if (progress.wins % 10 === 0) return 'magic';
    if (progress.wins % 3 === 0) return 'gold';
    return 'silver';
  }

  function applyMatchResult(winner, details = {}) {
    const victory = winner === 'player';
    const draw = winner === 'draw';
    const reward = { victory, draw, gold: 0, crystals: 0, trophies: 0, chest: null };
    progress.totalMatches += 1;
    /* Battle Pass XP: +10 win / +3 loss; 1 level = 30 XP. */
    const bpXp = victory ? 10 : draw ? 3 : 3;
    progress.battlePassXp = (progress.battlePassXp || 0) + bpXp;
    reward.battlePassXp = bpXp;
    if (victory) {
      progress.wins += 1;
      progress.trophies += 30;
      progress.gold += 120;
      progress.crystals += 30;
      reward.gold = 120; reward.crystals = 30; reward.trophies = 30;
      const chest = chooseVictoryChest();
      progress.chests[chest] = (progress.chests[chest] || 0) + 1;
      reward.chest = chest;
    } else if (draw) {
      progress.trophies += 5;
      progress.gold += 25;
      progress.crystals += 5;
      reward.gold = 25; reward.crystals = 5; reward.trophies = 5;
    } else {
      progress.losses += 1;
      const lost = Math.min(15, progress.trophies);
      progress.trophies = Math.max(0, progress.trophies - 15);
      reward.trophies = -lost;
    }
    reward.trophiesAfter = progress.trophies;
    reward.goldAfter = progress.gold;
    reward.crystalsAfter = progress.crystals;
    reward.details = details;
    saveProgress();
    return reward;
  }

  /* ---------- Canvas menu rendering ---------- */

  function rarityInfo(card) { return RARITIES[card.rarity] || RARITIES.common; }
  function shorten(text, max) { const s = String(text || ''); return s.length > max ? s.slice(0, max - 1) + '…' : s; }
  function hitRect(p, r) { return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h; }
  function addButton(api, id, x, y, w, h) { api.G.buttons.push({ id, x, y, w, h }); }
  function button(api, id, x, y, w, h, label, sub = null, color = null) {
    if (api.renderButton) {
      api.renderButton(id, x, y, w, h, label, sub);
    } else {
      api.fillRound(x, y, w, h, 12, color || '#f5c75e');
      api.drawText(label, x + w / 2, y + h / 2, 14, '#243426', 'center', '900');
      addButton(api, id, x, y, w, h);
    }
  }
  function pill(api, text, x, y, w, h, bg = 'rgba(255,255,255,.07)', color = '#fff', size = 11) {
    api.fillRound(x, y, w, h, h / 2, bg); api.drawText(text, x + w / 2, y + h / 2, size, color, 'center', '800', w - 8);
  }

  function renderTopBar(api) {
    const { ctx, W, drawText, fillRound, strokeRound, drawCircle } = api;
    /* Ornate royal header: gold trim, crown crest, arena badge, live stats. */
    const headGrad = ctx.createLinearGradient(0, 12, 0, 90); headGrad.addColorStop(0, 'rgba(18,44,92,.97)'); headGrad.addColorStop(1, 'rgba(8,22,50,.97)');
    fillRound(12, 12, W - 24, 78, 16, headGrad); strokeRound(12, 12, W - 24, 78, 16, 'rgba(255,214,110,.55)', 1.5);
    ctx.save(); ctx.strokeStyle = 'rgba(255,214,110,.25)'; ctx.lineWidth = 1; roundRectInner(ctx, 16, 16, W - 32, 70, 12); ctx.restore();
    // Crown crest + logo.
    drawText('👑', 150, 30, 20, '#ffd66e', 'center', '900');
    drawText('Daun Royale', 174, 30, 17, '#ffe49a', 'left', '900', W - 330);
    drawText(getCurrentArena().label + ' · ' + getCurrentArena().name, 174, 50, 9, '#9fc4af', 'left', '800', W - 330);
    // Resource pills: trophies, gold, crystals.
    const stats = [
      { icon: '🏆', value: progress.trophies, color: '#ffd86f', label: 'кубки' },
      { icon: '🪙', value: progress.gold, color: '#ffd86f', label: 'золото' },
      { icon: '💎', value: progress.crystals, color: '#8fd8ff', label: 'кристаллы' }
    ];
    for (let i = 0; i < stats.length; i++) {
      const x = W - 196 + i * 43; const s = stats[i];   // leave top-right corner for the sound toggle
      fillRound(x - 16, 24, 34, 40, 10, 'rgba(255,255,255,.07)'); strokeRound(x - 16, 24, 34, 40, 10, 'rgba(255,214,110,.30)', .8);
      drawCircle(x, 30, 10, 'rgba(255,255,255,.10)', 'rgba(255,214,110,.4)', .7); drawText(s.icon, x, 30, 9, '#fff', 'center', '800');
      drawText(compactNum(s.value), x, 55, 10.5, s.color, 'center', '900', 32);
      void s.label;
    }
  }

  function compactNum(n) { const v = Math.floor(+n || 0); return v >= 100000 ? Math.floor(v / 1000) + 'k' : String(v); }

  /* Helper kept local so we don't rely on internals of game.js roundPath. */
  function roundRectInner(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, rr); else { ctx.moveTo(x + rr, y); ctx.lineTo(x + w - rr, y); ctx.quadraticCurveTo(x + w, y, x + w, y + rr); ctx.lineTo(x + w, y + h - rr); ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h); ctx.lineTo(x + rr, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - rr); ctx.lineTo(x, y + rr); ctx.quadraticCurveTo(x, y, x + rr, y); ctx.closePath(); }
    ctx.stroke();
  }

  /* Unified card face — identical renderer to the in-battle bottom hand
     (game.js renderUnifiedCard): big 2.5D icon, rarity frame, elixir
     droplet, Evolution / Heroism badge, level bar at bottom. */
  function renderCardMini(api, id, x, y, w, h, opts = {}) {
    const card = CARDS[id]; if (!card) return;
    const inDeck = getActiveDeck().includes(id); const selected = opts.selected != null ? opts.selected : inDeck;
    if (api.renderUnifiedCard) {
      api.renderUnifiedCard({ x, y, w, h }, id, { ...opts, selected, affordable: true });
    }
    // Register the complete card rectangle, not only its icon or title.
    addButton(api, 'info:' + id, x, y, w, h);
  }

  function G_anim(api) { return (api.G && api.G.anim) || (Date.now() / 1000); }

  function roundRectInnerPath(ctx, x, y, w, h, r) { const rr = Math.min(r, w / 2, h / 2); ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, rr); else { ctx.moveTo(x + rr, y); ctx.lineTo(x + w - rr, y); ctx.quadraticCurveTo(x + w, y, x + w, y + rr); ctx.lineTo(x + w, y + h - rr); ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h); ctx.lineTo(x + rr, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - rr); ctx.lineTo(x, y + rr); ctx.quadraticCurveTo(x, y, x + rr, y); ctx.closePath(); } }

  function cardFrameColor(api, card, x, y, w, h, selected) {
    const rarity = rarityInfo(card);
    if (card.rarity === 'legendary') {
      const ctx = api.ctx; const phase = Math.floor(G_anim(api) * 4) % 5;
      const colors = ['#ffd766', '#ff5f7a', '#bd77ff', '#5ee7ff', '#8dff9a', '#ffd766'];
      const grad = ctx.createLinearGradient(x, y, x + w, y + h);
      for (let i = 0; i <= 6; i++) grad.addColorStop(i / 6, colors[(i + phase) % 6]);
      return grad;
    }
    return selected ? '#ffe27b' : (rarity.color || '#a8b2bb');
  }

  function renderBattle(api) {
    const { W, drawText, fillRound, strokeRound, drawCircle } = api;
    const deck = getActiveDeck(); const avg = averageElixir(deck);
    fillRound(42, 118, W - 84, 148, 24, 'rgba(12,30,64,.92)'); strokeRound(42, 118, W - 84, 148, 24, 'rgba(255,214,110,.45)', 1.4);
    drawCircle(W / 2, 162, 38, '#16356b', '#ffd66e', 2); drawCircle(W / 2, 162, 30, '#2a4d9e');
    drawText('👑', W / 2, 163, 25, '#fff0b3', 'center', '900');
    drawText('Daun Royale', W / 2, 229, 30, '#ffe49a', 'center', '900'); drawText('Битва за три минуты', W / 2, 255, 12, '#cfe1d4', 'center', '700');
    const arena = getCurrentArena(); const nextArena = getNextArena();
    button(api, 'arena-list', 52, 292, W - 104, 28, arena.label + ' · ' + arena.name + ' · Башня ' + progress.towerLevel, 'Нажмите: все 6 арен');
    fillRound(42, 340, W - 84, 172, 20, 'rgba(12,30,64,.94)'); strokeRound(42, 340, W - 84, 172, 20, 'rgba(255,214,110,.35)', 1);
    drawText('Активная колода', W / 2, 367, 16, '#fff4c7', 'center', '900');
    drawText(deck.length + '/8 карт · средний эликсир ' + avg.toFixed(1), W / 2, 392, 11, '#9fc4af', 'center', '800');
    for (let i = 0; i < 8; i++) {
      const id = deck[i]; const x = 57 + (i % 4) * 108; const y = 413 + Math.floor(i / 4) * 45;
      if (id) { drawCircle(x, y + 7, 9, '#315f91'); drawText(CARDS[id].cost, x, y + 7, 9, '#fff', 'center', '900'); drawText(shorten(CARDS[id].name, 12), x + 15, y + 7, 9.5, '#e7f3df', 'left', '700', 78); }
      else api.drawText('Пустой слот', x, y + 7, 9, '#9fc4af', 'left', '700');
    }
    fillRound(42, 528, W - 84, 120, 18, 'rgba(12,30,64,.80)'); strokeRound(42, 528, W - 84, 120, 18, 'rgba(255,214,110,.28)', 1);
    drawText('8 карт · 4 активные + 1 следующая', W / 2, 558, 12, '#e1eddc', 'center', '800');
    drawText('Эликсир ×2 в последнюю минуту', W / 2, 579, 10, '#ffdf75', 'center', '800');
    drawText('Кубки +30 за победу · сундук за победу', W / 2, 597, 10, '#9fc4af', 'center', '700');
    drawText(nextArena ? 'До ' + nextArena.label + ': ' + Math.max(0, nextArena.minTrophies - progress.trophies) + ' кубков' : 'Все 6 арен открыты', W / 2, 615, 10, '#ffdf75', 'center', '700');
    const mp = window.DaunMultiplayer;
    const matchmaking = !!(mp && mp.isMatchmaking && mp.isMatchmaking());
    button(api, 'start', W / 2 - 120, 681, 240, 54, matchmaking ? 'ОТМЕНА ПОИСКА' : 'В БОЙ',
      matchmaking ? 'Ищем соперника… 10 сек → бот' : 'Онлайн 1 на 1 · поиск соперника');
    button(api, 'start-offline', W / 2 - 120, 741, 240, 30, 'Тренировка с ботом (офлайн)');
    button(api, 'tab:battlepass', W / 2 - 120, 776, 240, 26, '🎫 Батл Пасс · ' + battlePassLevel(progress) + '/30');
  }

  function renderDeck(api) {
    const { W, drawText } = api; const G = api.G; const deck = getActiveDeck(); const avg = averageElixir(deck);
    drawText('Конструктор колоды', W / 2, 137, 21, '#ffe49a', 'center', '900');
    drawText('Выберите любые 8 открытых карт · закрытые под замком', W / 2, 161, 11, '#9fc4af', 'center', '800');
    pill(api, deck.length + '/8', 42, 179, 76, 28, '#244d3c', '#fff', 11);
    pill(api, 'Средний эликсир ' + avg.toFixed(1), 130, 179, 150, 28, 'rgba(117,71,177,.35)', '#f1e5ff', 10);
    if (deck.length === 8) pill(api, 'Колода готова', 292, 179, 120, 28, 'rgba(55,130,75,.35)', '#bdf4c9', 10);
    else pill(api, 'Нужно ' + (8 - deck.length), 292, 179, 120, 28, 'rgba(255,255,255,.06)', '#ffdf75', 10);
    // Full-size cards identical to the in-battle hand; paged to fit every card.
    const cols = 5; const gap = 5; const x0 = 13; const y0 = 218; const cardW = 100; const cardH = 119; const perPage = 15;
    const pageCount = Math.max(1, Math.ceil(CARD_IDS.length / perPage));
    let page = Math.max(0, Math.min(pageCount - 1, Math.floor(+G.deckPage || 0))); G.deckPage = page;
    const pageIds = CARD_IDS.slice(page * perPage, page * perPage + perPage);
    for (let i = 0; i < pageIds.length; i++) {
      const id = pageIds[i]; const col = i % cols; const row = Math.floor(i / cols);
      renderCardMini(api, id, x0 + col * (cardW + gap), y0 + row * (cardH + gap), cardW, cardH, { selected: deck.includes(id) });
    }
    button(api, 'deck-page-prev', 24, 748, 120, 32, '← ' + (page + 1) + '/' + pageCount);
    button(api, 'deck-page-next', W - 144, 748, 120, 32, '→ След.');
  }

  function renderCollection(api) {
    const { W, drawText } = api; const G = api.G;
    drawText('Коллекция', W / 2, 137, 22, '#ffe49a', 'center', '900');
    const counts = { common: 0, rare: 0, epic: 0, legendary: 0 };
    for (const id of CARD_IDS) counts[CARDS[id].rarity] = (counts[CARDS[id].rarity] || 0) + 1;
    const unlockedCount = unlockedCardIds().length; const lockedCount = CARD_IDS.length - unlockedCount;
    drawText(unlockedCount + ' открыто · ' + lockedCount + ' под замком · ' + CARD_IDS.length + ' уникальных карт', W / 2, 161, 11, '#9fc4af', 'center', '800');
    let x = 45; const y = 179;
    for (const key of Object.keys(RARITIES)) { pill(api, RARITIES[key].name, x, y, 108, 25, 'rgba(255,255,255,.06)', RARITIES[key].color, 8.5); x += 116; }
    // Full-size cards identical to the in-battle hand; paged to fit every card.
    const cols = 5; const gap = 5; const x0 = 13; const y0 = 223; const cardW = 100; const cardH = 119; const perPage = 15;
    const pageCount = Math.max(1, Math.ceil(CARD_IDS.length / perPage));
    let page = Math.max(0, Math.min(pageCount - 1, Math.floor(+G.collectionPage || 0))); G.collectionPage = page;
    const pageIds = CARD_IDS.slice(page * perPage, page * perPage + perPage);
    for (let i = 0; i < pageIds.length; i++) {
      const id = pageIds[i]; const col = i % cols; const row = Math.floor(i / cols);
      renderCardMini(api, id, x0 + col * (cardW + gap), y0 + row * (cardH + gap), cardW, cardH);
    }
    button(api, 'collection-page-prev', 24, 748, 120, 32, '← ' + (page + 1) + '/' + pageCount);
    button(api, 'collection-page-next', W - 144, 748, 120, 32, '→ След.');
    void counts;
  }

  function renderCardShop(api) {
    const { W, drawText, fillRound, strokeRound } = api; const G = api.G;
    const locked = CARD_IDS.filter(id => !isCardUnlocked(id));
    const perPage = 6; const pageCount = Math.max(1, Math.ceil(locked.length / perPage));
    const page = Math.max(0, Math.min(pageCount - 1, Math.floor(+G.shopPage || 0))); G.shopPage = page;
    drawText('Карты под замком', W / 2, 140, 21, '#ffe49a', 'center', '900');
    drawText('Открыть за золото или кристаллы · страница ' + (page + 1) + '/' + pageCount, W / 2, 163, 10, '#9fc4af', 'center', '800');
    button(api, 'shop-back', 24, 112, 112, 30, '← Назад');
    const pageIds = locked.slice(page * perPage, page * perPage + perPage);
    let y = 190; const rowH = 76;
    for (const id of pageIds) {
      const card = CARDS[id]; const arena = getCardArena(id); const cost = getCardUnlockCost(id) || { gold: 0, crystals: 0 };
      fillRound(24, y, W - 48, rowH - 7, 12, 'rgba(12,30,64,.94)'); strokeRound(24, y, W - 48, rowH - 7, 12, '#7c8984', 1);
      drawText('🔒', 43, y + 24, 15, '#ffdf8b', 'center', '900');
      drawText(shorten(card.name, 19), 62, y + 19, 12, '#fff4c7', 'left', '900', W - 245);
      drawText(arena.label + ' · ' + arena.name, 62, y + 39, 8.5, '#ffdf8b', 'left', '800', W - 245);
      drawText(shorten(card.role || '', 38), 62, y + 54, 7.5, '#9fc4af', 'left', '600', W - 245);
      button(api, 'buy-card-gold:' + id, W - 174, y + 8, 72, 28, '🪙 ' + cost.gold);
      button(api, 'buy-card-crystal:' + id, W - 174, y + 39, 72, 28, '💎 ' + cost.crystals);
      y += rowH;
    }
    if (!pageIds.length) drawText('Все 30 карт уже открыты!', W / 2, 420, 15, '#bdf4c9', 'center', '900');
    button(api, 'shop-page-prev', 24, 735, 120, 34, '←', null, '#d7b45c');
    button(api, 'shop-page-next', W - 144, 735, 120, 34, '→', null, '#d7b45c');
    // Keep pagination buttons hit-testable even on a single page; handlers clamp.
    drawText(pageCount > 1 ? 'Листайте каталог' : 'Каталог', W / 2, 752, 9, '#9fc4af', 'center', '800');
  }

  function renderShop(api) {
    if (api.G.shopSection === 'cards') { renderCardShop(api); return; }
    const { W, drawText, fillRound, strokeRound } = api;
    drawText('Магазин / Сундуки', W / 2, 137, 22, '#ffe49a', 'center', '900');
    drawText('Сундуки за победу · золото · карты · кристаллы', W / 2, 161, 11, '#9fc4af', 'center', '800');
    let y = 184;
    for (const type of CHEST_IDS) {
      const config = CHEST_TYPES[type]; const count = progress.chests[type] || 0; const h = 100;
      fillRound(24, y, W - 48, h, 16, 'rgba(12,30,64,.94)'); strokeRound(24, y, W - 48, h, 16, config.color, count ? 1.8 : 1);
      if (api.drawChest) api.drawChest(57, y + 46, 62, 52, { color: config.color, dark: config.dark }, type);
      else { api.drawCircle(57, y + 43, 24, config.dark, config.color, 2); }
      drawText(config.name + ' сундук', 92, y + 23, 15, '#fff4c7', 'left', '900'); drawText('Доступно: ' + count, 92, y + 47, 10, config.color, 'left', '800');
      drawText(type === 'magic' ? 'Много карт · эпики и легендарки' : type === 'gold' ? 'Больше золота · редкие карты' : 'Золото · обычные и редкие карты', 92, y + 68, 9, '#9fc4af', 'left', '700', W - 120);
      button(api, 'open-chest:' + type, W - 135, y + 14, 104, 32, 'Открыть', null, config.color);
      button(api, 'buy-chest:' + type, W - 135, y + 54, 104, 32, 'Купить', '💎 ' + config.priceCrystals, config.color);
      // Ornate procedural chest art rendered above.
      y += h + 12;
    }
    const towerCost = towerUpgradeCost(); const maxTower = towerCost == null;
    fillRound(24, y, W - 48, 112, 16, 'rgba(12,30,64,.94)'); strokeRound(24, y, W - 48, 112, 16, '#ffd774', 1);
    drawText('Уровень башен', 42, y + 24, 15, '#fff4c7', 'left', '900'); drawText('Текущий ' + progress.towerLevel + (maxTower ? ' · максимум' : ' · следующий ' + (progress.towerLevel + 1)), 42, y + 48, 11, '#9fc4af', 'left', '800');
    drawText('+10% HP / урон башен за уровень', 42, y + 72, 10, '#ffdf75', 'left', '700');
    button(api, 'upgrade-tower', W - 154, y + 34, 124, 40, maxTower ? 'Максимум' : 'Прокачать', maxTower ? null : '🪙 ' + towerCost);
    const lockedCount = CARD_IDS.filter(id => !isCardUnlocked(id)).length;
    if (!progress.lastChest && !api.G.chestReward) {
      button(api, 'shop-cards', 24, y + 116, W - 48, 34, 'Карты за золото/кристаллы', lockedCount + ' закрыто · с арены и магазина');
    }
    if (progress.lastChest) renderChestReward(api, progress.lastChest);
    // G.chestReward can hold a just-opened reward supplied by the caller.
    if (api.G.chestReward && (!progress.lastChest || api.G.chestReward.at !== progress.lastChest.at)) renderChestReward(api, api.G.chestReward);
  }

  function renderChestReward(api, reward) {
    const { W, H, drawText, fillRound, strokeRound } = api;
    const panelX = 34; const panelW = W - 68; const panelH = 165; const panelY = H - panelH - 132;
    fillRound(panelX, panelY, panelW, panelH, 18, 'rgba(7,22,44,.98)'); strokeRound(panelX, panelY, panelW, panelH, 18, '#ffd774', 2);
    drawText('Сундук открыт!', W / 2, panelY + 24, 17, '#ffdf75', 'center', '900');
    drawText(reward.name || CHEST_TYPES[reward.type].name || 'Сундук', W / 2, panelY + 47, 12, '#fff', 'center', '800');
    drawText('+' + (reward.gold || 0) + ' золота' + (reward.crystals ? ' · +' + reward.crystals + ' кристаллов' : ''), W / 2, panelY + 70, 11, '#ffd86f', 'center', '900');
    const cards = reward.cards || [];
    const line = cards.map(c => (CARDS[c.id] ? CARDS[c.id].name : c.name || c.id) + (c.count > 1 ? ' ×' + c.count : '')).join(', ');
    drawText(shorten(line || 'Карты', 72), W / 2, panelY + 96, 10, '#d5e6d8', 'center', '700', panelW - 30);
    const extras = [];
    if (reward.evolutionShard) extras.push('🌀 Эволюция: ' + reward.evolutionShard.name);
    if (reward.evolutionJoker) extras.push('🃏 Дикий осколок-джокер');
    if (reward.heroismShard) extras.push('🦸 Героизм: ' + reward.heroismShard.name + ' +' + reward.heroismShard.amount);
    drawText(shorten(extras.join(' · ') || 'Дубликаты можно тратить на прокачку карт', 90), W / 2, panelY + 119, 9, '#9fc4af', 'center', '700');
    button(api, 'close-chest-reward', W / 2 - 55, panelY + 136, 110, 23, 'Закрыть');
  }

  function renderCardInfo(api, id) {
    const card = CARDS[id]; if (!card) return;
    const { W, H, drawText, fillRound, strokeRound } = api;
    const scaled = getScaledCard(id); const rarity = rarityInfo(card); const level = getCardLevel(id); const copies = getCardCopies(id); const req = upgradeRequirements(id);
    const inDeck = getActiveDeck().includes(id); const deck = getActiveDeck();
    fillRound(0, 0, W, H, 0, 'rgba(5,14,32,.86)'); // opaque-enough scrim; no accidental match taps behind.
    // The scrim is drawn with alpha, then restored by renderer; panel remains solid.
    api.ctx.save(); api.ctx.globalAlpha = 1;
    const panelGrad = api.ctx.createLinearGradient(30, 118, 30, 768); panelGrad.addColorStop(0, '#142c58'); panelGrad.addColorStop(1, '#0b1d3c');
    fillRound(30, 118, W - 60, 650, 24, panelGrad); strokeRound(30, 118, W - 60, 650, 24, rarity.color, 2); api.ctx.restore();
    // Rarity inner trim + shimmer for legendary.
    api.ctx.save(); api.ctx.strokeStyle = 'rgba(255,255,255,.18)'; api.ctx.lineWidth = 1; roundRectInner(api.ctx, 35, 123, W - 70, 640, 20); api.ctx.restore();

    if (!isCardUnlocked(id)) {
      const arena = getCardArena(id); const unlockCost = getCardUnlockCost(id) || { gold: 0, crystals: 0 };
      drawText('🔒', 64, 153, 30, '#ffdf8b', 'center', '900');
      drawText(shorten(card.name, 23), 96, 145, 19, '#fff4c7', 'left', '900', W - 150);
      drawText('🔒 Закрыта · ' + rarity.name + ' · ' + (card.type === 'spell' ? 'Заклинание' : card.kind === 'building' ? 'Здание' : 'Юнит'), 96, 170, 11, rarity.color, 'left', '800', W - 150);
      pill(api, arena.label, 30, 195, 132, 30, 'rgba(255,201,79,.18)', '#ffdf8b', 10);
      pill(api, 'Копии ' + copies, 174, 195, 108, 30, 'rgba(255,255,255,.07)', '#fff', 10);
      pill(api, 'Закрыта', 294, 195, 108, 30, 'rgba(255,255,255,.05)', '#cfe1d4', 10);
      drawText('Открывается с арены', W / 2, 265, 11, '#9fc4af', 'center', '800'); drawText(arena.name + ' · ' + arena.label, W / 2, 292, 15, '#ffe49a', 'center', '900', W - 80);
      drawText('Арена открывается за кубки; карта выпадает из сундуков.', W / 2, 323, 10.5, '#cfe1d4', 'center', '700', W - 90);
      drawText('Или купить открытие сейчас в магазине:', W / 2, 350, 10.5, '#9fc4af', 'center', '700', W - 90);
      button(api, 'buy-card-gold:' + id, 45, 392, W - 90, 44, 'Купить за золото', '🪙 ' + unlockCost.gold);
      button(api, 'buy-card-crystal:' + id, 45, 446, W - 90, 44, 'Купить за кристаллы', '💎 ' + unlockCost.crystals);
      button(api, 'close-info', 45, 654, W - 90, 42, 'Закрыть');
      void H;
      return;
    }

    api.drawCircle(64, 153, 22, rarity.dark || '#244d3c', rarity.color, 2); if (api.drawCardIcon) api.drawCardIcon(card, 64, 153, 0.65);
    drawText(shorten(card.name, 23), 96, 145, 19, '#fff4c7', 'left', '900', W - 150); drawText(rarity.name + ' · ' + (card.type === 'spell' ? 'Заклинание' : card.kind === 'building' ? 'Здание' : 'Юнит'), 96, 170, 11, rarity.color, 'left', '800', W - 150);
    pill(api, '⚡ ' + card.cost, 30, 195, 82, 30, 'rgba(117,71,177,.38)', '#f1e5ff', 11); pill(api, 'Уровень ' + level + '/' + MAX_CARD_LEVEL, 120, 195, 118, 30, 'rgba(255,255,255,.07)', '#fff', 10); pill(api, 'Копии ' + copies, 246, 195, 92, 30, 'rgba(255,255,255,.07)', '#fff', 10); pill(api, inDeck ? 'В колоде' : 'Не в колоде', 346, 195, 104, 30, inDeck ? 'rgba(55,130,75,.35)' : 'rgba(255,255,255,.05)', inDeck ? '#bdf4c9' : '#cfe1d4', 9);
    drawText(card.role || '', W / 2, 251, 12, '#e1eddc', 'center', '700', W - 80);
    let y = 280;
    function line(label, value) { drawText(label, 48, y, 11, '#9fc4af', 'left', '800'); drawText(String(value), W - 48, y, 11, '#fff', 'right', '800', W - 250); y += 27; }
    if (card.type === 'spell') {
      line('Урон', scaled.damage || '—'); line('Радиус', card.radius); line('Цель', 'враги по площади');
      if (card.id === 'freeze') line('Заморозка', (card.freezeDuration || 0).toFixed(1) + ' сек');
      if (card.id === 'poison') { line('Яд', (scaled.poisonDps || card.poisonDps || 0) + ' / сек · ' + card.poisonDuration + ' сек'); }
      if (card.id === 'lightning') line('Количество молний', card.strikeCount || 1);
      if (card.id === 'zap') line('Краткий стан', (card.stunDuration || 0).toFixed(1) + ' сек');
      if (card.id === 'log') line('Тип', 'удар бревном');
    } else {
      line('HP', scaled.hp); line('Урон', scaled.damage || '—'); line('Скорость атаки', card.hitSpeed + ' сек'); line('Скорость', card.speed || '0'); line('Дальность', card.range); line('Цель', TARGET_LABEL[card.targets] || card.targets); if (card.count > 1) line('Количество', card.count);
      if (card.flying) line('Передвижение', 'Летает');
      if (card.jumpsRiver) line('Река', 'Прыгает через реку');
      if (card.splashRadius) line('Сплеш', card.splashRadius);
      if (card.dash) line('Рывок', 'После бега урон ×' + (card.dashMultiplier || 2));
      if (card.spawnUnitType) line('Призыв', card.spawnUnitType + ' · каждые ' + (card.spawnInterval || 1) + ' сек');
      if (card.kind === 'building') { line('Здание', 'Живёт ' + (card.lifetime || '∞') + ' сек'); }
      if (card.id === 'inferno_tower') { line('Макс. урон', scaled.infernoMaxDamage); line('Разгон', (card.infernoRampTime || 4) + ' сек на одной цели'); }
    }
    y = Math.min(y, 540);
    drawText('Прокачка за золото + дубликаты', W / 2, 548, 13, '#ffdf75', 'center', '900');
    if (req) {
      drawText('Золото ' + req.gold + ' · дубликаты ' + req.duplicates + ' · есть ' + req.copies, W / 2, 574, 10.5, canUpgradeCard(id) ? '#bdf4c9' : '#ffb3a8', 'center', '800', W - 70);
      button(api, 'info-upgrade', 45, 595, W - 90, 42, 'Прокачать до ' + req.nextLevel, canUpgradeCard(id) ? 'Доступно' : 'Не хватает ресурсов');
    } else drawText('Максимальный уровень 16', W / 2, 585, 12, '#ffd774', 'center', '900');
    /* Evolution + Heroism shard status. */
    const evoShards = getEvolutionShards(id); const jokers = getEvolutionJokers(); const evoReady = (evoShards + jokers) >= EVOLUTION_SHARDS_REQUIRED;
    const heroShards = getHeroismShards(id); const heroReady = heroShards >= HEROISM_SHARDS_REQUIRED;
    if (!isEvolutionUnlocked(id)) { /* shown in press/hold hints in battle; keep collection compact */ }
    void evoShards; void jokers; void evoReady; void heroShards; void heroReady;
    const toggleLabel = inDeck ? 'Убрать из колоды' : deck.length < 8 ? 'Добавить в колоду' : 'Колода заполнена';
    button(api, 'info-toggle-deck', 45, 654, 210, 42, toggleLabel); button(api, 'close-info', 265, 654, 210, 42, 'Закрыть');
    // Keep H referenced for future layouts without forcing callers to provide extra data.
    void H;
  }

  function renderProfile(api) {
    const { W, drawText, fillRound, strokeRound } = api; const ctx = api.ctx;
    const prof = getProfile(); const mp = window.DaunMultiplayer; const clan = mp && mp.clan;
    drawText('Профиль', W / 2, 137, 22, '#ffe49a', 'center', '900');
    // Banner preview + identity.
    const bg = (COSMETICS.background.find(c => c.id === prof.backgroundId) || COSMETICS.background[0] || {});
    const frame = (COSMETICS.frame.find(c => c.id === prof.frameId) || COSMETICS.frame[0] || {});
    const avatar = (COSMETICS.avatar.find(c => c.id === prof.avatarId) || COSMETICS.avatar[0] || {});
    fillRound(24, 175, W - 48, 118, 18, bg.color || '#123a7a'); strokeRound(24, 175, W - 48, 118, 18, frame.color || '#ffd66e', 3);
    api.drawCircle(78, 234, 34, 'rgba(255,255,255,.12)', frame.color || '#ffd66e', 3); drawText(avatar.emoji || '👑', 78, 234, 30, '#fff', 'center', '900');
    drawText(shorten(prof.username, 18), 124, 213, 19, '#fff4c7', 'left', '900', W - 170);
    drawText('🛡 ' + shorten(prof.clanName || 'Без клана', 24), 124, 241, 10.5, '#cfe1d4', 'left', '700', W - 170);
    drawText('Уровень ' + prof.level + ' · 🏆 ' + prof.trophies + ' · Победы ' + prof.wins + ' / ' + prof.losses, 124, 263, 10, '#ffdf75', 'left', '800', W - 170);
    void ctx;

    // Cosmetic pickers.
    let y = 320;
    function cosmeticSection(kind, title) {
      drawText(title, 28, y, 12, '#ffdf75', 'left', '900'); y += 18;
      const items = cosmeticList(kind); const selected = progress[kind + 'Id'];
      const perRow = 4; const cellW = (W - 56) / perRow; const cellH = 52;
      for (let i = 0; i < items.length; i++) {
        const item = items[i]; const col = i % perRow; const row = Math.floor(i / perRow);
        const x = 24 + col * cellW; const iy = y + row * cellH; const w = cellW - 6; const h = cellH - 6;
        const unlocked = isCosmeticUnlocked(kind, item.id); const active = selected === item.id;
        fillRound(x, iy, w, h, 9, active ? 'rgba(255,214,110,.18)' : 'rgba(255,255,255,.04)'); strokeRound(x, iy, w, h, 9, active ? '#ffdf75' : unlocked ? 'rgba(255,255,255,.18)' : '#566684', active ? 1.8 : 1);
        drawText(item.emoji || '•', x + 15, iy + h / 2, 16, unlocked ? '#fff' : '#7d8ba6', 'center', '900');
        drawText(shorten(item.name, 12), x + 29, iy + h / 2 - 6, 8, unlocked ? '#fff4c7' : '#9ba9a3', 'left', '800', w - 33);
        let hint = unlocked ? (item.unlock === 'free' ? 'Открыто' : 'Открыто') : item.unlock === 'trophies' ? '🏆 ' + (item.amount || 0) : 'Батл Пасс ' + (item.amount || 0);
        drawText(unlocked ? (active ? 'Выбрано' : 'Выбрать') : shorten(hint, 14), x + 29, iy + h / 2 + 8, 7, unlocked ? '#bdf4c9' : '#a8bbb1', 'left', '700', w - 33);
        addButton(api, (unlocked ? 'profile-set-' + kind + ':' : 'profile-locked:') + item.id, x, iy, w, h);
      }
      y += Math.ceil(items.length / perRow) * cellH + 12;
    }
    cosmeticSection('avatar', 'Аватарка');
    cosmeticSection('background', 'Фон');
    cosmeticSection('frame', 'Украшение / рамка');

    // Evolution + Heroism claims.
    if (y < 700) {
      const readyEvo = CARD_IDS.filter(cid => !isEvolutionUnlocked(cid) && (getEvolutionShards(cid) + getEvolutionJokers()) >= EVOLUTION_SHARDS_REQUIRED).slice(0, 4);
      const readyHero = CARD_IDS.filter(cid => !isHeroic(cid) && getHeroismShards(cid) >= HEROISM_SHARDS_REQUIRED).slice(0, 4);
      if (readyEvo.length || readyHero.length) {
        drawText('Открытия', 28, y, 12, '#ffdf75', 'left', '900'); y += 18;
        for (const cid of readyEvo) { button(api, 'claim-evolution:' + cid, 24, y, W - 48, 28, '🌀 Открыть эволюцию: ' + shorten(CARDS[cid].name, 18)); y += 34; if (y > 690) break; }
        for (const cid of readyHero) { if (y > 690) break; button(api, 'claim-heroism:' + cid, 24, y, W - 48, 28, '🦸 Открыть героизм: ' + shorten(CARDS[cid].name, 18)); y += 34; }
      }
    }

    // View another player's profile.
    if (api.G.viewedProfile) {
      const vp = api.G.viewedProfile;
      fillRound(24, Math.min(y, 700), W - 48, 92, 14, 'rgba(12,30,64,.94)'); strokeRound(24, Math.min(y, 700), W - 48, 92, 14, '#ffd66e', 1);
      const vAvatar = (COSMETICS.avatar.find(c => c.id === vp.avatarId) || {}).emoji || '👑';
      drawText(vAvatar, 48, Math.min(y, 700) + 34, 24, '#fff', 'center', '900');
      drawText(vp.username || 'Игрок', 78, Math.min(y, 700) + 26, 13, '#fff4c7', 'left', '900', W - 120);
      drawText('Клан: ' + (vp.clanName || '—') + ' · Уровень ' + (vp.level || 1), 78, Math.min(y, 700) + 48, 9, '#cfe1d4', 'left', '700', W - 120);
      drawText('🏆 ' + (vp.trophies || 0), 78, Math.min(y, 700) + 66, 9, '#ffdf75', 'left', '800');
      button(api, 'profile-clear-view', W - 110, Math.min(y, 700) + 30, 88, 30, 'Закрыть');
    }
  }

  function renderBattlePass(api) {
    const { W, drawText, fillRound, strokeRound } = api;
    drawText('Батл Пасс', W / 2, 137, 22, '#ffe49a', 'center', '900');
    const bp = battlePassProgress(progress);
    drawText('Уровень ' + bp.level + ' / ' + BATTLE_PASS_LEVELS + ' · XP ' + bp.into + ' / ' + bp.needed + ' · всего ' + bp.xp, W / 2, 161, 10.5, '#9fc4af', 'center', '800');
    // Glossy progress bar.
    const bx = 24; const bw = W - 48; const by = 180;
    fillRound(bx, by, bw, 22, 11, 'rgba(4,12,30,.85)'); strokeRound(bx, by, bw, 22, 11, 'rgba(255,214,110,.4)', 1);
    const fill = bp.level >= BATTLE_PASS_LEVELS ? bw - 4 : Math.max(1, (bw - 4) * (bp.into / bp.needed));
    fillRound(bx + 2, by + 2, fill, 18, 9, '#b56cff');
    ctx_fillShine(api, bx + 2, by + 2, fill, 8);
    drawText('+10 XP за победу · +3 XP за поражение · 1 уровень = 30 XP', W / 2, 218, 9.5, '#cfe1d4', 'center', '700');

    const perPage = 10; const pageCount = Math.ceil(BATTLE_PASS_LEVELS / perPage);
    let page = Math.max(0, Math.min(pageCount - 1, Math.floor(+api.G.battlePassPage || 0))); api.G.battlePassPage = page;
    const rowH = 44; let y = 240;
    const claimed = progress.battlePassClaimed || [];
    const startLevel = page * perPage + 1;
    for (let level = startLevel; level < startLevel + perPage && level <= BATTLE_PASS_LEVELS; level++) {
      const reward = BATTLE_PASS_REWARDS[level - 1]; const unlocked = bp.level >= level; const got = claimed.includes(level);
      const active = unlocked && !got;
      fillRound(24, y, W - 48, rowH - 6, 10, got ? 'rgba(55,130,75,.18)' : unlocked ? 'rgba(255,214,110,.12)' : 'rgba(12,30,64,.72)');
      strokeRound(24, y, W - 48, rowH - 6, 10, got ? '#8dff9a' : unlocked ? '#ffd66e' : '#566684', active ? 1.5 : 1);
      api.drawCircle(44, y + 17, 12, got ? '#37834b' : unlocked ? '#7547b1' : '#1b2a44', got ? '#8dff9a' : unlocked ? '#ffd66e' : '#566684', 1); drawText(level, 44, y + 17, 9.5, '#fff', 'center', '900');
      drawText(rewardLabel(reward), 66, y + 12, 10.5, unlocked ? '#fff4c7' : '#a8bbb1', 'left', '800', W - 175);
      drawText(rewardTypeLabel(reward), 66, y + 26, 8, '#9fc4af', 'left', '600', W - 175);
      if (got) drawText('✓', W - 36, y + 17, 14, '#8dff9a', 'center', '900');
      else button(api, 'bp-claim:' + level, W - 112, y + 6, 84, 24, unlocked ? 'Забрать' : 'Закрыто');
      y += rowH;
    }
    button(api, 'bp-page-prev', 24, 694, 120, 32, '← ' + (page + 1) + '/' + pageCount);
    button(api, 'bp-page-next', W - 144, 694, 120, 32, '→ След.');
    drawText('Страницы показывают все 30 уровней', W / 2, 712, 8.5, '#9fc4af', 'center', '700');
  }

  function ctx_fillShine(api, x, y, w, h) { if (w <= 0) return; api.ctx.save(); api.ctx.globalAlpha = .35; api.ctx.fillStyle = '#ffffff'; api.ctx.fillRect(x, y, w, h); api.ctx.restore(); }

  function rewardLabel(reward) {
    if (!reward) return '';
    if (reward.type === 'gold') return '🪙 ' + (reward.amount || 0) + ' монет';
    if (reward.type === 'chest') return '📦 ' + (reward.label || 'Сундук');
    if (reward.type === 'evolution') return '🌀 Осколок эволюции ×' + (reward.amount || 1);
    if (reward.type === 'evolutionJoker') return '🃏 Дикий осколок-джокер ×' + (reward.amount || 1);
    if (reward.type === 'heroism') { const c = CARDS[reward.cardId]; return '🦸 Героизм: ' + shorten(c ? c.name : reward.cardId, 14) + ' ×' + (reward.amount || 10); }
    if (reward.type === 'avatar') return '👤 Аватарка';
    if (reward.type === 'background') return '🖼 Фон';
    if (reward.type === 'frame') return '🛡 Украшение / рамка';
    if (reward.type === 'emblem') return '🛡 Герб';
    return reward.label || reward.type;
  }
  function rewardTypeLabel(reward) { return reward && reward.type === 'chest' ? 'Сундук' : reward && reward.type === 'gold' ? 'Монеты' : reward ? 'Награда' : ''; }

  function renderBattlePassPaged(api) { renderBattlePass(api); }

  /* Render Battle Pass in 3 pages of 10 to keep canvas readable; reuse renderer per page. */
  function renderBattlePassFull(api) { renderBattlePass(api); }

  function renderArenaList(api) {
    const { W, H, drawText, fillRound, strokeRound } = api;
    fillRound(0, 0, W, H, 0, 'rgba(5,14,32,.88)');
    const panelX = 22; const panelW = W - 44; const panelH = H - 190; const panelY = 112;
    fillRound(panelX, panelY, panelW, panelH, 22, '#0b1d3c'); strokeRound(panelX, panelY, panelW, panelH, 22, '#ffd66e', 2);
    drawText('Путь арен · все 6 арен', W / 2, panelY + 30, 18, '#ffe49a', 'center', '900');
    drawText('Награды за кубки · карты каждой арены', W / 2, panelY + 54, 10, '#9fc4af', 'center', '800');
    const current = getCurrentArena(); const arenas = ARENAS.slice(0, 6);
    let y = panelY + 78; const rowH = Math.min(78, (panelH - 110) / arenas.length);
    for (const arena of arenas) {
      const unlocked = (progress.trophies || 0) >= arena.minTrophies; const active = current.number === arena.number;
      fillRound(panelX + 14, y, panelW - 28, rowH - 8, 12, active ? 'rgba(255,214,110,.16)' : 'rgba(12,30,64,.82)'); strokeRound(panelX + 14, y, panelW - 28, rowH - 8, 12, active ? '#ffd66e' : unlocked ? '#78a58c' : '#566684', active ? 1.6 : 1);
      const cards = CARD_IDS.filter(id => (CARDS[id].unlockArena || 1) === arena.number);
      const cardNames = cards.map(id => CARDS[id].name).slice(0, 5).join(', ') + (cards.length > 5 ? '…' : '');
      drawText(arena.number + '. ' + arena.name + (active ? ' · текущая' : ''), panelX + 26, y + 16, 12, active ? '#ffdf75' : '#fff4c7', 'left', '900', panelW - 50);
      drawText('🏆 ' + arena.minTrophies + '+ кубков · ' + (unlocked ? 'открыта' : 'закрыта') + ' · Арена ' + arena.number, panelX + 26, y + 34, 9, unlocked ? '#bdf4c9' : '#a8bbb1', 'left', '700', panelW - 50);
      drawText('Карты арены: ' + (cardNames || 'Стартовые карты'), panelX + 26, y + 51, 8.5, '#cfe1d4', 'left', '600', panelW - 50);
      if (rowH > 62) drawText('Награды за кубки: карты, сундуки, осколки · порог ' + arena.minTrophies, panelX + 26, y + 64, 7.5, '#9fc4af', 'left', '600', panelW - 50);
      y += rowH;
    }
    button(api, 'arena-close', W / 2 - 70, panelY + panelH - 46, 140, 34, 'Закрыть');
  }

  function renderMenu(api) {
    const { W, drawText } = api; const G = api.G; G.tab = G.tab || 'battle';
    renderTopBar(api);
    const panelGrad = api.ctx.createLinearGradient(12, 101, 12, 813); panelGrad.addColorStop(0, 'rgba(12,30,64,.94)'); panelGrad.addColorStop(1, 'rgba(8,20,44,.96)');
    api.fillRound(12, 101, W - 24, 712, 22, panelGrad); api.strokeRound(12, 101, W - 24, 712, 22, 'rgba(255,214,110,.35)', 1.3);
    if (G.tab === 'deck') renderDeck(api);
    else if (G.tab === 'shop') renderShop(api);
    else if (G.tab === 'collection') renderCollection(api);
    else if (G.tab === 'battlepass') renderBattlePass(api);
    else if (G.tab === 'profile') renderProfile(api);
    else if (G.tab === 'friends' && window.DaunMultiplayer && window.DaunMultiplayer.renderFriendsCanvas) window.DaunMultiplayer.renderFriendsCanvas(api);
    else if (G.tab === 'clans' && window.DaunMultiplayer && window.DaunMultiplayer.renderClansCanvas) window.DaunMultiplayer.renderClansCanvas(api);
    else renderBattle(api);
    // Toast feedback.
    if (G.toastTime > 0 && G.toast) pill(api, shorten(G.toast, 58), 35, 790, W - 70, 28, 'rgba(12,24,20,.96)', '#fff4c7', 10);
    // Bottom royal navigation.
    const tabW = W / TABS.length; const tabsY = 832; const tabsH = 108;
    const navGrad = api.ctx.createLinearGradient(0, tabsY - 4, 0, api.H || 960); navGrad.addColorStop(0, 'rgba(10,26,56,.99)'); navGrad.addColorStop(1, 'rgba(6,16,36,.99)');
    api.fillRound(0, tabsY - 4, W, tabsH + 4, 0, navGrad); api.drawLine(0, tabsY, W, tabsY, 'rgba(255,214,110,.30)', 1);
    // Gold shimmer along the top edge.
    api.ctx.save(); api.ctx.strokeStyle = 'rgba(255,214,110,.5)'; api.ctx.lineWidth = 1; api.ctx.beginPath(); api.ctx.moveTo(0, tabsY + .5); api.ctx.lineTo(W, tabsY + .5); api.ctx.stroke(); api.ctx.restore();
    for (let i = 0; i < TABS.length; i++) {
      const tab = TABS[i]; const active = G.tab === tab.id; const x = i * tabW;
      if (active) { api.fillRound(x + 5, tabsY + 4, tabW - 10, tabsH - 8, 14, 'rgba(255,214,110,.10)'); api.drawLine(x + 22, tabsY + tabsH - 5, x + tabW - 22, tabsY + tabsH - 5, '#ffdf75', 2.5); api.drawLine(x + 22, tabsY + tabsH - 4, x + tabW - 22, tabsY + tabsH - 4, 'rgba(255,244,179,.6)', 1); }
      drawText(tab.icon, x + tabW / 2, tabsY + 30, 18, active ? '#ffdf75' : '#9fc4af', 'center', '900');
      drawText(tab.label, x + tabW / 2, tabsY + 65, tab.label.length > 12 ? 9 : 10.5, active ? '#fff4c7' : '#9fc4af', 'center', active ? '900' : '800', tabW - 5);
      addButton(api, 'tab:' + tab.id, x, tabsY, tabW, tabsH);
    }
    if (G.cardInfo) renderCardInfo(api, G.cardInfo);
    if (G.arenaWindow) renderArenaList(api);
    /* Sync HTML panels only when the active tab changes; never rebuild DOM in
       the hot render loop. */
    if (window.DaunMultiplayer && window.DaunMultiplayer.syncPanels) {
      const tab = G.tab || 'battle';
      if (lastSyncedTab !== tab) { lastSyncedTab = tab; window.DaunMultiplayer.syncPanels(tab); }
    }
  }

  function show(api, text) { if (api.showToast) api.showToast(text); else { api.G.toast = text; api.G.toastTime = 2; } }

  function handleMenuTap(p, api) {
    const G = api.G;
    let buttons = G.buttons.slice();
    let target = null;

    // Canvas controls are layered in render order. Choose the LAST matching
    // rectangle (topmost layer), and while CardInfo is open expose only its own
    // controls. Every registered rectangle is clickable across its full area.
    if (G.cardInfo) {
      const cardInfoControls = [
        'close-info', 'info-upgrade', 'info-toggle-deck',
        'buy-card-gold:' + G.cardInfo, 'buy-card-crystal:' + G.cardInfo
      ];
      buttons = buttons.filter(b => {
        const id = b.id || '';
        return cardInfoControls.includes(id) || id === 'close-info';
      });
    }
    for (let i = buttons.length - 1; i >= 0; i--) {
      if (hitRect(p, buttons[i])) { target = buttons[i]; break; }
    }
    if (!target) return false;
    const id = target.id || '';

    /* Sound: clicks on buttons + menu tab switches. */
    if (window.DaunSound) {
      if (id.startsWith('tab:')) window.DaunSound.tab(); else window.DaunSound.click();
    }

    if (id === 'arena-list') { G.arenaWindow = true; return true; }
    if (id === 'arena-close') { G.arenaWindow = false; return true; }
    if (id.startsWith('tab:')) { G.tab = id.slice(4); G.cardInfo = null; if (window.DaunMultiplayer && window.DaunMultiplayer.onTabChange) window.DaunMultiplayer.onTabChange(G.tab); return true; }
    if (id === 'start') { if (api.startGame) api.startGame(); return true; }
    if (id === 'start-offline') { if (window.DaunRoyale && window.DaunRoyale.startOffline) window.DaunRoyale.startOffline(); else if (api.startGame) api.startGame(); return true; }
    if (id.startsWith('info:')) { G.cardInfo = id.slice(5); return true; }
    if (id === 'close-info') { G.cardInfo = null; return true; }
    if (id === 'info-toggle-deck') {
      const cardId = G.cardInfo; const had = getActiveDeck().includes(cardId);
      if (!isCardUnlocked(cardId)) { show(api, '🔒 ' + arenaRequirementLabel(cardId)); return true; }
      const ok = toggleDeckCard(cardId);
      if (ok) show(api, had ? 'Карта убрана из колоды.' : 'Карта добавлена в колоду.');
      else show(api, 'В колоде уже 8 карт. Сначала уберите любую.');
      return true;
    }
    if (id === 'info-upgrade') {
      const cardId = G.cardInfo;
      if (upgradeCard(cardId)) show(api, CARDS[cardId].name + ': уровень ' + getCardLevel(cardId));
      else show(api, 'Не хватает золота или дубликатов.');
      return true;
    }
    if (id.startsWith('buy-card-gold:')) {
      const cardId = id.slice('buy-card-gold:'.length); const cost = getCardUnlockCost(cardId);
      if (buyCard(cardId, 'gold')) show(api, (CARDS[cardId] ? CARDS[cardId].name : cardId) + ' открыта за золото!');
      else show(api, cost ? 'Нужно золото: ' + cost.gold + ' · или купите за кристаллы.' : 'Карта уже открыта.');
      return true;
    }
    if (id.startsWith('buy-card-crystal:') || id.startsWith('buy-card-crystals:')) {
      const prefix = id.startsWith('buy-card-crystals:') ? 'buy-card-crystals:' : 'buy-card-crystal:';
      const cardId = id.slice(prefix.length); const cost = getCardUnlockCost(cardId);
      if (buyCard(cardId, 'crystals')) show(api, (CARDS[cardId] ? CARDS[cardId].name : cardId) + ' открыта за кристаллы!');
      else show(api, cost ? 'Нужно кристаллов: ' + cost.crystals + ' · или купите за золото.' : 'Карта уже открыта.');
      return true;
    }
    if (id.startsWith('open-chest:')) {
      const type = id.slice('open-chest:'.length); const reward = openChest(type);
      if (reward) { G.chestReward = reward; G.cardInfo = null; show(api, 'Сундук открыт!'); if (window.DaunSound) window.DaunSound.chestOpen(); }
      else show(api, 'Нет доступного сундука.');
      return true;
    }
    if (id.startsWith('buy-chest:')) {
      const type = id.slice('buy-chest:'.length);
      if (buyChest(type)) show(api, 'Сундук куплен за кристаллы.');
      else show(api, 'Не хватает кристаллов.');
      return true;
    }
    if (id === 'upgrade-tower') { if (upgradeTower()) show(api, 'Башни улучшены!'); else show(api, 'Не хватает золота или максимум.'); return true; }
    if (id === 'close-chest-reward') { G.chestReward = null; if (progress.lastChest) progress.lastChest = null; saveProgress(); return true; }

    /* Card grids: paged full-size cards. */
    if (id === 'deck-page-prev') { G.deckPage = Math.max(0, (G.deckPage || 0) - 1); return true; }
    if (id === 'deck-page-next') { G.deckPage = (G.deckPage || 0) + 1; return true; }   // clamped in render
    if (id === 'collection-page-prev') { G.collectionPage = Math.max(0, (G.collectionPage || 0) - 1); return true; }
    if (id === 'collection-page-next') { G.collectionPage = (G.collectionPage || 0) + 1; return true; }

    // Shop: separate locked-card catalog.
    if (id === 'shop-cards') { G.shopSection = 'cards'; G.shopPage = 0; return true; }
    if (id === 'shop-back') { G.shopSection = null; G.shopPage = 0; return true; }
    if (id === 'shop-page-prev') { G.shopPage = Math.max(0, (G.shopPage || 0) - 1); return true; }
    if (id === 'shop-page-next') { G.shopPage = (G.shopPage || 0) + 1; return true; }

    /* Battle Pass. */
    if (id.startsWith('bp-claim:')) { const level = Math.floor(+id.slice('bp-claim:'.length) || 0); if (claimBattlePass(level)) show(api, 'Награда Батл Пасса получена!'); else show(api, 'Награда закрыта или уже получена.'); return true; }
    if (id === 'bp-page-prev') { G.battlePassPage = Math.max(0, (G.battlePassPage || 0) - 1); return true; }
    if (id === 'bp-page-next') { G.battlePassPage = Math.min(2, (G.battlePassPage || 0) + 1); return true; }

    /* Profile customization. */
    if (id.startsWith('profile-set-avatar:')) { if (setCosmetic('avatar', id.slice('profile-set-avatar:'.length))) show(api, 'Аватарка изменена.'); return true; }
    if (id.startsWith('profile-set-background:')) { if (setCosmetic('background', id.slice('profile-set-background:'.length))) show(api, 'Фон изменён.'); return true; }
    if (id.startsWith('profile-set-frame:')) { if (setCosmetic('frame', id.slice('profile-set-frame:'.length))) show(api, 'Украшение изменено.'); return true; }
    if (id.startsWith('profile-locked:')) { show(api, 'Открывается за кубки или Батл Пасс.'); return true; }
    if (id === 'profile-clear-view') { G.viewedProfile = null; return true; }

    /* Evolution + Heroism claims (also surfaced in card/profile panels). */
    if (id.startsWith('claim-evolution:')) { const cardId = id.slice('claim-evolution:'.length); if (claimEvolution(cardId)) { show(api, 'Эволюция открыта! Каждое 2-е выставление усилено.'); if (window.DaunSound) window.DaunSound.evolution(); } else show(api, 'Нужно 6 осколков или джокеров.'); return true; }
    if (id.startsWith('claim-heroism:')) { const cardId = id.slice('claim-heroism:'.length); if (claimHeroism(cardId)) { show(api, 'Героизм открыт! Карта получила постоянный бонус.'); if (window.DaunSound) window.DaunSound.heroism(); } else show(api, 'Нужно 200 осколков героизма карты.'); return true; }
    return true;
  }

  window.DaunUI = {
    PROGRESS_KEY, MAX_CARD_LEVEL, MAX_TOWER_LEVEL, DEFAULT_DECK, STARTER_CARDS: STARTER_CARD_IDS, TABS, CHEST_TYPES, CHEST_IDS, RARITIES,
    COSMETICS, BATTLE_PASS_REWARDS, BATTLE_PASS_LEVELS, BATTLE_PASS_XP_PER_LEVEL,
    EVOLUTION_SHARDS_REQUIRED, HEROISM_SHARDS_REQUIRED, EVOLUTION_STAT_BONUS, HEROIC_STAT_BONUS,
    ARENAS, getCurrentArena, getNextArena, getCardArena, arenaRequirementLabel,
    loadProgress, saveProgress, getProgress, resetProgress, replaceProgress,
    isCardUnlocked, unlockCard, buyCard, buyCardWithGold, buyCardWithCrystals, getCardUnlockCost,
    getCardLevel, getCardCopies, getScaledCard, upgradeCard, upgradeRequirements, canUpgradeCard,
    isEvolutionUnlocked, isHeroic, getEvolutionShards, getEvolutionJokers, getHeroismShards, claimEvolution, claimHeroism,
    getActiveDeck, getPlayableDeck, setActiveDeck, toggleDeckCard, averageElixir,
    upgradeTower, canUpgradeTower, towerUpgradeCost,
    addChest, openChest, buyChest, applyMatchResult,
    battlePassLevel, battlePassProgress, claimBattlePass,
    cosmeticList, isCosmeticUnlocked, setCosmetic, getProfile,
    renderMenu, handleMenuTap, renderCardInfo
  };
})();
