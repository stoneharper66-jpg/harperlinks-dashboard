/* Add-on demos for the Website order (Dec 12).

   Each add-on has a short looping "screen recording": coded mock-ups, not
   video. Scenes are HTML snapshots; anything tagged data-k keeps its identity
   between scenes and morphs (position, size, corner radius, colour) into its
   next shape, while a cursor glides to the thing being tapped and clicks it.

   Real recordings can replace these later (see HARPERLINKS-CHECKLIST.md).

   HL.siteDemo.open(addon, fromEl, opts) opens the centred panel, grown out of
   the card that was tapped, and returns nothing. */
(function () {
  if (!window.HL) return;
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var EASE = "cubic-bezier(.2,.9,.25,1)";
  function esc(s) { return HL.esc(s); }

  /* ---- scenes, one list per add-on. {cap, html, tap: selector} ---- */
  function scenes(id, biz) {
    var B = esc(biz || "Your business");
    var nav = '<div class="dm-nav"><b>' + B + '</b><i></i><i></i><i></i></div>';
    var L = function (w) { return '<span class="dm-ln" style="width:' + w + '%"></span>'; };
    var S = {
      booking: [
        { cap: "Visitors tap Book on your site", tap: "[data-k=m]", html: nav + '<div class="dm-hero"><h4>Car trouble?<br>We come to you.</h4>' + L(70) + L(50) + '</div><div data-k="m" class="dm-btn">Book a time</div>' },
        { cap: "They pick a day", tap: ".dm-day.t", html: nav + '<div data-k="m" class="dm-card"><h5>December</h5><div class="dm-days">' +
          ["M","T","W","T","F","S","S"].map(function (d) { return "<em>" + d + "</em>"; }).join("") +
          [14,15,16,17,18,19,20,21,22,23,24,25,26,27].map(function (d) { return '<span class="dm-day' + (d === 16 ? " t" : "") + (d > 24 ? " off" : "") + '">' + d + "</span>"; }).join("") + "</div></div>" },
        { cap: "Then a time that's actually free", tap: ".dm-slot.t", html: nav + '<div data-k="m" class="dm-card"><h5>Wed 16 Dec</h5>' +
          ["8:00", "9:30", "10:30", "1:00", "3:30"].map(function (t, i) { return '<span class="dm-slot' + (i === 2 ? " t" : "") + (i === 1 ? " off" : "") + '">' + t + "</span>"; }).join("") + "</div>" },
        { cap: "Booked, and it's already in your calendar", html: nav + '<div data-k="m" class="dm-pill ok">✓ Booked · Wed 10:30</div><div class="dm-card dm-cal"><h5>Your calendar</h5><div class="dm-ev"><b>10:30</b> New booking from your website</div></div>' },
      ],
      shop: [
        { cap: "Your products, in a clean grid", tap: "[data-k=p2]", html: nav + '<div class="dm-grid4">' + [1, 2, 3, 4].map(function (n) { return '<div data-k="p' + n + '" class="dm-prod"><span class="dm-img g' + n + '"></span>' + L(70) + "</div>"; }).join("") + "</div>" },
        { cap: "Customers open one and add it to the cart", tap: "[data-k=add]", html: nav + '<div data-k="p2" class="dm-prod big"><span class="dm-img g2"></span><div><h5>Product name</h5>' + L(80) + L(60) + '<b class="dm-price">A$45</b></div></div><div data-k="add" class="dm-btn">Add to cart</div>' },
        { cap: "Checkout with card, Apple Pay or Google Pay", tap: "[data-k=add]", html: nav + '<div data-k="p2" class="dm-row"><span class="dm-img g2 sm"></span><span>Product name</span><b>A$45</b></div><div data-k="add" class="dm-btn wide">Pay A$45</div>' },
        { cap: "Paid, and the order lands with you", html: nav + '<div data-k="add" class="dm-pill ok">✓ Order paid</div>' },
      ],
      copy: [
        { cap: "You tell us about your business once", html: nav + '<div data-k="h" class="dm-sk h"></div><div data-k="a" class="dm-sk"></div><div data-k="b" class="dm-sk s"></div><div data-k="c" class="dm-sk box"></div>' },
        { cap: "We write the headline in your voice", html: nav + '<h4 data-k="h" class="dm-h">Car trouble? We come to you.</h4><div data-k="a" class="dm-sk"></div><div data-k="b" class="dm-sk s"></div><div data-k="c" class="dm-sk box"></div>' },
        { cap: "Then every section, every page", html: nav + '<h4 data-k="h" class="dm-h">Car trouble? We come to you.</h4><p data-k="a" class="dm-p">Servicing, brakes and batteries at your home or work.</p><p data-k="b" class="dm-p mut">No tow truck. No waiting room.</p><div data-k="c" class="dm-list"><span>Servicing</span><span>Brakes</span><span>Batteries</span></div>' },
      ],
      seo: [
        { cap: "Someone searches for what you do", html: '<div class="dm-g">Google</div><div data-k="q" class="dm-search">mobile mechanic perth</div>' },
        { cap: "Your site shows with a proper title and description", tap: "[data-k=r]", html: '<div data-k="q" class="dm-search sm">mobile mechanic perth</div><div data-k="r" class="dm-res"><small>' + B.toLowerCase().replace(/\s+/g, "") + '.com.au</small><b>' + B + ' · We come to you</b>' + L(90) + '</div><div class="dm-res mut">' + L(40) + L(80) + "</div>" },
        { cap: "Titles, descriptions and a sitemap on every page", html: '<div data-k="r" class="dm-card"><h5>' + B + '</h5><div class="dm-tags"><span>Title ✓</span><span>Description ✓</span><span>Sitemap ✓</span><span>Fast on phones ✓</span></div></div>' },
      ],
      gbp: [
        { cap: "People find you on Google Maps", tap: "[data-k=pin]", html: '<div class="dm-map"><span data-k="pin" class="dm-pin"></span></div>' },
        { cap: "Your profile is set up and linked", tap: "[data-k=w]", html: '<div class="dm-map dim"></div><div data-k="pin" class="dm-card dm-prof"><h5>' + B + '</h5><small>Mechanic · Open now</small><div class="dm-acts"><span>Call</span><span>Directions</span><span data-k="w">Website</span></div></div>' },
        { cap: "One tap and they're on your site", html: nav + '<div class="dm-hero"><h4>' + B + "</h4>" + L(70) + L(50) + '</div><div data-k="w" class="dm-btn">Book a time</div>' },
      ],
      logo: [
        { cap: "We sketch a few directions", tap: "[data-k=l2]", html: '<div class="dm-logos"><span data-k="l1" class="dm-lg a"></span><span data-k="l2" class="dm-lg b"></span><span data-k="l3" class="dm-lg c"></span></div>' },
        { cap: "You pick the one you like", html: '<div class="dm-logos"><span data-k="l2" class="dm-lg b big"></span></div><p class="dm-p mut" style="text-align:center">Clean, simple, works small and large</p>' },
        { cap: "And it goes everywhere: site, socials, invoices", html: '<div class="dm-nav"><span data-k="l2" class="dm-lg b xs"></span><b>' + B + "</b><i></i><i></i></div><div class=\"dm-hero\">" + L(70) + L(50) + "</div>" },
      ],
      blog: [
        { cap: "Your AI team writes a post", tap: "[data-k=n]", html: nav + '<div data-k="n" class="dm-note"><b>New post ready</b><small>"5 signs your brakes need checking"</small></div>' },
        { cap: "It goes up on your blog", html: nav + '<div data-k="n" class="dm-card"><h5>5 signs your brakes need checking</h5>' + L(95) + L(90) + L(60) + "</div>" },
        { cap: "Fresh posts keep the site alive for Google", html: nav + '<div data-k="n" class="dm-row"><span class="dm-img g3 sm"></span><span>5 signs your brakes need checking</span></div><div class="dm-row mut"><span class="dm-img g1 sm"></span><span>' + L(60) + "</span></div>" },
      ],
      gallery: [
        { cap: "Your best work in a clean grid", tap: "[data-k=g3]", html: nav + '<div class="dm-grid3">' + [1, 2, 3, 4, 5, 6].map(function (n) { return '<span data-k="g' + n + '" class="dm-img g' + (n % 4 + 1) + '"></span>'; }).join("") + "</div>" },
        { cap: "Tap one to see it up close", tap: "[data-k=g3]", html: '<span data-k="g3" class="dm-img g4 full"></span>' },
        { cap: "Swipe back to the rest", html: nav + '<div class="dm-grid3">' + [1, 2, 3, 4, 5, 6].map(function (n) { return '<span data-k="g' + n + '" class="dm-img g' + (n % 4 + 1) + '"></span>'; }).join("") + "</div>" },
      ],
      reviews: [
        { cap: "Your Google reviews…", html: '<div data-k="r1" class="dm-rev s1">★★★★★</div><div data-k="r2" class="dm-rev s2">★★★★★</div><div data-k="r3" class="dm-rev s3">★★★★★</div>' },
        { cap: "…shown on your site as a clean wall", html: nav + '<div class="dm-wall"><div data-k="r1" class="dm-rev">★★★★★' + L(90) + L(60) + '<small>Example review</small></div><div data-k="r2" class="dm-rev">★★★★★' + L(80) + L(70) + '<small>Example review</small></div><div data-k="r3" class="dm-rev">★★★★★' + L(85) + L(50) + "<small>Example review</small></div></div>" },
      ],
      domain: [
        { cap: "Your site starts on a temporary address", html: '<div data-k="u" class="dm-url">your-site.netlify.app</div><div class="dm-hero">' + L(70) + L(50) + "</div>" },
        { cap: "We connect your own web address", html: '<div data-k="u" class="dm-url big">🔒 ' + B.toLowerCase().replace(/[^a-z0-9]+/g, "") + '.com.au</div><div class="dm-hero">' + L(70) + L(50) + "</div>" },
        { cap: "Secure, and yours", html: '<div data-k="u" class="dm-url">🔒 ' + B.toLowerCase().replace(/[^a-z0-9]+/g, "") + '.com.au</div>' + nav + '<div class="dm-hero"><h4>' + B + "</h4>" + L(70) + "</div>" },
      ],
    };
    return S[id] || S.copy;
  }

  /* ---- the player ---- */
  function player(stage, list, capEl) {
    var screen = stage.querySelector(".dm-screen");
    var cur = stage.querySelector(".dm-cur");
    var timers = [], alive = true, i = 0;
    function later(fn, ms) { timers.push(setTimeout(function () { if (alive) fn(); }, ms)); }
    function snapshot() {
      var o = {};
      screen.querySelectorAll("[data-k]").forEach(function (e) {
        var cs = getComputedStyle(e);
        o[e.dataset.k] = { r: e.getBoundingClientRect(), br: cs.borderRadius, bg: cs.backgroundColor };
      });
      return o;
    }
    function show(s) {
      var old = snapshot();
      screen.innerHTML = s.html;
      if (capEl) { capEl.classList.remove("in"); void capEl.offsetWidth; capEl.textContent = s.cap; capEl.classList.add("in"); }
      if (reduce) return;
      screen.querySelectorAll("[data-k]").forEach(function (e) {
        var o = old[e.dataset.k];
        var n = e.getBoundingClientRect();
        if (o && n.width && n.height) {
          var cs = getComputedStyle(e);
          e.animate([
            { transformOrigin: "0 0", transform: "translate(" + (o.r.left - n.left) + "px," + (o.r.top - n.top) + "px) scale(" + (o.r.width / n.width) + "," + (o.r.height / n.height) + ")", borderRadius: o.br, backgroundColor: o.bg },
            { transformOrigin: "0 0", transform: "none", borderRadius: cs.borderRadius, backgroundColor: cs.backgroundColor },
          ], { duration: 620, easing: EASE });
          [].forEach.call(e.children, function (c) { c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 260, fill: "backwards" }); });
        } else {
          e.animate([{ opacity: 0, transform: "translateY(8px) scale(.96)" }, { opacity: 1, transform: "none" }], { duration: 460, delay: 140, easing: EASE, fill: "backwards" });
        }
      });
      screen.querySelectorAll(":scope > :not([data-k])").forEach(function (e, k) {
        if (old && Object.keys(old).length) e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360, delay: 80 + k * 40, fill: "backwards" });
      });
    }
    function moveTo(sel) {
      var t = sel && screen.querySelector(sel);
      if (!t) { cur.classList.remove("on"); return false; }
      var sr = stage.getBoundingClientRect(), r = t.getBoundingClientRect();
      cur.classList.add("on");
      cur.style.transform = "translate(" + (r.left - sr.left + r.width * 0.55) + "px," + (r.top - sr.top + r.height * 0.6) + "px)";
      return t;
    }
    function step() {
      var s = list[i % list.length];
      show(s);
      var hold = 2300;
      if (s.tap) {
        later(function () { moveTo(s.tap); }, 650);
        later(function () {
          var t = screen.querySelector(s.tap);
          cur.classList.remove("click"); void cur.offsetWidth; cur.classList.add("click");
          if (t && !reduce) t.animate([{ transform: "scale(1)" }, { transform: "scale(.95)" }, { transform: "scale(1)" }], { duration: 260 });
        }, 1450);
        hold = 1900;
      } else {
        later(function () { cur.classList.remove("on"); }, 300);
      }
      i++;
      later(step, hold + (s.tap ? 0 : 700));
    }
    step();
    return function stop() { alive = false; timers.forEach(clearTimeout); };
  }

  /* ---- the panel: grows out of the card that was tapped ---- */
  function open(addon, fromEl, opts) {
    opts = opts || {};
    var shade = HL.el("div", "dm-shade");
    var panel = HL.el("div", "dm-panel");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-label", addon.name + " demo");
    var x = HL.el("button", "dm-x"); x.type = "button"; x.setAttribute("aria-label", "Close");
    x.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    panel.appendChild(x);
    var head = HL.el("div", "dm-top");
    if (opts.icon) { var ic = HL.el("span", "dm-ic"); ic.innerHTML = opts.icon; ic.style.color = opts.color || ""; head.appendChild(ic); }
    var ht = HL.el("div");
    ht.appendChild(HL.el("h3", null, addon.name));
    ht.appendChild(HL.el("p", null, addon.blurb));
    head.appendChild(ht);
    panel.appendChild(head);
    var stage = HL.el("div", "dm-stage");
    stage.innerHTML = '<div class="dm-win"><div class="dm-chrome"><i></i><i></i><i></i><span></span></div><div class="dm-screen"></div></div><span class="dm-cur"></span>';
    panel.appendChild(stage);
    var cap = HL.el("p", "dm-cap");
    panel.appendChild(cap);
    var foot = HL.el("div", "dm-foot");
    var add = HL.el("button", "dm-add");
    add.type = "button";
    function paintAdd() { add.textContent = opts.isOn && opts.isOn() ? "Added ✓" : "Add · A$" + addon.priceAUD; add.classList.toggle("on", !!(opts.isOn && opts.isOn())); }
    paintAdd();
    add.addEventListener("click", function () { if (opts.toggle) opts.toggle(); paintAdd(); if (opts.isOn && opts.isOn()) setTimeout(close, 380); });
    foot.appendChild(add);
    panel.appendChild(foot);
    document.body.appendChild(shade);
    document.body.appendChild(panel);
    document.documentElement.classList.add("dm-lock");

    var stop = function () {};
    var from = fromEl && fromEl.getBoundingClientRect();
    function grow(reverse) {
      var to = panel.getBoundingClientRect();
      if (!from || reduce) return panel.animate([{ opacity: reverse ? 1 : 0 }, { opacity: reverse ? 0 : 1 }], { duration: 200, fill: "forwards" });
      var k = [
        { transform: "translate(" + (from.left - to.left) + "px," + (from.top - to.top) + "px) scale(" + (from.width / to.width) + "," + (from.height / to.height) + ")", borderRadius: "18px", opacity: 0.4 },
        { transform: "none", borderRadius: "30px", opacity: 1 },
      ];
      if (reverse) k.reverse();
      [].forEach.call(panel.children, function (c) { c.animate([{ opacity: reverse ? 1 : 0 }, { opacity: reverse ? 0 : 1 }], { duration: reverse ? 140 : 260, delay: reverse ? 0 : 220, fill: "both" }); });
      return panel.animate(k, { duration: reverse ? 380 : 560, easing: EASE, fill: "forwards" });
    }
    panel.style.transformOrigin = "0 0";
    grow(false);
    shade.classList.add("in");
    setTimeout(function () { stop = player(stage, scenes(addon.id, opts.biz), cap); }, reduce ? 0 : 420);

    var closing = false;
    function close() {
      if (closing) return; closing = true;
      stop();
      shade.classList.remove("in");
      var a = grow(true);
      var done = function () { shade.remove(); panel.remove(); document.documentElement.classList.remove("dm-lock"); document.removeEventListener("keydown", onKey); if (opts.onClose) opts.onClose(); };
      if (a && a.finished) a.finished.then(done, done); else setTimeout(done, 400);
    }
    function onKey(e) { if (e.key === "Escape") close(); }
    document.addEventListener("keydown", onKey);
    shade.addEventListener("click", close);
    x.addEventListener("click", close);
    setTimeout(function () { x.focus(); }, 50);
  }

  HL.siteDemo = { open: open, _scenes: scenes };
})();
