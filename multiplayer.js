(function () {
  'use strict';

  /* Daun Royale multiplayer client: accounts, progress sync, matchmaking,
   * friends, friendly duels, clans. Talks to the Node.js server (server/). */

  const TOKEN_KEY = 'daun-royale-token';
  const USERNAME_KEY = 'daun-royale-username';

  let ws = null; let wsReady = false; let authed = false; let currentUser = null;
  let reconnectTimer = null; let progressTimer = null;
  let matchmaking = false; let matchmakingSince = 0; let matchActive = false; let matchInfo = null; let ignoreNextMatchEnd = false;
  let friendState = { friends: [], incoming: [], outgoing: [] };
  let friendResults = []; let friendError = ''; let friendMessage = ''; let friendSearchDraft = ''; let friendSearchPerformed = false;
  let duelInvites = []; let duelSent = null;
  let clan = null; let clanList = []; let clanError = ''; let clanMessage = ''; let clanSearchDraft = ''; let clanSearchPerformed = false;
  let clanRequestCard = 'knight';
  let activeTab = 'battle';
  let panelRenderedTab = null;

  const STATUS_LABEL = { online: 'В сети', in_battle: 'В бою', offline: 'Не в сети' };

  function serverUrl() {
    let url = (window.SERVER_URL || (typeof SERVER_URL !== 'undefined' ? SERVER_URL : ''));
    if (!url) {
      try {
        const loc = window.location || {};
        if (loc.protocol === 'http:' || loc.protocol === 'https:') url = loc.origin;
      } catch (_) { /* noop */ }
    }
    if (!url) url = 'http://localhost:3000';
    return String(url).replace(/\/+$/, '');
  }
  function wsUrl(token) { return serverUrl().replace(/^http/, 'ws') + '/ws' + (token ? '?token=' + encodeURIComponent(token) : ''); }
  function token() { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (_) { return ''; } }
  function setToken(value) { try { if (value) localStorage.setItem(TOKEN_KEY, value); else localStorage.removeItem(TOKEN_KEY); } catch (_) { /* noop */ } }
  function setSavedUsername(value) { try { if (value) localStorage.setItem(USERNAME_KEY, value); } catch (_) { /* noop */ } }

  function showToast(text, duration = 2.4) { if (window.DaunHooks && window.DaunHooks.showToast) window.DaunHooks.showToast(text, duration); }
  function replaceProgress(progress, opts) {
    if (opts && opts.pushServer == null) opts.pushServer = false;
    clearTimeout(progressTimer); progressTimer = null; // drop stale pending syncs; server copy is authoritative
    if (progress && window.DaunUI && window.DaunUI.replaceProgress) window.DaunUI.replaceProgress(progress, opts || { pushServer: false });
  }

  /* ---------------- HTTP API ---------------- */
  function apiBaseCandidates() {
    const candidates = [serverUrl()];
    try {
      const loc = window.location || {};
      if (loc.protocol === 'http:' || loc.protocol === 'https:') {
        candidates.push(String(loc.origin || '').replace(/\/+$/, ''));
      }
    } catch (_) { /* noop */ }
    candidates.push('http://localhost:3000');
    return candidates.filter(Boolean).filter((value, index, list) => list.indexOf(value) === index);
  }

  async function api(path, options = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (options.token != null ? options.token : token()) headers.Authorization = 'Bearer ' + (options.token != null ? options.token : token());
    const requestOptions = { method: options.method || 'GET', headers, body: options.body != null ? JSON.stringify(options.body) : undefined };
    const bases = apiBaseCandidates();
    const attempted = [];
    let lastNetworkError = null;
    let lastTarget = serverUrl() + path;

    for (let i = 0; i < bases.length; i++) {
      const base = bases[i];
      const target = base + path;
      attempted.push(target);
      lastTarget = target;
      let res;
      try {
        res = await fetch(target, requestOptions);
      } catch (networkError) {
        lastNetworkError = networkError;
        continue;
      }

      let data = null; try { data = await res.json(); } catch (_) { /* noop */ }
      if (!res.ok) { const err = new Error((data && data.error) || ('Ошибка сервера ' + res.status)); err.status = res.status; err.data = data; throw err; }
      if (i > 0) window.SERVER_URL = base; // remember the reachable backend for API + websocket calls
      return data || {};
    }

    const err = new Error('Не удалось связаться с сервером. Проверьте, что сервер запущен и адрес SERVER_URL указывает на него.');
    err.network = true;
    err.cause = lastNetworkError;
    err.serverUrl = lastTarget;
    err.attempted = attempted;
    throw err;
  }

  /* ---------------- loading screen ---------------- */
  let loadingProgressTimer = null;
  let loadingProgress = 0;
  function setLoadingProgress(value) {
    loadingProgress = Math.max(0, Math.min(100, Math.round(value)));
    const fill = document.getElementById('loading-fill'); if (fill) fill.style.width = loadingProgress + '%';
    const percent = document.getElementById('loading-percent'); if (percent) percent.textContent = loadingProgress + '%';
  }
  function showLoading() {
    const el = document.getElementById('loading-screen'); if (!el) return;
    el.style.display = 'flex'; el.classList.remove('is-leaving', 'is-hidden', 'hidden'); el.removeAttribute('aria-hidden');
    setLoadingProgress(0);
    clearInterval(loadingProgressTimer);
    // Gentle animated progress while async session checks run; completes on finishLoading().
    loadingProgressTimer = setInterval(() => { setLoadingProgress(loadingProgress + Math.max(1, (88 - loadingProgress) * 0.08)); if (loadingProgress >= 88) clearInterval(loadingProgressTimer); }, 110);
  }
  function finishLoading() {
    clearInterval(loadingProgressTimer); loadingProgressTimer = null; setLoadingProgress(100);
    const el = document.getElementById('loading-screen'); if (!el) return;
    el.classList.add('is-leaving');
    setTimeout(() => { if (el.classList.contains('is-leaving')) { el.style.display = 'none'; el.classList.add('is-hidden'); el.setAttribute('aria-hidden', 'true'); } }, 480);
  }

  /* ---------------- auth ---------------- */
  function authOverlay() { return document.getElementById('auth-overlay'); }
  function showAuth(message) { const el = authOverlay(); if (!el) return; el.style.display = 'flex'; el.classList.remove('is-hidden', 'hidden'); el.removeAttribute('aria-hidden'); const err = document.getElementById('auth-error'); if (err) err.textContent = message || ''; }
  function hideAuth() { const el = authOverlay(); if (el) el.style.display = 'none'; }

  function onAuthed(sessionToken, user, progress) {
    authed = true; currentUser = user || null;
    setToken(sessionToken); setSavedUsername(user && user.username);
    hideAuth();
    replaceProgress(progress, { pushServer: false });
    connectWs(sessionToken);
  }

  async function autoLogin() {
    const saved = token(); if (!saved) { showAuth(); return false; }
    try { const me = await api('/api/me', { token: saved }); onAuthed(saved, me.user, me.progress); return true; }
    catch (_) { setToken(''); showAuth(''); return false; }
  }

  async function register(username, password, avatarId = 'king') {
    const data = await api('/api/register', { method: 'POST', token: '', body: { username, password, avatarId } });
    onAuthed(data.token, data.user, data.progress);
    return data;
  }
  async function login(username, password) {
    const data = await api('/api/login', { method: 'POST', token: '', body: { username, password } });
    onAuthed(data.token, data.user, data.progress);
    return data;
  }
  async function logout() { try { await api('/api/logout', { method: 'POST' }); } catch (_) { /* noop */ } setToken(''); authed = false; currentUser = null; if (ws) { try { ws.close(); } catch (_) { /* noop */ } ws = null; } showAuth(); }

  /* ---------------- progress sync ---------------- */
  function isAuthed() { return authed; }
  function syncProgress(progress) {
    if (!authed) return;
    clearTimeout(progressTimer);
    const snapshot = progress; // server sanitizes + persists
    progressTimer = setTimeout(() => { api('/api/progress', { method: 'PUT', body: { progress: snapshot } }).catch(() => { /* offline */ }); }, 400);
  }
  async function pullProgress() { if (!authed) return null; const data = await api('/api/progress'); replaceProgress(data.progress, { pushServer: false }); return data.progress; }

  /* ---------------- websocket ---------------- */
  function connectWs(sessionToken) {
    if (ws) { try { ws.close(); } catch (_) { /* noop */ } ws = null; }
    clearTimeout(reconnectTimer);
    let socket;
    try { socket = new WebSocket(wsUrl(sessionToken || token())); } catch (_) { return; }
    ws = socket;
    socket.onopen = () => { wsReady = true; wsSend({ type: 'auth', token: sessionToken || token() }); wsSend({ type: 'friendList' }); wsSend({ type: 'clanState' }); };
    socket.onmessage = (event) => { let msg; try { msg = JSON.parse(event.data); } catch (_) { return; } handleServer(msg); };
    socket.onclose = () => { wsReady = false; if (authed) { clearTimeout(reconnectTimer); reconnectTimer = setTimeout(() => connectWs(token()), 2500); } };
    socket.onerror = () => { /* handled by onclose */ };
  }
  function wsSend(msg) { if (ws && ws.readyState === 1) { try { ws.send(JSON.stringify(msg)); return true; } catch (_) { return false; } } return false; }

  /* ---------------- server events ---------------- */
  function handleServer(msg) {
    switch (msg.type) {
      case 'authed': authed = true; break;
      case 'error': {
        const text = msg.error || 'Ошибка сервера.';
        showToast(text); friendError = ''; clanError = ''; renderPanels(); break;
      }
      case 'matchStart': {
        matchmaking = false; matchActive = true; matchInfo = msg;
        // Friendly duels (and every other match type): drop all menu panels,
        // modals, tabs and headers so the arena gets a clean full screen.
        if (window.DaunHooks && window.DaunHooks.hideAllPanels) window.DaunHooks.hideAllPanels();
        if (window.DaunHooks && window.DaunHooks.startOnlineMatch) window.DaunHooks.startOnlineMatch(msg);
        break;
      }
      case 'matchState': {
        if (!matchActive) break;
        if (msg.matchId && matchInfo && matchInfo.matchId && msg.matchId !== matchInfo.matchId) break;
        if (window.DaunHooks && window.DaunHooks.applyOnlineSnapshot) window.DaunHooks.applyOnlineSnapshot(msg);
        break;
      }
      case 'emojiReaction': if (window.DaunHooks && window.DaunHooks.emojiReaction) window.DaunHooks.emojiReaction(msg); break;
      case 'profileData': /* profile viewer rendered in Profile tab */ if (window.DaunHooks && window.DaunHooks.setViewedProfile) window.DaunHooks.setViewedProfile(msg.profile); break;
      case 'matchEnd': {
        matchActive = false; matchInfo = null; matchmaking = false;
        if (msg.progress) replaceProgress(msg.progress, { pushServer: false });
        if (ignoreNextMatchEnd) { ignoreNextMatchEnd = false; break; }
        if (window.DaunHooks && window.DaunHooks.onlineMatchEnd) window.DaunHooks.onlineMatchEnd(msg);
        break;
      }
      case 'playResult': if (!msg.ok && msg.message) showToast(msg.message); break;
      case 'queueState': {
        matchmaking = !!msg.searching; matchmakingSince = msg.searching ? Date.now() - (msg.elapsed || 0) : 0;
        renderPanels(); break;
      }
      case 'friendsUpdate': friendState = { friends: msg.friends || [], incoming: msg.incoming || [], outgoing: msg.outgoing || [] }; renderPanels(); break;
      case 'friendSearchResults': friendResults = msg.results || []; friendSearchPerformed = true; renderPanels(); break;
      case 'friendResult': {
        if (msg.ok) { friendError = ''; friendMessage = msg.action === 'accept' ? 'Заявка принята!' : msg.action === 'request' ? 'Заявка отправлена.' : 'Готово.'; }
        else { friendError = msg.error || 'Ошибка.'; friendMessage = ''; }
        renderPanels(); break;
      }
      case 'duelInvite': duelInvites.push(msg); renderPanels(); showToast('Вызов на дуэль от ' + (msg.fromName || 'друга')); break;
      case 'duelInviteSent': duelSent = msg; renderPanels(); break;
      case 'duelCancelled': duelInvites = duelInvites.filter(i => i.inviteId !== msg.inviteId); duelSent = null; renderPanels(); break;
      case 'clanUpdate': clan = msg.clan || null; renderPanels(); break;
      case 'clanList': clanList = msg.clans || []; clanSearchPerformed = true; renderPanels(); break;
      case 'clanResult': {
        if (msg.ok) { clanError = ''; clanMessage = msg.action === 'create' ? 'Клан создан!' : msg.action === 'join' ? 'Вы вступили в клан!' : msg.action === 'request' || msg.pending ? 'Заявка отправлена. Ждём решения Главы.' : msg.action === 'approveRequest' ? 'Заявка принята!' : msg.action === 'rejectRequest' ? 'Заявка отклонена.' : msg.action === 'transferLeader' ? 'Права Главы переданы.' : 'Готово.'; }
        else { clanError = msg.error || 'Ошибка.'; clanMessage = ''; }
        renderPanels(); break;
      }
      case 'progressUpdate': replaceProgress(msg.progress, { pushServer: false }); break;
      default: break;
    }
  }

  /* ---------------- matchmaking API ---------------- */
  function findMatch() {
    if (!authed) { showAuth('Войдите, чтобы играть.'); return; }
    if (matchActive) { showToast('Вы уже в бою.'); return; }
    if (matchmaking) { cancelMatch(); return; }
    matchmaking = true; matchmakingSince = Date.now();
    wsSend({ type: 'findMatch' });
    renderPanels();
  }
  function cancelMatch() { matchmaking = false; wsSend({ type: 'cancelMatch' }); renderPanels(); }
  function leaveMatch() { if (matchActive) ignoreNextMatchEnd = true; matchmaking = false; matchActive = false; wsSend({ type: 'leaveMatch' }); }
  function playCard(cardId, x, y) { if (!matchActive) return; wsSend({ type: 'playCard', cardId, x, y }); }
  function isMatchmaking() { return matchmaking; }
  function isMatchActive() { return matchActive; }

  /* ---------------- friends API ---------------- */
  function friendSearch(query) { friendSearchDraft = query; wsSend({ type: 'friendSearch', query }); }
  function friendRequest(userId, username) { const payload = { type: 'friendRequest' }; if (userId) payload.userId = userId; if (username) payload.username = username; wsSend(payload); }
  function friendAccept(userId) { wsSend({ type: 'friendAccept', userId }); }
  function friendDecline(userId) { wsSend({ type: 'friendDecline', userId }); }
  function friendCancel(userId) { wsSend({ type: 'friendCancel', userId }); }
  function friendRemove(userId) { wsSend({ type: 'friendRemove', userId }); }
  function duelInvite(userId) { wsSend({ type: 'duelInvite', userId }); }
  function duelAccept(inviteId) { wsSend({ type: 'duelAccept', inviteId }); duelInvites = duelInvites.filter(i => i.inviteId !== inviteId); renderPanels(); }
  function duelDecline(inviteId) { wsSend({ type: 'duelDecline', inviteId }); duelInvites = duelInvites.filter(i => i.inviteId !== inviteId); renderPanels(); }

  /* ---------------- clans API ---------------- */
  function clanCreate(name, icon, description, avatar = '⚔', emblem = 'shield', joinMode = 'open') { wsSend({ type: 'clanCreate', name, icon: avatar || icon, avatar: avatar || icon, emblem, description, joinMode }); }
  function clanSearch(query) { clanSearchDraft = query; wsSend({ type: 'clanSearch', query }); }
  function clanJoin(clanId) { wsSend({ type: 'clanJoin', clanId }); }
  function clanReviewRequest(userId, approve) { wsSend({ type: 'clanReviewRequest', userId, approve: !!approve }); }
  function clanTransferLeader(userId) { wsSend({ type: 'clanTransferLeader', userId }); }
  function clanLeave() { wsSend({ type: 'clanLeave' }); }
  function clanChat(text) { if (!text || !text.trim()) return; wsSend({ type: 'clanChat', text: text.trim() }); }
  function clanRequestCardSend(cardId) { wsSend({ type: 'clanRequestCard', cardId }); }
  function clanDonateCard(requestId) { wsSend({ type: 'clanDonateCard', requestId }); }
  function viewProfile(userId) { wsSend({ type: 'profileGet', userId }); }

  /* ---------------- rendering: shared ---------------- */
  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  function renderPanels() {
    if (panelRenderedTab === activeTab || true) { /* re-render on events; inputs restored */ }
    renderFriendsPanel(); renderClansPanel();
  }

  function renderFriendsPanel() {
    const el = document.getElementById('friends-overlay'); if (!el || activeTab !== 'friends') return;
    const savedFocus = document.activeElement && document.activeElement.id === 'friend-search-input';
    const savedValue = savedFocus ? document.activeElement.value : friendSearchDraft;

    const friends = friendState.friends || []; const incoming = friendState.incoming || []; const outgoing = friendState.outgoing || [];
    const friendRows = friends.length ? friends.map(f => `
      <li class="panel-row">
        <span class="panel-name">${escapeHtml(f.username)}</span>
        <span class="status-pill status-${escapeHtml(f.status || 'offline')}">${STATUS_LABEL[f.status] || 'Не в сети'}</span>
        <button class="panel-btn" data-action="viewProfile" data-id="${escapeHtml(f.id)}">Профиль</button>
        <button class="panel-btn accent" data-action="duelInvite" data-id="${escapeHtml(f.id)}" ${f.status === 'online' ? '' : 'disabled'}>Вызвать на дуэль</button>
      </li>`).join('') : '<li class="panel-empty">Пока нет друзей. Найдите игрока по нику.</li>';

    const incomingRows = incoming.length ? incoming.map(r => `
      <li class="panel-row">
        <span class="panel-name">${escapeHtml(r.username)}</span>
        <button class="panel-btn accent" data-action="friendAccept" data-id="${escapeHtml(r.id)}">Принять</button>
        <button class="panel-btn" data-action="friendDecline" data-id="${escapeHtml(r.id)}">Отклонить</button>
      </li>`).join('') : '<li class="panel-empty">Нет входящих заявок.</li>';

    const outgoingRows = outgoing.length ? outgoing.map(r => `
      <li class="panel-row"><span class="panel-name">${escapeHtml(r.username)}</span><span class="panel-muted">Ожидает ответа</span>
        <button class="panel-btn" data-action="friendCancel" data-id="${escapeHtml(r.id)}">Отменить</button></li>`).join('') : '<li class="panel-empty">Нет исходящих заявок.</li>';

    const results = friendResults.length ? friendResults.map(u => `
      <li class="panel-row"><span class="panel-name">${escapeHtml(u.username)}</span><span class="panel-muted">${STATUS_LABEL[u.status] || ''}</span>
        <button class="panel-btn accent" data-action="friendRequest" data-id="${escapeHtml(u.id)}">Отправить заявку</button></li>`).join('')
      : (friendSearchPerformed ? '<li class="panel-empty">Никого не найдено.</li>' : '');

    const duels = duelInvites.length ? `
      <section class="panel-section"><h3>Вызовы на дуэль</h3><ul class="panel-list">${duelInvites.map(inv => `
        <li class="panel-row"><span class="panel-name">${escapeHtml(inv.fromName || 'Друг')}</span>
          <button class="panel-btn accent" data-action="duelAccept" data-id="${escapeHtml(inv.inviteId)}">Принять</button>
          <button class="panel-btn" data-action="duelDecline" data-id="${escapeHtml(inv.inviteId)}">Отклонить</button></li>`).join('')}</ul></section>` : '';

    const duelSentHtml = duelSent ? `<p class="panel-muted">Вызов отправлен игроку ${escapeHtml(duelSent.toName || '')}. Ждём ответа…</p>` : '';

    el.innerHTML = `
      <div class="panel-card">
        <header class="panel-header"><span>👥 Друзья</span><button class="panel-close" data-action="closePanel">✕</button></header>
        ${duels}
        <section class="panel-section">
          <h3>Найти игрока по нику</h3>
          <div class="panel-row panel-search">
            <input id="friend-search-input" type="text" maxlength="20" placeholder="Ник игрока" value="${escapeHtml(savedValue || '')}">
            <button class="panel-btn accent" data-action="friendSearch">Найти</button>
          </div>
          <ul class="panel-list" id="friend-search-results">${results}</ul>
          ${friendError ? `<p class="panel-error">${escapeHtml(friendError)}</p>` : ''}
          ${friendMessage ? `<p class="panel-ok">${escapeHtml(friendMessage)}</p>` : ''}
          ${duelSentHtml}
        </section>
        <section class="panel-section"><h3>Друзья</h3><ul class="panel-list">${friendRows}</ul></section>
        <section class="panel-section"><h3>Входящие заявки</h3><ul class="panel-list">${incomingRows}</ul></section>
        <section class="panel-section"><h3>Исходящие заявки</h3><ul class="panel-list">${outgoingRows}</ul></section>
      </div>`;

    wirePanel(el);
    const input = document.getElementById('friend-search-input');
    if (input) { input.addEventListener('input', () => { friendSearchDraft = input.value; }); input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); friendSearch(input.value); } }); if (savedFocus) { input.focus(); const v = input.value; input.value = ''; input.value = v; } }
  }

  function renderClansPanel() {
    const el = document.getElementById('clans-overlay'); if (!el || activeTab !== 'clans') return;
    /* Preserve in-progress input across realtime re-renders. */
    const PRESERVE_IDS = ['clan-name', 'clan-icon', 'clan-avatar', 'clan-emblem', 'clan-join-mode', 'clan-description', 'clan-chat-input', 'clan-search-input', 'clan-request-card'];
    const savedValues = {}; for (const id of PRESERVE_IDS) { const node = document.getElementById(id); if (node) savedValues[id] = node.value; }
    const savedFocusId = document.activeElement && PRESERVE_IDS.includes(document.activeElement.id) ? document.activeElement.id : null;

    const cardOptions = (window.DaunCards ? window.DaunCards.CARD_IDS : []).map(id => {
      const card = window.DaunCards.CARDS[id]; return `<option value="${escapeHtml(id)}" ${id === clanRequestCard ? 'selected' : ''}>${escapeHtml(card ? card.name : id)}</option>`;
    }).join('');

    let body;
    if (!clan) {
      const results = clanList.length ? clanList.map(c => `
        <li class="panel-row"><span class="panel-name">${escapeHtml(c.avatar || c.icon || '⚔')} ${escapeHtml(c.name)}</span>
          <span class="panel-muted">${c.memberCount || 0}/10 · ${c.joinMode === 'request' ? 'по запросу' : 'открытый'}</span>
          <button class="panel-btn accent" data-action="clanJoin" data-id="${escapeHtml(c.id)}">${c.joinMode === 'request' ? 'Подать заявку' : 'Вступить'}</button></li>`).join('')
        : (clanSearchPerformed ? '<li class="panel-empty">Кланы не найдены.</li>' : '<li class="panel-empty">Найдите клан или создайте свой.</li>');
      const avatarChoices = ['⚔','👑','🐉','🦁','🛡','⚡','🔥','🌲','🌊','🏰','🤖','🐺','👺','🌟'];
      const emblemChoices = [
        { id:'shield', label:'Щит' }, { id:'crown', label:'Корона' }, { id:'dragon', label:'Дракон' }, { id:'sword', label:'Меч' },
        { id:'star', label:'Звезда' }, { id:'fire', label:'Огонь' }, { id:'wave', label:'Волна' }, { id:'forest', label:'Лес' }
      ];
      body = `
        <section class="panel-section">
          <h3>Создать клан · максимум 10 человек</h3>
          <div class="clan-create-form">
            <div class="panel-row"><input id="clan-name" type="text" maxlength="24" placeholder="Название клана"></div>
            <div class="panel-row"><input id="clan-description" type="text" maxlength="200" placeholder="Описание"></div>
            <div class="panel-row"><label>Аватарка / герб</label><div id="clan-avatar" class="avatar-picker">${avatarChoices.map(a => `<button type="button" class="avatar-choice" data-avatar="${escapeHtml(a)}">${escapeHtml(a)}</button>`).join('')}</div><input id="clan-icon" type="hidden" value="⚔"></div>
            <div class="panel-row"><label>Герб клана</label><select id="clan-emblem">${emblemChoices.map(e => `<option value="${e.id}">${escapeHtml(e.label)}</option>`).join('')}</select></div>
            <div class="panel-row"><label>Вход</label><select id="clan-join-mode"><option value="open">Открытый — могут зайти все</option><option value="request">По запросу — Глава принимает/отклоняет</option></select></div>
            <div class="panel-row"><button class="panel-btn accent" data-action="clanCreate">Создать клан</button></div>
          </div>
        </section>
        <section class="panel-section">
          <h3>Найти клан</h3>
          <div class="panel-row panel-search"><input id="clan-search-input" type="text" maxlength="40" placeholder="Название клана"><button class="panel-btn accent" data-action="clanSearch">Найти</button></div>
          <ul class="panel-list">${results}</ul>
        </section>`;
    } else {
      const myUserId = currentUser && currentUser.id;
      const isLeader = clan.myRole === 'leader';
      const members = (clan.members || []).map(mem => `
        <li class="panel-row"><span class="panel-name">${escapeHtml(mem.username)}</span>
          ${mem.role === 'leader' ? '<span class="panel-muted">👑 Глава</span>' : ''}
          <button class="panel-btn" data-action="viewProfile" data-id="${escapeHtml(mem.userId)}">Профиль</button>
          <span class="status-pill status-${escapeHtml(mem.status || 'offline')}">${STATUS_LABEL[mem.status] || 'Не в сети'}</span>
          ${isLeader && mem.userId !== myUserId && mem.role !== 'leader' ? `<button class="panel-btn accent" data-action="clanTransferLeader" data-id="${escapeHtml(mem.userId)}">Передать права Главы</button>` : ''}</li>`).join('');
      const chat = (clan.chat || []).map(msg => `
        <div class="clan-chat-msg"><b>${escapeHtml(msg.username)}</b> <span class="panel-muted">${new Date(msg.at || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span><div>${escapeHtml(msg.text)}</div></div>`).join('') || '<div class="panel-empty">Пока тихо. Напишите первым!</div>';
      const requests = (clan.cardRequests || []).length ? clan.cardRequests.map(r => `
        <li class="panel-row"><span class="panel-name">${escapeHtml(r.username)}</span><span class="panel-muted">просит</span><b>${escapeHtml(r.cardName || r.cardId)}</b>
          ${r.own ? '<span class="panel-muted">(ваш запрос)</span>' : `<button class="panel-btn accent" data-action="clanDonateCard" data-id="${escapeHtml(r.id)}">Пожертвовать</button>`}</li>`).join('') : '<li class="panel-empty">Нет запросов карт.</li>';
      const joinRequests = (clan.joinRequests || []).length ? clan.joinRequests.map(req => `
        <li class="panel-row"><span class="panel-name">${escapeHtml(req.username)}</span>
          <button class="panel-btn accent" data-action="clanApproveRequest" data-id="${escapeHtml(req.userId)}">Принять</button>
          <button class="panel-btn" data-action="clanRejectRequest" data-id="${escapeHtml(req.userId)}">Отклонить</button></li>`).join('') : '<li class="panel-empty">Нет заявок.</li>';
      body = `
        <section class="panel-section clan-header">
          <div class="clan-icon">${escapeHtml(clan.avatar || clan.icon || '⚔')}</div>
          <div><h3>${escapeHtml(clan.name)}</h3><p class="panel-muted">${escapeHtml(clan.description || '')} · Герб: ${escapeHtml(clan.emblem || 'shield')} · ${clan.joinMode === 'request' ? 'по запросу' : 'открытый'}</p></div>
          <button class="panel-btn" data-action="clanLeave">Выйти</button>
        </section>
        <section class="panel-section"><h3>Участники (${(clan.members || []).length}/10)</h3><ul class="panel-list">${members}</ul></section>
        ${isLeader && clan.joinMode === 'request' ? `<section class="panel-section"><h3>Заявки на вступление</h3><ul class="panel-list">${joinRequests}</ul></section>` : ''}
        <section class="panel-section">
          <h3>Клановый чат</h3>
          <div class="clan-chat-log" id="clan-chat-log">${chat}</div>
          <div class="panel-row panel-search"><input id="clan-chat-input" type="text" maxlength="300" placeholder="Сообщение…"><button class="panel-btn accent" data-action="clanChat">Отправить</button></div>
        </section>
        <section class="panel-section">
          <h3>Карты клана: запрос и пожертвование</h3>
          <div class="panel-row panel-search"><select id="clan-request-card">${cardOptions}</select><button class="panel-btn accent" data-action="clanRequestCard">Запросить карту</button></div>
          <ul class="panel-list">${requests}</ul>
        </section>`;
    }

    el.innerHTML = `<div class="panel-card"><header class="panel-header"><span>🛡 Клан</span><button class="panel-close" data-action="closePanel">✕</button></header>${body}
      ${clanError ? `<p class="panel-error">${escapeHtml(clanError)}</p>` : ''}${clanMessage ? `<p class="panel-ok">${escapeHtml(clanMessage)}</p>` : ''}</div>`;
    wirePanel(el);
    // Clan avatar / emblem picker.
    const avatarPicker = document.getElementById('clan-avatar');
    if (avatarPicker) { for (const btn of avatarPicker.querySelectorAll('.avatar-choice')) { btn.addEventListener('click', () => { const hidden = document.getElementById('clan-icon'); if (hidden) hidden.value = btn.getAttribute('data-avatar') || '⚔'; for (const b of avatarPicker.querySelectorAll('.avatar-choice')) b.classList.toggle('selected', b === btn); }); } }
    for (const id of PRESERVE_IDS) { const node = document.getElementById(id); if (node && savedValues[id] != null && node.value != null) node.value = savedValues[id]; }
    if (savedFocusId) { const node = document.getElementById(savedFocusId); if (node) node.focus(); }

    const chatLog = document.getElementById('clan-chat-log'); if (chatLog) chatLog.scrollTop = chatLog.scrollHeight;
    const chatInput = document.getElementById('clan-chat-input');
    if (chatInput) { chatInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); clanChat(chatInput.value); chatInput.value = ''; } }); }
    const searchInput = document.getElementById('clan-search-input');
    if (searchInput) { searchInput.addEventListener('input', () => { clanSearchDraft = searchInput.value; }); searchInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); clanSearch(searchInput.value); } }); }
    const reqSel = document.getElementById('clan-request-card'); if (reqSel) reqSel.addEventListener('change', () => { clanRequestCard = reqSel.value; });
  }

  function wirePanel(el) {
    for (const btn of el.querySelectorAll('[data-action]')) {
      btn.addEventListener('click', () => handlePanelAction(btn.getAttribute('data-action'), btn.getAttribute('data-id'), el));
    }
  }

  function handlePanelAction(action, id, el) {
    switch (action) {
      case 'closePanel': if (window.DaunHooks && window.DaunHooks.setTab) window.DaunHooks.setTab('battle'); else activeTab = 'battle'; break;
      case 'friendSearch': { const input = document.getElementById('friend-search-input'); friendSearch((input && input.value) || ''); break; }
      case 'friendRequest': friendRequest(id); break;
      case 'friendAccept': friendAccept(id); break;
      case 'friendDecline': friendDecline(id); break;
      case 'friendCancel': friendCancel(id); break;
      case 'friendRemove': friendRemove(id); break;
      case 'duelInvite': duelInvite(id); break;
      case 'duelAccept': duelAccept(id); break;
      case 'duelDecline': duelDecline(id); break;
      case 'clanCreate': {
        const name = (document.getElementById('clan-name') || {}).value || '';
        const icon = (document.getElementById('clan-icon') || {}).value || '⚔';
        const description = (document.getElementById('clan-description') || {}).value || '';
        const emblem = (document.getElementById('clan-emblem') || {}).value || 'shield';
        const joinMode = (document.getElementById('clan-join-mode') || {}).value || 'open';
        clanCreate(name, icon, description, icon, emblem, joinMode); break;
      }
      case 'clanSearch': { const input = document.getElementById('clan-search-input'); clanSearch((input && input.value) || ''); break; }
      case 'clanJoin': clanJoin(id); break;
      case 'clanApproveRequest': clanReviewRequest(id, true); break;
      case 'clanRejectRequest': clanReviewRequest(id, false); break;
      case 'clanTransferLeader': clanTransferLeader(id); break;
      case 'clanLeave': clanLeave(); break;
      case 'viewProfile': viewProfile(id); break;
      case 'clanChat': { const input = document.getElementById('clan-chat-input'); if (input) { clanChat(input.value); input.value = ''; } break; }
      case 'clanRequestCard': { const sel = document.getElementById('clan-request-card'); clanRequestCardSend((sel && sel.value) || clanRequestCard); break; }
      case 'clanDonateCard': clanDonateCard(id); break;
      default: break;
    }
    void el;
  }

  /* ---------------- panel visibility ---------------- */
  function syncPanels(tab) {
    activeTab = tab || 'battle';
    const friendsEl = document.getElementById('friends-overlay'); const clansEl = document.getElementById('clans-overlay');
    const showFriends = activeTab === 'friends' && authed; const showClans = activeTab === 'clans' && authed;
    if (friendsEl) friendsEl.style.display = showFriends ? 'flex' : 'none';
    if (clansEl) clansEl.style.display = showClans ? 'flex' : 'none';
    if (activeTab !== panelRenderedTab) {
      panelRenderedTab = activeTab;
      if (showFriends) { wsSend({ type: 'friendList' }); }
      if (showClans) { wsSend({ type: 'clanState' }); clanSearch(''); }
      renderPanels();
    }
  }
  function onTabChange(tab) { syncPanels(tab); }
  function renderFriendsCanvas(api) { renderSimpleCanvasTab(api, 'Друзья', 'Поиск, заявки, статусы и дружеские дуэли.'); }
  function renderClansCanvas(api) { renderSimpleCanvasTab(api, 'Клан', 'Создание, поиск, чат, запросы и пожертвование карт.'); }
  function renderSimpleCanvasTab(api, title, subtitle) {
    api.drawText(title, api.W / 2, 137, 22, '#ffe49a', 'center', '900');
    api.drawText(subtitle, api.W / 2, 165, 11, '#9fc4af', 'center', '800', api.W - 80);
    api.fillRound(42, 200, api.W - 84, 500, 20, 'rgba(255,255,255,.04)');
  }

  /* ---------------- DOM init ---------------- */
  function initAuthDom() {
    const form = document.getElementById('auth-overlay'); if (!form) return;
    const usernameEl = document.getElementById('auth-username'); const passwordEl = document.getElementById('auth-password'); const errorEl = document.getElementById('auth-error');
    function setErr(text) { if (errorEl) errorEl.textContent = text || ''; }
    function savedUsername() { try { return localStorage.getItem(USERNAME_KEY) || ''; } catch (_) { return ''; } }
    if (usernameEl && !usernameEl.value) usernameEl.value = savedUsername();
    async function attempt(fn) {
      setErr('');
      const username = usernameEl ? usernameEl.value.trim() : ''; const password = passwordEl ? passwordEl.value : '';
      if (!username || !password) { setErr('Введите логин и пароль.'); return; }
      try { await fn(username, password); if (passwordEl) passwordEl.value = ''; }
      catch (err) { setErr(err.message || 'Ошибка. Проверьте сервер.'); }
    }
    const loginBtn = document.getElementById('auth-login'); if (loginBtn) loginBtn.addEventListener('click', () => attempt(login));
    const registerBtn = document.getElementById('auth-register'); if (registerBtn) registerBtn.addEventListener('click', () => attempt((u, p) => register(u, p, selectedAvatarId())));
    if (passwordEl) passwordEl.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); attempt(login); } });
    if (usernameEl) usernameEl.addEventListener('keydown', e => { if (e.key === 'Enter' && passwordEl) passwordEl.focus(); });
    // Registration avatar choice.
    function selectedAvatarId() { const hidden = document.getElementById('auth-avatar'); return (hidden && hidden.value) || 'king'; }
    const avatarChoices = document.getElementById('auth-avatar-choices');
    if (avatarChoices) { for (const btn of avatarChoices.querySelectorAll('.avatar-choice')) { btn.addEventListener('click', () => { const hidden = document.getElementById('auth-avatar'); if (hidden) hidden.value = btn.getAttribute('data-avatar-id') || 'king'; for (const b of avatarChoices.querySelectorAll('.avatar-choice')) b.classList.toggle('selected', b === btn); }); } }
  }

  async function init() { showLoading(); initAuthDom(); try { await autoLogin(); } finally { finishLoading(); } }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  window.DaunMultiplayer = {
    SERVER_URL: serverUrl(),
    serverUrl,
    register, login, logout, autoLogin,
    isAuthed, isMatchmaking, isMatchActive,
    findMatch, cancelMatch, leaveMatch, playCard,
    syncProgress, pullProgress, replaceProgress,
    friendSearch, friendRequest, friendAccept, friendDecline, friendCancel, friendRemove,
    duelInvite, duelAccept, duelDecline,
    clanCreate, clanSearch, clanJoin, clanReviewRequest, clanTransferLeader, clanLeave, clanChat, clanRequestCardSend, clanDonateCard,
    viewProfile,
    syncPanels, onTabChange, renderPanels,
    renderFriendsCanvas, renderClansCanvas,
    get currentUser() { return currentUser; },
    get clan() { return clan; },
    get matchmakingSince() { return matchmakingSince; },
    wsSend
  };
})();
