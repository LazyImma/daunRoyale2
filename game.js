
'use strict';

/* =========================================================
   DAUN ROYALE — standalone HTML5 Canvas arena battler
   No assets, no dependencies, no build step. Logical 9:16.
   ========================================================= */

const W = 540;
const H = 960;
const MATCH_SECONDS = 180;
const ELIXIR_MAX = 10;
const ELIXIR_PERIOD = 2.8;
const START_ELIXIR = 5;
const DEPLOY_TIME = 1.3;

const ARENA = { x: 30, y: 112, w: 480, h: 640 };
const RIVER_H = 58;
const RIVER_TOP = ARENA.y + ARENA.h / 2 - RIVER_H / 2;
const RIVER_BOTTOM = RIVER_TOP + RIVER_H;
const RIVER_CENTER = ARENA.y + ARENA.h / 2;
const BRIDGE_W = 64;
const BRIDGE_LEFT_X = ARENA.x + 47;
const BRIDGE_RIGHT_X = ARENA.x + ARENA.w - 47 - BRIDGE_W;
const BRIDGE_LEFT = BRIDGE_LEFT_X + BRIDGE_W / 2;
const BRIDGE_RIGHT = BRIDGE_RIGHT_X + BRIDGE_W / 2;
const ARENA_MID_X = ARENA.x + ARENA.w / 2;

const TEAM = {
  player: { main: '#287fd4', light: '#65c7ff', dark: '#174a87', accent: '#ffd34e', name: 'Синие' },
  enemy:  { main: '#d64b45', light: '#ff8875', dark: '#842b32', accent: '#ffd166', name: 'Красные' }
};

const TARGET_LABEL = {
  ground: 'земля',
  any: 'земля + воздух',
  buildings: 'здания',
  air: 'воздух'
};

/* Card database lives in cards.js; progression/scaling lives in ui.js. */
const { CARDS, CARD_IDS, SUMMON_TOKENS } = window.DaunCards;
const DaunUI = window.DaunUI;

const COUNTERS = {
  knight: ['archer', 'skeletons', 'cannon', 'knight'],
  archer: ['knight', 'skeletons', 'fireball', 'cannon'],
  skeletons: ['archer', 'fireball', 'knight', 'arrows'],
  goblins: ['archer', 'knight', 'cannon', 'arrows'],
  musketeer: ['skeletons', 'goblins', 'knight', 'arrows'],
  bomber: ['knight', 'archer', 'musketeer', 'fireball'],
  valkyrie: ['skeletons', 'archer', 'fireball', 'arrows'],
  wizard: ['knight', 'archer', 'skeletons', 'fireball'],
  baby_dragon: ['musketeer', 'archer', 'knight', 'arrows'],
  hog_rider: ['cannon', 'musketeer', 'knight', 'fireball'],
  ball: ['cannon', 'musketeer', 'knight', 'fireball'],
  prince: ['knight', 'archer', 'musketeer', 'fireball'],
  dark_prince: ['knight', 'archer', 'musketeer', 'arrows'],
  golem: ['skeletons', 'archer', 'musketeer', 'fireball'],
  pekka: ['cannon', 'knight', 'musketeer', 'fireball'],
  skeleton_army: ['archer', 'fireball', 'knight', 'arrows'],
  witch: ['knight', 'archer', 'musketeer', 'arrows'],
  minion_horde: ['archer', 'arrows', 'fireball', 'cannon'],
  cannon: ['knight', 'fireball', 'golem', 'skeletons'],
  graveyard: ['musketeer', 'archer', 'knight', 'fireball'],
  goblin_hut: ['musketeer', 'knight', 'cannon', 'fireball'],
  inferno_tower: ['knight', 'fireball', 'skeletons', 'arrows'],
  tesla: ['knight', 'archer', 'musketeer', 'fireball'],
  zap: ['knight', 'cannon', 'skeletons'],
  poison: ['knight', 'cannon', 'skeletons'],
  lightning: ['knight', 'archer', 'musketeer', 'fireball'],
  fireball: ['knight', 'archer', 'cannon'],
  arrows: ['knight', 'cannon', 'skeletons'],
  log: ['knight', 'skeletons', 'goblins'],
  freeze: ['knight', 'archer', 'musketeer', 'cannon']
};

const canvas = document.getElementById('game');
let ctx = canvas.getContext('2d'); // let: temporarily retargeted for offscreen caches
let DPR = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
const VIEW = { scale: 1, ox: 0, oy: 0, dpr: DPR };

let idCounter = 1;
let G = createGame();
let lastFrame = performance.now();

function createGame() {
  const towers = makeTowers();
  const playerDeck = DaunUI ? DaunUI.getPlayableDeck() : shuffled(CARD_IDS).slice(0, 8);
  const enemyDeck = shuffled(CARD_IDS).slice(0, 8);
  return {
    state: 'menu', time: 0, timeLeft: MATCH_SECONDS, anim: 0,
    playerElixir: START_ELIXIR, aiElixir: START_ELIXIR,
    entities: towers, projectiles: [], effects: [], particles: [], floaters: [], zones: [],
    cycles: { player: shuffled(playerDeck), enemy: shuffled(enemyDeck) },
    activeDeck: playerDeck.slice(), tab: 'battle', cardInfo: null, chestReward: null,
    selected: null, hover: null, buttons: [], cardRects: [],
    aiTimer: 0.8, aiMode: 0, playerActions: [], toast: '', toastTime: 0,
    winner: null, resultReason: '', kingCheck: false, rewards: null,
    shake: 0, lastPlayerPlay: -99,
    /* Evolution deployment cycles per card. */
    deployCounts: { player: {}, enemy: {} },
    /* In-battle emoji reactions + picker. */
    emojiReactions: [], emojiPickerOpen: false, emojiButtonRect: null, emojiPickerRects: [],
    emojiReactionsDef: null,
    holdCardId: null, holdStart: 0,
    /* Pre-match VS banner. */
    vsBanner: null, vsBannerTimer: 0,
    /* online multiplayer */ online: false, matchId: null, matchType: null,
    opponentName: 'Соперник', mySide: 'player', friendly: false,
    myProfile: null, opponentProfile: null
  };
}

function makeTowers() {
  const list = [];
  const progress = DaunUI ? DaunUI.getProgress() : { towerLevel: 1 };
  const playerLevel = Math.max(1, +progress.towerLevel || 1);
  const playerScale = 1 + (playerLevel - 1) * 0.10;
  function tower(side, type, lane, x, y, hp, damage, range, hitSpeed) {
    const scale = side === 'player' ? playerScale : 1;
    const scaledHp = Math.round(hp * scale); const scaledDamage = Math.round(damage * scale);
    list.push({
      id: nextId(), kind: 'tower', towerType: type, type,
      side, lane, x, y, hp: scaledHp, maxHp: scaledHp, damage: scaledDamage, range, hitSpeed,
      radius: type === 'king' ? 34 : 28, targets: 'any', cooldown: 0.3, freezeTimer: 0,
      attackAnim: 0, hitFlash: 0, aim: side === 'player' ? -Math.PI / 2 : Math.PI / 2,
      active: type === 'king' ? false : true, spawnAnim: 0, dead: false,
      towerLevel: side === 'player' ? playerLevel : 1
    });
  }
  // Enemy occupies the upper half; player occupies the lower half.
  tower('enemy', 'princess', 'left', ARENA.x + 78, ARENA.y + 158, 1200, 92, 195, 0.8);
  tower('enemy', 'princess', 'right', ARENA.x + ARENA.w - 78, ARENA.y + 158, 1200, 92, 195, 0.8);
  tower('enemy', 'king', 'center', ARENA_MID_X, ARENA.y + 68, 2500, 105, 155, 1.0);
  tower('player', 'princess', 'left', ARENA.x + 78, ARENA.y + ARENA.h - 158, 1200, 92, 195, 0.8);
  tower('player', 'princess', 'right', ARENA.x + ARENA.w - 78, ARENA.y + ARENA.h - 158, 1200, 92, 195, 0.8);
  tower('player', 'king', 'center', ARENA_MID_X, ARENA.y + ARENA.h - 68, 2500, 105, 155, 1.0);
  return list;
}

function nextId() { return idCounter++; }
function shuffled(values) {
  const a = values.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }
function rand(a, b) { return a + Math.random() * (b - a); }
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function distXY(x1, y1, x2, y2) { return Math.hypot(x1 - x2, y1 - y2); }
function otherSide(side) { return side === 'player' ? 'enemy' : 'player'; }
function sideSign(side) { return side === 'player' ? 1 : -1; }
function sideColor(side) { return TEAM[side].main; }
function epsilonSafe(v) { return v + 0.0001; }

function showToast(text, duration = 2.2) { G.toast = text; G.toastTime = duration; }

/* Synthesized sound effects (sound.js). Safe no-op when unavailable. */
function sfx(name, ...args) {
  try { if (window.DaunSound && typeof window.DaunSound[name] === 'function') window.DaunSound[name](...args); } catch (_) { /* noop */ }
}

/* ---------- online snapshot sound inference (server-authoritative mode) ----------
   Server snapshots don't emit sound events, so we diff freshly appeared
   effects, newly launched projectiles and destroyed towers per snapshot. */
let onlineEffectSeen = new Set();
let onlineProjectileCounts = {};
let onlineAliveTowers = new Set();

function resetOnlineSoundTracking() { onlineEffectSeen = new Set(); onlineProjectileCounts = {}; onlineAliveTowers = new Set(); }

function effectKey(e) { const copy = { ...e }; delete copy.t; return (e.type || '') + '|' + JSON.stringify(copy); }

function processOnlineSnapshotSounds(s) {
  if (!s) return;
  /* Freshly appeared effects. */
  const effects = s.effects || [];
  const currentKeys = new Set();
  for (const e of effects) {
    if (!e || !e.type) continue;
    const key = effectKey(e); currentKeys.add(key);
    if (onlineEffectSeen.has(key)) continue;
    if (e.type === 'slash') sfx('meleeHit');
    else if (e.type === 'fireballImpact') sfx('fireballExplosion');
    else if (e.type === 'lightning') sfx('lightning');
    else if (e.type === 'freeze') sfx('freeze');
    else if (e.type === 'arrowRain') sfx('arrowShot');
    else if (e.type === 'inferno') sfx('towerShot');
  }
  onlineEffectSeen = currentKeys;
  /* Newly launched projectiles (count per type rises). */
  const projectiles = s.projectiles || [];
  const counts = {};
  for (const p of projectiles) { if (!p || !p.type) continue; counts[p.type] = (counts[p.type] || 0) + 1; }
  for (const type of Object.keys(counts)) {
    const prev = onlineProjectileCounts[type] || 0;
    if (counts[type] > prev) {
      if (type === 'arrow') sfx('arrowShot');
      else if (type === 'fireball') { /* explosion sound on impact */ }
      else if (type === 'cannon' || type === 'rock' || type === 'magic') sfx('towerShot');
      else sfx('shot');
    }
  }
  onlineProjectileCounts = counts;
  /* Destroyed towers. */
  const currentAlive = new Set();
  for (const e of (s.entities || [])) { if (e && e.kind === 'tower' && !e.dead && (e.hp == null || e.hp > 0)) currentAlive.add(e.id); }
  if (onlineAliveTowers.size) { for (const id of onlineAliveTowers) { if (!currentAlive.has(id)) sfx('towerDestroyed'); } }
  onlineAliveTowers = currentAlive;
}

/* Hard-hide every menu layer (canvas panels + HTML modals/panels) when a
   match starts, so nothing covers the arena. Called for offline matches,
   online matches and friendly duels alike. */
function hideAllMenuPanels() {
  // Canvas menu state.
  G.cardInfo = null;
  G.selected = null;
  G.hover = null;
  G.buttons = [];
  G.cardRects = [];
  G.shopSection = null;
  G.shopPage = 0;
  G.chestReward = null;
  G.arenaWindow = false;
  G.tab = 'battle';

  // HTML overlays rendered on top of the canvas.
  const hideIds = [
    'friends-overlay', 'clans-overlay', 'auth-overlay', 'loading-screen',
    'menu-overlay', 'deck-overlay', 'card-info', 'modal-overlay'
  ];
  for (const id of hideIds) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.style.display = 'none';
    el.classList.add('is-hidden');
    el.classList.add('hidden');
    el.setAttribute('aria-hidden', 'true');
  }
  // Sweep any remaining panels/modals that sit above the arena.
  try {
    document.querySelectorAll('.panel-overlay, .panel-card, .modal, .menu-panel, .menu-overlay, .deck-panel, .card-info, .auth-overlay').forEach(el => {
      el.style.display = 'none';
      el.classList.add('is-hidden');
      el.setAttribute('aria-hidden', 'true');
    });
  } catch (_) { /* noop */ }

  document.body.classList.add('in-match');
  document.body.classList.remove('menu-open', 'panel-open', 'modal-open', 'friends-open', 'clans-open', 'deck-open');

  if (window.DaunMultiplayer && window.DaunMultiplayer.syncPanels) window.DaunMultiplayer.syncPanels('battle');
}

function resetGame() {
  const tab = G.tab || 'battle';
  const fresh = createGame();
  fresh.state = 'playing';
  fresh.tab = tab;
  G = fresh;
  scheduledArrowImpacts.length = 0;
  hideAllMenuPanels();
  G.tab = 'battle';
  startVsBanner(makeMyProfile(), makeBotProfile(), false);
  showToast('Соберите контратаку! Выберите карту.', 2.5);
}

function makeMyProfile() {
  const base = (DaunUI && DaunUI.getProfile) ? DaunUI.getProfile() : {};
  return { username: base.username || 'Игрок', avatarId: base.avatarId || 'king', backgroundId: base.backgroundId || 'royal', frameId: base.frameId || 'bronze', clanName: base.clanName || '', level: base.level || 1, trophies: base.trophies || 0 };
}
function makeBotProfile() { return { username: 'Бот', avatarId: 'goblin', backgroundId: 'forest', frameId: 'silver', clanName: '', level: 5, trophies: 0 }; }
function startVsBanner(myProfile, opponentProfile, opponentSideEnemy = true) {
  G.myProfile = myProfile || makeMyProfile();
  G.opponentProfile = opponentProfile || makeBotProfile();
  G.vsBanner = { myProfile: G.myProfile, opponentProfile: G.opponentProfile, opponentSide: opponentSideEnemy ? 'enemy' : 'enemy' };
  G.vsBannerTimer = 2.5;
}

function startGame() {
  /* "В бой" — online matchmaking when the multiplayer server module is present. */
  if (window.DaunMultiplayer && window.DaunMultiplayer.findMatch) { window.DaunMultiplayer.findMatch(); return; }
  resetGame();
}
function startGameOffline() { resetGame(); }
function returnToMenu() {
  const tab = G.tab || 'battle';
  scheduledArrowImpacts.length = 0;
  if (window.DaunMultiplayer) {
    if (window.DaunMultiplayer.isMatchmaking && window.DaunMultiplayer.isMatchmaking() && window.DaunMultiplayer.cancelMatch) window.DaunMultiplayer.cancelMatch();
    if (window.DaunMultiplayer.leaveMatch) window.DaunMultiplayer.leaveMatch();
  }
  G = createGame(); G.state = 'menu'; G.tab = tab;
  document.body.classList.remove('in-match');
  // Re-show panels hidden for the match; syncPanels will hide inactive ones.
  const friendsEl = document.getElementById('friends-overlay'); if (friendsEl) { friendsEl.classList.remove('is-hidden', 'hidden'); friendsEl.removeAttribute('aria-hidden'); }
  const clansEl = document.getElementById('clans-overlay'); if (clansEl) { clansEl.classList.remove('is-hidden', 'hidden'); clansEl.removeAttribute('aria-hidden'); }
}

function alive(e) { return e && !e.dead && e.hp > 0; }
function targetable(e) { return alive(e); }
function canTarget(attackerTargets, target) {
  if (!alive(target)) return false;
  if (target.kind === 'unit' && target.flying) return attackerTargets === 'any' || attackerTargets === 'air';
  if (attackerTargets === 'buildings') return target.kind !== 'unit';
  if (attackerTargets === 'air') return !!target.flying;
  return true;
}
function inAttackRange(u, target) {
  return dist(u, target) - target.radius <= u.range;
}
function kingOf(side) { return G.entities.find(e => e.kind === 'tower' && e.type === 'king' && e.side === side); }
function princesses(side) { return G.entities.filter(e => alive(e) && e.kind === 'tower' && e.type === 'princess' && e.side === side); }
function towers(side) { return G.entities.filter(e => e.kind === 'tower' && e.side === side); }
function towerScore(side) {
  const opponent = otherSide(side);
  return towers(opponent).filter(e => e.dead || e.hp <= 0).length;
}

function takeDamage(target, amount, sourceSide = null) {
  if (!alive(target) || amount <= 0) return;
  target.hp = Math.max(0, target.hp - amount);
  target.hitFlash = 0.16;
  if (target.kind === 'tower' && target.type === 'king') target.active = true;
  G.floaters.push({ x: target.x + rand(-8, 8), y: target.y - target.radius - 4, text: '-' + Math.round(amount), t: 0, duration: 0.75, color: '#ffd3cf' });
  if (G.floaters.length > 80) G.floaters.shift();
  if (Math.random() < 0.18) emitParticles(target.x, target.y, target.kind === 'tower' ? '#e8dcc3' : '#ff725f', 3);
  if (target.hp <= 0) {
    target.dead = true;
    target.hp = 0;
    emitParticles(target.x, target.y, sideColor(target.side), 12);
    G.effects.push({ type: 'explosion', x: target.x, y: target.y, radius: target.radius * 1.5, t: 0, duration: 0.5, color: '#ffc27a' });
    G.shake = Math.min(8, G.shake + (target.kind === 'tower' ? 5 : 1.5));
    if (target.kind === 'tower') sfx('towerDestroyed');
    if (target.kind === 'tower' && target.type === 'princess') {
      const king = kingOf(target.side);
      if (king && alive(king)) king.active = true;
    }
  }
}

function checkGameEnd() {
  if (G.state !== 'playing') return;
  const playerKing = kingOf('player');
  const enemyKing = kingOf('enemy');
  if (enemyKing && !alive(enemyKing)) { endGame('player', 'Главная башня противника разрушена!'); return; }
  if (playerKing && !alive(playerKing)) { endGame('enemy', 'Ваша главная башня разрушена.'); return; }
  if (G.timeLeft <= 0) {
    const scoreP = towerScore('player');
    const scoreE = towerScore('enemy');
    let winner = 'draw';
    let reason = 'Ничья: у обеих сторон одинаковые потери.';
    if (scoreP > scoreE) { winner = 'player'; reason = `Победа по башням ${scoreP}:${scoreE}.`; }
    else if (scoreE > scoreP) { winner = 'enemy'; reason = `Поражение по башням ${scoreE}:${scoreP}.`; }
    else {
      const hpP = towers('player').reduce((n, t) => n + Math.max(0, t.hp), 0);
      const hpE = towers('enemy').reduce((n, t) => n + Math.max(0, t.hp), 0);
      if (hpP > hpE) { winner = 'player'; reason = 'Победа: суммарное HP башен выше.'; }
      else if (hpE > hpP) { winner = 'enemy'; reason = 'Поражение: суммарное HP башен ниже.'; }
    }
    endGame(winner, reason);
  }
}

function endGame(winner, reason) {
  if (G.state !== 'playing') return;
  G.state = 'ended';
  G.winner = winner;
  G.resultReason = reason;
  G.selected = null;
  G.timeLeft = Math.max(0, G.timeLeft);
  if (winner === 'player') sfx('victory'); else if (winner === 'enemy') sfx('defeat'); else sfx('draw');
  if (DaunUI && DaunUI.applyMatchResult) {
    G.rewards = DaunUI.applyMatchResult(winner, {
      towersPlayer: towerScore('player'), towersEnemy: towerScore('enemy'),
      timeLeft: G.timeLeft, timePlayed: G.time
    });
  }
}

/* =========================== CARD CYCLE =========================== */

function handOf(side) { return G.cycles[side].slice(0, 4); }
function nextCardOf(side) { return G.cycles[side][4]; }

function canAfford(side, cardId) {
  const card = CARDS[cardId];
  const elixir = side === 'player' ? G.playerElixir : G.aiElixir;
  return !!card && elixir + 0.0001 >= card.cost;
}

function takeElixir(side, amount) {
  if (side === 'player') G.playerElixir = Math.max(0, G.playerElixir - amount);
  else G.aiElixir = Math.max(0, G.aiElixir - amount);
}

function recycleCard(side, cardId) {
  const queue = G.cycles[side];
  let index = queue.indexOf(cardId);
  if (index < 0 || index >= 4) return;
  queue.splice(index, 1);
  queue.push(cardId);
}

/* =========================== DEPLOYMENT =========================== */

function isInsideArena(x, y, margin = 0) {
  return x >= ARENA.x + margin && x <= ARENA.x + ARENA.w - margin &&
         y >= ARENA.y + margin && y <= ARENA.y + ARENA.h - margin;
}
function inRiver(x, y) { return y >= RIVER_TOP && y <= RIVER_BOTTOM; }
function inBridgeX(x) {
  const pad = 4;
  return (x >= BRIDGE_LEFT_X - pad && x <= BRIDGE_LEFT_X + BRIDGE_W + pad) ||
         (x >= BRIDGE_RIGHT_X - pad && x <= BRIDGE_RIGHT_X + BRIDGE_W + pad);
}

function canOccupy(x, y, entity) {
  const r = entity.radius || 10;
  if (x < ARENA.x + r || x > ARENA.x + ARENA.w - r || y < ARENA.y + r || y > ARENA.y + ARENA.h - r) return false;
  const canJumpRiver = !!entity.flying || !!entity.jumpsRiver;
  if (!canJumpRiver && inRiver(x, y) && !inBridgeX(x)) return false;
  return true;
}

/* A destroyed princess opens roughly the inner third of its enemy-side lane.
 * The new rectangle stops at the river; it never reaches through to king
 * territory and it is restricted to the same left/right side. */
function expandedDeploymentDepth() { return (RIVER_TOP - ARENA.y) / 3; }
function enemyPrincessDestroyed(side, lane) {
  const enemySide = otherSide(side);
  return G.entities.some(t => t.kind === 'tower' && t.type === 'princess' && t.side === enemySide && t.lane === lane && !alive(t));
}
function canDeployInExpandedEnemyZone(side, x, y) {
  if (side !== 'player') return false; // requirement: player-cleared princess expansion
  const lane = x < ARENA_MID_X ? 'left' : 'right';
  if (!enemyPrincessDestroyed(side, lane)) return false;
  const inExpansion = y >= RIVER_TOP - expandedDeploymentDepth() && y < RIVER_TOP;
  const inSide = lane === 'left' ? x <= ARENA_MID_X : x >= ARENA_MID_X;
  return inExpansion && inSide;
}

function validDeploy(side, card, x, y) {
  if (!card || !isInsideArena(x, y, card.type === 'spell' ? 5 : (card.radius || 12))) return false;
  if (card.type === 'spell') return true;
  const riverCut = RIVER_CENTER;
  const expanded = canDeployInExpandedEnemyZone(side, x, y);
  if (inRiver(x, y)) return false;
  if (side === 'player') {
    if (!expanded && y <= riverCut + 8) return false;
  } else {
    if (y >= riverCut - 8) return false;
  }
  // Buildings and troops may not be spawned inside a living tower.
  for (const t of G.entities) {
    if (!alive(t) || t.kind !== 'tower' && t.kind !== 'building') continue;
    if (distXY(x, y, t.x, t.y) < t.radius + (card.radius || 12) * 0.65) return false;
  }
  return true;
}

function clampSpellPoint(x, y) {
  return { x: clamp(x, ARENA.x + 8, ARENA.x + ARENA.w - 8), y: clamp(y, ARENA.y + 8, ARENA.y + ARENA.h - 8) };
}

function spawnUnit(side, card, x, y, index = 0, count = 1) {
  const angle = count > 1 ? (Math.PI * 2 * index / count) + 0.35 : 0;
  const spread = count > 1 ? (card.unitType === 'minion' ? 25 : 20) : 0;
  let sx = clamp(x + Math.cos(angle) * spread, ARENA.x + card.radius + 3, ARENA.x + ARENA.w - card.radius - 3);
  let sy = clamp(y + Math.sin(angle) * spread, ARENA.y + card.radius + 3, ARENA.y + ARENA.h - card.radius - 3);
  // Multi-unit cards always emerge as a readable cluster. Normally clamp each
  // member to its own half; a cleared princess keeps clusters in expansion.
  const expanded = side === 'player' && canDeployInExpandedEnemyZone(side, x, y);
  if (expanded) {
    const lower = RIVER_TOP - expandedDeploymentDepth() + card.radius + 2;
    const upper = RIVER_TOP - card.radius - 2;
    if (lower <= upper) sy = clamp(sy, lower, upper);
    else sy = upper;
  } else if (side === 'player') sy = Math.max(sy, RIVER_BOTTOM + card.radius + 2);
  else sy = Math.min(sy, RIVER_TOP - card.radius - 2);
  sx = clamp(sx, ARENA.x + card.radius + 3, ARENA.x + ARENA.w - card.radius - 3);

  const isBuilding = card.kind === 'building';
  const unit = {
    id: nextId(), kind: isBuilding ? 'building' : 'unit', type: card.unitType, unitType: card.unitType,
    cardId: card.id, side, x: sx, y: sy, hp: card.hp, maxHp: card.hp,
    evolution: !!card.evolution, heroic: !!card.heroic,
    damage: card.damage, hitSpeed: card.hitSpeed, speed: card.speed, range: card.range,
    radius: card.radius, targets: card.targets, flying: !!card.flying,
    cooldown: 0, attackAnim: 0, hitFlash: 0, freezeTimer: 0,
    splashRadius: card.splashRadius || 0, jumpsRiver: !!card.jumpsRiver, noAttack: !!card.noAttack,
    dash: !!card.dash, dashThreshold: card.dashThreshold || 90, dashMultiplier: card.dashMultiplier || 2,
    dashDistance: 0, dashReady: false,
    spawnUnitType: card.spawnUnitType || null, spawnCount: card.spawnCount || 1,
    spawnInterval: card.spawnInterval || 1.2, spawnTimer: card.spawnUnitType ? (card.spawnInterval || 1.2) : Infinity,
    infernoMaxDamage: card.infernoMaxDamage || 0, infernoRampTime: card.infernoRampTime || 4,
    infernoTarget: null, infernoCharge: 0,
    spawnAnim: 0.32, deployTimer: DEPLOY_TIME, walkPhase: rand(0, 4), phase: rand(0, Math.PI * 2),
    facing: side === 'player' ? -1 : 1, targetId: null, moving: false, stuck: 0,
    dead: false, lifetime: card.lifetime || Infinity, age: 0, aim: side === 'player' ? -Math.PI / 2 : Math.PI / 2,
    bridgeLane: Math.random() < 0.5 ? BRIDGE_LEFT : BRIDGE_RIGHT
  };
  G.entities.push(unit);
}

function spawnToken(side, tokenType, x, y, index = 0, count = 1, sourceUnit = null) {
  const tokenSource = SUMMON_TOKENS[tokenType]; if (!tokenSource) return;
  const token = { ...tokenSource, id: 'summon_' + tokenType, type: 'unit', kind: 'unit' };
  if (sourceUnit && sourceUnit.cardId && DaunUI) {
    const level = DaunUI.getCardLevel(sourceUnit.cardId); const scale = 1 + (Math.max(1, level) - 1) * 0.12;
    token.hp = Math.round(token.hp * scale); token.damage = Math.round(token.damage * scale);
  }
  spawnUnit(side, token, x, y, index, count);
}

const EVOLUTION_STAT_BONUS_LOCAL = (DaunUI && DaunUI.EVOLUTION_STAT_BONUS) || 1.18;
function leveledCard(cardId, evolution = false) {
  const base = (DaunUI && DaunUI.getScaledCard(cardId)) || CARDS[cardId]; if (!base) return null;
  const out = { ...base, evolution: !!evolution, heroic: !!(DaunUI && DaunUI.isHeroic && DaunUI.isHeroic(cardId)) };
  if (evolution) {
    if (out.type === 'unit') {
      out.hp = Math.round((out.hp || 0) * EVOLUTION_STAT_BONUS_LOCAL);
      out.damage = Math.round((out.damage || 0) * EVOLUTION_STAT_BONUS_LOCAL);
      if (out.infernoMaxDamage) out.infernoMaxDamage = Math.round(out.infernoMaxDamage * EVOLUTION_STAT_BONUS_LOCAL);
    } else if (out.type === 'spell') {
      out.damage = Math.round((out.damage || 0) * EVOLUTION_STAT_BONUS_LOCAL);
      if (out.poisonDps) out.poisonDps = Math.round(out.poisonDps * EVOLUTION_STAT_BONUS_LOCAL);
    }
  }
  return out;
}

function emitParticles(x, y, color, count = 5) {
  for (let i = 0; i < count; i++) {
    const a = rand(0, Math.PI * 2);
    const speed = rand(25, 95);
    G.particles.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 20, t: 0, duration: rand(0.3, 0.65), color, size: rand(1.5, 3.5) });
  }
  if (G.particles.length > 250) G.particles.splice(0, G.particles.length - 250);
}

function castFireball(side, x, y, card) {
  const pos = clampSpellPoint(x, y);
  G.projectiles.push({
    type: 'fireball', mode: 'point', side, x: pos.x, y: Math.max(ARENA.y - 20, pos.y - 300), targetX: pos.x, targetY: pos.y,
    targetId: null, speed: 640, damage: card.damage || 0, splashRadius: card.radius || card.spellRadius || 100, angle: Math.PI / 2, t: 0
  });
}

function castArrows(side, x, y, card) {
  const pos = clampSpellPoint(x, y); const radius = card.radius || card.spellRadius || 135; const count = 16;
  G.effects.push({ type: 'arrowRain', x: pos.x, y: pos.y, radius, t: 0, duration: 0.48 });
  sfx('arrowShot');
  for (let i = 0; i < count; i++) {
    const a = rand(0, Math.PI * 2); const r = Math.sqrt(Math.random()) * radius;
    G.particles.push({ x: pos.x + Math.cos(a) * r * 0.3, y: pos.y - 260 + Math.random() * 40, vx: 0, vy: 300, t: -Math.random() * 0.15, duration: 0.5, color: '#f7e3a1', size: 1.5 });
  }
  G.effects.push({ type: 'arrowsImpact', x: pos.x, y: pos.y, radius, t: -0.22, duration: 0.3 });
  scheduledArrowImpacts.push({ at: G.time + 0.22, side, x: pos.x, y: pos.y, damage: card.damage || 0, radius });
}

const scheduledArrowImpacts = [];

function enemiesInRadius(side, x, y, radius) {
  return G.entities.filter(e => alive(e) && e.side !== side && distXY(x, y, e.x, e.y) - (e.radius || 0) <= radius);
}

function aoeDamage(x, y, radius, damage, side) {
  for (const e of enemiesInRadius(side, x, y, radius)) takeDamage(e, damage, side);
  G.effects.push({ type: 'explosion', x, y, radius, t: 0, duration: 0.55, color: '#ffb34d' });
  emitParticles(x, y, '#ffb34d', 14);
}

function applyFreeze(side, x, y, radius, duration) {
  for (const e of enemiesInRadius(side, x, y, radius)) e.freezeTimer = Math.max(e.freezeTimer || 0, duration);
  G.effects.push({ type: 'freeze', x, y, radius, t: 0, duration: Math.min(0.6, duration), color: '#8fd8ff' });
  emitParticles(x, y, '#b8ecff', 12);
  sfx('freeze');
}

function castPoison(side, x, y, card) {
  const radius = card.radius || card.spellRadius || 110;
  G.zones.push({ type: 'poison', side, x, y, radius, duration: card.poisonDuration || 8, t: 0, tick: 0, dps: card.poisonDps || card.damage || 60 });
  G.effects.push({ type: 'poison', x, y, radius, t: 0, duration: 0.55, color: '#87d95a' });
}

function castLightning(side, x, y, card) {
  const radius = card.radius || card.spellRadius || 110; const damage = card.damage || 0;
  const targets = enemiesInRadius(side, x, y, radius).sort((a, b) => (b.hp || 0) - (a.hp || 0)).slice(0, card.strikeCount || 3);
  if (targets.length) {
    for (const target of targets) {
      takeDamage(target, damage, side); G.effects.push({ type: 'lightning', x: target.x, y: target.y, t: 0, duration: 0.42, color: '#ffef75' });
    }
  } else { G.effects.push({ type: 'lightning', x, y, t: 0, duration: 0.42, color: '#ffef75' }); }
  sfx('lightning');
}

function castLog(side, x, y, card) {
  const radius = card.radius || card.spellRadius || 90;
  aoeDamage(x, y, radius, card.damage || 0, side);
  // Log also knocks ground/flying units away from its center; buildings stay put.
  for (const e of enemiesInRadius(side, x, y, radius)) {
    if (e.kind !== 'unit') continue;
    const dx = e.x - x; const dy = e.y - y; const len = Math.hypot(dx, dy) || 1; const push = 28;
    const nx = clamp(e.x + dx / len * push, ARENA.x + e.radius, ARENA.x + ARENA.w - e.radius);
    const ny = clamp(e.y + dy / len * push, ARENA.y + e.radius, ARENA.y + ARENA.h - e.radius);
    if (canOccupy(nx, ny, e)) { e.x = nx; e.y = ny; }
  }
}

function castSpell(side, card, x, y) {
  const kind = card.spell || card.id; const radius = card.radius || card.spellRadius || 100;
  if (kind === 'fireball') castFireball(side, x, y, card);
  else if (kind === 'arrows') castArrows(side, x, y, card);
  else if (kind === 'freeze') applyFreeze(side, x, y, radius, card.freezeDuration || 4);
  else if (kind === 'poison') castPoison(side, x, y, card);
  else if (kind === 'lightning') castLightning(side, x, y, card);
  else if (kind === 'log') castLog(side, x, y, card);
  else if (kind === 'zap') { aoeDamage(x, y, radius, card.damage || 0, side); applyFreeze(side, x, y, radius, card.stunDuration || 0.5); }
  else aoeDamage(x, y, radius, card.damage || 0, side); // fallback for future simple spells
}

function playCard(side, cardId, x, y) {
  const baseCard = CARDS[cardId]; if (!baseCard || !canAfford(side, cardId)) return false;
  /* Evolution: if unlocked, every 2nd deployment of this card in battle fires. */
  if (!G.deployCounts) G.deployCounts = { player: {}, enemy: {} };
  if (!G.deployCounts[side]) G.deployCounts[side] = {};
  const playedBefore = G.deployCounts[side][cardId] || 0;
  const evolutionUnlocked = !!(DaunUI && DaunUI.isEvolutionUnlocked && DaunUI.isEvolutionUnlocked(cardId));
  const evolution = evolutionUnlocked && ((playedBefore + 1) % 2 === 0);
  const card = leveledCard(cardId, evolution);
  const valid = card.type === 'spell' ? isInsideArena(x, y, 5) : validDeploy(side, baseCard, x, y);
  if (!valid) return false;

  takeElixir(side, baseCard.cost); recycleCard(side, cardId);
  G.deployCounts[side][cardId] = playedBefore + 1;

  sfx('deploy');
  if (evolution) sfx('evolution');
  if (card.heroic) sfx('heroism');

  if (card.type === 'spell') castSpell(side, card, x, y);
  else {
    const count = card.count || 1;
    for (let i = 0; i < count; i++) spawnUnit(side, card, x, y, i, count);
  }

  if (side === 'player') {
    G.lastPlayerPlay = G.time;
    G.playerActions.push({ cardId, x, y, time: G.time, lane: x < ARENA_MID_X ? 'left' : 'right' });
    if (G.playerActions.length > 30) G.playerActions.shift();
  }
  return true;
}

function tryPlayerPlay(cardId, x, y) {
  if (G.state !== 'playing') return;
  const card = CARDS[cardId];
  if (!card) return;
  /* Online match: server validates affordability, hand, placement; it relays
   * synchronized state back. Local elixir check is just early feedback. */
  if (G.online) {
    if (!canAfford('player', cardId)) { showToast('Недостаточно эликсира.'); return; }
    if (window.DaunMultiplayer && window.DaunMultiplayer.playCard) {
      window.DaunMultiplayer.playCard(cardId, x, y); G.selected = null;
      sfx('deploy');
      if (DaunUI && DaunUI.isHeroic && DaunUI.isHeroic(cardId)) sfx('heroism');
    }
    return;
  }
  if (!canAfford('player', cardId)) { showToast('Недостаточно эликсира.'); return; }
  if (playCard('player', cardId, x, y)) {
    G.selected = null;
    showToast(card.name + ' размещено!', 1.1);
  } else {
    if (card.type === 'spell') showToast('Выберите точку внутри арены.');
    else if (x < ARENA.x || x > ARENA.x + ARENA.w || y < ARENA.y || y > ARENA.y + ARENA.h) showToast('Выберите свою половину арены.');
    else showToast(card.type === 'spell' ? 'Неверная точка.' : 'Здесь нельзя: только своя половина, не река и не башня.');
  }
}

/* =========================== COMBAT =========================== */

function findTarget(u) {
  if (u.noAttack) return null;
  const enemies = G.entities.filter(e => e.side !== u.side && canTarget(u.targets, e));
  if (!enemies.length) return null;

  // Immediate attacks always take priority; building-only troops never see troops.
  const attackable = enemies.filter(e => inAttackRange(u, e)).sort((a, b) => dist(u, a) - dist(u, b));
  if (attackable.length) return attackable[0];

  // Archers simply pursue the closest valid enemy or tower until it enters range.
  if (u.type === 'archer') {
    return enemies.slice().sort((a, b) => dist(u, a) - dist(u, b))[0] || null;
  }

  const sightRange = u.range + (u.kind === 'building' ? 30 : 65);
  const nearby = enemies.filter(e => dist(u, e) - e.radius <= sightRange).sort((a, b) => dist(u, a) - dist(u, b));
  if (nearby.length) return nearby[0];

  // March on a real target. Princesses are preferred; king opens after a side tower falls or is hit.
  let pool = enemies;
  if (u.targets === 'buildings') pool = enemies.filter(e => e.kind !== 'unit');
  if (!pool.length) pool = enemies;
  const princess = pool.filter(e => e.kind === 'tower' && e.type === 'princess');
  const king = pool.filter(e => e.kind === 'tower' && e.type === 'king' && e.active);
  const buildings = pool.filter(e => e.kind !== 'unit');
  let marchPool = princess.length ? princess : king.length ? king : buildings.length && u.targets === 'buildings' ? buildings : pool;
  marchPool = marchPool.slice().sort((a, b) => dist(u, a) - dist(u, b));
  return marchPool[0] || null;
}

function currentInfernoDamage(u) {
  const base = u.damage || 0; const max = u.infernoMaxDamage || base; const ramp = Math.max(0.1, u.infernoRampTime || 4);
  const growth = clamp((u.infernoCharge || 0) / ramp, 0, 1);
  return base + (max - base) * growth;
}

function performAttack(u, target) {
  if ((u.deployTimer || 0) > 0) return;
  u.cooldown = u.hitSpeed || 1;
  u.attackAnim = Math.min(0.28, (u.hitSpeed || 1) * 0.35);
  u.aim = Math.atan2(target.y - u.y, target.x - u.x);

  let damageAmount = u.damage || 0;
  if (u.dash) { damageAmount *= u.dashReady ? (u.dashMultiplier || 2) : 1; u.dashReady = false; u.dashDistance = 0; }
  if (u.type === 'inferno_tower') damageAmount = currentInfernoDamage(u);
  const splashRadius = u.splashRadius || 0;
  const ranged = u.range > 75;

  if (u.type === 'inferno_tower') {
    takeDamage(target, damageAmount, u.side);
    G.effects.push({ type: 'inferno', x: u.x, y: u.y, x2: target.x, y2: target.y, t: 0, duration: 0.16, color: '#ff4b28' });
    sfx('towerShot');
  } else if (!ranged) {
    if (splashRadius) aoeDamage(target.x, target.y, splashRadius, damageAmount, u.side);
    else takeDamage(target, damageAmount, u.side);
    G.effects.push({ type: 'slash', x: target.x, y: target.y, angle: u.aim, t: 0, duration: 0.24, color: sideColor(u.side) });
    emitParticles(target.x, target.y, '#fff3c4', 3);
    sfx('meleeHit');
  } else {
    let projectileType = 'arrow';
    if (u.type === 'archer' || u.type === 'princess' || u.type === 'musketeer') projectileType = 'arrow';
    else if (u.type === 'minion' || u.type === 'witch' || u.type === 'wizard') projectileType = 'magic';
    else if (u.type === 'golem' || u.type === 'ball' || u.type === 'hog_rider') projectileType = 'rock';
    else if (u.type === 'cannon' || u.type === 'pekka' || u.type === 'tesla') projectileType = 'cannon';
    else if (u.type === 'king') projectileType = 'arrow';
    G.projectiles.push({
      type: projectileType, mode: 'target', side: u.side, x: u.x + Math.cos(u.aim) * u.radius * 0.55,
      y: u.y + Math.sin(u.aim) * u.radius * 0.55 - (u.flying ? 5 : 0), targetId: target.id,
      targetX: target.x, targetY: target.y, speed: projectileType === 'rock' ? 280 : projectileType === 'cannon' ? 360 : 450,
      damage: damageAmount, splashRadius, angle: u.aim, t: 0
    });
    if (projectileType === 'arrow') sfx(u.kind === 'tower' ? 'towerShot' : 'arrowShot');
    else if (u.kind === 'tower' || u.kind === 'building') sfx('towerShot');
    else sfx('shot');
  }
}

function chooseBridgeX(u, target) {
  const leftTotal = Math.abs(u.x - BRIDGE_LEFT) + Math.abs(target.x - BRIDGE_LEFT);
  const rightTotal = Math.abs(u.x - BRIDGE_RIGHT) + Math.abs(target.x - BRIDGE_RIGHT);
  // Stable lane preference prevents units wavering, while shorter routes win when clearly better.
  if (Math.abs(leftTotal - rightTotal) < 45 && u.bridgeLane) return u.bridgeLane;
  return leftTotal < rightTotal ? BRIDGE_LEFT : BRIDGE_RIGHT;
}

function marchWaypoint(u, target) {
  if (u.flying || u.jumpsRiver) return { x: target.x, y: target.y };
  const player = u.side === 'player';
  const crossed = player ? u.y <= RIVER_TOP : u.y >= RIVER_BOTTOM;
  const targetOnOtherSide = player ? target.y < RIVER_TOP : target.y > RIVER_BOTTOM;
  if (crossed || !targetOnOtherSide) return { x: target.x, y: target.y };
  const bridgeX = chooseBridgeX(u, target);
  const bridgePoint = { x: bridgeX, y: player ? RIVER_TOP : RIVER_BOTTOM };
  // moveToward treats points within 1 px as reached; don't let bridge exit block crossing.
  if (dist(u, bridgePoint) < 1) return { x: target.x, y: target.y };
  return bridgePoint;
}

function moveStep(u, dx, dy, amount) {
  const length = Math.hypot(dx, dy);
  if (length < 0.001 || amount <= 0) return false;
  const vx = dx / length * amount;
  const vy = dy / length * amount;
  const nx = clamp(u.x + vx, ARENA.x + u.radius, ARENA.x + ARENA.w - u.radius);
  const ny = clamp(u.y + vy, ARENA.y + u.radius, ARENA.y + ARENA.h - u.radius);
  if (canOccupy(nx, ny, u)) { u.x = nx; u.y = ny; return true; }
  if (canOccupy(nx, u.y, u)) { u.x = nx; return true; }
  if (canOccupy(u.x, ny, u)) { u.y = ny; return true; }
  return false;
}

function moveToward(u, point, dt) {
  const dx = point.x - u.x;
  const dy = point.y - u.y;
  const length = Math.hypot(dx, dy);
  if (length < 1) { u.moving = false; return; }
  const amount = Math.min(length, u.speed * dt);
  const moved = moveStep(u, dx, dy, amount);
  u.moving = moved;
  u.facing = dx < 0 ? -1 : 1;
  u.aim = Math.atan2(dy, dx);
  if (moved) {
    u.walkPhase += amount * 0.12;
    if (u.dash && !(u.dashReady)) {
      u.dashDistance = (u.dashDistance || 0) + amount;
      if (u.dashDistance >= (u.dashThreshold || 90)) u.dashReady = true;
    }
  }
  u.stuck = moved ? 0 : u.stuck + dt;
  // Nudge a stuck unit toward the opposite lane without teleporting it.
  if (u.stuck > 1.25) {
    u.bridgeLane = u.bridgeLane === BRIDGE_LEFT ? BRIDGE_RIGHT : BRIDGE_LEFT;
    u.stuck = 0;
  }
}

function updateUnit(u, dt) {
  u.age += dt;
  u.attackAnim = Math.max(0, u.attackAnim - dt);
  u.hitFlash = Math.max(0, u.hitFlash - dt);
  u.spawnAnim = Math.max(0, u.spawnAnim - dt);
  if (u.kind === 'building' && u.age >= u.lifetime) { u.dead = true; u.hp = 0; return; }

  // Deploy time: freshly placed troops and buildings can only receive damage.
  if ((u.deployTimer || 0) > 0) {
    u.deployTimer = Math.max(0, u.deployTimer - dt);
    u.cooldown = 0; u.moving = false;
    if (u.deployTimer > 0.0001) return;
    u.deployTimer = 0;
  }

  if ((u.freezeTimer || 0) > 0) { u.freezeTimer = Math.max(0, u.freezeTimer - dt); u.moving = false; return; }

  u.cooldown = Math.max(0, (u.cooldown || 0) - dt);

  // Spawner cards keep producing summons while alive (Witch, Graveyard, Goblin Hut…).
  if (u.spawnUnitType) {
    u.spawnTimer = (u.spawnTimer || u.spawnInterval || 1.2) - dt;
    if (u.spawnTimer <= 0) {
      const count = u.spawnCount || 1;
      for (let i = 0; i < count; i++) spawnToken(u.side, u.spawnUnitType, u.x + rand(-12, 12), u.y + rand(-12, 12), i, count, u);
      u.spawnTimer = u.spawnInterval || 1.2;
    }
  }

  const target = findTarget(u); u.targetId = target ? target.id : null;
  const inRange = !!(target && inAttackRange(u, target));
  if (u.type === 'inferno_tower') {
    if (inRange && target) {
      if (u.infernoTarget === target.id) u.infernoCharge = (u.infernoCharge || 0) + dt;
      else { u.infernoTarget = target.id; u.infernoCharge = 0; }
    } else { u.infernoTarget = null; u.infernoCharge = 0; }
  }

  if (target) {
    u.facing = target.x < u.x ? -1 : 1;
    if (inRange) {
      u.moving = false; u.aim = Math.atan2(target.y - u.y, target.x - u.x);
      if (u.cooldown <= 0) performAttack(u, target);
    } else if (u.kind !== 'building' && u.speed > 0) moveToward(u, marchWaypoint(u, target), dt);
  } else if (u.kind !== 'building' && u.speed > 0) moveToward(u, { x: u.x, y: u.side === 'player' ? ARENA.y + 30 : ARENA.y + ARENA.h - 30 }, dt);
}

function updateTower(t, dt) {
  t.cooldown = Math.max(0, t.cooldown - dt);
  t.attackAnim = Math.max(0, t.attackAnim - dt);
  t.hitFlash = Math.max(0, t.hitFlash - dt);
  if (!alive(t)) return;
  if ((t.freezeTimer || 0) > 0) { t.freezeTimer = Math.max(0, t.freezeTimer - dt); return; }
  if (t.type === 'king' && !t.active) return;
  const target = findTarget(t);
  if (!target) return;
  t.aim = Math.atan2(target.y - t.y, target.x - t.x);
  if (inAttackRange(t, target) && t.cooldown <= 0) performAttack(t, target);
}

function updateProjectiles(dt) {
  for (const p of G.projectiles) {
    p.t = (p.t || 0) + dt;
    let destinationX = p.targetX || 0;
    let destinationY = p.targetY || 0;
    if (p.mode === 'target') {
      const target = G.entities.find(e => e.id === p.targetId && alive(e));
      if (target) { p.targetX = target.x; p.targetY = target.y; destinationX = target.x; destinationY = target.y; }
      else { p.targetX = p.targetX || destinationX; p.targetY = p.targetY || destinationY; destinationX = p.targetX; destinationY = p.targetY; }
    } else {
      destinationX = p.targetX;
      destinationY = p.targetY;
    }

    const dx = destinationX - p.x;
    const dy = destinationY - p.y;
    const length = Math.hypot(dx, dy);
    const amount = p.speed * dt;
    p.angle = Math.atan2(dy, dx);
    if (length <= Math.max(5, amount)) {
      p.x = destinationX; p.y = destinationY; p.done = true;
      if (p.type === 'fireball') {
        p.done = true;
        aoeDamage(p.targetX, p.targetY, p.splashRadius || 100, p.damage, p.side);
        G.effects.push({ type: 'fireballImpact', x: p.targetX, y: p.targetY, radius: p.splashRadius, t: 0, duration: 0.5 });
        sfx('fireballExplosion');
      } else {
        const target = G.entities.find(e => e.id === p.targetId && alive(e));
        if (p.damage > 0) {
          if (p.splashRadius) aoeDamage(destinationX, destinationY, p.splashRadius, p.damage, p.side);
          else if (target) takeDamage(target, p.damage, p.side);
          // If a target vanished at impact, no stray single-target damage is applied.
        }
        emitParticles(p.x, p.y, p.type === 'magic' ? '#c18aff' : p.type === 'cannon' ? '#594e43' : '#ffe0a1', 3);
        G.effects.push({ type: 'hit', x: p.x, y: p.y, t: 0, duration: 0.2, color: p.type === 'magic' ? '#d5a8ff' : '#fff0a3' });
      }
    } else {
      p.x += dx / length * amount;
      p.y += dy / length * amount;
    }
    // Remove runaway projectiles without affecting game state.
    if (p.t > 4 || p.x < ARENA.x - 150 || p.x > ARENA.x + ARENA.w + 150 || p.y < ARENA.y - 350 || p.y > ARENA.y + ARENA.h + 150) p.done = true;
  }
  G.projectiles = G.projectiles.filter(p => !p.done);
}

function updateZones(dt) {
  if (!G.zones) G.zones = [];
  for (const z of G.zones) {
    z.t = (z.t || 0) + dt; z.tick = (z.tick || 0) + dt;
    if (z.type === 'poison' && z.tick >= 0.5) {
      z.tick -= 0.5;
      for (const e of enemiesInRadius(z.side, z.x, z.y, z.radius)) takeDamage(e, (z.dps || 0) * 0.5, z.side);
    }
  }
  G.zones = G.zones.filter(z => z.t < z.duration);
}

function updateEffects(dt) {
  for (const e of G.effects) e.t += dt;
  G.effects = G.effects.filter(e => e.t < e.duration);
  for (const p of G.particles) {
    p.t += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 75 * dt;
  }
  G.particles = G.particles.filter(p => p.t >= 0 && p.t < p.duration);
  for (const f of G.floaters) { f.t += dt; f.y -= 24 * dt; }
  G.floaters = G.floaters.filter(f => f.t < f.duration);

  for (let i = scheduledArrowImpacts.length - 1; i >= 0; i--) {
    const s = scheduledArrowImpacts[i];
    if (G.time >= s.at) {
      aoeDamage(s.x, s.y, s.radius, s.damage, s.side);
      scheduledArrowImpacts.splice(i, 1);
    }
  }
}

/* =========================== ENEMY AI =========================== */

function pickAffordable(side, ids) {
  for (const id of ids) {
    if (!CARDS[id]) continue;
    if (handOf(side).includes(id) && canAfford(side, id)) return id;
  }
  return null;
}

function findClusters(units, minimum = 2) {
  let best = null;
  for (const u of units) {
    const nearby = units.filter(other => dist(u, other) < 115);
    if (nearby.length >= minimum) {
      const x = nearby.reduce((n, a) => n + a.x, 0) / nearby.length;
      const y = nearby.reduce((n, a) => n + a.y, 0) / nearby.length;
      const airCount = nearby.filter(a => a.flying).length;
      const score = nearby.length + (airCount ? 0.3 : 0);
      if (!best || score > best.score) best = { x, y, count: nearby.length, airCount, score, units: nearby };
    }
  }
  return best;
}

function chooseAttackLane() {
  const left = princesses('player').find(t => t.lane === 'left');
  const right = princesses('player').find(t => t.lane === 'right');
  const recent = G.playerActions.filter(a => G.time - a.time < 8).slice(-3);
  if (recent.length && Math.random() < 0.45) return recent[recent.length - 1].x < ARENA_MID_X ? 'left' : 'right';
  if (left && right) {
    const hpL = left.hp / left.maxHp;
    const hpR = right.hp / right.maxHp;
    if (Math.abs(hpL - hpR) > 0.08) return hpL < hpR ? 'left' : 'right';
  } else if (left) return 'left';
  else if (right) return 'right';
  return Math.random() < 0.5 ? 'left' : 'right';
}

function laneBridgeX(lane) { return lane === 'left' ? BRIDGE_LEFT : BRIDGE_RIGHT; }
function enemyDeployment(lane, defensive = false, jitter = true) {
  const x = laneBridgeX(lane) + (jitter ? rand(-20, 20) : 0);
  const y = defensive ? RIVER_TOP - rand(28, 58) : RIVER_TOP - rand(18, 48);
  return { x: clamp(x, ARENA.x + 25, ARENA.x + ARENA.w - 25), y: clamp(y, ARENA.y + 30, RIVER_TOP - 15) };
}

function findValidEnemyDeploy(card, preferred) {
  const points = [preferred];
  const lane = preferred._lane || (preferred.x < ARENA_MID_X ? 'left' : 'right');
  points.push(enemyDeployment(lane, true, false));
  points.push(enemyDeployment(lane === 'left' ? 'right' : 'left', true, false));
  points.push({ x: preferred.x, y: RIVER_TOP - 40 }, { x: preferred.x, y: RIVER_TOP - 65 });
  for (const p of points) if (validDeploy('enemy', card, p.x, p.y)) return p;
  return null;
}

function aiThink() {
  if (G.state !== 'playing') return;
  G.aiTimer = rand(0.48, 0.78);
  const hand = handOf('enemy'); if (!hand.length) return;
  const affordable = hand.filter(id => CARDS[id] && canAfford('enemy', id));
  if (!affordable.length) return;

  const playerUnits = G.entities.filter(e => alive(e) && e.side === 'player' && e.kind === 'unit');
  const threats = playerUnits.filter(u => u.y < RIVER_CENTER + 45).sort((a, b) => a.y - b.y);
  const cluster = findClusters(threats, 2);
  const lane = chooseAttackLane();
  let choice = null; let placement = null; let spellTarget = null; let defensive = !!threats.length;

  const preferSpells = ['arrows', 'fireball', 'zap', 'lightning', 'freeze', 'poison', 'log'];
  if (cluster && cluster.count >= 2) {
    const spellId = pickAffordable('enemy', cluster.airCount > 0 ? ['arrows', 'lightning', 'zap'] : ['fireball', 'arrows', 'log', 'poison', 'lightning', 'zap']);
    if (spellId && Math.random() < 0.72) { choice = spellId; spellTarget = { x: cluster.x, y: cluster.y }; }
  }
  if (!choice && threats.length) {
    const threat = threats[0]; const threatLane = threat.x < ARENA_MID_X ? 'left' : 'right';
    const counters = COUNTERS[threat.type === 'skeleton' ? 'skeletons' : threat.type] || COUNTERS[threat.cardId] || ['knight', 'archer', 'skeletons'];
    const counter = pickAffordable('enemy', counters) || pickAffordable('enemy', ['knight', 'archer', 'skeletons', 'musketeer', 'cannon', 'valkyrie']);
    if (counter) {
      choice = counter;
      if (CARDS[counter].type === 'spell') spellTarget = { x: threat.x, y: threat.y };
      else { placement = enemyDeployment(threatLane, true); placement._lane = threatLane; placement.x = clamp(threat.x + rand(-20, 20), ARENA.x + 25, ARENA.x + ARENA.w - 25); }
    }
  }
  if (!choice) {
    const elixir = G.aiElixir;
    let offensive;
    if (elixir >= 8 && Math.random() < 0.34) offensive = ['golem', 'knight', 'archer', 'minion_horde', 'skeletons', 'musketeer'];
    else if (elixir >= 6 && Math.random() < 0.42) offensive = ['knight', 'archer', 'musketeer', 'skeletons', 'cannon', 'bomber', 'valkyrie'];
    else offensive = ['skeletons', 'knight', 'archer', 'goblins', 'skeletons', 'knight', 'zap', 'log'];
    choice = pickAffordable('enemy', offensive) || pickAffordable('enemy', affordable);
    if (choice && CARDS[choice].type === 'spell' && !preferSpells.includes(choice)) choice = pickAffordable('enemy', ['knight', 'archer', 'skeletons', 'goblins']) || null;
    if (choice) {
      if (!threats.length && elixir < 4 && CARDS[choice].cost > 1 && Math.random() < 0.55) return;
      if (CARDS[choice].type === 'spell') {
        const princess = princesses('player').sort((a, b) => a.hp - b.hp)[0]; const king = kingOf('player');
        const targetTower = king && king.active ? king : princess;
        if (targetTower && (threats.length || targetTower.hp < targetTower.maxHp * 0.72)) spellTarget = { x: targetTower.x, y: targetTower.y };
        else if (cluster) spellTarget = { x: cluster.x, y: cluster.y };
        else return;
      } else { placement = enemyDeployment(lane, defensive); placement._lane = lane; }
    }
  }

  if (!choice || !canAfford('enemy', choice)) return;
  const card = CARDS[choice];
  if (card.type === 'spell') {
    let p = spellTarget || { x: ARENA_MID_X, y: RIVER_BOTTOM + 80 }; p = clampSpellPoint(p.x, p.y);
    if (playCard('enemy', choice, p.x, p.y)) G.aiMode++;
  } else {
    let p = placement || enemyDeployment(lane, defensive); p = findValidEnemyDeploy(card, p);
    if (p && playCard('enemy', choice, p.x, p.y)) G.aiMode++;
  }
}
/* =========================== UPDATE =========================== */

function update(dt) {
  G.anim += dt;
  G.time += dt;
  G.timeLeft = Math.max(0, MATCH_SECONDS - G.time);
  G.toastTime = Math.max(0, G.toastTime - dt);
  G.shake = Math.max(0, G.shake - dt * 12);
  G.vsBannerTimer = Math.max(0, (G.vsBannerTimer || 0) - dt);
  if (G.emojiReactions) { for (const reaction of G.emojiReactions) reaction.t += dt; G.emojiReactions = G.emojiReactions.filter(r => r.t < r.duration); }

  const tripleElixir = G.timeLeft <= 15;
  const doubleElixir = G.timeLeft <= 60;
  const regenRate = tripleElixir ? 3 : doubleElixir ? 2 : 1;
  const period = ELIXIR_PERIOD / regenRate;
  // Accumulate continuously; one elixir point takes `period`, max is 10.
  // A separate accumulator preserves exact regeneration rather than frame-rounded steps.
  if (!G._elixirAcc) G._elixirAcc = { player: 0, enemy: 0 };
  G._elixirAcc.player += dt;
  G._elixirAcc.enemy += dt;
  while (G._elixirAcc.player >= period && G.playerElixir < ELIXIR_MAX) {
    G._elixirAcc.player -= period;
    G.playerElixir = Math.min(ELIXIR_MAX, G.playerElixir + 1);
  }
  while (G._elixirAcc.enemy >= period && G.aiElixir < ELIXIR_MAX) {
    G._elixirAcc.enemy -= period;
    G.aiElixir = Math.min(ELIXIR_MAX, G.aiElixir + 1);
  }
  if (G.playerElixir >= ELIXIR_MAX) G._elixirAcc.player = 0;
  if (G.aiElixir >= ELIXIR_MAX) G._elixirAcc.enemy = 0;
  G.elixirProgress = G._elixirAcc.player / period;

  for (const e of G.entities) {
    if (e.kind === 'tower') updateTower(e, dt);
    else updateUnit(e, dt);
  }
  G.entities = G.entities.filter(e => e.kind === 'tower' || !e.dead);
  // King checks are immediate after any damage; this call covers expiration/cleanup ordering.
  checkGameEnd();

  updateProjectiles(dt);
  checkGameEnd();
  updateZones(dt);
  checkGameEnd();
  updateEffects(dt);

  G.aiTimer -= dt;
  if (G.aiTimer <= 0) aiThink();
  checkGameEnd();
}

/* =========================== DRAWING =========================== */

function drawText(text, x, y, size = 14, color = '#fff', align = 'left', weight = '600', maxWidth = null) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (maxWidth) ctx.fillText(String(text), x, y, maxWidth); else ctx.fillText(String(text), x, y);
}
function fillRound(x, y, w, h, r, color) { ctx.fillStyle = color; roundPath(x, y, w, h, r); ctx.fill(); }
function strokeRound(x, y, w, h, r, color, lineWidth = 1) { ctx.strokeStyle = color; ctx.lineWidth = lineWidth; roundPath(x, y, w, h, r); ctx.stroke(); }
function roundPath(x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, rr);
  else {
    ctx.moveTo(x + rr, y); ctx.lineTo(x + w - rr, y); ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr); ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - rr); ctx.lineTo(x, y + rr); ctx.quadraticCurveTo(x, y, x + rr, y); ctx.closePath();
  }
}
function drawCircle(x, y, r, fill, stroke = null, lineWidth = 1) { ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); } }
function drawLine(x1, y1, x2, y2, color, width = 1) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(); }

function currentArenaTheme() {
  let arena = null;
  if (DaunUI && DaunUI.getCurrentArena) arena = DaunUI.getCurrentArena();
  return (arena && arena.theme) || {};
}

function renderBackground() {
  const theme = currentArenaTheme();
  /* Full-screen juicy lawn scenery; no black letterbox/frame around arena. */
  const grassTop = theme.grassTop || '#61a95a'; const grassMid = theme.grassMid || '#579e50'; const grassBottom = theme.grassBottom || '#61a95a';
  const grad = ctx.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, grassTop); grad.addColorStop(0.5, grassMid); grad.addColorStop(1, grassBottom);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  // Soft outer checker + stone paths + shadows.
  const tile = 30; const checkDark = 'rgba(0,0,0,.045)'; const checkLight = 'rgba(255,255,255,.045)';
  for (let ry = 0; ry < Math.ceil(H / tile); ry++) for (let cx = 0; cx < Math.ceil(W / tile); cx++) { ctx.fillStyle = (ry + cx) % 2 ? checkDark : checkLight; ctx.fillRect(cx * tile, ry * tile, tile + .5, tile + .5); }
  ctx.save(); ctx.globalAlpha = .35; ctx.strokeStyle = '#b9b19d'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(0, ARENA.y + ARENA.h + 26); ctx.lineTo(W, ARENA.y + ARENA.h + 26); ctx.stroke(); ctx.restore();
}

let staticArenaCanvas = null;
let staticArenaKey = '';

function arenaCacheKey() {
  let id = ''; let arena = null;
  if (DaunUI && DaunUI.getCurrentArena) arena = DaunUI.getCurrentArena();
  id = arena && arena.id ? arena.id : 'arena';
  const theme = currentArenaTheme();
  return id + '|' + JSON.stringify(theme || {});
}

function renderArenaDecorations() {
  /* Trees, stones, stone paths + royal decorations around arena edges. */
  const trunk = '#5a3d27'; const leaf = '#2f6f3a'; const leaf2 = '#4f9250'; const stone = '#8f8a78'; const stoneDark = '#625e51';
  // Stone pathway markings just outside grass + corner balustrades.
  ctx.save(); ctx.globalAlpha = .35; ctx.strokeStyle = '#b9b19d'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(ARENA.x + 30, ARENA.y + ARENA.h + 4); ctx.lineTo(ARENA.x + 30, ARENA.y + ARENA.h + 24); ctx.stroke();
  ctx.restore();
  for (let i = 0; i < 10; i++) {
    const x = ARENA.x + 14 + (i % 5) * (ARENA.w - 28) / 4;
    const top = i < 5; const y = top ? ARENA.y - 8 : ARENA.y + ARENA.h + 8;
    // trees at top/bottom edges
    ctx.fillStyle = trunk; ctx.fillRect(x - 3, y - 4, 6, 12);
    ctx.fillStyle = leaf; ctx.beginPath(); ctx.arc(x, y - 6, 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = leaf2; ctx.beginPath(); ctx.arc(x - 5, y - 9, 6, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(x + 5, y - 8, 5, 0, Math.PI * 2); ctx.fill();
  }
  // Stones at corners + stone side markers.
  for (let i = 0; i < 14; i++) {
    const side = i % 4; let x; let y;
    if (side === 0) { x = ARENA.x - 6; y = ARENA.y + 30 + (i * 41) % (ARENA.h - 60); }
    else if (side === 1) { x = ARENA.x + ARENA.w + 6; y = ARENA.y + 30 + (i * 53) % (ARENA.h - 60); }
    else if (side === 2) { x = ARENA.x + 30 + (i * 67) % (ARENA.w - 60); y = ARENA.y - 5; }
    else { x = ARENA.x + 30 + (i * 71) % (ARENA.w - 60); y = ARENA.y + ARENA.h + 5; }
    ctx.fillStyle = i % 2 ? stone : stoneDark; ctx.beginPath(); ctx.ellipse(x, y, 4 + (i % 3), 3 + (i % 2), i, 0, Math.PI * 2); ctx.fill();
  }
}

function renderArena(animated = true) {
  const theme = currentArenaTheme();
  const grassTop = theme.grassTop || '#61a95a'; const grassMid = theme.grassMid || '#579e50'; const grassBottom = theme.grassBottom || '#61a95a';
  const checkDark = theme.stripeDark || 'rgba(0,0,0,.055)'; const checkLight = theme.stripeLight || 'rgba(255,255,255,.05)';
  ctx.save();
  roundPath(ARENA.x, ARENA.y, ARENA.w, ARENA.h, 20); ctx.clip();
  /* Living checkerboard lawn with a subtle vertical sheen. */
  const grass = ctx.createLinearGradient(0, ARENA.y, 0, ARENA.y + ARENA.h);
  grass.addColorStop(0, grassTop); grass.addColorStop(0.5, grassMid); grass.addColorStop(1, grassBottom);
  ctx.fillStyle = grass; ctx.fillRect(ARENA.x, ARENA.y, ARENA.w, ARENA.h);
  const tile = 30; const cols = Math.ceil(ARENA.w / tile); const rows = Math.ceil(ARENA.h / tile);
  for (let ry = 0; ry < rows; ry++) {
    for (let cx = 0; cx < cols; cx++) {
      const px = ARENA.x + cx * tile; const py = ARENA.y + ry * tile;
      if (py + tile <= RIVER_TOP || py >= RIVER_BOTTOM) {
        ctx.fillStyle = (ry + cx) % 2 ? checkDark : checkLight;
        ctx.fillRect(px, py, tile + .5, tile + .5);
      }
    }
  }
  /* Mowed-grass sheen + short grass tufts + soft inner shadow. */
  const sheen = ctx.createLinearGradient(ARENA.x, ARENA.y, ARENA.x + ARENA.w, ARENA.y);
  sheen.addColorStop(0, 'rgba(255,255,255,.04)'); sheen.addColorStop(.5, 'rgba(255,255,255,0)'); sheen.addColorStop(1, 'rgba(0,0,0,.04)');
  ctx.fillStyle = sheen; ctx.fillRect(ARENA.x, ARENA.y, ARENA.w, ARENA.h);
  ctx.strokeStyle = 'rgba(27,83,44,.26)'; ctx.lineWidth = 1;
  for (let i = 0; i < 44; i++) {
    const x = ARENA.x + ((i * 73 + 11) % ARENA.w);
    const y = ARENA.y + ((i * 47 + 7) % ARENA.h);
    if (y > RIVER_TOP - 4 && y < RIVER_BOTTOM + 4) continue;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 3, y - 5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 3, y - 4); ctx.stroke();
  }
  const vign = ctx.createRadialGradient(ARENA_MID_X, RIVER_CENTER, ARENA.w * .25, ARENA_MID_X, RIVER_CENTER, ARENA.w * .75);
  vign.addColorStop(0, 'rgba(0,0,0,0)'); vign.addColorStop(1, 'rgba(0,0,0,.16)');
  ctx.fillStyle = vign; ctx.fillRect(ARENA.x, ARENA.y, ARENA.w, ARENA.h);
  // Half marker + center circle + lane hints.
  drawLine(ARENA.x + 15, RIVER_CENTER, ARENA.x + ARENA.w - 15, RIVER_CENTER, 'rgba(255,255,255,.12)', 1);
  ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.beginPath(); ctx.arc(ARENA_MID_X, RIVER_CENTER, 48, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.10)'; ctx.beginPath(); ctx.arc(ARENA_MID_X, RIVER_CENTER, 44, 0, Math.PI * 2); ctx.stroke();
  /* Animated shimmering river. */
  const river = ctx.createLinearGradient(0, RIVER_TOP, 0, RIVER_BOTTOM);
  river.addColorStop(0, theme.riverTop || '#35a9c4'); river.addColorStop(0.5, theme.riverMid || '#238fb2'); river.addColorStop(1, theme.riverBottom || '#35a9c4');
  ctx.fillStyle = river; ctx.fillRect(ARENA.x, RIVER_TOP, ARENA.w, RIVER_H);
  // Dark bank shadows.
  drawLine(ARENA.x, RIVER_TOP, ARENA.x + ARENA.w, RIVER_TOP, 'rgba(0,0,0,.30)', 3);
  drawLine(ARENA.x, RIVER_BOTTOM, ARENA.x + ARENA.w, RIVER_BOTTOM, 'rgba(0,0,0,.30)', 3);
  drawLine(ARENA.x, RIVER_TOP + 2, ARENA.x + ARENA.w, RIVER_TOP + 2, 'rgba(181,239,226,.55)', 1.4);
  drawLine(ARENA.x, RIVER_BOTTOM - 2, ARENA.x + ARENA.w, RIVER_BOTTOM - 2, 'rgba(181,239,226,.55)', 1.4);
  renderBridge(BRIDGE_LEFT_X, 'left');
  renderBridge(BRIDGE_RIGHT_X, 'right');
  ctx.restore();
  /* No black frame: arena edges blend into painted scenery; inner gold trim only. */
  ctx.save(); ctx.strokeStyle = 'rgba(255,214,110,.18)'; ctx.lineWidth = 1; roundPath(ARENA.x + 3, ARENA.y + 3, ARENA.w - 6, ARENA.h - 6, 17); ctx.stroke(); ctx.restore();
  void animated;
}

/* Only animated water shimmer + sparkles are re-rendered per frame; all grass,
   stones, trees, river base, bridges, borders are baked into staticArenaCanvas. */
function renderAnimatedWater() {
  ctx.save();
  roundPath(ARENA.x, ARENA.y, ARENA.w, ARENA.h, 20); ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,.30)'; ctx.lineWidth = 1.3;
  for (let row = 0; row < 4; row++) {
    const wy = RIVER_TOP + 10 + row * 13;
    ctx.beginPath();
    for (let x = ARENA.x; x <= ARENA.x + ARENA.w; x += 22) {
      const yy = wy + Math.sin((x * 0.065) + G.anim * 1.8 + row) * 2.4 + Math.sin(G.anim * 2.6 + row * 2) * 1.2;
      if (x === ARENA.x) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  const sparkCount = 14;
  for (let i = 0; i < sparkCount; i++) {
    const phase = G.anim * .55 + i * .37;
    const sx = ARENA.x + ((i * 53 + G.anim * 26 + i * i * 3) % ARENA.w + ARENA.w) % ARENA.w;
    const sy = RIVER_TOP + 5 + ((i * 17) % (RIVER_H - 10));
    const a = Math.max(0, Math.sin(phase * 3.1 + i)) * .55;
    if (a < .03) continue;
    ctx.fillStyle = 'rgba(255,255,255,' + a + ')';
    ctx.beginPath(); ctx.ellipse(sx, sy + Math.sin(phase) * 1.5, 3 + a * 4, .8, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function buildStaticArenaCache() {
  const key = arenaCacheKey(); if (staticArenaCanvas && staticArenaKey === key) return staticArenaCanvas;
  const off = document.createElement('canvas'); off.width = W; off.height = H;
  const offCtx = off.getContext('2d'); if (!offCtx) return null;
  const savedCtx = ctx; const savedAnim = G.anim;
  ctx = offCtx; G.anim = 0;
  try {
    renderBackground();
    renderArenaDecorations(); // will re-render inside renderArena pipeline via wrapper below if unavailable
  } catch (_) { /* noop */ }
  ctx = savedCtx; G.anim = savedAnim;
  /* Render background + static arena + decorations into offscreen. */
  ctx = offCtx; G.anim = 0;
  try {
    offCtx.clearRect(0, 0, W, H);
    renderBackground();
    // renderArena renders inside arena; renderArenaDecorations draws outside it.
    renderArena(false);
    renderArenaDecorations();
  } catch (_) { /* keep partial cache */ }
  ctx = savedCtx; G.anim = savedAnim;
  staticArenaCanvas = off; staticArenaKey = key;
  return off;
}

function renderExpandedDeployZones() {
  const h = expandedDeploymentDepth(); const y = RIVER_TOP - h;
  for (const lane of ['left', 'right']) {
    if (!enemyPrincessDestroyed('player', lane)) continue;
    const left = lane === 'left';
    const x = left ? ARENA.x + 3 : ARENA_MID_X + 2;
    const w = (left ? ARENA_MID_X - ARENA.x : ARENA.x + ARENA.w - ARENA_MID_X) - 5;
    ctx.save(); ctx.globalAlpha = 0.18; ctx.fillStyle = '#8cffad'; ctx.fillRect(x, y, w, h - 3); ctx.restore();
    ctx.save(); ctx.strokeStyle = 'rgba(184,255,197,.72)'; ctx.lineWidth = 1.3; ctx.setLineDash([6, 5]); ctx.strokeRect(x, y, w, h - 3); ctx.restore();
    drawText('Высадка +', x + w / 2, y + h / 2, 10, 'rgba(235,255,239,.85)', 'center', '900');
  }
}

function renderBridge(x, _lane) {
  /* Detailed stone bridge spanning the river: shadowed deck, blockwork,
     side railings with posts, end caps and wet stone shadows. */
  const y = RIVER_TOP - 4;
  const h = RIVER_H + 8;
  const stone = '#c9c1ad'; const stoneDark = '#8e8777'; const stoneLight = '#e4ddcb'; const rail = '#b9b19d';
  // Soft shadow cast on the water + grass at the ends.
  ctx.save(); ctx.globalAlpha = .32; ctx.fillStyle = '#04202c';
  fillRound(x + 3, y + 4, BRIDGE_W - 2, h, 4, '#04202c'); ctx.restore();
  // Stone deck.
  const deck = ctx.createLinearGradient(x, y, x, y + h); deck.addColorStop(0, stoneLight); deck.addColorStop(1, stone);
  fillRound(x, y, BRIDGE_W, h, 3, deck);
  ctx.strokeStyle = stoneDark; ctx.lineWidth = 1.4; roundPath(x, y, BRIDGE_W, h, 3); ctx.stroke();
  // Blockwork: staggered stones with mortar lines + per-stone shading.
  ctx.save(); roundPath(x + 2, y + 2, BRIDGE_W - 4, h - 4, 2); ctx.clip();
  ctx.strokeStyle = 'rgba(90,82,68,.45)'; ctx.lineWidth = 1;
  const blockH = 11; let row = 0;
  for (let ly = y + 4; ly < y + h - 3; ly += blockH, row++) {
    ctx.beginPath(); ctx.moveTo(x, ly); ctx.lineTo(x + BRIDGE_W, ly); ctx.stroke();
    const off = (row % 2) * (BRIDGE_W / 4);
    for (let lx = x + off + BRIDGE_W / 4; lx < x + BRIDGE_W - 2; lx += BRIDGE_W / 2) { ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx, ly + blockH); ctx.stroke(); }
  }
  // Center groove shading.
  ctx.fillStyle = 'rgba(0,0,0,.08)'; ctx.fillRect(x + BRIDGE_W / 2 - 1, y + 2, 2, h - 4);
  ctx.restore();
  // Wet shadows at river contact.
  ctx.save(); ctx.globalAlpha = .22; ctx.fillStyle = '#08303f'; ctx.fillRect(x + 1, y + 1, BRIDGE_W - 2, 3); ctx.fillRect(x + 1, y + h - 4, BRIDGE_W - 2, 3); ctx.restore();
  // Railings: side rails + posts + end caps, slightly proud with shadows.
  const railW = 4; const postW = 5;
  for (const side of [0, 1]) {
    const rx = side ? x + BRIDGE_W - railW : x;
    // rail shadow
    ctx.fillStyle = 'rgba(0,0,0,.30)'; ctx.fillRect(rx + 1, y + 3, railW, h - 4);
    // top rail
    const rg = ctx.createLinearGradient(rx, 0, rx + railW, 0); rg.addColorStop(0, stoneDark); rg.addColorStop(.5, stoneLight); rg.addColorStop(1, stoneDark);
    ctx.fillStyle = rg; ctx.fillRect(rx, y + 2, railW, h - 4);
    ctx.strokeStyle = 'rgba(70,64,52,.55)'; ctx.lineWidth = .8; ctx.strokeRect(rx, y + 2, railW, h - 4);
  }
  // Posts along the sides + corner caps.
  const posts = 4;
  for (let i = 0; i <= posts; i++) {
    const py = y + 3 + (i * (h - 8)) / posts;
    for (const side of [0, 1]) {
      const px = side ? x + BRIDGE_W - postW : x + (railW - postW) / 2;
      ctx.fillStyle = 'rgba(0,0,0,.32)'; ctx.fillRect(px + 1, py + 1, postW - 1, 4);
      ctx.fillStyle = stoneLight; ctx.fillRect(px - 1, py - 3, postW + 1, 6);
      ctx.fillStyle = rail; ctx.fillRect(px, py - 4, postW - 1, 5);
      ctx.strokeStyle = 'rgba(70,64,52,.6)'; ctx.lineWidth = .7; ctx.strokeRect(px - 1, py - 4, postW + 1, 6);
    }
  }
  // End caps across the top and bottom.
  ctx.fillStyle = stoneLight; ctx.fillRect(x - 1, y + 1, BRIDGE_W + 2, 3); ctx.fillRect(x - 1, y + h - 4, BRIDGE_W + 2, 3);
  ctx.strokeStyle = stoneDark; ctx.lineWidth = .8; ctx.strokeRect(x - 1, y + 1, BRIDGE_W + 2, 3); ctx.strokeRect(x - 1, y + h - 4, BRIDGE_W + 2, 3);
  void rail;
}

function renderHpBar(x, y, w, hp, maxHp, color = '#62e36f') {
  const pct = clamp(maxHp ? hp / maxHp : 0, 0, 1);
  fillRound(x - w / 2, y, w, 5, 2, 'rgba(6,14,30,.82)');
  if (pct > 0) {
    fillRound(x - w / 2 + 1, y + 1, Math.max(1, (w - 2) * pct), 3, 1, pct > 0.45 ? color : '#ffc257');
    // Top sheen.
    ctx.save(); ctx.globalAlpha=.35; fillRound(x - w / 2 + 1, y + 1, Math.max(1, (w - 2) * pct), 1, 1, '#ffffff'); ctx.restore();
  }
  ctx.strokeStyle = 'rgba(255,214,110,.35)'; ctx.lineWidth = 0.6; roundPath(x - w / 2, y, w, 5, 2); ctx.stroke();
}

function renderTower(t) {
  if (!alive(t)) return;
  const color = sideColor(t.side); const accent = TEAM[t.side].accent; const dark = TEAM[t.side].dark;
  const king = t.type === 'king'; const scale = king ? 1.18 : 1;
  const inactive = king && !t.active;
  ctx.save(); ctx.translate(t.x, t.y); ctx.scale(scale, scale); if (inactive) ctx.globalAlpha = 0.72;
  // Flash + shadow.
  /* Hit feedback without expensive ctx.filter. */
  drawCircle(0, 13, 29, 'rgba(0,0,0,.22)');
  // Crenellated base.
  ctx.fillStyle = '#d7c9a9'; ctx.strokeStyle = '#8b7b60'; ctx.lineWidth = 1.5;
  fillRound(-25, -8, 50, 38, 5, '#d7c9a9'); ctx.stroke();
  ctx.fillStyle = '#c2b18e';
  for (let i = -22; i <= 22; i += 11) { ctx.fillRect(i, -14, 7, 8); }
  // Team inset and side walls.
  fillRound(-19, 3, 38, 20, 3, '#e8dcc3'); ctx.fillRect(-25, 3, 4, 24); ctx.fillRect(21, 3, 4, 24);
  fillRound(-16, -3, 32, 13, 3, color); drawCircle(0, 4, 6, accent);
  // Round turret.
  drawCircle(0, -15, king ? 18 : 16, '#e8dcc3', '#948467', 1.5);
  drawCircle(0, -15, king ? 13 : 11, color);
  // Cannon barrel aims at target.
  ctx.save(); ctx.translate(0, -15); ctx.rotate(t.aim || 0); fillRound(2, -3, king ? 25 : 22, 6, 2, '#46514c'); drawCircle(22, 0, 3, '#2d3834'); ctx.restore();
  // Crown / princess crest.
  ctx.fillStyle = accent; ctx.beginPath();
  if (king) {
    ctx.moveTo(-10, -29); ctx.lineTo(-7, -39); ctx.lineTo(-3, -32); ctx.lineTo(0, -42); ctx.lineTo(3, -32); ctx.lineTo(7, -39); ctx.lineTo(10, -29); ctx.closePath(); ctx.fill();
  } else {
    ctx.moveTo(-7, -28); ctx.lineTo(0, -38); ctx.lineTo(7, -28); ctx.closePath(); ctx.fill(); drawCircle(0, -29, 3, accent);
  }
  // Team flag.
  drawLine(-22, -12, -22, -32, '#5e5142', 1.5); ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(-22, -32); ctx.lineTo(-8, -27); ctx.lineTo(-22, -22); ctx.closePath(); ctx.fill();
  ctx.restore();
  renderHpBar(t.x, t.y - (king ? 55 : 49), king ? 52 : 44, t.hp, t.maxHp, color);
  if (king && inactive) drawText('спит', t.x, t.y + 39, 8, 'rgba(255,255,255,.65)', 'center', '700');
  else if (t.attackAnim > 0) { drawCircle(t.x, t.y - 15, 22 + (1 - t.attackAnim) * 12, 'rgba(255,255,255,0)'); }
}

function unitColors(side) { return TEAM[side]; }

function drawKnight(u, t, phase) {
  const color = sideColor(u.side); const dark = TEAM[u.side].dark; const swing = swingAmount(u);
  // Chunky 2.5D knight: boots, shield, pauldrons, helm and crossguarded sword.
  ctx.fillStyle = dark; fillRound(-8, 7, 5, 11 + phase * 2, 2, dark); fillRound(3, 7, 5, 11 - phase * 2, 2, dark);
  fillRound(-9, 15, 7, 4, 1, '#4d4a43'); fillRound(3, 15, 7, 4, 1, '#4d4a43');
  ctx.save(); ctx.translate(-12, 0); drawCircle(0, 0, 9, color); ctx.fillStyle = TEAM[u.side].light; ctx.beginPath(); ctx.moveTo(0,-6); ctx.lineTo(5,0); ctx.lineTo(0,6); ctx.lineTo(-5,0); ctx.closePath(); ctx.fill(); ctx.restore();
  fillRound(-8, -8, 16, 18, 5, '#d8e0e5'); ctx.fillStyle = color; ctx.fillRect(-8, -3, 16, 4); ctx.fillStyle = dark; ctx.fillRect(-2, -7, 4, 15);
  fillRound(-12, -5, 4, 9, 2, '#bcc8ce'); fillRound(8, -5, 4, 9, 2, '#bcc8ce');
  drawCircle(0, -14, 8, '#e5edf0', dark, 1); ctx.fillStyle = dark; ctx.fillRect(-7, -17, 14, 4); drawCircle(0, -13, 2, '#c7d3d8');
  ctx.fillStyle = dark; ctx.fillRect(-6, -14, 12, 2); // visor slit
  // Plume.
  ctx.fillStyle = accentColor(u); ctx.beginPath(); ctx.moveTo(0,-22); ctx.lineTo(5,-29); ctx.lineTo(2,-21); ctx.closePath(); ctx.fill();
  ctx.save(); ctx.translate(10, -3); ctx.rotate(-0.55 + swing * 1.4); drawLine(0, 4, 0, -17, '#eef5f6', 3); ctx.fillStyle = accentColor(u); ctx.fillRect(-4, -20, 8, 4); drawLine(-4,-16,4,-16,accentColor(u),1); ctx.restore();
}
function accentColor(u) { return TEAM[u.side].accent; }

function renderDeployTimer(u) {
  const remaining = clamp(u.deployTimer || 0, 0, DEPLOY_TIME);
  if (remaining <= 0) return;
  const progress = clamp(1 - remaining / DEPLOY_TIME, 0, 1);
  const hpOffset = u.flying ? 9 : 5;
  const x = u.x;
  const y = u.y - u.radius - hpOffset - 13;
  const r = 6;
  ctx.save();
  drawCircle(x, y, r - 1.5, 'rgba(12,24,20,.72)');
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255,255,255,.32)';
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = accentColor(u);
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2); ctx.stroke();
  ctx.restore();
}

function drawArcher(u, _t, phase) {
  const color = sideColor(u.side); const dark = TEAM[u.side].dark; const pull = 1.5 + swingAmount(u) * 3.5;
  // Flowing cloak, leather cap, quiver details and a clearly readable bow.
  ctx.fillStyle = dark; fillRound(-6, 7, 4, 10 + phase, 1, dark); fillRound(2, 7, 4, 10 - phase, 1, dark);
  ctx.save(); ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(-8,-8); ctx.lineTo(-14,13); ctx.lineTo(10,12); ctx.lineTo(8,-5); ctx.closePath(); ctx.fill(); ctx.restore();
  fillRound(-6, -6, 12, 15, 4, color); drawCircle(0, -13, 7, '#f1d4a8', dark, 0.8); ctx.fillStyle = color; ctx.beginPath(); ctx.arc(0,-13,7,Math.PI,Math.PI*2); ctx.fill();
  ctx.fillStyle = dark; ctx.fillRect(-7,-16,14,3); fillRound(7,-8,4,13,1,'#8b5831'); drawLine(9,-7,12,-3,'#f0e6bf',1); drawLine(9,3,12,0,'#f0e6bf',1);
  ctx.strokeStyle = '#8b5831'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(10, -2, 13, -Math.PI / 2, Math.PI / 2); ctx.stroke();
  drawLine(10, -15, 10 + pull, -2, '#e7e2c8', 1); drawLine(10, 11, 10 + pull, -2, '#e7e2c8', 1); drawLine(10 + pull, -2, 3, -2, '#fff1b0', 1.4);
}

function drawMusketeer(u, _t, phase) {
  const color=sideColor(u.side); const dark=TEAM[u.side].dark;
  ctx.fillStyle=dark; fillRound(-5,8,4,10+phase,1,dark); fillRound(3,8,4,10-phase,1,dark);
  fillRound(-7,-7,14,17,4,color); drawCircle(0,-13,7,'#f1d4a8',dark,.8); ctx.fillStyle=dark; ctx.fillRect(-8,-17,16,4); ctx.fillStyle=color; ctx.fillRect(-7,-17,14,2);
  ctx.save(); ctx.translate(8,-1); drawLine(0,12,19,-8,'#4f514e',3); drawCircle(20,-8,2,'#292d2b'); if(u.attackAnim>0){ctx.fillStyle='#ffd36f';ctx.beginPath();ctx.arc(22,-8,4,0,Math.PI*2);ctx.fill();} ctx.restore();
}

function drawBomber(u, _t, phase) {
  const color=sideColor(u.side); const dark=TEAM[u.side].dark;
  ctx.fillStyle=dark; fillRound(-5,8,4,9+phase,1,dark); fillRound(3,8,4,9-phase,1,dark); fillRound(-7,-7,14,16,4,color); drawCircle(0,-13,7,'#f1d4a8',dark,.8);
  ctx.fillStyle='#594b3a'; ctx.beginPath();ctx.arc(0,-19,6,Math.PI,Math.PI*2);ctx.fill(); ctx.fillStyle=color;ctx.fillRect(-6,-19,12,2);
  drawCircle(9,4,5,'#303735','#69716d',1); ctx.fillStyle='#303735';ctx.fillRect(9,-1,3,3); if(u.attackAnim>0) drawCircle(9,4,3,'#fff0a3');
}

function drawWizard(u, _t, phase) {
  const color=sideColor(u.side); const dark=TEAM[u.side].dark; const pulse=1+Math.sin(G.anim*12+u.phase)*.15;
  ctx.fillStyle=dark;fillRound(-5,8,4,9+phase,1,dark);fillRound(3,8,4,9-phase,1,dark); fillRound(-8,-7,16,18,5,'#5d4b86');drawCircle(0,-13,7,'#f1d4a8',dark,.8);
  ctx.fillStyle='#3f335d';ctx.beginPath();ctx.arc(0,-19,8,Math.PI,Math.PI*2);ctx.fill();ctx.beginPath();ctx.moveTo(-11,-18);ctx.lineTo(0,-34);ctx.lineTo(11,-18);ctx.closePath();ctx.fill();ctx.fillStyle=color;ctx.fillRect(-9,-19,18,2);
  ctx.save();ctx.translate(11,1);drawLine(0,13,0,-14,'#8b5831',2);drawCircle(0,-17,4*pulse,'#cf9aff','#f1dcff',1);ctx.restore();
}

function drawWitch(u, _t, phase) {
  const color=sideColor(u.side); const dark=TEAM[u.side].dark; const pulse=1+Math.sin(G.anim*11+u.phase)*.18;
  ctx.fillStyle=dark;fillRound(-5,8,4,9+phase,1,dark);fillRound(3,8,4,9-phase,1,dark);fillRound(-8,-7,16,18,5,'#342747');drawCircle(0,-13,7,'#d9c3a5',dark,.8);
  ctx.fillStyle='#241a33';ctx.beginPath();ctx.arc(0,-19,8,Math.PI,Math.PI*2);ctx.fill();ctx.beginPath();ctx.moveTo(-11,-18);ctx.lineTo(0,-32);ctx.lineTo(11,-18);ctx.closePath();ctx.fill();ctx.fillStyle=color;ctx.fillRect(-9,-19,18,2);
  ctx.save();ctx.translate(11,1);drawLine(0,12,0,-14,'#5b426f',2);drawCircle(0,-17,4*pulse,'#a96aff','#e5c8ff',1);ctx.restore();
}

function drawGiant(u, _t, phase) {
  const color = sideColor(u.side); const dark = TEAM[u.side].dark;
  // Larger silhouette with plated armor, shoulder guards, horns and fists.
  ctx.fillStyle = dark; fillRound(-15, 12, 9, 17 + phase * 2, 3, dark); fillRound(6, 12, 9, 17 - phase * 2, 3, dark);
  fillRound(-18, -9, 36, 30, 9, '#a9aaa5'); 
  fillRound(-16, -4, 32, 23, 6, '#d3d5cf'); ctx.fillStyle = color; fillRound(-12, 2, 24, 7, 2, color); ctx.fillStyle = dark; ctx.fillRect(-7, -1, 14, 4);
  drawCircle(0, -17, 16, '#bfc1bb', '#7d817c', 1); ctx.fillStyle = dark; drawCircle(-5,-17,2,dark); drawCircle(5,-17,2,dark); ctx.fillStyle = '#fff'; ctx.fillRect(-3, -11, 6, 2);
  ctx.fillStyle = '#d9d9cf'; ctx.beginPath(); ctx.moveTo(-12,-28); ctx.lineTo(-8,-38); ctx.lineTo(-4,-29); ctx.fill(); ctx.beginPath(); ctx.moveTo(12,-28); ctx.lineTo(8,-38); ctx.lineTo(4,-29); ctx.fill();
  fillRound(-23, -7, 7, 14, 3, '#8f938e'); fillRound(16, -7, 7, 14, 3, '#8f938e');
  // Arm.
  ctx.strokeStyle = '#a9aaa5'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(14, -3); ctx.lineTo(27 + swingAmount(u) * 5, 8); ctx.stroke(); drawCircle(28 + swingAmount(u) * 5, 9, 7, '#bfc1bb');
}

function drawPekka(u, _t, phase) {
  const color = sideColor(u.side); const dark = TEAM[u.side].dark;
  // P.E.K.K.A.: heavy black armor, horned helmet, visor, shoulder plates.
  ctx.fillStyle='#202832'; fillRound(-14, 10, 10, 18 + phase, 3, '#202832'); fillRound(4, 10, 10, 18 - phase, 3, '#202832');
  fillRound(-18, -13, 36, 31, 8, '#303943'); fillRound(-14, -8, 28, 23, 5, '#3c4854');
  ctx.fillStyle=color; ctx.fillRect(-12, -4, 24, 4); ctx.fillStyle='#697783'; ctx.fillRect(-10, 4, 20, 3);
  fillRound(-25, -9, 9, 18, 4, '#252d36'); fillRound(16, -9, 9, 18, 4, '#252d36');
  fillRound(-12, -30, 24, 18, 5, '#242c35'); ctx.fillStyle='#4f6374'; ctx.fillRect(-9, -24, 18, 6); ctx.fillStyle='#70d7ff'; ctx.fillRect(-7, -23, 14, 3); ctx.fillRect(-7, -19, 14, 1);
  ctx.fillStyle='#e5e8e8';
  ctx.beginPath(); ctx.moveTo(-9,-29); ctx.lineTo(-18,-41); ctx.lineTo(-7,-34); ctx.lineTo(-5,-31); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(9,-29); ctx.lineTo(18,-41); ctx.lineTo(7,-34); ctx.lineTo(5,-31); ctx.closePath(); ctx.fill();
  ctx.save(); ctx.translate(24, 3); ctx.rotate(-0.18 - swingAmount(u) * 0.32); drawLine(0, 18, 0, -30, '#d8dde0', 4); ctx.fillStyle='#e6e8e6'; ctx.fillRect(-8,-32,15,10); ctx.restore();
  void dark;
}

function drawValkyrie(u, _t, phase) {
  const color = sideColor(u.side); const dark = TEAM[u.side].dark; const swing = swingAmount(u);
  ctx.fillStyle=dark; fillRound(-7, 8, 4, 10 + phase, 1, dark); fillRound(3, 8, 4, 10 - phase, 1, dark);
  fillRound(-8, -8, 16, 19, 5, '#d9d6c9'); ctx.fillStyle=color; ctx.fillRect(-7, -4, 14, 4); fillRound(-10, -7, 4, 12, 2, '#c3c1b4'); fillRound(6, -7, 4, 12, 2, '#c3c1b4');
  // Signature orange hair + braids.
  ctx.fillStyle='#d97b2d'; drawCircle(0, -14, 8, '#d97b2d', dark, 0.8); 
  ctx.beginPath(); ctx.moveTo(-8,-15); ctx.quadraticCurveTo(-14,-5,-7,4); ctx.lineTo(-4,1); ctx.quadraticCurveTo(-8,-5,-4,-12); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(8,-15); ctx.quadraticCurveTo(14,-5,7,4); ctx.lineTo(4,1); ctx.quadraticCurveTo(8,-5,4,-12); ctx.closePath(); ctx.fill();
  ctx.fillStyle='#f1a94b'; ctx.fillRect(-3,-21,6,2);
  // Battle axe, with a winged/double-bitted head.
  ctx.save(); ctx.translate(12, -4); ctx.rotate(-0.28 + swing * 0.85); drawLine(0, 15, 0, -18, '#ece4cf', 3); ctx.fillStyle='#dfe4e4'; ctx.beginPath(); ctx.moveTo(-1,-18); ctx.lineTo(-10,-14); ctx.lineTo(-8,-8); ctx.lineTo(0,-10); ctx.lineTo(8,-8); ctx.lineTo(10,-14); ctx.lineTo(1,-18); ctx.closePath(); ctx.fill(); ctx.restore();
}

function drawGoblin(u, _t, phase) {
  const color = sideColor(u.side); const dark = TEAM[u.side].dark; const swing = swingAmount(u);
  ctx.fillStyle=dark; fillRound(-5, 8, 4, 9 + phase, 1, dark); fillRound(2, 8, 4, 9 - phase, 1, dark);
  // Green skin, pointed ears, ragged cloak, dagger.
  ctx.fillStyle='#5fae43'; 
  ctx.beginPath(); ctx.moveTo(-5,-14); ctx.lineTo(-15,-20); ctx.lineTo(-7,-9); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(5,-14); ctx.lineTo(15,-20); ctx.lineTo(7,-9); ctx.closePath(); ctx.fill();
  drawCircle(0, -12, 8, '#68b348', dark, 1); drawCircle(-3, -13, 1.4, '#172516'); drawCircle(3, -13, 1.4, '#172516'); ctx.fillStyle='#172516'; ctx.fillRect(-2,-8,4,1);
  ctx.save(); ctx.fillStyle='#5a4630'; ctx.beginPath(); ctx.moveTo(-7,-7); ctx.lineTo(-11,12); ctx.lineTo(9,12); ctx.lineTo(7,-4); ctx.closePath(); ctx.fill(); ctx.restore();
  ctx.fillStyle=color; ctx.fillRect(-6, -5, 12, 4); // team sash
  ctx.save(); ctx.translate(9, -1); ctx.rotate(-0.2 + swing * 0.8); drawLine(0, 8, 0, -11, '#e5e5d7', 1.6); ctx.fillStyle='#f0efdf'; ctx.beginPath(); ctx.moveTo(0,-12); ctx.lineTo(3,-9); ctx.lineTo(0,-6); ctx.lineTo(-3,-9); ctx.closePath(); ctx.fill(); ctx.restore();
}

function drawPrince(u, _t, phase) {
  const color = sideColor(u.side); const dark = TEAM[u.side].dark; const strike = swingAmount(u);
  // Horse + rider + spear; independent leg phases provide simple gait animation.
  ctx.fillStyle='#8b5a35'; fillRound(-22, 3, 27, 14, 6, '#8b5a35'); fillRound(4, 1, 14, 13, 4, '#8b5a35'); fillRound(12, 5, 5, 5, 1, '#8b5a35');
  ctx.fillStyle='#4a3023'; ctx.beginPath(); ctx.moveTo(5,-4); ctx.lineTo(3,-12); ctx.lineTo(8,-9); ctx.lineTo(11,-13); ctx.lineTo(12,-3); ctx.closePath(); ctx.fill(); drawLine(-21,4,-29,13,'#4a3023',2); drawLine(-18,3,-24,12,'#4a3023',1);
  const legs = [[-18,14],[-7,14],[4,14],[13,14]];
  for (let i=0;i<legs.length;i++) { const p = phase * (i % 2 ? -1 : 1); fillRound(legs[i][0], legs[i][1] + Math.abs(p), 3, 7 - Math.abs(p), 1, '#4a3023'); }
  fillRound(-6, -14, 12, 19, 4, color); drawCircle(0, -18, 6, '#f1d4a8', dark, 0.7); drawCircle(0, -19, 7, '#d8e0e5', dark, 1); ctx.fillStyle=dark; ctx.fillRect(-5,-23,10,4); ctx.fillStyle=accentColor(u); ctx.fillRect(-4,-27,8,3);
  ctx.save(); ctx.translate(7, -5); ctx.rotate(-0.20 - strike * 0.22); drawLine(0, 24, 0, -30, '#e8e0cf', 2.4); ctx.fillStyle='#d9d9cf'; ctx.beginPath(); ctx.moveTo(0,-32); ctx.lineTo(4,-26); ctx.lineTo(0,-24); ctx.lineTo(-4,-26); ctx.closePath(); ctx.fill(); ctx.restore();
}

function drawBall(u, _t, _phase) {
  drawCircle(0, 0, 24, '#9b9a91', '#62655f', 2); drawCircle(-7, -7, 5, '#c3c1b7'); drawLine(-14,-12,14,12,'#77776f',1.5); drawLine(-14,12,14,-12,'#77776f',1.5); ctx.fillStyle=sideColor(u.side); ctx.fillRect(-12,3,24,4);
}

function drawHogRider(u, _t, phase) {
  // Fast boar rider variant keeps a readable animal + spear silhouette.
  ctx.fillStyle='#9b6847'; fillRound(-22,3,30,14,7,'#9b6847'); fillRound(6,1,12,12,4,'#9b6847'); ctx.fillStyle='#efc5a8'; drawCircle(13,5,3,'#efc5a8');
  ctx.fillStyle='#4a3023'; fillRound(-17,14,3,7+phase,1,'#4a3023'); fillRound(4,14,3,7-phase,1,'#4a3023'); fillRound(11,14,3,7+phase,1,'#4a3023');
  fillRound(-6,-12,12,17,4,sideColor(u.side)); drawCircle(0,-15,6,'#f1d4a8'); ctx.save();ctx.translate(8,-4);drawLine(0,18,0,-25,'#e8e0cf',2);ctx.restore();
}

function drawSkeleton(u, _t, phase) {
  const dark = '#e4e4cf'; const color = sideColor(u.side);
  ctx.fillStyle = '#4e554b'; fillRound(-5, 7, 4, 9 + phase, 1, '#4e554b'); fillRound(1, 7, 4, 9 - phase, 1, '#4e554b');
  drawLine(-4, -3, 4, -3, dark, 3); drawLine(-4, 1, 4, 1, dark, 2); drawLine(-4, 5, 4, 5, dark, 2); drawCircle(0, -12, 7, dark, '#8a8c7c', .7); ctx.fillStyle = '#202723'; drawCircle(-2.5,-12,1.3,'#202723'); drawCircle(2.5,-12,1.3,'#202723'); ctx.fillRect(-2,-8,4,1);
  ctx.save(); ctx.translate(8, -1); ctx.rotate(-0.15 - swingAmount(u) * 0.35); drawLine(0,4,0,-13,'#f0e6bf',1.5); ctx.restore();
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(0, -12, 7, Math.PI, Math.PI*2); ctx.fill(); ctx.fillRect(-7, -12, 14, 1);
}

function drawMinion(u, _t, _phase) {
  const color = sideColor(u.side); const dark = TEAM[u.side].dark; const flap = Math.sin(G.anim * 15 + u.phase) * 5;
  ctx.fillStyle = 'rgba(0,0,0,.15)'; drawCircle(0, 14, 8, 'rgba(0,0,0,.15)');
  ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(-4,-3); ctx.lineTo(-20,-11 + flap); ctx.lineTo(-15,4 + flap); ctx.lineTo(-4,3); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.moveTo(4,-3); ctx.lineTo(20,-11-flap); ctx.lineTo(15,4-flap); ctx.lineTo(4,3); ctx.closePath(); ctx.fill();
  drawCircle(0, 0, 9, color, dark, 1); ctx.fillStyle = '#fff2a8'; drawCircle(-3,-1,1.5,'#fff2a8'); drawCircle(3,-1,1.5,'#fff2a8'); ctx.fillStyle=dark; ctx.beginPath(); ctx.moveTo(-4,-7); ctx.lineTo(0,-11); ctx.lineTo(4,-7); ctx.fill();
  drawLine(-5, 7, -8, 12, dark, 1); drawLine(5, 7, 8, 12, dark, 1);
}

function drawBabyDragon(u, _t, _phase) {
  const color = sideColor(u.side); const dark = TEAM[u.side].dark; const flap = Math.sin(G.anim * 15 + u.phase) * 7;
  // Separate dragon silhouette, flapping membrane wings, horns and tail.
  ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(-3,-3); ctx.lineTo(-24,-14 + flap); ctx.lineTo(-22,8 + flap); ctx.lineTo(-5,4); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.moveTo(3,-3); ctx.lineTo(24,-14-flap); ctx.lineTo(22,8-flap); ctx.lineTo(5,4); ctx.closePath(); ctx.fill();
  ctx.strokeStyle=dark; ctx.lineWidth=1; drawLine(-21,-4+flap,-12,1,dark,1); drawLine(21,-4-flap,12,1,dark,1);
  drawCircle(0, 1, 11, color, dark, 1); drawCircle(0, -8, 7, color, dark, 1); ctx.fillStyle='#fff2a8'; drawCircle(-3,-8,1.5,'#fff2a8'); drawCircle(3,-8,1.5,'#fff2a8');
  ctx.fillStyle=dark; ctx.beginPath(); ctx.moveTo(-4,-14); ctx.lineTo(-2,-20); ctx.lineTo(0,-14); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.moveTo(4,-14); ctx.lineTo(2,-20); ctx.lineTo(0,-14); ctx.closePath(); ctx.fill();
  ctx.strokeStyle=dark; ctx.lineWidth=3; ctx.beginPath(); ctx.moveTo(-9,5); ctx.quadraticCurveTo(-22,9,-20,16); ctx.stroke(); ctx.fillStyle='#ff7a45'; ctx.beginPath(); ctx.arc(12,-8,3,0,Math.PI*2); ctx.fill();
}

function drawCannonBuilding(u, _t, _phase) {
  const color = sideColor(u.side); const dark = TEAM[u.side].dark;
  ctx.fillStyle = 'rgba(0,0,0,.2)'; drawCircle(0, 15, 18, 'rgba(0,0,0,.2)');
  ctx.fillStyle = '#4f554e'; drawCircle(-15, 13, 6, '#4f554e'); drawCircle(15, 13, 6, '#4f554e'); ctx.fillStyle='#333a35'; drawCircle(-15,13,2.5,'#333a35'); drawCircle(15,13,2.5,'#333a35');
  fillRound(-18, -5, 36, 20, 5, '#7a6650'); ctx.fillStyle=color; ctx.fillRect(-18,-5,36,4);
  drawCircle(0, -8, 13, '#d7c8a7', '#796b55',1); ctx.save(); ctx.rotate(u.aim + Math.PI/2); fillRound(-4, -27, 8, 24, 3, '#46514c'); drawCircle(0,-27,4,'#2d3834'); ctx.restore();
}

function drawSimpleBuilding(u) {
  const color = sideColor(u.side); const dark = TEAM[u.side].dark; const type = u.type || '';
  ctx.fillStyle='rgba(0,0,0,.22)'; drawCircle(0,14,18,'rgba(0,0,0,.22)');
  fillRound(-18,-8,36,28,5,'#7a6650'); ctx.fillStyle=color; ctx.fillRect(-18,-8,36,4);
  fillRound(-13,-20,26,15,5,'#d7c8a7'); ctx.strokeStyle='#796b55';ctx.lineWidth=1;ctx.stroke();
  const symbol = type === 'graveyard' ? '☠' : type === 'goblin_hut' ? 'G' : type === 'inferno_tower' ? '🔥' : type === 'tesla' ? 'ϟ' : type === 'cannon' ? '●' : '▣';
  drawText(symbol,0,-4,15,type === 'inferno_tower' ? '#ff4b28' : dark,'center','900');
  if (type === 'inferno_tower') drawText(Math.round(currentInfernoDamage(u)),0,18,7,'#ffb3a8','center','900');
}

function shortenText(text, max) { const s = String(text || ''); return s.length > max ? s.slice(0, max - 1) + '…' : s; }
const UNIT_LABELS = {
  knight:'Рыцарь', archer:'Лучница', valkyrie:'Валькирия', goblin:'Гоблин', skeleton:'Скелет', minion:'Миньон',
  prince:'Принц', dark_prince:'Тёмный принц', golem:'Гигант', pekka:'П.Е.К.К.А.', baby_dragon:'Дракончик',
  musketeer:'Мушкетер', bomber:'Бомбер', wizard:'Колдун', witch:'Ведьма', hog_rider:'Наездник', ball:'Шар',
  cannon:'Пушка', graveyard:'Надгробие', goblin_hut:'Хижина', inferno_tower:'Адская башня', tesla:'Тесла'
};
const UNIT_GLYPHS = {
  knight:'⚔', archer:'🏹', valkyrie:'🪓', goblin:'🗡', skeleton:'☠', minion:'🦇', prince:'🐎', dark_prince:'🐎',
  golem:'👊', pekka:'⬢', baby_dragon:'🐲', musketeer:'🔫', bomber:'💣', wizard:'✦', witch:'✧', hog_rider:'🐗', ball:'●',
  cannon:'💥', graveyard:'☠', goblin_hut:'⌂', inferno_tower:'🔥', tesla:'ϟ'
};
function unitLabel(u) { return UNIT_LABELS[u.type] || (CARDS[u.cardId] && CARDS[u.cardId].name) || u.type || 'Юнит'; }
function unitGlyph(u) { return UNIT_GLYPHS[u.type] || '◆'; }

function renderUnitBadge(u, hpX, hpY, hpW) {
  const x = hpX + hpW + 5; const y = hpY + 2; const color = sideColor(u.side);
  ctx.save(); ctx.globalAlpha = 0.96;
  fillRound(x - 3, y - 5, 4 + Math.min(55, shortenText(unitLabel(u), 9).length * 3.5), 10, 3, 'rgba(12,24,20,.78)');
  drawText(unitGlyph(u), x + 1, y, 6.5, accentColor(u), 'center', '900');
  drawText(shortenText(unitLabel(u), 9), x + 5, y, 5.8, color === '#d64b45' ? '#ffd3cf' : '#d5f2df', 'left', '800');
  ctx.restore();
}

function attackDuration(u) { return Math.min(0.28, (u.hitSpeed || 1) * 0.35); }
function attackProgress(u) { const d = attackDuration(u); return u.attackAnim > 0 ? clamp(1 - u.attackAnim / d, 0, 1) : 0; }
function swingAmount(u) { return u.attackAnim > 0 ? Math.sin(attackProgress(u) * Math.PI) : 0; }

function renderUnit(u) {
  if (!alive(u)) return;
  const kind = u.type;
  /* Smooth walk cycle + idle breathing; weapon swing uses attackProgress. */
  const stride = u.walkPhase * 2;
  const phase = u.moving ? Math.sin(stride) : Math.sin(G.anim * 3.2 + (u.phase || 0)) * 0.16;
  const phaseB = u.moving ? Math.sin(stride + Math.PI) : -phase;
  const bob = u.flying ? Math.sin(G.anim * 6 + u.phase) * 3 : (u.moving ? -Math.abs(Math.sin(stride)) * 1.2 : Math.sin(G.anim * 2.6 + (u.phase || 0)) * 0.35);
  void phaseB;
  const scale = u.spawnAnim > 0 ? 0.72 + (1 - u.spawnAnim / 0.32) * 0.28 : 1;
  /* Volumetric ground shadow; flying units keep a detached soft shadow. */
  const shadowRadiusX = u.radius * (u.flying ? (0.48 + Math.max(0, bob) * 0.02) : 0.95);
  const shadowRadiusY = u.radius * (u.flying ? 0.25 : 0.36);
  const shadowY = u.y + u.radius * .66;
  const shadowX = u.x;
  /* Evolution + Heroism auras (no shadowBlur; cheap pre-drawn shapes). */
  if (u.evolution || u.heroic) {
    const auraColor = u.evolution ? 'rgba(213,163,255,.38)' : 'rgba(255,214,110,.32)'; const auraStroke = u.evolution ? '#c99aff' : '#ffd66e';
    ctx.save(); ctx.globalAlpha = .55 + .25 * Math.sin(G.anim * 5 + (u.phase || 0)); ctx.fillStyle = auraColor; ctx.strokeStyle = auraStroke; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.ellipse(u.x, shadowY, (u.radius || 12) * 1.35, (u.radius || 12) * .55, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.restore();
    if (u.evolution) { for (let i=0;i<4;i++){ const a=G.anim*3 + i*Math.PI/2; drawCircle(u.x + Math.cos(a)*(u.radius+5), u.y + Math.sin(a)*(u.radius*.5+4), 1.5, '#f0d2ff'); } }
    if (u.heroic) { drawText('👑', u.x, u.y - (u.radius || 12) - 18 - bob, 12, '#ffd66e', 'center', '900'); }
  }
  /* Cheap ellipse shadow; no per-unit radial gradients / shadowBlur. */
  ctx.save(); ctx.fillStyle = u.flying ? 'rgba(15,35,23,.24)' : 'rgba(15,35,23,.30)';
  ctx.beginPath(); ctx.ellipse(shadowX, shadowY, shadowRadiusX, shadowRadiusY, 0, 0, Math.PI*2); ctx.fill(); ctx.restore();
  ctx.save(); ctx.translate(u.x, u.y - bob); /* hit flash drawn cheaply; no ctx.filter */
  if (u.kind === 'building') {
    ctx.scale(scale, scale);
    if (kind === 'cannon') drawCannonBuilding(u, G.anim, phase); else drawSimpleBuilding(u);
  } else {
    ctx.scale(scale * u.facing, scale);
    if (kind === 'knight') drawKnight(u, G.anim, phase);
    else if (kind === 'archer') drawArcher(u, G.anim, phase);
    else if (kind === 'musketeer') drawMusketeer(u, G.anim, phase);
    else if (kind === 'bomber') drawBomber(u, G.anim, phase);
    else if (kind === 'wizard') drawWizard(u, G.anim, phase);
    else if (kind === 'witch') drawWitch(u, G.anim, phase);
    else if (kind === 'valkyrie') drawValkyrie(u, G.anim, phase);
    else if (kind === 'goblin') drawGoblin(u, G.anim, phase);
    else if (kind === 'golem') drawGiant(u, G.anim, phase);
    else if (kind === 'pekka') drawPekka(u, G.anim, phase);
    else if (kind === 'prince' || kind === 'dark_prince') drawPrince(u, G.anim, phase);
    else if (kind === 'hog_rider') drawHogRider(u, G.anim, phase);
    else if (kind === 'ball') drawBall(u, G.anim, phase);
    else if (kind === 'skeleton') drawSkeleton(u, G.anim, phase);
    else if (kind === 'minion') drawMinion(u, G.anim, phase);
    else if (kind === 'baby_dragon') drawBabyDragon(u, G.anim, phase);
    else drawKnight(u, G.anim, phase);
  }
  ctx.restore();
  if ((u.freezeTimer || 0) > 0) {
    ctx.save(); ctx.globalAlpha=.5;
    ctx.fillStyle='rgba(143,216,255,.22)'; ctx.strokeStyle='#d8f4ff'; ctx.lineWidth=1;
    ctx.beginPath(); ctx.ellipse(u.x,u.y,u.radius+5,(u.radius+5)*.5,0,0,Math.PI*2); ctx.fill(); ctx.stroke();
    /* Frost shards around the frozen unit. */
    for (let i=0;i<6;i++){ const a=i*Math.PI/3 + G.anim*.2; const rx=u.x+Math.cos(a)*(u.radius+4); const ry=u.y+Math.sin(a)*(u.radius*.5+3); drawLine(rx,ry-3,rx,ry+3,'#eafaff',1); }
    ctx.restore();
  }
  const hpW = Math.max(22, u.radius * 2.2); const hpY = u.y - u.radius - (u.flying ? 9 : 5);
  renderHpBar(u.x, hpY, hpW, u.hp, u.maxHp, sideColor(u.side));
  renderUnitBadge(u, u.x - hpW / 2, hpY, hpW);
  renderDeployTimer(u);
}

function renderProjectile(p) {
  ctx.save(); ctx.translate(p.x, p.y);
  if (p.type === 'arrow') {
    ctx.rotate(p.angle || 0);
    // Feathered arrow with trailing streak + shaft + head.
    ctx.save(); ctx.globalAlpha=.25; drawLine(-18,0,-8,0,'#fff0bd',1); ctx.restore();
    drawLine(-9, 0, 7, 0, '#f4e3b2', 1.8);
    ctx.fillStyle='#fff4cf'; ctx.beginPath(); ctx.moveTo(9,0); ctx.lineTo(3,-3.4); ctx.lineTo(3,3.4); ctx.closePath(); ctx.fill();
    ctx.fillStyle='#d65a45'; ctx.beginPath(); ctx.moveTo(-9,0); ctx.lineTo(-12,-3); ctx.lineTo(-7.5,0); ctx.lineTo(-12,3); ctx.closePath(); ctx.fill();
    ctx.strokeStyle='#d65a45'; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(-9,0); ctx.lineTo(-13,-3); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-9,0); ctx.lineTo(-13,3); ctx.stroke();
  } else if (p.type === 'magic') {
    const t = p.t || 0; const pulse = 1 + Math.sin(t * 20) * .2;
    // Magic orb with swirling halo + trailing sparks.
    ctx.save(); ctx.globalCompositeOperation='lighter';
    ctx.fillStyle='rgba(154,94,224,.30)'; ctx.beginPath(); ctx.arc(0,0,9*pulse,0,Math.PI*2); ctx.fill();
    ctx.restore();
    const orb = ctx.createRadialGradient(-1.5,-1.5,0,0,0,5.5*pulse); orb.addColorStop(0,'#ffffff'); orb.addColorStop(.4,'#e8d2ff'); orb.addColorStop(1,'#9a5ee0');
    ctx.fillStyle=orb; ctx.beginPath(); ctx.arc(0,0,5*pulse,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle='rgba(241,220,255,.7)'; ctx.lineWidth=.8; ctx.beginPath(); ctx.arc(0,0,7*pulse, t*4, t*4 + 2.4); ctx.stroke();
    ctx.fillStyle='#f1dcff'; ctx.beginPath(); ctx.arc(3 + Math.sin(t*15), -1 + Math.cos(t*13),1.1,0,Math.PI*2); ctx.fill();
  } else if (p.type === 'rock') {
    ctx.rotate((p.t || 0) * 9);
    const rock = ctx.createRadialGradient(-2,-2,0,0,0,6); rock.addColorStop(0,'#c3c1b7'); rock.addColorStop(1,'#62655f');
    ctx.fillStyle=rock; ctx.beginPath(); ctx.arc(0,0,6,0,Math.PI*2); ctx.fill(); ctx.strokeStyle='#4b4d47'; ctx.lineWidth=1; ctx.stroke();
    ctx.fillStyle='rgba(255,255,255,.30)'; drawCircle(-2,-2,1.5,'rgba(255,255,255,.3)');
  } else if (p.type === 'cannon') {
    ctx.rotate(p.angle || 0);
    const ball = ctx.createRadialGradient(-1.5,-1.5,0,0,0,5); ball.addColorStop(0,'#757f78'); ball.addColorStop(1,'#242b28');
    ctx.fillStyle=ball; ctx.beginPath(); ctx.arc(0,0,5,0,Math.PI*2); ctx.fill(); ctx.strokeStyle='#3d4540'; ctx.lineWidth=1; ctx.stroke();
    ctx.save(); ctx.globalAlpha=.3; drawLine(-8,0,-4,0,'#3d4540',2); ctx.restore();
  }
  else if (p.type === 'fireball') {
    /* Fireball: layered flame core, orange body, white-hot heart, ember halo,
       flickering licks + smoke trail. Flame stays upright. */
    const t = p.t || 0;
    const flick = 1 + Math.sin(t * 30) * .12 + Math.sin(t * 47 + 1.3) * .06;
    // Outer heat glow.
    ctx.save(); ctx.globalCompositeOperation='lighter';
    ctx.fillStyle='rgba(255,74,24,.32)'; ctx.beginPath(); ctx.arc(0,0,15*flick,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='rgba(255,122,47,.45)'; ctx.beginPath(); ctx.arc(0,0,10*flick,0,Math.PI*2); ctx.fill();
    ctx.restore();
    // Flame licks around the body.
    for (let i=0;i<7;i++){ const a=i*Math.PI/3.5 + t*8; const r=8*flick; const fx=Math.cos(a)*r*.45; const fy=Math.sin(a)*r*.45; ctx.fillStyle= i%2 ? '#ff9a3c' : '#ffd34e'; ctx.beginPath(); ctx.arc(fx,fy,2.2,0,Math.PI*2); ctx.fill(); }
    const core = ctx.createRadialGradient(-2,-2,0,0,0,9*flick); core.addColorStop(0,'#fff6cf'); core.addColorStop(.35,'#ffd34e'); core.addColorStop(.75,'#ff7a2f'); core.addColorStop(1,'#ff4b28');
    ctx.fillStyle=core; ctx.beginPath(); ctx.arc(0,0,8.5*flick,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#fff6cf'; ctx.beginPath(); ctx.arc(0,-1,3.4,0,Math.PI*2); ctx.fill();
  }
  ctx.restore();
}

function seededNoise(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }

function drawLightningBolt(x1, y1, x2, y2, color, width, seed = 0, branch = true) {
  const segments = 11;
  const pts = [{ x: x1, y: y1 }];
  for (let i = 1; i < segments; i++) {
    const k = i / segments;
    const jag = (seededNoise(seed + i * 3.7) - .5) * 26 * (1 - Math.abs(k - .5));
    const jagY = (seededNoise(seed + i * 5.1 + 9) - .5) * 10;
    pts.push({ x: lerp(x1, x2, k) + jag, y: lerp(y1, y2, k) + jagY });
  }
  pts.push({ x: x2, y: y2 });
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.shadowColor = color; ctx.shadowBlur = 0;
  ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (const pt of pts.slice(1)) ctx.lineTo(pt.x, pt.y); ctx.stroke();
  // Bright inner core.
  ctx.shadowBlur = 0; ctx.strokeStyle = '#fffbe6'; ctx.lineWidth = Math.max(.5, width * .42);
  ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (const pt of pts.slice(1)) ctx.lineTo(pt.x, pt.y); ctx.stroke();
  // Side branches.
  if (branch) {
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(.6, width * .5); ctx.shadowBlur = 0;
    for (let i = 3; i < segments - 2; i += 3) {
      const pt = pts[i]; const len = 10 + seededNoise(seed + i) * 14; const dir = seededNoise(seed + i + 40) > .5 ? 1 : -1;
      ctx.beginPath(); ctx.moveTo(pt.x, pt.y); ctx.lineTo(pt.x + dir * len, pt.y + len * .55); ctx.stroke();
    }
  }
  ctx.restore();
}

function renderEffects() {
  for (const e of G.effects) {
    const progress = clamp(e.t / e.duration, 0, 1); const alpha = 1 - progress;
    if (e.type === 'slash') {
      /* Crescent slash + sparkle shards. */
      ctx.save(); ctx.translate(e.x,e.y); ctx.rotate(e.angle || 0); ctx.globalAlpha=alpha; ctx.strokeStyle=e.color || '#fff'; ctx.lineWidth=3.4; ctx.lineCap='round'; ctx.shadowColor=e.color || '#fff'; ctx.shadowBlur=0;
      ctx.beginPath(); ctx.arc(0,0,18,-0.62,0.62); ctx.stroke(); ctx.shadowBlur=0;
      ctx.strokeStyle='#fff7d6'; ctx.lineWidth=1.4; ctx.beginPath(); ctx.arc(0,0,22,-0.42,0.42); ctx.stroke();
      for (let i=0;i<4;i++){ const a=(i/4)*Math.PI-.5 + progress*.4; const r=20+progress*8; ctx.fillStyle='#fff'; ctx.beginPath(); ctx.arc(Math.cos(a)*r,Math.sin(a)*r,1.1,0,Math.PI*2); ctx.fill(); }
      ctx.restore();
    } else if (e.type === 'hit') {
      /* Starburst hit. */
      ctx.save(); ctx.globalAlpha=alpha; ctx.strokeStyle=e.color || '#fff'; ctx.lineWidth=1.6; ctx.shadowColor=e.color || '#fff'; ctx.shadowBlur=0;
      const r=4+progress*9; ctx.beginPath(); ctx.arc(e.x,e.y,r,0,Math.PI*2); ctx.stroke();
      for (let i=0;i<6;i++){ const a=i*Math.PI/3 + progress; ctx.beginPath(); ctx.moveTo(e.x+Math.cos(a)*(r-2),e.y+Math.sin(a)*(r-2)); ctx.lineTo(e.x+Math.cos(a)*(r+3),e.y+Math.sin(a)*(r+3)); ctx.stroke(); }
      ctx.restore();
    } else if (e.type === 'explosion' || e.type === 'fireballImpact') {
      /* Layered explosion: flash + shockwave + fire core + smoke + embers. */
      const radius = e.radius || 50; const fireball = e.type === 'fireballImpact';
      ctx.save();
      // Flash core.
      if (progress < .25) { ctx.globalAlpha = (1 - progress/.25) * .9; ctx.fillStyle = '#fff8d8'; ctx.beginPath(); ctx.arc(e.x,e.y,radius*.35,0,Math.PI*2); ctx.fill(); }
      // Shockwave ring.
      ctx.globalAlpha = alpha * .85; ctx.strokeStyle = '#ffd34e'; ctx.lineWidth = 3 * alpha + 1; ctx.shadowColor='#ff9c3c'; ctx.shadowBlur=0;
      ctx.beginPath(); ctx.arc(e.x,e.y,radius*(.18+progress*1.05),0,Math.PI*2); ctx.stroke(); ctx.shadowBlur=0;
      ctx.globalAlpha = alpha * .55; ctx.strokeStyle='rgba(255,255,255,.7)'; ctx.lineWidth=1.4; ctx.beginPath(); ctx.arc(e.x,e.y,radius*(.12+progress*1.15),0,Math.PI*2); ctx.stroke();
      // Fire core.
      if (progress < .75) { ctx.globalAlpha = (1 - progress/.75) * .55; ctx.fillStyle = '#ff6c32'; ctx.beginPath(); ctx.arc(e.x,e.y,radius*(.3 + progress*.35),0,Math.PI*2); ctx.fill(); ctx.fillStyle='#ffb34d'; ctx.beginPath(); ctx.arc(e.x,e.y,radius*(.18 + progress*.25),0,Math.PI*2); ctx.fill(); }
      // Smoke puffs.
      ctx.globalAlpha = alpha * .28; ctx.fillStyle = '#4a4a4a';
      for (let i=0;i<5;i++){ const a=i*Math.PI*2/5 + progress*1.2; const r=radius*.25 + progress*radius*.5; ctx.beginPath(); ctx.arc(e.x+Math.cos(a)*r*.4, e.y+Math.sin(a)*r*.4 - progress*10, radius*.12*(1-progress*.4),0,Math.PI*2); ctx.fill(); }
      // Ember sparks.
      ctx.globalAlpha = alpha; ctx.fillStyle='#ffd34e';
      for (let i=0;i<10;i++){ const a=i*Math.PI*2/10 + seededNoise(i+ e.x)*.5; const r=radius*(.3+progress*.8); ctx.beginPath(); ctx.arc(e.x+Math.cos(a)*r, e.y+Math.sin(a)*r - progress*8, 1.3*(1-progress),0,Math.PI*2); ctx.fill(); }
      ctx.restore();
      void fireball;
    } else if (e.type === 'lightning') {
      /* Lightning strike: sky bolt + impact flash + ground shock. */
      const progressL = progress; const alphaL = 1 - progressL;
      const skyY = e.y - 300; const seed = (e.x * 3.1 + e.y * 1.7);
      ctx.save(); ctx.globalAlpha = alphaL;
      // Sky flash.
      if (progressL < .35) { ctx.fillStyle = 'rgba(255,255,210,' + ((1 - progressL/.35) * .35) + ')'; ctx.fillRect(e.x - 60, skyY, 120, e.y - skyY); }
      drawLightningBolt(e.x + (seededNoise(seed) - .5) * 24, skyY, e.x, e.y, '#ffef75', 3.4, seed, true);
      // Secondary thinner forks.
      if (progressL < .6) drawLightningBolt(e.x + (seededNoise(seed + 4) - .5) * 30, skyY + 60, e.x + (seededNoise(seed + 8) - .5) * 10, e.y - 4, '#fff3a8', 1.6, seed + 4, false);
      // Impact flash + ground shockwave.
      ctx.globalAlpha = alphaL * .8; ctx.fillStyle='#fff8d0'; ctx.beginPath(); ctx.arc(e.x,e.y,10*(1-progressL)+4,0,Math.PI*2); ctx.fill();
      ctx.globalAlpha = alphaL * .7; ctx.strokeStyle='#ffef75'; ctx.lineWidth=2; ctx.shadowColor='#ffef75'; ctx.shadowBlur=0; ctx.beginPath(); ctx.arc(e.x,e.y,22*progressL + 4,0,Math.PI*2); ctx.stroke();
      ctx.restore();
    } else if (e.type === 'freeze') {
      /* Frost shockwave + ice shards + mist. */
      const radius = e.radius || 110;
      ctx.save();
      ctx.globalAlpha = alpha * .9; ctx.strokeStyle='#8fd8ff'; ctx.lineWidth=3; ctx.shadowColor='#b8ecff'; ctx.shadowBlur=0; ctx.beginPath(); ctx.arc(e.x,e.y,radius*(.15+progress*.95),0,Math.PI*2); ctx.stroke(); ctx.shadowBlur=0;
      ctx.globalAlpha = alpha * .25; ctx.fillStyle='#b8ecff'; ctx.beginPath(); ctx.arc(e.x,e.y,radius*(.2+progress*.5),0,Math.PI*2); ctx.fill();
      // Inner mist ring.
      ctx.globalAlpha = alpha * .3; ctx.strokeStyle='#eafaff'; ctx.lineWidth=1; ctx.beginPath(); ctx.arc(e.x,e.y,radius*(.3+progress*.5),0,Math.PI*2); ctx.stroke();
      // Flying ice shards.
      ctx.globalAlpha = alpha; ctx.fillStyle='#d8f4ff'; ctx.strokeStyle='#8fd8ff'; ctx.lineWidth=.7;
      const shards=14; for (let i=0;i<shards;i++){ const a=i*Math.PI*2/shards + progress*.6; const r=radius*progress*.95; const sx=e.x+Math.cos(a)*r; const sy=e.y+Math.sin(a)*r; const s=3*(1-progress)+1; ctx.beginPath(); ctx.moveTo(sx,sy-s); ctx.lineTo(sx+s*.5,sy); ctx.lineTo(sx,sy+s); ctx.lineTo(sx-s*.5,sy); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      ctx.restore();
    } else if (e.type === 'poison') {
      /* Poison spray + rising bubbles + toxic shock ring. */
      const radius = e.radius || 110;
      ctx.save();
      ctx.globalAlpha = alpha * .5; ctx.fillStyle='#87d95a'; ctx.beginPath(); ctx.arc(e.x,e.y,radius*(.3+progress*.5),0,Math.PI*2); ctx.fill();
      ctx.globalAlpha = alpha * .8; ctx.strokeStyle='#b6e57a'; ctx.lineWidth=2; ctx.shadowColor='#87d95a'; ctx.shadowBlur=0; ctx.beginPath(); ctx.arc(e.x,e.y,radius*(.2+progress*.8),0,Math.PI*2); ctx.stroke(); ctx.shadowBlur=0;
      ctx.fillStyle='#d6f59a'; const bubbles=12; for (let i=0;i<bubbles;i++){ const a=i*Math.PI*2/bubbles; const r=radius*progress*.7; const bx=e.x+Math.cos(a)*r; const by=e.y+Math.sin(a)*r - progress*8; const bs=1.5 + seededNoise(i+ e.x)*2; ctx.globalAlpha=alpha*.7; ctx.beginPath(); ctx.arc(bx,by,bs*(1-progress*.4),0,Math.PI*2); ctx.fill(); }
      ctx.restore();
    } else if (e.type === 'inferno') {
      /* Inferno tower beam with heat + crackle. */
      const x1=e.x,y1=e.y-15,x2=e.x2!=null?e.x2:e.x,y2=e.y2!=null?e.y2:e.y;
      ctx.save(); ctx.globalAlpha=alpha;
      ctx.strokeStyle='#ff4b28'; ctx.lineWidth=6*(1-progress*.5); ctx.shadowColor='#ff4b28'; ctx.shadowBlur=0; ctx.lineCap='round'; ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
      ctx.strokeStyle='#ffd34e'; ctx.lineWidth=2.4; ctx.shadowBlur=0; ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
      ctx.strokeStyle='#fff0a3'; ctx.lineWidth=1; ctx.shadowBlur=0; ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
      ctx.restore();
    } else if (e.type === 'arrowRain') {
      ctx.save(); ctx.globalAlpha=alpha * .45; ctx.strokeStyle='#ffe6a1'; ctx.lineWidth=1; ctx.beginPath(); ctx.arc(e.x,e.y,(e.radius||100) * progress,0,Math.PI*2); ctx.stroke(); ctx.restore();
    } else if (e.type === 'arrowsImpact') {
      ctx.save(); ctx.globalAlpha=alpha * .5; ctx.strokeStyle='#ffe6a1'; ctx.lineWidth=1.5; ctx.beginPath(); ctx.arc(e.x,e.y,(e.radius||100) * (1-progress*.3),0,Math.PI*2); ctx.stroke(); ctx.restore();
    }
  }
  /* Particles with soft glow. */
  for (const p of G.particles) {
    if (p.t < 0) continue; ctx.save(); ctx.globalAlpha=clamp(1-p.t/p.duration,0,1); ctx.shadowColor=p.color || '#fff'; ctx.shadowBlur=0; drawCircle(p.x,p.y,(p.size || 2),p.color || '#fff'); ctx.restore();
  }
  /* Floating damage numbers: pop-in, outline, shadow, gentle shake. */
  for (const f of G.floaters) {
    const progressF = clamp(f.t / f.duration, 0, 1); const alphaF = clamp(1 - progressF, 0, 1);
    const pop = progressF < .16 ? 0.7 + (progressF / .16) * .45 : 1 + Math.sin(progressF * Math.PI) * .06;
    const isDamage = String(f.text || '').startsWith('-');
    const color = f.color && f.color !== '#ffd3cf' ? f.color : (isDamage ? '#ff5c4d' : '#ffd86f');
    const shake = progressF < .3 ? Math.sin(progressF * 50) * 1.5 * (1 - progressF / .3) : 0;
    ctx.save(); ctx.globalAlpha=alphaF;
    ctx.font = `900 ${Math.round(12 * pop)}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`; ctx.textAlign='center'; ctx.textBaseline='middle';
    // outline + shadow
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(10,20,40,.85)'; ctx.strokeText(String(f.text), f.x + shake, f.y, 46);
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillText(String(f.text), f.x + shake + .8, f.y + 1.1, 46);
    ctx.fillStyle = color; ctx.fillText(String(f.text), f.x + shake, f.y, 46);
    ctx.restore();
  }
}

function renderGhost() {
  if (!G.selected || !G.hover || G.state !== 'playing') return;
  const card = CARDS[G.selected]; if (!card) return;
  const x = G.hover.x; const y = G.hover.y;
  if (!isInsideArena(x,y,0)) return;
  const valid = card.type === 'spell' ? isInsideArena(x,y,5) : validDeploy('player',card,x,y);
  ctx.save(); ctx.globalAlpha=.52;
  if (card.type === 'spell') { drawCircle(x,y,card.radius || card.spellRadius || 50,'rgba(255,220,100,.10)','#ffe58b',1.5); }
  else if (card.kind === 'building') { fillRound(x-card.radius,y-card.radius,card.radius*2,card.radius*2,5,valid?'rgba(100,220,120,.2)':'rgba(255,80,70,.2)'); }
  ctx.globalAlpha=.45; ctx.strokeStyle=valid?'#9ff0a4':'#ff8a78'; ctx.lineWidth=1.5; ctx.beginPath(); ctx.arc(x,y,card.radius || 25,0,Math.PI*2); ctx.stroke(); ctx.restore();
}

/* Card icons — generated vector shapes, no image assets. */
function drawCardIcon(card, x, y, scale = 1, side = 'player') {
  ctx.save(); ctx.translate(x,y); ctx.scale(scale,scale);
  const color = sideColor(side); const dark = TEAM[side].dark; const accent = TEAM[side].accent;
  if (card.icon === 'knight') {
    drawCircle(0,3,18,dark); fillRound(-8,-5,16,17,4,'#d8e0e5'); drawCircle(0,-11,7,'#e5edf0'); ctx.fillStyle=color; ctx.fillRect(-8,-4,16,3); drawLine(9,3,17,-13,'#eef5f6',3); ctx.fillStyle=accent; ctx.fillRect(14,-17,5,4); ctx.save();ctx.translate(-11,0);drawCircle(0,0,8,color);ctx.restore();
  } else if (card.icon === 'archer') {
    drawCircle(0,5,15,color); drawCircle(0,-9,6,'#f1d4a8'); ctx.fillStyle=color; ctx.beginPath(); ctx.arc(0,-9,6,Math.PI,Math.PI*2);ctx.fill(); ctx.strokeStyle='#8b5831';ctx.lineWidth=2;ctx.beginPath();ctx.arc(8,0,11,-Math.PI/2,Math.PI/2);ctx.stroke(); drawLine(8,-11,8,11,'#e7e2c8',1); drawLine(8,0,1,0,'#fff1b0',1);
  } else if (card.icon === 'giant') {
    drawCircle(0,4,18,dark); fillRound(-14,-5,28,24,7,'#a9aaa5'); drawCircle(0,-12,13,'#bfc1bb'); ctx.fillStyle=dark;drawCircle(-4,-12,1.7,dark);drawCircle(4,-12,1.7,dark); ctx.fillStyle=color;ctx.fillRect(-11,2,22,4);
  } else if (card.icon === 'skeletons') {
    for (let i=-1;i<=1;i++) { ctx.save();ctx.translate(i*12, i===0?-3:5);drawCircle(0,0,8,'#e4e4cf');ctx.fillStyle='#202723';drawCircle(-2,0,1.3,'#202723');drawCircle(2,0,1.3,'#202723');ctx.fillStyle=color;ctx.beginPath();ctx.arc(0,0,8,Math.PI,Math.PI*2);ctx.fill();ctx.restore(); }
  } else if (card.icon === 'minions') {
    for (let i=-1;i<=1;i++) { ctx.save();ctx.translate(i*13,i===0?-4:4);ctx.scale(.85,.85);drawMinion({side,phase:i,attackAnim:0,flying:true},0,0);ctx.restore(); }
  } else if (card.icon === 'fireball') { drawCircle(3,4,13,'#ff7a2f','#ffc34e',2);ctx.globalAlpha=.45;drawCircle(-4,7,8,'#ff4b28');ctx.globalAlpha=1;drawCircle(4,1,4,'#fff0a3');ctx.strokeStyle='#ffb05c';ctx.lineWidth=2;drawLine(-12,12,5,-4,'#ffb05c',2); }
  else if (card.icon === 'arrows') { for(let i=-1;i<=1;i++){ctx.save();ctx.translate(i*7,i*4);ctx.rotate(-Math.PI/4);drawLine(-10,0,10,0,'#fff0bd',1.5);ctx.fillStyle='#fff0bd';ctx.beginPath();ctx.moveTo(10,0);ctx.lineTo(5,-3);ctx.lineTo(5,3);ctx.closePath();ctx.fill();ctx.restore();} }
  else if (card.icon === 'cannon') { fillRound(-14,3,28,13,4,'#7a6650');drawCircle(0,-2,10,'#d7c8a7');ctx.fillStyle=color;ctx.fillRect(-14,3,28,3);fillRound(-3,-18,6,19,2,'#46514c');drawCircle(-10,12,4,'#4f554e');drawCircle(10,12,4,'#4f554e'); }
  ctx.restore();
}

function cardStatLine(card) {
  if (card.type === 'spell') return `УРОН ${card.damage} · РАДИУС ${card.radius}`;
  return `HP ${card.hp}${card.count > 1 ? ' ×' + card.count : ''} · DMG ${card.damage}`;
}
function cardStatLine2(card) {
  if (card.type === 'spell') return `РАДИУС ${card.radius}`;
  return `${card.hitSpeed}s · V ${card.speed} · R ${card.range}`;
}
function cardTargetLine(card) { return card.type === 'spell' ? card.role : `ЦЕЛЬ ${TARGET_LABEL[card.targets]}`; }

function renderCardSlot(rect, cardId, opts = {}) {
  const card = ((DaunUI && DaunUI.getScaledCard(cardId)) || CARDS[cardId]); if (!card) return;
  const selected = opts.selected || G.selected === cardId; const affordable = canAfford('player', cardId); const preview = !!opts.preview;
  const x=rect.x,y=rect.y,w=rect.w,h=rect.h;
  ctx.save(); ctx.globalAlpha=opts.preview ? .88 : affordable ? 1 : .55;
  const bg=ctx.createLinearGradient(x,y,x,y+h); bg.addColorStop(0, selected ? '#4f86a9' : '#275a4a'); bg.addColorStop(1, selected ? '#2c5370' : '#173a30');
  fillRound(x,y,w,h,9,bg); ctx.restore();
  strokeRound(x,y,w,h,9,selected ? '#ffe27b' : affordable ? '#78a58c' : '#526158',selected ? 2.5 : 1.2);
  // Cost badge.
  drawCircle(x+13,y+12,11,card.type === 'spell' ? '#7454a6' : '#315f91','#d5e5e6',1); drawText(card.cost,x+13,y+12,11,'#fff','center','900');
  drawCardIcon(card,x+w-24,y+27,.52);
  drawText(card.name,x+8,y+31,w > 90 ? 11 : 9,'#fff8e7','left','800',w-17);
  if (!preview) {
    drawText(cardStatLine(card),x+7,y+47,8,'#d5e8d8','left','600',w-12);
    drawText(cardStatLine2(card),x+7,y+59,7.5,'#b9d3c4','left','600',w-12);
    drawText(cardTargetLine(card),x+7,y+73,7.5,'#9fc4af','left','700',w-12);
    if (card.count > 1) drawText(card.count + ' шт.',x+w-8,y+12,8,'#fff','right','800');
    if (card.type === 'unit' && card.flying) drawText('ВОЗДУХ',x+w-8,y+12,7,'#fff','right','800');
  } else { drawText('СЛЕД.',x+7,y+48,8,'#b9d3c4','left','800'); drawText(card.analog,x+7,y+61,7,'#9fc4af','left','600',w-12); }
  if (!affordable && !preview) drawCircle(x+w-12,y+h-10,3,'#ff8578');
}

function renderMatch() {
  const shakeX = G.shake ? rand(-G.shake,G.shake)*.12 : 0; const shakeY=G.shake ? rand(-G.shake,G.shake)*.12 :0;
  ctx.save(); ctx.translate(shakeX,shakeY);
  /* Static arena cached offscreen; per frame we only render water shimmer,
     units, projectiles, effects + expanded zones. */
  const arenaCache = buildStaticArenaCache();
  if (arenaCache) ctx.drawImage(arenaCache, 0, 0, W, H); else { renderBackground(); renderArena(); }
  renderAnimatedWater();
  renderExpandedDeployZones();
  const renderList = G.entities.filter(e => e.kind==='tower' || alive(e)).sort((a,b)=>a.y-b.y);
  // Towers first, then troops/buildings, then shots; single filtered pass per layer.
  for (const e of renderList) { if (e.kind==='tower') renderTower(e); }
  for (const e of renderList) { if (e.kind!=='tower') renderUnit(e); }
  for (const p of G.projectiles) renderProjectile(p);
  for (const z of (G.zones || [])) {
    if (z.type === 'poison') {
      /* Lingering poison cloud: layered toxic pool + animated bubbles + shimmer. */
      ctx.save();
      ctx.globalAlpha=.22; ctx.fillStyle='#7fc454'; ctx.beginPath(); ctx.arc(z.x,z.y,z.radius,0,Math.PI*2); ctx.fill();
      ctx.globalAlpha=.30; ctx.fillStyle='#5aa53a'; ctx.beginPath(); ctx.arc(z.x,z.y,z.radius*.72,0,Math.PI*2); ctx.fill();
      ctx.globalAlpha=.55; ctx.strokeStyle='#b6e57a'; ctx.lineWidth=1.4; ctx.setLineDash([5,4]); ctx.lineDashOffset = -G.anim * 12; ctx.beginPath(); ctx.arc(z.x,z.y,z.radius,0,Math.PI*2); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle='#d6f59a';
      for (let i=0;i<10;i++){ const a=i*Math.PI*2/10 + G.anim*.4; const r=z.radius*.55; const bx=z.x+Math.cos(a)*r; const by=z.y+Math.sin(a)*r; const bs=1.5+Math.sin(G.anim*3+i)*1; ctx.globalAlpha=.35; ctx.beginPath(); ctx.arc(bx, by - ((G.anim*8 + i*7) % 14), bs,0,Math.PI*2); ctx.fill(); }
      // Bubbling inside.
      ctx.globalAlpha=.4; for (let i=0;i<8;i++){ const bx=z.x + Math.sin(G.anim*1.1 + i*2.4)*z.radius*.45; const by=z.y + Math.cos(G.anim*.9 + i*1.9)*z.radius*.45; ctx.beginPath(); ctx.arc(bx,by,1.3,0,Math.PI*2); ctx.fill(); }
      ctx.restore();
    }
  }
  renderEffects(); renderGhost(); ctx.restore();

  // ---- Compact HUD: top-left timer + elixir speed + emoji; no titles. ----
  const speed = elixirSpeed(); const speedColor = speed === 3 ? '#ff7a6f' : speed === 2 ? '#ffdf75' : '#cbb6df';
  const hudGrad = ctx.createLinearGradient(12,12,12,88); hudGrad.addColorStop(0,'rgba(12,30,64,.94)'); hudGrad.addColorStop(1,'rgba(8,20,44,.94)');
  fillRound(12,12,178,72,14,hudGrad); strokeRound(12,12,178,72,14,'rgba(255,214,110,.38)',1.3);
  drawText(formatTime(G.timeLeft),18,34,25,G.timeLeft <=15 ? '#ff7a6f' : G.timeLeft <=60 ? '#ffdf75' : '#fff','left','900');
  fillRound(92,20,78,28,9,'rgba(117,71,177,.38)'); strokeRound(92,20,78,28,9,speedColor,1.2);
  drawText(speed + 'x',131,34,15,speedColor,'center','900');
  drawText(speed === 3 ? 'ПОСЛЕДНИЕ 15 СЕК' : speed === 2 ? 'ПОСЛЕДНЯЯ МИНУТА' : 'ЭЛИКСИР',18,58,8.5,speedColor,'left','800',150);
  drawText(speed + 'x скорость',18,70,8,'#cbb6df','left','800');
  renderEmojiButton();

  // Selected card instructions / transient feedback.
  if (G.toastTime > 0 && G.toast) { drawText(G.toast,W/2,ARENA.y+ARENA.h-12,10,'#e7f3df','center','700',W-45); }
  else if (G.selected) {
    const c=CARDS[G.selected];
    drawText('Выберите точку · ' + c.name + ' · ' + (c.type === 'spell' ? 'любая арена' : 'своя половина'),W/2,ARENA.y+ARENA.h-12,10,'#fff4c7','center','800',W-45);
  }

  renderElixir();
  renderHand();
  renderEmojiReactions();
  renderEmojiPicker();
  renderVsBanner();
}

function elixirSpeed() { return (G.timeLeft || 0) <= 15 ? 3 : (G.timeLeft || 0) <= 60 ? 2 : 1; }

/* ---------------- in-battle emoji reactions ---------------- */
const EMOJI_REACTIONS = [
  { id: 'laughing_king', emoji: '😂', label: 'Смеющийся король', short: 'Ха-ха!' },
  { id: 'crying_king', emoji: '😭', label: 'Плачущий король', short: 'Эх…' },
  { id: 'angry_king', emoji: '😡', label: 'Злой король', short: 'Король зол!' },
  { id: 'thumbs_up', emoji: '👍', label: 'Палец вверх', short: 'Класс!' },
  { id: 'goblin_cup', emoji: '👺', label: 'Гоблин с кубком', short: 'Кубок!' },
  { id: 'princess', emoji: '👸', label: 'Принцесса', short: 'О!' }
];
function emojiDef(id) { return EMOJI_REACTIONS.find(e => e.id === id) || EMOJI_REACTIONS[0]; }
function addEmojiReaction(side, reactionId) {
  if (!EMOJI_REACTIONS.some(e => e.id === reactionId)) return;
  if (!G.emojiReactions) G.emojiReactions = [];
  G.emojiReactions.push({ side: side === 'enemy' ? 'enemy' : 'player', reactionId, t: 0, duration: 2.4 });
  if (G.emojiReactions.length > 12) G.emojiReactions.shift();
  G.emojiPickerOpen = false;
  sfx('emoji');
}
function sendEmojiReaction(reactionId) {
  if (G.online && window.DaunMultiplayer && window.DaunMultiplayer.wsSend) { window.DaunMultiplayer.wsSend({ type: 'emoji', reactionId }); G.emojiPickerOpen = false; return; }
  addEmojiReaction('player', reactionId);
}

function renderEmojiButton() {
  const x = W - 108; const y = 14; const w = 44; const h = 44;   // shifted left: top-right corner holds the sound toggle
  G.emojiButtonRect = { x, y, w, h };
  const hovered = G.hover && hitRect(G.hover, G.emojiButtonRect);
  fillRound(x, y, w, h, 13, hovered ? '#3a5a9e' : '#1f3a6e'); strokeRound(x, y, w, h, 13, '#ffd66e', 1.3);
  drawText('😂', x + w / 2, y + h / 2, 22, '#fff', 'center', '900');
  drawText('EMOJI', x + w / 2, y + h - 5, 6, '#ffdf75', 'center', '800');
}

function renderEmojiPicker() {
  G.emojiPickerRects = [];
  if (!G.emojiPickerOpen || G.state !== 'playing') return;
  const cols = 3; const cell = 96; const w = cols * cell + 16; const h = 2 * (cell - 14) + 46; const x = W - w - 12; const y = 64;
  fillRound(x, y, w, h, 16, 'rgba(8,22,50,.98)'); strokeRound(x, y, w, h, 16, '#ffd66e', 1.5);
  drawText('Реакции', x + w / 2, y + 18, 12, '#ffdf75', 'center', '900');
  for (let i = 0; i < EMOJI_REACTIONS.length; i++) {
    const reaction = EMOJI_REACTIONS[i]; const col = i % cols; const row = Math.floor(i / cols);
    const rx = x + 8 + col * cell; const ry = y + 34 + row * (cell - 14); const rw = cell - 8; const rh = cell - 22;
    const hovered = G.hover && hitRect(G.hover, { x: rx, y: ry, w: rw, h: rh });
    fillRound(rx, ry, rw, rh, 10, hovered ? 'rgba(255,214,110,.18)' : 'rgba(255,255,255,.05)'); strokeRound(rx, ry, rw, rh, 10, 'rgba(255,214,110,.25)', 1);
    drawText(reaction.emoji, rx + rw / 2, ry + 26, 28, '#fff', 'center', '900');
    drawText(shortenText(reaction.label, 13), rx + rw / 2, ry + rh - 9, 8, '#fff4c7', 'center', '800', rw - 8);
    const rect = { x: rx, y: ry, w: rw, h: rh, reactionId: reaction.id }; G.emojiPickerRects.push(rect);
  }
}

function renderEmojiReactions() {
  if (!G.emojiReactions) return;
  for (const reaction of G.emojiReactions) {
    const def = emojiDef(reaction.reactionId); const king = kingOf(reaction.side === 'enemy' ? 'enemy' : 'player'); if (!king || !alive(king)) continue;
    const progress = clamp(reaction.t / reaction.duration, 0, 1); const alpha = clamp(1 - progress, 0, 1);
    const pop = progress < .18 ? 0.55 + (progress / .18) * .55 : 1 + Math.sin(progress * Math.PI) * .06;
    const bounce = Math.sin(reaction.t * 16) * (1 - progress) * 3;
    const bx = clamp(king.x, ARENA.x + 42, ARENA.x + ARENA.w - 42); const by = king.y - 86 - progress * 14 + bounce;
    const scale = king.type === 'king' ? 1 : 1;
    void scale;
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.translate(bx, by); ctx.scale(pop, pop);
    // Bubble + tail + actual emoji + animated sparkle.
    fillRound(-34, -28, 68, 46, 14, reaction.side === 'enemy' ? '#fff5f5' : '#f4f8ff'); strokeRound(-34, -28, 68, 46, 14, reaction.side === 'enemy' ? '#d64b45' : '#287fd4', 1.4);
    ctx.fillStyle = reaction.side === 'enemy' ? '#fff5f5' : '#f4f8ff'; ctx.beginPath(); ctx.moveTo(-4, 16); ctx.lineTo(4, 16); ctx.lineTo(0, 25); ctx.closePath(); ctx.fill();
    drawText(def.emoji, 0, -6, 30 * pop, '#000', 'center', '900');
    drawText(def.short, 0, 12, 7.5, '#31425f', 'center', '800', 58);
    // Animated sparkles around emoji.
    for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5 + reaction.t * 5; const r = 38 + Math.sin(reaction.t * 8 + i) * 4; drawCircle(Math.cos(a) * r, -6 + Math.sin(a) * r * .4, 1.4, '#ffd66e'); }
    ctx.restore();
  }
}

/* ---------------- pre-match VS banner ---------------- */
function vsCosmetic(kind, id, fallback) { const list = (DaunUI && DaunUI.COSMETICS && DaunUI.COSMETICS[kind]) || []; return list.find(c => c.id === id) || list[0] || fallback || {}; }
function renderVsBanner() {
  if (!G.vsBannerTimer || !G.vsBanner) return;
  const elapsed = 2.5 - G.vsBannerTimer; const progress = clamp(elapsed / 2.5, 0, 1); const alpha = clamp(1 - progress * progress * progress, 0, 1); // hold then fade at end
  const inT = clamp(elapsed / .35, 0, 1); const scale = .86 + inT * .14;
  const my = G.vsBanner.myProfile || makeMyProfile(); const opp = G.vsBanner.opponentProfile || makeBotProfile();
  ctx.save(); ctx.globalAlpha = Math.max(alpha, 1 - progress); ctx.fillStyle = 'rgba(4,12,30,.92)'; ctx.fillRect(0, 0, W, H); ctx.restore();
  ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(scale, scale); ctx.translate(-W / 2, -H / 2); ctx.globalAlpha = 1;
  drawVsPlayerBanner(opp, 40, 240, W - 80, 190, true);   // opponent on top
  drawVsPlayerBanner(my, 40, H - 240 - 190, W - 80, 190, false); // player bottom
  // VS medallion.
  drawCircle(W / 2, H / 2, 38, '#ffd66e', '#8a5c0c', 3); drawText('VS', W / 2, H / 2, 24, '#2d1a04', 'center', '900');
  ctx.restore();
}
function drawVsPlayerBanner(profile, x, y, w, h, opponent) {
  const bg = vsCosmetic('background', profile.backgroundId, { color: '#123a7a' }); const frame = vsCosmetic('frame', profile.frameId, { color: '#ffd66e' }); const avatar = vsCosmetic('avatar', profile.avatarId, { emoji: '👑' });
  ctx.save(); fillRound(x, y, w, h, 18, bg.color || (opponent ? '#5a1f2c' : '#123a7a')); 
  // Background emblem wash + decoration.
  ctx.globalAlpha = .18; drawText(avatar.emoji || '👑', x + w - 52, y + 55, 54, '#fff', 'center', '900'); ctx.globalAlpha = 1;
  ctx.restore();
  strokeRound(x, y, w, h, 18, frame.color || '#ffd66e', 3); strokeRound(x + 4, y + 4, w - 8, h - 8, 14, 'rgba(255,255,255,.22)', 1);
  // Ribbon.
  fillRound(x + 14, y + 12, w - 28, 28, 9, opponent ? 'rgba(120,30,40,.72)' : 'rgba(20,55,110,.72)'); strokeRound(x + 14, y + 12, w - 28, 28, 9, frame.color || '#ffd66e', 1);
  drawText(opponent ? 'СОПЕРНИК' : 'ИГРОК', x + 26, y + 26, 10, '#ffdf75', 'left', '900'); drawText('LVL ' + (profile.level || 1), x + w - 26, y + 26, 10, '#fff4c7', 'right', '900');
  // Avatar + frame.
  drawCircle(x + 54, y + 102, 34, 'rgba(255,255,255,.12)', frame.color || '#ffd66e', 3); drawText(avatar.emoji || '👑', x + 54, y + 102, 32, '#fff', 'center', '900');
  const nameX = x + 102; drawText(shortenText(profile.username || 'Игрок', 18), nameX, y + 74, 20, '#fff4c7', 'left', '900', w - 130);
  drawText('🛡 ' + shortenText(profile.clanName || 'Без клана', 24), nameX, y + 103, 11, '#cfe1d4', 'left', '700', w - 130);
  drawText('🏆 ' + (profile.trophies || 0) + ' · Батл Пасс ' + (profile.battlePassLevel || 0), nameX, y + 126, 10, '#ffdf75', 'left', '800', w - 130);
  // Frame emblem accent.
  drawCircle(x + w - 30, y + h - 30, 13, frame.color || '#ffd66e', '#fff4c7', 1); drawText(frame.emoji || '🛡', x + w - 30, y + h - 30, 14, '#fff', 'center', '900');
}

function renderElixir() {
  const x=28,y=753,w=W-56,h=35; const value=G.playerElixir; const period=ELIXIR_PERIOD / elixirSpeed();
  const progress = G.online ? clamp(G.elixirProgress||0,0,1) : (G._elixirAcc ? clamp(G._elixirAcc.player / period,0,1) : 0);
  const speed=elixirSpeed(); const speedColor=speed===3?'#ff7a6f':speed===2?'#ffdf75':'#cbb6df';
  // Bright glossy elixir bar.
  fillRound(x,y,w,h,11,'rgba(12,34,27,.92)'); strokeRound(x,y,w,h,11,'rgba(255,255,255,.18)',1.2); strokeRound(x+1,y+1,w-2,h-2,10,'rgba(199,150,255,.35)',1);
  drawCircle(x+17,y+h/2,12,'#7547b1','#dab8ff',1); drawText('⚡',x+17,y+h/2,13,'#fff','center','900');
  drawText(Math.floor(value + .0001),x+37,y+h/2,13,'#fff8ff','left','900'); drawText('/10',x+54,y+h/2,9,'#e8d4ff','left','800');
  const barX=x+86,barW=w-118; const segments=10; const cell=barW/segments;
  const whole = Math.floor(value + .0001);
  for(let i=0;i<segments;i++) {
    let full=0;
    if (value >= i + 1) full=1;
    else if (whole === i && value < ELIXIR_MAX) full=clamp(progress,0,1);
    const px=barX+i*cell+1;
    fillRound(px,y+8,cell-2,18,3,'rgba(255,255,255,.10)');
    if (full>0) {
      // Glossy purple fill + shine + moving shimmer.
      ctx.save(); roundPath(px+1,y+9,Math.max(1,(cell-4)*full),16,2); ctx.clip();
      const eg=ctx.createLinearGradient(px,y+9,px,y+25); eg.addColorStop(0,'#efd2ff'); eg.addColorStop(.18,'#c98fff'); eg.addColorStop(.55,'#9d4dff'); eg.addColorStop(1,'#6524c9'); ctx.fillStyle=eg; ctx.fillRect(px,y+9,cell,16);
      ctx.fillStyle='rgba(255,255,255,.38)'; ctx.fillRect(px,y+9,cell,5); ctx.fillStyle='rgba(255,255,255,.16)'; ctx.fillRect(px,y+22,cell,3);
      const sweep=((G.anim*.8 + i*.08)%1); ctx.globalAlpha=.35; ctx.fillStyle='#fff'; ctx.fillRect(px + sweep*cell, y+8, 4, 18); ctx.restore();
    }
  }
  // Full-bar sheen.
  ctx.save(); ctx.globalAlpha=.22; ctx.fillStyle='#fff'; ctx.fillRect(x+3,y+3,w-6,5); ctx.restore();
  drawText(speed+'x',x+w-7,y+h/2,10,speedColor,'right','900');
}

function renderHand() {
  const hand=handOf('player'); const next=nextCardOf('player');
  G.cardRects=[];
  const y=818,h=119,gap=5; const activeW=100; const startX=12;
  for(let i=0;i<4;i++) {
    const id=hand[i]; if(!id) continue; const rect={x:startX+i*(activeW+gap),y,w:activeW,h}; rect.cardId=id; rect.index=i; G.cardRects.push(rect); renderCardSlot(rect,id,{selected:G.selected===id});
  }
  const nextRect={x:W-88,y:y+8,w:76,h:h-16}; renderCardSlot(nextRect,next,{preview:true}); G.cardRects.push({...nextRect,preview:true});
  // Footer hint.
  drawText('ВЫБЕРИ КАРТУ',18,953,8,'#9fc4af','left','800'); drawText('ПРЕДПРОСМОТР →',W-18,953,8,'#9fc4af','right','800');
}

function menuApi() {
  return { ctx, W, H, G, drawText, fillRound, strokeRound, drawCircle, drawLine, renderButton, drawCardIcon, renderUnifiedCard, drawChest, showToast, startGame };
}
function renderRoyaleBackground() {
  /* Main menu backdrop: deep royal blue, radial golden sunburst, clouds,
     floating sparkles and an ornate gold frame. */
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#06122b'); grad.addColorStop(0.38, '#0b2a5e'); grad.addColorStop(0.62, '#123a7a'); grad.addColorStop(1, '#07152f');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  // Radial light behind the title area.
  const sun = ctx.createRadialGradient(W / 2, 120, 10, W / 2, 120, 320);
  sun.addColorStop(0, 'rgba(255,205,90,.22)'); sun.addColorStop(0.45, 'rgba(60,110,220,.14)'); sun.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sun; ctx.fillRect(0, 0, W, H);
  // Bottom vignette for contrast on nav + buttons.
  const vig = ctx.createLinearGradient(0, H - 240, 0, H); vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,.42)');
  ctx.fillStyle = vig; ctx.fillRect(0, H - 240, W, 240);
  // Soft clouds.
  ctx.save(); ctx.fillStyle = 'rgba(255,255,255,.055)';
  for (let i = 0; i < 7; i++) { const x = (i * 89 + 24) % W; const y = 96 + (i * 113) % (H - 200); drawCircle(x, y, 22 + (i % 3) * 9, 'rgba(255,255,255,.05)'); }
  ctx.restore();
  // Floating golden sparkles.
  ctx.save();
  for (let i = 0; i < 26; i++) {
    const x = (i * 71 + 17) % W; const baseY = (i * 131 + 41) % H;
    const y = baseY + Math.sin(G.anim * .8 + i) * 6;
    const tw = .45 + .55 * Math.sin(G.anim * 1.6 + i * 1.31);
    ctx.fillStyle = 'rgba(255,214,110,' + (.12 + tw * .22) + ')';
    ctx.beginPath(); ctx.arc(x, y, .9 + tw * 1.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  // Golden ornamental border inside the screen.
  ctx.strokeStyle = 'rgba(255,214,110,.18)'; ctx.lineWidth = 1.5;
  roundPath(5, 5, W - 10, H - 10, 26); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,214,110,.08)'; ctx.lineWidth = 1;
  roundPath(10, 10, W - 20, H - 20, 22); ctx.stroke();
}

function renderMenu() { renderRoyaleBackground(); if (DaunUI) DaunUI.renderMenu(menuApi()); }

function renderButton(id,x,y,w,h,label,sub=null) {
  const hovered=G.hover && G.hover.x>=x&&G.hover.x<=x+w&&G.hover.y>=y&&G.hover.y<=y+h;
  const grad=ctx.createLinearGradient(x,y,x,y+h);grad.addColorStop(0,hovered?'#ffe18a':'#f5c75e');grad.addColorStop(1,'#d79432');
  fillRound(x,y,w,h,13,grad);ctx.strokeStyle='#fff0b3';ctx.lineWidth=1.5;roundPath(x,y,w,h,13);ctx.stroke();
  drawText(label,x+w/2,y+(sub?h/2-8:h/2),16,'#243426','center','900');if(sub)drawText(sub,x+w/2,y+h/2+12,8,'#4c4c3c','center','700');
  G.buttons.push({id,x,y,w,h});
}

function renderResult() {
  renderMatch(); ctx.save();ctx.fillStyle='rgba(7,22,17,.84)';ctx.fillRect(0,0,W,H);ctx.restore();
  fillRound(45,210,W-90,475,25,'#16382d');strokeRound(45,210,W-90,475,25,'#ffd774',2);
  const win=G.winner==='player';const draw=G.winner==='draw'; const rewards=G.rewards || {};
  drawText(draw?'НИЧЬЯ':win?'ПОБЕДА!':'ПОРАЖЕНИЕ',W/2,254,34,draw?'#fff':win?'#ffdf75':'#ff9184','center','900');
  drawText(G.resultReason,W/2,295,12,'#d5e6d8','center','600',W-110);
  const scoreP=towerScore('player'),scoreE=towerScore('enemy');
  drawText('Разрушено башен',W/2,335,11,'#9fc4af','center','800');drawText(scoreP,W/2-55,365,27,TEAM.player.light,'center','900');drawText(':',W/2,365,20,'#fff','center','800');drawText(scoreE,W/2+55,365,27,TEAM.enemy.light,'center','900');
  drawText('Время ' + formatTime(MATCH_SECONDS-G.timeLeft),W/2,399,11,'#d5e6d8','center','600');
  drawText('Награды',W/2,429,14,'#ffdf75','center','900');
  drawText('Золото +' + (rewards.gold || 0),W/2-85,457,12,'#ffd86f','center','800');drawText('Кристаллы +' + (rewards.crystals || 0),W/2+85,457,12,'#8fd8ff','center','800');
  const trophyDelta = rewards.trophies || 0; drawText('Кубки ' + (trophyDelta > 0 ? '+' : '') + trophyDelta,W/2-85,484,12,'#fff4c7','center','800');drawText('Уровень башен ' + (DaunUI ? DaunUI.getProgress().towerLevel : 1),W/2+85,484,12,'#fff','center','800');
  if (rewards.friendly) {
    drawText('Дружеский бой · без потери кубков и наград',W/2,521,11,'#9fc4af','center','700',W-80);
  } else if (rewards.chest) {
    const chestNames = { silver:'Серебряный', gold:'Золотой', magic:'Магический' };
    drawText('Сундук: ' + (chestNames[rewards.chest] || rewards.chest),W/2,517,14,'#ffd774','center','900');
    drawText('Открыть его можно во вкладке «Магазин/Сундуки»',W/2,541,10,'#9fc4af','center','700');
  } else drawText('За победу выдаётся сундук; за поражение — прогресс и кубки по итогам',W/2,521,10,'#9fc4af','center','700',W-80);
  renderButton('restart',W/2-105,565,210,46,'ИГРАТЬ СНОВА');renderButton('menu',W/2-80,625,160,35,'В МЕНЮ');
}

function formatTime(seconds) { const s=Math.max(0,Math.ceil(seconds));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0'); }

function render() {
  G.buttons=[];
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.setTransform(VIEW.dpr*VIEW.scale,0,0,VIEW.dpr*VIEW.scale,VIEW.dpr*VIEW.ox,VIEW.dpr*VIEW.oy);
  if(G.state==='menu')renderMenu();else if(G.state==='ended')renderResult();else renderMatch();
}

function resize() {
  const rect=canvas.getBoundingClientRect();const cssW=Math.max(1,rect.width);const cssH=Math.max(1,rect.height);DPR=Math.max(1,Math.min(3,window.devicePixelRatio||1));VIEW.dpr=DPR;
  canvas.width=Math.round(cssW*DPR);canvas.height=Math.round(cssH*DPR);
  VIEW.scale=Math.min(cssW/W,cssH/H);VIEW.ox=(cssW-W*VIEW.scale)/2;VIEW.oy=(cssH-H*VIEW.scale)/2;
  ctx.imageSmoothingEnabled=true;
}
function toGame(clientX,clientY) {
  const rect=canvas.getBoundingClientRect();const cssX=clientX-rect.left;const cssY=clientY-rect.top;
  return {x:(cssX-VIEW.ox)/VIEW.scale,y:(cssY-VIEW.oy)/VIEW.scale};
}
function hitRect(p,r) {return p.x>=r.x&&p.x<=r.x+r.w&&p.y>=r.y&&p.y<=r.y+r.h;}

function handleTap(p) {
  if(G.state==='menu') { if(DaunUI) DaunUI.handleMenuTap(p,menuApi());return; }
  if(G.state==='ended') { if(G.buttons.some(b=>b.id==='restart'&&hitRect(p,b))){ sfx('click'); startGame(); }else if(G.buttons.some(b=>b.id==='menu'&&hitRect(p,b))){ sfx('click'); returnToMenu(); } return; }
  if(G.state!=='playing')return;
  if ((G.vsBannerTimer || 0) > 0) return;   // VS banner shown 2.5s; don't accidentally play
  // Emoji button + picker.
  if (G.emojiButtonRect && hitRect(p,G.emojiButtonRect)) { sfx('click'); G.emojiPickerOpen = !G.emojiPickerOpen; return; }
  if (G.emojiPickerOpen) {
    for (const r of (G.emojiPickerRects || [])) { if (hitRect(p,r)) { sfx('click'); sendEmojiReaction(r.reactionId); return; } }
    G.emojiPickerOpen = false; return; // click outside closes picker
  }
  for(const r of G.cardRects) {
    if(r.preview)continue;
    if(hitRect(p,r)) { sfx('click'); G.selected=G.selected===r.cardId?null:r.cardId; if(G.selected&&!canAfford('player',G.selected))showToast('Недостаточно эликсира. Карта скоро будет доступна.');return; }
  }
  if(!G.selected)return;
  // UI taps never accidentally become arena placements.
  if(p.x<ARENA.x-4||p.x>ARENA.x+ARENA.w+4||p.y<ARENA.y-4||p.y>ARENA.y+ARENA.h+4)return;
  tryPlayerPlay(G.selected,p.x,p.y);
}

let lastPointerDownAt = 0;
canvas.addEventListener('pointerdown',e=>{e.preventDefault();const p=toGame(e.clientX,e.clientY);G.hover=p;lastPointerDownAt=performance.now();
  if(G.state==='playing' && (G.vsBannerTimer || 0) <= 0) {
    G.holdCardId=null;
    if (!(G.emojiButtonRect && hitRect(p,G.emojiButtonRect)) && !G.emojiPickerOpen) {
      for(const r of G.cardRects) { if(r.preview)continue; if(hitRect(p,r)) { G.holdCardId=r.cardId; G.holdStart=lastPointerDownAt; break; } }
    }
  }
  handleTap(p);});
canvas.addEventListener('pointerup',()=>{G.holdCardId=null;});
canvas.addEventListener('pointercancel',()=>{G.holdCardId=null;});
// Click fallback for input stacks that do not emit Pointer Events. Suppress the
// synthetic click that normally follows pointerdown so no action is doubled.
canvas.addEventListener('click',e=>{e.preventDefault();if(performance.now()-lastPointerDownAt < 450) return;const p=toGame(e.clientX,e.clientY);G.hover=p;handleTap(p);});
canvas.addEventListener('pointermove',e=>{G.hover=toGame(e.clientX,e.clientY);});
canvas.addEventListener('pointerleave',()=>{G.hover=null;});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
window.addEventListener('keydown',e=>{if(e.key==='Escape')G.selected=null;if(e.key.toLowerCase()==='r'&&G.state==='ended')startGame();});
window.addEventListener('resize',resize);window.addEventListener('orientationchange',resize);

function frame(now) {
  const dt=Math.min(.05,Math.max(0,(now-lastFrame)/1000));lastFrame=now;
  if(G.state==='playing' && !G.online) update(dt);
  else {
    G.anim += dt; if(G.online) G.toastTime=Math.max(0,(G.toastTime||0)-dt);
    if (G.state==='playing') {
      G.vsBannerTimer=Math.max(0,(G.vsBannerTimer||0)-dt);
      if (G.emojiReactions) { for (const reaction of G.emojiReactions) reaction.t += dt; G.emojiReactions = G.emojiReactions.filter(r => r.t < r.duration); }
    }
  }
  render();requestAnimationFrame(frame);
}

resize();render();requestAnimationFrame(frame);

/* ------------- multiplayer hooks (called by multiplayer.js) ------------- */
window.DaunHooks = {
  startOnlineMatch(data) {
    const tab = G.tab || 'battle';
    const fresh = createGame();
    fresh.state = 'playing'; fresh.tab = tab; fresh.online = true;
    fresh.matchId = data.matchId || null; fresh.matchType = data.matchType || 'ranked';
    fresh.opponentName = data.opponentName || 'Соперник'; fresh.mySide = data.mySide || 'player';
    fresh.friendly = !!data.friendly || data.matchType === 'friendly'; fresh.rewards = null; fresh.winner = null;
    fresh.myProfile = data.myProfile || makeMyProfile(); fresh.opponentProfile = data.opponentProfile || makeBotProfile();
    G = fresh; scheduledArrowImpacts.length = 0;
    resetOnlineSoundTracking();
    hideAllMenuPanels();   // close Friends / Clan / Deck / nav / header + any modals
    startVsBanner(fresh.myProfile, fresh.opponentProfile, true);   // 2.5s VS banner before every match
    if (data.reconnect) G.vsBannerTimer = 0;                       // resume live match immediately
    showToast(data.matchType === 'friendly' ? 'Дружеская дуэль!' : data.matchType === 'bot' ? 'Соперник не найден — бой с ботом!' : 'Соперник найден!', 2.5);
  },
  hideAllPanels() { hideAllMenuPanels(); },
  applyOnlineSnapshot(s) {
    if (!G.online) return;
    if (s.matchId && G.matchId && s.matchId !== G.matchId) return;
    G.time = s.time || 0; G.timeLeft = s.timeLeft || 0;
    G.playerElixir = s.playerElixir || 0; G.aiElixir = s.enemyElixir || 0; G.elixirProgress = s.elixirProgress || 0;
    G.entities = s.entities || []; G.projectiles = s.projectiles || []; G.effects = s.effects || [];
    G.particles = s.particles || []; G.floaters = s.floaters || []; G.zones = s.zones || [];
    const hand = s.hand || []; G.cycles.player = hand.slice(); if (s.nextCard) G.cycles.player.push(s.nextCard);
    try { processOnlineSnapshotSounds(s); } catch (_) { /* noop */ }
  },
  onlineMatchEnd(data) {
    if (!G.online && G.state !== 'playing') return;
    G.state = 'ended'; G.onlineMatchEnd = true;
    G.winner = data.winner || 'draw';
    G.resultReason = data.resultReason || data.reason || '';
    G.rewards = data.rewards || {}; G.selected = null;
    G.matchType = data.matchType || G.matchType;
    G.friendly = !!data.friendly || G.matchType === 'friendly';
    G.online = true;
    if (G.winner === 'player') sfx('victory'); else if (G.winner === 'enemy') sfx('defeat'); else sfx('draw');
  },
  showToast(text, duration = 2.4) { showToast(text, duration); },
  emojiReaction(data) { addEmojiReaction(data && data.side === 'enemy' ? 'enemy' : 'player', data && data.reactionId); },
  setViewedProfile(profile) { G.viewedProfile = profile || null; G.tab='profile'; if (window.DaunHooks && window.DaunHooks.setTab) window.DaunHooks.setTab('profile'); },
  setTab(tab) { G.tab = tab || 'battle'; G.cardInfo = null; }
};

/* Expose read-only diagnostic snapshot for local testing; gameplay remains self-contained. */
window.DaunRoyale = {
  get state(){return G.state;},get snapshot(){return {timeLeft:G.timeLeft,playerElixir:G.playerElixir,aiElixir:G.aiElixir,entities:G.entities.length,hand:handOf('player'),next:nextCardOf('player'),tab:G.tab,cardInfo:G.cardInfo};},
  cards:CARDS, cardIds:CARD_IDS, arena:ARENA, progress:DaunUI ? DaunUI.getProgress() : null,
  start:startGame, restart:startGame, menu:returnToMenu, startOffline:startGameOffline
};

/* ======================= Clash Royale redesign: tower ======================= */
function renderTowerRubble(t) {
  const king = t.type === 'king'; const scale = king ? 1.18 : 1;
  ctx.save(); ctx.translate(t.x, t.y); ctx.scale(scale, scale); ctx.globalAlpha=.9;
  // Shadow + rubble mound + shattered stone + dust puffs.
  ctx.fillStyle='rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(0,14,30,12,0,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#6f6a5c'; ctx.beginPath(); ctx.ellipse(0,8,26,12,0,0,Math.PI*2); ctx.fill();
  ctx.fillStyle='#8a8371';
  for (let i=0;i<7;i++){ const a=i*Math.PI*2/7; const r=10 + (i%3)*4; ctx.save(); ctx.translate(Math.cos(a)*r, 6 + Math.sin(a)*r*.4); ctx.rotate(a); ctx.fillRect(-3,-2,6,4); ctx.restore(); }
  ctx.fillStyle='#a89f8a';
  for (let i=0;i<5;i++){ const a=i*1.9 + 1; ctx.beginPath(); ctx.arc(Math.cos(a)*14, 4 + Math.sin(a)*5, 1.5 + (i%2), 0, Math.PI*2); ctx.fill(); }
  // Scorch mark.
  ctx.fillStyle='rgba(20,15,10,.35)'; ctx.beginPath(); ctx.ellipse(0,4,16,8,0,0,Math.PI*2); ctx.fill();
  ctx.restore();
}

function renderTower(t) {
  if (!alive(t)) { renderTowerRubble(t); return; }
  const color = sideColor(t.side); const accent = TEAM[t.side].accent; const dark = TEAM[t.side].dark;
  const king = t.type === 'king'; const scale = king ? 1.18 : 1;
  const inactive = king && !t.active;
  ctx.save(); ctx.translate(t.x, t.y); ctx.scale(scale, scale); if (inactive) ctx.globalAlpha = 0.72;
  /* Hit feedback without expensive ctx.filter. */

  const stone = '#d8cfb8'; const stoneDark = '#7e7663'; const stoneLight = '#efe8d5'; const mortar = '#6e6653';
  /* Soft cast shadow. */
  ctx.save(); ctx.fillStyle='rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(0,17,31,12,0,0,Math.PI*2); ctx.fill(); ctx.restore();
  /* Base plinth. */
  fillRound(-28, 10, 56, 18, 4, '#a89f8a'); strokeRound(-28,10,56,18,4,stoneDark,1.2); ctx.fillStyle='rgba(0,0,0,.15)'; ctx.fillRect(-28,24,56,3);
  /* Crenellated stone keep. */
  const bodyW = king ? 52 : 48; const bodyX = -bodyW/2; const bodyTop = -16; const bodyBottom = 12;
  const bodyGrad = ctx.createLinearGradient(bodyX, 0, bodyX + bodyW, 0); bodyGrad.addColorStop(0, stoneDark); bodyGrad.addColorStop(.18, stone); bodyGrad.addColorStop(.5, stoneLight); bodyGrad.addColorStop(.82, stone); bodyGrad.addColorStop(1, stoneDark);
  ctx.fillStyle = bodyGrad; ctx.fillRect(bodyX, bodyTop + 7, bodyW, bodyBottom - (bodyTop + 7));
  ctx.strokeStyle = mortar; ctx.lineWidth = 1;
  // Horizontal courses.
  for (let ly = bodyTop + 13; ly < bodyBottom - 2; ly += 9) { ctx.beginPath(); ctx.moveTo(bodyX + 1, ly); ctx.lineTo(bodyX + bodyW - 1, ly); ctx.stroke(); }
  // Vertical blocks (staggered).
  let row = 0;
  for (let ly = bodyTop + 13; ly < bodyBottom - 2; ly += 9, row++) { const off = (row % 2) * (bodyW / 4); for (let lx = bodyX + off + bodyW/4; lx < bodyX + bodyW - 2; lx += bodyW/2) { ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx, Math.min(ly + 9, bodyBottom - 1)); ctx.stroke(); } }
  // Side shading.
  ctx.fillStyle='rgba(0,0,0,.16)'; ctx.fillRect(bodyX, bodyTop + 7, 4, bodyBottom - bodyTop - 7); ctx.fillRect(bodyX + bodyW - 4, bodyTop + 7, 4, bodyBottom - bodyTop - 7);
  ctx.fillStyle='rgba(255,255,255,.12)'; ctx.fillRect(bodyX + 4, bodyTop + 8, 3, bodyBottom - bodyTop - 9);
  // Crenellations along the top.
  ctx.fillStyle = stone; const crenW = 6; const crenH = 7; const crenGap = 4; let cx = bodyX + 1;
  while (cx < bodyX + bodyW - crenW) { ctx.fillRect(cx, bodyTop, crenW, crenH); ctx.strokeStyle=mortar; ctx.lineWidth=.8; ctx.strokeRect(cx, bodyTop, crenW, crenH); cx += crenW + crenGap; }
  // Reset stroke after crenellations.
  ctx.strokeStyle = stoneDark; ctx.lineWidth = 1.2;
  /* Team inset + team stripe + emblem. */
  fillRound(-18, 2, 36, 13, 3, '#e8dcc3'); strokeRound(-18,2,36,13,3,stoneDark,.8);
  fillRound(-15, 4, 30, 9, 2, color); drawCircle(0, 8, 4.5, accent, dark, .8);
  ctx.fillStyle=accent; ctx.font='900 7px system-ui'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText(king ? '♛' : '⚑', -11, 8);
  /* Round stone turret atop the keep. */
  const turretR = king ? 17 : 15;
  ctx.fillStyle='rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(0,-14,turretR+2,turretR+2,0,0,Math.PI*2); ctx.fill();
  const turretGrad = ctx.createRadialGradient(-5,-20,2,0,-14,turretR+3); turretGrad.addColorStop(0,stoneLight); turretGrad.addColorStop(.55,stone); turretGrad.addColorStop(1,stoneDark);
  ctx.fillStyle = turretGrad; ctx.beginPath(); ctx.arc(0,-14,turretR,0,Math.PI*2); ctx.fill(); ctx.strokeStyle=mortar; ctx.lineWidth=1.3; ctx.stroke();
  // Turret crenellation ring.
  const ringTicks = king ? 12 : 10;
  ctx.fillStyle = stoneLight;
  for (let i=0;i<ringTicks;i++){ const a=i*Math.PI*2/ringTicks; ctx.save(); ctx.translate(Math.cos(a)*(turretR-1), -14 + Math.sin(a)*(turretR-1)); ctx.rotate(a); ctx.fillRect(-1.4,-1.4,2.8,2.8); ctx.restore(); }
  // Inner team ring + accent.
  drawCircle(0,-14,king?12:10,color,dark,.9); drawCircle(0,-14,king?5:4,accent,dark,.7);
  /* Cannon barrel aims at target. */
  ctx.save(); ctx.translate(0, -14); ctx.rotate(t.aim || 0);
  // cannon base ring
  drawCircle(0,0,4.5,'#3f4744','#242b28',.8);
  fillRound(2,-3,king ? 25 : 22,6,2,'#46514c'); strokeRound(2,-3,king ? 25 : 22,6,2,'#242b28',.8);
  const barrelEnd = (king ? 25 : 22); drawCircle(2 + barrelEnd,0,3.2,'#2d3834','#3f4744',.8);
  if (t.attackAnim > 0) {
    const muzzleX = 4 + barrelEnd;
    ctx.save(); ctx.globalCompositeOperation='lighter';
    ctx.fillStyle='#fff2a0'; ctx.beginPath(); ctx.arc(muzzleX,0,4.5,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#ffb34d'; ctx.beginPath(); ctx.arc(muzzleX+2,0,6.5,0,Math.PI*2); ctx.fill(); ctx.restore();
  }
  ctx.restore();
  /* Crown (king) / banner (princess) + animated team flag. */
  if (king) {
    ctx.fillStyle = '#ffd66e'; ctx.beginPath();
    ctx.moveTo(-9,-30); ctx.lineTo(-7,-41); ctx.lineTo(-3,-33); ctx.lineTo(0,-44); ctx.lineTo(3,-33); ctx.lineTo(7,-41); ctx.lineTo(9,-30); ctx.closePath(); ctx.fill();
    ctx.strokeStyle='#a77b12'; ctx.lineWidth=.8; ctx.stroke();
    // Jewels.
    ctx.fillStyle='#ff5f7a'; ctx.beginPath(); ctx.arc(0,-31,1.8,0,Math.PI*2); ctx.fill(); ctx.fillStyle='#5ee7ff'; ctx.beginPath(); ctx.arc(-6,-32,1.4,0,Math.PI*2); ctx.fill(); ctx.beginPath(); ctx.arc(6,-32,1.4,0,Math.PI*2); ctx.fill();
  } else {
    ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(0,-30,3.2,0,Math.PI*2); ctx.fill(); ctx.strokeStyle=dark; ctx.lineWidth=.7; ctx.stroke();
  }
  // Team flag on a side pole.
  const poleX = -22; const poleTop = -34;
  drawLine(poleX, 4, poleX, poleTop, '#5e5142', 1.5);
  ctx.fillStyle='#d9c9a3'; ctx.beginPath(); ctx.arc(poleX,poleTop,1.6,0,Math.PI*2); ctx.fill();
  const wave = Math.sin(G.anim * 4 + t.x * .01) * 3;
  ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(poleX, poleTop + 2); ctx.lineTo(poleX + 15 + wave, poleTop + 7); ctx.lineTo(poleX, poleTop + 12); ctx.closePath(); ctx.fill();
  ctx.fillStyle='rgba(255,255,255,.25)'; ctx.beginPath(); ctx.moveTo(poleX,poleTop+2); ctx.lineTo(poleX+15+wave,poleTop+7); ctx.lineTo(poleX,poleTop+7); ctx.closePath(); ctx.fill();
  if (king) { ctx.fillStyle=accent; ctx.font='700 5px system-ui'; ctx.textAlign='center'; ctx.fillText('♛', poleX + 6, poleTop + 7); }
  ctx.restore();

  renderHpBar(t.x, t.y - (king ? 58 : 52), king ? 52 : 44, t.hp, t.maxHp, color);
  if (king && inactive) drawText('спит', t.x, t.y + 39, 8, 'rgba(255,255,255,.65)', 'center', '700');
  else if (t.attackAnim > 0) { ctx.save(); ctx.globalAlpha=.5; drawCircle(t.x, t.y - 14, 22 + (1 - t.attackAnim) * 12, 'rgba(255,255,255,0)', accent, 1); ctx.restore(); }
}

/* ======================= Clash Royale redesign: cards ======================= */
const CARD_EMOJI = {
  knight:'⚔️', archer:'🏹', skeletons:'💀', skeleton_army:'💀', goblins:'👺', goblin_hut:'🛖', musketeer:'🔫', bomber:'💣',
  valkyrie:'🪓', wizard:'🧙', baby_dragon:'🐲', hog_rider:'🐗', ball:'🏐', prince:'🐴', dark_prince:'🐴', golem:'🗿', pekka:'🤖',
  minion_horde:'🦇', witch:'🧙‍♀️', cannon:'💥', graveyard:'⚰️', inferno_tower:'🔥', tesla:'ϟ', zap:'⚡', poison:'☠️', lightning:'🌩️',
  fireball:'🔥', arrows:'🏹', log:'🪵', freeze:'❄️'
};
function cardEmoji(card) { return CARD_EMOJI[card && card.id] || CARD_EMOJI[card && card.icon] || '◆'; }

function drawBigCardIcon(card, x, y, scale = 1, side = 'player') {
  void side;
  ctx.save(); ctx.translate(x,y); ctx.scale(scale,scale);
  // 2.5D platform + drop shadow + highlight (no expensive shadowBlur).
  ctx.fillStyle='rgba(0,0,0,.32)'; ctx.beginPath(); ctx.ellipse(2, 24, 31, 10, 0, 0, Math.PI * 2); ctx.fill();
  const plat=ctx.createLinearGradient(0,-24,0,24); plat.addColorStop(0,'#d9e5ea'); plat.addColorStop(.55,'#8b9a9f'); plat.addColorStop(1,'#4f5e60');
  ctx.fillStyle=plat; ctx.beginPath(); ctx.ellipse(0, 18, 29, 9, 0, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle='rgba(255,255,255,.38)'; ctx.lineWidth=1; ctx.stroke();
  ctx.fillStyle='rgba(255,255,255,.18)'; ctx.beginPath(); ctx.ellipse(-8,12,10,3,-.2,0,Math.PI*2); ctx.fill();
  // Big glossy icon face.
  const face=ctx.createRadialGradient(-8,-12,4,0,0,30); face.addColorStop(0,'#ffffff'); face.addColorStop(.25,'rgba(255,255,255,.55)'); face.addColorStop(1,'rgba(255,255,255,0)'); ctx.fillStyle=face; ctx.beginPath(); ctx.arc(0,-4,27,0,Math.PI*2); ctx.fill();
  drawText(cardEmoji(card),0,-5,38,'#fff','center','900');
  ctx.restore();
}

function renderCardStatsPopup(rect, card) {
  if (!card) return;
  const w=238; const h=132; let x=clamp(rect.x + rect.w / 2 - w / 2, 6, W - w - 6); let y=rect.y - h - 8; if (y < ARENA.y + 4) y = rect.y + rect.h + 6; if (y + h > H - 8) y = H - h - 8;
  ctx.save(); ctx.globalAlpha=.98; fillRound(x,y,w,h,12,'rgba(7,22,50,.98)'); strokeRound(x,y,w,h,12,'#ffd66e',1.5); ctx.restore();
  drawText(card.name + ' · Ур.' + (card.level || 1) + '/16',x+10,y+16,11,'#fff4c7','left','900',w-20);
  let yy=y+34;
  if (card.type === 'spell') {
    drawText('Урон: ' + (card.damage || '—'),x+10,yy,10,'#fff','left','800'); yy+=16;
    drawText('Радиус: ' + (card.radius || card.spellRadius || '—'),x+10,yy,10,'#cfe1d4','left','700'); yy+=16;
    drawText('Тип: заклинание · ' + (card.role || ''),x+10,yy,9,'#9fc4af','left','600',w-20); yy+=16;
  } else {
    drawText('HP: ' + (card.hp || 0) + (card.count > 1 ? ' ×' + card.count : ''),x+10,yy,10,'#8dff9a','left','800'); yy+=16;
    drawText('Урон: ' + (card.damage || 0),x+10,yy,10,'#ff9d8f','left','800'); yy+=16;
    drawText('Атака: ' + (card.hitSpeed || 0) + 'с · Дальность: ' + (card.range || 0),x+10,yy,9.5,'#cfe1d4','left','700',w-20); yy+=15;
    drawText('Скорость: ' + (card.speed || 0) + ' · ' + (TARGET_LABEL[card.targets] || card.targets || ''),x+10,yy,9,'#9fc4af','left','600',w-20); yy+=14;
    if (card.splashRadius) drawText('Сплеш: ' + card.splashRadius,x+10,yy,9,'#ffdf75','left','700');
  }
  if (card.evolutionUnlocked) drawText('🌀 Эволюция · каждое 2-е выставление',x+10,y+h-12,8.5,'#d8b8ff','left','800',w-20);
  if (card.heroic) drawText('🦸 Героизм · постоянный бонус',x+10,y+h-24,8.5,'#ffdf75','left','800',w-20);
}

const RARITY_FRAMES = {
  common:    { outer: '#8d98a5', inner: '#dfe5ea', glow: 'rgba(200,210,220,.35)', bg0: '#223a63', bg1: '#14264a', accent: '#c8d2dc' },
  rare:      { outer: '#ff9d3c', inner: '#ffd29a', glow: 'rgba(255,157,60,.45)', bg0: '#263a63', bg1: '#13254a', accent: '#ffc98a' },
  epic:      { outer: '#bd77ff', inner: '#e3c4ff', glow: 'rgba(189,119,255,.45)', bg0: '#32255f', bg1: '#191338', accent: '#e3c4ff' },
  legendary: { outer: '#ffd766', inner: '#fff0b8', glow: 'rgba(255,215,102,.55)', bg0: '#3a2d5f', bg1: '#181338', accent: '#fff0b8', rainbow: true }
};

function rarityInfo(card) {
  const { RARITIES } = window.DaunCards || { RARITIES: {} };
  const base = RARITIES[card.rarity] || RARITIES.common || {};
  const frame = RARITY_FRAMES[card.rarity] || RARITY_FRAMES.common;
  return { ...base, ...frame };
}

function rarityStroke(card, x, y, w, h, selected) {
  const info = rarityInfo(card);
  if (info.rainbow) {
    const phase = Math.floor(G.anim * 4) % 5;
    const colors = ['#ffd766', '#ff5f7a', '#bd77ff', '#5ee7ff', '#8dff9a', '#ffd766'];
    const shifted = ctx.createLinearGradient(x + Math.sin(G.anim * 2) * 6, y, x + w, y + h);
    for (let i = 0; i <= 6; i++) shifted.addColorStop(i / 6, colors[(i + phase) % 6]);
    return shifted;
  }
  return selected ? '#ffe27b' : info.outer || '#a8b2bb';
}

/* ---- Unified card face: one renderer shared by the battle hand,
   the «Колода» / «Коллекция» menu tabs and previews. ---------- */
const MAX_CARD_LEVEL = (DaunUI && DaunUI.MAX_CARD_LEVEL) || 16;

/* Elixir cost shown as a droplet (purple elixir + gold trim + number). */
function drawElixirDroplet(x, y, value, size = 11) {
  const r = size;
  ctx.save();
  // Drop shadow.
  ctx.fillStyle='rgba(0,0,0,.28)';
  ctx.beginPath(); ctx.arc(x + 1, y + 1.5, r * .55, 0, Math.PI * 2); ctx.fill();
  // Teardrop body.
  const grad = ctx.createLinearGradient(x, y - r * 1.15, x, y + r);
  grad.addColorStop(0, '#e9c6ff'); grad.addColorStop(.45, '#a24dff'); grad.addColorStop(1, '#5d1fb8');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(x, y - r * 1.18);
  ctx.quadraticCurveTo(x + r * 1.06, y - r * .28, x + r * .92, y + r * .16);
  ctx.quadraticCurveTo(x + r * .76, y + r * .96, x, y + r);
  ctx.quadraticCurveTo(x - r * .76, y + r * .96, x - r * .92, y + r * .16);
  ctx.quadraticCurveTo(x - r * 1.06, y - r * .28, x, y - r * 1.18);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#ffd766'; ctx.lineWidth = 1.1; ctx.stroke();
  // Glossy shine.
  ctx.fillStyle='rgba(255,255,255,.55)';
  ctx.beginPath(); ctx.ellipse(x - r * .32, y - r * .28, r * .22, r * .34, -0.4, 0, Math.PI * 2); ctx.fill();
  // Cost number.
  ctx.fillStyle = '#fff'; ctx.font = '900 ' + Math.round(r * .95) + 'px system-ui'; ctx.textAlign='center'; ctx.textBaseline='middle';
  ctx.fillText(String(value), x, y + r * .14, r * 1.3);
  ctx.restore();
}

function renderUnifiedCard(rect, cardId, opts = {}) {
  const baseCard = CARDS[cardId]; if (!baseCard) return;
  const card = ((DaunUI && DaunUI.getScaledCard(cardId)) || baseCard); if (!card) return;
  const selected = !!opts.selected || G.selected === cardId; const preview = !!opts.preview;
  const x=rect.x,y=rect.y,w=rect.w,h=rect.h; const info = rarityInfo(card); const radius = 10;
  const evolution = !!(DaunUI && DaunUI.isEvolutionUnlocked && DaunUI.isEvolutionUnlocked(cardId));
  const heroic = !!(DaunUI && DaunUI.isHeroic && DaunUI.isHeroic(cardId));
  const shownCard = { ...card, evolutionUnlocked: evolution, heroic };
  const unlocked = opts.unlocked != null ? !!opts.unlocked
    : (DaunUI && DaunUI.isCardUnlocked ? !!DaunUI.isCardUnlocked(cardId) : true);
  const affordable = preview ? true
    : opts.affordable != null ? !!opts.affordable
    : (G.state === 'menu' ? true : canAfford('player', cardId));
  let alpha = preview ? .88 : affordable ? 1 : .55;
  if (!unlocked) alpha *= .55;
  ctx.save(); ctx.globalAlpha = alpha;
  const bg=ctx.createLinearGradient(x,y,x,y+h); bg.addColorStop(0, selected ? '#2d5a9e' : info.bg0); bg.addColorStop(1, selected ? '#1a3568' : info.bg1);
  fillRound(x,y,w,h,radius,bg);
  // Glossy top + inner frame + rarity.
  ctx.save(); roundPath(x,y,w,h,radius); ctx.clip(); ctx.fillStyle='rgba(255,255,255,.14)'; ctx.fillRect(x,y,w,7); ctx.fillStyle='rgba(255,255,255,.07)'; ctx.fillRect(x,y+h-12,w,12); ctx.restore();
  const frameColor = rarityStroke(card, x, y, w, h, selected);
  strokeRound(x,y,w,h,radius,frameColor,selected ? 3 : 2);
  ctx.save(); ctx.strokeStyle = info.rainbow ? 'rgba(255,240,184,.55)' : 'rgba(255,255,255,.22)'; ctx.lineWidth=.8; roundPath(x+3,y+3,w-6,h-6,radius-3); ctx.stroke(); ctx.restore();
  /* Elixir cost droplet. */
  drawElixirDroplet(x+14, y+14, card.cost || 0, 11);
  /* Evolution / Heroism indicator. */
  if (evolution || heroic || !unlocked) {
    const bx=x+w-13; const by=y+14;
    if (evolution || heroic) {
      drawCircle(bx,by,10, evolution ? '#7c4dbb' : '#b58a12', heroic ? '#ffd66e' : '#d8b8ff',1); drawText(evolution && heroic ? '🌀' : evolution ? '🌀' : '🦸',bx,by,10,'#fff','center','900');
      if (evolution && heroic) { drawCircle(bx-11,by+11,8,'#b58a12','#ffd66e',1); drawText('🦸',bx-11,by+11,8,'#fff','center','900'); }
    } else if (!unlocked) {
      drawCircle(bx,by,10,'#1b2a44','#ffd766',1); drawText('🔒',bx,by,8,'#ffdf8b','center','900');
    }
  }
  /* Big 2.5D unit / spell icon. */
  drawBigCardIcon(card,x+w/2,y+Math.round(h * .48),.86);
  /* Card name; all detailed stats live in press/hold + card info. */
  drawText(shortenText(card.name,15),x+w/2,y+h-30,10.5,'#fff8e7','center','800',w-12);
  /* Level bar at bottom. */
  const level = clamp(Math.floor(+card.level || 1), 1, MAX_CARD_LEVEL);
  const barX = x + 8; const barY = y + h - 12; const barW = w - 16; const barH = 5;
  const pct = clamp(level / MAX_CARD_LEVEL, 0, 1);
  fillRound(barX, barY, barW, barH, barH/2, 'rgba(4,12,30,.85)');
  if (pct > 0) {
    fillRound(barX + .5, barY + .5, Math.max(1, (barW - 1) * pct), barH - 1, (barH - 1)/2, '#ffd66e');
    ctx.save(); ctx.globalAlpha = .35; fillRound(barX + .5, barY + .5, Math.max(1, (barW - 1) * pct), (barH - 1) * .45, .5, '#fff'); ctx.restore();
  }
  ctx.save(); ctx.strokeStyle = info.accent ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.22)'; ctx.lineWidth = .6; roundPath(barX, barY, barW, barH, barH/2); ctx.stroke(); ctx.restore();
  if (!affordable && !preview && G.state === 'playing') drawCircle(x+w-10,y+h-10,3,'#ff8578');
  if (!preview && G.holdCardId === cardId) renderCardStatsPopup(rect, shownCard);
  ctx.restore();
}

function renderCardSlot(rect, cardId, opts = {}) { renderUnifiedCard(rect, cardId, opts); }

/* ======================= Clash Royale redesign: 3D buttons ======================= */
function renderButton(id,x,y,w,h,label,sub=null) {
  const hovered=G.hover && G.hover.x>=x&&G.hover.x<=x+w&&G.hover.y>=y&&G.hover.y<=y+h;
  const lift = hovered ? 1 : 0; const radius=Math.min(14,h/3);
  /* Bottom shadow + dark base for chunky 3D (no shadowBlur in hot loop). */
  fillRound(x,y + h*0.14 + lift + 3,w,h - h*0.14,radius,'rgba(0,0,0,.38)');
  fillRound(x, y + 3 + lift, w, h - 3, radius, hovered ? '#8a5c0d' : '#6e450b');
  /* Face gradient. */
  const grad=ctx.createLinearGradient(x,y - lift,x,y+h - lift);
  grad.addColorStop(0, hovered?'#ffeaa8':'#ffd97a');
  grad.addColorStop(.45, hovered?'#ffd76a':'#f5c75e');
  grad.addColorStop(1, hovered?'#e8a92e':'#d79432');
  fillRound(x,y - lift,w,h - 4,radius,grad);
  /* Inner highlight + lower inner shade + outer gold border. */
  ctx.save(); roundPath(x + .5, y - lift + .5, w - 1, h - 4.5, radius - .5); ctx.clip();
  ctx.fillStyle='rgba(255,255,255,.38)'; ctx.fillRect(x,y - lift,w,(h - 4)*.32);
  ctx.fillStyle='rgba(120,70,5,.18)'; ctx.fillRect(x,y - lift + (h - 4)*.68,w,(h - 4)*.32);
  // Shine sweep.
  const sweep = ((G.anim * .55 + x * .002 + y * .002) % 1); const sx = x - w*.4 + sweep * (w * 1.8);
  ctx.globalAlpha=.30; ctx.fillStyle='#ffffff'; ctx.fillRect(sx,y - lift - 4,w*.22,h + 8); ctx.restore();
  strokeRound(x,y - lift,w,h - 4,radius, hovered ? '#fff4c4' : '#fff0b3', hovered ? 2 : 1.5);
  /* Inner border. */
  ctx.save(); ctx.strokeStyle='rgba(120,70,5,.35)'; ctx.lineWidth=.8; roundPath(x + 2.5, y - lift + 2.5, w - 5, h - 9.5, radius - 2); ctx.stroke(); ctx.restore();
  /* Label with inset shadow. */
  const cy = y - lift + (h - 4)/2 - (sub ? 8 : 0); const cx = x + w/2;
  const lsize = Math.min(16, h * .32); const ssize = 8;
  drawText(label,cx + 1, (sub ? y - lift + h/2 - 7 : cy) + 1, lsize,'rgba(255,244,179,.65)','center','900',w - 14);
  drawText(label,cx, sub ? y - lift + h/2 - 7 : cy, lsize,'#2d1a04','center','900',w - 14);
  if (sub) { drawText(sub,cx + 1, y - lift + h/2 + 12 + 1, ssize,'rgba(255,244,179,.5)','center','700',w - 14); drawText(sub,cx, y - lift + h/2 + 12, ssize,'#4c4c3c','center','700',w - 14); }
  G.buttons.push({id,x,y,w,h});
}

/* ======================= Clash Royale redesign: ornate chests ======================= */
function drawChest(x, y, w, h, palette, type, opts = {}) {
  /* Procedural ornate treasure chest: shadowed body, lid, metal trim, lock,
     rivets, ribbon, sparkles. palette = { color, dark }. */
  const color = (palette && palette.color) || '#c7d3dc'; const dark = (palette && palette.dark) || '#596873';
  const lid = color; const wood = '#7a4a24'; const woodDark = '#4d2c14'; const metal = color; const metalDark = dark;
  ctx.save(); ctx.translate(x, y);
  // Shadow.
  ctx.fillStyle='rgba(0,0,0,.30)'; ctx.beginPath(); ctx.ellipse(0, h * .46, w * .52, h * .16, 0, 0, Math.PI*2); ctx.fill();
  const cw = w * .82; const ch = h * .58; const cx = -cw/2; const cy = -ch * .1;
  // Body.
  const bodyGrad = ctx.createLinearGradient(cx, cy, cx, cy + ch); bodyGrad.addColorStop(0, '#8a5a30'); bodyGrad.addColorStop(.5, wood); bodyGrad.addColorStop(1, woodDark);
  fillRound(cx, cy + ch * .30, cw, ch * .70, 4, bodyGrad);
  ctx.strokeStyle = woodDark; ctx.lineWidth = 1.2; roundPath(cx, cy + ch * .30, cw, ch * .70, 4); ctx.stroke();
  // Body planks.
  ctx.strokeStyle = 'rgba(0,0,0,.22)'; ctx.lineWidth=.7; for (let i=1;i<3;i++){ const py = cy + ch * .30 + (ch * .70) * i / 3; ctx.beginPath(); ctx.moveTo(cx + 2, py); ctx.lineTo(cx + cw - 2, py); ctx.stroke(); }
  // Lid.
  const lidGrad = ctx.createLinearGradient(cx, cy - ch * .2, cx, cy + ch * .35); lidGrad.addColorStop(0, '#a06a38'); lidGrad.addColorStop(1, woodDark);
  ctx.fillStyle = lidGrad; ctx.beginPath(); ctx.moveTo(cx - 1, cy + ch * .32); ctx.quadraticCurveTo(cx + cw/2, cy - ch * .42, cx + cw + 1, cy + ch * .32); ctx.lineTo(cx + cw, cy + ch * .36); ctx.quadraticCurveTo(cx + cw/2, cy - ch * .12, cx, cy + ch * .36); ctx.closePath(); ctx.fill(); ctx.strokeStyle=woodDark; ctx.lineWidth=1.2; ctx.stroke();
  // Metal trim bands + corner guards.
  ctx.strokeStyle = metal; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(cx, cy + ch * .32); ctx.lineTo(cx + cw, cy + ch * .32); ctx.stroke();
  ctx.strokeStyle = metalDark; ctx.lineWidth=.8; ctx.beginPath(); ctx.moveTo(cx, cy + ch * .32); ctx.lineTo(cx + cw, cy + ch * .32); ctx.stroke();
  ctx.strokeStyle = metal; ctx.lineWidth=1.8; ctx.beginPath(); ctx.moveTo(cx, cy + ch); ctx.lineTo(cx + cw, cy + ch); ctx.stroke();
  // Vertical trim.
  ctx.strokeStyle = metal; ctx.lineWidth=1.6; ctx.beginPath(); ctx.moveTo(cx + cw * .22, cy + ch * .3); ctx.lineTo(cx + cw * .22, cy + ch); ctx.stroke(); ctx.beginPath(); ctx.moveTo(cx + cw * .78, cy + ch * .3); ctx.lineTo(cx + cw * .78, cy + ch); ctx.stroke();
  // Corner rivets.
  ctx.fillStyle = metalDark; for (const [rx, ry] of [[cx + 3, cy + ch * .42],[cx + cw - 3, cy + ch * .42],[cx + 3, cy + ch - 4],[cx + cw - 3, cy + ch - 4]]) { ctx.beginPath(); ctx.arc(rx, ry, 1.4, 0, Math.PI*2); ctx.fill(); ctx.strokeStyle=metal; ctx.lineWidth=.5; ctx.stroke(); }
  // Center lock.
  const lockW = w * .14; const lockX = -lockW/2; const lockY = cy + ch * .28;
  ctx.fillStyle = metalDark; fillRound(lockX - 1, lockY - 1, lockW + 2, h * .16 + 2, 3, metalDark);
  const lockGrad = ctx.createLinearGradient(lockX, lockY, lockX + lockW, lockY + h * .14); lockGrad.addColorStop(0, '#ffffff'); lockGrad.addColorStop(.4, metal); lockGrad.addColorStop(1, metalDark);
  fillRound(lockX, lockY, lockW, h * .14, 3, lockGrad);
  ctx.fillStyle='rgba(60,40,10,.8)'; ctx.beginPath(); ctx.arc(0, lockY + h * .06, 1.6, 0, Math.PI*2); ctx.fill(); ctx.fillRect(-.7, lockY + h * .06, 1.4, h * .04);
  // Ribbon bow on top.
  ctx.fillStyle = type === 'magic' ? '#a78bff' : metal; 
  ctx.beginPath(); ctx.moveTo(0, cy + ch * .30); ctx.lineTo(-6, cy + ch * .18); ctx.lineTo(-4, cy + ch * .30); ctx.lineTo(-6, cy + ch * .40); ctx.lineTo(0, cy + ch * .32); ctx.lineTo(6, cy + ch * .40); ctx.lineTo(4, cy + ch * .30); ctx.lineTo(6, cy + ch * .18); ctx.closePath(); ctx.fill();
  // Sparkles (glowing for magic).
  const sparkles = type === 'magic' ? 6 : type === 'gold' ? 4 : 3;
  const pulse = .5 + .5 * Math.sin(G.anim * 3 + x);
  for (let i = 0; i < sparkles; i++) { const a = G.anim * .8 + i * (Math.PI * 2 / sparkles); const r = (cw * .5 + 3); const sx = Math.cos(a) * r; const sy = cy + ch * .3 + Math.sin(a) * h * .25; const ss = 1 + pulse * 1.4; ctx.save(); ctx.globalAlpha = .5 + pulse * .4; ctx.fillStyle = '#fff7d0'; ctx.beginPath(); ctx.arc(sx, sy, ss, 0, Math.PI*2); ctx.fill(); ctx.restore(); }
  ctx.restore(); void lid; void opts;
}

/* Re-register drawChest for the menu renderer. */
(function exposeChest(){ /* drawChest is a hoisted function declaration */ })();


