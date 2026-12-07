/* =========================================================
   DAUN ROYALE — synthesized sound effects (pure Web Audio API)
   No external audio files. Lazily creates an AudioContext,
   unlocks it on the first user gesture (mobile-friendly),
   and exposes window.DaunSound.
   ========================================================= */
(function () {
  'use strict';

  const STORAGE_KEY = 'daun-royale-sound-muted';
  const MASTER_VOLUME = 0.5;

  let ctx = null;
  let master = null;
  let noiseBuffer = null;
  let muted = readMuted();
  let silentUnlockPlayed = false;
  let lastPlayed = {};

  function readMuted() {
    try { return localStorage.getItem(STORAGE_KEY) === '1'; } catch (_) { return false; }
  }
  function writeMuted(value) {
    try { localStorage.setItem(STORAGE_KEY, value ? '1' : '0'); } catch (_) { /* private mode */ }
  }

  /* ---------------- context ---------------- */
  function audioCtx() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch (_) { ctx = null; return null; }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : MASTER_VOLUME;
    master.connect(ctx.destination);
    // Pre-render a second of white noise for percussive layers.
    try {
      const len = Math.floor(ctx.sampleRate);
      noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    } catch (_) { noiseBuffer = null; }
    return ctx;
  }

  function unlock() {
    const c = audioCtx(); if (!c) return;
    if (c.state === 'suspended') { try { c.resume(); } catch (_) { /* noop */ } }
    // iOS/Android unlock: play a one-sample silent buffer inside a user gesture.
    if (!silentUnlockPlayed) {
      try {
        const src = c.createBufferSource();
        src.buffer = c.createBuffer(1, 1, c.sampleRate);
        src.connect(c.destination);
        src.start(0);
        silentUnlockPlayed = true;
      } catch (_) { /* noop */ }
    }
  }

  /* First touch/click anywhere on the page unlocks audio (mobile browsers). */
  function bindAutoUnlock() {
    const events = ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'click', 'keydown'];
    for (const ev of events) {
      try { document.addEventListener(ev, unlock, { capture: true, passive: true }); } catch (_) { document.addEventListener(ev, unlock, true); }
    }
  }

  function now() { return (window.performance && performance.now()) || Date.now(); }

  /* Simple per-sound rate limiting so battle hordes stay readable. */
  function canPlay(type, minGapMs) {
    const t = now(); const last = lastPlayed[type] || 0;
    if (t - last < (minGapMs || 0)) return false;
    lastPlayed[type] = t; return true;
  }

  /* ---------------- synthesis helpers ---------------- */
  function env(g, start, attack, dur, peak) {
    const p = Math.max(0.0001, peak == null ? 0.4 : peak);
    const a = Math.max(0.001, attack || 0.004);
    g.gain.cancelScheduledValues(start);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(p, start + a);
    g.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(a + 0.01, dur));
  }

  function tone(opts) {
    const c = audioCtx(); if (!c || muted) return;
    const start = c.currentTime + (opts.delay || 0);
    const dur = Math.max(0.03, opts.dur || 0.15);
    const o = c.createOscillator(); const g = c.createGain();
    o.type = opts.type || 'sine';
    const f0 = Math.max(1, opts.freq || 440);
    o.frequency.setValueAtTime(f0, start);
    if (opts.freqMid != null) o.frequency.linearRampToValueAtTime(Math.max(1, opts.freqMid), start + dur * 0.45);
    if (opts.freqEnd != null) o.frequency.exponentialRampToValueAtTime(Math.max(1, opts.freqEnd), start + dur);
    if (opts.detune) o.detune.value = opts.detune;
    let out = o;
    if (opts.filter) {
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = opts.filter;
      o.connect(f); out = f;
    }
    out.connect(g); g.connect(master);
    env(g, start, opts.attack, dur, opts.gain != null ? opts.gain : 0.4);
    o.start(start); o.stop(start + dur + 0.08);
  }

  function noise(opts) {
    const c = audioCtx(); if (!c || muted || !noiseBuffer) return;
    const start = c.currentTime + (opts.delay || 0);
    const dur = Math.max(0.03, opts.dur || 0.12);
    const src = c.createBufferSource(); src.buffer = noiseBuffer;
    src.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = opts.filterType || 'bandpass';
    filter.frequency.setValueAtTime(Math.max(1, opts.freq || 1000), start);
    if (opts.freqEnd != null) filter.frequency.exponentialRampToValueAtTime(Math.max(1, opts.freqEnd), start + dur);
    if (opts.q != null) filter.Q.value = opts.q;
    const g = c.createGain(); g.connect(master); filter.connect(g); src.connect(filter);
    env(g, start, opts.attack || 0.003, dur, opts.gain != null ? opts.gain : 0.35);
    src.start(start); src.stop(start + dur + 0.05);
  }

  function chord(freqs, opts = {}) {
    for (let i = 0; i < freqs.length; i++) {
      tone({ ...opts, freq: freqs[i], delay: (opts.delay || 0) + (opts.stagger || 0) * i, gain: (opts.gain != null ? opts.gain : 0.25) * (opts.gainScale || 1) });
    }
  }

  /* ---------------- sound palette ---------------- */

  /* Clicks: short bright blip. */
  function click() {
    if (!canPlay('click', 40)) return;
    tone({ freq: 880, freqEnd: 1320, dur: 0.055, type: 'square', gain: 0.16, attack: 0.002 });
    tone({ freq: 1760, dur: 0.05, type: 'sine', gain: 0.08, delay: 0.012 });
  }

  /* Menu tab switch: softer two-note chime. */
  function tab() {
    if (!canPlay('tab', 60)) return;
    tone({ freq: 520, dur: 0.05, type: 'triangle', gain: 0.18 });
    tone({ freq: 784, dur: 0.07, type: 'triangle', gain: 0.14, delay: 0.03 });
  }

  /* Card deployment onto the arena: thud + whoosh + sparkle. */
  function deploy() {
    if (!canPlay('deploy', 60)) return;
    tone({ freq: 240, freqEnd: 90, dur: 0.15, type: 'sine', gain: 0.5 });
    noise({ freq: 500, freqEnd: 1400, dur: 0.13, gain: 0.28, filterType: 'bandpass', q: 1.1 });
    tone({ freq: 523.25, dur: 0.11, type: 'triangle', gain: 0.16, delay: 0.05 });
    tone({ freq: 783.99, dur: 0.14, type: 'triangle', gain: 0.12, delay: 0.09 });
  }

  /* Evolution appearance: rising sparkle + shimmer. */
  function evolution() {
    if (!canPlay('evolution', 120)) return;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    for (let i = 0; i < notes.length; i++) {
      tone({ freq: notes[i], dur: 0.14, type: 'sine', gain: 0.16, delay: i * 0.055 });
      tone({ freq: notes[i] * 2, dur: 0.1, type: 'triangle', gain: 0.07, delay: i * 0.055 + 0.02 });
    }
    noise({ freq: 3000, freqEnd: 7000, dur: 0.4, gain: 0.14, filterType: 'highpass', q: 0.7, delay: 0.08 });
    tone({ freq: 261.63, dur: 0.35, type: 'sine', gain: 0.22 });
  }

  /* Heroism appearance: golden heroic fanfare + bright shimmer. */
  function heroism() {
    if (!canPlay('heroism', 120)) return;
    const notes = [392, 493.88, 587.33, 783.99];
    for (let i = 0; i < notes.length; i++) tone({ freq: notes[i], dur: 0.16, type: 'square', gain: 0.12, delay: i * 0.06 });
    chord([523.25, 659.25, 783.99, 1046.5], { dur: 0.4, type: 'triangle', gain: 0.13, delay: 0.26 });
    noise({ freq: 2500, freqEnd: 6000, dur: 0.45, gain: 0.12, filterType: 'highpass', q: 0.6, delay: 0.2 });
  }

  /* Melee hit: punchy impact + metallic clank + body thud. */
  function meleeHit() {
    if (!canPlay('meleeHit', 55)) return;
    noise({ freq: 900, freqEnd: 300, dur: 0.08, gain: 0.32, filterType: 'bandpass', q: 1.4 });
    tone({ freq: 190, freqEnd: 80, dur: 0.1, type: 'square', gain: 0.22 });
    tone({ freq: 2600, dur: 0.04, type: 'triangle', gain: 0.1 });
  }

  /* Arrow shot: bow release swish + string twang. */
  function arrowShot() {
    if (!canPlay('arrowShot', 50)) return;
    noise({ freq: 1200, freqEnd: 500, dur: 0.12, gain: 0.26, filterType: 'bandpass', q: 1.2 });
    tone({ freq: 320, freqEnd: 170, dur: 0.09, type: 'triangle', gain: 0.18 });
  }

  /* Tower shot: meatier tower/cannon/arrow volley from a tower. */
  function towerShot() {
    if (!canPlay('towerShot', 70)) return;
    tone({ freq: 150, freqEnd: 55, dur: 0.14, type: 'square', gain: 0.4 });
    noise({ freq: 800, freqEnd: 300, dur: 0.15, gain: 0.28, filterType: 'lowpass', q: 0.8 });
    tone({ freq: 110, dur: 0.1, type: 'sine', gain: 0.28 });
  }

  /* Generic shot (magic orb, rock, cannon ball…). */
  function shot() {
    if (!canPlay('shot', 55)) return;
    tone({ freq: 420, freqEnd: 180, dur: 0.12, type: 'triangle', gain: 0.24 });
    noise({ freq: 1000, freqEnd: 400, dur: 0.1, gain: 0.2, filterType: 'bandpass', q: 1 });
  }

  /* Fireball explosion: deep boom + crackle + fire whoosh. */
  function fireballExplosion() {
    if (!canPlay('fireballExplosion', 90)) return;
    tone({ freq: 120, freqEnd: 35, dur: 0.5, type: 'sine', gain: 0.65 });
    tone({ freq: 60, freqEnd: 30, dur: 0.4, type: 'triangle', gain: 0.32 });
    noise({ freq: 800, freqEnd: 100, dur: 0.45, gain: 0.5, filterType: 'lowpass', q: 0.7 });
    noise({ freq: 2500, freqEnd: 800, dur: 0.22, gain: 0.24, filterType: 'highpass', q: 0.5, delay: 0.02 });
  }

  /* Lightning: sharp crack + electric zap + stuttering crackle + rumble. */
  function lightning() {
    if (!canPlay('lightning', 90)) return;
    noise({ freq: 4500, freqEnd: 1500, dur: 0.08, gain: 0.45, filterType: 'highpass', q: 0.6 });
    tone({ freq: 1800, freqEnd: 200, dur: 0.18, type: 'sawtooth', gain: 0.3 });
    tone({ freq: 90, freqEnd: 45, dur: 0.32, type: 'sine', gain: 0.28, delay: 0.03 });
    for (let i = 0; i < 4; i++) noise({ freq: 3000, dur: 0.03, gain: 0.22, filterType: 'highpass', q: 0.5, delay: 0.03 + i * 0.045 });
  }

  /* Freeze: icy chime + shimmer + frosty wash. */
  function freeze() {
    if (!canPlay('freeze', 90)) return;
    tone({ freq: 1567.98, dur: 0.28, type: 'sine', gain: 0.26 });      // G6
    tone({ freq: 2093.0, dur: 0.32, type: 'sine', gain: 0.2, delay: 0.05 }); // C7
    tone({ freq: 2637.02, dur: 0.36, type: 'sine', gain: 0.14, delay: 0.1 }); // E7
    tone({ freq: 440, freqEnd: 330, dur: 0.3, type: 'triangle', gain: 0.1 });
    noise({ freq: 2500, freqEnd: 6000, dur: 0.3, gain: 0.18, filterType: 'highpass', q: 0.8 });
  }

  /* Tower destroyed: crumble + boom + clatter + scorch rumble. */
  function towerDestroyed() {
    if (!canPlay('towerDestroyed', 200)) return;
    tone({ freq: 110, freqEnd: 30, dur: 0.6, type: 'sine', gain: 0.65 });
    tone({ freq: 55, freqEnd: 28, dur: 0.5, type: 'triangle', gain: 0.3 });
    noise({ freq: 600, freqEnd: 80, dur: 0.55, gain: 0.5, filterType: 'lowpass', q: 0.6 });
    noise({ freq: 1500, freqEnd: 400, dur: 0.3, gain: 0.28, filterType: 'bandpass', q: 1, delay: 0.03 });
    for (let i = 0; i < 6; i++) {
      noise({ freq: 700 + Math.random() * 900, dur: 0.05, gain: 0.18, filterType: 'bandpass', q: 2, delay: 0.06 + i * 0.05 });
    }
  }

  /* Emoji reaction: bouncy pop + sparkle + little chime. */
  function emoji() {
    if (!canPlay('emoji', 60)) return;
    tone({ freq: 523.25, freqEnd: 783.99, dur: 0.09, type: 'square', gain: 0.22 });
    tone({ freq: 1046.5, dur: 0.12, type: 'sine', gain: 0.18, delay: 0.055 });
    noise({ freq: 3000, dur: 0.08, gain: 0.13, filterType: 'highpass', q: 0.5 });
  }

  /* Chest opened: lid creak + reward arpeggio + sparkles. */
  function chestOpen() {
    if (!canPlay('chestOpen', 150)) return;
    noise({ freq: 400, freqEnd: 1200, dur: 0.25, gain: 0.22, filterType: 'bandpass', q: 1.5 });
    const notes = [392, 523.25, 659.25, 783.99];
    for (let i = 0; i < notes.length; i++) tone({ freq: notes[i], dur: i === notes.length - 1 ? 0.3 : 0.12, type: 'triangle', gain: 0.28, delay: 0.14 + i * 0.12 });
    for (let i = 0; i < 8; i++) tone({ freq: 1500 + i * 220, dur: 0.08, type: 'sine', gain: 0.1, delay: 0.3 + i * 0.05 });
  }

  /* Victory fanfare: bright triumphant arpeggio + final chord + drums. */
  function victory() {
    if (!canPlay('victory', 400)) return;
    const seq = [
      { f: 523.25, d: 0.13, t: 0 },
      { f: 523.25, d: 0.13, t: 0.15 },
      { f: 523.25, d: 0.13, t: 0.30 },
      { f: 659.25, d: 0.28, t: 0.45 },
      { f: 587.33, d: 0.13, t: 0.78 },
      { f: 659.25, d: 0.13, t: 0.93 },
      { f: 783.99, d: 0.55, t: 1.08 }
    ];
    for (const n of seq) {
      tone({ freq: n.f, dur: n.d, type: 'square', gain: 0.2, delay: n.t });
      tone({ freq: n.f / 2, dur: n.d, type: 'triangle', gain: 0.16, delay: n.t });
    }
    chord([523.25, 659.25, 783.99, 1046.5], { dur: 1.1, type: 'square', gain: 0.13, delay: 1.05 });
    chord([261.63, 329.63, 392.0], { dur: 1.1, type: 'triangle', gain: 0.14, delay: 1.05 });
    // Drum thumps.
    for (let i = 0; i < 4; i++) tone({ freq: 120, freqEnd: 45, dur: 0.14, type: 'sine', gain: 0.4, delay: i * 0.15 });
    noise({ freq: 5000, dur: 0.25, gain: 0.15, filterType: 'highpass', q: 0.5, delay: 1.05 });
  }

  /* Defeat fanfare: slow somber descent + low rumble. */
  function defeat() {
    if (!canPlay('defeat', 400)) return;
    const seq = [
      { f: 523.25, d: 0.2, t: 0 },
      { f: 493.88, d: 0.2, t: 0.24 },
      { f: 440.0, d: 0.2, t: 0.48 },
      { f: 349.23, d: 0.85, t: 0.72 }
    ];
    for (const n of seq) {
      tone({ freq: n.f, dur: n.d, type: 'triangle', gain: 0.24, delay: n.t });
      tone({ freq: n.f / 2, dur: n.d, type: 'sine', gain: 0.18, delay: n.t });
    }
    tone({ freq: 98, freqEnd: 55, dur: 1.0, type: 'sine', gain: 0.3, delay: 0.7 });
    noise({ freq: 300, freqEnd: 80, dur: 0.8, gain: 0.22, filterType: 'lowpass', q: 0.7, delay: 0.7 });
  }

  /* Draw: neutral two-note shrug. */
  function draw() {
    if (!canPlay('draw', 400)) return;
    tone({ freq: 440, dur: 0.18, type: 'triangle', gain: 0.2 });
    tone({ freq: 440, dur: 0.3, type: 'triangle', gain: 0.18, delay: 0.22 });
  }

  /* ---------------- mute toggle ---------------- */
  function syncToggles() {
    const icon = muted ? '🔇' : '🔊';
    const label = muted ? 'Включить звук' : 'Выключить звук';
    let els;
    try { els = document.querySelectorAll('.sound-toggle'); } catch (_) { return; }
    for (const el of els) {
      el.textContent = icon;
      el.setAttribute('aria-label', label);
      el.setAttribute('aria-pressed', muted ? 'true' : 'false');
      el.title = label;
    }
  }

  function setMuted(value) {
    muted = !!value; writeMuted(muted);
    if (master) master.gain.value = muted ? 0 : MASTER_VOLUME;
    syncToggles(); return muted;
  }
  function isMuted() { return muted; }
  function toggle() { unlock(); setMuted(!muted); if (!muted) click(); return muted; }

  function bindToggles() {
    let els;
    try { els = document.querySelectorAll('.sound-toggle'); } catch (_) { return; }
    for (const el of els) {
      if (el._soundToggleBound) continue; el._soundToggleBound = true;
      el.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); toggle(); });
      el.addEventListener('pointerdown', (e) => { e.stopPropagation(); unlock(); }, { passive: true });
    }
    syncToggles();
  }

  /* Clicks on real DOM buttons (menus, panels, auth…) get a click sound.
     Canvas-rendered buttons are hooked in game.js / ui.js. */
  function bindDomClicks() {
    try {
      document.addEventListener('click', (e) => {
        const t = e.target;
        if (!t || !t.closest) return;
        if (t.closest('.sound-toggle')) return;              // handled by toggle itself
        const hit = t.closest('button, .panel-btn, [role="button"], .avatar-choice');
        if (!hit) return;
        if (hit.disabled) return;
        click();
      });
    } catch (_) { /* noop */ }
  }

  function init() {
    bindAutoUnlock(); bindToggles(); bindDomClicks(); syncToggles();
  }

  window.DaunSound = {
    unlock, click, tab, deploy, evolution, heroism,
    meleeHit, arrowShot, towerShot, shot,
    fireballExplosion, lightning, freeze, towerDestroyed,
    emoji, chestOpen, victory, defeat, draw,
    setMuted, isMuted, toggle,
    // Friendly aliases.
    fireball: fireballExplosion, chest: chestOpen, cardDeploy: deploy, hit: meleeHit,
    syncToggles, init
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
