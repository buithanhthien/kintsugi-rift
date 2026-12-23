(function (global) {
  'use strict';

  var K = (global.Kintsugi = global.Kintsugi || {});
  var Tex = K.Textures;
  var Aud = K.Audio;

  var KEYS = {
    best: 'kintsugi_rift_best_combo_v1',
    muted: 'kintsugi_rift_muted_v1',
    mode: 'kintsugi_rift_mode_v1',
    theme: 'kintsugi_rift_theme_v1',
  };

  var WORLD_R = 1.0;
  var EXTENT = Tex.WORLD_EXTENT; // 1.12
  var CHIP_R = 0.058;
  var MAX_CRACKS = 2;
  var RIM_ARCS = 3;
  var BREACH_DEBOUNCE = 0.25;
  var ZEN_FADE_AT = 220;
  var GAMEOVER_LOCK = 0.55;
  var BREACH_PAUSE = 0.42;

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function normAngle(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }

  function rStore(k, fb) { try { var v = global.localStorage.getItem(k); return v === null ? fb : v; } catch (e) { return fb; } }
  function wStore(k, v) { try { global.localStorage.setItem(k, String(v)); } catch (e) {} }

  function byId(id) { return document.getElementById(id); }
  var canvas = byId('game-canvas'), mainCtx = canvas.getContext('2d');
  var metaTheme = byId('meta-theme-color');
  var btnMute = byId('btn-mute'), btnMode = byId('btn-mode'), btnTheme = byId('btn-theme');
  var btnReset = byId('btn-reset'), btnHideHud = byId('btn-hide-hud'), btnShowHud = byId('btn-show-hud');
  var ovAttract = byId('overlay-attract'), btnPlay = byId('btn-play');
  var modeReflex = byId('attract-mode-reflex'), modeZen = byId('attract-mode-zen');
  var themeDots = document.querySelectorAll('.theme-dot');
  var ovOver = byId('overlay-gameover'), statBest = byId('stat-best'), statSeamless = byId('stat-seamless'), statForks = byId('stat-forks');
  var btnSavePng = byId('btn-save-png'), btnReplay = byId('btn-replay');
  var ovExport = byId('overlay-export'), exportImg = byId('export-preview-img'), btnExportClose = byId('btn-export-close');
  var ctrlLeft = byId('ctrl-left'), ctrlHold = byId('ctrl-hold'), ctrlRight = byId('ctrl-right');

  var glazeCanvas = document.createElement('canvas');
  glazeCanvas.width = glazeCanvas.height = Tex.OFFSCREEN_SIZE;
  var artworkCanvas = document.createElement('canvas');
  artworkCanvas.width = artworkCanvas.height = Tex.OFFSCREEN_SIZE;
  var artworkCtx = artworkCanvas.getContext('2d');

  var savedBest = parseInt(rStore(KEYS.best, '0'), 10);
  if (!isFinite(savedBest) || savedBest < 0) savedBest = 0;

  var S = {
    phase: 'ATTRACT', // ATTRACT | PLAYING | GAME_OVER
    mode: rStore(KEYS.mode, 'REFLEX') === 'ZEN' ? 'ZEN' : 'REFLEX',
    theme: Tex.THEMES[rStore(KEYS.theme, 'indigo')] ? rStore(KEYS.theme, 'indigo') : 'indigo',
    muted: rStore(KEYS.muted, '0') === '1',
    hudHidden: false,
    combo: 0, bestCombo: savedBest, totalJudged: 0, perfectCount: 0,
    sealedForks: 0, sealedSegments: 0, rimBreaches: 0, lastNodeKind: 'TURN',
    activeCracks: [], spawnCooldown: 0, breachDebounce: 0, zenSlowTimer: 0,
    hitStopTimer: 0, gameOverTimer: 0,
    shakeTime: 0, shakeDuration: 0, shakeAmp: 0,
    glints: [], particles: [], ripples: [],
    plateScale: 1.0, plateShiftY: 0, seedBase: 1001, glazeSeed: 20261223,
    heldKeys: new Set(), activePointers: new Map(),
    holdSessionLocked: false, holdLockCrackId: null, nextCrackId: 1,
    vw: 0, vh: 0, dpr: 1, cx: 0, cy: 0, R: 160,
  };

  var lastTime = 0;

  function crawlSpeedForCombo(c) { return Math.min(0.46, 0.19 * (1 + Math.min(1.42, c * 0.032))); }
  function minSegDurationForCombo(c) { return Math.max(0.46, 0.92 - c * 0.011); }
  function chipEscapeTime(c) { return Math.max(0.90, 1.40 - c * 0.008); }

  function rayToRim(wx, wy, theta, r) {
    var dx = Math.cos(theta), dy = Math.sin(theta);
    var b = 2 * (wx * dx + wy * dy), c = wx * wx + wy * wy - r * r;
    var disc = b * b - 4 * c;
    if (disc < 0) return 0;
    var t = (-b + Math.sqrt(disc)) * 0.5;
    return t > 0 ? t : 0;
  }

  // Absolute screen direction: LEFT always cos(theta) < 0, RIGHT always cos(theta) > 0
  function chooseGuidedStep(pos, forcedOutward, isZen, preferDir) {
    var wx = pos.x, wy = pos.y, r = Math.hypot(wx, wy);
    var dir = preferDir || (Math.random() < 0.5 ? 'LEFT' : 'RIGHT');
    var theta = 0;

    if (forcedOutward) {
      theta = r < 0.08 ? Math.random() * Math.PI * 2 : Math.atan2(wy, wx) + (Math.random() - 0.5) * 0.44;
      if (Math.abs(Math.cos(theta)) < 0.38) {
        var sx = Math.abs(Math.cos(theta)) < 0.05 ? (wx >= 0 ? 1 : -1) : (Math.cos(theta) >= 0 ? 1 : -1);
        var sy = Math.sin(theta) >= 0 ? 1 : -1;
        theta = Math.atan2(sy * Math.sqrt(1 - 0.16), sx * 0.40);
      }
      return { dir: Math.cos(theta) >= 0 ? 'RIGHT' : 'LEFT', theta: normAngle(theta) };
    }

    // ZEN boundary fold at r >= 0.88: inward toward center with |cos| ≈ 0.57, |sin| ≈ 0.82
    if (isZen && r >= 0.88) {
      dir = wx >= 0 ? 'LEFT' : 'RIGHT';
      return { dir: dir, theta: normAngle(Math.atan2((wy >= 0 ? -1 : 1) * 0.82, (dir === 'LEFT' ? -1 : 1) * 0.57)) };
    }

    if (!preferDir) {
      if (wx > 0.56) dir = 'LEFT';
      else if (wx < -0.56) dir = 'RIGHT';
    }

    for (var i = 0; i < 16; i++) {
      var local = (Math.random() * 2 - 1) * 0.98;
      theta = dir === 'RIGHT' ? local : Math.PI + local;
      if (wy < -0.52 && Math.sin(theta) <= 0.18) continue;
      if (wy > 0.52 && Math.sin(theta) >= -0.18) continue;
      break;
    }

    if (wy < -0.52 && Math.sin(theta) <= 0.18) theta = dir === 'RIGHT' ? 0.42 + Math.random() * 0.52 : Math.PI - (0.42 + Math.random() * 0.52);
    else if (wy > 0.52 && Math.sin(theta) >= -0.18) theta = dir === 'RIGHT' ? -(0.42 + Math.random() * 0.52) : -(Math.PI - (0.42 + Math.random() * 0.52));

    theta = normAngle(theta);
    if (dir === 'RIGHT' && Math.cos(theta) < 0) theta = 0;
    if (dir === 'LEFT' && Math.cos(theta) > 0) theta = Math.PI;
    return { dir: dir, theta: theta };
  }

  function pickNodeKind(forcedOutward) {
    if (forcedOutward) return 'TURN';
    if (S.phase === 'ATTRACT') return S.lastNodeKind !== 'CHIP' && Math.random() < 0.12 ? 'CHIP' : 'TURN';
    if (S.lastNodeKind === 'CHIP' || S.lastNodeKind === 'SPLIT') return 'TURN';
    var roll = Math.random(), canSplit = S.combo >= 18 && S.activeCracks.length < MAX_CRACKS, canChip = S.combo >= 10;
    if (canSplit && roll < 0.16) return 'SPLIT';
    if (canChip && roll < (canSplit ? 0.34 : 0.18)) return 'CHIP';
    return 'TURN';
  }

  function computeFork(nodePos, mainAngle) {
    var sign = mainAngle >= 0 ? -1 : 1;
    var forkAngle = normAngle(mainAngle + sign * (0.62 + Math.random() * 0.45));
    if (Math.abs(normAngle(forkAngle - mainAngle)) < 0.55) forkAngle = normAngle(mainAngle - sign * 0.68);
    if (Math.abs(Math.cos(forkAngle)) < 0.32) {
      var fx = Math.cos(forkAngle) >= 0 ? 0.42 : -0.42;
      forkAngle = Math.atan2((Math.sin(forkAngle) >= 0 ? 1 : -1) * Math.sqrt(1 - fx * fx), fx);
    }
    var rim = rayToRim(nodePos.x, nodePos.y, forkAngle, WORLD_R);
    var len = clamp(0.18 + Math.random() * 0.06, 0.14, Math.max(0.14, rim));
    return { angle: forkAngle, dir: Math.cos(forkAngle) >= 0 ? 'RIGHT' : 'LEFT', len: len, target: { x: nodePos.x + Math.cos(forkAngle) * len, y: nodePos.y + Math.sin(forkAngle) * len } };
  }

  function buildNextPlan(nodePos, forcedOutward) {
    var speed = (S.phase === 'ATTRACT' ? 0.17 : crawlSpeedForCombo(S.combo)) * (forcedOutward ? 1.65 : 1);
    var minDur = S.phase === 'ATTRACT' ? 0.88 : minSegDurationForCombo(S.combo);
    var segLen = clamp(speed * minDur * (1 + Math.random() * 0.25), 0.17, 0.27);
    var step = chooseGuidedStep(nodePos, forcedOutward, S.mode === 'ZEN' || S.phase === 'ATTRACT', null);
    var distRim = rayToRim(nodePos.x, nodePos.y, step.theta, WORLD_R), snapped = false;

    if (forcedOutward) {
      if (distRim - segLen < 0.10 || distRim <= segLen) { segLen = distRim; snapped = true; }
    } else if (distRim < segLen + 0.05) {
      step = chooseGuidedStep(nodePos, false, true, nodePos.x >= 0 ? 'LEFT' : 'RIGHT');
      distRim = rayToRim(nodePos.x, nodePos.y, step.theta, WORLD_R);
      if (segLen > distRim - 0.04) segLen = Math.max(0.11, distRim - 0.04);
    }

    var nextPos = { x: nodePos.x + Math.cos(step.theta) * segLen, y: nodePos.y + Math.sin(step.theta) * segLen };
    if (snapped) { var nr = Math.hypot(nextPos.x, nextPos.y) || 1; nextPos.x /= nr; nextPos.y /= nr; }
    var nodeKind = pickNodeKind(forcedOutward);
    return { dir: step.dir, theta: step.theta, segLen: segLen, duration: segLen / speed, nodePos: nextPos, snappedToRim: snapped, nodeKind: nodeKind, fork: null };
  }

  function applyPlan(crack, startPos, plan, isFirst, isForced) {
    crack.phase = 'TRAVEL';
    crack.startPos = { x: startPos.x, y: startPos.y };
    crack.nodePos = { x: plan.nodePos.x, y: plan.nodePos.y };
    crack.angle = plan.theta;
    crack.dir = plan.dir;
    crack.elapsed = 0;
    crack.duration = isFirst ? 1.0 : plan.duration;
    crack.forcedOutward = !!isForced;
    crack.snappedToRim = !!plan.snappedToRim;
    crack.seed = (S.seedBase += 37);
    crack.nodeKind = plan.nodeKind || 'TURN';
    crack.fork = null;
    crack.chipFill = 0;
    crack.chipElapsed = 0;
    crack.chipEscapeTime = chipEscapeTime(S.combo);
    crack.botTargetOffset = (Math.random() - 0.5) * 0.06;
    crack.botHoldTarget = 0.94 + Math.random() * 0.14;
    crack.botActed = false;
    crack.nextPlan = buildNextPlan(crack.nodePos, isForced);
    if (crack.nodeKind === 'SPLIT' && S.activeCracks.length < MAX_CRACKS) {
      crack.fork = computeFork(crack.nodePos, crack.nextPlan.theta);
    } else if (crack.nodeKind === 'SPLIT') {
      crack.nodeKind = 'TURN';
    }
    return crack;
  }

  function spawnInitialCrack(leadIn) {
    var start = { x: (Math.random() - 0.5) * 0.12, y: (Math.random() - 0.5) * 0.12 };
    var step = chooseGuidedStep(start, false, S.mode === 'ZEN', Math.random() < 0.5 ? 'RIGHT' : 'LEFT');
    var len = leadIn ? 0.19 : 0.18;
    var plan = {
      dir: step.dir, theta: step.theta, segLen: len,
      duration: leadIn ? 1.0 : Math.max(0.55, len / crawlSpeedForCombo(S.combo)),
      nodePos: { x: start.x + Math.cos(step.theta) * len, y: start.y + Math.sin(step.theta) * len },
      snappedToRim: false, nodeKind: 'TURN',
    };
    S.lastNodeKind = 'TURN';
    S.activeCracks.push(applyPlan({ id: S.nextCrackId++ }, start, plan, !!leadIn, false));
  }

  function remainingTime(c) { return c.phase === 'CHIP' ? c.chipEscapeTime - c.chipElapsed : c.duration - c.elapsed; }

  function isHoldDown() {
    if (S.holdSessionLocked) return false;
    if (S.heldKeys.has('Space') || S.heldKeys.has('KeyS') || S.heldKeys.has('ArrowDown')) return true;
    var ptr = false;
    S.activePointers.forEach(function (a) { if (a === 'HOLD') ptr = true; });
    return ptr;
  }

  function selectFocus(cracks) {
    if (cracks.length <= 1) return cracks[0] || null;
    if (isHoldDown() || S.holdLockCrackId !== null) {
      for (var i = 0; i < cracks.length; i++) {
        if (cracks[i].phase === 'CHIP' && (S.holdLockCrackId === null || cracks[i].id === S.holdLockCrackId)) return cracks[i];
      }
    }
    var best = cracks[0], bestRem = remainingTime(best), bestR = Math.hypot(best.nodePos.x, best.nodePos.y);
    for (var j = 1; j < cracks.length; j++) {
      var c = cracks[j], rem = remainingTime(c), r = Math.hypot(c.nodePos.x, c.nodePos.y);
      if (rem < bestRem - 0.0001 || (Math.abs(rem - bestRem) <= 0.0001 && r > bestR)) { best = c; bestRem = rem; bestR = r; }
    }
    return best;
  }

  function shake(amp, dur) { if (amp >= S.shakeAmp || S.shakeTime <= 0) { S.shakeAmp = amp; S.shakeDuration = dur; S.shakeTime = dur; } }
  function addGlint(p0, p1, dur, isChip, r) { S.glints.push({ p0: { x: p0.x, y: p0.y }, p1: { x: p1.x, y: p1.y }, t: 0, duration: dur || 0.28, isChip: !!isChip, radius: r || CHIP_R }); }
  function addDust(pos, n, sc) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, sp = (0.08 + Math.random() * 0.22) * (sc || 1);
      S.particles.push({ x: pos.x, y: pos.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, maxLife: 0.30 + Math.random() * 0.28, size: 0.004 + Math.random() * 0.0055 });
    }
  }
  function addRipple(pos, maxR, dur) { S.ripples.push({ x: pos.x, y: pos.y, t: 0, duration: dur || 0.26, maxR: maxR || 0.095 }); }
  function maybeZenFade() {
    if ((S.mode === 'ZEN' || S.phase === 'ATTRACT') && S.sealedSegments > ZEN_FADE_AT) {
      Tex.fadeArtwork(artworkCtx, 0.05);
      S.sealedSegments = Math.floor(ZEN_FADE_AT * 0.72);
    }
  }

  function commitGold(crack, quality) {
    Tex.drawGoldSeam(artworkCtx, crack.startPos, crack.nodePos, quality, Tex.getTheme(S.theme), crack.seed);
    S.sealedSegments++;
    if (quality === 'PERFECT') addGlint(crack.startPos, crack.nodePos, 0.28, false);
    maybeZenFade();
  }

  function commitDark(crack) {
    Tex.drawDarkCrack(artworkCtx, crack.startPos, crack.nodePos, Tex.getTheme(S.theme), crack.seed);
    S.sealedSegments++;
    maybeZenFade();
  }

  function recordJudgment(quality, bonus) {
    if (S.phase !== 'PLAYING') return;
    S.totalJudged++;
    if (quality === 'PERFECT') S.perfectCount++;
    S.combo += bonus;
    if (S.mode === 'REFLEX' && S.combo > S.bestCombo) {
      S.bestCombo = S.combo;
      wStore(KEYS.best, S.bestCombo);
    }
  }

  function advanceAfterSeal(crack, quality) {
    var isSplit = crack.nodeKind === 'SPLIT';
    var nextPlan = crack.nextPlan || buildNextPlan(crack.nodePos, false);

    if (crack.nodeKind === 'CHIP' && crack.phase !== 'CHIP') {
      crack.phase = 'CHIP';
      crack.chipElapsed = 0;
      crack.chipEscapeTime = chipEscapeTime(S.combo);
      crack.chipFill = 0;
      S.lastNodeKind = 'CHIP';
      return;
    }

    if (isSplit) {
      S.lastNodeKind = 'SPLIT';
      if (quality === 'PERFECT') {
        S.sealedForks++;
        S.hitStopTimer = 0.045;
        addDust(crack.nodePos, 16, 1.35);
        addRipple(crack.nodePos, 0.13, 0.30);
        if (S.phase === 'PLAYING') Aud.playSplitLock(S.combo);
      } else if (crack.fork && S.activeCracks.length < MAX_CRACKS) {
        var fp = { dir: crack.fork.dir, theta: crack.fork.angle, segLen: crack.fork.len, duration: Math.max(0.75, crack.fork.len / (crawlSpeedForCombo(S.combo) * 0.88)), nodePos: crack.fork.target, snappedToRim: false, nodeKind: 'TURN' };
        var branch = applyPlan({ id: S.nextCrackId++ }, crack.nodePos, fp, false, false);
        branch.nextPlan = buildNextPlan(crack.fork.target, false);
        S.activeCracks.push(branch);
      }
    } else {
      S.lastNodeKind = 'TURN';
    }
    applyPlan(crack, crack.nodePos, nextPlan, false, false);
  }

  function judgeDir(inputDir) {
    if (S.phase !== 'PLAYING') return;
    var focus = selectFocus(S.activeCracks);
    if (!focus || focus.phase !== 'TRAVEL') return;

    var deltaT = focus.elapsed - focus.duration;
    var earlyLim = Math.min(0.28, focus.duration * 0.56);
    if (deltaT < -earlyLim) return; // Ignore inputs strictly before GOOD window

    var targetDir = focus.forcedOutward ? focus.dir : (focus.nextPlan ? focus.nextPlan.dir : focus.dir);
    if (inputDir !== targetDir) { triggerMiss(focus); return; }

    var perfWin = focus.nodeKind === 'SPLIT' ? 0.125 : 0.11;
    if (Math.abs(deltaT) <= perfWin) {
      var isSplit = focus.nodeKind === 'SPLIT';
      commitGold(focus, 'PERFECT');
      recordJudgment('PERFECT', isSplit ? 2 : 1);
      addDust(focus.nodePos, isSplit ? 16 : 9, isSplit ? 1.25 : 0.9);
      addRipple(focus.nodePos, isSplit ? 0.12 : 0.085, 0.24);
      if (!isSplit) Aud.playPerfect(S.combo);
      advanceAfterSeal(focus, 'PERFECT');
    } else if (deltaT <= 0.14) {
      commitGold(focus, 'GOOD');
      recordJudgment('GOOD', 1);
      addDust(focus.nodePos, 4, 0.65);
      Aud.playGood(S.combo);
      advanceAfterSeal(focus, 'GOOD');
    } else {
      triggerMiss(focus);
    }
  }

  function sealChip(crack, quality, autoSeal) {
    Tex.drawChipGoldPatch(artworkCtx, crack.nodePos, CHIP_R, quality, Tex.getTheme(S.theme), crack.seed + 5);
    S.sealedSegments++;
    maybeZenFade();
    Aud.stopPourSound();
    if (S.holdLockCrackId === crack.id) S.holdLockCrackId = null;
    if (autoSeal) S.holdSessionLocked = true;
    if (S.phase === 'PLAYING') { recordJudgment(quality, 1); Aud.playChipSeal(quality === 'PERFECT'); }
    if (quality === 'PERFECT') { addGlint(crack.nodePos, crack.nodePos, 0.34, true, CHIP_R); addDust(crack.nodePos, 14, 1.1); addRipple(crack.nodePos, 0.12, 0.28); }
    else { addDust(crack.nodePos, 6, 0.75); }
    S.lastNodeKind = 'CHIP';
    applyPlan(crack, crack.nodePos, crack.nextPlan || buildNextPlan(crack.nodePos, false), false, false);
  }

  function handleRimBreach(crack) {
    var theme = Tex.getTheme(S.theme);
    var r = Math.hypot(crack.nodePos.x, crack.nodePos.y) || 1;
    var rimPos = { x: crack.nodePos.x / r, y: crack.nodePos.y / r };
    Tex.drawDarkCrack(artworkCtx, crack.startPos, rimPos, theme, crack.seed, 0.010);
    Tex.drawRimFracture(artworkCtx, rimPos, Math.atan2(rimPos.y, rimPos.x), theme, crack.seed + 19);

    var idx = S.activeCracks.indexOf(crack);
    if (idx !== -1) S.activeCracks.splice(idx, 1);
    if (S.holdLockCrackId === crack.id) { S.holdLockCrackId = null; Aud.stopPourSound(); }

    if (S.mode !== 'REFLEX' || S.phase !== 'PLAYING') { if (S.activeCracks.length === 0) S.spawnCooldown = 0.25; return; }
    // Debounce simultaneous double breaches so one double-miss cannot unfairly cost 2 lives
    if (S.breachDebounce > 0) { if (S.activeCracks.length === 0) S.spawnCooldown = BREACH_PAUSE; return; }

    S.breachDebounce = BREACH_DEBOUNCE;
    S.rimBreaches = Math.min(RIM_ARCS, S.rimBreaches + 1);
    Aud.playRimBreach();
    shake(5.5, 0.22);
    if (S.rimBreaches >= RIM_ARCS) enterGameOver();
    else if (S.activeCracks.length === 0) S.spawnCooldown = BREACH_PAUSE;
  }

  function triggerMiss(crack) {
    Aud.stopPourSound();
    if (S.holdLockCrackId === crack.id) S.holdLockCrackId = null;
    if (crack.phase === 'CHIP') { Tex.drawChipScar(artworkCtx, crack.nodePos, CHIP_R, Tex.getTheme(S.theme), crack.seed + 13); S.sealedSegments++; }
    else { commitDark(crack); }

    if (S.phase === 'PLAYING') { S.totalJudged++; Aud.playMiss(); shake(3.5, 0.12); }

    if (S.mode === 'ZEN' || S.phase === 'ATTRACT') {
      S.zenSlowTimer = 1.5;
      var zs = chooseGuidedStep(crack.nodePos, false, true, crack.nodePos.x >= 0 ? 'LEFT' : 'RIGHT');
      var zp = { dir: zs.dir, theta: zs.theta, segLen: 0.19, duration: 0.19 / crawlSpeedForCombo(S.combo), nodePos: { x: crack.nodePos.x + Math.cos(zs.theta) * 0.19, y: crack.nodePos.y + Math.sin(zs.theta) * 0.19 }, snappedToRim: false, nodeKind: 'TURN' };
      S.lastNodeKind = 'TURN';
      applyPlan(crack, crack.nodePos, zp, false, false);
      return;
    }

    S.combo = 0;
    var wasSplit = crack.nodeKind === 'SPLIT' && crack.fork && crack.phase !== 'CHIP';
    var forkRef = crack.fork;
    var outPlan = buildNextPlan(crack.nodePos, true);
    S.lastNodeKind = 'TURN';
    applyPlan(crack, crack.nodePos, outPlan, false, true);

    if (wasSplit && forkRef && S.activeCracks.length < MAX_CRACKS) {
      S.activeCracks.push(applyPlan({ id: S.nextCrackId++ }, crack.startPos, buildNextPlan(forkRef.target, true), false, true));
    }
    if (Math.hypot(crack.startPos.x, crack.startPos.y) >= WORLD_R - 0.02) handleRimBreach(crack);
  }

  function bakeGlaze() {
    Tex.bakeGlaze(glazeCanvas, S.theme, S.glazeSeed);
    document.body.setAttribute('data-theme', S.theme);
    if (metaTheme) metaTheme.setAttribute('content', Tex.getTheme(S.theme).themeColor);
    for (var i = 0; i < themeDots.length; i++) {
      themeDots[i].classList.toggle('is-active', themeDots[i].getAttribute('data-theme') === S.theme);
    }
  }

  function clearRun() {
    artworkCtx.clearRect(0, 0, Tex.OFFSCREEN_SIZE, Tex.OFFSCREEN_SIZE);
    S.activeCracks = []; S.glints = []; S.particles = []; S.ripples = [];
    S.shakeTime = 0; S.shakeAmp = 0; S.hitStopTimer = 0; S.zenSlowTimer = 0;
    S.breachDebounce = 0; S.spawnCooldown = 0; S.holdLockCrackId = null; S.holdSessionLocked = false;
    Aud.stopPourSound();
  }

  function syncUI() {
    document.body.setAttribute('data-state', S.phase);
    document.body.setAttribute('data-mode', S.mode);
    document.body.classList.toggle('hud-hidden', S.hudHidden);
    btnMute.setAttribute('aria-pressed', S.muted ? 'true' : 'false');
    btnTheme.disabled = S.phase === 'PLAYING';
    btnTheme.setAttribute('aria-disabled', S.phase === 'PLAYING' ? 'true' : 'false');
    modeReflex.classList.toggle('is-active', S.mode === 'REFLEX');
    modeZen.classList.toggle('is-active', S.mode === 'ZEN');
    ovAttract.hidden = S.phase !== 'ATTRACT';
    ovOver.hidden = S.phase !== 'GAME_OVER';
  }

  function resetRun(nextPhase) {
    S.phase = nextPhase;
    S.combo = 0; S.totalJudged = 0; S.perfectCount = 0; S.sealedForks = 0;
    S.sealedSegments = 0; S.rimBreaches = 0; S.gameOverTimer = 0;
    S.plateScale = 1.0; S.plateShiftY = 0;
    clearRun();
    bakeGlaze();
    spawnInitialCrack(true);
    syncUI();
  }

  function startAttract() { resetRun('ATTRACT'); }
  function startGame() { Aud.unlock(); resetRun('PLAYING'); }

  function enterGameOver() {
    Aud.stopPourSound();
    S.phase = 'GAME_OVER'; S.gameOverTimer = 0; S.activeCracks = []; S.holdLockCrackId = null;
    statBest.textContent = String(S.bestCombo);
    statSeamless.textContent = (S.totalJudged > 0 ? Math.round((S.perfectCount / S.totalJudged) * 100) : 0) + '%';
    statForks.textContent = String(S.sealedForks);
    syncUI();
  }

  function setMode(m) {
    var nm = m === 'ZEN' ? 'ZEN' : 'REFLEX';
    if (S.mode === nm) return;
    S.mode = nm; wStore(KEYS.mode, nm);
    if (S.phase === 'PLAYING') startGame();
    else if (S.phase === 'GAME_OVER') startAttract();
    else syncUI();
  }

  function setTheme(k) {
    if (!Tex.THEMES[k] || S.phase === 'PLAYING') return;
    S.theme = k; wStore(KEYS.theme, k); bakeGlaze();
    if (S.phase === 'ATTRACT') { clearRun(); spawnInitialCrack(true); }
  }

  function cycleTheme() {
    if (S.phase === 'PLAYING') return;
    setTheme(Tex.THEME_ORDER[(Tex.THEME_ORDER.indexOf(S.theme) + 1) % Tex.THEME_ORDER.length]);
  }

  function toggleMute() { S.muted = !S.muted; Aud.setMuted(S.muted); wStore(KEYS.muted, S.muted ? '1' : '0'); syncUI(); }
  function toggleHud(forceVis) { S.hudHidden = typeof forceVis === 'boolean' ? !forceVis : !S.hudHidden; syncUI(); }

  function handleSavePng() {
    Aud.unlock();
    Tex.exportArtworkPNG(glazeCanvas, artworkCanvas, S.theme).then(function (res) {
      if (res && res.ok && res.method === 'preview' && res.dataUrl) {
        exportImg.src = res.dataUrl;
        ovExport.hidden = false;
      }
    });
  }

  function resize() {
    var vw = Math.max(240, global.innerWidth || document.documentElement.clientWidth || 320);
    var vh = Math.max(240, global.innerHeight || document.documentElement.clientHeight || 480);
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    S.vw = vw; S.vh = vh; S.dpr = dpr;
    canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr);
    canvas.style.width = vw + 'px'; canvas.style.height = vh + 'px';
    if (vw >= vh) { S.cx = vw * 0.50; S.cy = vh * 0.50; S.R = Math.max(100, Math.min(vw, vh) * 0.41); }
    else { S.cx = vw * 0.50; S.cy = vh * 0.43; S.R = Math.max(100, Math.min(vw * 0.44, vh * 0.34)); }
    // Never clear artworkCanvas on resize
  }

  function update(dt) {
    if (S.breachDebounce > 0) S.breachDebounce = Math.max(0, S.breachDebounce - dt);
    if (S.zenSlowTimer > 0) S.zenSlowTimer = Math.max(0, S.zenSlowTimer - dt);
    if (S.shakeTime > 0) S.shakeTime = Math.max(0, S.shakeTime - dt);

    if (S.phase === 'GAME_OVER') {
      S.gameOverTimer += dt;
      S.plateScale = lerp(S.plateScale, S.gameOverTimer >= 0.35 ? 0.82 : 0.94, Math.min(1, dt * 4.2));
      S.plateShiftY = lerp(S.plateShiftY, S.vh >= S.vw ? -S.vh * 0.05 : -S.vh * 0.04, Math.min(1, dt * 4.2));
    } else {
      S.plateScale = lerp(S.plateScale, 1.0, Math.min(1, dt * 6.0));
      S.plateShiftY = lerp(S.plateShiftY, 0, Math.min(1, dt * 6.0));
    }

    for (var gi = S.glints.length - 1; gi >= 0; gi--) { S.glints[gi].t += dt; if (S.glints[gi].t >= S.glints[gi].duration) S.glints.splice(gi, 1); }
    for (var ri = S.ripples.length - 1; ri >= 0; ri--) { S.ripples[ri].t += dt; if (S.ripples[ri].t >= S.ripples[ri].duration) S.ripples.splice(ri, 1); }
    for (var pi = S.particles.length - 1; pi >= 0; pi--) {
      var pt = S.particles[pi]; pt.life += dt;
      if (pt.life >= pt.maxLife) S.particles.splice(pi, 1);
      else { pt.x += pt.vx * dt; pt.y += pt.vy * dt; var d = Math.pow(0.08, dt); pt.vx *= d; pt.vy *= d; }
    }

    if (S.phase === 'GAME_OVER') return;
    if (S.hitStopTimer > 0) { S.hitStopTimer = Math.max(0, S.hitStopTimer - dt); return; }

    if (S.activeCracks.length === 0) {
      S.spawnCooldown -= dt;
      if (S.spawnCooldown <= 0) spawnInitialCrack(S.phase === 'ATTRACT');
      Aud.stopPourSound();
      return;
    }

    var focus = selectFocus(S.activeCracks), holding = isHoldDown(), pouring = false, pourFill = 0;
    var snap = S.activeCracks.slice();
    for (var i = 0; i < snap.length; i++) {
      var c = snap[i];
      if (S.activeCracks.indexOf(c) === -1) continue;
      var isFocus = focus && c.id === focus.id, mul = 1.0;
      if (S.mode === 'ZEN' && S.zenSlowTimer > 0) mul *= 0.78;
      if (S.activeCracks.length === 2 && !isFocus && focus) {
        if (focus.phase === 'CHIP' && holding) mul *= 0.45;
        else if (Math.abs(remainingTime(c) - remainingTime(focus)) < 0.30) mul *= 0.55;
      }
      var sdt = dt * mul;

      if (S.phase === 'ATTRACT') {
        if (c.phase === 'TRAVEL') {
          c.elapsed += sdt;
          if (!c.botActed && c.elapsed >= c.duration + c.botTargetOffset) {
            c.botActed = true; commitGold(c, 'PERFECT'); addDust(c.nodePos, 6, 0.7); advanceAfterSeal(c, 'PERFECT');
          }
        } else {
          c.chipElapsed += sdt; c.chipFill = Math.min(1.0, c.chipFill + sdt / 0.38);
          if (c.chipFill >= c.botHoldTarget) sealChip(c, 'PERFECT', false);
        }
        continue;
      }

      if (c.phase === 'CHIP') {
        c.chipElapsed += sdt;
        if (isFocus && holding) {
          S.holdLockCrackId = c.id; pouring = true; c.chipFill += dt / 0.34; pourFill = c.chipFill;
          Aud.updatePourSound(c.chipFill, true);
          if (c.chipFill >= 1.35) { sealChip(c, 'GOOD', true); continue; }
        } else if (c.chipFill > 0 && c.chipFill < 0.58) {
          c.chipFill = Math.max(0, c.chipFill - dt * 0.55);
        }
        if (c.chipElapsed >= c.chipEscapeTime && c.chipFill < 0.58) triggerMiss(c);
      } else {
        c.elapsed += sdt;
        if (c.forcedOutward && c.snappedToRim && c.elapsed >= c.duration) { handleRimBreach(c); continue; }
        if (c.elapsed - c.duration > 0.14) triggerMiss(c);
      }
    }
    if (!pouring) Aud.stopPourSound();
    else if (pourFill > 0) Aud.updatePourSound(pourFill, true);
  }

  function handleHoldRelease() {
    Aud.stopPourSound();
    if (S.phase === 'PLAYING') {
      var target = null;
      if (S.holdLockCrackId !== null) {
        for (var i = 0; i < S.activeCracks.length; i++) if (S.activeCracks[i].id === S.holdLockCrackId) target = S.activeCracks[i];
      }
      if (!target) { var f = selectFocus(S.activeCracks); if (f && f.phase === 'CHIP') target = f; }
      if (target && target.phase === 'CHIP' && !S.holdSessionLocked) {
        if (target.chipFill >= 0.84 && target.chipFill <= 1.25) sealChip(target, 'PERFECT', false);
        else if (target.chipFill >= 0.58 && target.chipFill < 0.84) sealChip(target, 'GOOD', false);
      }
    }
    var still = S.heldKeys.has('Space') || S.heldKeys.has('KeyS') || S.heldKeys.has('ArrowDown');
    if (!still) S.activePointers.forEach(function (a) { if (a === 'HOLD') still = true; });
    if (!still) { S.holdSessionLocked = false; S.holdLockCrackId = null; }
  }

  function w2s(wx, wy, cx, cy, R) { return { x: cx + wx * R, y: cy + wy * R }; }

  function drawChevron(ctx, x, y, a, sz, color, lw, alpha) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.globalAlpha = alpha;
    ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(-sz * 0.55, -sz * 0.65); ctx.lineTo(sz * 0.55, 0); ctx.lineTo(-sz * 0.55, sz * 0.65); ctx.stroke();
    ctx.restore();
  }

  function drawRimArcs(ctx, cx, cy, R, theme) {
    if (S.mode !== 'REFLEX' || S.phase === 'ATTRACT') return;
    var r = R * 1.032, gap = 0.085, span = (Math.PI * 2) / RIM_ARCS - gap, start = -Math.PI * 0.5 + gap * 0.5;
    var rem = RIM_ARCS - S.rimBreaches;
    ctx.save(); ctx.lineCap = 'round';
    for (var i = 0; i < RIM_ARCS; i++) {
      ctx.beginPath(); ctx.arc(cx, cy, r, start + i * (span + gap), start + i * (span + gap) + span);
      if (i < rem) { ctx.strokeStyle = rem === 1 ? theme.rimArcWarn : theme.rimArc; ctx.lineWidth = Math.max(2.2, R * 0.011); ctx.setLineDash([]); }
      else { ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = Math.max(1.4, R * 0.006); ctx.setLineDash([4, 6]); }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawCrack(ctx, c, isFocus, cx, cy, R, theme, nowSec) {
    var p0 = w2s(c.startPos.x, c.startPos.y, cx, cy, R), pN = w2s(c.nodePos.x, c.nodePos.y, cx, cy, R);
    ctx.save(); ctx.globalAlpha = isFocus ? 1.0 : 0.72;

    if (c.phase === 'CHIP') {
      var cr = CHIP_R * R, tr = clamp(c.chipElapsed / c.chipEscapeTime, 0, 1);
      ctx.beginPath(); ctx.arc(pN.x, pN.y, cr, 0, Math.PI * 2);
      ctx.fillStyle = theme.chipFill; ctx.fill();
      ctx.strokeStyle = theme.chipEdge; ctx.lineWidth = Math.max(1.5, R * 0.006); ctx.stroke();
      if (c.chipFill > 0.01) {
        var ir = cr * Math.min(1.06, Math.sqrt(clamp(c.chipFill, 0, 1.15)));
        var g = ctx.createRadialGradient(pN.x, pN.y, ir * 0.08, pN.x, pN.y, ir);
        g.addColorStop(0, theme.goldMid); g.addColorStop(0.7, theme.goldEnd); g.addColorStop(1, theme.goldStart);
        ctx.beginPath(); ctx.arc(pN.x, pN.y, ir, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
      }
      ctx.beginPath(); ctx.arc(pN.x, pN.y, cr * 1.18, 0, Math.PI * 2);
      ctx.strokeStyle = c.chipFill >= 0.84 ? theme.goldMid : 'rgba(242,207,102,0.25)';
      ctx.lineWidth = c.chipFill >= 0.84 ? Math.max(2.2, R * 0.009) : Math.max(1.1, R * 0.004); ctx.stroke();
      ctx.beginPath(); ctx.arc(pN.x, pN.y, cr * 1.38, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * (1 - tr));
      ctx.strokeStyle = tr > 0.72 ? '#E8924F' : theme.telegraphMain; ctx.lineWidth = Math.max(2.4, R * 0.010); ctx.lineCap = 'round'; ctx.stroke();
      ctx.restore(); return;
    }

    var t = clamp(c.elapsed / c.duration, 0, 1);
    var pH = w2s(lerp(c.startPos.x, c.nodePos.x, t), lerp(c.startPos.y, c.nodePos.y, t), cx, cy, R);
    var tx = 0, ty = 0;
    if (c.nodeKind === 'SPLIT' && t > 0.35) {
      var amp = 0.006 * R * clamp((t - 0.35) / 0.65, 0, 1);
      tx = Math.sin(nowSec * 52 + c.id) * amp; ty = Math.cos(nowSec * 47 + c.id) * amp;
    }

    ctx.lineCap = 'round';
    ctx.strokeStyle = theme.crackBevel; ctx.lineWidth = Math.max(2.6, R * 0.011);
    ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(pH.x, pH.y); ctx.stroke();
    ctx.strokeStyle = theme.crackColor; ctx.lineWidth = Math.max(1.8, R * 0.0075);
    ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(pH.x, pH.y); ctx.stroke();

    var tipR = Math.max(8, R * 0.042), tg = ctx.createRadialGradient(pH.x, pH.y, 1, pH.x, pH.y, tipR);
    tg.addColorStop(0, theme.key === 'ivory' ? 'rgba(204,152,34,0.34)' : 'rgba(255,232,140,0.34)');
    tg.addColorStop(1, 'rgba(255,232,140,0)');
    ctx.fillStyle = tg; ctx.beginPath(); ctx.arc(pH.x, pH.y, tipR, 0, Math.PI * 2); ctx.fill();

    var nx = pN.x + tx, ny = pN.y + ty;
    if (c.nodeKind === 'SPLIT' && c.nextPlan && c.fork) {
      var mE = w2s(c.nodePos.x + Math.cos(c.nextPlan.theta) * 0.14, c.nodePos.y + Math.sin(c.nextPlan.theta) * 0.14, cx, cy, R);
      var fE = w2s(c.nodePos.x + Math.cos(c.fork.angle) * 0.12, c.nodePos.y + Math.sin(c.fork.angle) * 0.12, cx, cy, R);
      ctx.save();
      ctx.setLineDash([4, 5]); ctx.strokeStyle = theme.telegraphSub; ctx.lineWidth = Math.max(1.2, R * 0.005);
      ctx.beginPath(); ctx.moveTo(nx, ny); ctx.lineTo(fE.x, fE.y); ctx.stroke();
      ctx.setLineDash([7, 4]); ctx.strokeStyle = theme.telegraphMain; ctx.lineWidth = Math.max(2.2, R * 0.009);
      ctx.beginPath(); ctx.moveTo(nx, ny); ctx.lineTo(mE.x, mE.y); ctx.stroke();
      ctx.restore();
    }

    var dT = c.elapsed - c.duration;
    var inPerf = Math.abs(dT) <= (c.nodeKind === 'SPLIT' ? 0.125 : 0.11);
    var inGood = dT >= -Math.min(0.28, c.duration * 0.56) && dT <= 0.14;
    var ringR = R * lerp(0.068, 0.022, t);

    if (isFocus) {
      ctx.beginPath(); ctx.arc(nx, ny, ringR, 0, Math.PI * 2);
      ctx.strokeStyle = inPerf ? theme.goldMid : inGood ? theme.goldEnd : theme.telegraphSub;
      ctx.lineWidth = inPerf ? Math.max(2.4, R * 0.0095) : Math.max(1.4, R * 0.0055); ctx.stroke();
      ctx.beginPath(); ctx.arc(nx, ny, R * 0.023, 0, Math.PI * 2);
      ctx.strokeStyle = inPerf ? theme.goldMid : 'rgba(242,207,102,0.35)';
      ctx.lineWidth = Math.max(1.2, R * 0.0045); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.arc(nx, ny, ringR * 0.85, 0, Math.PI * 2);
      ctx.strokeStyle = theme.telegraphSub; ctx.lineWidth = Math.max(1.0, R * 0.004); ctx.stroke();
    }

    ctx.beginPath(); ctx.arc(nx, ny, Math.max(3, R * (c.nodeKind === 'CHIP' ? 0.017 : 0.011)), 0, Math.PI * 2);
    ctx.fillStyle = inPerf ? theme.goldMid : c.nodeKind === 'CHIP' ? theme.chipFill : theme.telegraphMain; ctx.fill();
    if (c.nodeKind === 'CHIP') { ctx.strokeStyle = theme.telegraphMain; ctx.lineWidth = Math.max(1.4, R * 0.0055); ctx.stroke(); }

    var ca = c.forcedOutward ? c.angle : (c.nextPlan ? c.nextPlan.theta : c.angle);
    var cd = R * (isFocus ? 0.052 : 0.044);
    drawChevron(ctx, nx + Math.cos(ca) * cd, ny + Math.sin(ca) * cd, ca, Math.max(8, R * (isFocus ? 0.028 : 0.022)), theme.telegraphMain, Math.max(2, R * (isFocus ? 0.009 : 0.0065)), isFocus ? 0.96 : 0.56);
    ctx.restore();
  }

  function render(nowSec) {
    var ctx = mainCtx, theme = Tex.getTheme(S.theme), vw = S.vw, vh = S.vh;
    ctx.save(); ctx.scale(S.dpr, S.dpr);

    var bg = ctx.createRadialGradient(S.cx, S.cy * 0.92, S.R * 0.45, S.cx, S.cy, Math.max(vw, vh) * 0.78);
    bg.addColorStop(0, theme.studioBg); bg.addColorStop(1, theme.studioEdge);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, vw, vh);

    var sx = 0, sy = 0;
    if (S.shakeTime > 0 && S.shakeDuration > 0) {
      var dec = S.shakeTime / S.shakeDuration;
      sx = (Math.random() * 2 - 1) * S.shakeAmp * dec; sy = (Math.random() * 2 - 1) * S.shakeAmp * dec;
    }
    var cx = S.cx + sx, cy = S.cy + S.plateShiftY + sy, R = S.R * S.plateScale;

    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy + R * 0.025, R * 1.01, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.42)'; ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = Math.max(18, R * 0.14); ctx.fill(); ctx.restore();

    var dSize = 2 * EXTENT * R, dX = cx - EXTENT * R, dY = cy - EXTENT * R;
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(glazeCanvas, dX, dY, dSize, dSize);

    if (S.phase === 'PLAYING' && S.combo > 0) {
      ctx.save(); ctx.font = '200 ' + Math.round(R * 0.62) + 'px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = theme.comboInk;
      ctx.fillText(String(S.combo), cx, cy + R * 0.02); ctx.restore();
    }
    ctx.drawImage(artworkCanvas, dX, dY, dSize, dSize);
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = theme.rimLipOuter; ctx.lineWidth = Math.max(2, R * 0.012);
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = theme.rimLipInner; ctx.lineWidth = Math.max(1, R * 0.005);
    ctx.beginPath(); ctx.arc(cx, cy, R + Math.max(1.5, R * 0.008), 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    drawRimArcs(ctx, cx, cy, R, theme);

    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R * 1.01, 0, Math.PI * 2); ctx.clip();
    for (var gi = 0; gi < S.glints.length; gi++) {
      var gl = S.glints[gi], prog = clamp(gl.t / gl.duration, 0, 1), al = Math.sin(prog * Math.PI) * 0.35;
      var gp = gl.isChip ? w2s(gl.p0.x, gl.p0.y, cx, cy, R) : w2s(lerp(gl.p0.x, gl.p1.x, prog), lerp(gl.p0.y, gl.p1.y, prog), cx, cy, R);
      var gr = gl.isChip ? gl.radius * R * (0.9 + prog * 0.65) : Math.max(10, R * 0.055);
      var gg = ctx.createRadialGradient(gp.x, gp.y, 1, gp.x, gp.y, gr);
      gg.addColorStop(0, 'rgba(255,246,200,' + al + ')'); gg.addColorStop(1, 'rgba(255,246,200,0)');
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(gp.x, gp.y, gr, 0, Math.PI * 2); ctx.fill();
    }
    for (var ri = 0; ri < S.ripples.length; ri++) {
      var rp = S.ripples[ri], rt = clamp(rp.t / rp.duration, 0, 1), rP = w2s(rp.x, rp.y, cx, cy, R);
      ctx.beginPath(); ctx.arc(rP.x, rP.y, rp.maxR * R * rt, 0, Math.PI * 2);
      ctx.strokeStyle = theme.goldMid; ctx.globalAlpha = (1 - rt) * 0.34; ctx.lineWidth = Math.max(1.5, R * 0.008 * (1 - rt)); ctx.stroke();
    }
    ctx.globalAlpha = 1;

    var focus = selectFocus(S.activeCracks);
    for (var ci = 0; ci < S.activeCracks.length; ci++) { if (!focus || S.activeCracks[ci].id !== focus.id) drawCrack(ctx, S.activeCracks[ci], false, cx, cy, R, theme, nowSec); }
    if (focus) drawCrack(ctx, focus, true, cx, cy, R, theme, nowSec);

    for (var pi = 0; pi < S.particles.length; pi++) {
      var pt = S.particles[pi], pl = 1 - pt.life / pt.maxLife, pS = w2s(pt.x, pt.y, cx, cy, R);
      ctx.beginPath(); ctx.arc(pS.x, pS.y, Math.max(1.2, pt.size * R * pl), 0, Math.PI * 2);
      ctx.fillStyle = theme.goldMid; ctx.globalAlpha = pl * 0.78; ctx.fill();
    }
    ctx.restore();
    ctx.restore();
  }

  function frame(now) {
    if (!lastTime) lastTime = now;
    var dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    update(dt);
    render(now / 1000);
    global.requestAnimationFrame(frame);
  }

  function clearInputs() {
    S.heldKeys.clear(); S.activePointers.clear(); S.holdSessionLocked = false; S.holdLockCrackId = null;
    ctrlLeft.classList.remove('is-pressed'); ctrlHold.classList.remove('is-pressed'); ctrlRight.classList.remove('is-pressed');
    Aud.stopPourSound();
  }

  function onKeyDown(e) {
    if (e.code === 'Space' || e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'ArrowDown' || e.code === 'ArrowUp') e.preventDefault();
    if (e.repeat) return;
    Aud.unlock();

    if (e.code === 'Escape') { if (!ovExport.hidden) { ovExport.hidden = true; return; } if (S.hudHidden) toggleHud(true); return; }
    if (e.code === 'KeyH') { toggleHud(); return; }
    if (e.code === 'KeyM') { toggleMute(); return; }
    if (e.code === 'KeyT') { if (S.phase === 'ATTRACT' || S.phase === 'GAME_OVER') cycleTheme(); return; }
    if (e.code === 'KeyR') { startGame(); return; }
    if (S.phase === 'ATTRACT' && (e.code === 'Space' || e.code === 'Enter')) { startGame(); return; }
    if (S.phase === 'GAME_OVER' && (e.code === 'Space' || e.code === 'Enter')) { if (S.gameOverTimer >= GAMEOVER_LOCK) startGame(); return; }

    S.heldKeys.add(e.code);
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') { ctrlLeft.classList.add('is-pressed'); judgeDir('LEFT'); }
    else if (e.code === 'KeyD' || e.code === 'ArrowRight') { ctrlRight.classList.add('is-pressed'); judgeDir('RIGHT'); }
    else if (e.code === 'Space' || e.code === 'KeyS' || e.code === 'ArrowDown') ctrlHold.classList.add('is-pressed');
  }

  function onKeyUp(e) {
    S.heldKeys.delete(e.code);
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') ctrlLeft.classList.remove('is-pressed');
    else if (e.code === 'KeyD' || e.code === 'ArrowRight') ctrlRight.classList.remove('is-pressed');
    else if (e.code === 'Space' || e.code === 'KeyS' || e.code === 'ArrowDown') { ctrlHold.classList.remove('is-pressed'); handleHoldRelease(); }
  }

  function bindCtrl(el, action) {
    el.addEventListener('pointerdown', function (e) {
      e.preventDefault(); e.stopPropagation(); Aud.unlock();
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
      S.activePointers.set(e.pointerId, action); el.classList.add('is-pressed');
      if (action === 'LEFT' || action === 'RIGHT') judgeDir(action);
    });
    function release(e) {
      if (S.activePointers.get(e.pointerId) === undefined) return;
      S.activePointers.delete(e.pointerId);
      var still = false; S.activePointers.forEach(function (a) { if (a === action) still = true; });
      if (!still) el.classList.remove('is-pressed');
      if (action === 'HOLD') handleHoldRelease();
    }
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('lostpointercapture', release);
  }

  function wireEvents() {
    global.addEventListener('resize', resize, { passive: true });
    global.addEventListener('keydown', onKeyDown, { passive: false });
    global.addEventListener('keyup', onKeyUp);
    global.addEventListener('blur', clearInputs);
    document.addEventListener('visibilitychange', function () { if (document.hidden) clearInputs(); });
    canvas.addEventListener('pointerdown', function () { Aud.unlock(); if (S.phase === 'GAME_OVER' && S.gameOverTimer >= GAMEOVER_LOCK) startGame(); });

    bindCtrl(ctrlLeft, 'LEFT'); bindCtrl(ctrlHold, 'HOLD'); bindCtrl(ctrlRight, 'RIGHT');
    btnMute.addEventListener('click', function () { Aud.unlock(); toggleMute(); });
    btnMode.addEventListener('click', function () { Aud.unlock(); setMode(S.mode === 'REFLEX' ? 'ZEN' : 'REFLEX'); });
    btnTheme.addEventListener('click', function () { Aud.unlock(); cycleTheme(); });
    btnReset.addEventListener('click', function () { Aud.unlock(); startGame(); });
    btnHideHud.addEventListener('click', function () { toggleHud(false); });
    btnShowHud.addEventListener('click', function () { toggleHud(true); });
    btnPlay.addEventListener('click', startGame);
    modeReflex.addEventListener('click', function () { Aud.unlock(); setMode('REFLEX'); });
    modeZen.addEventListener('click', function () { Aud.unlock(); setMode('ZEN'); });
    btnReplay.addEventListener('click', startGame);
    btnSavePng.addEventListener('click', handleSavePng);
    btnExportClose.addEventListener('click', function () { ovExport.hidden = true; });
    ovExport.addEventListener('click', function (e) { if (e.target === ovExport) ovExport.hidden = true; });

    for (var i = 0; i < themeDots.length; i++) {
      (function (dot) {
        dot.addEventListener('click', function () { Aud.unlock(); setTheme(dot.getAttribute('data-theme')); });
      })(themeDots[i]);
    }
  }

  function init() {
    Aud.setMuted(S.muted);
    resize();
    wireEvents();
    startAttract();
    lastTime = 0;
    global.requestAnimationFrame(frame);
  }

  K.Game = {
    init: init,
    startGame: startGame,
    exportArtworkPNG: handleSavePng,
    _math: { crawlSpeedForCombo: crawlSpeedForCombo, minSegDurationForCombo: minSegDurationForCombo, chooseGuidedStep: chooseGuidedStep },
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
