/* Add-on demos for the Website order (Dec 13 rebuild).

   Each add-on plays a short looping "screen recording" on a realistic device:
   an iPhone for things customers do on their phone (booking, shop, Maps,
   gallery, reviews) and a Mac browser window for the rest. Screens are drawn
   at real device size (iPhone 390x844, Mac 1100x700) and scaled to fit, so
   they read like a recording, not a diagram.

   Scenes are HTML snapshots. Anything tagged data-k keeps its identity
   between scenes and morphs (position, size, corners, colour) into its next
   shape. A Mac arrow cursor or an iPhone touch glides on a curved path,
   presses, types and scrolls.

   Coded mock-ups for now; real recordings can replace them later
   (HARPERLINKS-CHECKLIST.md). HL.siteDemo.open(addon, fromEl, opts). */
(function () {
  if (!window.HL) return;
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var EASE = "cubic-bezier(.32,.72,0,1)"; // Apple's sheet curve
  var DEV = { phone: { w: 390, h: 844 }, mac: { w: 920, h: 600 } };
  var KIND = { booking: "phone", shop: "phone", gbp: "phone", gallery: "phone", reviews: "phone",
    copy: "mac", seo: "mac", logo: "mac", blog: "mac", domain: "mac" };
  function esc(s) { return HL.esc(s); }
  function slug(b) { return (b || "yourbusiness").toLowerCase().replace(/[^a-z0-9]+/g, "") || "yourbusiness"; }

  /* ---------- the scenes ---------- */
  function scenes(id, biz) {
    var B = esc(biz || "Your Business");
    var D = slug(biz) + ".com.au";
    var site = function (inner) { return '<div class="v-site">' + inner + "</div>"; };
    var pNav = '<div class="v-pnav"><b>' + B + '</b><span class="v-burger"><i></i><i></i></span></div>';
    var pHero = '<div class="v-phero"><div class="v-photo p1"></div><h2>Quality you can count on.</h2><p>Friendly, local and on time. Book in seconds.</p></div>';
    var mBar = function (url, title) { return '<div class="v-tabs"><span class="v-tab on"><i class="v-fav"></i>' + (title || B) + '</span></div><div class="v-url"><span class="v-nav">‹ ›</span><span data-k="url" class="v-addr">' + url + "</span></div>"; };
    var mNav = '<div class="v-mnav"><b>' + B + "</b><span>Services</span><span>About</span><span>Contact</span><em>Book now</em></div>";
    var lines = function (n, w) { var s = ""; for (var i = 0; i < n; i++) s += '<span class="v-ln" style="width:' + (w ? w[i % w.length] : 90) + '%"></span>'; return s; };
    var notif = function (app, title, body) { return '<div class="v-notif"><i class="v-app ' + app + '"></i><div><b>' + title + "</b><span>" + body + "</span></div><small>now</small></div>"; };

    var S = {
      booking: [
        { cap: "A customer opens your site on their phone", tap: "[data-k=cta]",
          html: pNav + pHero + '<div data-k="cta" class="v-cta">Book a time</div>' },
        { cap: "They pick a day", tap: ".v-date.t",
          html: pNav + '<div data-k="cta" class="v-sheet"><h3>Choose a day</h3><small>December 2026</small><div class="v-dates">' +
            [["Mon", 14], ["Tue", 15], ["Wed", 16], ["Thu", 17], ["Fri", 18]].map(function (x) { return '<span class="v-date' + (x[1] === 16 ? " t" : "") + '"><small>' + x[0] + "</small><b>" + x[1] + "</b></span>"; }).join("") + "</div></div>" },
        { cap: "Then a time that's actually free", tap: ".v-slot.t",
          html: pNav + '<div data-k="cta" class="v-sheet"><h3>Wednesday 16</h3><small>Times that suit you</small><div class="v-slots">' +
            ["8:00 am", "9:30 am", "10:30 am", "1:00 pm", "2:30 pm", "4:00 pm"].map(function (t, i) { return '<span class="v-slot' + (i === 2 ? " t" : "") + (i === 1 || i === 4 ? " off" : "") + '">' + t + "</span>"; }).join("") + "</div></div>" },
        { cap: "Pop in their name", type: { sel: ".v-field span", text: "Sam Taylor" }, tap: ".v-confirm",
          html: pNav + '<div data-k="cta" class="v-sheet"><h3>Wed 16 Dec · 10:30 am</h3><small>Almost done</small><div class="v-field"><label>Your name</label><span></span></div><div class="v-confirm">Confirm booking</div></div>' },
        { cap: "Booked. It lands straight in your calendar", hold: 2600,
          html: notif("cal", "New booking", "Sam Taylor · Wed 16 Dec, 10:30 am") + pNav + '<div data-k="cta" class="v-done"><i>✓</i><b>You\'re booked in</b><span>Wed 16 Dec · 10:30 am</span></div>' },
      ],
      shop: [
        { cap: "Your products in a clean shop", tap: "[data-k=p2]",
          html: pNav + '<h3 class="v-h3">Shop</h3><div class="v-shop">' + [["Gift voucher", "A$50", "p2"], ["Service pack", "A$120", "p3"], ["Cap", "A$30", "p4"], ["T-shirt", "A$40", "p1"]].map(function (x, i) {
            return '<div data-k="p' + (i + 1) + '" class="v-prod"><div class="v-photo ' + x[2] + '"></div><b>' + x[0] + "</b><span>" + x[1] + "</span></div>"; }).join("") + "</div>" },
        { cap: "They open one and add it to the cart", tap: "[data-k=buy]",
          html: pNav + '<div data-k="p2" class="v-pdp"><div class="v-photo p3"></div></div><div class="v-pinfo"><h3>Service pack</h3><b>A$120</b><p>Everything you need in one go. Ships in 2 days.</p></div><div data-k="buy" class="v-cta">Add to cart</div>' },
        { cap: "Checkout with Apple Pay or card", tap: "[data-k=buy]",
          html: pNav + '<div class="v-sheet"><h3>Your cart</h3><div class="v-row"><div data-k="p2" class="v-photo p3 sm"></div><span>Service pack</span><b>A$120</b></div><div class="v-row tot"><span>Total</span><b>A$120</b></div><div data-k="buy" class="v-apay"> Pay</div></div>' },
        { cap: "Paid, and the order comes to you", hold: 2600,
          html: notif("shop", "New order #1042", "Service pack · A$120 paid") + pNav + '<div data-k="buy" class="v-done"><i>✓</i><b>Order confirmed</b><span>We\'ve emailed your receipt</span></div>' },
      ],
      gbp: [
        { cap: "Someone looks you up in Google Maps", tap: "[data-k=pin]",
          html: '<div class="v-map"><i class="r1"></i><i class="r2"></i><i class="r3"></i><span class="v-mapsearch">' + B + '</span><span data-k="pin" class="v-pin"></span></div>' },
        { cap: "Your profile is set up, open hours, photos and all", tap: "[data-k=web]",
          html: '<div class="v-map dim"><i class="r1"></i><i class="r2"></i><i class="r3"></i></div><div data-k="pin" class="v-msheet"><span class="v-grab"></span><h3>' + B + '</h3><small>Open · Closes 5 pm</small><div class="v-mphotos"><div class="v-photo p1"></div><div class="v-photo p2"></div><div class="v-photo p3"></div></div><div class="v-mbtns"><span>Call</span><span>Directions</span><span data-k="web">Website</span></div></div>' },
        { cap: "One tap and they're on your website", hold: 2400,
          html: pNav + pHero + '<div data-k="web" class="v-cta">Book a time</div>' },
      ],
      gallery: [
        { cap: "Your best work in a clean grid", tap: "[data-k=g5]",
          html: pNav + '<h3 class="v-h3">Our work</h3><div class="v-gal">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return '<div data-k="g' + n + '" class="v-photo p' + (n % 4 + 1) + '"></div>'; }).join("") + "</div>" },
        { cap: "Tap a photo to see it full screen", tap: "[data-k=g5]", hold: 2000,
          html: '<div class="v-lb"><div data-k="g5" class="v-photo p2 full"></div><small>5 of 9</small></div>' },
        { cap: "And back to the rest", hold: 2000,
          html: pNav + '<h3 class="v-h3">Our work</h3><div class="v-gal">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return '<div data-k="g' + n + '" class="v-photo p' + (n % 4 + 1) + '"></div>'; }).join("") + "</div>" },
      ],
      reviews: [
        { cap: "Your Google reviews…", hold: 2200,
          html: '<div class="v-greviews"><h3>Google reviews</h3>' + [1, 2, 3].map(function (n) { return '<div data-k="r' + n + '" class="v-rev"><b>★★★★★</b>' + lines(2, [95, 70]) + "<small>Example review</small></div>"; }).join("") + "</div>" },
        { cap: "…shown on your site, always up to date", hold: 2800,
          html: pNav + '<h3 class="v-h3 c">What customers say</h3><div class="v-wall">' + [1, 2, 3].map(function (n) { return '<div data-k="r' + n + '" class="v-rev card"><b>★★★★★</b>' + lines(2, [90, 60]) + "<small>Example review</small></div>"; }).join("") + "</div>" },
      ],
      copy: [
        { cap: "You tell us about your business once", hold: 1800,
          html: mBar(D) + site(mNav + '<div class="v-mhero"><div><span data-k="h" class="v-sk h"></span><span data-k="p" class="v-sk"></span><span class="v-sk s"></span></div><div class="v-photo p1 big"></div></div>') },
        { cap: "We write the headline in your voice", type: { sel: "[data-k=h]", text: "Car trouble? We come to you." },
          html: mBar(D) + site(mNav + '<div class="v-mhero"><div><h1 data-k="h" class="v-h1"></h1><span data-k="p" class="v-sk"></span><span class="v-sk s"></span></div><div class="v-photo p1 big"></div></div>') },
        { cap: "Then every section, on every page", scroll: 260, hold: 2600,
          html: mBar(D) + site(mNav + '<div class="v-mhero"><div><h1 data-k="h" class="v-h1">Car trouble? We come to you.</h1><p data-k="p" class="v-lead">Servicing, brakes and batteries at your home or work. No tow truck, no waiting room.</p><em class="v-btn">Book a time</em></div><div class="v-photo p1 big"></div></div><div class="v-cols"><div><b>Servicing</b><p>Logbook services that keep your warranty.</p></div><div><b>Brakes</b><p>Pads, rotors and fluid, done on the spot.</p></div><div><b>Batteries</b><p>Tested and replaced in under an hour.</p></div></div>') },
      ],
      seo: [
        { cap: "Someone searches for what you do", type: { sel: ".v-gbox span", text: "mobile mechanic near me" }, tap: ".v-gbtn",
          html: mBar("google.com", "Google") + '<div class="v-google"><div class="v-glogo">Google</div><div class="v-gbox"><span></span></div><div class="v-gbtn">Google Search</div></div>' },
        { cap: "Your site shows with a proper title and description", tap: "[data-k=res]",
          html: mBar("google.com/search", "Google") + '<div class="v-serp"><div class="v-gbox sm"><span>mobile mechanic near me</span></div><div data-k="res" class="v-result"><small>' + D + '</small><b>' + B + ' · We come to you</b><p>Servicing, brakes and batteries at your home or work. Book online in seconds.</p></div><div class="v-result mut">' + lines(3, [40, 70, 90]) + '</div></div>' },
        { cap: "Every page set up for Google", hold: 2800,
          html: mBar(D) + site(mNav + '<div class="v-checks"><h2>Google-ready</h2>' + ["Page titles", "Descriptions", "Sitemap", "Fast on phones", "Business details"].map(function (t) { return '<span><i>✓</i>' + t + "</span>"; }).join("") + "</div>") },
      ],
      logo: [
        { cap: "We sketch a few directions", tap: "[data-k=l2]",
          html: mBar("figma.com", "Logo") + '<div class="v-canvas"><span data-k="l1" class="v-logo a"></span><span data-k="l2" class="v-logo b"></span><span data-k="l3" class="v-logo c"></span></div>' },
        { cap: "You pick the one you like", hold: 2200,
          html: mBar("figma.com", "Logo") + '<div class="v-canvas one"><span data-k="l2" class="v-logo b big"></span><div class="v-sw"><i style="background:#0A84FF"></i><i style="background:#1d1d1f"></i><i style="background:#FF9F0A"></i></div></div>' },
        { cap: "And it goes everywhere: your site, socials and invoices", hold: 2600,
          html: mBar(D) + site('<div class="v-mnav"><span data-k="l2" class="v-logo b xs"></span><b>' + B + '</b><span>Services</span><span>About</span><em>Book now</em></div><div class="v-mhero"><div><h1 class="v-h1">' + B + '</h1>' + lines(2, [80, 60]) + '</div><div class="v-photo p2 big"></div></div>') },
      ],
      blog: [
        { cap: "Your AI team writes a post for you", tap: ".v-pub",
          html: mBar("app.harperlinks.com", "HarperLinks") + '<div class="v-app-hl"><div data-k="post" class="v-draft"><small>Draft ready</small><h3>5 signs your brakes need checking</h3>' + lines(3, [95, 90, 60]) + '<span class="v-pub">Publish</span></div></div>' },
        { cap: "It goes live on your blog", tap: "[data-k=post]",
          html: mBar(D + "/blog") + site(mNav + '<h2 class="v-h2">Blog</h2><div class="v-blog"><div data-k="post" class="v-bcard"><div class="v-photo p3"></div><b>5 signs your brakes need checking</b><small>Today</small></div><div class="v-bcard mut"><div class="v-photo p1"></div>' + lines(2, [80, 50]) + '</div><div class="v-bcard mut"><div class="v-photo p4"></div>' + lines(2, [70, 40]) + "</div></div>") },
        { cap: "Fresh posts help Google find you", scroll: 160, hold: 2600,
          html: mBar(D + "/blog/brakes") + site(mNav + '<div data-k="post" class="v-article"><div class="v-photo p3 wide"></div><h1 class="v-h1 sm">5 signs your brakes need checking</h1>' + lines(6, [95, 90, 85, 92, 70, 50]) + "</div>") },
      ],
      domain: [
        { cap: "Your site starts on a temporary address", tap: "[data-k=url]",
          html: mBar("your-site.netlify.app") + site(mNav + '<div class="v-mhero"><div><h1 class="v-h1">' + B + '</h1>' + lines(2, [80, 60]) + '</div><div class="v-photo p1 big"></div></div>') },
        { cap: "We connect your own web address", type: { sel: "[data-k=url]", text: "🔒 " + D },
          html: '<div class="v-tabs"><span class="v-tab on"><i class="v-fav"></i>' + B + '</span></div><div class="v-url"><span class="v-nav">‹ ›</span><span data-k="url" class="v-addr focus"></span></div>' + site('<div class="v-blank"></div>') },
        { cap: "Secure, and all yours", hold: 2800,
          html: mBar("🔒 " + D) + site(mNav + '<div class="v-mhero"><div><h1 class="v-h1">' + B + '</h1>' + lines(2, [80, 60]) + '</div><div class="v-photo p1 big"></div></div>') },
      ],
    };
    return S[id] || S.copy;
  }

  /* ---------- the player ---------- */
  function player(stage, kind, list, capEl, dotsEl) {
    var dev = DEV[kind];
    var frame = stage.querySelector(".v-frame");
    var screen = stage.querySelector(".v-screen");
    var cur = stage.querySelector(".v-cur");
    var timers = [], alive = true, i = 0, pos = { x: dev.w * 0.6, y: dev.h * 0.7 }, scale = 1;

    function fit() {
      // layout sizes, so the panel's own grow animation can't skew it
      var pad = kind === "phone" ? 0.92 : 0.95;
      scale = Math.min(stage.clientWidth / frame.offsetWidth, stage.clientHeight / frame.offsetHeight) * pad;
      frame.style.transform = "translate(-50%,-50%) scale(" + scale + ")";
    }
    fit();
    window.addEventListener("resize", fit);
    function later(fn, ms) { timers.push(setTimeout(function () { if (alive) fn(); }, ms)); }
    function wait(ms) { return new Promise(function (r) { later(r, ms); }); }
    function local(r) {
      var s = frame.getBoundingClientRect(); // the cursor lives in the frame, so measure from it
      return { x: (r.left - s.left) / scale, y: (r.top - s.top) / scale, w: r.width / scale, h: r.height / scale };
    }
    // each scene is a layer; the newest one is on top
    function layer() { return screen.lastElementChild || screen; }
    function snapshot() {
      var o = {};
      layer().querySelectorAll("[data-k]").forEach(function (e) {
        var cs = getComputedStyle(e);
        o[e.dataset.k] = { r: local(e.getBoundingClientRect()), br: cs.borderRadius, bg: cs.backgroundColor };
      });
      return o;
    }
    function show(s, idx) {
      var old = snapshot();
      var prev = screen.lastElementChild;
      var next = document.createElement("div");
      next.className = "v-scroll";
      next.innerHTML = s.html;
      screen.appendChild(next);
      if (prev) {
        // the old screen cross-fades away underneath; morphing pieces leave it at once
        prev.querySelectorAll("[data-k]").forEach(function (e) { e.style.visibility = "hidden"; });
        if (reduce) prev.remove();
        else { var fa = prev.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: "ease-out", fill: "forwards" }); fa.finished.then(function () { prev.remove(); }, function () { prev.remove(); }); }
      }
      if (capEl) {
        capEl.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 420, easing: EASE, fill: "both" });
        capEl.textContent = s.cap;
      }
      if (dotsEl) [].forEach.call(dotsEl.children, function (d, k) { d.classList.toggle("on", k === idx); });
      if (reduce) return;
      next.querySelectorAll("[data-k]").forEach(function (e) {
        var o = old[e.dataset.k], n = local(e.getBoundingClientRect());
        var cs = getComputedStyle(e);
        if (o && n.w && n.h) {
          e.animate([
            { transformOrigin: "0 0", transform: "translate(" + (o.r.x - n.x) + "px," + (o.r.y - n.y) + "px) scale(" + (o.r.w / n.w) + "," + (o.r.h / n.h) + ")", borderRadius: o.br, backgroundColor: o.bg },
            { transformOrigin: "0 0", transform: "none", borderRadius: cs.borderRadius, backgroundColor: cs.backgroundColor },
          ], { duration: 680, easing: EASE });
          [].forEach.call(e.children, function (c) { c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 260, easing: "ease-out", fill: "backwards" }); });
        } else {
          e.animate([{ opacity: 0, transform: "translateY(14px) scale(.97)" }, { opacity: 1, transform: "none" }], { duration: 560, delay: 120, easing: EASE, fill: "backwards" });
        }
      });
      // browser chrome and the phone site header stay put, like a real recording
      var rest = next.querySelectorAll(":scope > :not([data-k]):not(.v-tabs):not(.v-url):not(.v-pnav)");
      [].forEach.call(rest, function (e, k) {
        if (e.classList.contains("v-notif")) {
          e.animate([{ transform: "translateY(-120%)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 650, delay: 350, easing: EASE, fill: "backwards" });
        } else if (Object.keys(old).length) {
          e.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 420, delay: 40 + k * 30, easing: EASE, fill: "backwards" });
        }
      });
    }
    // curved, eased glide to the middle of the target
    function glide(sel) {
      var t = sel && layer().querySelector(sel);
      if (!t) return Promise.resolve(null);
      var r = local(t.getBoundingClientRect());
      var to = { x: r.x + r.w * (kind === "mac" ? 0.45 : 0.5), y: r.y + r.h * 0.55 };
      var from = pos;
      var mid = { x: (from.x + to.x) / 2 + (to.y - from.y) * 0.18, y: (from.y + to.y) / 2 - Math.abs(to.x - from.x) * 0.12 };
      var dist = Math.hypot(to.x - from.x, to.y - from.y);
      var dur = reduce ? 0 : Math.min(950, 420 + dist * 0.7);
      cur.classList.add("on");
      var tr = function (p) { return "translate(" + p.x + "px," + p.y + "px)"; };
      // sample a curve so the hand moves in an arc, eased like a real swipe of the mouse
      var path = [];
      for (var k = 0; k <= 24; k++) {
        var u = k / 24, a1 = (1 - u) * (1 - u), b1 = 2 * (1 - u) * u, c1 = u * u;
        path.push({ transform: tr({ x: a1 * from.x + b1 * mid.x + c1 * to.x, y: a1 * from.y + b1 * mid.y + c1 * to.y }) });
      }
      // the new glide starts where the last one ended, so drop the old one instead of stacking them
      cur.getAnimations().forEach(function (x) { if (!(window.CSSTransition && x instanceof CSSTransition)) x.cancel(); });
      cur.animate(path, { duration: dur, easing: "cubic-bezier(.65,0,.35,1)", fill: "forwards" });
      pos = to;
      return new Promise(function (res) { later(function () { res(t); }, dur + 40); });
    }
    function press(t) {
      cur.classList.remove("down"); void cur.offsetWidth; cur.classList.add("down");
      later(function () { cur.classList.remove("down"); }, 260);
      if (t && !reduce) t.animate([{ transform: "scale(1)", filter: "brightness(1)" }, { transform: "scale(.96)", filter: "brightness(.9)", offset: .35 }, { transform: "scale(1.01)", filter: "brightness(1)", offset: .75 }, { transform: "scale(1)", filter: "brightness(1)" }], { duration: 380, easing: "ease-out" });
    }
    function typeInto(sel, text) {
      var t = layer().querySelector(sel);
      if (!t) return Promise.resolve();
      t.classList.add("typing");
      var n = 0;
      return new Promise(function (res) {
        (function tick() {
          if (!alive) return;
          n++;
          t.textContent = Array.from(text).slice(0, n).join("");
          if (n < Array.from(text).length) later(tick, 45 + Math.random() * 55);
          else later(function () { t.classList.remove("typing"); res(); }, 350);
        })();
      });
    }
    function scrollBy(px) {
      // scroll the page inside the browser, never the browser itself
      var site = layer().querySelector(".v-site");
      var sc = site ? site.children : [layer()];
      if (!sc.length || reduce) return;
      [].forEach.call(sc, function (el) { el.animate([{ transform: "none" }, { transform: "translateY(" + -px + "px)" }], { duration: 1500, easing: "cubic-bezier(.45,0,.2,1)", fill: "forwards" }); });
    }

    function run() {
      if (!alive) return;
      var idx = i % list.length, s = list[idx];
      show(s, idx);
      var p = wait(700);
      if (s.type) p = p.then(function () { return glide(s.type.sel); }).then(function (t) { if (t) press(null); return wait(220); }).then(function () { return typeInto(s.type.sel, s.type.text); });
      if (s.scroll) p = p.then(function () { cur.classList.remove("on"); scrollBy(s.scroll); return wait(1500); });
      if (s.tap) p = p.then(function () { return glide(s.tap); }).then(function (t) { return wait(140).then(function () { press(t); return wait(420); }); });
      else p = p.then(function () { cur.classList.remove("on"); return wait(s.hold || 2200); });
      p.then(function () {
        i++;
        if (i % list.length === 0 && !reduce) {
          // loop: a soft fade like a recording restarting
          var fo = screen.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, fill: "forwards" });
          later(function () { screen.innerHTML = ""; fo.cancel(); run(); }, 420);
        } else run();
      });
    }
    run();
    return function stop() { alive = false; timers.forEach(clearTimeout); window.removeEventListener("resize", fit); };
  }

  function deviceHTML(kind) {
    if (kind === "phone") {
      return '<div class="v-frame v-phone"><div class="v-island"></div><div class="v-status"><b>9:41</b><span><i class="sig"></i><i class="wifi"></i><i class="bat"></i></span></div><div class="v-screen"></div><span class="v-cur touch"></span><div class="v-home"></div></div>';
    }
    return '<div class="v-frame v-mac"><div class="v-traffic"><i></i><i></i><i></i></div><div class="v-screen"></div>' +
      '<span class="v-cur arrow"><svg viewBox="0 0 24 24" width="26" height="26"><path d="M5 3l14 9.2-6.3 1.2 3.7 7.1-2.6 1.4-3.7-7.1L5 19z" fill="#111" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg></span></div>';
  }

  /* ---------- the panel: grows out of the card that was tapped ---------- */
  function open(addon, fromEl, opts) {
    opts = opts || {};
    var kind = KIND[addon.id] || "mac";
    var list = scenes(addon.id, opts.biz);
    var shade = HL.el("div", "dm-shade");
    var panel = HL.el("div", "dm-panel v2 " + kind);
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-label", addon.name + " demo");
    var x = HL.el("button", "dm-x"); x.type = "button"; x.setAttribute("aria-label", "Close");
    x.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    panel.appendChild(x);
    var stage = HL.el("div", "dm-stage2");
    stage.innerHTML = deviceHTML(kind);
    var side = HL.el("div", "dm-side");
    var head = HL.el("div", "dm-top");
    if (opts.icon) { var ic = HL.el("span", "dm-ic"); ic.innerHTML = opts.icon; ic.style.color = opts.color || ""; head.appendChild(ic); }
    head.appendChild(HL.el("h3", null, addon.name));
    side.appendChild(head);
    side.appendChild(HL.el("p", "dm-blurb", addon.blurb));
    var cap = HL.el("p", "dm-cap2");
    side.appendChild(cap);
    var dots = HL.el("div", "dm-dots");
    list.forEach(function () { dots.appendChild(HL.el("i")); });
    side.appendChild(dots);
    var add = HL.el("button", "dm-add");
    add.type = "button";
    function paintAdd() { var on = opts.isOn && opts.isOn(); add.textContent = on ? "Added ✓" : "Add · A$" + addon.priceAUD; add.classList.toggle("on", !!on); }
    paintAdd();
    add.addEventListener("click", function () { if (opts.toggle) opts.toggle(); paintAdd(); if (opts.isOn && opts.isOn()) setTimeout(close, 450); });
    side.appendChild(add);
    side.appendChild(HL.el("small", "dm-note", "Demo animation. Your version is built for your business."));
    panel.appendChild(stage);
    panel.appendChild(side);
    document.body.appendChild(shade);
    document.body.appendChild(panel);
    document.documentElement.classList.add("dm-lock");

    var stop = function () {};
    var closing = false;
    var from = fromEl && fromEl.getBoundingClientRect();
    function grow(reverse) {
      var to = panel.getBoundingClientRect();
      if (!from || reduce) return panel.animate([{ opacity: reverse ? 1 : 0 }, { opacity: reverse ? 0 : 1 }], { duration: 220, fill: "forwards" });
      var k = [
        { transform: "translate(" + (from.left - to.left) + "px," + (from.top - to.top) + "px) scale(" + (from.width / to.width) + "," + (from.height / to.height) + ")", borderRadius: "16px", opacity: 0.5 },
        { transform: "none", borderRadius: "32px", opacity: 1 },
      ];
      if (reverse) k.reverse();
      [].forEach.call(panel.children, function (c) { c.animate([{ opacity: reverse ? 1 : 0 }, { opacity: reverse ? 0 : 1 }], { duration: reverse ? 140 : 300, delay: reverse ? 0 : 260, fill: "both" }); });
      return panel.animate(k, { duration: reverse ? 380 : 580, easing: reverse ? "cubic-bezier(.4,0,.2,1)" : EASE, fill: "forwards" });
    }
    panel.style.transformOrigin = "0 0";
    // once open, drop the animation so text is drawn sharp at full size
    var g0 = grow(false);
    if (g0 && g0.finished) g0.finished.then(function () { if (!closing) { g0.cancel(); panel.classList.add("settled"); } }, function () {});
    shade.classList.add("in");
    setTimeout(function () { if (!closing) stop = player(stage, kind, list, cap, dots); }, reduce ? 0 : 660);

    function close() {
      if (closing) return; closing = true;
      stop();
      shade.classList.remove("in");
      var a = grow(true);
      var done = function () { shade.remove(); panel.remove(); document.documentElement.classList.remove("dm-lock"); document.removeEventListener("keydown", onKey); if (opts.onClose) opts.onClose(); };
      if (a && a.finished) a.finished.then(done, done); else setTimeout(done, 420);
    }
    function onKey(e) { if (e.key === "Escape") close(); }
    document.addEventListener("keydown", onKey);
    shade.addEventListener("click", close);
    x.addEventListener("click", close);
    setTimeout(function () { x.focus(); }, 60);
  }

  HL.siteDemo = { open: open, _scenes: scenes, _kind: KIND };
})();
