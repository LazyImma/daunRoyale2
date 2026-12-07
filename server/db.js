'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { CARD_IDS, STARTER_CARDS } = require('./cards-load.js');

const DB_FILE = process.env.DAUN_DB_FILE || path.join(__dirname, 'db.json');

const CHEST_IDS = ['silver', 'gold', 'magic'];
const MAX_CARD_LEVEL = 16;
const MAX_TOWER_LEVEL = 16;
const CLAN_MAX_MEMBERS = 10;

const STARTER_CARD_IDS = (STARTER_CARDS && STARTER_CARDS.length ? STARTER_CARDS : [
  'knight', 'archer', 'golem', 'skeletons', 'minion_horde', 'fireball', 'arrows', 'cannon'
]).slice(0, 8);

const DEFAULT_DECK = STARTER_CARD_IDS.slice(0, 8);

function blankMap(value) {
  const out = {};
  for (const id of CARD_IDS) out[id] = value;
  return out;
}

function boolMap() { return blankMap(false); }

function starterUnlockedMap() {
  const out = blankMap(false);
  for (const id of STARTER_CARD_IDS) if (CARD_IDS.includes(id)) out[id] = true;
  return out;
}

function intIn(v, min, max, fallback) {
  const n = Number.isFinite(+v) ? Math.floor(+v) : fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeDeck(value, unlocked) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const deck = [];
  for (const id of value) {
    if (!CARD_IDS.includes(id) || seen.has(id)) continue;
    if (unlocked && !(unlocked[id] === true || STARTER_CARD_IDS.includes(id))) continue;
    seen.add(id); deck.push(id);
    if (deck.length >= 8) break;
  }
  return deck;
}

function defaultProgress() {
  return {
    version: 1,
    trophies: 0,
    towerLevel: 1,
    gold: 0,
    crystals: 0,
    activeDeck: DEFAULT_DECK.slice(0, 8),
    unlocked: starterUnlockedMap(),
    cardLevels: blankMap(1),
    cardCopies: blankMap(0),
    chests: { silver: 0, gold: 0, magic: 0 },
    /* Evolution + Heroism. */
    evolutionShards: blankMap(0),
    evolutionJokers: 0,
    evolutions: boolMap(),
    heroismShards: blankMap(0),
    heroic: boolMap(),
    /* Battle Pass. */
    battlePassXp: 0,
    battlePassClaimed: [],
    /* Profile customization. */
    avatarId: 'king',
    backgroundId: 'royal',
    frameId: 'bronze',
    cosmeticsUnlocked: { avatar: {}, background: {}, frame: {} },
    wins: 0,
    losses: 0,
    totalMatches: 0,
    lastChest: null
  };
}

function sanitizeProgress(p) {
  p = p && typeof p === 'object' ? p : {};
  const unlocked = starterUnlockedMap();
  if (p.unlocked && typeof p.unlocked === 'object') {
    for (const id of CARD_IDS) if (p.unlocked[id] === true) unlocked[id] = true;
  }
  const cardLevels = blankMap(1);
  const cardCopies = blankMap(0);
  const evolutionShards = blankMap(0);
  const evolutions = boolMap();
  const heroismShards = blankMap(0);
  const heroic = boolMap();
  for (const id of CARD_IDS) {
    cardLevels[id] = intIn(p.cardLevels && p.cardLevels[id], 1, MAX_CARD_LEVEL, 1);
    const rawCopies = (p.cardCopies && +p.cardCopies[id]) || (p.duplicates && +p.duplicates[id]) || 0;
    cardCopies[id] = Math.max(0, Math.floor(rawCopies));
    evolutionShards[id] = Math.max(0, Math.floor((p.evolutionShards && +p.evolutionShards[id]) || 0));
    evolutions[id] = !!(p.evolutions && p.evolutions[id] === true);
    heroismShards[id] = Math.max(0, Math.floor((p.heroismShards && +p.heroismShards[id]) || 0));
    heroic[id] = !!(p.heroic && p.heroic[id] === true);
  }
  let activeDeck = sanitizeDeck(Array.isArray(p.activeDeck) ? p.activeDeck : [], unlocked);
  if (!activeDeck.length) activeDeck = DEFAULT_DECK.slice(0, 8);
  for (const id of DEFAULT_DECK.concat(CARD_IDS)) {
    if (activeDeck.length >= 8) break;
    if (!activeDeck.includes(id) && (unlocked[id] === true || STARTER_CARD_IDS.includes(id))) activeDeck.push(id);
  }
  activeDeck = activeDeck.slice(0, 8);

  const chests = { silver: 0, gold: 0, magic: 0 };
  if (p.chests && typeof p.chests === 'object') {
    for (const type of CHEST_IDS) chests[type] = Math.max(0, Math.floor(+p.chests[type] || 0));
  }

  const pCosm = p.cosmeticsUnlocked && typeof p.cosmeticsUnlocked === 'object' ? p.cosmeticsUnlocked : {};
  const cosmeticsUnlocked = { avatar: {}, background: {}, frame: {} };
  for (const kind of Object.keys(cosmeticsUnlocked)) {
    const src = pCosm[kind] && typeof pCosm[kind] === 'object' ? pCosm[kind] : {};
    for (const key of Object.keys(src)) if (src[key] === true) cosmeticsUnlocked[kind][key] = true;
  }
  const battlePassClaimed = Array.isArray(p.battlePassClaimed) ? p.battlePassClaimed.map(n => Math.floor(+n || 0)).filter(n => n >= 1 && n <= 30) : [];

  return {
    version: 1,
    trophies: Math.max(0, Math.floor(+p.trophies || 0)),
    towerLevel: intIn(p.towerLevel, 1, MAX_TOWER_LEVEL, 1),
    gold: Math.max(0, Math.floor(+p.gold || 0)),
    crystals: Math.max(0, Math.floor(+p.crystals || 0)),
    activeDeck,
    unlocked,
    cardLevels,
    cardCopies,
    chests,
    evolutionShards,
    evolutionJokers: Math.max(0, Math.floor(+p.evolutionJokers || 0)),
    evolutions,
    heroismShards,
    heroic,
    battlePassXp: Math.max(0, Math.floor(+p.battlePassXp || 0)),
    battlePassClaimed,
    avatarId: typeof p.avatarId === 'string' ? p.avatarId.slice(0, 32) : 'king',
    backgroundId: typeof p.backgroundId === 'string' ? p.backgroundId.slice(0, 32) : 'royal',
    frameId: typeof p.frameId === 'string' ? p.frameId.slice(0, 32) : 'bronze',
    cosmeticsUnlocked,
    wins: Math.max(0, Math.floor(+p.wins || 0)),
    losses: Math.max(0, Math.floor(+p.losses || 0)),
    totalMatches: Math.max(0, Math.floor(+p.totalMatches || 0)),
    lastChest: p.lastChest && typeof p.lastChest === 'object' ? p.lastChest : null
  };
}

/* ---------------- persistence ---------------- */

function emptyDb() { return { users: {}, clans: {}, tokens: {}, version: 1 }; }

function loadDb() {
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    const db = parsed && typeof parsed === 'object' ? parsed : emptyDb();
    if (!db.users || typeof db.users !== 'object') db.users = {};
    if (!db.clans || typeof db.clans !== 'object') db.clans = {};
    if (!db.tokens || typeof db.tokens !== 'object') db.tokens = {};
    for (const clan of Object.values(db.clans)) {
      if (!Array.isArray(clan.joinRequests)) clan.joinRequests = [];
      if (!clan.avatar) clan.avatar = clan.icon || '⚔';
      if (!clan.emblem) clan.emblem = 'shield';
      if (clan.joinMode !== 'request') clan.joinMode = clan.joinMode === 'request' ? 'request' : 'open';
      if (!clan.maxMembers) clan.maxMembers = CLAN_MAX_MEMBERS;
      if (!Array.isArray(clan.cardRequests)) clan.cardRequests = [];
      if (!Array.isArray(clan.chat)) clan.chat = [];
    }
    // Repair / migrate stored progress.
    for (const user of Object.values(db.users)) {
      user.progress = sanitizeProgress(user.progress);
      if (!Array.isArray(user.friends)) user.friends = [];
      if (!Array.isArray(user.incomingRequests)) user.incomingRequests = [];
      if (!Array.isArray(user.outgoingRequests)) user.outgoingRequests = [];
      if (user.clanId == null) user.clanId = null;
    }
    return db;
  } catch (_) {
    return emptyDb();
  }
}

let data = loadDb();

function saveNow() {
  try {
    fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, DB_FILE);
  } catch (err) {
    console.error('[db] save failed:', err.message);
  }
}

let saveTimer = null;
function persist() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 250);
  if (saveTimer.unref) saveTimer.unref();
}
function persistNow() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  saveNow();
}

process.on('exit', () => { try { saveNow(); } catch (_) { /* noop */ } });
process.on('SIGINT', () => { persistNow(); process.exit(0); });
process.on('SIGTERM', () => { persistNow(); process.exit(0); });

/* ---------------- passwords + tokens ---------------- */

function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), salt, 64).toString('hex');
}
function makeSalt() { return crypto.randomBytes(16).toString('hex'); }
function makeToken() { return crypto.randomBytes(32).toString('hex'); }
function makeId(prefix) { return (prefix || 'id') + '_' + crypto.randomBytes(8).toString('hex'); }

function checkPassword(user, password) {
  if (!user || !user.salt || !user.passwordHash) return false;
  const attempt = hashPassword(password, user.salt);
  try {
    return crypto.timingSafeEqual(Buffer.from(attempt, 'hex'), Buffer.from(user.passwordHash, 'hex'));
  } catch (_) { return attempt === user.passwordHash; }
}

/* ---------------- users ---------------- */

function findUserByName(username) {
  const lower = String(username || '').trim().toLowerCase();
  if (!lower) return null;
  for (const user of Object.values(data.users)) {
    if ((user.usernameLower || user.username.toLowerCase()) === lower) return user;
  }
  return null;
}
function findUserById(id) { return data.users[id] || null; }

function createUser(username, password, avatarId = 'king') {
  const salt = makeSalt();
  const id = makeId('u');
  const progress = defaultProgress();
  if (typeof avatarId === 'string' && avatarId.trim()) progress.avatarId = avatarId.trim().slice(0, 32);
  const user = {
    id,
    username: String(username).trim(),
    usernameLower: String(username).trim().toLowerCase(),
    passwordHash: hashPassword(password, salt),
    salt,
    createdAt: Date.now(),
    progress,
    friends: [],
    incomingRequests: [],
    outgoingRequests: [],
    clanId: null
  };
  data.users[id] = user;
  persist();
  return user;
}

function issueToken(userId) {
  const token = makeToken();
  data.tokens[token] = userId;
  persist();
  return token;
}
function userIdForToken(token) { return (token && data.tokens[token]) || null; }
function userForToken(token) { const id = userIdForToken(token); return id ? findUserById(id) : null; }
function revokeToken(token) { if (token && data.tokens[token]) { delete data.tokens[token]; persist(); } }

/* ---------------- progress ---------------- */

function getProgress(userId) {
  const user = findUserById(userId);
  if (!user) return null;
  user.progress = sanitizeProgress(user.progress);
  return user.progress;
}
function setProgress(userId, progress) {
  const user = findUserById(userId);
  if (!user) return null;
  user.progress = sanitizeProgress(progress);
  persist();
  return user.progress;
}
function updateProgress(userId, fn) {
  const user = findUserById(userId);
  if (!user) return null;
  user.progress = sanitizeProgress(user.progress);
  fn(user.progress);
  user.progress = sanitizeProgress(user.progress);
  persist();
  return user.progress;
}

/* ---------------- friends ---------------- */

function publicUser(user, viewerId) {
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    clanId: user.clanId || null,
    isFriend: viewerId ? (user.friends || []).includes(viewerId) || (findUserById(viewerId) || { friends: [] }).friends.includes(user.id) : false
  };
}

function removeFrom(list, value) { const i = list.indexOf(value); if (i >= 0) list.splice(i, 1); }

function areFriends(aId, bId) {
  const a = findUserById(aId); const b = findUserById(bId);
  if (!a || !b) return false;
  return a.friends.includes(bId) || b.friends.includes(aId);
}

function sendFriendRequest(fromId, toId) {
  const from = findUserById(fromId); const to = findUserById(toId);
  if (!from || !to) return { ok: false, error: 'Игрок не найден.' };
  if (fromId === toId) return { ok: false, error: 'Нельзя добавить самого себя.' };
  if (areFriends(fromId, toId)) return { ok: false, error: 'Вы уже друзья.' };
  if (to.incomingRequests.includes(fromId) || from.outgoingRequests.includes(toId)) return { ok: false, error: 'Заявка уже отправлена.' };
  // If the other side already requested us, accept their request.
  if (to.outgoingRequests.includes(fromId) || from.incomingRequests.includes(toId)) return acceptFriendRequest(fromId, toId);
  from.outgoingRequests.push(toId);
  to.incomingRequests.push(fromId);
  persist();
  return { ok: true };
}

function acceptFriendRequest(userId, fromId) {
  const user = findUserById(userId); const from = findUserById(fromId);
  if (!user || !from) return { ok: false, error: 'Игрок не найден.' };
  if (userId === fromId) return { ok: false, error: 'Нельзя добавить самого себя.' };
  removeFrom(user.incomingRequests, fromId);
  removeFrom(from.outgoingRequests, userId);
  // Clear reverse pendings if any.
  removeFrom(user.outgoingRequests, fromId);
  removeFrom(from.incomingRequests, userId);
  if (!user.friends.includes(fromId)) user.friends.push(fromId);
  if (!from.friends.includes(userId)) from.friends.push(userId);
  persist();
  return { ok: true };
}

function declineFriendRequest(userId, fromId) {
  const user = findUserById(userId); const from = findUserById(fromId);
  if (!user || !from) return { ok: false, error: 'Игрок не найден.' };
  removeFrom(user.incomingRequests, fromId);
  removeFrom(from.outgoingRequests, userId);
  persist();
  return { ok: true };
}

function cancelFriendRequest(userId, toId) {
  const user = findUserById(userId); const to = findUserById(toId);
  if (!user || !to) return { ok: false, error: 'Игрок не найден.' };
  removeFrom(user.outgoingRequests, toId);
  removeFrom(to.incomingRequests, userId);
  persist();
  return { ok: true };
}

function removeFriend(userId, otherId) {
  const user = findUserById(userId); const other = findUserById(otherId);
  if (!user || !other) return { ok: false, error: 'Игрок не найден.' };
  removeFrom(user.friends, otherId);
  removeFrom(other.friends, userId);
  persist();
  return { ok: true };
}

function searchUsers(query, viewerId, limit = 20) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const out = [];
  for (const user of Object.values(data.users)) {
    if (user.id === viewerId) continue;
    if ((user.usernameLower || user.username.toLowerCase()).includes(q) || user.username.toLowerCase().includes(q)) {
      out.push(user);
      if (out.length >= limit) break;
    }
  }
  return out;
}

/* ---------------- clans ---------------- */

function findClanById(id) { return data.clans[id] || null; }
function clanOfUser(userId) { const u = findUserById(userId); return u && u.clanId ? findClanById(u.clanId) : null; }
function isClanMember(clan, userId) { return !!clan && clan.members.some(m => m.userId === userId); }
function clanRole(clan, userId) { const m = clan && clan.members.find(m => m.userId === userId); return m ? m.role : null; }

function createClan(userId, { name, icon, description, avatar, emblem, joinMode }) {
  const user = findUserById(userId);
  if (!user) return { ok: false, error: 'Игрок не найден.' };
  if (user.clanId) return { ok: false, error: 'Вы уже состоите в клане.' };
  const id = makeId('clan');
  const clan = {
    id,
    name: String(name).trim(),
    icon: String(icon || avatar || '⚔').trim().slice(0, 4) || '⚔',
    avatar: String(avatar || icon || '⚔').trim().slice(0, 8) || '⚔',
    emblem: String(emblem || 'shield').trim().slice(0, 32) || 'shield',
    description: String(description || '').trim().slice(0, 200),
    joinMode: joinMode === 'request' ? 'request' : 'open',   // 'open' | 'request'
    maxMembers: CLAN_MAX_MEMBERS,
    createdBy: userId,
    createdAt: Date.now(),
    members: [{ userId, role: 'leader' }],
    joinRequests: [],   // [{ userId, at }]
    chat: [],
    cardRequests: []
  };
  data.clans[id] = clan;
  user.clanId = id;
  persist();
  return { ok: true, clan };
}

function joinClan(userId, clanId) {
  const user = findUserById(userId); const clan = findClanById(clanId);
  if (!user || !clan) return { ok: false, error: 'Клан не найден.' };
  if (user.clanId) return { ok: false, error: 'Сначала выйдите из текущего клана.' };
  if (isClanMember(clan, userId)) return { ok: false, error: 'Вы уже в этом клане.' };
  if (!Array.isArray(clan.joinRequests)) clan.joinRequests = [];
  if ((clan.members || []).length >= CLAN_MAX_MEMBERS) return { ok: false, error: 'Клан заполнен (максимум 10 человек).' };

  if (clan.joinMode === 'request') {
    if (clan.joinRequests.some(r => r.userId === userId)) return { ok: false, error: 'Заявка уже отправлена.' };
    clan.joinRequests.push({ userId, at: Date.now() });
    persist();
    return { ok: true, pending: true, clan };
  }
  clan.members.push({ userId, role: 'member' });
  user.clanId = clanId;
  persist();
  return { ok: true, clan };
}

function clanReviewRequest(leaderId, targetUserId, approve) {
  const clan = clanOfUser(leaderId); if (!clan) return { ok: false, error: 'Вы не в клане.' };
  if (clanRole(clan, leaderId) !== 'leader') return { ok: false, error: 'Только Глава может принимать или отклонять заявки.' };
  if (!Array.isArray(clan.joinRequests)) clan.joinRequests = [];
  const idx = clan.joinRequests.findIndex(r => r.userId === targetUserId); if (idx < 0) return { ok: false, error: 'Заявка не найдена.' };
  const request = clan.joinRequests[idx];
  if (approve) {
    const target = findUserById(targetUserId); if (!target) { clan.joinRequests.splice(idx, 1); persist(); return { ok: false, error: 'Игрок не найден.' }; }
    if (target.clanId) { clan.joinRequests.splice(idx, 1); persist(); return { ok: false, error: 'Игрок уже в клане.' }; }
    if ((clan.members || []).length >= CLAN_MAX_MEMBERS) return { ok: false, error: 'Клан заполнен (максимум 10 человек).' };
    clan.members.push({ userId: targetUserId, role: 'member' }); target.clanId = clan.id;
  }
  clan.joinRequests.splice(idx, 1); persist();
  return { ok: true, clan, request, targetUserId, approved: !!approve };
}

function transferLeadership(userId, targetUserId) {
  const clan = clanOfUser(userId); if (!clan) return { ok: false, error: 'Вы не в клане.' };
  if (clanRole(clan, userId) !== 'leader') return { ok: false, error: 'Только Глава может передать права.' };
  if (userId === targetUserId) return { ok: false, error: 'Вы уже Глава.' };
  const target = (clan.members || []).find(m => m.userId === targetUserId); if (!target) return { ok: false, error: 'Участник не найден.' };
  const leader = clan.members.find(m => m.userId === userId); if (leader) leader.role = 'member'; target.role = 'leader'; clan.createdBy = targetUserId; persist();
  return { ok: true, clan };
}

function leaveClan(userId) {
  const user = findUserById(userId);
  if (!user || !user.clanId) return { ok: false, error: 'Вы не в клане.' };
  const clan = findClanById(user.clanId);
  user.clanId = null;
  if (clan) {
    clan.members = clan.members.filter(m => m.userId !== userId);
    // Remove pending requests made by the leaver.
    clan.cardRequests = (clan.cardRequests || []).filter(r => r.userId !== userId);
    clan.joinRequests = (clan.joinRequests || []).filter(r => r.userId !== userId);
    if (!clan.members.length) {
      delete data.clans[clan.id];
    } else if (!clan.members.some(m => m.role === 'leader')) {
      clan.members[0].role = 'leader';
    }
  }
  persist();
  return { ok: true };
}

function searchClans(query, limit = 30) {
  const q = String(query || '').trim().toLowerCase();
  const out = [];
  for (const clan of Object.values(data.clans)) {
    if (!q || clan.name.toLowerCase().includes(q) || (clan.description || '').toLowerCase().includes(q) || clan.id === query) {
      out.push(clan);
      if (out.length >= limit) break;
    }
  }
  return out;
}

function listClans(limit = 50) { return Object.values(data.clans).slice(0, limit); }

function clanAddChat(clanId, userId, text) {
  const clan = findClanById(clanId); const user = findUserById(userId);
  if (!clan || !user) return { ok: false, error: 'Клан не найден.' };
  if (!isClanMember(clan, userId)) return { ok: false, error: 'Вы не в этом клане.' };
  const message = {
    id: makeId('msg'),
    userId,
    username: user.username,
    text: String(text || '').trim().slice(0, 300),
    at: Date.now()
  };
  if (!message.text) return { ok: false, error: 'Пустое сообщение.' };
  if (!Array.isArray(clan.chat)) clan.chat = [];
  clan.chat.push(message);
  if (clan.chat.length > 120) clan.chat.splice(0, clan.chat.length - 120);
  persist();
  return { ok: true, message, clan };
}

function clanAddCardRequest(clanId, userId, cardId) {
  const clan = findClanById(clanId); const user = findUserById(userId);
  if (!clan || !user) return { ok: false, error: 'Клан не найден.' };
  if (!isClanMember(clan, userId)) return { ok: false, error: 'Вы не в этом клане.' };
  if (!CARD_IDS.includes(cardId)) return { ok: false, error: 'Неизвестная карта.' };
  if (!Array.isArray(clan.cardRequests)) clan.cardRequests = [];
  // One open request per member per card.
  if (clan.cardRequests.some(r => r.userId === userId && r.cardId === cardId)) return { ok: false, error: 'Вы уже запрашивали эту карту.' };
  const request = { id: makeId('req'), userId, username: user.username, cardId, at: Date.now() };
  clan.cardRequests.push(request);
  persist();
  return { ok: true, request, clan };
}

function clanDonateCard(clanId, donorId, requestId) {
  const clan = findClanById(clanId); const donor = findUserById(donorId);
  if (!clan || !donor) return { ok: false, error: 'Клан не найден.' };
  if (!isClanMember(clan, donorId)) return { ok: false, error: 'Вы не в этом клане.' };
  if (!Array.isArray(clan.cardRequests)) clan.cardRequests = [];
  const reqIndex = clan.cardRequests.findIndex(r => r.id === requestId);
  if (reqIndex < 0) return { ok: false, error: 'Запрос не найден.' };
  const req = clan.cardRequests[reqIndex];
  if (req.userId === donorId) return { ok: false, error: 'Нельзя жертвовать в свою пользу.' };
  const requester = findUserById(req.userId);
  if (!requester) { clan.cardRequests.splice(reqIndex, 1); persist(); return { ok: false, error: 'Игрок не найден.' }; }
  if (!isClanMember(clan, req.userId)) { clan.cardRequests.splice(reqIndex, 1); persist(); return { ok: false, error: 'Игрок вышел из клана.' }; }
  if (!CARD_IDS.includes(req.cardId)) { clan.cardRequests.splice(reqIndex, 1); persist(); return { ok: false, error: 'Неизвестная карта.' }; }

  donor.progress = sanitizeProgress(donor.progress);
  requester.progress = sanitizeProgress(requester.progress);
  const cardId = req.cardId;
  const donorHasCopy = (donor.progress.cardCopies[cardId] || 0) > 0;
  const donorHasCard = donor.progress.unlocked[cardId] === true || STARTER_CARD_IDS.includes(cardId);
  if (!donorHasCopy && !donorHasCard) return { ok: false, error: 'У вас нет этой карты.' };

  // Transfer one duplicate copy when available; donation grants +1 copy.
  if (donorHasCopy) donor.progress.cardCopies[cardId] = Math.max(0, (donor.progress.cardCopies[cardId] || 0) - 1);
  requester.progress.cardCopies[cardId] = (requester.progress.cardCopies[cardId] || 0) + 1;
  requester.progress.unlocked[cardId] = true;

  clan.cardRequests.splice(reqIndex, 1);
  persist();
  return { ok: true, request: req, clan, donorId, requesterId: req.userId, cardId };
}

/* ---------------- exports ---------------- */

module.exports = {
  DB_FILE,
  CHEST_IDS,
  MAX_CARD_LEVEL,
  MAX_TOWER_LEVEL,
  STARTER_CARD_IDS,
  DEFAULT_DECK,
  CARD_IDS,
  data,
  persist, persistNow, saveNow,
  defaultProgress, sanitizeProgress,
  hashPassword, checkPassword, makeSalt, makeToken, makeId,
  findUserByName, findUserById, createUser, issueToken, userIdForToken, userForToken, revokeToken,
  publicUser, searchUsers,
  getProgress, setProgress, updateProgress,
  areFriends, sendFriendRequest, acceptFriendRequest, declineFriendRequest, cancelFriendRequest, removeFriend,
  findClanById, clanOfUser, isClanMember, clanRole,
  createClan, joinClan, clanReviewRequest, transferLeadership, leaveClan, searchClans, listClans,
  clanAddChat, clanAddCardRequest, clanDonateCard,
  CLAN_MAX_MEMBERS
};
