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
    var t, lw = 0, lh = 0;
    new ResizeObserver(function () {
      var r = canvas.getBoundingClientRect();
      if (Math.abs(r.width - lw) < 1 && Math.abs(r.height - lh) < 1) return;
      lw = r.width; lh = r.height;
      clearTimeout(t);
      t = setTimeout(function () { scene.layout(); kick(); }, 80);
    }).observe(canvas);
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

  /* ---------------- engraved art ----------------
     The picture itself is drawn exactly as supplied. Motion is layered on top:
     rows draw in left to right, lines thicken around the pointer (the picture is
     re-stamped a little above and below inside a soft spot), and an optional gold
     beam tints the lines along a route. */
  function toAlpha(img) {
    // Opaque picture on paper -> transparent background, so lines can be thickened by overdrawing.
    var c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    var x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
    var f = x.getImageData(0, 0, c.width, c.height), d = f.data, P = [248, 247, 240];
    for (var i = 0; i < d.length; i += 4) {
      var diff = Math.max(Math.abs(d[i] - P[0]), Math.abs(d[i + 1] - P[1]), Math.abs(d[i + 2] - P[2]));
      var a = clamp(diff / 70, 0, 1);
      if (a > 0.02) for (var k = 0; k < 3; k++) d[i + k] = clamp(P[k] + (d[i + k] - P[k]) / a, 0, 255);
      d[i + 3] = Math.round(a * 255);
    }
    x.putImageData(f, 0, 0);
    return c;
  }

  function art(canvas, opts) {
    opts = opts || {};
    var S = { visible: false, ready: false, reveal: 0, revealStart: null, beam: -1, manual: !!opts.manual };
    var src, W = 0, H = 0, ctx, ox = 0, oy = 0, dw = 0, dh = 0, dirty = true;
    var ptr = pointerTracker(canvas, opts.hoverTarget);
    var glow = 0;                                   // eased 0..1 hover strength
    var tmp = document.createElement('canvas'), tctx = tmp.getContext('2d');
    var boost = opts.boost == null ? 1 : opts.boost;

    S.layout = function () {
      if (!src) return;
      var d = sizeCanvas(canvas); W = d.w; H = d.h; ctx = d.ctx;
      var scale = Math.min(W / src.width, H / src.height);
      dw = src.width * scale; dh = src.height * scale;
      ox = opts.align === 'right' ? W - dw : (W - dw) / 2; oy = (H - dh) / 2;
      S.ready = true; dirty = true;
      draw(performance.now());
    };
    S.onShow = function () { if (S.revealStart == null && !S.manual) S.revealStart = performance.now(); dirty = true; };

    function routeY(fx) {
      var pts = opts.route;
      for (var i = 1; i < pts.length; i++) {
        if (fx <= pts[i][0]) {
          var a = pts[i - 1], b = pts[i];
          return a[1] + (b[1] - a[1]) * (fx - a[0]) / (b[0] - a[0]);
        }
      }
      return pts[pts.length - 1][1];
    }

    function draw(t) {
      if (!ctx) return;
      if (!S.manual) {
        var before = S.reveal;
        if (S.revealStart == null) S.reveal = reduced ? 1 : 0;
        else S.reveal = reduced ? 1 : clamp((t - S.revealStart) / (opts.introMs || 1700), 0, 1);
        if (S.reveal !== before) dirty = true;
      }
      var target = ptr.active && S.reveal >= 1 ? 1 : 0;
      if (Math.abs(target - glow) > 0.01) { glow += (target - glow) * 0.14; dirty = true; } else glow = target;
      if (ptr.active && (ptr.x !== S._px || ptr.y !== S._py)) { S._px = ptr.x; S._py = ptr.y; dirty = true; }
      if (!dirty) return;
      dirty = false;
      ctx.clearRect(0, 0, W, H);
      if (S.reveal >= 1) {
        ctx.drawImage(src, ox, oy, dw, dh);
      } else if (S.reveal > 0) {
        // Each row draws in from the left, a little after the row above it.
        var rowH = 5, n = Math.ceil(dh / rowH), k = src.height / dh;
        for (var r = 0; r < n; r++) {
          var f = ease(clamp(S.reveal * 1.6 - (r / n) * 0.6, 0, 1));
          if (f <= 0) continue;
          var sy = r * rowH * k, sh = Math.min(rowH * k, src.height - sy);
          if (sh <= 0) continue;
          ctx.drawImage(src, 0, sy, src.width * f, sh, ox, oy + r * rowH, dw * f, sh / k);
        }
      }
      if (glow > 0.01 && !reduced) {
        var rx = Math.max(90, W * 0.12), ry = Math.max(70, H * 0.2);
        var tw = Math.ceil(rx * 2 * DPR), th = Math.ceil(ry * 2 * DPR);
        if (tmp.width !== tw || tmp.height !== th) { tmp.width = tw; tmp.height = th; }
        tctx.setTransform(DPR, 0, 0, DPR, 0, 0);
        tctx.globalCompositeOperation = 'source-over';
        tctx.clearRect(0, 0, rx * 2, ry * 2);
        var lx = ox - (ptr.x - rx), ly = oy - (ptr.y - ry), sp = 1.25 * boost;
        [-sp, sp, -sp * 0.5, sp * 0.5].forEach(function (dy) { tctx.drawImage(src, lx, ly + dy, dw, dh); });
        tctx.globalCompositeOperation = 'destination-in';
        tctx.save(); tctx.translate(rx, ry); tctx.scale(rx, ry);
        var g = tctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        g.addColorStop(0, 'rgba(0,0,0,' + glow.toFixed(3) + ')');
        g.addColorStop(0.45, 'rgba(0,0,0,' + (glow * 0.75).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        tctx.fillStyle = g; tctx.fillRect(-1, -1, 2, 2); tctx.restore();
        ctx.drawImage(tmp, ptr.x - rx, ptr.y - ry, rx * 2, ry * 2);
      }
      if (S.beam > 0 && opts.route) {
        // Gold pulse travelling along the route; only existing lines take the colour.
        var x1 = ox + dw * S.beam, x0 = Math.max(ox + dw * opts.route[0][0], x1 - dw * 0.24);
        if (x1 > x0) {
          ctx.save();
          ctx.globalCompositeOperation = 'source-atop';
          var lg = ctx.createLinearGradient(x0, 0, x1, 0);
          lg.addColorStop(0, 'rgba(198,160,75,0)'); lg.addColorStop(1, 'rgba(198,160,75,1)');
          ctx.strokeStyle = lg; ctx.lineWidth = Math.max(8, dh * 0.022); ctx.lineCap = 'round';
          ctx.beginPath();
          for (var x = x0; x <= x1; x += 6) {
            var fx = (x - ox) / dw, y = oy + dh * routeY(fx);
            x === x0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
          }
          ctx.stroke(); ctx.restore();
        }
      }
    }
    S.frame = draw;
    S.draw = function () { dirty = true; draw(performance.now()); };
    register(canvas, S);
    loadImage(opts.src, function (img) { src = opts.paperBg ? toAlpha(img) : img; S.layout(); kick(); });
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
