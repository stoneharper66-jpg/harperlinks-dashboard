/* Add-on demos for the Website order (Dec 13, v3).

   Each add-on plays a short looping "screen recording" on a device the
   customer picks at the top of the panel: iPhone, iPad or MacBook. Every
   scene is one piece of HTML that lays itself out for the screen it's on
   (container queries in social-stats.css), so all ten demos work on all
   three devices. Screens are drawn at real device size and scaled to fit.

   Between scenes, anything tagged data-k keeps its identity and morphs
   (position, size, corners, colour) into its next shape; the rest
   cross-fades. The cursor (Mac) or touch (iPhone/iPad) is moved frame by
   frame along a curve from exactly where it is, so it never jumps.

   Coded mock-ups for now; real recordings can replace them later
   (HARPERLINKS-CHECKLIST.md). HL.siteDemo.open(addon, fromEl, opts). */
(function () {
  if (!window.HL) return;
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var EASE = "cubic-bezier(.32,.72,0,1)"; // Apple's sheet curve
  // screen size, plus the outer size with bezel/base so it fits the stage
  var DEV = {
    phone: { w: 390, h: 844, ow: 420, oh: 874, label: "iPhone" },
    ipad: { w: 1180, h: 820, ow: 1222, oh: 862, label: "iPad" },
    mac: { w: 1000, h: 640, ow: 1230, oh: 720, label: "MacBook" },
  };
  // which device each demo opens on, until the customer picks one
  var KIND = { booking: "phone", shop: "phone", gbp: "phone", gallery: "phone", reviews: "phone",
    copy: "mac", seo: "mac", logo: "mac", blog: "mac", domain: "mac" };
  var picked = null; // the customer's choice sticks for the rest of the visit
  function esc(s) { return HL.esc(s); }
  function slug(b) { return (b || "yourbusiness").toLowerCase().replace(/[^a-z0-9]+/g, "") || "yourbusiness"; }

  /* ---------- the scenes ---------- */
  function scenes(id, biz, dev) {
    var B = esc(biz || "Your Business");
    var D = slug(biz) + ".com.au";
    var wide = dev !== "phone";
    // browser chrome: Safari's address bar on iPhone, tabs + address bar on iPad/Mac
    function C(url, title, focus) {
      var addr = '<span data-k="url" class="v-addr' + (focus ? " focus" : "") + '">' + (focus ? "" : url) + "</span>";
      if (!wide) return '<div class="v-bar">' + addr + "</div>";
      return '<div class="v-tabs"><span class="v-tab on"><i class="v-fav"></i>' + (title || B) + '</span></div><div class="v-url"><span class="v-nav">‹ ›</span>' + addr + "</div>";
    }
    function W(inner, full) { return '<div class="v-site' + (full ? " full" : "") + '">' + inner + "</div>"; }
    var lines = function (n, w) { var s = ""; for (var i = 0; i < n; i++) s += '<span class="v-ln" style="width:' + (w ? w[i % w.length] : 90) + '%"></span>'; return s; };
    var nav = function (logo) {
      return '<div class="v-nav2"><b>' + (logo || "") + B + '</b><span class="v-links"><span>Services</span><span>About</span><span>Contact</span></span><em>Book now</em><span class="v-burger"><i></i><i></i></span></div>';
    };
    var hero = '<div class="v-hero"><div class="v-photo p1"></div><div><h2>Quality you can count on.</h2><p>Friendly, local and on time. Book in seconds.</p></div></div>';
    var notif = function (app, title, body) { return '<div class="v-notif"><i class="v-app ' + app + '"></i><div><b>' + title + "</b><span>" + body + "</span></div><small>now</small></div>"; };
    var grid9 = function () { return '<div class="v-gal">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return '<div data-k="g' + n + '" class="v-photo p' + (n % 4 + 1) + '"></div>'; }).join("") + "</div>"; };
    var mhero = function (h, p) { return '<div class="v-mhero"><div>' + h + p + '</div><div class="v-photo p1 big"></div></div>'; };
    var map = function (inner, dim) { return '<div class="v-map' + (dim ? " dim" : "") + '"><i class="r1"></i><i class="r2"></i><i class="r3"></i>' + inner + "</div>"; };

    var S = {
      booking: [
        { cap: "A customer opens your site", tap: "[data-k=cta]",
          html: C(D) + W(nav() + hero + '<div data-k="cta" class="v-cta">Book a time</div>') },
        { cap: "They pick a day", tap: ".v-date.t",
          html: C(D) + W(nav() + '<div data-k="cta" class="v-sheet"><h3>Choose a day</h3><small>December 2026</small><div class="v-dates">' +
            [["Mon", 14], ["Tue", 15], ["Wed", 16], ["Thu", 17], ["Fri", 18]].map(function (x) { return '<span class="v-date' + (x[1] === 16 ? " t" : "") + '"><small>' + x[0] + "</small><b>" + x[1] + "</b></span>"; }).join("") + "</div></div>") },
        { cap: "Then a time that's actually free", tap: ".v-slot.t",
          html: C(D) + W(nav() + '<div data-k="cta" class="v-sheet"><h3>Wednesday 16</h3><small>Times that suit you</small><div class="v-slots">' +
            ["8:00 am", "9:30 am", "10:30 am", "1:00 pm", "2:30 pm", "4:00 pm"].map(function (t, i) { return '<span class="v-slot' + (i === 2 ? " t" : "") + (i === 1 || i === 4 ? " off" : "") + '">' + t + "</span>"; }).join("") + "</div></div>") },
        { cap: "Pop in their name", type: { sel: ".v-field span", text: "Sam Taylor" }, tap: ".v-confirm",
          html: C(D) + W(nav() + '<div data-k="cta" class="v-sheet"><h3>Wed 16 Dec · 10:30 am</h3><small>Almost done</small><div class="v-field"><label>Your name</label><span></span></div><div class="v-confirm">Confirm booking</div></div>') },
        { cap: "Booked. It lands straight in your calendar", hold: 2600,
          html: notif("cal", "New booking", "Sam Taylor · Wed 16 Dec, 10:30 am") + C(D) + W(nav() + '<div data-k="cta" class="v-done"><i>✓</i><b>You\'re booked in</b><span>Wed 16 Dec · 10:30 am</span></div>') },
      ],
      shop: [
        { cap: "Your products in a clean shop", tap: "[data-k=p2]",
          html: C(D + "/shop") + W(nav() + '<h3 class="v-h3">Shop</h3><div class="v-shop">' + [["T-shirt", "A$40", "p1"], ["Service pack", "A$120", "p3"], ["Cap", "A$30", "p4"], ["Gift voucher", "A$50", "p2"]].map(function (x, i) {
            return '<div data-k="p' + (i + 1) + '" class="v-prod"><div class="v-photo ' + x[2] + '"></div><b>' + x[0] + "</b><span>" + x[1] + "</span></div>"; }).join("") + "</div>") },
        { cap: "They open one and add it to the cart", tap: "[data-k=buy]",
          html: C(D + "/shop/service-pack") + W(nav() + '<div class="v-pdpw"><div data-k="p2" class="v-pdp"><div class="v-photo p3"></div></div><div class="v-pinfo"><h3>Service pack</h3><b>A$120</b><p>Everything you need in one go. Ships in 2 days.</p><div data-k="buy" class="v-cta">Add to cart</div></div></div>') },
        { cap: "Checkout with Apple Pay or card", tap: "[data-k=buy]",
          html: C(D + "/cart") + W(nav() + '<div class="v-sheet"><h3>Your cart</h3><div class="v-row"><div data-k="p2" class="v-photo p3 sm"></div><span>Service pack</span><b>A$120</b></div><div class="v-row tot"><span>Total</span><b>A$120</b></div><div data-k="buy" class="v-apay"> Pay</div></div>') },
        { cap: "Paid, and the order comes to you", hold: 2600,
          html: notif("shop", "New order #1042", "Service pack · A$120 paid") + C(D + "/cart") + W(nav() + '<div data-k="buy" class="v-done"><i>✓</i><b>Order confirmed</b><span>We\'ve emailed your receipt</span></div>') },
      ],
      gbp: [
        { cap: "Someone looks you up in Google Maps", tap: "[data-k=pin]",
          html: (wide ? C("google.com/maps", "Google Maps") : "") + W(map('<span class="v-mapsearch">' + B + '</span><span data-k="pin" class="v-pin"></span>'), !wide) },
        { cap: "Your profile is set up, open hours, photos and all", tap: "[data-k=web]",
          html: (wide ? C("google.com/maps", "Google Maps") : "") + W(map("", true) + '<div data-k="pin" class="v-msheet"><span class="v-grab"></span><h3>' + B + '</h3><small>Open · Closes 5 pm</small><div class="v-mphotos"><div class="v-photo p1"></div><div class="v-photo p2"></div><div class="v-photo p3"></div></div><div class="v-mbtns"><span>Call</span><span>Directions</span><span data-k="web">Website</span></div></div>', !wide) },
        { cap: "One tap and they're on your website", hold: 2400,
          html: C(D) + W(nav() + hero + '<div data-k="web" class="v-cta">Book a time</div>') },
      ],
      gallery: [
        { cap: "Your best work in a clean grid", tap: "[data-k=g5]",
          html: C(D + "/our-work") + W(nav() + '<h3 class="v-h3">Our work</h3>' + grid9()) },
        { cap: "Tap a photo to see it full screen", tap: "[data-k=g5]", hold: 2000,
          html: C(D + "/our-work") + W('<div class="v-lb"><div data-k="g5" class="v-photo p2 full"></div><small>5 of 9</small></div>') },
        { cap: "And back to the rest", hold: 2000,
          html: C(D + "/our-work") + W(nav() + '<h3 class="v-h3">Our work</h3>' + grid9()) },
      ],
      reviews: [
        { cap: "Your Google reviews…", hold: 2200,
          html: C("google.com/maps", "Google Maps") + W('<div class="v-greviews"><h3>Google reviews</h3>' + [1, 2, 3].map(function (n) { return '<div data-k="r' + n + '" class="v-rev"><b>★★★★★</b>' + lines(2, [95, 70]) + "<small>Example review</small></div>"; }).join("") + "</div>") },
        { cap: "…shown on your site, always up to date", hold: 2800,
          html: C(D) + W(nav() + '<h3 class="v-h3 c">What customers say</h3><div class="v-wall">' + [1, 2, 3].map(function (n) { return '<div data-k="r' + n + '" class="v-rev card"><b>★★★★★</b>' + lines(2, [90, 60]) + "<small>Example review</small></div>"; }).join("") + "</div>") },
      ],
      copy: [
        { cap: "You tell us about your business once", hold: 1800,
          html: C(D) + W(nav() + mhero('<span data-k="h" class="v-sk h"></span>', '<span data-k="p" class="v-sk"></span><span class="v-sk s"></span>')) },
        { cap: "We write the headline in your voice", type: { sel: "[data-k=h]", text: "Car trouble? We come to you." },
          html: C(D) + W(nav() + mhero('<h1 data-k="h" class="v-h1"></h1>', '<span data-k="p" class="v-sk"></span><span class="v-sk s"></span>')) },
        { cap: "Then every section, on every page", scroll: 260, hold: 2600,
          html: C(D) + W(nav() + mhero('<h1 data-k="h" class="v-h1">Car trouble? We come to you.</h1>', '<p data-k="p" class="v-lead">Servicing, brakes and batteries at your home or work. No tow truck, no waiting room.</p><em class="v-btn">Book a time</em>') +
            '<div class="v-cols"><div><b>Servicing</b><p>Logbook services that keep your warranty.</p></div><div><b>Brakes</b><p>Pads, rotors and fluid, done on the spot.</p></div><div><b>Batteries</b><p>Tested and replaced in under an hour.</p></div></div>') },
      ],
      seo: [
        { cap: "Someone searches for what you do", type: { sel: ".v-gbox span", text: "mobile mechanic near me" }, tap: ".v-gbtn",
          html: C("google.com", "Google") + W('<div class="v-google"><div class="v-glogo">Google</div><div class="v-gbox"><span></span></div><div class="v-gbtn">Google Search</div></div>') },
        { cap: "Your site shows with a proper title and description", tap: "[data-k=res]",
          html: C("google.com/search", "Google") + W('<div class="v-serp"><div class="v-gbox sm"><span>mobile mechanic near me</span></div><div data-k="res" class="v-result"><small>' + D + "</small><b>" + B + ' · We come to you</b><p>Servicing, brakes and batteries at your home or work. Book online in seconds.</p></div><div class="v-result mut">' + lines(3, [40, 70, 90]) + "</div></div>") },
        { cap: "Every page set up for Google", hold: 2800,
          html: C(D) + W(nav() + '<div class="v-checks"><h2>Google-ready</h2>' + ["Page titles", "Descriptions", "Sitemap", "Fast on phones", "Business details"].map(function (t) { return '<span><i>✓</i>' + t + "</span>"; }).join("") + "</div>") },
      ],
      logo: [
        { cap: "We sketch a few directions", tap: "[data-k=l2]",
          html: C("figma.com", "Logo") + W('<div class="v-canvas"><span data-k="l1" class="v-logo a"></span><span data-k="l2" class="v-logo b"></span><span data-k="l3" class="v-logo c"></span></div>') },
        { cap: "You pick the one you like", hold: 2200,
          html: C("figma.com", "Logo") + W('<div class="v-canvas one"><span data-k="l2" class="v-logo b big"></span><div class="v-sw"><i style="background:#0A84FF"></i><i style="background:#1d1d1f"></i><i style="background:#FF9F0A"></i></div></div>') },
        { cap: "And it goes everywhere: your site, socials and invoices", hold: 2600,
          html: C(D) + W(nav('<span data-k="l2" class="v-logo b xs"></span>') + mhero('<h1 class="v-h1">' + B + "</h1>", lines(2, [80, 60]))) },
      ],
      blog: [
        { cap: "Your AI team writes a post for you", tap: ".v-pub",
          html: C("app.harperlinks.com", "HarperLinks") + W('<div class="v-app-hl"><div data-k="post" class="v-draft"><small>Draft ready</small><h3>5 signs your brakes need checking</h3>' + lines(3, [95, 90, 60]) + '<span class="v-pub">Publish</span></div></div>') },
        { cap: "It goes live on your blog", tap: "[data-k=post]",
          html: C(D + "/blog") + W(nav() + '<h2 class="v-h2">Blog</h2><div class="v-blog"><div data-k="post" class="v-bcard"><div class="v-photo p3"></div><b>5 signs your brakes need checking</b><small>Today</small></div><div class="v-bcard mut"><div class="v-photo p1"></div>' + lines(2, [80, 50]) + '</div><div class="v-bcard mut"><div class="v-photo p4"></div>' + lines(2, [70, 40]) + "</div></div>") },
        { cap: "Fresh posts help Google find you", scroll: 160, hold: 2600,
          html: C(D + "/blog/brakes") + W(nav() + '<div data-k="post" class="v-article"><div class="v-photo p3 wide"></div><h1 class="v-h1 sm">5 signs your brakes need checking</h1>' + lines(6, [95, 90, 85, 92, 70, 50]) + "</div>") },
      ],
      domain: [
        { cap: "Your site starts on a temporary address", tap: "[data-k=url]",
          html: C("your-site.netlify.app") + W(nav() + mhero('<h1 class="v-h1">' + B + "</h1>", lines(2, [80, 60]))) },
        { cap: "We connect your own web address", type: { sel: "[data-k=url]", text: "🔒 " + D },
          html: C("", B, true) + W('<div class="v-blank"></div>') },
        { cap: "Secure, and all yours", hold: 2800,
          html: C("🔒 " + D) + W(nav() + mhero('<h1 class="v-h1">' + B + "</h1>", lines(2, [80, 60]))) },
      ],
    };
    return S[id] || S.copy;
  }

  /* ---------- the device ---------- */
  var SIG = '<span><i class="sig"></i><i class="wifi"></i><i class="bat"></i></span>';
  var ARROW = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M5 3l14 9.2-6.3 1.2 3.7 7.1-2.6 1.4-3.7-7.1L5 19z" fill="#111" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  function deviceHTML(dev) {
    if (dev === "phone") return '<div class="v-frame v-phone"><div class="v-clip"><div class="v-island"></div><div class="v-status"><b>9:41</b>' + SIG + '</div><div class="v-screen"></div><div class="v-home"></div></div><span class="v-cur touch"></span></div>';
    if (dev === "ipad") return '<div class="v-frame v-ipad"><div class="v-clip"><div class="v-status"><b>9:41  Sat 12 Dec</b>' + SIG + '</div><div class="v-screen"></div><div class="v-home"></div></div><span class="v-cur touch"></span></div>';
    return '<div class="v-frame v-mac"><div class="v-clip"><div class="v-traffic"><i></i><i></i><i></i></div><div class="v-screen"></div></div><span class="v-cur arrow">' + ARROW + "</span></div>";
  }
  // centre and scale the device in the stage, below the device switcher
  function fitFrame(stage, frame, dev) {
    var d = DEV[dev], top = 64;
    var aw = stage.clientWidth - 40, ah = stage.clientHeight - top - 24;
    var s = Math.max(0.1, Math.min(aw / d.ow, ah / d.oh));
    frame.style.top = (top + ah / 2 - (dev === "mac" ? (d.oh - d.h) * s * 0.3 : 0)) + "px";
    frame.style.transform = "translate(-50%,-50%) scale(" + s + ")";
    frame.classList.add("fit");
    return s;
  }

  /* ---------- the player ---------- */
  function player(stage, frame, dev, list, capEl, dotsEl, firstDelay) {
    var screen = frame.querySelector(".v-screen");
    var cur = frame.querySelector(".v-cur");
    var timers = [], alive = true, i = 0, raf = 0;
    var d = DEV[dev];
    var pos = { x: d.w * 0.62, y: d.h * 0.78 };
    var scale = fitFrame(stage, frame, dev);
    function refit() { scale = fitFrame(stage, frame, dev); }
    window.addEventListener("resize", refit);
    function setCur(p) { cur.style.transform = "translate(" + p.x + "px," + p.y + "px)"; }
    setCur(pos);
    function later(fn, ms) { timers.push(setTimeout(function () { if (alive) fn(); }, ms)); }
    function wait(ms) { return new Promise(function (r) { later(r, ms); }); }
    // positions in the device's own (unscaled) pixels, measured from the frame
    function local(r) {
      var s = frame.getBoundingClientRect();
      return { x: (r.left - s.left) / scale, y: (r.top - s.top) / scale, w: r.width / scale, h: r.height / scale };
    }
    function layer() { return screen.lastElementChild || screen; }
    function snapshot() {
      var o = {};
      layer().querySelectorAll("[data-k]").forEach(function (e) {
        var cs = getComputedStyle(e);
        o[e.dataset.k] = { r: local(e.getBoundingClientRect()), br: cs.borderRadius, bg: cs.backgroundColor };
      });
      return o;
    }
    // fade in what's new, but leave anything that holds a morphing piece alone
    function fadeIn(el, k) {
      var n = 0;
      [].forEach.call(el.children, function (c) {
        if (c.hasAttribute("data-k") || c.matches(".v-tabs,.v-url,.v-bar,.v-nav2")) return;
        if (c.querySelector("[data-k]")) { n += fadeIn(c, k + n); return; }
        if (c.classList.contains("v-notif")) {
          c.animate([{ transform: "translateY(-120%)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 650, delay: 350, easing: EASE, fill: "backwards" });
          return;
        }
        c.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 420, delay: 40 + (k + n) * 30, easing: EASE, fill: "backwards" });
        n++;
      });
      return n;
    }
    function show(s, idx, first) {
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
        capEl.textContent = s.cap;
        if (!reduce) capEl.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 420, easing: EASE });
      }
      if (dotsEl) [].forEach.call(dotsEl.children, function (dot, k) { dot.classList.toggle("on", k === idx); });
      if (reduce || first) return;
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
      fadeIn(next, 0);
    }
    // the hand moves frame by frame from exactly where it is, in an eased arc
    function ease(u) { return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; }
    function glide(sel) {
      var t = sel && layer().querySelector(sel);
      if (!t) return Promise.resolve(null);
      var r = local(t.getBoundingClientRect());
      var to = { x: r.x + r.w * (dev === "mac" ? 0.45 : 0.5), y: r.y + r.h * 0.55 };
      var from = { x: pos.x, y: pos.y };
      var dist = Math.hypot(to.x - from.x, to.y - from.y);
      var bend = Math.min(0.18, 40 / Math.max(dist, 1));
      var mid = { x: (from.x + to.x) / 2 + (to.y - from.y) * bend, y: (from.y + to.y) / 2 - (to.x - from.x) * bend };
      var dur = reduce ? 0 : Math.min(950, 380 + dist * 0.6);
      cur.classList.add("on");
      cancelAnimationFrame(raf);
      return new Promise(function (res) {
        var t0 = performance.now();
        (function step(now) {
          if (!alive) return;
          var u = dur ? Math.min(1, (now - t0) / dur) : 1, e = ease(u), a = (1 - e) * (1 - e), b = 2 * (1 - e) * e, c = e * e;
          pos = { x: a * from.x + b * mid.x + c * to.x, y: a * from.y + b * mid.y + c * to.y };
          setCur(pos);
          if (u < 1) raf = requestAnimationFrame(step);
          else later(function () { res(t); }, 60);
        })(t0);
      });
    }
    function press(t) {
      cur.classList.add("down");
      later(function () { cur.classList.remove("down"); }, 200);
      if (t && !reduce) t.animate([{ transform: "scale(1)", filter: "brightness(1)" }, { transform: "scale(.96)", filter: "brightness(.9)", offset: .35 }, { transform: "scale(1.01)", filter: "brightness(1)", offset: .75 }, { transform: "scale(1)", filter: "brightness(1)" }], { duration: 380, easing: "ease-out" });
    }
    function typeInto(sel, text) {
      var t = layer().querySelector(sel);
      if (!t) return Promise.resolve();
      t.classList.add("typing");
      var chars = Array.from(text), n = 0;
      return new Promise(function (res) {
        (function tick() {
          if (!alive) return;
          n++;
          t.textContent = chars.slice(0, n).join("");
          if (n < chars.length) later(tick, 45 + Math.random() * 55);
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

    function run(first) {
      if (!alive) return;
      var idx = i % list.length, s = list[idx];
      show(s, idx, first);
      var p = wait(first ? firstDelay : 700);
      if (s.type) p = p.then(function () { return glide(s.type.sel); }).then(function (t) { if (t) press(null); return wait(220); }).then(function () { return typeInto(s.type.sel, s.type.text); });
      if (s.scroll) p = p.then(function () { cur.classList.remove("on"); scrollBy(s.scroll); return wait(1500); });
      if (s.tap) p = p.then(function () { return glide(s.tap); }).then(function (t) { return wait(120).then(function () { press(t); return wait(420); }); });
      else p = p.then(function () { cur.classList.remove("on"); return wait(s.hold || 2200); });
      p.then(function () {
        i++;
        if (i % list.length === 0 && !reduce) {
          // loop: a soft fade like a recording restarting
          cur.classList.remove("on");
          var fo = screen.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, fill: "forwards" });
          later(function () { screen.innerHTML = ""; fo.cancel(); run(true); }, 420);
        } else run(false);
      });
    }
    run(true);
    return function stop() { alive = false; timers.forEach(clearTimeout); cancelAnimationFrame(raf); window.removeEventListener("resize", refit); };
  }

  /* ---------- the panel: grows out of the card that was tapped ---------- */
  var ICONS = {
    phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="7" y="2.5" width="10" height="19" rx="2.6"/><path d="M11 18.5h2"/></svg>',
    ipad: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="2.5" y="5" width="19" height="14" rx="2.4"/><path d="M18.5 12h0"/></svg>',
    mac: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="4" y="5" width="16" height="11" rx="1.6"/><path d="M2 19h20"/></svg>',
  };
  function open(addon, fromEl, opts) {
    opts = opts || {};
    var dev = picked || (window.innerWidth < 700 ? "phone" : KIND[addon.id] || "mac");
    var shade = HL.el("div", "dm-shade");
    var panel = HL.el("div", "dm-panel v2");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-label", addon.name + " demo");
    var x = HL.el("button", "dm-x"); x.type = "button"; x.setAttribute("aria-label", "Close");
    x.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    panel.appendChild(x);
    var stage = HL.el("div", "dm-stage2");

    // device switcher at the top of the box
    var seg = HL.el("div", "dm-seg");
    seg.setAttribute("role", "tablist");
    var ind = HL.el("i", "dm-seg-i");
    seg.appendChild(ind);
    var segBtns = {};
    ["phone", "ipad", "mac"].forEach(function (k) {
      var b = HL.el("button");
      b.type = "button";
      b.setAttribute("role", "tab");
      b.innerHTML = ICONS[k] + "<span>" + DEV[k].label + "</span>";
      b.addEventListener("click", function () { if (k !== dev) { picked = k; mount(k, true); } });
      segBtns[k] = b;
      seg.appendChild(b);
    });
    function paintSeg(animate) {
      Object.keys(segBtns).forEach(function (k) { segBtns[k].classList.toggle("on", k === dev); segBtns[k].setAttribute("aria-selected", k === dev ? "true" : "false"); });
      var b = segBtns[dev];
      if (!animate) ind.style.transition = "none";
      ind.style.width = b.offsetWidth + "px";
      ind.style.transform = "translateX(" + b.offsetLeft + "px)";
      if (!animate) { void ind.offsetWidth; ind.style.transition = ""; }
    }
    stage.appendChild(seg);

    var side = HL.el("div", "dm-side");
    var head = HL.el("div", "dm-top");
    if (opts.icon) { var ic = HL.el("span", "dm-ic"); ic.innerHTML = opts.icon; ic.style.color = opts.color || ""; head.appendChild(ic); }
    head.appendChild(HL.el("h3", null, addon.name));
    side.appendChild(head);
    side.appendChild(HL.el("p", "dm-blurb", addon.blurb));
    var cap = HL.el("p", "dm-cap2");
    side.appendChild(cap);
    var dots = HL.el("div", "dm-dots");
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
    // swap in a device: the old one sinks away, the new one rises in, already sized
    function mount(k, animate) {
      stop();
      dev = k;
      paintSeg(animate);
      var list = scenes(addon.id, opts.biz, k);
      dots.innerHTML = "";
      list.forEach(function () { dots.appendChild(HL.el("i")); });
      var old = stage.querySelector(".v-frame");
      var holder = document.createElement("div");
      holder.innerHTML = deviceHTML(k);
      var frame = holder.firstChild;
      stage.appendChild(frame);
      stop = player(stage, frame, k, list, cap, dots, animate ? 700 : 1000);
      if (old) {
        if (reduce) old.remove();
        else old.animate([{ opacity: 1, translate: "0 0" }, { opacity: 0, translate: "0 24px" }], { duration: 220, easing: "ease-in", fill: "forwards" }).finished.then(function () { old.remove(); }, function () { old.remove(); });
      }
      if (animate && !reduce) frame.animate([{ opacity: 0, translate: "0 28px" }, { opacity: 1, translate: "0 0" }], { duration: 520, delay: 120, easing: EASE, fill: "backwards" });
    }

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
    // the device is placed and its first screen drawn before anything moves
    mount(dev, false);
    // once open, drop the animation so text is drawn sharp at full size
    var g0 = grow(false);
    if (g0 && g0.finished) g0.finished.then(function () { if (!closing) { g0.cancel(); panel.classList.add("settled"); paintSeg(false); } }, function () {});
    shade.classList.add("in");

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

  HL.siteDemo = { open: open, _scenes: scenes, _kind: KIND, _dev: DEV };
})();
