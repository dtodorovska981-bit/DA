/* Live line illustrations.
   art(): redraws an engraved image as horizontal variable-thickness lines on a canvas.
          Lines draw in left to right, thicken around the pointer, and a soft band of
          thicker lines sweeps slowly across the picture. Optional gold beam along a route.
   map(): draws the world map as hairlines that swell and brighten near the pointer. */
(function () {
  'use strict';
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var DPR = Math.min(window.devicePixelRatio || 1, 1.75);
  var INK = '#174a40', TEAL = '#3fb7a1', GOLD = '#c6a04b';
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var ease = function (t) { return 1 - Math.pow(1 - t, 3); };

  function loadImage(src, cb) {
    var img = new Image();
    img.onload = function () { cb(img); };
    img.src = src;
  }

  function sizeCanvas(c) {
    var r = c.getBoundingClientRect();
    var w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    c.width = Math.round(w * DPR); c.height = Math.round(h * DPR);
    var ctx = c.getContext('2d');
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    return { w: w, h: h, ctx: ctx };
  }

  /* Shared visibility + frame loop for every scene. */
  var scenes = [];
  var running = false;
  function loop(t) {
    var any = false;
    for (var i = 0; i < scenes.length; i++) {
      var s = scenes[i];
      if (s.visible && s.ready) { s.frame(t); any = true; }
    }
    if (any) requestAnimationFrame(loop); else running = false;
  }
  function kick() { if (!running) { running = true; requestAnimationFrame(loop); } }
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      var s = e.target.__scene;
      if (!s) return;
      s.visible = e.isIntersecting;
      if (s.visible) { if (s.onShow) s.onShow(); kick(); }
    });
  }, { rootMargin: '120px 0px' });

  function register(canvas, scene) {
    canvas.__scene = scene;
    scenes.push(scene);
    io.observe(canvas);
    var t;
    window.addEventListener('resize', function () {
      clearTimeout(t);
      t = setTimeout(function () { scene.layout(); kick(); }, 120);
    });
  }

  function pointerTracker(canvas, target) {
    var p = { x: -1e4, y: -1e4, k: 0, active: false };
    var el = target || canvas;
    el.addEventListener('pointermove', function (e) {
      var r = canvas.getBoundingClientRect();
      p.x = e.clientX - r.left; p.y = e.clientY - r.top; p.active = true; kick();
    });
    el.addEventListener('pointerleave', function () { p.active = false; });
    return p;
  }

  /* ---------------- engraved art ---------------- */
  function art(canvas, opts) {
    opts = opts || {};
    var pitch = opts.pitch || 4.4;          // CSS px between lines
    var step = 3;                           // CSS px between samples along a line
    var boost = opts.boost == null ? 1.3 : opts.boost;
    var S = { visible: false, ready: false, reveal: 0, revealStart: null, beam: -1, manual: !!opts.manual };
    var src, rows = [], W = 0, H = 0, ctx;
    var ptr = pointerTracker(canvas, opts.hoverTarget);
    var lastDraw = 0;

    S.layout = function () {
      if (!src) return;
      var d = sizeCanvas(canvas); W = d.w; H = d.h; ctx = d.ctx;
      // Fit the image inside the canvas (contain), anchored per opts.align.
      var scale = Math.min(W / src.width, H / src.height);
      var dw = src.width * scale, dh = src.height * scale;
      var ox = opts.align === 'right' ? W - dw : (W - dw) / 2, oy = H - dh;
      var off = document.createElement('canvas');
      off.width = Math.max(1, Math.round(W)); off.height = Math.max(1, Math.round(H));
      var o = off.getContext('2d', { willReadFrequently: true });
      o.drawImage(src, ox, oy, dw, dh);
      var data = o.getImageData(0, 0, off.width, off.height).data;
      var n = Math.ceil(W / step) + 1;
      rows = [];
      var count = Math.floor(H / pitch);
      for (var r = 0; r < count; r++) {
        var y0 = Math.floor(r * pitch), y1 = Math.min(off.height - 1, Math.floor((r + 1) * pitch));
        var dark = new Float32Array(n), cls = new Uint8Array(n), any = false;
        for (var i = 0; i < n; i++) {
          var x = Math.min(off.width - 1, Math.round(i * step));
          var a = 0, lum = 0, rr = 0, gg = 0, cnt = 0;
          for (var y = y0; y <= y1; y++) {
            var k = (y * off.width + x) * 4;
            var al = data[k + 3] / 255;
            var l = (data[k] * 0.3 + data[k + 1] * 0.59 + data[k + 2] * 0.11);
            if (opts.paperBg) al *= clamp((246 - l) / 150, 0, 1);  // opaque image on paper
            a += al; if (al > 0.05) { lum += l * al; rr += data[k] * al; gg += data[k + 1] * al; cnt += al; }
          }
          var dv = a / (y1 - y0 + 1);
          dark[i] = clamp(dv * 1.25, 0, 1);
          if (dark[i] > 0.03) any = true;
          if (cnt > 0) {
            var L = lum / cnt;
            cls[i] = (rr / cnt > gg / cnt + 6) ? 2 : (L < (opts.inkCut || 118) ? 0 : 1);
          }
        }
        // Majority-smooth colour classes so lines keep long clean runs.
        var sm = new Uint8Array(n);
        for (i = 0; i < n; i++) {
          var c0 = 0, c1 = 0, c2 = 0;
          for (var j = Math.max(0, i - 3); j <= Math.min(n - 1, i + 3); j++) {
            if (dark[j] < 0.03) continue;
            if (cls[j] === 0) c0++; else if (cls[j] === 1) c1++; else c2++;
          }
          sm[i] = c2 > c0 && c2 > c1 ? 2 : (c1 > c0 ? 1 : 0);
        }
        if (any) rows.push({ y: (r + 0.5) * pitch, dark: dark, cls: sm, seed: Math.random() * 6.28, tail: Math.random() });
      }
      S.n = n;
      S.ready = true;
      draw(performance.now(), true);
    };

    S.replay = function () { S.revealStart = null; S.reveal = 0; kick(); };
    S.onShow = function () { if (S.revealStart == null && !S.manual) S.revealStart = performance.now(); };

    function routeY(x) {
      var pts = opts.route; if (!pts) return -1;
      var fx = x / W;
      for (var i = 1; i < pts.length; i++) {
        if (fx <= pts[i][0]) {
          var a = pts[i - 1], b = pts[i], t = (fx - a[0]) / (b[0] - a[0]);
          return (a[1] + (b[1] - a[1]) * t) * H;
        }
      }
      return pts[pts.length - 1][1] * H;
    }

    function draw(t, force) {
      if (!ctx) return;
      var interactive = ptr.active || S.beam >= 0;
      if (!force && !interactive && S.reveal >= 1 && t - lastDraw < 33) return; // idle: ~30fps
      lastDraw = t;
      if (!S.manual) {
        if (S.revealStart == null) S.reveal = reduced ? 1 : 0;
        else S.reveal = reduced ? 1 : clamp((t - S.revealStart) / (opts.introMs || 1700), 0, 1);
      }
      ctx.clearRect(0, 0, W, H);
      var rx = W * 0.13, ry = Math.max(70, H * 0.16);
      var bandX = ((t / 9000) % 1.6 - 0.3) * W;           // ambient sweep
      var nRows = rows.length, half = pitch * 0.5;
      var beamX = S.beam >= 0 ? S.beam * W : -1e4;
      var colors = [INK, TEAL, GOLD, GOLD];
      for (var r = 0; r < nRows; r++) {
        var row = rows[r];
        // Intro: each row draws left->right a little after the previous one.
        var rp = clamp(S.reveal * 1.6 - (r / nRows) * 0.6, 0, 1);
        if (rp <= 0) continue;
        var xmax = ease(rp) * W;
        var breathe = reduced ? 1 : 1 + 0.05 * Math.sin(t / 1400 + row.seed);
        var dy = (row.y - ptr.y) / ry;
        var ry2 = ptr.active ? dy * dy : 99;
        var prevCls = -1, pts = [];
        var flush = function (cl) {
          if (pts.length > 3) {
            ctx.fillStyle = colors[cl];
            ctx.beginPath();
            var m = pts.length / 3;
            for (var a = 0; a < m; a++) { var px = pts[a * 3], ph = pts[a * 3 + 1]; a ? ctx.lineTo(px, row.y - ph) : ctx.moveTo(px, row.y - ph); }
            for (a = m - 1; a >= 0; a--) ctx.lineTo(pts[a * 3], row.y + pts[a * 3 + 1]);
            ctx.closePath(); ctx.fill();
          }
          pts = [];
        };
        for (var i = 0; i < S.n; i++) {
          var x = i * step;
          var d = row.dark[i];
          if (x > xmax || d < 0.03) { if (pts.length) flush(prevCls); prevCls = -1; continue; }
          var lift = breathe;
          if (!reduced) {
            var bx = (x - bandX - row.y * 0.35) / (W * 0.09);
            lift += 0.35 * Math.exp(-bx * bx);
          }
          if (ptr.active) {
            var dx = (x - ptr.x) / rx;
            lift += boost * Math.exp(-(dx * dx + ry2) * 1.6);
          }
          var cl = row.cls[i];
          if (S.beam >= 0 && opts.route) {
            var ryv = routeY(x);
            if (Math.abs(row.y - ryv) < pitch * 2.2 && x <= beamX && x > beamX - W * 0.22) {
              cl = 3; lift += 0.9 * (1 - (beamX - x) / (W * 0.22));
            }
          }
          var h = clamp(d * half * 0.92 * lift, 0.35, half * 0.98);
          // Lines thin to a point where the reveal front is.
          if (x > xmax - 40) h *= clamp((xmax - x) / 40, 0.1, 1);
          if (cl !== prevCls && pts.length) { pts.push(x, h, 0); flush(prevCls); }
          prevCls = cl;
          pts.push(x, h, 0);
        }
        if (pts.length) flush(prevCls);
      }
    }
    S.frame = draw;
    S.draw = function () { draw(performance.now(), true); };
    register(canvas, S);
    loadImage(opts.src, function (img) { src = img; S.layout(); kick(); });
    return S;
  }

  /* ---------------- world map ---------------- */
  function map(canvas, runs, opts) {
    opts = opts || {};
    var BW = opts.baseW || 1837, BH = opts.baseH || 855;
    var S = { visible: false, ready: false, revealStart: null };
    var ptr = pointerTracker(canvas, opts.hoverTarget);
    var W, H, ctx, sx, sy, lastDraw = 0;
    S.layout = function () {
      var d = sizeCanvas(canvas); W = d.w; H = d.h; ctx = d.ctx;
      sx = W / BW; sy = H / BH; S.ready = true; draw(performance.now(), true);
    };
    S.onShow = function () { if (S.revealStart == null) S.revealStart = performance.now(); };
    S.focus = function (x, y) { ptr.x = x; ptr.y = y; ptr.active = true; kick(); };
    S.blur = function () { ptr.active = false; };
    function draw(t, force) {
      if (!ctx) return;
      if (!force && !ptr.active && S.done && t - lastDraw < 50) return;
      lastDraw = t;
      var rev = reduced || S.revealStart == null ? 1 : clamp((t - S.revealStart) / 1100, 0, 1);
      S.done = rev >= 1;
      ctx.clearRect(0, 0, W, H);
      var rx = Math.max(120, W * 0.11), ry = Math.max(46, H * 0.1);
      var line = Math.max(0.8, 1.15 * sx * 1.2);
      ctx.lineCap = 'round';
      for (var r = 0; r < runs.length; r++) {
        var row = runs[r], y = row[0] * sy;
        var dy = (y - ptr.y) / ry, near = ptr.active && Math.abs(dy) < 2.2;
        var xmax = ease(clamp(rev * 1.5 - (r / runs.length) * 0.5, 0, 1)) * W;
        var wave = reduced ? 0 : 0.18 * Math.sin(t / 1600 + r * 0.45);
        ctx.strokeStyle = 'rgba(166,200,192,0.82)';
        ctx.lineWidth = line + wave;
        ctx.beginPath();
        for (var k = 1; k < row.length; k += 2) {
          var x0 = row[k] * sx, x1 = Math.min(row[k + 1] * sx, xmax);
          if (x1 <= x0) continue;
          ctx.moveTo(x0, y); ctx.lineTo(x1, y);
        }
        ctx.stroke();
        if (!near) continue;
        // Thick, bright stretch of the line near the pointer, fading out to the hairline at its ends.
        var span = rx * Math.sqrt(Math.max(0, 3.6 / 1.1 - dy * dy));
        if (span < 4) continue;
        var grad = ctx.createLinearGradient(ptr.x - span, 0, ptr.x + span, 0);
        var peak = (0.6 + 0.4 * Math.exp(-dy * dy)).toFixed(3);
        grad.addColorStop(0, 'rgba(233,246,244,0)');
        grad.addColorStop(0.5, 'rgba(240,250,247,' + peak + ')');
        grad.addColorStop(1, 'rgba(233,246,244,0)');
        ctx.fillStyle = grad;
        for (k = 1; k < row.length; k += 2) {
          var a = Math.max(row[k] * sx, ptr.x - span), b = Math.min(row[k + 1] * sx, xmax, ptr.x + span);
          if (b <= a) continue;
          var top = [], bot = [];
          for (var x = a; x <= b + 0.1; x += 3) {
            var dx = (x - ptr.x) / rx;
            var h = line * 0.5 + 3.4 * Math.exp(-(dx * dx + dy * dy) * 1.1);
            top.push(x, y - h); bot.push(x, y + h);
          }
          if (top.length < 4) continue;
          ctx.beginPath();
          ctx.moveTo(top[0], top[1]);
          for (var q = 2; q < top.length; q += 2) ctx.lineTo(top[q], top[q + 1]);
          for (q = bot.length - 2; q >= 0; q -= 2) ctx.lineTo(bot[q], bot[q + 1]);
          ctx.closePath(); ctx.fill();
        }
      }
    }
    S.frame = draw;
    register(canvas, S);
    S.layout();
    return S;
  }

  window.S2LLines = { art: art, map: map, kick: kick };
})();
