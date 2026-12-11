/* The Social page: one simple creator, four steps.
   1 Describe → 2 Review & change → 3 How many → 4 Post
   with a "Coming up" list underneath. Server side: src/studio.js.

   How involved the owner is comes from one switch at the top:
     auto  — Sage handles it (new pieces are scheduled on their own)
     check — Check with me (nothing posts until they press Post)
     edit  — I'll edit everything (every field editable by hand)

   The old tabbed page lives on as HL.pages.socialClassic in social.js; its
   Brand Profile view is still reachable at #/social?tab=brand. */
(function () {
  var HL = window.HL;
  var el = HL.el;

  var PLATS = [
    { id: "instagram", label: "Instagram" },
    { id: "tiktok", label: "TikTok" },
    { id: "facebook", label: "Facebook" },
    { id: "youtube", label: "YouTube" },
  ];
  var LEVELS = [
    { id: "auto", label: "Auto", hint: "Sage posts it for you." },
    { id: "check", label: "Ask me", hint: "Nothing posts until you say so." },
    { id: "edit", label: "I'll edit", hint: "You can change every detail." },
  ];
  var STEPS = ["Describe", "Review", "How many", "Post"];
  var FORMATS = [
    { id: "story", label: "Story", sub: "9:16" },
    { id: "square", label: "Square", sub: "1:1" },
    { id: "wide", label: "Wide", sub: "16:9" },
  ];
  // Each starter says plainly what kind of post it makes, starts the brief,
  // and tells the owner exactly what to add. The old chips ("Our weekend
  // special") pasted their own words in, which made vague posts about nothing.
  var IDEAS = [
    { label: "Promote a deal", text: "A post promoting our deal: ", need: "Add what the deal is, the price or discount, and when it ends." },
    { label: "Share a customer review", text: "A post sharing a happy customer's review: ", need: "Paste the review, or describe the job you did for them." },
    { label: "Give a helpful tip", text: "A post with a helpful tip for our customers about ", need: "Name the topic, like keeping your car running in summer." },
    { label: "Introduce the team", text: "A post introducing our team member ", need: "Add their name, their role and one thing customers would like about them." },
    { label: "Announce something new", text: "A post announcing ", need: "Say what's new and why customers will care." },
  ];
  var KEY = "hl-create";

  function vidSrc(p) { return p && p.mediaFile ? "/api/media/file/" + encodeURIComponent(p.mediaFile) : ""; }
  function platName(id) { var p = PLATS.filter(function (x) { return x.id === id; })[0]; return p ? p.label : id; }
  function when(iso) {
    if (!iso) return "";
    var d = new Date(iso), now = new Date();
    var day = d.toDateString() === now.toDateString() ? "Today"
      : new Date(now.getTime() + 864e5).toDateString() === d.toDateString() ? "Tomorrow"
      : d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
    return day + " " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }
  function save(st) {
    try { sessionStorage.setItem(KEY, JSON.stringify({ step: st.step, id: st.post && st.post.id, extra: st.extra.map(function (p) { return p.id; }), picked: st.picked, moreMode: st.moreMode })); } catch (e) {}
  }
  function load() { try { return JSON.parse(sessionStorage.getItem(KEY) || "null"); } catch (e) { return null; } }

  function video(p, cls) {
    var v = el("video", cls || "cr-video");
    v.src = vidSrc(p) + "?v=" + encodeURIComponent(p.mediaId || "");
    v.muted = true; v.loop = true; v.playsInline = true; v.controls = false;
    v.setAttribute("playsinline", "");
    if (cls === "cr-thumb") {
      // small previews sit still on a frame and only play while you hover:
      // five videos looping at once is what made this step feel laggy
      v.preload = "metadata";
      v.src += "#t=0.8";
      v.addEventListener("mouseenter", function () { v.play().catch(function () {}); });
      v.addEventListener("mouseleave", function () { v.pause(); });
    } else {
      v.autoplay = true;
      v.addEventListener("click", function () { if (v.paused) v.play(); else v.pause(); });
    }
    if (p.studio && p.studio.format) v.dataset.format = p.studio.format;
    return v;
  }

  /* The big video on the Review step: tap it to play or pause (the first tap
     turns the sound on), a scrubber and time underneath, and a button for
     full screen. Sized to fit the window, never taller than the screen. */
  function player(p) {
    var wrap = el("div", "cr-player");
    var v = video(p);
    v.controls = false;
    var cover = el("button", "cr-pl-big");
    cover.type = "button";
    cover.setAttribute("aria-label", "Play");
    cover.innerHTML = '<svg viewBox="0 0 24 24" width="30" height="30"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>';
    var bar = el("div", "cr-pl-bar");
    var pp = el("button", "cr-pl-btn");
    pp.type = "button";
    var range = el("input", "cr-pl-range");
    range.type = "range"; range.min = 0; range.max = 1000; range.value = 0;
    var time = el("span", "cr-pl-time", "0:00");
    var snd = el("button", "cr-pl-btn");
    snd.type = "button";
    var full = el("button", "cr-pl-btn");
    full.type = "button";
    full.setAttribute("aria-label", "Full screen");
    full.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
    var PLAY = '<svg viewBox="0 0 24 24" width="17" height="17"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>';
    var PAUSE = '<svg viewBox="0 0 24 24" width="17" height="17"><rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/></svg>';
    var ON = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
    var OFF = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M17 9l5 6M22 9l-5 6"/></svg>';
    function fmt(t) { t = Math.max(0, Math.floor(t || 0)); return Math.floor(t / 60) + ":" + ("0" + (t % 60)).slice(-2); }
    function sync() {
      pp.innerHTML = v.paused ? PLAY : PAUSE;
      pp.setAttribute("aria-label", v.paused ? "Play" : "Pause");
      snd.innerHTML = v.muted ? OFF : ON;
      snd.setAttribute("aria-label", v.muted ? "Sound on" : "Sound off");
      wrap.classList.toggle("paused", v.paused);
    }
    var touched = false;
    function toggle() {
      if (!touched) { touched = true; v.muted = false; v.currentTime = 0; v.play(); }
      else if (v.paused) v.play(); else v.pause();
    }
    var fresh = v.cloneNode(false);
    v.parentNode && v.parentNode.replaceChild(fresh, v);
    // video() adds its own click toggle; swap in a clean element so taps go through toggle()
    v = fresh;
    v.muted = true; v.loop = true; v.playsInline = true; v.autoplay = true;
    v.addEventListener("click", toggle);
    cover.addEventListener("click", toggle);
    pp.addEventListener("click", toggle);
    snd.addEventListener("click", function () { touched = true; v.muted = !v.muted; if (v.paused) v.play(); sync(); });
    full.addEventListener("click", function () {
      var f = v.requestFullscreen || v.webkitRequestFullscreen || v.webkitEnterFullscreen;
      if (f) { v.muted = false; touched = true; f.call(v); v.play(); }
    });
    range.addEventListener("input", function () { if (v.duration) v.currentTime = v.duration * range.value / 1000; });
    v.addEventListener("timeupdate", function () {
      if (v.duration) range.value = Math.round(1000 * v.currentTime / v.duration);
      time.textContent = fmt(v.currentTime) + " / " + fmt(v.duration);
      range.style.setProperty("--p", (range.value / 10) + "%");
    });
    ["play", "pause", "volumechange"].forEach(function (e) { v.addEventListener(e, sync); });
    bar.appendChild(pp); bar.appendChild(range); bar.appendChild(time); bar.appendChild(snd); bar.appendChild(full);
    var box = el("div", "cr-pl-box");
    box.appendChild(v); box.appendChild(cover);
    wrap.appendChild(box); wrap.appendChild(bar);
    sync();
    return wrap;
  }

  /* The wait while Sage makes something. Sage herself morphs into an object
     for each step (a thought cloud while she reads, a pen while she writes,
     a play button while she animates, a sparkle while it renders) and back.
     The morph is real shape interpolation: every outline is resampled to the
     same number of points, lined up with the last one, and tweened, so it
     flows rather than cross-fading. Her eyes and smile ride along on top. */
  var MORPH = {
    sage:   { d: "M50 29.7 A32.8 32.8 0 1 1 49.99 29.7 Z", c: [34, 197, 94] },
    think:  { d: "M30 72 C16 72 12 56 23 50 C19 35 36 27 44 34 C48 21 69 21 72 35 C87 33 91 52 80 58 C87 69 76 78 67 73 C61 81 45 81 41 73 C36 78 28 77 30 72 Z", c: [96, 150, 255] },
    pen:    { d: "M68 16 C71 13 76 13 79 16 L84 21 C87 24 87 29 84 32 L42 74 L22 80 C20 80.6 19.4 80 20 78 L26 58 Z", c: [245, 158, 11] },
    play:   { d: "M38 26 C34 24 30 26 30 31 L30 69 C30 74 34 76 38 74 L74 54 C78 52 78 48 74 46 Z", c: [236, 72, 153] },
    spark:  { d: "M50 14 C53 38 62 47 86 50 C62 53 53 62 50 86 C47 62 38 53 14 50 C38 47 47 38 50 14 Z", c: [168, 85, 247] },
  };
  var MORPH_N = 140;
  var morphCache = {};
  function samplePts(d) {
    if (morphCache[d]) return morphCache[d];
    var NS = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("style", "position:absolute;width:0;height:0;visibility:hidden");
    var p = document.createElementNS(NS, "path");
    p.setAttribute("d", d);
    svg.appendChild(p);
    document.body.appendChild(svg);
    var len = p.getTotalLength(), pts = [];
    for (var i = 0; i < MORPH_N; i++) { var q = p.getPointAtLength(len * i / MORPH_N); pts.push([q.x, q.y]); }
    svg.remove();
    var area = 0;   // same winding for every shape, or the tween turns inside out
    for (var j = 0; j < MORPH_N; j++) { var u = pts[j], v = pts[(j + 1) % MORPH_N]; area += u[0] * v[1] - v[0] * u[1]; }
    if (area < 0) pts.reverse();
    return (morphCache[d] = pts);
  }
  function alignTo(from, to) {   // rotate `to` so its points sit nearest `from`'s
    var best = 0, bestD = Infinity;
    for (var off = 0; off < MORPH_N; off++) {
      var dsum = 0;
      for (var i = 0; i < MORPH_N; i += 2) {
        var a = from[i], b = to[(i + off) % MORPH_N];
        dsum += (a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]);
      }
      if (dsum < bestD) { bestD = dsum; best = off; }
    }
    return to.slice(best).concat(to.slice(0, best));
  }
  function ptsToD(pts) {   // smooth closed curve through the points
    var n = pts.length, d = "M" + pts[0][0].toFixed(2) + " " + pts[0][1].toFixed(2);
    for (var i = 0; i < n; i++) {
      var p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      d += "C" + (p1[0] + (p2[0] - p0[0]) / 6).toFixed(2) + " " + (p1[1] + (p2[1] - p0[1]) / 6).toFixed(2) + " " +
        (p2[0] - (p3[0] - p1[0]) / 6).toFixed(2) + " " + (p2[1] - (p3[1] - p1[1]) / 6).toFixed(2) + " " +
        p2[0].toFixed(2) + " " + p2[1].toFixed(2);
    }
    return d + "Z";
  }
  function area(pts) {
    var a = 0;
    for (var j = 0; j < pts.length; j++) { var u = pts[j], v = pts[(j + 1) % pts.length]; a += u[0] * v[1] - v[0] * u[1]; }
    return Math.abs(a / 2);
  }
  function centroid(pts) {
    var x = 0, y = 0;
    pts.forEach(function (p) { x += p[0]; y += p[1]; });
    return [x / pts.length, y / pts.length];
  }
  var REDUCED = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Each shape has its own size and its own little act while it holds:
     the cloud floats and puffs thought bubbles, the pen writes across and
     leaves an ink trail, the play button dashes with speed lines, the
     sparkle spins and throws off tiny sparkles. Sage just bobs. */
  var SIZE = { sage: 1, think: 1.08, pen: .78, play: .66, spark: .9 };
  function shapePts(name) {
    var k = SIZE[name] || 1;
    return samplePts(MORPH[name].d).map(function (p) { return [50 + (p[0] - 50) * k, 50 + (p[1] - 50) * k]; });
  }
  function ease(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  // morph timing: quick start, a whisper of overshoot, soft landing, so the
  // shape settles like something liquid instead of stopping dead
  function morphEase(t) { var c1 = 1.1, c3 = c1 + 1; return t >= 1 ? 1 : 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }
  function smoothOpen(pts) {   // smooth curve through an open run of points (the ink trail)
    var n = pts.length;
    if (n < 2) return "";
    var d = "M" + pts[0][0].toFixed(2) + " " + pts[0][1].toFixed(2);
    for (var i = 0; i < n - 1; i++) {
      var p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
      d += "C" + (p1[0] + (p2[0] - p0[0]) / 6).toFixed(2) + " " + (p1[1] + (p2[1] - p0[1]) / 6).toFixed(2) + " " +
        (p2[0] - (p3[0] - p1[0]) / 6).toFixed(2) + " " + (p2[1] - (p3[1] - p1[1]) / 6).toFixed(2) + " " +
        p2[0].toFixed(2) + " " + p2[1].toFixed(2);
    }
    return d;
  }
  function rgb(c, a) { return "rgba(" + c.map(Math.round).join(",") + "," + (a == null ? 1 : a) + ")"; }

  function morpher() {
    var NS = "http://www.w3.org/2000/svg";
    var wrap = el("div", "cr-morph");
    wrap.innerHTML =
      '<svg viewBox="-60 -18 220 136" aria-hidden="true">' +
        '<g class="cr-m-fx"></g>' +
        '<g class="cr-m-act">' +
        // Sage exactly as she's drawn everywhere else (HLChars "sprout"), scaled
        // from its 64 box to this 100 box: leaf, round body, white dot eyes, smile.
        '<path class="cr-m-leaf" d="M50 34.4 Q46.9 15.6 62.5 6.25 Q68.75 21.9 53.1 34.4Z"/>' +
        '<path class="cr-m-body"/>' +
        '<g class="cr-m-face"><circle cx="-8.75" cy="-4.4" r="6.56"/><circle cx="8.75" cy="-4.4" r="6.56"/>' +
        '<path class="cr-m-smile" d="M-6.56 9.1 Q0 16.3 6.56 9.1"/></g>' +
        "</g>" +
      "</svg>";
    var body = wrap.querySelector(".cr-m-body"), face = wrap.querySelector(".cr-m-face"), leaf = wrap.querySelector(".cr-m-leaf");
    var actG = wrap.querySelector(".cr-m-act"), fx = wrap.querySelector(".cr-m-fx");
    function mk(tag, attrs) {
      var n = document.createElementNS(NS, tag);
      for (var k in attrs) n.setAttribute(k, attrs[k]);
      fx.appendChild(n);
      return n;
    }
    // effect layers, made once and shown only for their shape
    var bubbles = [0, 1, 2].map(function () { return mk("circle", { r: 0 }); });
    var trail = mk("path", { fill: "none", "stroke-width": 3.2, "stroke-linecap": "round", "stroke-linejoin": "round" });
    var speed = [0, 1, 2].map(function () { return mk("line", { "stroke-width": 3.2, "stroke-linecap": "round" }); });
    var twinkles = [0, 1, 2, 3].map(function () { return mk("path", { d: "M0 -6 C.7 -1.4 1.4 -.7 6 0 C1.4 .7 .7 1.4 0 6 C-.7 1.4 -1.4 .7 -6 0 C-1.4 -.7 -.7 -1.4 0 -6Z" }); });

    var cur = shapePts("sage").map(function (p) { return p.slice(); });
    var col = MORPH.sage.c.slice(), name = "sage";
    var morph = null, actName = "sage", actT0 = performance.now(), off = { x: 0, y: 0, r: 0 }, offFrom = null;
    var trailPts = [], trailCycle = -1, nib = [26, 73.6];

    function drawBody(leafOn, squish) {
      body.setAttribute("d", ptsToD(cur));
      body.setAttribute("fill", rgb(col));
      var ce = centroid(cur);
      var fs = Math.min(1, Math.sqrt(area(cur) / 3380)) * (1 - squish * .15);   // face shrinks on smaller shapes
      face.setAttribute("transform", "translate(" + ce[0].toFixed(2) + " " + ce[1].toFixed(2) + ") scale(" + fs.toFixed(3) + ")");
      leaf.style.opacity = leafOn;
      leaf.setAttribute("transform", "translate(0 " + ((1 - leafOn) * 8).toFixed(2) + ")");
    }

    // where the shape should be (x, y, rotate) at time t into its act, plus its effects
    function act(n, t, amp) {
      var o = { x: 0, y: 0, r: 0, sx: 1, sy: 1 };
      bubbles.forEach(function (b) { b.setAttribute("r", 0); });
      speed.forEach(function (l) { l.setAttribute("stroke-opacity", 0); });
      twinkles.forEach(function (p) { p.setAttribute("opacity", 0); });
      if (n !== "pen") trail.setAttribute("stroke-opacity", Math.max(0, (+trail.getAttribute("stroke-opacity") || 0) - .04));
      var TAU = Math.PI * 2;
      if (n === "sage") {
        // slow breathe: rises a little and stretches, settles and squashes
        var b1 = Math.sin(t * 2.4);
        o.y = b1 * 3; o.sx = 1 - b1 * .02; o.sy = 1 + b1 * .025;
      } else if (n === "think") {
        o.y = Math.sin(t * 1.6) * 3.5; o.r = Math.sin(t * 1.1) * 3;
        var br = Math.sin(t * 3.2); o.sx = 1 + br * .025; o.sy = 1 - br * .02;
        bubbles.forEach(function (b, i) {
          var u = ((t / 2.2) + i / 3) % 1, e = Math.sin(u * Math.PI);
          b.setAttribute("cx", (82 + u * 16 + Math.sin(u * 5 + i * 2) * 2.5).toFixed(2));
          b.setAttribute("cy", (26 - u * 34).toFixed(2));
          b.setAttribute("r", ((1.5 + u * 4.5) * amp).toFixed(2));
          b.setAttribute("fill", rgb(col, e * .75));
        });
      } else if (n === "pen") {
        // joined-up handwriting: little loops (like "eeee") moving to the right,
        // then the pen lifts and swings back for the next line
        var P = 3.3, cyc = Math.floor(t / P), ph = (t % P) / P, W = .7;
        if (cyc !== trailCycle) { trailCycle = cyc; trailPts = []; }
        if (ph < W) {
          var u = ph / W, k = 6, ang = TAU * k * u;
          o.x = -44 + 88 * u - 5.5 * Math.sin(ang);
          o.y = -5.5 * Math.cos(ang) + 2;
          o.r = Math.sin(ang) * 4;
        } else {
          var u2 = ease((ph - W) / (1 - W));
          o.x = 44 - 88 * u2 + 5.5 * Math.sin(TAU * 6) * 0;
          o.y = -3.5 - 12 * Math.sin(Math.PI * u2);
          o.r = 9 * Math.sin(Math.PI * u2);
        }
        o.x *= amp; o.y *= amp; o.r *= amp;
        var rad = o.r * Math.PI / 180, dx = nib[0] - 50, dy = nib[1] - 50;
        var tip = [50 + dx * Math.cos(rad) - dy * Math.sin(rad) + o.x, 50 + dx * Math.sin(rad) + dy * Math.cos(rad) + o.y];
        if (ph < W && amp >= 1) {
          var last = trailPts[trailPts.length - 1];
          if (!last || Math.abs(last[0] - tip[0]) + Math.abs(last[1] - tip[1]) > .6) trailPts.push(tip);
        }
        var fade = ph < W ? 1 : 1 - ease((ph - W) / (1 - W));
        trail.setAttribute("stroke", rgb(col));
        trail.setAttribute("stroke-opacity", (.6 * fade).toFixed(3));
        trail.setAttribute("d", smoothOpen(trailPts));
        return o;
      } else if (n === "play") {
        // glides side to side, leaning and stretching into the move, speed lines behind
        var w = 2.1, sn = Math.sin(t * w), cs = Math.cos(t * w);
        o.x = sn * 30 * amp;
        var vx = cs * amp, dir = vx > 0 ? 1 : -1, sp = Math.abs(vx);
        o.sx = 1 + sp * .1; o.sy = 1 - sp * .07; o.r = vx * 6;
        var len = sp * 26;
        speed.forEach(function (l, i) {
          var y = 39 + i * 11, back = 50 + o.x - dir * (19 + (i === 1 ? 0 : 5));
          l.setAttribute("x1", back.toFixed(2)); l.setAttribute("x2", (back - dir * len * (i === 1 ? 1 : .65)).toFixed(2));
          l.setAttribute("y1", y); l.setAttribute("y2", y);
          l.setAttribute("stroke", rgb(col)); l.setAttribute("stroke-opacity", (Math.max(0, sp - .15) * .7).toFixed(3));
        });
        return o;
      } else if (n === "spark") {
        // twinkles: a soft wobble and pulse, with little sparkles blooming around it
        o.r = Math.sin(t * 1.8) * 12; o.y = Math.sin(t * 1.4) * 3;
        var pu = Math.sin(t * 3.6); o.sx = o.sy = 1 + pu * .05;
        twinkles.forEach(function (p, i) {
          var u = ((t / 1.8) + i / 4) % 1, ang = i * Math.PI / 2 + Math.PI / 4 + t * .35, rr = 36 + u * 14;
          var sc = Math.pow(Math.sin(u * Math.PI), 1.5) * amp;
          p.setAttribute("transform", "translate(" + (50 + Math.cos(ang) * rr).toFixed(2) + " " + (50 + o.y * amp + Math.sin(ang) * rr).toFixed(2) + ") rotate(" + (u * 90).toFixed(1) + ") scale(" + sc.toFixed(3) + ")");
          p.setAttribute("fill", rgb(col)); p.setAttribute("opacity", (.9 * sc).toFixed(3));
        });
      }
      o.x *= amp; o.y *= amp; o.r *= amp;
      o.sx = 1 + (o.sx - 1) * amp; o.sy = 1 + (o.sy - 1) * amp;
      return o;
    }

    function setAct(o) {
      off = o;
      var sx = o.sx || 1, sy = o.sy || 1;
      actG.setAttribute("transform", "translate(" + (50 + o.x).toFixed(3) + " " + (50 + o.y).toFixed(3) + ") rotate(" + o.r.toFixed(3) + ") scale(" + sx.toFixed(4) + " " + sy.toFixed(4) + ") translate(-50 -50)");
    }

    drawBody(1, 0);
    function frame(now) {
      if (!wrap.isConnected) return;
      if (morph) {
        var t = Math.min(1, (now - morph.t0) / morph.dur), e = morphEase(t);
        for (var i = 0; i < MORPH_N; i++) {
          cur[i][0] = morph.from[i][0] + (morph.target[i][0] - morph.from[i][0]) * e;
          cur[i][1] = morph.from[i][1] + (morph.target[i][1] - morph.from[i][1]) * e;
        }
        var ec = Math.min(1, Math.max(0, e));
        for (var k = 0; k < 3; k++) col[k] = morph.c0[k] + (morph.c1[k] - morph.c0[k]) * ec;
        drawBody(morph.toSage ? ec : morph.wasSage ? 1 - ec : 0, Math.sin(Math.PI * t));
        // glide home from wherever the last act left the shape, with a soft
        // liquid squeeze in the middle of the change
        act(name, 0, 0);
        var g = 1 - ease(Math.min(1, t * 1.25)), q = Math.sin(Math.PI * t) * .06;
        setAct({ x: offFrom.x * g, y: offFrom.y * g, r: offFrom.r * g,
          sx: (1 + (offFrom.sx - 1) * g) * (1 + q), sy: (1 + (offFrom.sy - 1) * g) * (1 - q) });
        if (t >= 1) { morph = null; actT0 = now; }
      } else if (!REDUCED) {
        var at = (now - actT0) / 1000;
        // ease the act in so nothing jumps when a shape starts moving
        setAct(act(name, at, ease(Math.min(1, at / .7))));
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);

    function to(next) {
      if (!MORPH[next] || next === name) return;
      var target = alignTo(cur, shapePts(next));
      var wasSage = name === "sage";
      if (REDUCED) { cur = target; col = MORPH[next].c.slice(); name = next; drawBody(next === "sage" ? 1 : 0, 0); return; }
      morph = { from: cur.map(function (p) { return p.slice(); }), target: target, c0: col.slice(), c1: MORPH[next].c,
        t0: performance.now(), dur: 620, wasSage: wasSage, toSage: next === "sage" };
      offFrom = { x: off.x, y: off.y, r: off.r, sx: off.sx || 1, sy: off.sy || 1 };
      trailPts = [];
      name = next;
    }
    return { el: wrap, to: to };
  }

  /* Wait estimates. Start from a sensible guess, then learn from how long
     this browser's own jobs really took (blended, so one slow run doesn't
     swing it). Stored per kind of job, per unit (a video). */
  var WAIT_DEFAULT = { create: 18, change: 16, more: 13 };
  /* Signature videos render in the background: the server answers with the
     post straight away (studio.rendering), and we wait here until the video
     is on it. Resolves with the finished post, rejects with the render error. */
  /* The server knows how long its renders really take: follow its estimate. With
     several videos in flight (Make more) the wait is the slowest one. */
  var curBusy = null;
  function followEta(p) {
    if (!curBusy || !curBusy.isConnected || !p || !p.render || !(p.render.eta >= 0)) return;
    curBusy.etas[p.id] = p.render.eta;
    var max = 0;
    for (var k in curBusy.etas) max = Math.max(max, curBusy.etas[k]);
    curBusy.setLeft(max);
  }
  function ready(p) {
    followEta(p);
    if (!p || !p.studio || !p.studio.rendering) {
      if (p && p.studio && p.studio.renderError) return Promise.reject(Object.assign(new Error(p.studio.renderError), { needsCredits: !!p.studio.needsCredits }));
      return Promise.resolve(p);
    }
    return new Promise(function (resolve, reject) {
      var tries = 0;
      (function tick() {
        setTimeout(function () {
          HL.api("/api/studio/" + p.id).then(function (np) {
            if (np.studio && np.studio.rendering && ++tries < 240) { followEta(np); return tick(); }
            if (curBusy) delete curBusy.etas[np.id];
            if (np.studio && np.studio.renderError) return reject(Object.assign(new Error(np.studio.renderError), { needsCredits: !!np.studio.needsCredits }));
            resolve(np);
          }).catch(function (e) { if (++tries < 240) tick(); else reject(e); });
        }, 2500);
      })();
    });
  }
  function readyAll(res) {
    return Promise.all((res.posts || []).map(ready)).then(function (posts) { return Object.assign({}, res, { posts: posts }); });
  }

  function waitEst(kind, units) {
    var v = parseFloat(localStorage.getItem("hl.wait." + kind));
    var per = v > 0 ? v : WAIT_DEFAULT[kind] || 18;
    return Math.max(4, per * (units || 1));
  }
  function waitLearn(kind, started, units) {
    var took = (Date.now() - started) / 1000 / (units || 1);
    if (!(took > 1 && took < 600)) return;
    var old = parseFloat(localStorage.getItem("hl.wait." + kind));
    var next = old > 0 ? old * 0.5 + took * 0.5 : took;
    try { localStorage.setItem("hl.wait." + kind, next.toFixed(1)); } catch (e) { /* private mode */ }
  }
  function leftLabel(sec) {
    if (sec <= 3) return "A few seconds left";
    if (sec < 60) return "About " + (sec > 10 ? Math.ceil(sec / 5) * 5 : Math.ceil(sec)) + " seconds left";
    var m = Math.floor(sec / 60), r = Math.ceil((sec % 60) / 10) * 10;
    if (r === 60) { m++; r = 0; }
    return "About " + m + " min" + (r ? " " + r + " sec" : "") + " left";
  }

  function busy(msg, steps, shapes, est, onBack) {
    var box = el("div", "cr-busy");
    if (onBack) box.appendChild(backBtn(onBack));
    var m = morpher();
    box.appendChild(m.el);
    var t = el("p", "cr-busy-t", msg);
    box.appendChild(t);
    var bar = el("div", "cr-bar");
    var fill = el("span");
    bar.appendChild(fill);
    box.appendChild(bar);
    var started = Date.now();
    var eta = el("p", "cr-eta");
    if (est) box.appendChild(eta);
    box.etas = {};
    // the server's "this many seconds to go": re-aim the bar and the label at it
    box.setLeft = function (left) {
      est = Math.max(4, (Date.now() - started) / 1000 + left);
      if (!eta.isConnected) box.appendChild(eta);
    };
    curBusy = box;

    var order = shapes || ["think", "pen", "play", "spark", "sage"];
    var tick = setInterval(function () {
      if (!box.isConnected) return clearInterval(tick);
      var sec = (Date.now() - started) / 1000;
      if (est) {
        // follows the estimate, then creeps on slowly if it runs over
        var p = sec <= est ? 94 * sec / est : 94 + 5 * (1 - Math.exp(-(sec - est) / 20));
        fill.style.width = p.toFixed(1) + "%";
        var txt = sec <= est ? leftLabel(est - sec) : "Taking a little longer than usual…";
        if (eta.textContent !== txt) eta.textContent = txt;
      } else fill.style.width = (92 * (1 - Math.exp(-sec / 14))).toFixed(1) + "%";
    }, 200);
    function say(text) {
      t.classList.remove("in");
      void t.offsetWidth;
      t.textContent = text;
      t.classList.add("in");
    }
    var i = 0;
    var list = steps && steps.length ? steps : [msg];
    say(list[0]);
    // first morph a beat after it appears, so you see Sage before she changes
    setTimeout(function () { if (box.isConnected) m.to(order[0]); }, 700);
    var timer = setInterval(function () {
      if (!box.isConnected) return clearInterval(timer);
      i++;
      if (i < list.length) say(list[i]);
      m.to(order[i % order.length]);
    }, 3600);
    return box;
  }

  /* Owners never see a technical message: out of credits says so (with the way
     to fix it); anything else is one plain line and Try again. The detail is in
     the server log. */
  function backBtn(fn) {
    var b = el("button", "cr-back", "Back");
    b.type = "button";
    b.insertAdjacentHTML("afterbegin", '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>');
    b.addEventListener("click", fn);
    return b;
  }

  function errorBox(e, retry) {
    var box = el("div", "cr-err");
    var credits = e && (e.needsCredits || /credit/i.test(e.message || ""));
    var msg = credits ? "You're out of credits for videos."
      : e && e.status && e.status < 500 && e.message && e.message.length < 120 && !/ffmpeg|render|SIGKILL|code null/i.test(e.message) ? e.message
      : "Sage couldn't finish that one. Try again.";
    box.appendChild(el("p", null, msg));
    if (credits) {
      var b = el("a", "cr-link", "Top up credits");
      b.href = "#/billing";
      box.appendChild(b);
    }
    if (retry) {
      var r = el("button", "cr-btn ghost", "Try again");
      r.type = "button";
      r.addEventListener("click", retry);
      box.appendChild(r);
    }
    return box;
  }

  /* Click a "Coming up" row: the same pop-up as the Home widgets (mx-ov / mx,
     so it fades and lifts the same way), a little narrower, with the video
     playable on the left and everything about the post on the right. */
  function openPreview(p, all, actions) {
    var wrap = el("div", "mx-ov");
    var box = el("div", "mx cr-pv");
    wrap.appendChild(box);
    document.body.appendChild(wrap);
    requestAnimationFrame(function () { wrap.classList.add("in"); });
    function close() {
      wrap.classList.remove("in");
      Array.prototype.forEach.call(box.querySelectorAll("video"), function (v) { v.pause(); });
      setTimeout(function () { wrap.remove(); }, 200);
      document.removeEventListener("keydown", onKey);
    }
    function onKey(e) { if (e.key === "Escape") close(); }
    document.addEventListener("keydown", onKey);
    wrap.addEventListener("click", function (e) { if (e.target === wrap) close(); });

    var x = el("button", "mx-x cr-pv-x", "✕");
    x.type = "button"; x.setAttribute("aria-label", "Close");
    x.addEventListener("click", close);
    box.appendChild(x);

    var grid = el("div", "cr-pv-g");
    var media = el("div", "cr-pv-m");
    if (p.mediaFile && p.isVideo) {
      var v = el("video");
      v.src = vidSrc(p) + "?v=" + encodeURIComponent(p.mediaId || "");
      v.controls = true; v.playsInline = true; v.autoplay = true; v.muted = true; v.loop = true;
      v.setAttribute("playsinline", "");
      media.appendChild(v);
    } else if (p.mediaFile || p.mediaUrl) {
      var im = el("img"); im.src = p.mediaFile ? vidSrc(p) : p.mediaUrl; im.alt = "";
      media.appendChild(im);
    } else {
      media.appendChild(el("div", "cr-pv-none", "No picture or video"));
    }
    grid.appendChild(media);

    var info = el("div", "cr-pv-i");
    var status = { scheduled: "Scheduled", published: p.simulated !== false ? "Preview" : "Posted", failed: "Failed", draft: "Draft", cancelled: "Cancelled" }[p.status] || p.status;
    info.appendChild(el("span", "cr-badge " + status.toLowerCase(), status));
    info.appendChild(el("h3", "cr-pv-t", (p.studio && p.studio.title) || (p.content || "").slice(0, 60)));

    // every platform this same piece is going to
    var root = (p.studio && p.studio.copyOf) || p.id;
    var sibs = all.filter(function (x) { return x.id === root || (x.studio && x.studio.copyOf === root); });
    if (!sibs.length) sibs = [p];
    info.appendChild(el("p", "cr-label", "Where"));
    var where = el("div", "cr-pv-where");
    sibs.forEach(function (x) {
      var chip = el("span", "cr-pv-plat");
      var m = HL.platMark ? HL.platMark(x.platform) : null;
      if (m && m.svg) { var ic = el("span", "cr-pv-ic"); ic.innerHTML = m.svg; chip.appendChild(ic); }
      chip.appendChild(el("span", null, platName(x.platform)));
      if (x.status === "published") chip.appendChild(el("i", null, "posted"));
      where.appendChild(chip);
    });
    info.appendChild(where);

    info.appendChild(el("p", "cr-label", "When"));
    info.appendChild(el("p", "cr-pv-when", p.status === "scheduled" ? when(p.scheduledAt)
      : p.status === "published" ? (p.simulated !== false ? "Preview only, " : "Posted ") + when(p.publishedAt || p.createdAt)
      : p.status === "failed" ? "Tried " + when(p.publishedAt || p.createdAt) + (p.error ? " · " + p.error : "")
      : "Not posted yet"));
    if (p.status === "published" && p.simulated !== false) {
      info.appendChild(el("p", "cr-pv-fine", "This didn't go to " + platName(p.platform) + ". No account is connected, so it was only a practice run. Connect your accounts in Connections and posts go out for real."));
    }

    info.appendChild(el("p", "cr-label", "Caption"));
    info.appendChild(el("p", "cr-pv-cap", p.content || ""));
    if ((p.hashtags || []).length) info.appendChild(el("p", "cr-tags", p.hashtags.map(function (h) { return "#" + h; }).join(" ")));

    var acts = el("div", "cr-acts cr-pv-acts");
    (actions || []).forEach(function (a) {
      var b = el(a.href ? "a" : "button", "cr-btn" + (a.primary ? "" : " ghost"), a.label);
      if (a.href) { b.href = a.href; if (a.download) b.setAttribute("download", a.download); }
      else b.type = "button";
      b.addEventListener("click", function () { if (a.run) { close(); a.run(); } });
      acts.appendChild(b);
    });
    info.appendChild(acts);
    grid.appendChild(info);
    box.appendChild(grid);
  }

  HL.pages.social = {
    title: "Social",
    render: function () {
      // The Brand Profile still lives on the old page.
      if (/tab=brand/.test(location.hash) && HL.pages.socialClassic) {
        HL._socialOnly = "brand";
        return HL.pages.socialClassic.render();
      }
      return Promise.all([
        HL.api("/api/studio/settings"),
        HL.api("/api/posts"),
      ]).then(function (res) { return build(res[0], res[1]); });
    },
  };

  function build(settings, posts) {
    var st = { gen: 0, step: 0, post: null, extra: [], picked: [], moreMode: "series", busy: false,
      platforms: settings.platforms.slice(), whenMode: "now", whenAt: "", format: settings.format, idea: "" };
    var root = el("div", "cr");

    // ---- header: title + involvement switch -------------------------------
    var head = el("div", "cr-head");
    var ht = el("div");
    ht.appendChild(el("h1", "h3-date cr-title", "Social"));
    ht.appendChild(el("p", "cr-sub", "Describe it. Sage makes the video. You post it."));
    head.appendChild(ht);
    var inv = el("div", "cr-inv");
    inv.appendChild(el("span", "cr-inv-k", "Posting"));
    var seg = el("div", "cr-seg");
    var thumb = el("span", "cr-seg-thumb");
    seg.appendChild(thumb);
    var invHint = el("p", "cr-inv-hint");
    function paintInv() {
      var on = null;
      Array.prototype.forEach.call(seg.querySelectorAll("button"), function (b) {
        var yes = b.dataset.id === settings.involvement;
        b.classList.toggle("on", yes);
        b.setAttribute("aria-pressed", yes);
        if (yes) on = b;
      });
      // the white pill slides under the chosen option, like iOS
      requestAnimationFrame(function () {
        if (!on || !on.offsetWidth) return;
        thumb.style.width = on.offsetWidth + "px";
        thumb.style.transform = "translateX(" + (on.offsetLeft - 3) + "px)";
      });
      invHint.textContent = LEVELS.filter(function (l) { return l.id === settings.involvement; })[0].hint;
    }
    LEVELS.forEach(function (l) {
      var b = el("button", null, l.label);
      b.type = "button"; b.dataset.id = l.id;
      b.addEventListener("click", function () {
        if (settings.involvement === l.id) return;
        settings.involvement = l.id;
        paintInv(); paint();
        HL.post("/api/studio/settings", { involvement: l.id }, "PATCH").catch(function (e) { HL.toast(e.message, true); });
      });
      seg.appendChild(b);
    });
    inv.appendChild(seg);
    inv.appendChild(invHint);
    head.appendChild(inv);
    root.appendChild(head);
    // totals strip (followers, views, likes, posts) → full results on Analytics
    if (HL.socialStats) root.appendChild(HL.socialStats.summary(el("div")));
    paintInv();

    // ---- stepper ----------------------------------------------------------
    var stepper = el("ol", "cr-steps");
    STEPS.forEach(function (s, i) {
      var li = el("li");
      li.appendChild(el("span", "cr-dot", String(i + 1)));
      li.appendChild(el("span", "cr-step-l", s));
      li.addEventListener("click", function () {
        if (st.busy) return;
        if (i < st.step || (i <= maxStep())) go(i);
      });
      stepper.appendChild(li);
    });
    var makeSec = el("div", "h3-sec cr-sec");
    makeSec.appendChild(el("h2", null, "Make a video"));
    makeSec.appendChild(stepper);
    root.appendChild(makeSec);

    var card = el("section", "cr-card");
    root.appendChild(card);

    // ---- coming up --------------------------------------------------------
    var list = el("section", "cr-list");
    root.appendChild(list);

    function maxStep() { return st.post ? 3 : 0; }
    function go(i) { st.step = i; save(st); paint(); }

    function paint() {
      Array.prototype.forEach.call(stepper.children, function (li, i) {
        li.classList.toggle("on", i === st.step);
        li.classList.toggle("done", i < st.step);
        li.classList.toggle("can", !st.busy && i <= maxStep() && i !== st.step);
      });
      card.innerHTML = "";
      card.className = "cr-card h3-panel step-" + st.step;
      [step1, step2, step3, step4, done][st.step]();
      // every step after Describe can go back one
      if (st.step >= 1 && st.step <= 3 && !st.busy) {
        var to = st.step - 1;
        card.insertBefore(backBtn(function () { go(to); }), card.firstChild);
      }
    }

    // ---- step 1: describe -------------------------------------------------
    function step1() {
      card.appendChild(el("h3", "cr-q", "What should we post?"));
      var ta = el("textarea", "cr-ta");
      ta.placeholder = "e.g. Weekend service special: free safety check, same-day turnaround, book online";
      ta.rows = 3; ta.maxLength = 600; ta.value = st.idea;
      ta.addEventListener("input", function () { st.idea = ta.value; mk.disabled = ta.value.trim().length < 3; });
      ta.addEventListener("keydown", function (e) { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) mk.click(); });
      card.appendChild(ta);

      var need = el("p", "cr-need");
      var chips = el("div", "cr-chips");
      card.appendChild(el("p", "cr-chips-l", "Not sure? Start with one of these:"));
      IDEAS.forEach(function (t) {
        var c = el("button", "cr-chip", t.label);
        c.type = "button";
        c.addEventListener("click", function () {
          ta.value = st.idea = t.text;
          need.textContent = t.need;
          Array.prototype.forEach.call(chips.children, function (x) { x.classList.toggle("on", x === c); });
          mk.disabled = true;               // they still need to fill in the details
          ta.focus();
          ta.setSelectionRange(ta.value.length, ta.value.length);
        });
        chips.appendChild(c);
      });
      card.appendChild(chips);
      card.insertBefore(need, chips.previousSibling);
      ta.addEventListener("input", function () {
        var t = IDEAS.filter(function (x) { return ta.value.indexOf(x.text) === 0; })[0];
        mk.disabled = ta.value.trim().length < 3 || (t && ta.value.trim().length <= t.text.trim().length + 2);
      });

      var row = el("div", "cr-row");
      var fmts = el("div", "cr-pills");
      FORMATS.forEach(function (f) {
        var b = el("button", "cr-pill" + (st.format === f.id ? " on" : ""));
        b.type = "button";
        b.appendChild(el("b", null, f.label));
        b.appendChild(el("span", null, f.sub));
        b.addEventListener("click", function () {
          st.format = f.id;
          Array.prototype.forEach.call(fmts.children, function (x) { x.classList.toggle("on", x === b); });
        });
        fmts.appendChild(b);
      });
      row.appendChild(fmts);
      var mk = el("button", "cr-btn", "Make it");
      mk.type = "button";
      mk.disabled = st.idea.trim().length < 3;
      mk.addEventListener("click", function () {
        var idea = ta.value.trim();
        if (idea.length < 3) return;
        st.busy = true; paint();
        card.innerHTML = "";
        var g = ++st.gen;
        // Back: stop waiting here. Sage keeps going; the video lands in Coming up as a draft.
        card.appendChild(busy("", ["Sage is reading your idea…", "Writing the words…", "Animating the scenes…", "Rendering the video…", "Nearly there…"], null, waitEst("create"),
          function () { st.gen++; st.busy = false; st.idea = idea; paint(); HL.toast("Sage will keep making it. It'll show up in Coming up."); }));
        var t0 = Date.now();
        HL.post("/api/studio/create", { idea: idea, format: st.format }).then(ready).then(function (p) {
          if (g !== st.gen) return refreshList();
          waitLearn("create", t0);
          st.busy = false; st.post = p; st.extra = []; st.picked = []; st.idea = "";
          refreshList();
          go(1);
        }).catch(function (e) {
          if (g !== st.gen) return;
          st.busy = false; paint();
          card.appendChild(errorBox(e, function () { var b = card.querySelector(".cr-row > .cr-btn"); if (b && !b.disabled) b.click(); }));
        });
      });
      row.appendChild(mk);
      card.appendChild(row);
      setTimeout(function () { ta.focus(); }, 30);
    }

    // ---- step 2: review & change -----------------------------------------
    function step2() {
      var p = st.post;
      if (!p) return go(0);
      var lay = el("div", "cr-review");
      var left = el("div", "cr-stage");
      left.appendChild(player(p));
      lay.appendChild(left);
      var right = el("div", "cr-side");

      if (p.status === "scheduled") {
        var note = el("div", "cr-note");
        note.textContent = "Scheduled for " + when(p.scheduledAt) + " on " + platName(p.platform) + ". Change anything before then.";
        right.appendChild(note);
      }

      var editing = settings.involvement === "edit";
      right.appendChild(el("p", "cr-label", "Caption"));
      var cap, tags;
      if (editing) {
        cap = el("textarea", "cr-ta sm"); cap.rows = 4; cap.value = p.content || "";
        right.appendChild(cap);
        right.appendChild(el("p", "cr-label", "Hashtags"));
        tags = el("input", "cr-in"); tags.value = (p.hashtags || []).map(function (h) { return "#" + h; }).join(" ");
        right.appendChild(tags);
      } else {
        right.appendChild(el("p", "cr-cap", p.content || ""));
        if ((p.hashtags || []).length) right.appendChild(el("p", "cr-tags", p.hashtags.map(function (h) { return "#" + h; }).join(" ")));
      }

      var scenesBox, themeSel;
      var sig = p.studio.engine === "signature";
      if (editing && sig) {
        // Signature videos: the words on screen change by asking Sage below; captions by hand here.
        var saveC = el("button", "cr-btn ghost", "Save caption");
        saveC.type = "button";
        saveC.addEventListener("click", function () {
          run(HL.post("/api/studio/" + p.id + "/edit", { caption: cap.value, hashtags: tags.value.split(/[\s,]+/).filter(Boolean) }), "Saving…");
        });
        right.appendChild(saveC);
      } else if (editing) {
        right.appendChild(el("p", "cr-label", "Scenes"));
        scenesBox = el("div", "cr-scenes");
        (p.studio.scenes || []).forEach(function (sc, i) { scenesBox.appendChild(sceneRow(sc, i)); });
        right.appendChild(scenesBox);
        right.appendChild(el("p", "cr-label", "Look"));
        themeSel = el("div", "cr-pills");
        ["premium", "studio", "editorial", "playful", "light", "dark"].forEach(function (t) {
          var b = el("button", "cr-pill" + ((p.studio.theme || "light") === t ? " on" : ""), { premium: "Dark", studio: "Studio", editorial: "Editorial", playful: "Playful", light: "Plain light", dark: "Plain dark" }[t]);
          b.type = "button"; b.dataset.t = t;
          b.addEventListener("click", function () { Array.prototype.forEach.call(themeSel.children, function (x) { x.classList.toggle("on", x === b); }); });
          themeSel.appendChild(b);
        });
        right.appendChild(themeSel);
        var saveB = el("button", "cr-btn ghost", "Save my edits");
        saveB.type = "button";
        saveB.addEventListener("click", function () {
          var scenes = Array.prototype.map.call(scenesBox.children, readScene);
          var theme = themeSel.querySelector(".on").dataset.t;
          run(HL.post("/api/studio/" + p.id + "/edit", {
            caption: cap.value, hashtags: tags.value.split(/[\s,]+/).filter(Boolean), scenes: scenes, theme: theme,
          }), "Updating your video…");
        });
        right.appendChild(saveB);
      }

      // change it in words — every level
      var ch = el("form", "cr-change");
      var ci = el("input", "cr-in");
      ci.placeholder = "Change something… e.g. make it punchier, use dark, mention Saturdays";
      ci.maxLength = 400;
      var cb = el("button", "cr-send");
      cb.type = "submit"; cb.setAttribute("aria-label", "Send change");
      cb.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
      ch.appendChild(ci); ch.appendChild(cb);
      ch.addEventListener("submit", function (e) {
        e.preventDefault();
        var t = ci.value.trim();
        if (!t) return ci.focus();
        run(HL.post("/api/studio/" + p.id + "/revise", { instruction: t }), "Making that change…");
      });
      right.appendChild(ch);

      var acts = el("div", "cr-acts");
      if ((p.studio.history || []).length) {
        var u = el("button", "cr-btn ghost", "Undo last change");
        u.type = "button";
        u.addEventListener("click", function () { run(HL.post("/api/studio/" + p.id + "/undo"), "Putting it back…"); });
        acts.appendChild(u);
      }
      var start = el("button", "cr-btn ghost", "Start over");
      start.type = "button";
      start.addEventListener("click", function () { st.post = null; st.extra = []; go(0); });
      acts.appendChild(start);
      var next = el("button", "cr-btn", p.status === "scheduled" ? "Looks good" : "Next");
      next.type = "button";
      next.addEventListener("click", function () { go(2); });
      acts.appendChild(next);
      right.appendChild(acts);

      lay.appendChild(right);
      card.appendChild(lay);

      function run(promise, msg) {
        st.busy = true;
        left.innerHTML = "";
        var g = ++st.gen;
        left.appendChild(busy(msg, null, null, waitEst("change"), function () { st.gen++; st.busy = false; paint(); }));
        right.classList.add("cr-dim");
        var t0 = Date.now();
        promise.then(ready).then(function (np) {
          if (g !== st.gen) { st.post = np; return refreshList(); }
          waitLearn("change", t0);
          st.busy = false; st.post = np; refreshList(); paint();
        }).catch(function (e) {
          if (g !== st.gen) return;
          st.busy = false; paint();
          card.insertBefore(errorBox(e), card.firstChild);
        });
      }
    }

    /* Hand edits: every bit of text in a scene is a box. The scene keeps
       everything else it had (its shapes, slots, colours), so editing the
       words never breaks the animation. */
    var SCENE_NAMES = { title: "Headline", words: "Big line", stat: "Number", list: "List", end: "Ending", headline: "Headline",
      inbox: "Inbox", chat: "Chat", calendar: "Booking", feed: "Jobs done", team: "Team", icons: "Services", logo: "Logo", image: "Photo" };
    function sceneRow(sc, i) {
      var r = el("div", "cr-scene");
      r.dataset.type = sc.type;
      r._sc = JSON.parse(JSON.stringify(sc));
      r.appendChild(el("span", "cr-scene-k", (i + 1) + " · " + (SCENE_NAMES[sc.type] || sc.type)));
      function inp(key, val, ph) {
        var x = el("input", "cr-in sm"); x.dataset.k = key; x.value = val || ""; x.placeholder = ph; r.appendChild(x);
      }
      var t = sc.type;
      if (t === "stat") { inp("value", sc.value, "Number"); inp("label", sc.label, "What it means"); }
      else if (t === "list") { inp("items", (sc.items || []).join(" / "), "Items, separated by /"); }
      else if (t === "chat") {
        inp("name", sc.name, "Who answers");
        (sc.messages || []).forEach(function (m, k) { inp("messages." + k + ".text", m.text, m.from === "customer" ? "Customer says" : "You reply"); });
      } else if (t === "calendar") { inp("name", sc.name, "Who books it"); inp("detail", sc.detail, "Booking line"); }
      else if (t === "end") { inp("text", sc.text, "Business name"); inp("sub", sc.sub, "Button"); inp("url", sc.url, "Website"); }
      else {
        inp("text", sc.text, t === "logo" ? "Business name" : "Text");
        if (t !== "words") inp("sub", sc.sub, t === "logo" ? "Tagline" : "Second line (optional)");
        (sc.items || []).forEach(function (it, k) {
          if (typeof it !== "object") return;
          var key = it.title != null && it.title !== "" ? "title" : it.label != null && it.label !== "" ? "label" : it.from ? "text" : "title";
          inp("items." + k + "." + key, it[key], t === "inbox" ? "Message" : "Item " + (k + 1));
        });
      }
      return r;
    }
    function readScene(r) {
      var o = r._sc ? JSON.parse(JSON.stringify(r._sc)) : { type: r.dataset.type };
      Array.prototype.forEach.call(r.querySelectorAll("input"), function (x) {
        var v = x.value.trim(), k = x.dataset.k;
        if (k === "items" && o.type === "list") { o.items = v.split("/").map(function (s) { return s.trim(); }).filter(Boolean); return; }
        var path = k.split("."), obj = o;
        for (var j = 0; j < path.length - 1; j++) { obj = obj[path[j]]; if (!obj) return; }
        var last = path[path.length - 1];
        if (v) obj[last] = v; else delete obj[last];
      });
      return o;
    }

    // ---- step 3: how many -------------------------------------------------
    function step3() {
      var p = st.post;
      if (!p) return go(0);
      card.appendChild(el("h3", "cr-q", "Want more than one?"));
      card.appendChild(el("p", "cr-sub cr-q-sub", "Pick one. You can also skip this and post just the one you made."));
      var modes = el("div", "cr-modes");
      // little pictures make the difference obvious: same post three ways vs three different posts on three days
      var PIC = {
        versions: '<div class="cr-mpic v"><i></i><i></i><i></i><em>Keep the best</em></div>',
        series: '<div class="cr-mpic s"><i><u>Mon</u></i><i><u>Tue</u></i><i><u>Wed</u></i><em>Post them all</em></div>',
      };
      var MODES = [
        { id: "versions", t: "Try it a few ways", s: "Same post, done differently. You choose the one you like and the rest are thrown away." },
        { id: "series", t: "Make a series", s: "Different posts on the same topic. One goes out each day." },
      ];
      function label() {
        var v = st.moreMode === "versions";
        cntK.textContent = v ? "How many to try" : "How many posts";
        mk.textContent = v ? "Try " + n + " ways" : "Make " + n + " posts";
      }
      MODES.forEach(function (m) {
        var b = el("button", "cr-mode" + (st.moreMode === m.id ? " on" : ""));
        b.type = "button";
        b.insertAdjacentHTML("beforeend", PIC[m.id]);
        b.appendChild(el("b", null, m.t));
        b.appendChild(el("span", null, m.s));
        b.addEventListener("click", function () {
          st.moreMode = m.id; save(st);
          Array.prototype.forEach.call(modes.children, function (x) { x.classList.toggle("on", x === b); });
          label();
        });
        modes.appendChild(b);
      });
      card.appendChild(modes);

      var n = st.moreN || 3;
      var row = el("div", "cr-row");
      var cntWrap = el("div", "cr-cnt");
      var cntK = el("span", "cr-cnt-k");
      var stepper = el("div", "cr-count");
      var minus = el("button", null, "−"), plus = el("button", null, "+"), val = el("span", null, String(n));
      minus.type = plus.type = "button";
      minus.setAttribute("aria-label", "One fewer"); plus.setAttribute("aria-label", "One more");
      minus.addEventListener("click", function () { n = st.moreN = Math.max(1, n - 1); val.textContent = n; label(); });
      plus.addEventListener("click", function () { n = st.moreN = Math.min(6, n + 1); val.textContent = n; label(); });
      stepper.appendChild(minus); stepper.appendChild(val); stepper.appendChild(plus);
      cntWrap.appendChild(cntK); cntWrap.appendChild(stepper);
      row.appendChild(cntWrap);
      var acts = el("div", "cr-acts");
      var skip = el("button", "cr-btn ghost", st.extra.length ? "Next" : "Skip, just this one");
      skip.type = "button";
      skip.addEventListener("click", function () { go(3); });
      var mk = el("button", "cr-btn", "Make them");
      mk.type = "button";
      mk.addEventListener("click", function () {
        st.busy = true; paint();
        card.innerHTML = "";
        var g = ++st.gen;
        card.appendChild(busy("", ["Sage is writing " + n + " more…", "Animating them…", "Rendering the videos…", "This one takes a minute…", "Nearly there…"], null, waitEst("more", n),
          function () { st.gen++; st.busy = false; paint(); HL.toast("Sage will keep making them. They'll show up in Coming up."); }));
        var t0 = Date.now();
        HL.post("/api/studio/" + p.id + "/more", { count: n, mode: st.moreMode }).then(readyAll).then(function (res) {
          if (g !== st.gen) return refreshList();
          waitLearn("more", t0, n);
          var made = res.posts || [];
          st.busy = false;
          if (res.note) HL.toast(res.note, true);
          st.extra = st.extra.concat(made);
          // Versions: nothing picked until you choose. Series: all in.
          if (st.moreMode === "series") st.picked = st.picked.concat(made.map(function (x) { return x.id; }));
          refreshList(); paint();
        }).catch(function (e) { if (g !== st.gen) return; st.busy = false; paint(); card.insertBefore(errorBox(e), card.firstChild); });
      });
      acts.appendChild(skip); acts.appendChild(mk);
      row.appendChild(acts);
      label();
      card.appendChild(row);

      if (st.extra.length) {
        card.appendChild(el("p", "cr-label", st.moreMode === "versions" ? "Tap the ones you want to keep" : "Tap any you don't want to post"));
        var grid = el("div", "cr-grid");
        [p].concat(st.extra).forEach(function (x) {
          var isBase = x.id === p.id;
          var on = isBase ? st.picked.indexOf("!" + p.id) === -1 : st.picked.indexOf(x.id) !== -1;
          var c = el("div", "cr-tile" + (on ? " on" : ""));
          c.appendChild(video(x, "cr-thumb"));
          c.appendChild(el("p", "cr-tile-t", (isBase ? "Original · " : "") + (x.studio.title || x.content || "").slice(0, 60)));
          var tick = el("span", "cr-tick");
          tick.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>';
          c.appendChild(tick);
          c.addEventListener("click", function () {
            var key = isBase ? "!" + p.id : x.id;
            var i = st.picked.indexOf(key);
            // base is "in" unless excluded ("!id"); extras are "out" unless picked
            if (i === -1) st.picked.push(key); else st.picked.splice(i, 1);
            c.classList.toggle("on");
            save(st);
          });
          grid.appendChild(c);
        });
        card.appendChild(grid);
      }
    }

    function chosen() {
      var ids = [];
      if (st.picked.indexOf("!" + st.post.id) === -1) ids.push(st.post.id);
      st.extra.forEach(function (x) { if (st.picked.indexOf(x.id) !== -1) ids.push(x.id); });
      return ids;
    }

    // ---- step 4: post -----------------------------------------------------
    function step4() {
      var p = st.post;
      if (!p) return go(0);
      var ids = chosen();
      var already = p.status === "scheduled" && ids.length === 1 && ids[0] === p.id;
      card.appendChild(el("h3", "cr-q", ids.length > 1 ? "Post these " + ids.length + "?" : "Post it?"));
      if (!ids.length) {
        card.appendChild(el("p", "cr-sub", "Nothing's picked. Go back a step and tap the ones you want."));
        return;
      }
      if (already) {
        card.appendChild(el("p", "cr-sub", "Sage already has this scheduled for " + when(p.scheduledAt) + ". You can change where and when below."));
      }
      card.appendChild(el("p", "cr-label", "Where"));
      var where = el("div", "cr-pills");
      PLATS.forEach(function (pl) {
        var b = el("button", "cr-pill" + (st.platforms.indexOf(pl.id) !== -1 ? " on" : ""), pl.label);
        b.type = "button";
        b.addEventListener("click", function () {
          var i = st.platforms.indexOf(pl.id);
          if (i === -1) st.platforms.push(pl.id); else st.platforms.splice(i, 1);
          b.classList.toggle("on");
          go.disabled = !st.platforms.length;
        });
        where.appendChild(b);
      });
      card.appendChild(where);

      card.appendChild(el("p", "cr-label", "When"));
      var whenRow = el("div", "cr-pills");
      var opts = [{ id: "now", t: "Now" }];
      if (ids.length > 1) opts.push({ id: "spread", t: "One a day from tomorrow" });
      opts.push({ id: "at", t: "Pick a time" });
      if (st.whenMode === "spread" && ids.length < 2) st.whenMode = "now";
      var at = el("input", "cr-in cr-at");
      at.type = "datetime-local";
      var soon = new Date(Date.now() + 36e5); soon.setMinutes(0, 0, 0);
      at.value = st.whenAt || new Date(soon.getTime() - soon.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
      at.hidden = st.whenMode !== "at";
      at.addEventListener("change", function () { st.whenAt = at.value; });
      opts.forEach(function (o) {
        var b = el("button", "cr-pill" + (st.whenMode === o.id ? " on" : ""), o.t);
        b.type = "button";
        b.addEventListener("click", function () {
          st.whenMode = o.id;
          Array.prototype.forEach.call(whenRow.children, function (x) { x.classList.toggle("on", x === b); });
          at.hidden = o.id !== "at";
          go.textContent = o.id === "now" ? "Post now" : "Schedule";
        });
        whenRow.appendChild(b);
      });
      card.appendChild(whenRow);
      card.appendChild(at);

      var acts = el("div", "cr-acts end");
      var go = el("button", "cr-btn", st.whenMode === "now" ? "Post now" : "Schedule");
      go.type = "button";
      go.disabled = !st.platforms.length;
      go.addEventListener("click", function () {
        var w = st.whenMode === "at" ? new Date(at.value).toISOString() : st.whenMode;
        go.disabled = true; go.textContent = "Posting…";
        HL.post("/api/studio/publish", { ids: ids, platforms: st.platforms, when: w }).then(function (out) {
          // versions you didn't pick are thrown away
          st.extra.forEach(function (x) {
            if (ids.indexOf(x.id) === -1 && x.studio && x.studio.role === "version") HL.post("/api/studio/" + x.id + "/discard").catch(function () {});
          });
          HL.post("/api/studio/settings", { platforms: st.platforms }, "PATCH").catch(function () {});
          st.result = out; st.step = 4;
          try { sessionStorage.removeItem(KEY); } catch (e) {}
          refreshList(); paint();
        }).catch(function (e) {
          go.disabled = false; go.textContent = st.whenMode === "now" ? "Post now" : "Schedule";
          card.insertBefore(errorBox(e), card.firstChild);
        });
      });
      acts.appendChild(go);
      card.appendChild(acts);
    }

    function done() {
      var out = st.result || [];
      var live = out.filter(function (r) { return r.status === "published" && r.simulated === false; }).length;
      var practice = out.filter(function (r) { return r.status === "published" && r.simulated !== false; }).length;
      var box = el("div", "cr-done");
      var ring = el("div", "cr-done-ring");
      ring.innerHTML = '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>';
      box.appendChild(ring);
      box.appendChild(el("h3", "cr-q", live ? "Posted" : practice ? "Practice run done" : "Scheduled"));
      var n = function (k) { return k + " post" + (k === 1 ? "" : "s"); };
      box.appendChild(el("p", "cr-sub", live ? n(live) + " sent to your accounts."
        : practice ? "Nothing went to your real pages: no Instagram or TikTok account is connected yet. Connect them in Connections and Post sends them for real."
        : n(out.length) + " lined up. They're in Coming up below."));
      if (practice && !live) ring.classList.add("practice");
      var again = el("button", "cr-btn", "Make another");
      again.type = "button";
      again.addEventListener("click", function () { st.post = null; st.extra = []; st.picked = []; st.result = null; go(0); });
      box.appendChild(again);
      card.appendChild(box);
    }

    // ---- coming up list ---------------------------------------------------
    function refreshList() {
      return HL.api("/api/posts").then(function (ps) { posts = ps; paintList(); }).catch(function () {});
    }
    function paintList() {
      list.innerHTML = "";
      var hd = el("div", "h3-sec cr-sec");
      hd.appendChild(el("h2", null, "Coming up"));
      var brand = el("a", "cr-link", "Brand profile");
      brand.href = "#/social?tab=brand";
      hd.appendChild(brand);
      list.appendChild(hd);

      var now = Date.now();
      var drafts = posts.filter(function (p) { return p.studio && p.status === "draft" && (!st.post || p.id !== st.post.id) && !st.extra.some(function (x) { return x.id === p.id; }); });
      var upcoming = posts.filter(function (p) { return p.status === "scheduled"; })
        .sort(function (a, b) { return new Date(a.scheduledAt) - new Date(b.scheduledAt); });
      var recent = posts.filter(function (p) { return p.status === "published" || p.status === "failed"; })
        .sort(function (a, b) { return new Date(b.publishedAt || b.createdAt) - new Date(a.publishedAt || a.createdAt); }).slice(0, 5);
      var rows = upcoming.map(function (p) { return [p, "Scheduled", when(p.scheduledAt)]; })
        .concat(drafts.slice(0, 6).map(function (p) { return [p, "Draft", "Not posted yet"]; }))
        .concat(recent.map(function (p) { return [p, p.status === "failed" ? "Failed" : p.simulated !== false ? "Preview" : "Posted", when(p.publishedAt || p.createdAt)]; }));
      if (!rows.length) {
        list.appendChild(el("p", "cr-empty", "Nothing yet. What you make and schedule shows up here."));
        return;
      }
      var ul = el("div", "cr-rows");
      rows.forEach(function (r) {
        var p = r[0];
        var row = el("div", "cr-r");
        row.tabIndex = 0;
        row.setAttribute("role", "button");
        function show() {
          var a = [];
          if (p.studio && (p.status === "draft" || p.status === "scheduled")) {
            var target = posts.filter(function (x) { return x.id === ((p.studio && p.studio.copyOf) || p.id); })[0] || p;
            a.push({ label: "Change it", primary: true, run: function () { st.post = target; st.extra = []; st.picked = []; go(1); window.scrollTo({ top: 0, behavior: "smooth" }); } });
          }
          if (p.status === "scheduled") a.push({ label: "Cancel post", run: function () {
            HL.post("/api/posts/" + p.id, { status: "draft" }, "PATCH").then(refreshList).catch(function (e) { HL.toast(e.message, true); }); } });
          if (p.mediaFile) a.push({ label: p.isVideo ? "Download video" : "Download", href: vidSrc(p), download: p.mediaFile });
          openPreview(p, posts, a);
        }
        row.addEventListener("click", function (e) { if (!e.target.closest(".cr-mini")) show(); });
        row.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(); } });
        var th = el("div", "cr-r-th");
        if (p.mediaFile && p.isVideo) { var v = el("video"); v.src = vidSrc(p) + "#t=0.8"; v.muted = true; v.preload = "metadata"; th.appendChild(v); }
        else if (p.mediaFile) { var im = el("img"); im.src = vidSrc(p); im.alt = ""; th.appendChild(im); }
        row.appendChild(th);
        var mid = el("div", "cr-r-mid");
        mid.appendChild(el("p", "cr-r-t", (p.studio && p.studio.title) || (p.content || "").slice(0, 70)));
        mid.appendChild(el("p", "cr-r-s", platName(p.platform) + " · " + r[2]));
        row.appendChild(mid);
        row.appendChild(el("span", "cr-badge " + r[1].toLowerCase(), r[1]));
        var acts = el("div", "cr-r-acts");
        if (p.studio && (p.status === "draft" || p.status === "scheduled")) {
          var open = el("button", "cr-mini", "Open");
          open.type = "button";
          open.addEventListener("click", function () { st.post = p; st.extra = []; st.picked = []; go(1); window.scrollTo({ top: 0, behavior: "smooth" }); });
          acts.appendChild(open);
        }
        if (p.status === "scheduled") {
          var cancel = el("button", "cr-mini", "Cancel");
          cancel.type = "button";
          cancel.addEventListener("click", function () {
            HL.post("/api/posts/" + p.id, { status: "draft" }, "PATCH").then(refreshList).catch(function (e) { HL.toast(e.message, true); });
          });
          acts.appendChild(cancel);
        } else if (p.status === "draft" && p.studio) {
          var del = el("button", "cr-mini", "Delete");
          del.type = "button";
          del.addEventListener("click", function () {
            HL.post("/api/studio/" + p.id + "/discard").then(refreshList).catch(function (e) { HL.toast(e.message, true); });
          });
          acts.appendChild(del);
        }
        row.appendChild(acts);
        ul.appendChild(row);
      });
      list.appendChild(ul);
    }

    // ---- resume where you were -------------------------------------------
    var saved = load();
    if (saved && saved.id) {
      var p = posts.filter(function (x) { return x.id === saved.id; })[0];
      if (p && p.studio && p.status !== "published") {
        st.post = p;
        st.extra = (saved.extra || []).map(function (id) { return posts.filter(function (x) { return x.id === id; })[0]; }).filter(Boolean);
        st.picked = saved.picked || [];
        st.moreMode = saved.moreMode || "series";
        st.step = Math.min(saved.step || 1, 3);
      }
    }
    paint();
    paintList();
    return root;
  }
})();
