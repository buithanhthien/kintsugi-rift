(function (global) {
  'use strict';

  var K = (global.Kintsugi = global.Kintsugi || {});

  var OFFSCREEN_SIZE = 1080;
  var WORLD_EXTENT = 1.12;
  var WORLD_TO_PX = OFFSCREEN_SIZE / (WORLD_EXTENT * 2);

  var THEME_ORDER = ['indigo', 'ivory', 'charcoal'];

  var THEMES = {
    indigo: {
      key: 'indigo',
      core: '#13233A',
      mid: '#0E1B2F',
      rim: '#08111F',
      studioBg: '#050B14',
      studioEdge: '#03070E',
      themeColor: '#08111F',
      crazing: 'rgba(170, 200, 235, 0.055)',
      speckleLight: 'rgba(205, 224, 245, 0.09)',
      speckleDark: 'rgba(3, 8, 16, 0.22)',
      wheelRing: 'rgba(170, 205, 240, 0.025)',
      goldStart: '#B8860B',
      goldMid: '#FFF0A6',
      goldEnd: '#D4AF37',
      goldGood: '#C6952A',
      goldGoodHi: '#E2BA57',
      goldOutline: null,
      glintColor: '#FFF6C8',
      crackColor: '#03070E',
      crackBevel: 'rgba(175, 205, 240, 0.20)',
      chipFill: '#050B14',
      chipEdge: 'rgba(195, 214, 236, 0.22)',
      rimArc: 'rgba(182, 206, 235, 0.30)',
      rimArcWarn: 'rgba(244, 208, 110, 0.50)',
      rimBreach: 'rgba(2, 6, 12, 0.92)',
      rimLipOuter: '#1D3352',
      rimLipInner: '#060D18',
      comboInk: 'rgba(232, 240, 250, 0.11)',
      telegraphMain: '#F6DB84',
      telegraphSub: 'rgba(230, 198, 115, 0.58)',
    },
    ivory: {
      key: 'ivory',
      core: '#ECE4D3',
      mid: '#E0D6C1',
      rim: '#CFC3A9',
      studioBg: '#26211B',
      studioEdge: '#181410',
      themeColor: '#26211B',
      crazing: 'rgba(92, 74, 48, 0.055)',
      speckleLight: 'rgba(255, 250, 238, 0.32)',
      speckleDark: 'rgba(94, 72, 48, 0.24)',
      wheelRing: 'rgba(120, 98, 66, 0.032)',
      goldStart: '#B8860B',
      goldMid: '#FFF0A6',
      goldEnd: '#D4AF37',
      goldGood: '#C6952A',
      goldGoodHi: '#E3BC5A',
      goldOutline: '#5A3E12',
      glintColor: '#FFF5BF',
      crackColor: '#2E2318',
      crackBevel: 'rgba(255, 250, 238, 0.52)',
      chipFill: '#3A2D20',
      chipEdge: 'rgba(90, 62, 18, 0.38)',
      rimArc: 'rgba(90, 68, 42, 0.32)',
      rimArcWarn: 'rgba(176, 122, 28, 0.55)',
      rimBreach: 'rgba(46, 35, 24, 0.85)',
      rimLipOuter: '#F4EDE0',
      rimLipInner: '#8F7D62',
      comboInk: 'rgba(72, 54, 30, 0.11)',
      telegraphMain: '#7E5412',
      telegraphSub: 'rgba(116, 82, 28, 0.52)',
    },
    charcoal: {
      key: 'charcoal',
      core: '#202024',
      mid: '#161619',
      rim: '#0C0C0E',
      studioBg: '#070709',
      studioEdge: '#020203',
      themeColor: '#0C0C0E',
      crazing: 'rgba(215, 210, 198, 0.048)',
      speckleLight: 'rgba(195, 190, 180, 0.10)',
      speckleDark: 'rgba(0, 0, 0, 0.36)',
      wheelRing: 'rgba(220, 215, 202, 0.024)',
      goldStart: '#A67619',
      goldMid: '#FFE38A',
      goldEnd: '#F4C84A',
      goldGood: '#BA8D2C',
      goldGoodHi: '#E0B552',
      goldOutline: null,
      glintColor: '#FFEBA6',
      crackColor: '#040405',
      crackBevel: 'rgba(215, 208, 192, 0.16)',
      chipFill: '#070709',
      chipEdge: 'rgba(224, 214, 194, 0.20)',
      rimArc: 'rgba(224, 214, 196, 0.26)',
      rimArcWarn: 'rgba(244, 200, 74, 0.52)',
      rimBreach: 'rgba(2, 2, 3, 0.94)',
      rimLipOuter: '#35353C',
      rimLipInner: '#050507',
      comboInk: 'rgba(236, 232, 222, 0.11)',
      telegraphMain: '#F4C84A',
      telegraphSub: 'rgba(228, 190, 92, 0.52)',
    },
  };

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function worldToTex(wx, wy) {
    return {
      x: (wx + WORLD_EXTENT) * WORLD_TO_PX,
      y: (wy + WORLD_EXTENT) * WORLD_TO_PX,
    };
  }

  function worldLenToTex(len) {
    return len * WORLD_TO_PX;
  }

  function getTheme(key) {
    return THEMES[key] || THEMES.indigo;
  }

  function bakeGlaze(canvas, themeKey, seed) {
    var theme = getTheme(themeKey);
    var ctx = canvas.getContext('2d');
    var size = OFFSCREEN_SIZE;
    var cx = size * 0.5;
    var cy = size * 0.5;
    var R = worldLenToTex(1.0);
    var rng = mulberry32(seed || 1337);

    canvas.width = size;
    canvas.height = size;
    ctx.clearRect(0, 0, size, size);

    // Base ceramic disc clipped slightly past 1.0 to avoid anti-alias halo
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.03, 0, Math.PI * 2);
    ctx.clip();

    // Primary glaze radial gradient (slightly off-center like kiln lighting)
    var gx = cx - R * 0.14;
    var gy = cy - R * 0.16;
    var grad = ctx.createRadialGradient(gx, gy, R * 0.06, cx, cy, R * 1.05);
    grad.addColorStop(0, theme.core);
    grad.addColorStop(0.58, theme.mid);
    grad.addColorStop(1, theme.rim);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle matte kiln sheen
    var sheen = ctx.createRadialGradient(cx - R * 0.28, cy - R * 0.30, 0, cx - R * 0.28, cy - R * 0.30, R * 0.72);
    if (theme.key === 'ivory') {
      sheen.addColorStop(0, 'rgba(255, 252, 242, 0.34)');
      sheen.addColorStop(1, 'rgba(255, 252, 242, 0)');
    } else if (theme.key === 'charcoal') {
      sheen.addColorStop(0, 'rgba(195, 195, 205, 0.08)');
      sheen.addColorStop(1, 'rgba(195, 195, 205, 0)');
    } else {
      sheen.addColorStop(0, 'rgba(155, 190, 235, 0.10)');
      sheen.addColorStop(1, 'rgba(155, 190, 235, 0)');
    }
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, size, size);

    // Subtle concentric wheel-throwing grooves
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = theme.wheelRing;
    for (var ri = 0.12; ri < 0.98; ri += 0.032 + rng() * 0.014) {
      ctx.beginPath();
      ctx.arc(cx, cy, R * ri, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Subtle recessed ceramic foot-ring shading inside the lip
    var bowlShade = ctx.createRadialGradient(cx, cy, R * 0.70, cx, cy, R * 1.02);
    bowlShade.addColorStop(0, 'rgba(0, 0, 0, 0)');
    bowlShade.addColorStop(0.76, theme.key === 'ivory' ? 'rgba(92, 74, 48, 0.06)' : 'rgba(0, 0, 0, 0.14)');
    bowlShade.addColorStop(1, theme.key === 'ivory' ? 'rgba(82, 64, 38, 0.22)' : 'rgba(0, 0, 0, 0.38)');
    ctx.fillStyle = bowlShade;
    ctx.fillRect(0, 0, size, size);

    // Fine fixed-seed mineral speckles (gives authentic hand-thrown texture)
    var speckCount = theme.key === 'ivory' ? 1850 : theme.key === 'charcoal' ? 2200 : 1600;
    for (var i = 0; i < speckCount; i++) {
      var angle = rng() * Math.PI * 2;
      var dist = Math.sqrt(rng()) * R * 1.01;
      var px = cx + Math.cos(angle) * dist;
      var py = cy + Math.sin(angle) * dist;
      var rad = 0.6 + rng() * (theme.key === 'ivory' ? 1.85 : 1.45);
      ctx.fillStyle = rng() < 0.62 ? theme.speckleDark : theme.speckleLight;
      ctx.globalAlpha = 0.35 + rng() * 0.65;
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Subtle procedural micro-crazing web (kannyu glaze crackle)
    ctx.strokeStyle = theme.crazing;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    var crazingLines = 36;
    for (var c = 0; c < crazingLines; c++) {
      var ca = rng() * Math.PI * 2;
      var cd = Math.sqrt(rng()) * R * 0.92;
      var x = cx + Math.cos(ca) * cd;
      var y = cy + Math.sin(ca) * cd;
      var dir = rng() * Math.PI * 2;
      var steps = 4 + Math.floor(rng() * 7);
      ctx.lineWidth = 0.7 + rng() * 0.7;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (var s = 0; s < steps; s++) {
        dir += (rng() - 0.5) * 0.85;
        var stepLen = 18 + rng() * 44;
        x += Math.cos(dir) * stepLen;
        y += Math.sin(dir) * stepLen;
        ctx.lineTo(x, y);
        if (rng() < 0.22 && s > 1) {
          // Delicate fork
          var bDir = dir + (rng() < 0.5 ? -1 : 1) * (0.55 + rng() * 0.55);
          var bLen = 16 + rng() * 32;
          ctx.moveTo(x, y);
          ctx.lineTo(x + Math.cos(bDir) * bLen, y + Math.sin(bDir) * bLen);
          ctx.moveTo(x, y);
        }
      }
      ctx.stroke();
    }

    // Subtle ceramic rim bevel highlight inside the edge
    ctx.strokeStyle = theme.key === 'ivory' ? 'rgba(255, 252, 244, 0.45)' : 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.992, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  function buildJaggedPoints(p0, p1, segments, jitterWorld, rng) {
    var pts = [];
    var a = worldToTex(p0.x, p0.y);
    var b = worldToTex(p1.x, p1.y);
    var dx = b.x - a.x;
    var dy = b.y - a.y;
    var len = Math.hypot(dx, dy) || 1;
    var nx = -dy / len;
    var ny = dx / len;
    var jitterPx = worldLenToTex(jitterWorld);

    pts.push(a);
    for (var i = 1; i < segments; i++) {
      var t = i / segments;
      var env = Math.sin(t * Math.PI); // Pin start & end exactly to nodes
      var offset = (rng() - 0.5) * 2 * jitterPx * env;
      pts.push({
        x: a.x + dx * t + nx * offset,
        y: a.y + dy * t + ny * offset,
      });
    }
    pts.push(b);
    return pts;
  }

  function tracePolyline(ctx, pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
  }

  function drawDarkCrack(ctx, p0, p1, theme, seed, widthWorld) {
    var rng = mulberry32(seed || 17);
    var pts = buildJaggedPoints(p0, p1, 6, 0.0085, rng);
    var w = worldLenToTex(widthWorld || 0.0075);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Subtle chipped bevel edge along fracture
    ctx.translate(1.2, 1.2);
    ctx.strokeStyle = theme.crackBevel;
    ctx.lineWidth = w * 1.15;
    tracePolyline(ctx, pts);
    ctx.stroke();

    ctx.translate(-1.2, -1.2);
    ctx.strokeStyle = theme.crackColor;
    ctx.lineWidth = w;
    tracePolyline(ctx, pts);
    ctx.stroke();

    // Occasional hairline micro-splinter
    if (rng() < 0.65 && pts.length > 3) {
      var mid = pts[Math.floor(pts.length * 0.5)];
      var baseAngle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      var sAngle = baseAngle + (rng() < 0.5 ? -1 : 1) * (0.45 + rng() * 0.5);
      var sLen = worldLenToTex(0.018 + rng() * 0.022);
      ctx.lineWidth = Math.max(1.2, w * 0.42);
      ctx.beginPath();
      ctx.moveTo(mid.x, mid.y);
      ctx.lineTo(mid.x + Math.cos(sAngle) * sLen, mid.y + Math.sin(sAngle) * sLen);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawGoldSeam(ctx, p0, p1, quality, theme, seed) {
    var rng = mulberry32(seed || 41);
    var isPerfect = quality === 'PERFECT';
    var jitter = isPerfect ? 0.0055 : 0.0095;
    var pts = buildJaggedPoints(p0, p1, isPerfect ? 6 : 7, jitter, rng);

    var widthWorld = isPerfect
      ? 0.009 + rng() * 0.003
      : 0.017 + rng() * 0.006;
    var w = worldLenToTex(widthWorld);

    var a = pts[0];
    var b = pts[pts.length - 1];

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Mandatory burnt-brown shadow outline on ivory glaze for high contrast
    if (theme.goldOutline) {
      ctx.strokeStyle = theme.goldOutline;
      ctx.lineWidth = w + worldLenToTex(0.0055);
      tracePolyline(ctx, pts);
      ctx.stroke();
    } else {
      // Soft dark lacquer seat beneath the gold for subtle 3D depth
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.36)';
      ctx.lineWidth = w + worldLenToTex(0.0042);
      tracePolyline(ctx, pts);
      ctx.stroke();
    }

    if (isPerfect) {
      var grad = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
      grad.addColorStop(0, theme.goldStart);
      grad.addColorStop(0.5, theme.goldMid);
      grad.addColorStop(1, theme.goldEnd);
      ctx.strokeStyle = grad;
      ctx.lineWidth = w;
      tracePolyline(ctx, pts);
      ctx.stroke();

      // Razor-sharp inner specular core
      ctx.strokeStyle = 'rgba(255, 250, 214, 0.62)';
      ctx.lineWidth = Math.max(1.1, w * 0.28);
      tracePolyline(ctx, pts);
      ctx.stroke();
    } else {
      // Thicker organic bronze-gold bead for GOOD timing
      ctx.strokeStyle = theme.goldGood;
      ctx.lineWidth = w;
      tracePolyline(ctx, pts);
      ctx.stroke();

      // Subtle uneven bumpy daubs along the seam
      ctx.fillStyle = theme.goldGood;
      for (var i = 1; i < pts.length - 1; i++) {
        var lumpR = w * (0.52 + rng() * 0.26);
        ctx.beginPath();
        ctx.arc(pts[i].x, pts[i].y, lumpR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Softer top highlight
      ctx.strokeStyle = theme.goldGoodHi;
      ctx.lineWidth = w * 0.34;
      ctx.globalAlpha = 0.55;
      tracePolyline(ctx, pts);
      ctx.stroke();
    }

    ctx.restore();
    return pts;
  }

  function traceOrganicDisc(ctx, cx, cy, r, rng, wobble) {
    var count = 14;
    ctx.beginPath();
    for (var i = 0; i <= count; i++) {
      var angle = (i / count) * Math.PI * 2;
      var rad = r * (1 + (rng() - 0.5) * wobble);
      var x = cx + Math.cos(angle) * rad;
      var y = cy + Math.sin(angle) * rad;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function drawChipGoldPatch(ctx, pos, radiusWorld, quality, theme, seed) {
    var rng = mulberry32(seed || 73);
    var p = worldToTex(pos.x, pos.y);
    var r = worldLenToTex(radiusWorld);
    var isPerfect = quality === 'PERFECT';

    ctx.save();

    // Organic outer silhouette
    var shapeSeed = Math.floor(rng() * 100000);
    var shapeRng = mulberry32(shapeSeed);

    // Shadow / ivory outline
    traceOrganicDisc(ctx, p.x, p.y, r * (isPerfect ? 1.06 : 1.14), shapeRng, isPerfect ? 0.14 : 0.28);
    if (theme.goldOutline) {
      ctx.fillStyle = theme.goldOutline;
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
      ctx.fill();
    }

    // Gold leaf body
    shapeRng = mulberry32(shapeSeed);
    traceOrganicDisc(ctx, p.x, p.y, r * (isPerfect ? 0.98 : 1.05), shapeRng, isPerfect ? 0.14 : 0.28);
    var grad = ctx.createRadialGradient(p.x - r * 0.28, p.y - r * 0.28, r * 0.08, p.x, p.y, r * 1.12);
    if (isPerfect) {
      grad.addColorStop(0, theme.goldMid);
      grad.addColorStop(0.55, theme.goldEnd);
      grad.addColorStop(1, theme.goldStart);
    } else {
      grad.addColorStop(0, theme.goldGoodHi);
      grad.addColorStop(0.7, theme.goldGood);
      grad.addColorStop(1, theme.goldStart);
    }
    ctx.fillStyle = grad;
    ctx.fill();

    // Inner specular sheen / glint for PERFECT leaf patch
    if (isPerfect) {
      ctx.strokeStyle = 'rgba(255, 250, 214, 0.72)';
      ctx.lineWidth = Math.max(1.8, r * 0.09);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.74, -Math.PI * 0.85, -Math.PI * 0.25);
      ctx.stroke();
    } else {
      // Subtle hammered gold ripple on GOOD
      ctx.strokeStyle = 'rgba(138, 96, 18, 0.34)';
      ctx.lineWidth = Math.max(1.2, r * 0.06);
      ctx.beginPath();
      ctx.arc(p.x + r * 0.08, p.y + r * 0.05, r * 0.56, 0.2, Math.PI * 1.4);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawChipScar(ctx, pos, radiusWorld, theme, seed) {
    var rng = mulberry32(seed || 91);
    var p = worldToTex(pos.x, pos.y);
    var r = worldLenToTex(radiusWorld);

    ctx.save();
    traceOrganicDisc(ctx, p.x, p.y, r, rng, 0.26);
    ctx.fillStyle = theme.chipFill;
    ctx.fill();
    ctx.strokeStyle = theme.chipEdge;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Radiating tiny fractures from unsealed chip
    ctx.strokeStyle = theme.crackColor;
    ctx.lineWidth = 2.1;
    ctx.lineCap = 'round';
    for (var i = 0; i < 4; i++) {
      var a = rng() * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(a) * r * 0.8, p.y + Math.sin(a) * r * 0.8);
      ctx.lineTo(p.x + Math.cos(a) * r * 1.75, p.y + Math.sin(a) * r * 1.75);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawRimFracture(ctx, pos, angle, theme, seed) {
    var rng = mulberry32(seed || 107);
    var p = worldToTex(pos.x, pos.y);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Impact chip notch at rim
    ctx.fillStyle = theme.rimBreach;
    ctx.beginPath();
    ctx.arc(p.x, p.y, worldLenToTex(0.032), 0, Math.PI * 2);
    ctx.fill();

    // Short jagged splinters fanning inward
    for (var i = 0; i < 3; i++) {
      var a = angle + Math.PI + (i - 1) * (0.45 + rng() * 0.35);
      var len = worldLenToTex(0.05 + rng() * 0.06);
      ctx.strokeStyle = theme.crackBevel;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + Math.cos(a) * len, p.y + Math.sin(a) * len);
      ctx.stroke();

      ctx.strokeStyle = theme.crackColor;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + Math.cos(a) * len, p.y + Math.sin(a) * len);
      ctx.stroke();
    }
    ctx.restore();
  }

  function fadeArtwork(artworkCtx, alpha) {
    artworkCtx.save();
    artworkCtx.globalCompositeOperation = 'destination-out';
    artworkCtx.fillStyle = 'rgba(0, 0, 0, ' + alpha + ')';
    artworkCtx.fillRect(0, 0, OFFSCREEN_SIZE, OFFSCREEN_SIZE);
    artworkCtx.restore();
  }

  function buildTimestamp() {
    var d = new Date();
    var pad = function (n) {
      return n < 10 ? '0' + n : String(n);
    };
    return (
      d.getFullYear() +
      pad(d.getMonth() + 1) +
      pad(d.getDate()) +
      '-' +
      pad(d.getHours()) +
      pad(d.getMinutes()) +
      pad(d.getSeconds())
    );
  }

  function exportArtworkPNG(glazeCanvas, artworkCanvas, themeKey) {
    var theme = getTheme(themeKey);
    var size = OFFSCREEN_SIZE;
    var cx = size * 0.5;
    var cy = size * 0.5;
    var R = worldLenToTex(1.0);
    var filename = 'kintsugi-rift-' + buildTimestamp() + '.png';

    var out = document.createElement('canvas');
    out.width = size;
    out.height = size;
    var ctx = out.getContext('2d');

    // Cohesive studio backdrop (never transparent so chat previews don't turn black)
    var bgGrad = ctx.createRadialGradient(cx, cy * 0.94, R * 0.45, cx, cy, size * 0.72);
    bgGrad.addColorStop(0, theme.studioBg);
    bgGrad.addColorStop(1, theme.studioEdge);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, size, size);

    // Soft grounded plate shadow
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy + 16, R * 1.015, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 44;
    ctx.fill();
    ctx.restore();

    // Circular clipped ceramic plate + permanent Kintsugi artwork
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(glazeCanvas, 0, 0);
    ctx.drawImage(artworkCanvas, 0, 0);
    ctx.restore();

    // Crisp outer ceramic lip bevel
    ctx.save();
    ctx.strokeStyle = theme.rimLipOuter;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = theme.rimLipInner;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, R + 3.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    return new Promise(function (resolve) {
      var dataUrl = '';
      try {
        dataUrl = out.toDataURL('image/png');
      } catch (e) {
        resolve({ ok: false, method: 'none', dataUrl: '', filename: filename });
        return;
      }

      function fallbackShow() {
        resolve({ ok: true, method: 'preview', dataUrl: dataUrl, filename: filename });
      }

      if (typeof out.toBlob !== 'function') {
        fallbackShow();
        return;
      }

      try {
        out.toBlob(function (blob) {
          if (!blob) {
            fallbackShow();
            return;
          }
          try {
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url;
            a.download = filename;
            a.rel = 'noopener';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            global.setTimeout(function () {
              try {
                URL.revokeObjectURL(url);
              } catch (err) {
                // Ignore
              }
            }, 2500);
            resolve({ ok: true, method: 'download', dataUrl: dataUrl, filename: filename });
          } catch (err) {
            fallbackShow();
          }
        }, 'image/png');
      } catch (err) {
        fallbackShow();
      }
    });
  }

  K.Textures = {
    OFFSCREEN_SIZE: OFFSCREEN_SIZE,
    WORLD_EXTENT: WORLD_EXTENT,
    THEME_ORDER: THEME_ORDER,
    THEMES: THEMES,
    getTheme: getTheme,
    worldToTex: worldToTex,
    worldLenToTex: worldLenToTex,
    bakeGlaze: bakeGlaze,
    drawDarkCrack: drawDarkCrack,
    drawGoldSeam: drawGoldSeam,
    drawChipGoldPatch: drawChipGoldPatch,
    drawChipScar: drawChipScar,
    drawRimFracture: drawRimFracture,
    fadeArtwork: fadeArtwork,
    exportArtworkPNG: exportArtworkPNG,
  };
})(window);
