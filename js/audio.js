(function (global) {
  'use strict';

  var K = (global.Kintsugi = global.Kintsugi || {});

  var PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
  var MASTER_LEVEL = 0.34;

  var ctx = null;
  var masterGain = null;
  var compressor = null;
  var noiseBuffer = null;
  var muted = false;

  // Active continuous CHIP pour nodes
  var pourState = null;

  function ensureContext() {
    if (ctx) return ctx;
    var AudioCtx = global.AudioContext || global.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      ctx = new AudioCtx();
      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-16, ctx.currentTime);
      compressor.knee.setValueAtTime(18, ctx.currentTime);
      compressor.ratio.setValueAtTime(6, ctx.currentTime);
      compressor.attack.setValueAtTime(0.004, ctx.currentTime);
      compressor.release.setValueAtTime(0.14, ctx.currentTime);

      masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(muted ? 0 : MASTER_LEVEL, ctx.currentTime);

      masterGain.connect(compressor);
      compressor.connect(ctx.destination);
      buildNoiseBuffer();
    } catch (e) {
      ctx = null;
      masterGain = null;
      compressor = null;
      return null;
    }
    return ctx;
  }

  function buildNoiseBuffer() {
    if (!ctx) return;
    var length = Math.floor(ctx.sampleRate * 1.0);
    noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
    var data = noiseBuffer.getChannelData(0);
    for (var i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
  }

  function safeDisconnect(nodes) {
    for (var i = 0; i < nodes.length; i++) {
      try {
        if (nodes[i]) nodes[i].disconnect();
      } catch (e) {
        // Ignore already disconnected node errors
      }
    }
  }

  function unlock() {
    var ac = ensureContext();
    if (!ac) return;
    if (ac.state === 'suspended' && typeof ac.resume === 'function') {
      try {
        var p = ac.resume();
        if (p && typeof p.catch === 'function') p.catch(function () {});
      } catch (e) {
        // Ignore resume errors before user gesture
      }
    }
  }

  function setMuted(nextMuted) {
    muted = !!nextMuted;
    if (muted) {
      stopPourSound();
    }
    if (ctx && masterGain) {
      var now = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(muted ? 0 : MASTER_LEVEL, now, 0.015);
    }
  }

  function isMuted() {
    return muted;
  }

  function playChimeNote(freq, startTime, duration, volume, bright) {
    if (!ctx || !masterGain || muted) return;

    var env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(volume, startTime + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    var osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);

    var nodes = [osc, env];

    if (bright) {
      // Porcelain 2.76x inharmonic overtone
      var overtone = ctx.createOscillator();
      var overGain = ctx.createGain();
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(freq * 2.76, startTime);
      overGain.gain.setValueAtTime(0.0001, startTime);
      overGain.gain.linearRampToValueAtTime(volume * 0.24, startTime + 0.004);
      overGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration * 0.42);

      overtone.connect(overGain);
      overGain.connect(masterGain);
      overtone.start(startTime);
      overtone.stop(startTime + duration * 0.46 + 0.02);
      overtone.onended = function () {
        safeDisconnect([overtone, overGain]);
      };

      osc.connect(env);
      env.connect(masterGain);
    } else {
      var filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.min(1800, freq * 1.9), startTime);
      osc.connect(filter);
      filter.connect(env);
      env.connect(masterGain);
      nodes.push(filter);
    }

    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
    osc.onended = function () {
      safeDisconnect(nodes);
    };
  }

  function playPerfect(combo) {
    if (muted) return;
    unlock();
    if (!ctx || !masterGain) return;
    var idx = Math.max(0, combo) % PENTATONIC_HZ.length;
    playChimeNote(PENTATONIC_HZ[idx], ctx.currentTime, 0.34, 0.36, true);
  }

  function playGood(combo) {
    if (muted) return;
    unlock();
    if (!ctx || !masterGain) return;
    var idx = Math.max(0, combo) % PENTATONIC_HZ.length;
    playChimeNote(PENTATONIC_HZ[idx] * 0.996, ctx.currentTime, 0.24, 0.24, false);
  }

  function playSplitLock(combo) {
    if (muted) return;
    unlock();
    if (!ctx || !masterGain) return;
    var now = ctx.currentTime;
    var baseIdx = Math.max(0, combo) % (PENTATONIC_HZ.length - 2);
    // 3-note pentatonic arpeggio spaced 42ms apart
    for (var i = 0; i < 3; i++) {
      var noteFreq = PENTATONIC_HZ[(baseIdx + i) % PENTATONIC_HZ.length];
      playChimeNote(noteFreq, now + i * 0.042, 0.38, 0.28, true);
    }
    // Deep crisp lock pulse
    var thump = ctx.createOscillator();
    var thumpGain = ctx.createGain();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(165, now);
    thump.frequency.exponentialRampToValueAtTime(68, now + 0.11);
    thumpGain.gain.setValueAtTime(0.0001, now);
    thumpGain.gain.linearRampToValueAtTime(0.28, now + 0.005);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
    thump.connect(thumpGain);
    thumpGain.connect(masterGain);
    thump.start(now);
    thump.stop(now + 0.15);
    thump.onended = function () {
      safeDisconnect([thump, thumpGain]);
    };
  }

  function playChipSeal(isPerfect) {
    if (muted) return;
    unlock();
    if (!ctx || !masterGain) return;
    var now = ctx.currentTime;
    if (isPerfect) {
      playChimeNote(783.99, now, 0.44, 0.30, true);
      playChimeNote(1174.66, now + 0.036, 0.46, 0.22, true);
    } else {
      playChimeNote(659.25, now, 0.28, 0.22, false);
    }
  }

  function updatePourSound(fill, active) {
    if (!active || muted) {
      stopPourSound();
      return;
    }
    unlock();
    if (!ctx || !masterGain || !noiseBuffer) return;

    var clamped = Math.max(0, Math.min(1.35, fill));
    var ratio = Math.min(1, clamped);
    var targetFreq = 240 + ratio * 280;
    var now = ctx.currentTime;

    if (!pourState) {
      var noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      noise.loop = true;

      var band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.setValueAtTime(420 + ratio * 380, now);
      band.Q.setValueAtTime(2.6, now);

      var noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.0001, now);
      noiseGain.gain.setTargetAtTime(0.09, now, 0.03);

      var tone = ctx.createOscillator();
      tone.type = 'sine';
      tone.frequency.setValueAtTime(targetFreq, now);

      var toneGain = ctx.createGain();
      toneGain.gain.setValueAtTime(0.0001, now);
      toneGain.gain.setTargetAtTime(0.095, now, 0.03);

      noise.connect(band);
      band.connect(noiseGain);
      noiseGain.connect(masterGain);

      tone.connect(toneGain);
      toneGain.connect(masterGain);

      noise.start(now);
      tone.start(now);

      pourState = {
        noise: noise,
        band: band,
        noiseGain: noiseGain,
        tone: tone,
        toneGain: toneGain,
      };
    } else {
      pourState.tone.frequency.setTargetAtTime(targetFreq, now, 0.025);
      pourState.band.frequency.setTargetAtTime(420 + ratio * 420, now, 0.03);
      var swell = clamped > 1.0 ? 0.11 : 0.095;
      pourState.toneGain.gain.setTargetAtTime(swell, now, 0.03);
    }
  }

  function stopPourSound() {
    if (!pourState) return;
    var active = pourState;
    pourState = null;

    var now = ctx ? ctx.currentTime : 0;
    try {
      if (ctx) {
        active.noiseGain.gain.cancelScheduledValues(now);
        active.toneGain.gain.cancelScheduledValues(now);
        active.noiseGain.gain.setTargetAtTime(0.0001, now, 0.015);
        active.toneGain.gain.setTargetAtTime(0.0001, now, 0.015);
        active.noise.stop(now + 0.06);
        active.tone.stop(now + 0.06);
      } else {
        active.noise.stop();
        active.tone.stop();
      }
    } catch (e) {
      // Node might already be stopped
    }

    global.setTimeout(function () {
      safeDisconnect([
        active.noise,
        active.band,
        active.noiseGain,
        active.tone,
        active.toneGain,
      ]);
    }, 90);
  }

  function playNoiseBurst(startTime, duration, filterFreq, Q, volume) {
    if (!ctx || !masterGain || !noiseBuffer || muted) return;
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = false;

    var filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(filterFreq, startTime);
    filter.Q.setValueAtTime(Q, startTime);

    var gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);

    var maxOffset = Math.max(0, noiseBuffer.duration - duration - 0.05);
    var offset = Math.random() * maxOffset;
    src.start(startTime, offset, duration + 0.01);
    src.onended = function () {
      safeDisconnect([src, filter, gain]);
    };
  }

  function playMiss() {
    if (muted) return;
    unlock();
    if (!ctx || !masterGain) return;
    // Crisp dry ceramic crazing burst (~45ms highpass ~2200 Hz)
    playNoiseBurst(ctx.currentTime, 0.045, 2200, 1.4, 0.34);
  }

  function playRimBreach() {
    if (muted) return;
    unlock();
    if (!ctx || !masterGain) return;
    var now = ctx.currentTime;

    // Deep resonant ceramic crack 125 Hz -> 42 Hz
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.24);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.42, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.3);
    osc.onended = function () {
      safeDisconnect([osc, gain]);
    };

    // Two offset ceramic clatter bursts
    playNoiseBurst(now + 0.012, 0.06, 1850, 2.2, 0.28);
    playNoiseBurst(now + 0.095, 0.055, 2600, 3.0, 0.22);
  }

  K.Audio = {
    unlock: unlock,
    setMuted: setMuted,
    isMuted: isMuted,
    playPerfect: playPerfect,
    playGood: playGood,
    playSplitLock: playSplitLock,
    playChipSeal: playChipSeal,
    updatePourSound: updatePourSound,
    stopPourSound: stopPourSound,
    playMiss: playMiss,
    playRimBreach: playRimBreach,
  };
})(window);
