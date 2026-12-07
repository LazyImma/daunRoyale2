'use strict';

/* Server-authoritative Daun Royale match engine.
 * Ports the client combat simulation (game.js) to run headless on the server.
 * Sides are 'player' / 'enemy'; per-client snapshots are renamed to the
 * recipient's perspective ('player' = you, 'enemy' = opponent). */

const { CARDS, CARD_IDS, SUMMON_TOKENS, STARTER_CARDS } = require('./cards-load.js');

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

function otherSide(side) { return side === 'player' ? 'enemy' : 'player'; }
function sideSign(side) { return side === 'player' ? 1 : -1; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }
function rand(a, b) { return a + Math.random() * (b - a); }
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function distXY(x1, y1, x2, y2) { return Math.hypot(x1 - x2, y1 - y2); }
function r2(v) { return Math.round((v || 0) * 100) / 100; }

function shuffled(values) {
  const a = values.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ---------------- scaling ---------------- */
const MAX_CARD_LEVEL = 16;
const MAX_TOWER_LEVEL = 16;
const EVOLUTION_STAT_BONUS = 1.18;
const HEROIC_STAT_BONUS = 1.12;

function levelScale(level) { return 1 + (Math.max(1, level) - 1) * 0.12; }
function roundStat(value, factor) { return value ? Math.round(value * factor) : value; }

function levelOf(m, side, cardId) {
  const levels = m.levels[side] || {};
  return Math.max(1, Math.min(MAX_CARD_LEVEL, Math.floor(+levels[cardId] || 1)));
}

function leveledCard(m, side, cardId, evolution = false) {
  const card = CARDS[cardId];
  if (!card) return null;
  let factor = levelScale(levelOf(m, side, cardId));
  const heroic = !!(m.heroic && m.heroic[side] && m.heroic[side][cardId]);
  if (heroic) factor *= HEROIC_STAT_BONUS;
  if (evolution) factor *= EVOLUTION_STAT_BONUS;
  const out = { ...card, evolution: !!evolution, heroic };
  if (card.type === 'unit') {
    out.hp = roundStat(card.hp, factor);
    out.damage = roundStat(card.damage, factor);
    if (card.infernoMaxDamage) out.infernoMaxDamage = roundStat(card.infernoMaxDamage, factor);
  } else if (card.type === 'spell') {
    out.damage = roundStat(card.damage, factor);
    if (card.poisonDps) out.poisonDps = roundStat(card.poisonDps, factor);
  }
  out.level = levelOf(m, side, cardId);
  return out;
}

/* ---------------- match creation ---------------- */

function sanitizeDeckList(value, fallback) {
  const seen = new Set(); const out = [];
  const list = Array.isArray(value) ? value : [];
  for (const id of list) {
    if (!CARDS[id] || seen.has(id)) continue;
    seen.add(id); out.push(id);
    if (out.length >= 8) break;
  }
  if (!out.length) {
    for (const id of fallback || STARTER_CARDS || []) { if (CARDS[id] && !seen.has(id)) { out.push(id); seen.add(id); } if (out.length >= 8) break; }
  }
  for (const id of CARD_IDS) { if (out.length >= 8) break; if (!seen.has(id)) { out.push(id); seen.add(id); } }
  return out.slice(0, 8);
}

function makeTowers(m) {
  const list = [];
  function tower(side, type, lane, x, y, hp, damage, range, hitSpeed) {
    const towerLevel = Math.max(1, Math.min(MAX_TOWER_LEVEL, Math.floor(+m.towerLevels[side] || 1)));
    const scale = 1 + (towerLevel - 1) * 0.10;
    const scaledHp = Math.round(hp * scale); const scaledDamage = Math.round(damage * scale);
    list.push({
      id: m.nextId++, kind: 'tower', towerType: type, type,
      side, lane, x, y, hp: scaledHp, maxHp: scaledHp, damage: scaledDamage, range, hitSpeed,
      radius: type === 'king' ? 34 : 28, targets: 'any', cooldown: 0.3, freezeTimer: 0,
      attackAnim: 0, hitFlash: 0, aim: side === 'player' ? -Math.PI / 2 : Math.PI / 2,
      active: type === 'king' ? false : true, spawnAnim: 0, dead: false, towerLevel
    });
  }
  tower('enemy', 'princess', 'left', ARENA.x + 78, ARENA.y + 158, 1200, 92, 195, 0.8);
  tower('enemy', 'princess', 'right', ARENA.x + ARENA.w - 78, ARENA.y + 158, 1200, 92, 195, 0.8);
  tower('enemy', 'king', 'center', ARENA_MID_X, ARENA.y + 68, 2500, 105, 155, 1.0);
  tower('player', 'princess', 'left', ARENA.x + 78, ARENA.y + ARENA.h - 158, 1200, 92, 195, 0.8);
  tower('player', 'princess', 'right', ARENA.x + ARENA.w - 78, ARENA.y + ARENA.h - 158, 1200, 92, 195, 0.8);
  tower('player', 'king', 'center', ARENA_MID_X, ARENA.y + ARENA.h - 68, 2500, 105, 155, 1.0);
  m.entities.push(...list);
}

function createMatch(options = {}) {
  const progressPlayer = options.progressPlayer || {};
  const progressEnemy = options.progressEnemy || {};
  const m = {
    id: options.id || ('match_' + Math.random().toString(36).slice(2, 10)),
    type: options.type || 'ranked',          // 'ranked' | 'bot' | 'friendly'
    friendly: !!options.friendly,
    state: 'playing',
    time: 0, timeLeft: MATCH_SECONDS, anim: 0,
    elixir: { player: START_ELIXIR, enemy: START_ELIXIR },
    elixirAcc: { player: 0, enemy: 0 },
    entities: [], projectiles: [], effects: [], particles: [], floaters: [], zones: [],
    scheduledArrowImpacts: [],
    levels: {
      player: (progressPlayer.cardLevels && typeof progressPlayer.cardLevels === 'object') ? progressPlayer.cardLevels : {},
      enemy: (progressEnemy.cardLevels && typeof progressEnemy.cardLevels === 'object') ? progressEnemy.cardLevels : {}
    },
    towerLevels: {
      player: Math.max(1, Math.min(MAX_TOWER_LEVEL, Math.floor(+progressPlayer.towerLevel || 1))),
      enemy: Math.max(1, Math.min(MAX_TOWER_LEVEL, Math.floor(+progressEnemy.towerLevel || 1)))
    },
    /* Evolution + Heroism per side. */
    evolutions: {
      player: (progressPlayer.evolutions && typeof progressPlayer.evolutions === 'object') ? progressPlayer.evolutions : {},
      enemy: (progressEnemy.evolutions && typeof progressEnemy.evolutions === 'object') ? progressEnemy.evolutions : {}
    },
    heroic: {
      player: (progressPlayer.heroic && typeof progressPlayer.heroic === 'object') ? progressPlayer.heroic : {},
      enemy: (progressEnemy.heroic && typeof progressEnemy.heroic === 'object') ? progressEnemy.heroic : {}
    },
    deployCounts: { player: {}, enemy: {} },
    cycles: { player: [], enemy: [] },
    actions: { player: [], enemy: [] },
    activeDeck: { player: [], enemy: [] },
    nextId: 1,
    aiTimer: 0.8, aiMode: 0,
    winner: null, resultReason: '', shake: 0,
    onEnd: typeof options.onEnd === 'function' ? options.onEnd : null
  };
  const playerDeck = sanitizeDeckList(options.deckPlayer, STARTER_CARDS);
  const enemyDeck = sanitizeDeckList(options.deckEnemy, shuffled(CARD_IDS).slice(0, 8));
  m.activeDeck.player = playerDeck.slice();
  m.activeDeck.enemy = enemyDeck.slice();
  m.cycles.player = shuffled(playerDeck);
  m.cycles.enemy = shuffled(enemyDeck);
  makeTowers(m);
  return m;
}

/* ---------------- combat primitives ---------------- */

function alive(e) { return e && !e.dead && e.hp > 0; }
function targetable(e) { return alive(e); }
function canTarget(attackerTargets, target) {
  if (!alive(target)) return false;
  if (target.kind === 'unit' && target.flying) return attackerTargets === 'any' || attackerTargets === 'air';
  if (attackerTargets === 'buildings') return target.kind !== 'unit';
  if (attackerTargets === 'air') return !!target.flying;
  return true;
}
function inAttackRange(u, target) { return dist(u, target) - target.radius <= u.range; }
function kingOf(m, side) { return m.entities.find(e => e.kind === 'tower' && e.type === 'king' && e.side === side); }
function princesses(m, side) { return m.entities.filter(e => alive(e) && e.kind === 'tower' && e.type === 'princess' && e.side === side); }
function towers(m, side) { return m.entities.filter(e => e.kind === 'tower' && e.side === side); }
function towerScore(m, side) {
  const opponent = otherSide(side);
  return towers(m, opponent).filter(e => e.dead || e.hp <= 0).length;
}

function emitParticles(m, x, y, color, count = 5) {
  for (let i = 0; i < count; i++) {
    const a = rand(0, Math.PI * 2);
    const speed = rand(25, 95);
    m.particles.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 20, t: 0, duration: rand(0.3, 0.65), color, size: rand(1.5, 3.5) });
  }
  if (m.particles.length > 250) m.particles.splice(0, m.particles.length - 250);
}

function sideColorName(side) { return side === 'player' ? '#287fd4' : '#d64b45'; }

function takeDamage(m, target, amount, sourceSide = null) {
  if (!alive(target) || amount <= 0) return;
  target.hp = Math.max(0, target.hp - amount);
  target.hitFlash = 0.16;
  if (target.kind === 'tower' && target.type === 'king') target.active = true;
  m.floaters.push({ x: target.x + rand(-8, 8), y: target.y - target.radius - 4, text: '-' + Math.round(amount), t: 0, duration: 0.75, color: '#ffd3cf' });
  if (m.floaters.length > 80) m.floaters.shift();
  if (Math.random() < 0.18) emitParticles(m, target.x, target.y, target.kind === 'tower' ? '#e8dcc3' : '#ff725f', 3);
  if (target.hp <= 0) {
    target.dead = true; target.hp = 0;
    emitParticles(m, target.x, target.y, sideColorName(target.side), 12);
    m.effects.push({ type: 'explosion', x: target.x, y: target.y, radius: target.radius * 1.5, t: 0, duration: 0.5, color: '#ffc27a' });
    m.shake = Math.min(8, m.shake + (target.kind === 'tower' ? 5 : 1.5));
    if (target.kind === 'tower' && target.type === 'princess') {
      const king = kingOf(m, target.side);
      if (king && alive(king)) king.active = true;
    }
  }
}

function endMatch(m, winner, reason) {
  if (m.state !== 'playing') return;
  m.state = 'ended'; m.winner = winner; m.resultReason = reason || ''; m.timeLeft = Math.max(0, m.timeLeft);
  if (m.onEnd) { try { m.onEnd(m); } catch (err) { console.error('[match] onEnd error:', err); } }
}

function checkGameEnd(m) {
  if (m.state !== 'playing') return;
  const playerKing = kingOf(m, 'player');
  const enemyKing = kingOf(m, 'enemy');
  if (enemyKing && !alive(enemyKing)) { endMatch(m, 'player', 'Главная башня противника разрушена!'); return; }
  if (playerKing && !alive(playerKing)) { endMatch(m, 'enemy', 'Ваша главная башня разрушена.'); return; }
  if (m.timeLeft <= 0) {
    const scoreP = towerScore(m, 'player');
    const scoreE = towerScore(m, 'enemy');
    let winner = 'draw'; let reason = 'Ничья: у обеих сторон одинаковые потери.';
    if (scoreP > scoreE) { winner = 'player'; reason = `Победа по башням ${scoreP}:${scoreE}.`; }
    else if (scoreE > scoreP) { winner = 'enemy'; reason = `Поражение по башням ${scoreE}:${scoreP}.`; }
    else {
      const hpP = towers(m, 'player').reduce((n, t) => n + Math.max(0, t.hp), 0);
      const hpE = towers(m, 'enemy').reduce((n, t) => n + Math.max(0, t.hp), 0);
      if (hpP > hpE) { winner = 'player'; reason = 'Победа: суммарное HP башен выше.'; }
      else if (hpE > hpP) { winner = 'enemy'; reason = 'Поражение: суммарное HP башен ниже.'; }
    }
    endMatch(m, winner, reason);
  }
}

/* ---------------- card cycle ---------------- */
function handOf(m, side) { return m.cycles[side].slice(0, 4); }
function nextCardOf(m, side) { return m.cycles[side][4] || null; }
function canAfford(m, side, cardId) {
  const card = CARDS[cardId];
  const elixir = m.elixir[side];
  return !!card && elixir + 0.0001 >= card.cost;
}
function takeElixir(m, side, amount) { m.elixir[side] = Math.max(0, m.elixir[side] - amount); }
function recycleCard(m, side, cardId) {
  const queue = m.cycles[side];
  let index = queue.indexOf(cardId);
  if (index < 0 || index >= 4) return;
  queue.splice(index, 1); queue.push(cardId);
}

/* ---------------- deployment ---------------- */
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

function expandedDeploymentDepth() { return (RIVER_TOP - ARENA.y) / 3; }
function enemyPrincessDestroyed(m, side, lane) {
  const enemySide = otherSide(side);
  return m.entities.some(t => t.kind === 'tower' && t.type === 'princess' && t.side === enemySide && t.lane === lane && !alive(t));
}
function canDeployInExpandedEnemyZone(m, side, x, y) {
  const lane = x < ARENA_MID_X ? 'left' : 'right';
  if (!enemyPrincessDestroyed(m, side, lane)) return false;
  let inExpansion;
  if (side === 'player') inExpansion = y >= RIVER_TOP - expandedDeploymentDepth() && y < RIVER_TOP;
  else inExpansion = y > RIVER_BOTTOM && y <= RIVER_BOTTOM + expandedDeploymentDepth();
  const inSide = lane === 'left' ? x <= ARENA_MID_X : x >= ARENA_MID_X;
  return inExpansion && inSide;
}

function validDeploy(m, side, card, x, y) {
  if (!card || !isInsideArena(x, y, card.type === 'spell' ? 5 : (card.radius || 12))) return false;
  if (card.type === 'spell') return true;
  const riverCut = RIVER_CENTER;
  const expanded = canDeployInExpandedEnemyZone(m, side, x, y);
  if (inRiver(x, y)) return false;
  if (side === 'player') { if (!expanded && y <= riverCut + 8) return false; }
  else { if (!expanded && y >= riverCut - 8) return false; }
  for (const t of m.entities) {
    if (!alive(t) || (t.kind !== 'tower' && t.kind !== 'building')) continue;
    if (distXY(x, y, t.x, t.y) < t.radius + (card.radius || 12) * 0.65) return false;
  }
  return true;
}

function clampSpellPoint(x, y) {
  return { x: clamp(x, ARENA.x + 8, ARENA.x + ARENA.w - 8), y: clamp(y, ARENA.y + 8, ARENA.y + ARENA.h - 8) };
}

/* ---------------- spawning ---------------- */
function spawnUnit(m, side, card, x, y, index = 0, count = 1) {
  const angle = count > 1 ? (Math.PI * 2 * index / count) + 0.35 : 0;
  const spread = count > 1 ? (card.unitType === 'minion' ? 25 : 20) : 0;
  let sx = clamp(x + Math.cos(angle) * spread, ARENA.x + card.radius + 3, ARENA.x + ARENA.w - card.radius - 3);
  let sy = clamp(y + Math.sin(angle) * spread, ARENA.y + card.radius + 3, ARENA.y + ARENA.h - card.radius - 3);
  const expanded = canDeployInExpandedEnemyZone(m, side, x, y);
  if (expanded) {
    if (side === 'player') {
      const lower = RIVER_TOP - expandedDeploymentDepth() + card.radius + 2;
      const upper = RIVER_TOP - card.radius - 2;
      if (lower <= upper) sy = clamp(sy, lower, upper); else sy = upper;
    } else {
      const lower = RIVER_BOTTOM + card.radius + 2;
      const upper = RIVER_BOTTOM + expandedDeploymentDepth() - card.radius - 2;
      if (lower <= upper) sy = clamp(sy, lower, upper); else sy = lower;
    }
  } else if (side === 'player') sy = Math.max(sy, RIVER_BOTTOM + card.radius + 2);
  else sy = Math.min(sy, RIVER_TOP - card.radius - 2);
  sx = clamp(sx, ARENA.x + card.radius + 3, ARENA.x + ARENA.w - card.radius - 3);

  const isBuilding = card.kind === 'building';
  const unit = {
    id: m.nextId++, kind: isBuilding ? 'building' : 'unit', type: card.unitType, unitType: card.unitType,
    cardId: card.id || null, side, x: sx, y: sy, hp: card.hp, maxHp: card.hp,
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
  m.entities.push(unit);
}

function spawnToken(m, side, tokenType, x, y, index = 0, count = 1, sourceUnit = null) {
  const tokenSource = SUMMON_TOKENS[tokenType]; if (!tokenSource) return;
  const token = { ...tokenSource, id: 'summon_' + tokenType, type: 'unit', kind: 'unit' };
  if (sourceUnit && sourceUnit.cardId) {
    const level = levelOf(m, side, sourceUnit.cardId); const scale = 1 + (Math.max(1, level) - 1) * 0.12;
    token.hp = Math.round(token.hp * scale); token.damage = Math.round(token.damage * scale);
  }
  spawnUnit(m, side, token, x, y, index, count);
}

/* ---------------- spells ---------------- */
function enemiesInRadius(m, side, x, y, radius) {
  return m.entities.filter(e => alive(e) && e.side !== side && distXY(x, y, e.x, e.y) - (e.radius || 0) <= radius);
}
function aoeDamage(m, x, y, radius, damage, side) {
  for (const e of enemiesInRadius(m, side, x, y, radius)) takeDamage(m, e, damage, side);
  m.effects.push({ type: 'explosion', x, y, radius, t: 0, duration: 0.55, color: '#ffb34d' });
  emitParticles(m, x, y, '#ffb34d', 14);
}
function applyFreeze(m, side, x, y, radius, duration) {
  for (const e of enemiesInRadius(m, side, x, y, radius)) e.freezeTimer = Math.max(e.freezeTimer || 0, duration);
  m.effects.push({ type: 'freeze', x, y, radius, t: 0, duration: Math.min(0.6, duration), color: '#8fd8ff' });
  emitParticles(m, x, y, '#b8ecff', 12);
}
function castFireball(m, side, x, y, card) {
  const pos = clampSpellPoint(x, y);
  m.projectiles.push({
    type: 'fireball', mode: 'point', side, x: pos.x, y: Math.max(ARENA.y - 20, pos.y - 300), targetX: pos.x, targetY: pos.y,
    targetId: null, speed: 640, damage: card.damage || 0, splashRadius: card.radius || card.spellRadius || 100, angle: Math.PI / 2, t: 0
  });
}
function castArrows(m, side, x, y, card) {
  const pos = clampSpellPoint(x, y); const radius = card.radius || card.spellRadius || 135; const count = 16;
  m.effects.push({ type: 'arrowRain', x: pos.x, y: pos.y, radius, t: 0, duration: 0.48 });
  for (let i = 0; i < count; i++) {
    const a = rand(0, Math.PI * 2); const r = Math.sqrt(Math.random()) * radius;
    m.particles.push({ x: pos.x + Math.cos(a) * r * 0.3, y: pos.y - 260 + Math.random() * 40, vx: 0, vy: 300, t: -Math.random() * 0.15, duration: 0.5, color: '#f7e3a1', size: 1.5 });
  }
  m.effects.push({ type: 'arrowsImpact', x: pos.x, y: pos.y, radius, t: -0.22, duration: 0.3 });
  m.scheduledArrowImpacts.push({ at: m.time + 0.22, side, x: pos.x, y: pos.y, damage: card.damage || 0, radius });
}
function castPoison(m, side, x, y, card) {
  const radius = card.radius || card.spellRadius || 110;
  m.zones.push({ type: 'poison', side, x, y, radius, duration: card.poisonDuration || 8, t: 0, tick: 0, dps: card.poisonDps || card.damage || 60 });
  m.effects.push({ type: 'poison', x, y, radius, t: 0, duration: 0.55, color: '#87d95a' });
}
function castLightning(m, side, x, y, card) {
  const radius = card.radius || card.spellRadius || 110; const damage = card.damage || 0;
  const targets = enemiesInRadius(m, side, x, y, radius).sort((a, b) => (b.hp || 0) - (a.hp || 0)).slice(0, card.strikeCount || 3);
  if (targets.length) {
    for (const target of targets) { takeDamage(m, target, damage, side); m.effects.push({ type: 'lightning', x: target.x, y: target.y, t: 0, duration: 0.42, color: '#ffef75' }); }
  } else m.effects.push({ type: 'lightning', x, y, t: 0, duration: 0.42, color: '#ffef75' });
}
function castLog(m, side, x, y, card) {
  const radius = card.radius || card.spellRadius || 90;
  aoeDamage(m, x, y, radius, card.damage || 0, side);
  for (const e of enemiesInRadius(m, side, x, y, radius)) {
    if (e.kind !== 'unit') continue;
    const dx = e.x - x; const dy = e.y - y; const len = Math.hypot(dx, dy) || 1; const push = 28;
    const nx = clamp(e.x + dx / len * push, ARENA.x + e.radius, ARENA.x + ARENA.w - e.radius);
    const ny = clamp(e.y + dy / len * push, ARENA.y + e.radius, ARENA.y + ARENA.h - e.radius);
    if (canOccupy(nx, ny, e)) { e.x = nx; e.y = ny; }
  }
}
function castSpell(m, side, card, x, y) {
  const kind = card.spell || card.id; const radius = card.radius || card.spellRadius || 100;
  if (kind === 'fireball') castFireball(m, side, x, y, card);
  else if (kind === 'arrows') castArrows(m, side, x, y, card);
  else if (kind === 'freeze') applyFreeze(m, side, x, y, radius, card.freezeDuration || 4);
  else if (kind === 'poison') castPoison(m, side, x, y, card);
  else if (kind === 'lightning') castLightning(m, side, x, y, card);
  else if (kind === 'log') castLog(m, side, x, y, card);
  else if (kind === 'zap') { aoeDamage(m, x, y, radius, card.damage || 0, side); applyFreeze(m, side, x, y, radius, card.stunDuration || 0.5); }
  else aoeDamage(m, x, y, radius, card.damage || 0, side);
}

/* ---------------- card play ---------------- */
function playCard(m, side, cardId, x, y) {
  const baseCard = CARDS[cardId]; if (!baseCard) return { ok: false, reason: 'unknown_card' };
  x = Number(x); y = Number(y); if (!Number.isFinite(x) || !Number.isFinite(y)) return { ok: false, reason: 'bad_point' };
  if (!canAfford(m, side, cardId)) return { ok: false, reason: 'no_elixir' };
  if (!handOf(m, side).includes(cardId)) return { ok: false, reason: 'not_in_hand' };
  /* Evolution: if unlocked, every 2nd deployment in battle uses buffed stats. */
  if (!m.deployCounts) m.deployCounts = { player: {}, enemy: {} };
  if (!m.deployCounts[side]) m.deployCounts[side] = {};
  const playedBefore = m.deployCounts[side][cardId] || 0;
  const evolutionUnlocked = !!(m.evolutions && m.evolutions[side] && m.evolutions[side][cardId]);
  const evolution = evolutionUnlocked && ((playedBefore + 1) % 2 === 0);
  const card = leveledCard(m, side, cardId, evolution);
  const valid = card.type === 'spell' ? isInsideArena(x, y, 5) : validDeploy(m, side, baseCard, x, y);
  if (!valid) return { ok: false, reason: 'invalid_spot' };

  takeElixir(m, side, baseCard.cost); recycleCard(m, side, cardId);
  m.deployCounts[side][cardId] = playedBefore + 1;
  if (card.type === 'spell') castSpell(m, side, card, x, y);
  else { const count = card.count || 1; for (let i = 0; i < count; i++) spawnUnit(m, side, card, x, y, i, count); }

  const action = { cardId, x, y, time: m.time, lane: x < ARENA_MID_X ? 'left' : 'right' };
  m.actions[side].push(action); if (m.actions[side].length > 30) m.actions[side].shift();
  return { ok: true };
}

/* ---------------- targeting + movement ---------------- */
function findTarget(m, u) {
  if (u.noAttack) return null;
  const enemies = m.entities.filter(e => e.side !== u.side && canTarget(u.targets, e));
  if (!enemies.length) return null;
  const attackable = enemies.filter(e => inAttackRange(u, e)).sort((a, b) => dist(u, a) - dist(u, b));
  if (attackable.length) return attackable[0];
  if (u.type === 'archer') return enemies.slice().sort((a, b) => dist(u, a) - dist(u, b))[0] || null;
  const sightRange = u.range + (u.kind === 'building' ? 30 : 65);
  const nearby = enemies.filter(e => dist(u, e) - e.radius <= sightRange).sort((a, b) => dist(u, a) - dist(u, b));
  if (nearby.length) return nearby[0];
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

function performAttack(m, u, target) {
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
    takeDamage(m, target, damageAmount, u.side);
    m.effects.push({ type: 'inferno', x: u.x, y: u.y, x2: target.x, y2: target.y, t: 0, duration: 0.16, color: '#ff4b28' });
  } else if (!ranged) {
    if (splashRadius) aoeDamage(m, target.x, target.y, splashRadius, damageAmount, u.side);
    else takeDamage(m, target, damageAmount, u.side);
    m.effects.push({ type: 'slash', x: target.x, y: target.y, angle: u.aim, t: 0, duration: 0.24, color: sideColorName(u.side) });
    emitParticles(m, target.x, target.y, '#fff3c4', 3);
  } else {
    let projectileType = 'arrow';
    if (u.type === 'archer' || u.type === 'princess' || u.type === 'musketeer') projectileType = 'arrow';
    else if (u.type === 'minion' || u.type === 'witch' || u.type === 'wizard') projectileType = 'magic';
    else if (u.type === 'golem' || u.type === 'ball' || u.type === 'hog_rider') projectileType = 'rock';
    else if (u.type === 'cannon' || u.type === 'pekka' || u.type === 'tesla') projectileType = 'cannon';
    else if (u.type === 'king') projectileType = 'arrow';
    m.projectiles.push({
      type: projectileType, mode: 'target', side: u.side, x: u.x + Math.cos(u.aim) * u.radius * 0.55,
      y: u.y + Math.sin(u.aim) * u.radius * 0.55 - (u.flying ? 5 : 0), targetId: target.id,
      targetX: target.x, targetY: target.y, speed: projectileType === 'rock' ? 280 : projectileType === 'cannon' ? 360 : 450,
      damage: damageAmount, splashRadius, angle: u.aim, t: 0
    });
  }
}

function chooseBridgeX(u, target) {
  const leftTotal = Math.abs(u.x - BRIDGE_LEFT) + Math.abs(target.x - BRIDGE_LEFT);
  const rightTotal = Math.abs(u.x - BRIDGE_RIGHT) + Math.abs(target.x - BRIDGE_RIGHT);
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
  if (dist(u, bridgePoint) < 1) return { x: target.x, y: target.y };
  return bridgePoint;
}
function moveStep(u, dx, dy, amount) {
  const length = Math.hypot(dx, dy);
  if (length < 0.001 || amount <= 0) return false;
  const vx = dx / length * amount; const vy = dy / length * amount;
  const nx = clamp(u.x + vx, ARENA.x + u.radius, ARENA.x + ARENA.w - u.radius);
  const ny = clamp(u.y + vy, ARENA.y + u.radius, ARENA.y + ARENA.h - u.radius);
  if (canOccupy(nx, ny, u)) { u.x = nx; u.y = ny; return true; }
  if (canOccupy(nx, u.y, u)) { u.x = nx; return true; }
  if (canOccupy(u.x, ny, u)) { u.y = ny; return true; }
  return false;
}
function moveToward(u, point, dt) {
  const dx = point.x - u.x; const dy = point.y - u.y; const length = Math.hypot(dx, dy);
  if (length < 1) { u.moving = false; return; }
  const amount = Math.min(length, u.speed * dt);
  const moved = moveStep(u, dx, dy, amount);
  u.moving = moved; u.facing = dx < 0 ? -1 : 1; u.aim = Math.atan2(dy, dx);
  if (moved) {
    u.walkPhase += amount * 0.12;
    if (u.dash && !(u.dashReady)) { u.dashDistance = (u.dashDistance || 0) + amount; if (u.dashDistance >= (u.dashThreshold || 90)) u.dashReady = true; }
  }
  u.stuck = moved ? 0 : u.stuck + dt;
  if (u.stuck > 1.25) { u.bridgeLane = u.bridgeLane === BRIDGE_LEFT ? BRIDGE_RIGHT : BRIDGE_LEFT; u.stuck = 0; }
}

function updateUnit(m, u, dt) {
  u.age += dt;
  u.attackAnim = Math.max(0, u.attackAnim - dt);
  u.hitFlash = Math.max(0, u.hitFlash - dt);
  u.spawnAnim = Math.max(0, u.spawnAnim - dt);
  if (u.kind === 'building' && u.age >= u.lifetime) { u.dead = true; u.hp = 0; return; }
  if ((u.deployTimer || 0) > 0) { u.deployTimer = Math.max(0, u.deployTimer - dt); u.cooldown = 0; u.moving = false; if (u.deployTimer > 0.0001) return; u.deployTimer = 0; }
  if ((u.freezeTimer || 0) > 0) { u.freezeTimer = Math.max(0, u.freezeTimer - dt); u.moving = false; return; }
  u.cooldown = Math.max(0, (u.cooldown || 0) - dt);
  if (u.spawnUnitType) {
    u.spawnTimer = (u.spawnTimer || u.spawnInterval || 1.2) - dt;
    if (u.spawnTimer <= 0) {
      const count = u.spawnCount || 1;
      for (let i = 0; i < count; i++) spawnToken(m, u.side, u.spawnUnitType, u.x + rand(-12, 12), u.y + rand(-12, 12), i, count, u);
      u.spawnTimer = u.spawnInterval || 1.2;
    }
  }
  const target = findTarget(m, u); u.targetId = target ? target.id : null;
  const inRange = !!(target && inAttackRange(u, target));
  if (u.type === 'inferno_tower') {
    if (inRange && target) { if (u.infernoTarget === target.id) u.infernoCharge = (u.infernoCharge || 0) + dt; else { u.infernoTarget = target.id; u.infernoCharge = 0; } }
    else { u.infernoTarget = null; u.infernoCharge = 0; }
  }
  if (target) {
    u.facing = target.x < u.x ? -1 : 1;
    if (inRange) { u.moving = false; u.aim = Math.atan2(target.y - u.y, target.x - u.x); if (u.cooldown <= 0) performAttack(m, u, target); }
    else if (u.kind !== 'building' && u.speed > 0) moveToward(u, marchWaypoint(u, target), dt);
  } else if (u.kind !== 'building' && u.speed > 0) moveToward(u, { x: u.x, y: u.side === 'player' ? ARENA.y + 30 : ARENA.y + ARENA.h - 30 }, dt);
}

function updateTower(m, t, dt) {
  t.cooldown = Math.max(0, t.cooldown - dt);
  t.attackAnim = Math.max(0, t.attackAnim - dt);
  t.hitFlash = Math.max(0, t.hitFlash - dt);
  if (!alive(t)) return;
  if ((t.freezeTimer || 0) > 0) { t.freezeTimer = Math.max(0, t.freezeTimer - dt); return; }
  if (t.type === 'king' && !t.active) return;
  const target = findTarget(m, t); if (!target) return;
  t.aim = Math.atan2(target.y - t.y, target.x - t.x);
  if (inAttackRange(t, target) && t.cooldown <= 0) performAttack(m, t, target);
}

function updateProjectiles(m, dt) {
  for (const p of m.projectiles) {
    p.t = (p.t || 0) + dt;
    let destinationX = p.targetX || 0; let destinationY = p.targetY || 0;
    if (p.mode === 'target') {
      const target = m.entities.find(e => e.id === p.targetId && alive(e));
      if (target) { p.targetX = target.x; p.targetY = target.y; destinationX = target.x; destinationY = target.y; }
      else { p.targetX = p.targetX || destinationX; p.targetY = p.targetY || destinationY; destinationX = p.targetX; destinationY = p.targetY; }
    } else { destinationX = p.targetX; destinationY = p.targetY; }
    const dx = destinationX - p.x; const dy = destinationY - p.y; const length = Math.hypot(dx, dy); const amount = p.speed * dt;
    p.angle = Math.atan2(dy, dx);
    if (length <= Math.max(5, amount)) {
      p.x = destinationX; p.y = destinationY; p.done = true;
      if (p.type === 'fireball') {
        aoeDamage(m, p.targetX, p.targetY, p.splashRadius || 100, p.damage, p.side);
        m.effects.push({ type: 'fireballImpact', x: p.targetX, y: p.targetY, radius: p.splashRadius, t: 0, duration: 0.5 });
      } else {
        const target = m.entities.find(e => e.id === p.targetId && alive(e));
        if (p.damage > 0) {
          if (p.splashRadius) aoeDamage(m, destinationX, destinationY, p.splashRadius, p.damage, p.side);
          else if (target) takeDamage(m, target, p.damage, p.side);
        }
        emitParticles(m, p.x, p.y, p.type === 'magic' ? '#c18aff' : p.type === 'cannon' ? '#594e43' : '#ffe0a1', 3);
        m.effects.push({ type: 'hit', x: p.x, y: p.y, t: 0, duration: 0.2, color: p.type === 'magic' ? '#d5a8ff' : '#fff0a3' });
      }
    } else { p.x += dx / length * amount; p.y += dy / length * amount; }
    if (p.t > 4 || p.x < ARENA.x - 150 || p.x > ARENA.x + ARENA.w + 150 || p.y < ARENA.y - 350 || p.y > ARENA.y + ARENA.h + 150) p.done = true;
  }
  m.projectiles = m.projectiles.filter(p => !p.done);
}

function updateZones(m, dt) {
  for (const z of m.zones) {
    z.t = (z.t || 0) + dt; z.tick = (z.tick || 0) + dt;
    if (z.type === 'poison' && z.tick >= 0.5) { z.tick -= 0.5; for (const e of enemiesInRadius(m, z.side, z.x, z.y, z.radius)) takeDamage(m, e, (z.dps || 0) * 0.5, z.side); }
  }
  m.zones = m.zones.filter(z => z.t < z.duration);
}

function updateEffects(m, dt) {
  for (const e of m.effects) e.t += dt;
  m.effects = m.effects.filter(e => e.t < e.duration);
  for (const p of m.particles) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 75 * dt; }
  m.particles = m.particles.filter(p => p.t >= 0 && p.t < p.duration);
  for (const f of m.floaters) { f.t += dt; f.y -= 24 * dt; }
  m.floaters = m.floaters.filter(f => f.t < f.duration);
  for (let i = m.scheduledArrowImpacts.length - 1; i >= 0; i--) {
    const s = m.scheduledArrowImpacts[i];
    if (m.time >= s.at) { aoeDamage(m, s.x, s.y, s.radius, s.damage, s.side); m.scheduledArrowImpacts.splice(i, 1); }
  }
}

/* ---------------- bot AI (bot match opponent) ---------------- */
function pickAffordable(m, side, ids) {
  for (const id of ids) { if (!CARDS[id]) continue; if (handOf(m, side).includes(id) && canAfford(m, side, id)) return id; }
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
function chooseAttackLane(m) {
  const left = princesses(m, 'player').find(t => t.lane === 'left');
  const right = princesses(m, 'player').find(t => t.lane === 'right');
  const recent = (m.actions.player || []).filter(a => m.time - a.time < 8).slice(-3);
  if (recent.length && Math.random() < 0.45) return recent[recent.length - 1].x < ARENA_MID_X ? 'left' : 'right';
  if (left && right) { const hpL = left.hp / left.maxHp; const hpR = right.hp / right.maxHp; if (Math.abs(hpL - hpR) > 0.08) return hpL < hpR ? 'left' : 'right'; }
  else if (left) return 'left'; else if (right) return 'right';
  return Math.random() < 0.5 ? 'left' : 'right';
}
function laneBridgeX(lane) { return lane === 'left' ? BRIDGE_LEFT : BRIDGE_RIGHT; }
function enemyDeployment(lane, defensive = false, jitter = true) {
  const x = laneBridgeX(lane) + (jitter ? rand(-20, 20) : 0);
  const y = defensive ? RIVER_TOP - rand(28, 58) : RIVER_TOP - rand(18, 48);
  return { x: clamp(x, ARENA.x + 25, ARENA.x + ARENA.w - 25), y: clamp(y, ARENA.y + 30, RIVER_TOP - 15) };
}
function findValidEnemyDeploy(m, card, preferred) {
  const points = [preferred];
  const lane = preferred._lane || (preferred.x < ARENA_MID_X ? 'left' : 'right');
  points.push(enemyDeployment(lane, true, false));
  points.push(enemyDeployment(lane === 'left' ? 'right' : 'left', true, false));
  points.push({ x: preferred.x, y: RIVER_TOP - 40 }, { x: preferred.x, y: RIVER_TOP - 65 });
  for (const p of points) if (validDeploy(m, 'enemy', card, p.x, p.y)) return p;
  return null;
}

/* Full-featured bot AI ported from game.js aiThink (side='enemy'). */
const COUNTERS = {
  knight: ['archer', 'skeletons', 'cannon', 'knight'], archer: ['knight', 'skeletons', 'fireball', 'cannon'],
  skeletons: ['archer', 'fireball', 'knight', 'arrows'], skeleton: ['archer', 'fireball', 'knight', 'arrows'],
  goblins: ['archer', 'knight', 'cannon', 'arrows'], musketeer: ['skeletons', 'goblins', 'knight', 'arrows'],
  bomber: ['knight', 'archer', 'musketeer', 'fireball'], valkyrie: ['skeletons', 'archer', 'fireball', 'arrows'],
  wizard: ['knight', 'archer', 'skeletons', 'fireball'], baby_dragon: ['musketeer', 'archer', 'knight', 'arrows'],
  hog_rider: ['cannon', 'musketeer', 'knight', 'fireball'], ball: ['cannon', 'musketeer', 'knight', 'fireball'],
  prince: ['knight', 'archer', 'musketeer', 'fireball'], dark_prince: ['knight', 'archer', 'musketeer', 'arrows'],
  golem: ['skeletons', 'archer', 'musketeer', 'fireball'], pekka: ['cannon', 'knight', 'musketeer', 'fireball'],
  skeleton_army: ['archer', 'fireball', 'knight', 'arrows'], witch: ['knight', 'archer', 'musketeer', 'arrows'],
  minion_horde: ['archer', 'arrows', 'fireball', 'cannon'], minion: ['archer', 'arrows', 'fireball', 'cannon'],
  cannon: ['knight', 'fireball', 'golem', 'skeletons'], graveyard: ['musketeer', 'archer', 'knight', 'fireball'],
  goblin_hut: ['musketeer', 'knight', 'cannon', 'fireball'], inferno_tower: ['knight', 'fireball', 'skeletons', 'arrows'],
  tesla: ['knight', 'archer', 'musketeer', 'fireball'], zap: ['knight', 'cannon', 'skeletons'], poison: ['knight', 'cannon', 'skeletons'],
  lightning: ['knight', 'archer', 'musketeer', 'fireball'], fireball: ['knight', 'archer', 'cannon'], arrows: ['knight', 'cannon', 'skeletons'],
  log: ['knight', 'skeletons', 'goblins'], freeze: ['knight', 'archer', 'musketeer', 'cannon']
};

function botThink(m) {
  if (m.state !== 'playing') return;
  m.aiTimer = rand(0.48, 0.78);
  const side = 'enemy';
  const hand = handOf(m, side); if (!hand.length) return;
  const affordable = hand.filter(id => CARDS[id] && canAfford(m, side, id));
  if (!affordable.length) return;

  const playerUnits = m.entities.filter(e => alive(e) && e.side === 'player' && e.kind === 'unit');
  const threats = playerUnits.filter(u => u.y < RIVER_CENTER + 45).sort((a, b) => a.y - b.y);
  const cluster = findClusters(threats, 2);
  const lane = chooseAttackLane(m);
  let choice = null; let placement = null; let spellTarget = null; const defensive = !!threats.length;

  const preferSpells = ['arrows', 'fireball', 'zap', 'lightning', 'freeze', 'poison', 'log'];
  if (cluster && cluster.count >= 2) {
    const spellId = pickAffordable(m, side, cluster.airCount > 0 ? ['arrows', 'lightning', 'zap'] : ['fireball', 'arrows', 'log', 'poison', 'lightning', 'zap']);
    if (spellId && Math.random() < 0.72) { choice = spellId; spellTarget = { x: cluster.x, y: cluster.y }; }
  }
  if (!choice && threats.length) {
    const threat = threats[0]; const threatLane = threat.x < ARENA_MID_X ? 'left' : 'right';
    const counters = COUNTERS[threat.type] || COUNTERS[threat.cardId] || ['knight', 'archer', 'skeletons'];
    const counter = pickAffordable(m, side, counters) || pickAffordable(m, side, ['knight', 'archer', 'skeletons', 'musketeer', 'cannon', 'valkyrie']);
    if (counter) {
      choice = counter;
      if (CARDS[counter].type === 'spell') spellTarget = { x: threat.x, y: threat.y };
      else { placement = enemyDeployment(threatLane, true); placement._lane = threatLane; placement.x = clamp(threat.x + rand(-20, 20), ARENA.x + 25, ARENA.x + ARENA.w - 25); }
    }
  }
  if (!choice) {
    const elixir = m.elixir[side];
    let offensive;
    if (elixir >= 8 && Math.random() < 0.34) offensive = ['golem', 'knight', 'archer', 'minion_horde', 'skeletons', 'musketeer'];
    else if (elixir >= 6 && Math.random() < 0.42) offensive = ['knight', 'archer', 'musketeer', 'skeletons', 'cannon', 'bomber', 'valkyrie'];
    else offensive = ['skeletons', 'knight', 'archer', 'goblins', 'skeletons', 'knight', 'zap', 'log'];
    choice = pickAffordable(m, side, offensive) || pickAffordable(m, side, affordable);
    if (choice && CARDS[choice].type === 'spell' && !preferSpells.includes(choice)) choice = pickAffordable(m, side, ['knight', 'archer', 'skeletons', 'goblins']) || null;
    if (choice) {
      if (!threats.length && elixir < 4 && CARDS[choice].cost > 1 && Math.random() < 0.55) return;
      if (CARDS[choice].type === 'spell') {
        const princess = princesses(m, 'player').sort((a, b) => a.hp - b.hp)[0]; const king = kingOf(m, 'player');
        const targetTower = king && king.active ? king : princess;
        if (targetTower && (threats.length || targetTower.hp < targetTower.maxHp * 0.72)) spellTarget = { x: targetTower.x, y: targetTower.y };
        else if (cluster) spellTarget = { x: cluster.x, y: cluster.y }; else return;
      } else { placement = enemyDeployment(lane, defensive); placement._lane = lane; }
    }
  }
  if (!choice || !canAfford(m, side, choice)) return;
  const card = CARDS[choice];
  if (card.type === 'spell') { let p = spellTarget || { x: ARENA_MID_X, y: RIVER_BOTTOM + 80 }; p = clampSpellPoint(p.x, p.y); if (playCard(m, side, choice, p.x, p.y)) m.aiMode++; }
  else { let p = placement || enemyDeployment(lane, defensive); p = findValidEnemyDeploy(m, card, p); if (p && playCard(m, side, choice, p.x, p.y)) m.aiMode++; }
}

/* ---------------- main update ---------------- */
function update(m, dt) {
  if (m.state !== 'playing') return;
  m.anim += dt; m.time += dt; m.timeLeft = Math.max(0, MATCH_SECONDS - m.time); m.shake = Math.max(0, m.shake - dt * 12);
  const tripleElixir = m.timeLeft <= 15; const doubleElixir = m.timeLeft <= 60; const regenRate = tripleElixir ? 3 : doubleElixir ? 2 : 1; const period = ELIXIR_PERIOD / regenRate;
  for (const side of ['player', 'enemy']) {
    m.elixirAcc[side] += dt;
    while (m.elixirAcc[side] >= period && m.elixir[side] < ELIXIR_MAX) { m.elixirAcc[side] -= period; m.elixir[side] = Math.min(ELIXIR_MAX, m.elixir[side] + 1); }
    if (m.elixir[side] >= ELIXIR_MAX) m.elixirAcc[side] = 0;
  }
  for (const e of m.entities) { if (e.kind === 'tower') updateTower(m, e, dt); else updateUnit(m, e, dt); }
  m.entities = m.entities.filter(e => e.kind === 'tower' || !e.dead);
  checkGameEnd(m); if (m.state !== 'playing') return;
  updateProjectiles(m, dt); checkGameEnd(m); if (m.state !== 'playing') return;
  updateZones(m, dt); checkGameEnd(m); if (m.state !== 'playing') return;
  updateEffects(m, dt);
  if (m.type === 'bot') { m.aiTimer -= dt; if (m.aiTimer <= 0) botThink(m); checkGameEnd(m); }
}

/* ---------------- per-client snapshots ---------------- */
function serializeEntity(e, transformSide, mirror = false) {
  const vy = v => (mirror ? r2(2 * RIVER_CENTER - (v || 0)) : r2(v || 0));
  const va = a => (mirror ? r2(-(a || 0)) : r2(a || 0));
  return {
    id: e.id, kind: e.kind, type: e.type, unitType: e.unitType || e.type, cardId: e.cardId || null,
    side: transformSide(e.side), lane: e.lane || null, x: r2(e.x), y: vy(e.y), hp: Math.round(e.hp * 10) / 10, maxHp: e.maxHp,
    damage: e.damage || 0, radius: e.radius, flying: !!e.flying, moving: !!e.moving, freezeTimer: r2(e.freezeTimer),
    deployTimer: r2(e.deployTimer), attackAnim: r2(e.attackAnim), hitFlash: r2(e.hitFlash), aim: va(e.aim), facing: e.facing || 1,
    walkPhase: r2(e.walkPhase), phase: r2(e.phase), spawnAnim: r2(e.spawnAnim), towerType: e.towerType || e.type,
    active: e.active !== false, age: r2(e.age), lifetime: e.lifetime, noAttack: !!e.noAttack, jumpsRiver: !!e.jumpsRiver,
    splashRadius: e.splashRadius || 0, dash: !!e.dash, infernoCharge: r2(e.infernoCharge), dead: !!e.dead,
    evolution: !!e.evolution, heroic: !!e.heroic
  };
}

function snapshotFor(m, side) {
  const other = otherSide(side);
  const transformSide = s => (s === side ? 'player' : 'enemy');
  const period = ELIXIR_PERIOD / (m.timeLeft <= 15 ? 3 : m.timeLeft <= 60 ? 2 : 1);
  /* Per-client view mirroring: each player sees their own half at the bottom. */
  const mirror = side === 'enemy';
  const vy = v => (mirror ? r2(2 * RIVER_CENTER - (v || 0)) : r2(v || 0));
  const vx = v => r2(v || 0);
  const va = a => (mirror ? r2(-(a || 0)) : r2(a || 0));
  return {
    matchId: m.id, matchType: m.type, state: m.state, time: r2(m.time), timeLeft: r2(m.timeLeft),
    playerElixir: r2(m.elixir[side]), enemyElixir: r2(m.elixir[other]),
    elixirProgress: clamp(m.elixirAcc[side] / period, 0, 1),
    entities: m.entities.filter(alive).map(e => serializeEntity(e, transformSide, mirror)),
    projectiles: m.projectiles.map(p => ({ ...p, side: transformSide(p.side), x: vx(p.x), y: vy(p.y), targetX: vx(p.targetX), targetY: vy(p.targetY), angle: va(p.angle), t: r2(p.t), speed: r2(p.speed) })),
    effects: m.effects.map(e => ({ ...e, t: r2(e.t), duration: e.duration, x: vx(e.x), y: vy(e.y), radius: e.radius || 0, angle: va(e.angle), color: e.color || '#fff', type: e.type, x2: e.x2 != null ? vx(e.x2) : e.x2, y2: e.y2 != null ? vy(e.y2) : e.y2 })),
    particles: m.particles.filter(p => p.t >= 0).map(p => ({ ...p, x: vx(p.x), y: vy(p.y), t: r2(p.t), size: p.size || 2, vx: mirror ? -(p.vx || 0) : (p.vx || 0), vy: mirror ? -(p.vy || 0) : (p.vy || 0) })).slice(0, 120),
    floaters: m.floaters.map(f => ({ ...f, x: vx(f.x), y: vy(f.y), t: r2(f.t) })).slice(0, 40),
    zones: m.zones.map(z => ({ type: z.type, x: vx(z.x), y: vy(z.y), radius: z.radius, side: transformSide(z.side) })),
    hand: handOf(m, side), nextCard: nextCardOf(m, side)
  };
}

module.exports = {
  createMatch, playCard, update, snapshotFor, endMatch, checkGameEnd,
  handOf, nextCardOf, canAfford, otherSide, sideSign, alive,
  ARENA, RIVER_TOP, RIVER_BOTTOM, RIVER_CENTER, RIVER_H, BRIDGE_LEFT, BRIDGE_RIGHT, BRIDGE_LEFT_X, BRIDGE_RIGHT_X, BRIDGE_W, ARENA_MID_X,
  MATCH_SECONDS, ELIXIR_MAX, ELIXIR_PERIOD, START_ELIXIR, DEPLOY_TIME, CARDS
};
