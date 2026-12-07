'use strict';

/* Daun Royale — multiplayer server.
 * Express + ws, JSON-file persistence (server/db.json). No native modules. */

const path = require('path');
const http = require('http');
const express = require('express');
const { WebSocketServer } = require('ws');

const db = require('./db.js');
const Match = require('./match.js');
const rewards = require('./rewards.js');
const { CARDS, CARD_IDS } = require('./cards-load.js');

const PORT = +(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = path.join(__dirname, '..');
const BOT_FALLBACK_MS = +(process.env.DAUN_BOT_FALLBACK_MS || 10000);

/* ============================ realtime state ============================ */

const connections = new Map();   // ws -> { userId }
const userSockets = new Map();   // userId -> Set<ws>
const inMatch = new Map();       // userId -> matchId
const matches = new Map();       // matchId -> match
const queue = new Map();         // userId -> { userId, joinedAt, timer }
const pendingDuels = new Map();  // inviteId -> { id, fromUserId, toUserId, createdAt, timer }

function sendWs(ws, msg) { try { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg)); } catch (_) { /* noop */ } }
function send(userId, msg) { const sockets = userSockets.get(userId); if (!sockets) return; for (const ws of sockets) sendWs(ws, msg); }
function sendError(userId, error) { send(userId, { type: 'error', error: String(error || 'Ошибка.') }); }

function presenceOf(userId) {
  if (inMatch.has(userId)) return 'in_battle';
  const sockets = userSockets.get(userId);
  if (sockets && sockets.size) return 'online';
  return 'offline';
}
function isOnline(userId) { return presenceOf(userId) !== 'offline'; }

/* ---------------- friends ---------------- */
function friendList(userId) {
  const user = db.findUserById(userId);
  if (!user) return { friends: [], incoming: [], outgoing: [] };
  const friends = (user.friends || []).map(id => {
    const u = db.findUserById(id);
    return u ? { id: u.id, username: u.username, status: presenceOf(u.id), clanId: u.clanId || null } : null;
  }).filter(Boolean);
  const incoming = (user.incomingRequests || []).map(id => { const u = db.findUserById(id); return u ? { id: u.id, username: u.username } : null; }).filter(Boolean);
  const outgoing = (user.outgoingRequests || []).map(id => { const u = db.findUserById(id); return u ? { id: u.id, username: u.username } : null; }).filter(Boolean);
  return { friends, incoming, outgoing };
}
function pushFriends(userId) { if (userId) send(userId, { type: 'friendsUpdate', ...friendList(userId) }); }
function broadcastPresence(userId) {
  if (!userId) return;
  pushFriends(userId);
  const user = db.findUserById(userId);
  if (!user) return;
  for (const id of user.friends || []) pushFriends(id);
  // Clanmates see presence too.
  if (user.clanId) {
    const clan = db.findClanById(user.clanId);
    if (clan) { for (const mem of clan.members) pushFriends(mem.userId); sendClanUpdate(clan.id); }
  }
}
function broadcastPresenceAll() { for (const id of userSockets.keys()) pushFriends(id); }

/* ---------------- clans ---------------- */
function clanPublic(clan, viewerId) {
  if (!clan) return null;
  const members = clan.members.map(mem => {
    const u = db.findUserById(mem.userId);
    return { userId: mem.userId, username: u ? u.username : '?', role: mem.role, status: presenceOf(mem.userId) };
  });
  const cardRequests = (clan.cardRequests || []).map(r => ({
    id: r.id, userId: r.userId, username: r.username, cardId: r.cardId,
    cardName: CARDS[r.cardId] ? CARDS[r.cardId].name : r.cardId,
    at: r.at, own: r.userId === viewerId
  }));
  const joinRequests = (clan.joinRequests || []).map(r => { const u = db.findUserById(r.userId); return { userId: r.userId, username: u ? u.username : '?', at: r.at }; });
  return {
    id: clan.id, name: clan.name, icon: clan.icon, avatar: clan.avatar || clan.icon || '⚔', emblem: clan.emblem || 'shield',
    description: clan.description || '', joinMode: clan.joinMode === 'request' ? 'request' : 'open',
    maxMembers: clan.maxMembers || db.CLAN_MAX_MEMBERS || 10,
    createdBy: clan.createdBy, createdAt: clan.createdAt, members, memberCount: members.length,
    joinRequests: db.clanRole(clan, viewerId) === 'leader' ? joinRequests : [],
    myRole: db.clanRole(clan, viewerId), chat: (clan.chat || []).slice(-80), cardRequests
  };
}
function clanShort(clan) { return { id: clan.id, name: clan.name, icon: clan.icon, avatar: clan.avatar || clan.icon || '⚔', emblem: clan.emblem || 'shield', description: clan.description || '', memberCount: clan.members.length, maxMembers: clan.maxMembers || 10, joinMode: clan.joinMode === 'request' ? 'request' : 'open', createdAt: clan.createdAt }; }
function sendClanUpdate(clanId) {
  const clan = db.findClanById(clanId); if (!clan) return;
  for (const mem of clan.members) send(mem.userId, { type: 'clanUpdate', clan: clanPublic(clan, mem.userId) });
}
function sendProgress(userId) { const progress = db.getProgress(userId); if (progress) send(userId, { type: 'progressUpdate', progress }); }

function playerLevel(progress) { return 1 + Math.floor(Math.max(0, +((progress && progress.trophies) || 0)) / 100); }
function publicProfile(user, viewerId = null) {
  if (!user) return null;
  const progress = db.getProgress(user.id) || {};
  const clan = db.clanOfUser(user.id);
  return {
    id: user.id, username: user.username,
    avatarId: progress.avatarId || 'king', backgroundId: progress.backgroundId || 'royal', frameId: progress.frameId || 'bronze',
    clanName: clan ? clan.name : '', clanIcon: clan ? (clan.avatar || clan.icon || '⚔') : '', clanEmblem: clan ? (clan.emblem || 'shield') : '',
    trophies: progress.trophies || 0, level: playerLevel(progress), wins: progress.wins || 0, losses: progress.losses || 0,
    battlePassLevel: Math.min(30, Math.floor((progress.battlePassXp || 0) / 30)),
    viewerId
  };
}
function profileForMatch(userId, username) {
  const user = userId ? db.findUserById(userId) : null;
  if (user) return publicProfile(user);
  return { id: null, username: username || 'Бот', avatarId: 'goblin', backgroundId: 'forest', frameId: 'silver', clanName: '', level: 5, trophies: 0, battlePassLevel: 0 };
}

/* ============================ matches ============================ */

function makeId(prefix) { return db.makeId(prefix); }

function matchStartPayload(m, userId) {
  const side = m.matchSideByUser.get(userId) || 'player';
  const opponentSide = Match.otherSide(side);
  const opponentName = m.sides[opponentSide] ? m.sides[opponentSide].name : 'Соперник';
  const myName = m.sides[side] ? m.sides[side].name : 'Игрок';
  const opponentUserId = m.sides[opponentSide] ? m.sides[opponentSide].userId : null;
  return {
    type: 'matchStart', matchId: m.id, matchType: m.type, mySide: side, opponentName, opponentSide, friendly: m.friendly,
    youName: myName, reconnect: !!m.createdAt && (Date.now() - m.createdAt) > 1500,
    myProfile: profileForMatch(userId, myName), opponentProfile: profileForMatch(opponentUserId, opponentName)
  };
}

function towersOf(m, side) { return m.engine.entities.filter(e => e.kind === 'tower' && e.side === side); }
function towerScore(m, side) { return towersOf(m, Match.otherSide(side)).filter(e => e.dead || e.hp <= 0).length; }

function beginMatch(type, p1, p2) {
  const id = makeId('match');
  const friendly = type === 'friendly';
  const sides = {
    player: p1 ? { userId: p1.id, name: p1.username } : null,
    enemy: p2 ? { userId: p2.id, name: p2.username } : (type === 'bot' ? { userId: null, name: 'Бот' } : null)
  };
  const matchSideByUser = new Map();
  if (p1) matchSideByUser.set(p1.id, 'player');
  if (p2) matchSideByUser.set(p2.id, 'enemy');

  const progressPlayer = p1 ? (db.getProgress(p1.id) || {}) : {};
  const progressEnemy = p2 ? (db.getProgress(p2.id) || {}) : {};

  const outer = {
    id, type, friendly, ended: false, matchSideByUser, sides, createdAt: Date.now(), lastWall: Date.now(), lastBroadcast: 0, timer: null, engine: null
  };

  outer.engine = Match.createMatch({
    id,
    type: type === 'bot' ? 'bot' : 'ranked',
    progressPlayer, progressEnemy,
    deckPlayer: (progressPlayer && progressPlayer.activeDeck) || [],
    deckEnemy: (progressEnemy && progressEnemy.activeDeck) || [],
    onEnd: () => finishMatch(outer)
  });

  matches.set(id, outer);
  for (const userId of matchSideByUser.keys()) inMatch.set(userId, id);
  // Remove matchmaking queue entries for participants.
  for (const userId of matchSideByUser.keys()) cancelMatch(userId, { keepMatch: true });

  for (const [userId, side] of matchSideByUser) { send(userId, matchStartPayload(outer, userId)); }
  broadcastSnapshots(outer);
  outer.timer = setInterval(() => tickMatch(outer), 33);
  broadcastPresenceAll();
  return outer;
}

function tickMatch(m) {
  if (m.ended) return;
  const now = Date.now();
  const dt = Math.min(0.05, Math.max(0.001, (now - m.lastWall) / 1000)); m.lastWall = now;
  try { Match.update(m.engine, dt); } catch (err) { console.error('[match] update error:', err); }
  if (m.engine.state !== 'playing') { finishMatch(m); return; }
  if (now - m.lastBroadcast >= 50) { m.lastBroadcast = now; broadcastSnapshots(m); }
}

function broadcastSnapshots(m) {
  if (m.ended) return;
  for (const [userId, side] of m.matchSideByUser) send(userId, { type: 'matchState', matchId: m.id, ...Match.snapshotFor(m.engine, side) });
}

const PLAY_REASONS = {
  no_elixir: 'Недостаточно эликсира.',
  not_in_hand: 'Этой карты сейчас нет в руке.',
  invalid_spot: 'Здесь нельзя: только своя половина, не река и не башня.',
  unknown_card: 'Неизвестная карта.',
  bad_point: 'Неверная точка.',
  not_playing: 'Бой не идёт.'
};

function finishMatch(m) {
  if (m.ended) return;
  m.ended = true;
  if (m.timer) clearInterval(m.timer); m.timer = null;
  matches.delete(m.id);

  const winner = m.engine.winner || 'draw';
  const reason = m.engine.resultReason || '';
  const timePlayed = m.engine.time || 0;
  const details = { timePlayed };
  const humans = [...m.matchSideByUser.entries()];

  for (const [userId, side] of humans) inMatch.delete(userId);

  for (const [userId, side] of humans) {
    const winnerRel = winner === 'draw' ? 'draw' : winner === side ? 'player' : 'enemy';
    const matchResult = winner === 'draw' ? 'draw' : winner === side ? 'win' : 'loss';
    const scorePlayer = towerScore(m, side);
    const scoreEnemy = towerScore(m, Match.otherSide(side));

    let reward; let progress;
    if (m.friendly) {
      reward = rewards.emptyReward(true);
      reward.victory = winnerRel === 'player'; reward.draw = winnerRel === 'draw';
      progress = db.getProgress(userId);
    } else {
      const applied = rewards.applyMatchResult(userId, matchResult, { ...details, matchType: m.type, scorePlayer, scoreEnemy });
      reward = applied.reward; progress = applied.progress;
    }

    let resultReason = reason;
    if (winnerRel === 'player') resultReason = reason || 'Победа!';
    else if (winnerRel === 'enemy') resultReason = reason ? 'Соперник одержал победу.' : 'Поражение.';
    if (m.type === 'bot' && winnerRel === 'enemy') resultReason = 'Бот победил.';

    send(userId, {
      type: 'matchEnd', matchId: m.id, matchType: m.type, friendly: m.friendly,
      winner: winnerRel, winnerSide: winner, resultReason, reason,
      scorePlayer, scoreEnemy, timePlayed, rewards: reward, progress
    });
  }
  for (const id of humans.map(h => h[0])) broadcastPresence(id);
}

function cancelMatch(userId, opts = {}) {
  const entry = queue.get(userId);
  if (entry) { clearTimeout(entry.timer); queue.delete(userId); if (!opts.keepMatch) send(userId, { type: 'queueState', searching: false }); }
}

function findMatch(userId) {
  const user = db.findUserById(userId); if (!user) return;
  if (inMatch.has(userId)) { send(userId, { type: 'error', error: 'Вы уже в бою.' }); return; }
  if (queue.has(userId)) { send(userId, { type: 'queueState', searching: true, elapsed: Date.now() - queue.get(userId).joinedAt, timeoutMs: BOT_FALLBACK_MS }); return; }

  // Find a real opponent waiting in queue.
  for (const [otherId, other] of queue) {
    if (otherId === userId) continue;
    const otherUser = db.findUserById(otherId); if (!otherUser || inMatch.has(otherId)) { clearTimeout(other.timer); queue.delete(otherId); continue; }
    clearTimeout(other.timer); queue.delete(otherId);
    send(userId, { type: 'queueState', searching: false });
    send(otherId, { type: 'queueState', searching: false });
    beginMatch('ranked', user, otherUser);
    return;
  }

  const entry = { userId, joinedAt: Date.now(), timer: null };
  entry.timer = setTimeout(() => {
    if (queue.get(userId) !== entry) return;
    queue.delete(userId);
    if (inMatch.has(userId)) return;
    const fresh = db.findUserById(userId); if (!fresh) return;
    send(userId, { type: 'queueState', searching: false });
    beginMatch('bot', fresh, null);
  }, BOT_FALLBACK_MS);
  queue.set(userId, entry);
  send(userId, { type: 'queueState', searching: true, elapsed: 0, timeoutMs: BOT_FALLBACK_MS });
  broadcastPresence(userId);
}

function leaveMatch(userId) {
  cancelMatch(userId, { keepMatch: true });
  const matchId = inMatch.get(userId); if (!matchId) return;
  const m = matches.get(matchId);
  inMatch.delete(userId);
  if (!m || m.ended) return;
  const side = m.matchSideByUser.get(userId); const other = Match.otherSide(side);
  if (m.engine.state === 'playing') Match.endMatch(m.engine, other, 'Соперник отключился.');
  else finishMatch(m);
}

/* ---------------- friendly duels ---------------- */
function cancelDuelsFor(userId, reason = 'Вызов отменён.') {
  for (const [inviteId, invite] of pendingDuels) {
    if (invite.fromUserId !== userId && invite.toUserId !== userId) continue;
    pendingDuels.delete(inviteId); clearTimeout(invite.timer);
    const other = invite.fromUserId === userId ? invite.toUserId : invite.fromUserId;
    send(other, { type: 'duelCancelled', inviteId, reason });
  }
}

function duelInvite(fromUserId, toUserId) {
  const from = db.findUserById(fromUserId); const to = db.findUserById(toUserId);
  if (!from || !to) { sendError(fromUserId, 'Игрок не найден.'); return; }
  if (fromUserId === toUserId) { sendError(fromUserId, 'Нельзя вызвать самого себя.'); return; }
  if (!db.areFriends(fromUserId, toUserId)) { sendError(fromUserId, 'Вызов на дуэль доступен только друзьям.'); return; }
  if (inMatch.has(fromUserId)) { sendError(fromUserId, 'Вы уже в бою.'); return; }
  if (inMatch.has(toUserId)) { sendError(fromUserId, 'Соперник сейчас в бою.'); return; }
  if (!isOnline(toUserId)) { sendError(fromUserId, 'Соперник не в сети.'); return; }
  if (queue.has(fromUserId)) cancelMatch(fromUserId);
  if (queue.has(toUserId)) cancelMatch(toUserId);
  // Replace previous invites between these users.
  cancelDuelsFor(fromUserId); 
  const id = makeId('duel');
  const invite = { id, fromUserId, toUserId, createdAt: Date.now(), timer: null };
  invite.timer = setTimeout(() => { if (pendingDuels.get(id) === invite) { pendingDuels.delete(id); send(fromUserId, { type: 'duelCancelled', inviteId: id, reason: 'Вызов истёк.' }); send(toUserId, { type: 'duelCancelled', inviteId: id, reason: 'Вызов истёк.' }); } }, 60000);
  pendingDuels.set(id, invite);
  send(toUserId, { type: 'duelInvite', inviteId: id, fromUserId, fromName: from.username });
  send(fromUserId, { type: 'duelInviteSent', inviteId: id, toUserId, toName: to.username });
}

function duelAccept(userId, inviteId) {
  const invite = pendingDuels.get(inviteId);
  if (!invite || invite.toUserId !== userId) { sendError(userId, 'Вызов не найден.'); return; }
  if (inMatch.has(userId) || inMatch.has(invite.fromUserId)) { sendError(userId, 'Кто-то из вас уже в бою.'); return; }
  const from = db.findUserById(invite.fromUserId); const to = db.findUserById(userId);
  if (!from || !to) { pendingDuels.delete(inviteId); sendError(userId, 'Игрок не найден.'); return; }
  pendingDuels.delete(inviteId); clearTimeout(invite.timer);
  cancelMatch(userId); cancelMatch(invite.fromUserId);
  beginMatch('friendly', from, to);
}

function duelDecline(userId, inviteId) {
  const invite = pendingDuels.get(inviteId); if (!invite || invite.toUserId !== userId) return;
  pendingDuels.delete(inviteId); clearTimeout(invite.timer);
  send(invite.fromUserId, { type: 'duelCancelled', inviteId, reason: 'Вызов отклонён.' });
  send(userId, { type: 'duelCancelled', inviteId, reason: 'Вызов отклонён.' });
}

/* ============================ websocket ============================ */

function authWs(ws, token) {
  const user = db.userForToken(token); if (!user) return false;
  const conn = connections.get(ws) || {}; conn.userId = user.id; connections.set(ws, conn);
  let sockets = userSockets.get(user.id); if (!sockets) { sockets = new Set(); userSockets.set(user.id, sockets); }
  sockets.add(ws);
  sendWs(ws, { type: 'authed', user: { id: user.id, username: user.username }, progress: db.getProgress(user.id) });
  pushFriends(user.id);
  const clan = db.clanOfUser(user.id); if (clan) send(user.id, { type: 'clanUpdate', clan: clanPublic(clan, user.id) });
  else send(user.id, { type: 'clanUpdate', clan: null });
  broadcastPresence(user.id);
  /* Reconnect: if a live match exists for this user, immediately resume it. */
  const matchId = inMatch.get(user.id);
  if (matchId) {
    const m = matches.get(matchId);
    if (m && !m.ended && m.engine.state === 'playing') { send(user.id, matchStartPayload(m, user.id)); send(user.id, { type: 'matchState', matchId: m.id, ...Match.snapshotFor(m.engine, m.matchSideByUser.get(user.id) || 'player') }); }
    else if (!m || m.ended) inMatch.delete(user.id);
  }
  return true;
}

function handleWs(ws, msg) {
  const conn = connections.get(ws) || {};
  if (msg.type === 'auth') { authWs(ws, msg.token); return; }
  const userId = conn.userId;
  if (!userId) { sendWs(ws, { type: 'error', error: 'Нужно войти.' }); return; }
  const user = db.findUserById(userId); if (!user) return;

  switch (msg.type) {
    /* ---- matchmaking ---- */
    case 'findMatch': findMatch(userId); break;
    case 'cancelMatch': cancelMatch(userId); broadcastPresence(userId); break;
    case 'leaveMatch': leaveMatch(userId); break;
    case 'playCard': {
      const matchId = inMatch.get(userId); const m = matchId ? matches.get(matchId) : null;
      if (!m || m.ended || m.engine.state !== 'playing') { send(userId, { type: 'playResult', ok: false, reason: 'not_playing', message: PLAY_REASONS.not_playing }); break; }
      const side = m.matchSideByUser.get(userId); if (!side) break;
      let playX = +msg.x; let playY = +msg.y;
      // Clients on the enemy side see a vertically mirrored view; un-mirror coordinates.
      if (side === 'enemy' && Number.isFinite(playY)) playY = 2 * Match.RIVER_CENTER - playY;
      const result = Match.playCard(m.engine, side, String(msg.cardId || ''), playX, playY);
      send(userId, { type: 'playResult', ok: result.ok, reason: result.reason || null, message: result.ok ? '' : (PLAY_REASONS[result.reason] || 'Неверная точка.') });
      if (result.ok) broadcastSnapshots(m);
      break;
    }

    /* ---- in-battle emoji reactions ---- */
    case 'emoji':
    case 'emojiReaction': {
      const matchId = inMatch.get(userId); const m = matchId ? matches.get(matchId) : null;
      if (!m || m.ended || m.engine.state !== 'playing') break;
      const allowed = ['laughing_king', 'crying_king', 'angry_king', 'thumbs_up', 'goblin_cup', 'princess'];
      const reactionId = String(msg.reactionId || msg.emoji || '').slice(0, 32);
      if (!allowed.includes(reactionId)) break;
      const senderSide = m.matchSideByUser.get(userId); if (!senderSide) break;
      for (const [recipientId, recipientSide] of m.matchSideByUser) {
        send(recipientId, { type: 'emojiReaction', reactionId, side: recipientSide === senderSide ? 'player' : 'enemy', senderSide: recipientSide === senderSide ? 'player' : 'enemy' });
      }
      break;
    }

    /* ---- friends ---- */
    case 'friendSearch': {
      const query = String(msg.query || msg.username || '').trim();
      const results = db.searchUsers(query, userId).map(u => ({ id: u.id, username: u.username, status: presenceOf(u.id), clanId: u.clanId || null }));
      send(userId, { type: 'friendSearchResults', query, results });
      break;
    }
    case 'friendRequest': {
      let target = null;
      if (msg.userId) target = db.findUserById(msg.userId);
      if (!target && msg.username) target = db.findUserByName(msg.username);
      if (!target) { send(userId, { type: 'friendResult', ok: false, error: 'Игрок не найден.' }); break; }
      const result = db.sendFriendRequest(userId, target.id);
      send(userId, { type: 'friendResult', ok: result.ok, error: result.error || null, action: 'request' });
      if (result.ok) { pushFriends(userId); pushFriends(target.id); }
      break;
    }
    case 'friendAccept': {
      const fromId = String(msg.userId || msg.fromUserId || '');
      const result = db.acceptFriendRequest(userId, fromId);
      send(userId, { type: 'friendResult', ok: result.ok, error: result.error || null, action: 'accept' });
      if (result.ok) { pushFriends(userId); pushFriends(fromId); broadcastPresence(userId); }
      break;
    }
    case 'friendDecline': { const r = db.declineFriendRequest(userId, String(msg.userId || msg.fromUserId || '')); send(userId, { type: 'friendResult', ok: r.ok, error: r.error || null }); if (r.ok) { pushFriends(userId); pushFriends(String(msg.userId || msg.fromUserId || '')); } break; }
    case 'friendCancel': { const r = db.cancelFriendRequest(userId, String(msg.userId || msg.toUserId || '')); if (r.ok) { pushFriends(userId); pushFriends(String(msg.userId || msg.toUserId || '')); } break; }
    case 'friendRemove': { const otherId = String(msg.userId || ''); const r = db.removeFriend(userId, otherId); if (r.ok) { pushFriends(userId); pushFriends(otherId); } break; }
    case 'friendList': pushFriends(userId); break;
    case 'profileGet': case 'viewProfile': {
      const targetId = String(msg.userId || msg.id || userId); const target = db.findUserById(targetId);
      if (!target) { sendError(userId, 'Игрок не найден.'); break; }
      send(userId, { type: 'profileData', profile: publicProfile(target, userId) }); break;
    }
    case 'duelInvite': duelInvite(userId, String(msg.userId || msg.toUserId || '')); break;
    case 'duelAccept': duelAccept(userId, String(msg.inviteId || '')); break;
    case 'duelDecline': duelDecline(userId, String(msg.inviteId || '')); break;
    case 'duelCancel': cancelDuelsFor(userId); break;

    /* ---- clans ---- */
    case 'clanCreate': {
      const name = String(msg.name || '').trim();
      const icon = String(msg.icon || msg.avatar || '⚔').trim().slice(0, 4) || '⚔';
      const avatar = String(msg.avatar || icon || '⚔').trim().slice(0, 8) || '⚔';
      const emblem = String(msg.emblem || msg.heraldry || 'shield').trim().slice(0, 32) || 'shield';
      const description = String(msg.description || '').trim().slice(0, 200);
      const joinMode = msg.joinMode === 'request' ? 'request' : 'open';
      if (name.length < 3 || name.length > 24) { send(userId, { type: 'clanResult', ok: false, error: 'Название клана: от 3 до 24 символов.' }); break; }
      const result = db.createClan(userId, { name, icon, avatar, emblem, description, joinMode });
      send(userId, { type: 'clanResult', ok: result.ok, error: result.error || null, action: 'create' });
      if (result.ok) { sendClanUpdate(result.clan.id); broadcastPresence(userId); }
      break;
    }
    case 'clanSearch': { const query = String(msg.query || '').trim(); send(userId, { type: 'clanList', query, clans: db.searchClans(query).map(clanShort) }); break; }
    case 'clanList': send(userId, { type: 'clanList', query: '', clans: db.listClans().map(clanShort) }); break;
    case 'clanState': { const clan = db.clanOfUser(userId); send(userId, { type: 'clanUpdate', clan: clan ? clanPublic(clan, userId) : null }); break; }
    case 'clanJoin': {
      const clanId = String(msg.clanId || msg.id || '');
      const result = db.joinClan(userId, clanId);
      send(userId, { type: 'clanResult', ok: result.ok, error: result.error || null, action: result.pending ? 'request' : 'join', pending: !!result.pending });
      if (result.ok && !result.pending) { sendClanUpdate(clanId); broadcastPresence(userId); }
      else if (result.ok && result.pending) sendClanUpdate(clanId);
      break;
    }
    case 'clanReviewRequest': {
      const targetUserId = String(msg.userId || msg.targetUserId || msg.id || ''); const approve = !!msg.approve || msg.action === 'accept' || msg.action === 'approve';
      const clan = db.clanOfUser(userId); const clanId = clan ? clan.id : null;
      const result = db.clanReviewRequest(userId, targetUserId, approve);
      send(userId, { type: 'clanResult', ok: result.ok, error: result.error || null, action: approve ? 'approveRequest' : 'rejectRequest' });
      if (result.ok) { if (clanId) sendClanUpdate(clanId); if (approve && targetUserId) { send(targetUserId, { type: 'clanUpdate', clan: clanPublic(result.clan, targetUserId) }); pushFriends(targetUserId); broadcastPresence(targetUserId); } }
      break;
    }
    case 'clanTransferLeader': case 'clanTransferLeadership': {
      const targetUserId = String(msg.userId || msg.targetUserId || msg.id || ''); const clan = db.clanOfUser(userId); const clanId = clan ? clan.id : null;
      const result = db.transferLeadership(userId, targetUserId);
      send(userId, { type: 'clanResult', ok: result.ok, error: result.error || null, action: 'transferLeader' });
      if (result.ok && clanId) sendClanUpdate(clanId); break;
    }
    case 'clanLeave': {
      const clan = db.clanOfUser(userId); const clanId = clan ? clan.id : null;
      const memberIds = clan ? clan.members.map(m => m.userId) : [];
      const result = db.leaveClan(userId);
      send(userId, { type: 'clanResult', ok: result.ok, error: result.error || null, action: 'leave' });
      if (result.ok) { send(userId, { type: 'clanUpdate', clan: null }); if (clanId && db.findClanById(clanId)) sendClanUpdate(clanId); for (const id of memberIds) if (id !== userId) pushFriends(id); broadcastPresence(userId); }
      break;
    }
    case 'clanChat': {
      const clan = db.clanOfUser(userId); if (!clan) { sendError(userId, 'Вы не в клане.'); break; }
      const result = db.clanAddChat(clan.id, userId, msg.text || msg.message || '');
      send(userId, { type: 'clanResult', ok: result.ok, error: result.error || null, action: 'chat' });
      if (result.ok) sendClanUpdate(clan.id);
      break;
    }
    case 'clanRequestCard': {
      const clan = db.clanOfUser(userId); if (!clan) { sendError(userId, 'Вы не в клане.'); break; }
      const result = db.clanAddCardRequest(clan.id, userId, String(msg.cardId || ''));
      send(userId, { type: 'clanResult', ok: result.ok, error: result.error || null, action: 'requestCard' });
      if (result.ok) sendClanUpdate(clan.id);
      break;
    }
    case 'clanDonateCard': {
      const clan = db.clanOfUser(userId); if (!clan) { sendError(userId, 'Вы не в клане.'); break; }
      const result = db.clanDonateCard(clan.id, userId, String(msg.requestId || msg.id || ''));
      send(userId, { type: 'clanResult', ok: result.ok, error: result.error || null, action: 'donateCard' });
      if (result.ok) { sendClanUpdate(clan.id); sendProgress(userId); if (result.requesterId) sendProgress(result.requesterId); }
      break;
    }
    default: break;
  }
}

/* ============================ HTTP API ============================ */

function validUsername(username) { return typeof username === 'string' && /^[\p{L}\p{N}_\-.]{3,20}$/u.test(username.trim()); }
function validPassword(password) { return typeof password === 'string' && password.length >= 4 && password.length <= 64; }

function authToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  if (req.headers['x-token']) return String(req.headers['x-token']);
  if (req.query && req.query.token) return String(req.query.token);
  return '';
}
function requireAuth(req, res, next) { const user = db.userForToken(authToken(req)); if (!user) return res.status(401).json({ error: 'Нужно войти.' }); req.user = user; req.token = authToken(req); next(); }

function publicMe(user) { return { id: user.id, username: user.username, clanId: user.clanId || null, createdAt: user.createdAt }; }

function buildApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use((req, res, next) => { res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Token'); res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,OPTIONS'); if (req.method === 'OPTIONS') return res.sendStatus(204); next(); });

  app.get('/api/health', (req, res) => res.json({ ok: true, server: 'Daun Royale', time: Date.now() }));

  app.post('/api/register', (req, res) => {
    const { username, password } = req.body || {}; const avatarId = String((req.body && (req.body.avatarId || req.body.avatar)) || 'king').slice(0, 32);
    if (!validUsername(username)) return res.status(400).json({ error: 'Логин: 3–20 символов, буквы, цифры, «_», «-», «.».' });
    if (!validPassword(password)) return res.status(400).json({ error: 'Пароль: от 4 до 64 символов.' });
    if (db.findUserByName(username)) return res.status(409).json({ error: 'Такой логин уже занят.' });
    const user = db.createUser(username.trim(), password, avatarId);
    const token = db.issueToken(user.id);
    res.json({ token, user: publicMe(user), progress: db.getProgress(user.id) });
  });

  app.post('/api/login', (req, res) => {
    const { username, password } = req.body || {};
    const user = db.findUserByName(username || '');
    if (!user || !db.checkPassword(user, password || '')) return res.status(401).json({ error: 'Неверный логин или пароль.' });
    user.lastSeen = Date.now(); db.persist();
    const token = db.issueToken(user.id);
    res.json({ token, user: publicMe(user), progress: db.getProgress(user.id) });
  });

  app.post('/api/logout', requireAuth, (req, res) => { db.revokeToken(req.token); res.json({ ok: true }); });

  app.get('/api/me', requireAuth, (req, res) => res.json({ user: publicMe(req.user), progress: db.getProgress(req.user.id), friends: friendList(req.user.id), clan: (() => { const c = db.clanOfUser(req.user.id); return c ? clanPublic(c, req.user.id) : null; })() }));

  app.get('/api/profile/:userId', requireAuth, (req, res) => { const target = db.findUserById(req.params.userId); if (!target) return res.status(404).json({ error: 'Игрок не найден.' }); res.json({ profile: publicProfile(target, req.user.id) }); });
  app.get('/api/profile', requireAuth, (req, res) => res.json({ profile: publicProfile(req.user, req.user.id) }));

  app.get('/api/progress', requireAuth, (req, res) => res.json({ progress: db.getProgress(req.user.id) }));

  app.put('/api/progress', requireAuth, (req, res) => { const incoming = (req.body && (req.body.progress || req.body)) || {}; const progress = db.setProgress(req.user.id, incoming); res.json({ progress }); });
  app.post('/api/progress', requireAuth, (req, res) => { const incoming = (req.body && (req.body.progress || req.body)) || {}; const progress = db.setProgress(req.user.id, incoming); res.json({ progress }); });

  app.post('/api/progress/merge', requireAuth, (req, res) => { const progress = db.getProgress(req.user.id); res.json({ progress }); });

  /* Static client — but never expose server sources, db, node_modules. */
  app.use((req, res, next) => {
    const p = decodeURIComponent(req.path || '');
    if (p.startsWith('/server') || p.startsWith('/node_modules') || /(^|\/)(package(-lock)?\.json|db\.json|db\.json\.tmp)$/i.test(p)) return res.sendStatus(404);
    next();
  });
  app.use(express.static(ROOT, { index: 'index.html', dotfiles: 'ignore' }));
  app.get('/', (req, res) => res.sendFile(path.join(ROOT, 'index.html')));
  app.use((req, res, next) => { if (req.method === 'GET' && !req.path.startsWith('/api')) return res.sendFile(path.join(ROOT, 'index.html')); next(); });
  return app;
}

/* ============================ startup ============================ */

function main() {
  const app = buildApp();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    connections.set(ws, { userId: null });
    try {
      const url = new URL(req.url, 'http://localhost');
      const token = url.searchParams.get('token');
      if (token) authWs(ws, token);
    } catch (_) { /* noop */ }

    ws.on('message', (data) => { let msg; try { msg = JSON.parse(String(data)); } catch (_) { return; } if (msg && typeof msg.type === 'string') { try { handleWs(ws, msg); } catch (err) { console.error('[ws] handler error:', err); } } });
    ws.on('close', () => {
      const conn = connections.get(ws) || {}; connections.delete(ws);
      const userId = conn.userId; if (!userId) return;
      const sockets = userSockets.get(userId); if (sockets) { sockets.delete(ws); if (!sockets.size) userSockets.delete(userId); }
      if (!userSockets.has(userId)) {
        /* Reconnect-safe: active matches are NOT ended on disconnect/close.
           Opponent keeps playing; returning sockets receive matchStart + live snapshot. */
        if (!inMatch.has(userId)) { cancelMatch(userId, { keepMatch: true }); cancelDuelsFor(userId, 'Соперник не в сети.'); }
        broadcastPresence(userId);
      } else pushFriends(userId);
    });
    ws.on('error', () => { /* noop */ });
  });

  server.listen(PORT, HOST, () => {
    const line = 'http://localhost:' + PORT;
    console.log('Daun Royale server running at ' + line);
    console.log('Local URL: http://localhost:' + PORT);
    console.log('DB file: ' + db.DB_FILE);
  });

  // Periodic presence refresh for clan/friend lists.
  setInterval(broadcastPresenceAll, 15000).unref();
}

if (require.main === module) main();

module.exports = { buildApp, main };
