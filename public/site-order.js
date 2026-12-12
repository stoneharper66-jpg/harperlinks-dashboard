/* Website page: "HarperLinks builds your website" (Dec 12), and HQ's
   "Website orders". Replaces the old in-dashboard AI site builder.

   Customer: five steps (business, pages & look, add-ons, chat bot, pay), with
   a running price from /api/site-offer. Paying sends the order to HQ. After
   that the page tracks it (paid, building, live) and, once delivered, shows
   their live site.

   HQ: every order with a Copy build prompt button (the prompt never reaches
   the customer), status, repo link and live link, and Mark delivered. */
(function () {
  if (!window.HL) return;
  var el = HL.el;
  var REDUCE = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  // One draft per account, so a shared computer never shows one business another one's answers.
  var DRAFT_BASE = "hl-site-order";
  function draftKey() { return DRAFT_BASE + ":" + ((HL.user && (HL.user.accountId || HL.user.id)) || "anon"); }
  try { localStorage.removeItem(DRAFT_BASE); } catch (e) {}
  var VIBES = ["Clean & modern", "Bold & bright", "Warm & friendly", "Luxury", "Classic & trusted", "Fun & playful"];
  var STEPS = ["Your business", "Pages & look", "Add-ons", "Chat bot", "Pay"];

  function money(n) { return "A$" + Number(n || 0).toLocaleString("en-AU", { maximumFractionDigits: 0 }); }
  function loadDraft() { try { return JSON.parse(localStorage.getItem(draftKey()) || "null"); } catch (e) { return null; } }
  var draftTimer = null;
  function saveDraft(d) {
    try { localStorage.setItem(draftKey(), JSON.stringify(d)); } catch (e) {}
    // and on the account, so a refresh, another device or a trip to Stripe keeps it
    clearTimeout(draftTimer);
    draftTimer = setTimeout(function () { HL.post("/api/site-draft", d, "PUT").catch(function () {}); }, 500);
  }
  // The page scrolls inside the content area, not the window.
  function scroller(n) {
    for (var p = n && n.parentElement; p; p = p.parentElement) {
      var o = getComputedStyle(p).overflowY;
      if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) return p;
    }
    return document.scrollingElement || document.documentElement;
  }
  function sec(title, note) {
    var h = el("div", "h3-sec so-sec");
    h.appendChild(el("h2", null, title));
    if (note) h.appendChild(el("span", null, note));
    return h;
  }
  function field(label, input, hint) {
    var f = el("label", "so-f");
    f.appendChild(el("span", "so-l", label));
    f.appendChild(input);
    if (hint) f.appendChild(el("small", null, hint));
    return f;
  }
  function inp(val, ph, onChange, multi) {
    var i = el(multi ? "textarea" : "input", "so-in");
    if (!multi) i.type = "text";
    i.value = val || ""; i.placeholder = ph || "";
    i.addEventListener("input", function () {
      onChange(i.value);
      var f = i.closest(".so-f.err");
      if (f) { f.classList.remove("err"); var b = i.closest(".so-body"); if (b && !b.querySelector(".so-f.err")) { var m = b.querySelector(".so-err"); if (m) m.remove(); } }
    });
    // Enter moves on (a new line in the bigger boxes)
    if (!multi) i.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); var n = document.querySelector(".so-next"); if (n) n.click(); } });
    return i;
  }
  function backBtn(fn) {
    var b = el("button", "cr-back");
    b.type = "button";
    b.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>';
    b.appendChild(document.createTextNode("Back"));
    b.addEventListener("click", fn);
    return b;
  }

  /* ---------- customer page ---------- */
  // Add-on glyphs: plain coloured line icons, never on a tile.
  var ICON = {
    booking: ["#0A84FF", '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4M9 14.5l2 2 4-4"/>'],
    shop: ["#FF9F0A", '<path d="M5 8h14l-1.2 11a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>'],
    copy: ["#AF52DE", '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'],
    seo: ["#34C759", '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L20 20"/>'],
    gbp: ["#FF3B30", '<path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'],
    logo: ["#FF2D55", '<path d="M12 3l2.6 5.8L21 9.6l-4.7 4.3 1.3 6.3L12 17l-5.6 3.2 1.3-6.3L3 9.6l6.4-.8z"/>'],
    blog: ["#5856D6", '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9h8M8 12.5h8M8 16h5"/>'],
    gallery: ["#30B0C7", '<rect x="3.5" y="5" width="17" height="14" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 16l-5-5-8 8"/>'],
    reviews: ["#FFCC00", '<path d="M12 4l2.3 4.8 5.2.7-3.8 3.6.9 5.2L12 15.8 7.4 18.3l.9-5.2-3.8-3.6 5.2-.7z"/>'],
    domain: ["#64D2FF", '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.5 3.5 5.3 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.3-3.5-8.5s1-6 3.5-8.5z"/>'],
  };
  // A small picture for each page, so a new owner can see what it is.
  var PAGE_IC = {
    "Home": '<path d="M4 11l8-7 8 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>',
    "About": '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-3.8 3.6-5.5 7-5.5s6.2 1.7 7 5.5"/>',
    "Services": '<path d="M14.5 6.5a4 4 0 0 0-5.3 5.3L4 17l3 3 5.2-5.2a4 4 0 0 0 5.3-5.3L15 12l-3-3z"/>',
    "Contact": '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="M4 7l8 6 8-6"/>',
    "Gallery": '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 16l-5-5-8 8"/>',
    "Pricing": '<path d="M3.5 12.5V4.5h8l9 9-8 8z"/><circle cx="8" cy="9" r="1.4"/>',
    "FAQ": '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1.1.9-1.1 1.7"/><circle cx="12" cy="16.6" r=".6" fill="currentColor"/>',
    "Reviews": '<path d="M12 4l2.3 4.8 5.2.7-3.8 3.6.9 5.2L12 15.8 7.4 18.3l.9-5.2-3.8-3.6 5.2-.7z"/>',
    "Team": '<circle cx="9" cy="9" r="3"/><circle cx="17" cy="10" r="2.4"/><path d="M3.5 19c.6-3.2 2.8-4.8 5.5-4.8s4.9 1.6 5.5 4.8M15 14.6c2.6-.3 4.6 1.1 5.2 4.4"/>',
    "Book online": '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4M9 14.5l2 2 4-4"/>',
    "Shop": '<path d="M5 8h14l-1.2 11a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>',
    "Blog": '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  };
  var PAGE_COL = { "Home": "#0A84FF", "About": "#AF52DE", "Services": "#FF9F0A", "Contact": "#34C759", "Gallery": "#30B0C7", "Pricing": "#FF2D55",
    "FAQ": "#5856D6", "Reviews": "#FFB800", "Team": "#FF6B3D", "Book online": "#0A84FF", "Shop": "#FF9F0A", "Blog": "#AF52DE" };
  var PAGE_TIP = { "Home": "The front page", "About": "Your story", "Services": "What you offer", "Contact": "Phone, email, map",
    "Gallery": "Photos of your work", "Pricing": "Your prices", "FAQ": "Common questions", "Reviews": "What customers say",
    "Team": "The people", "Book online": "Customers book a time", "Shop": "Sell products", "Blog": "News and posts" };
  function icon(id) {
    var c = ICON[id] || ICON.copy;
    return '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + c[1] + "</svg>";
  }

  HL.pages.website = {
    title: "Website",
    render: function () {
      var root = el("div", "so so-c");
      // back from Stripe: confirm the payment with Stripe first, so the order
      // moves to "paid" (and into HQ) straight away, webhook or not
      var back = /paid=1/.test(location.hash) ? HL.post("/api/site-request/confirm", {}).catch(function () {}) : Promise.resolve();
      return back.then(function () { return Promise.all([HL.api("/api/site-offer"), HL.api("/api/site-request"), HL.api("/api/site-draft").catch(function () { return {}; }), HL.api("/api/profile").catch(function () { return {}; })]).then(function (x) {
        var offer = x[0], req = x[1] && x[1].request;
        if (req && req.status !== "awaiting_payment") { try { localStorage.removeItem(draftKey()); } catch (e) {} tracker(root, req); return root; }
        if (/paid=1/.test(location.hash)) HL.toast("Payment received. We're on it.");
        wizard(root, offer, req, x[2] && x[2].draft, x[3] || {});
        return root;
      }); });
    },
  };

  /* Order sent: where it's up to, or the live site once delivered. */
  function tracker(root, r) {
    var f = r.form || {}, b = f.business || {};
    var hero = el("div", "so-hero");
    if (r.status === "delivered") {
      hero.appendChild(el("p", "so-eyebrow", "Your website is live"));
      hero.appendChild(el("h1", null, b.name || "Your website"));
      var a = el("a", "so-live-a", (r.liveUrl || "").replace(/^https?:\/\//, "").replace(/\/$/, "") + " ↗");
      a.href = r.liveUrl; a.target = "_blank"; a.rel = "noopener";
      hero.appendChild(a);
      var row = el("div", "so-row c");
      var open = el("a", "cr-btn primary", "Open your website"); open.href = r.liveUrl; open.target = "_blank"; open.rel = "noopener";
      row.appendChild(open);
      var chats = el("a", "so-ghost", "See messages"); chats.href = "#/crm";
      row.appendChild(chats);
      hero.appendChild(row);
      root.appendChild(hero);
      root.appendChild(summary(r, "What we built"));
      return;
    }
    hero.appendChild(el("p", "so-eyebrow", "Order received"));
    hero.appendChild(el("h1", null, r.status === "building" ? "We're building your site" : "Thanks, we've got everything"));
    var left = r.dueAt ? daysLeft(r.dueAt) : null;
    hero.appendChild(el("p", "so-lead", (r.dueAt ? "It'll be live by " + liveBy(r.dueAt) + ". " : "") +
      (r.status === "building" ? "It'll show up right here when it's live. We'll email you too." : "Our team starts on it now and emails you when it's live.")));
    var bar = el("ol", "so-steps");
    [["Sent", true], [r.includedWithPlan && !(r.quote && r.quote.totalAUD) ? "Included" : "Paid", true], ["Building", r.status === "building"], ["Live", false]].forEach(function (s, i) {
      var li = el("li", s[1] ? "done" : (i === 2 ? "now" : ""));
      li.appendChild(el("i"));
      li.appendChild(el("span", null, s[0]));
      bar.appendChild(li);
    });
    hero.appendChild(bar);
    if (r.dueAt) hero.insertBefore(countdown(r), hero.querySelector(".so-lead"));
    root.appendChild(hero);
    root.appendChild(summary(r, "Your order"));
  }

  function liveBy(iso, days) {
    var t = iso ? Date.parse(iso) : Date.now() + (days || 7) * 864e5;
    return new Date(t).toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" });
  }
  function daysLeft(iso) { return Math.ceil((Date.parse(iso) - Date.now()) / 864e5); }

  /* The countdown: a ring that empties as the days pass, with the days left in
     the middle. It works the numbers out from the due date every minute, so
     it ticks 7 → 6 → 5 on its own without a reload. */
  function countdown(r, small) {
    var total = (r.deliveryDays || 7) * 864e5;
    var due = Date.parse(r.dueAt), start = due - total;
    var w = el("div", "so-cd" + (small ? " sm" : ""));
    var R = 52, C = 2 * Math.PI * R;
    w.innerHTML = '<svg viewBox="0 0 120 120" aria-hidden="true"><circle class="trk" cx="60" cy="60" r="' + R + '"/><circle class="arc" cx="60" cy="60" r="' + R + '" stroke-dasharray="' + C.toFixed(1) + '"/></svg>';
    var mid = el("div", "so-cd-mid"), num = el("b"), unit = el("span");
    mid.appendChild(num); mid.appendChild(unit); w.appendChild(mid);
    var dots = el("div", "so-cd-dots");
    for (var i = 0; i < (r.deliveryDays || 7); i++) dots.appendChild(el("i"));
    if (!small) w.appendChild(dots);
    function tick() {
      if (!w.isConnected && w._t) { clearInterval(w._t); return; }
      var left = due - Date.now(), frac = Math.max(0, Math.min(1, left / total));
      w.querySelector(".arc").style.strokeDashoffset = (C * (1 - frac)).toFixed(1);
      var d = Math.ceil(left / 864e5), h = Math.ceil(left / 36e5);
      if (left <= 0) { num.textContent = "0"; unit.textContent = small ? "overdue" : "any moment now"; w.classList.add("late"); }
      else if (h < 24) { num.textContent = String(h); unit.textContent = small ? "hrs" : h === 1 ? "hour left" : "hours left"; }
      else { num.textContent = String(d); unit.textContent = small ? (d === 1 ? "day" : "days") : d === 1 ? "day to go" : "days to go"; }
      w.classList.toggle("soon", left > 0 && d <= 2);
      var gone = Math.floor((Date.now() - start) / 864e5);
      [].forEach.call(dots.children, function (x, k) { x.className = k < gone ? "done" : k === gone ? "now" : ""; });
    }
    tick();
    w._t = setInterval(tick, 60000);
    return w;
  }

  function summary(r, title) {
    var f = r.form || {}, b = f.business || {};
    var box = el("section", "so-sum");
    box.appendChild(el("h3", null, title));
    [["Business", b.name], ["Pages", (f.pages || []).join(", ")], ["Look", [f.style && f.style.vibe, f.style && f.style.colours].filter(Boolean).join(" · ")],
      ["Chat bot", r.bot && r.bot.name], ["Your requests", f.requests]].forEach(function (x) {
      if (!x[1]) return;
      var d = el("div", "so-kv"); d.appendChild(el("span", null, x[0])); d.appendChild(el("p", null, x[1])); box.appendChild(d);
    });
    (r.quote && r.quote.lines || []).forEach(function (l) {
      var d = el("div", "so-line"); d.appendChild(el("span", null, l.name)); d.appendChild(el("b", null, r.includedWithPlan && !l.priceAUD ? "Included" : money(l.priceAUD))); box.appendChild(d);
    });
    var tot = el("div", "so-line tot"); tot.appendChild(el("span", null, r.includedWithPlan && !(r.quote && r.quote.totalAUD) ? "Total" : r.paidAt ? "Paid" : "Total")); tot.appendChild(el("b", null, r.quote && r.quote.totalAUD ? money(r.quote.totalAUD) : "Free")); box.appendChild(tot);
    return box;
  }

  /* The order flow: one centred column, one question per step, a floating
     bar with the running total and Continue. */
  var TITLES = [
    ["Tell us about your business", "Just the basics. We'll take care of the rest."],
    ["Pick your pages and style", ""],
    ["Add anything extra", "Tap any card to watch a quick demo."],
    ["Choose your chat bot", "It sits on every page, answers visitors and sends you the leads."],
    ["Check and pay", "One-off price. GST included."],
  ];
  function wizard(root, offer, unpaid, serverDraft, profile) {
    var DAYS = offer.deliveryDays || 7;
    var FREE = !!(offer.base && offer.base.includedWithPlan);
    if (!FREE && offer.base && offer.base.freeFrom) {
      TITLES[0][1] = "As a launch member your website is free from " + liveBy(offer.base.freeFrom) + ". Order now for A$" + offer.base.priceAUD + ", or wait until then.";
    } else TITLES[0][1] = FREE
      ? "Your website is included with your " + (offer.planName || "") + " plan. Design it here and we build it for you, free."
      : "Just the basics. We build it and launch it within " + DAYS + " days.";
    TITLES[4] = FREE
      ? ["Check and send", "Included with your " + (offer.planName || "") + " plan. We build it and launch it within " + DAYS + " days."]
      : ["Check and pay", "One-off price, GST included. We build it and launch it within " + DAYS + " days of payment."];
    var local = loadDraft();
    // newest of: this browser, the account, the last unpaid order
    var d = (local && serverDraft ? ((local.savedAt || 0) >= (serverDraft.savedAt || 0) ? local : serverDraft) : local || serverDraft) || (unpaid && unpaid.form) || {};
    if (unpaid && /paid=0/.test(location.hash) && d.step == null) d.step = 4;
    d.business = d.business || {}; d.style = d.style || {};
    d.pages = d.pages || ["Home", "About", "Services", "Contact"];
    d.addons = d.addons || [];
    // Always open on step 1 (answers are kept). Only a cancelled payment returns to Pay.
    var step = (unpaid && /paid=0/.test(location.hash)) ? 4 : 0;
    // fill the basics from their profile the first time
    var P = profile || {};
    if (!d.business.name && P.name) d.business.name = P.name;
    if (!d.business.phone && P.phone) d.business.phone = P.phone;
    if (!d.business.email && P.email) d.business.email = P.email;
    if (!d.business.what && (P.description || P.about)) d.business.what = String(P.description || P.about).slice(0, 1200);
    if (!d.business.location && (P.location || P.city)) d.business.location = P.location || P.city;
    if (!d.business.currentSite && P.website) d.business.currentSite = P.website;

    var prog = el("div", "so-prog");
    var segs = STEPS.map(function () { var s = el("i"); prog.appendChild(s); return s; });
    var kicker = el("p", "so-eyebrow");
    var h1 = el("h1");
    var lead = el("p", "so-lead");
    var body = el("div", "so-body");
    root.appendChild(prog);
    root.appendChild(kicker); root.appendChild(h1); root.appendChild(lead);
    root.appendChild(body);

    // Solid bar pinned to the bottom of the content area; the page keeps room for it.
    var dock = el("div", "so-dock v2");
    var dockIn = el("div", "so-dock-in");
    var back = el("button", "so-back"); back.type = "button";
    back.innerHTML = "<svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M15 5l-7 7 7 7\"/></svg><span>Back</span>";
    back.setAttribute("aria-label", "Back");
    var tot = el("div", "so-tot");
    var next = el("button", "so-next"); next.type = "button";
    dockIn.appendChild(back); dockIn.appendChild(tot); dockIn.appendChild(next);
    dock.appendChild(dockIn);
    // Lives on <body> (the page fades in with a transform, which would trap a
    // fixed bar). It only appears once this page is actually on screen, already
    // in place, and leaves the moment you head to another page.
    document.querySelectorAll("body > .so-dock").forEach(function (x) { x.remove(); });
    dock.classList.add("so-c", "inl");
    function onWebsite() { return /^#\/website(\?|$)/.test(location.hash || ""); }
    function placeDock() {
      if (!root.isConnected) return;
      // in the page flow now: nothing to position
    }
    var tries = 0;
    function showDock() {
      if (!onWebsite()) return;
      if (!root.isConnected) { if (++tries < 600) requestAnimationFrame(showDock); return; }
      tries = 0;
      document.querySelectorAll("body > .so-dock").forEach(function (x) { if (x !== dock) x.remove(); });
      placeDock();
      if (!dock.isConnected || dock.parentNode !== root) {
        root.appendChild(dock);
        if (!REDUCE) dock.animate([{ transform: "translateY(24px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 420, easing: "cubic-bezier(.32,.72,0,1)" });
      }
    }
    function onHash() {
      if (!onWebsite()) { dock.remove(); return; }
      // back on Website: this order is shown again if the page was kept
      requestAnimationFrame(showDock);
    }
    window.addEventListener("hashchange", onHash);
    window.addEventListener("resize", placeDock);
    requestAnimationFrame(showDock);

    function quote() {
      var lines = [{ name: "Your website", priceAUD: offer.base.priceAUD }];
      var extra = Math.max(0, d.pages.length - offer.includedPages);
      if (extra) lines.push({ name: extra + " extra page" + (extra === 1 ? "" : "s"), priceAUD: extra * offer.extraPageAUD });
      d.addons.forEach(function (id) { var a = addonById(id); if (a) lines.push({ name: a.name, priceAUD: a.priceAUD }); });
      return { lines: lines, total: lines.reduce(function (n, l) { return n + l.priceAUD; }, 0) };
    }
    function addonById(id) { return offer.addons.filter(function (x) { return x.id === id; })[0]; }
    function paintDock() {
      var q = quote();
      var was = tot.dataset.v;
      tot.innerHTML = "<b>" + (q.total ? money(q.total) : "Free") + "</b><span>" + (offer.base.includedWithPlan && !d.addons.length ? "Included with your plan" : d.addons.length ? d.addons.length + " add-on" + (d.addons.length === 1 ? "" : "s") + " · GST incl." : "One-off · GST incl.") + "</span>";
      if (was && was !== String(q.total)) tot.firstChild.animate([{ transform: "translateY(6px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 260, easing: "ease-out" });
      tot.dataset.v = q.total;
      back.style.visibility = step ? "visible" : "hidden";
      if (!next.disabled) next.innerHTML = step === 4 ? (q.total ? "Pay " + money(q.total) : "Send my order") : "Continue<svg viewBox=\"0 0 24 24\" width=\"17\" height=\"17\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 12h13M13 6l6 6-6 6\"/></svg>";
    }
    function save() { d.step = step; d.savedAt = Date.now(); saveDraft(d); paintDock(); }
    function valid(i) {
      if (i === 0) {
        var miss = [];
        if (!d.business.name) miss.push("your business name");
        if (!d.business.what || d.business.what.length < 10) miss.push("what you do");
        if (!d.business.phone && !d.business.email) miss.push("a phone or email");
        if (d.business.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.business.email)) miss.push("an email that looks right");
        if (miss.length) {
          var keys = [];
          if (!d.business.name) keys.push("name");
          if (!d.business.what || d.business.what.length < 10) keys.push("what");
          if (!d.business.phone && !d.business.email) keys.push("phone", "email");
          else if (d.business.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.business.email)) keys.push("email");
          var first = null;
          keys.forEach(function (k) {
            var f = body.querySelector("[data-f=" + k + "]");
            if (!f) return;
            f.classList.add("err");
            f.animate([{ transform: "translateX(0)" }, { transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "translateX(0)" }], { duration: 300 });
            if (!first) first = f;
          });
          var msg = body.querySelector(".so-err");
          if (!msg) { msg = el("p", "so-err"); body.insertBefore(msg, body.firstChild); }
          msg.textContent = "Please add " + miss.join(", ") + ".";
          if (first) { var i0 = first.querySelector("input,textarea"); if (i0) i0.focus(); }
          return false;
        }
      }
      return true;
    }
    // old step slides out, page jumps to the top while it's hidden, new step slides in
    var moving = false;
    function go(i, dir) {
      if (moving) return;
      dir = dir || 1;
      var parts = [kicker, h1, lead, body].filter(function (n) { return !n.hidden; });
      var outs = REDUCE ? [] : parts.map(function (n) {
        return n.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(" + -20 * dir + "px)" }], { duration: 170, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" });
      });
      moving = true;
      Promise.all(outs.map(function (a) { return a.finished; })).then(function () {
        var sc = scroller(root);
        if (sc.scrollTop > 0) sc.scrollTo({ top: 0, behavior: "instant" });
        step = i; save(); paint(dir);
        outs.forEach(function (a) { a.cancel(); });
        moving = false;
      });
    }
    back.addEventListener("click", function () { if (step) go(step - 1, -1); });
    next.addEventListener("click", function () {
      if (step === 3) {
        // the picker saves through the unsaved-changes bar; save it for them
        next.disabled = true;
        return (HL.unsaved && HL.unsaved.save ? HL.unsaved.save("look", { quiet: true }) : Promise.resolve())
          .then(function () { next.disabled = false; go(4); }, function () { next.disabled = false; HL.toast("Couldn’t save your chat bot. Try again.", true); });
      }
      if (step === 4) return pay();
      if (valid(step)) go(step + 1);
    });

    function pay() {
      var q = quote();
      next.disabled = true; next.textContent = q.total ? "Opening payment…" : "Sending…";
      HL.post("/api/site-request", { business: d.business, pages: d.pages, style: d.style, addons: d.addons, requests: d.requests })
        .then(function (out) { location.href = out.url; })
        .catch(function (e) { HL.toast(e.message, true); next.disabled = false; next.textContent = "Pay " + money(q.total); });
    }

    function pills(list, isOn, onTap) {
      var w = el("div", "so-pills");
      list.forEach(function (v) {
        var b = el("button", "so-pill" + (isOn(v) ? " on" : ""), v);
        b.type = "button";
        b.addEventListener("click", function () { onTap(v); [].forEach.call(w.children, function (c) { c.classList.toggle("on", isOn(c.textContent)); }); save(); });
        w.appendChild(b);
      });
      return w;
    }

    // Colour palettes: tap one, or pick your own three. Saved as words the
    // builder can read, e.g. "Ocean: #0A84FF, #0B2545, #E8F1FF".
    var PALETTES = [
      ["Ocean", ["#0A84FF", "#0B2545", "#E8F1FF"]],
      ["Forest", ["#2E7D4F", "#16301F", "#EAF4E4"]],
      ["Sunset", ["#FF7A45", "#2B2D42", "#FFF1E6"]],
      ["Berry", ["#C2185B", "#3A0F2A", "#FCE4EC"]],
      ["Midnight", ["#6366F1", "#111827", "#EEF0FF"]],
      ["Sand", ["#C8A27A", "#3E2F23", "#F7F1EA"]],
      ["Citrus", ["#F5B700", "#1F2937", "#FFFBEA"]],
      ["Mono", ["#1D1D1F", "#8E8E93", "#F5F5F7"]],
    ];
    function colourPicker() {
      var wrap = el("div", "cp");
      var grid = el("div", "cp-grid");
      var custom = el("div", "cp-custom");
      if (!d.style.custom) d.style.custom = ["#0A84FF", "#1D1D1F", "#F5F5F7"];
      function words(name, cols) { return name + ": " + cols.join(", "); }
      function pick(name) {
        d.style.palette = d.style.palette === name ? "" : name;
        var p = PALETTES.filter(function (x) { return x[0] === d.style.palette; })[0];
        d.style.colours = p ? words(p[0], p[1]) : d.style.palette === "Logo" ? "Match my logo" : d.style.palette === "Custom" ? words("Custom", d.style.custom) : "";
        paintCp(); save();
      }
      function tile(name, swatch, label) {
        var b = el("button", "cp-tile");
        b.type = "button";
        b.dataset.p = name;
        var sw = el("span", "cp-sw");
        if (swatch) swatch.forEach(function (c) { var i = el("i"); i.style.background = c; sw.appendChild(i); });
        else sw.classList.add(name === "Logo" ? "logo" : "rainbow");
        b.appendChild(sw);
        b.appendChild(el("span", "cp-name", label || name));
        var tk = el("em", "pick-tick");
        tk.innerHTML = '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
        b.appendChild(tk);
        b.addEventListener("click", function () { pick(name); });
        grid.appendChild(b);
      }
      PALETTES.forEach(function (p) { tile(p[0], p[1]); });
      tile("Logo", null, "Match my logo");
      tile("Custom", null, "Pick my own");
      ["Main", "Dark", "Light"].forEach(function (lab, k) {
        var w = el("label", "cp-well");
        var c = el("input"); c.type = "color"; c.value = d.style.custom[k];
        var dot = el("span", "cp-dot"); dot.style.background = c.value;
        c.addEventListener("input", function () {
          d.style.custom[k] = c.value; dot.style.background = c.value;
          if (d.style.palette === "Custom") { d.style.colours = words("Custom", d.style.custom); save(); }
        });
        w.appendChild(c); w.appendChild(dot); w.appendChild(el("span", null, lab));
        custom.appendChild(w);
      });
      function paintCp() {
        [].forEach.call(grid.children, function (b) { b.classList.toggle("on", b.dataset.p === d.style.palette); });
        custom.hidden = d.style.palette !== "Custom";
      }
      // an older typed answer still counts until something is picked
      if (!d.style.palette && d.style.colours) {
        var note = el("p", "cp-note", "You said: " + d.style.colours);
        wrap.appendChild(note);
      }
      paintCp();
      wrap.appendChild(grid);
      wrap.appendChild(custom);
      return wrap;
    }

    function paint(dir) {
      segs.forEach(function (s, i) { s.className = i < step ? "done" : i === step ? "on" : ""; });
      kicker.textContent = "Step " + (step + 1) + " of " + STEPS.length;
      h1.textContent = TITLES[step][0];
      lead.textContent = TITLES[step][1];
      lead.hidden = !TITLES[step][1];
      body.innerHTML = "";
      body.className = "so-body s" + step;
      var B = d.business;
      if (step === 0) {
        /* Dec 12: fill it in from a website you already have, pick what kind
           of business it is, and see a tick as each answer is good. */
        var fill = el("form", "so-fill");
        fill.innerHTML = '<span class="so-fill-ic"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg></span>';
        var fIn = el("input", "so-fill-in"); fIn.type = "url"; fIn.placeholder = "Have a website already? Paste it to fill this in";
        fIn.value = B.currentSite || "";
        var fGo = el("button", "so-fill-go", "Fill it in"); fGo.type = "submit";
        fill.appendChild(fIn); fill.appendChild(fGo);
        fill.addEventListener("submit", function (e) {
          e.preventDefault();
          var url = fIn.value.trim();
          if (!/\.[a-z]{2,}/i.test(url)) { fIn.focus(); HL.toast("Paste your website address, like yourbusiness.com.au", true); return; }
          fGo.disabled = true; fGo.textContent = "Reading\u2026"; fill.classList.add("busy");
          HL.post("/api/ingest", { url: url, wait: true }).then(function (out) {
            var p = (out && out.profile) || {};
            B.currentSite = url;
            if (p.name) B.name = B.name || p.name;
            var about = p.description || p.about || p.summary;
            if (about && (!B.what || B.what.length < 10)) B.what = String(about).slice(0, 1200);
            if (p.phone && !B.phone) B.phone = p.phone;
            if (p.email && !B.email) B.email = p.email;
            if ((p.location || p.city) && !B.location) B.location = p.location || p.city;
            save(); paint(0);
            HL.toast("Filled in from " + url.replace(/^https?:\/\//, "") + ". Check it over.");
          }).catch(function (err) {
            fGo.disabled = false; fGo.textContent = "Fill it in"; fill.classList.remove("busy");
            HL.toast(err.message || "Couldn't read that site. Fill it in below instead.", true);
          });
        });
        body.appendChild(fill);

        var card = el("div", "so-card");
        var fN = card.appendChild(field("Business name", inp(B.name, "e.g. Perth Mobile Mechanics", function (v) { B.name = v; save(); tick(); })));
        fN.dataset.f = "name";
        var kinds = el("div", "so-kinds");
        ["Cafe & food", "Trades", "Hair & beauty", "Health", "Fitness", "Retail", "Professional", "Something else"].forEach(function (k) {
          var b = el("button", "so-kind" + (B.type === k ? " on" : ""), k); b.type = "button";
          b.addEventListener("click", function () {
            B.type = B.type === k ? "" : k; save();
            [].forEach.call(kinds.children, function (c) { c.classList.toggle("on", c.textContent === B.type); });
          });
          kinds.appendChild(b);
        });
        var fK = el("div", "so-f"); fK.appendChild(el("span", "so-l", "What kind of business")); fK.appendChild(kinds);
        card.appendChild(fK);
        var fW = card.appendChild(field("What you do", inp(B.what, "What you offer, who it's for, and what makes you different", function (v) { B.what = v; save(); tick(); }, true)));
        fW.dataset.f = "what";
        var wCount = el("small", "so-count"); fW.appendChild(wCount);
        var g = el("div", "so-two");
        g.appendChild(field("Phone", inp(B.phone, "04xx xxx xxx", function (v) { B.phone = v; save(); tick(); }))).dataset.f = "phone";
        g.appendChild(field("Email", inp(B.email, "hello@yourbusiness.com.au", function (v) { B.email = v; save(); tick(); }))).dataset.f = "email";
        setTimeout(function () { var e = [].filter.call(card.querySelectorAll(".so-in"), function (x) { return !x.value; })[0]; if (e && step === 0) e.focus({ preventScroll: true }); }, 380);
        card.appendChild(g);
        body.appendChild(card);
        function tick() {
          var okEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(B.email || ""), okPhone = String(B.phone || "").replace(/\D/g, "").length >= 8;
          var st = { name: !!(B.name && B.name.trim()), what: !!(B.what && B.what.trim().length >= 10), phone: okPhone, email: okEmail };
          Object.keys(st).forEach(function (k) { var f = card.querySelector("[data-f=" + k + "]"); if (f) f.classList.toggle("ok", st[k]); });
          var n = (B.what || "").trim().length;
          wCount.textContent = n < 10 ? "A sentence or two is plenty" : n < 60 ? "Good start. A little more helps us write your pages." : "Great, that's plenty to work with";
        }
        tick();
        var more = el("details", "so-more");
        if (d.moreOpen) more.open = true;
        more.addEventListener("toggle", function () { d.moreOpen = more.open; save(); });
        more.appendChild(el("summary", null, "More details (optional)"));
        var g2 = el("div", "so-two");
        g2.appendChild(field("Where you work", inp(B.location, "e.g. Perth, WA", function (v) { B.location = v; save(); })));
        g2.appendChild(field("Who your customers are", inp(B.audience, "e.g. busy families", function (v) { B.audience = v; save(); })));
        g2.appendChild(field("Your current website", inp(B.currentSite, "We'll reuse your words and photos", function (v) { B.currentSite = v; save(); })));
        g2.appendChild(field("Web address you want", inp(B.domain, "e.g. yourbusiness.com.au", function (v) { B.domain = v; save(); })));
        g2.appendChild(field("Address", inp(B.address, "Shown on the contact page", function (v) { B.address = v; save(); })));
        g2.appendChild(field("Opening hours", inp(B.hours, "e.g. Mon–Fri 8–5", function (v) { B.hours = v; save(); })));
        more.appendChild(g2);
        body.appendChild(more);
      } else if (step === 1) {
        // Pages: a grid of tick tiles with a live "included" counter
        var pgHead = el("div", "pg-head");
        pgHead.appendChild(el("h2", "so-sec", "Pages"));
        var pgCount = el("span", "pg-count");
        pgHead.appendChild(pgCount);
        body.appendChild(pgHead);
        var pg = el("div", "pg-grid");
        function paintCount() {
          var n = d.pages.length, inc = offer.includedPages, extra = Math.max(0, n - inc);
          pgCount.textContent = extra ? n + " pages · " + extra + " extra at " + money(offer.extraPageAUD) + " each" : n + " of " + inc + " included pages";
          pgCount.classList.toggle("over", !!extra);
        }
        offer.pages.forEach(function (p) {
          var b = el("button", "pg-tile");
          b.type = "button";
          b.innerHTML = '<i class="pg-tick"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></i>';
          var pic = el("span", "pg-ic");
          pic.style.setProperty("--pc", PAGE_COL[p] || "#0A84FF");
          pic.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + (PAGE_IC[p] || PAGE_IC.Home) + "</svg>";
          b.appendChild(pic);
          var tx = el("span", "pg-tx");
          tx.appendChild(el("b", null, p));
          tx.appendChild(el("small", null, PAGE_TIP[p] || ""));
          b.appendChild(tx);
          function paintTile() { b.classList.toggle("on", d.pages.indexOf(p) >= 0); b.setAttribute("aria-pressed", d.pages.indexOf(p) >= 0 ? "true" : "false"); }
          paintTile();
          b.addEventListener("click", function () { var i = d.pages.indexOf(p); if (i >= 0) d.pages.splice(i, 1); else d.pages.push(p); paintTile(); paintCount(); save(); });
          pg.appendChild(b);
        });
        paintCount();
        body.appendChild(pg);

        // Style: cards with a small preview of the feel
        body.appendChild(el("h2", "so-sec", "Style"));
        var st = el("div", "st-grid");
        VIBES.forEach(function (v, i) {
          var b = el("button", "st-card s" + i);
          b.type = "button";
          b.innerHTML = '<span class="st-prev"><b>Aa</b><i></i><i></i></span><em class="pick-tick"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></em>';
          b.appendChild(el("span", "st-name", v));
          function paintSt() { b.classList.toggle("on", d.style.vibe === v); }
          paintSt();
          b.addEventListener("click", function () { d.style.vibe = d.style.vibe === v ? "" : v; [].forEach.call(st.children, function (c, k) { c.classList.toggle("on", d.style.vibe === VIBES[k]); }); save(); });
          st.appendChild(b);
        });
        body.appendChild(st);

        // Colours: pick a palette, or choose your own
        body.appendChild(el("h2", "so-sec", "Colours"));
        body.appendChild(colourPicker());

        var more2 = el("details", "so-more");
        if (d.style.examples) more2.open = true;
        more2.appendChild(el("summary", null, "Websites you like (optional)"));
        more2.appendChild(field("Websites you like", inp(d.style.examples, "Paste a link or two and say what you like", function (v) { d.style.examples = v; save(); }, true)));
        body.appendChild(more2);
      } else if (step === 2) {
        var store = el("div", "ao-grid");
        offer.addons.forEach(function (a) {
          var col = (ICON[a.id] || ICON.copy)[0];
          var card = el("div", "ao-card");
          card.style.setProperty("--ao", col);
          card.tabIndex = 0;
          card.setAttribute("role", "button");
          card.setAttribute("aria-label", a.name + ", watch demo");
          var ic = el("span", "ao-ic"); ic.innerHTML = icon(a.id); ic.style.color = col;
          var badge = el("i", "ao-badge");
          badge.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
          var top = el("div", "ao-top"); top.appendChild(ic); top.appendChild(badge);
          var name = el("b", "ao-name", a.name);
          var blurb = el("p", "ao-blurb", a.blurb);
          var demo = el("button", "ao-demo"); demo.type = "button";
          demo.innerHTML = '<svg viewBox="0 0 24 24" width="10" height="10" fill="currentColor"><path d="M8 5.5v13l10.5-6.5z"/></svg>Watch demo';
          var foot = el("div", "ao-foot");
          var price = el("span", "ao-price", money(a.priceAUD));
          var get = el("button", "ao-get"); get.type = "button";
          foot.appendChild(price); foot.appendChild(get);
          function on() { return d.addons.indexOf(a.id) >= 0; }
          function toggle() { var i = d.addons.indexOf(a.id); if (i >= 0) d.addons.splice(i, 1); else d.addons.push(a.id); save(); paintGet(); }
          function paintGet() {
            get.textContent = on() ? "Added" : "Add";
            get.classList.toggle("on", on());
            card.classList.toggle("on", on());
            get.setAttribute("aria-pressed", on() ? "true" : "false");
          }
          paintGet();
          get.addEventListener("click", function (e) {
            e.stopPropagation();
            toggle();
            if (!REDUCE) get.animate([{ transform: "scale(.9)" }, { transform: "scale(1.05)" }, { transform: "scale(1)" }], { duration: 320, easing: "cubic-bezier(.2,.9,.25,1)" });
          });
          function openDemo() { HL.siteDemo.open(a, card, { biz: d.business.name, icon: icon(a.id), color: col, isOn: on, toggle: function () { toggle(); paintDock(); } }); }
          card.addEventListener("click", function (e) { if (!e.target.closest(".ao-get")) openDemo(); });
          card.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && e.target === card) { e.preventDefault(); openDemo(); } });
          card.appendChild(top); card.appendChild(name); card.appendChild(blurb); card.appendChild(demo); card.appendChild(foot);
          store.appendChild(card);
        });
        body.appendChild(store);
        // one clear thing per screen: the free-text box waits behind a toggle
        var more3 = el("details", "so-more");
        if (d.requests) more3.open = true;
        more3.appendChild(el("summary", null, "Need something else? (optional)"));
        more3.appendChild(field("Tell us in your own words", inp(d.requests, "e.g. a page for each suburb we cover, or a quote form with photo upload", function (v) { d.requests = v; save(); }, true)));
        body.appendChild(more3);
      } else if (step === 3) {
        if (HL.lookCard && HL.user) body.appendChild(HL.lookCard(HL.user.accountId));
        // save picks as they happen, so leaving mid-step never loses them
        var lt = null;
        var autosave = function () { clearTimeout(lt); lt = setTimeout(function () { if (HL.unsaved && HL.unsaved.save) HL.unsaved.save("look", { quiet: true }).catch(function () {}); }, 700); };
        body.addEventListener("input", autosave);
        body.addEventListener("click", autosave);
      } else {
        var q = quote();
        var eta = el("div", "so-eta");
        eta.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>';
        var etaT = el("div");
        etaT.appendChild(el("b", null, "Live by " + liveBy(null, DAYS)));
        etaT.appendChild(el("span", null, FREE
          ? "Your " + (offer.planName || "") + " plan covers the website. Send it and our team builds and launches it for you."
          : "Our team builds and launches it within " + DAYS + " days of payment. We'll email you when it's live."));
        eta.appendChild(etaT);
        body.appendChild(eta);
        var sum = el("section", "so-sum");
        [["Business", B.name], ["Contact", [B.phone, B.email].filter(Boolean).join(" · ")], ["Pages", d.pages.join(", ")],
          ["Style", [d.style.vibe, d.style.colours].filter(Boolean).join(" · ")], ["Your requests", d.requests]].forEach(function (x) {
          if (!x[1]) return;
          var r = el("div", "so-kv"); r.appendChild(el("span", null, x[0])); r.appendChild(el("p", null, x[1])); sum.appendChild(r);
        });
        q.lines.forEach(function (l) { var r = el("div", "so-line"); r.appendChild(el("span", null, l.name)); r.appendChild(el("b", null, FREE && !l.priceAUD ? "Included" : money(l.priceAUD))); sum.appendChild(r); });
        var t2 = el("div", "so-line tot"); t2.appendChild(el("span", null, "Total")); t2.appendChild(el("b", null, q.total ? money(q.total) : "Free")); sum.appendChild(t2);
        body.appendChild(sum);
        body.appendChild(el("p", "so-fine", q.total ? "Secure payment with Stripe." : "Nothing to pay. We'll email you when it's live."));
      }
      if (dir && !REDUCE) [kicker, h1, lead, body].forEach(function (n, k) {
        if (n.hidden) return;
        n.animate([{ opacity: 0, transform: "translateX(" + 28 * dir + "px)" }, { opacity: 1, transform: "none" }], { duration: 520, delay: k * 35, easing: "cubic-bezier(.32,.72,0,1)", fill: "backwards" });
      });
    }
    paintDock();
    paint(0);
  }

  /* ---------- HQ: Website orders ---------- */
  var LABEL = { awaiting_payment: "Not paid yet", paid: "New, paid", building: "Building", delivered: "Live", cancelled: "Cancelled" };
  HL.pages.siteorders = {
    title: "Website orders",
    render: function () {
      var root = el("div", "so so-hq");
      return HL.api("/api/hq/site-requests").then(function (out) {
        var OPEN = { paid: 1, building: 1 };
        var items = (out.items || []).sort(function (a, b) {
          var oa = OPEN[a.status] ? 0 : 1, ob = OPEN[b.status] ? 0 : 1;
          if (oa !== ob) return oa - ob;
          if (!oa) return Date.parse(a.dueAt || 0) - Date.parse(b.dueAt || 0); // most urgent first
          return a.createdAt < b.createdAt ? 1 : -1;
        });
        var open = items.filter(function (r) { return OPEN[r.status]; });
        var late = open.filter(function (r) { return r.dueAt && Date.parse(r.dueAt) < Date.now(); }).length;
        var soon = open.filter(function (r) { var d = r.dueAt ? daysLeft(r.dueAt) : 9; return d >= 0 && d <= 2 && Date.parse(r.dueAt) >= Date.now(); }).length;
        var head = el("div", "so-head");
        head.appendChild(el("h1", "h3-date", "Website orders"));
        head.appendChild(el("p", "so-sub", "Press Start building (it copies the prompt and tells the customer), make the repo, paste the prompt into Claude, deploy, then add the live link and mark it delivered. Most urgent is at the top."));
        root.appendChild(head);
        var strip = el("div", "so-stats");
        [["To start", items.filter(function (r) { return r.status === "paid"; }).length, ""],
         ["Building", items.filter(function (r) { return r.status === "building"; }).length, ""],
         ["Due in 2 days", soon, soon ? "soon" : ""],
         ["Overdue", late, late ? "late" : ""],
         ["Live", items.filter(function (r) { return r.status === "delivered"; }).length, "ok"]].forEach(function (x) {
          var c = el("div", "so-stat " + x[2]); c.appendChild(el("b", null, String(x[1]))); c.appendChild(el("span", null, x[0])); strip.appendChild(c);
        });
        root.appendChild(strip);
        var tabs = el("div", "so-tabs"), list = el("div");
        var view = HL._soTab || "open";
        [["open", "To do (" + open.length + ")"], ["live", "Live"], ["all", "All"]].forEach(function (t) {
          var b = el("button", "so-tab" + (view === t[0] ? " on" : ""), t[1]); b.type = "button";
          b.addEventListener("click", function () { HL._soTab = t[0]; HL.navigate(); });
          tabs.appendChild(b);
        });
        root.appendChild(tabs);
        var shown = items.filter(function (r) { return view === "all" ? true : view === "live" ? r.status === "delivered" : OPEN[r.status]; });
        if (!shown.length) { var e = el("section", "h3-panel"); e.appendChild(el("p", "ss-empty", view === "open" ? "Nothing to build right now. Nice." : "No website orders here yet.")); list.appendChild(e); }
        shown.forEach(function (r) { list.appendChild(order(r)); });
        root.appendChild(list);
        return root;
      });
    },
  };

  function order(r) {
    var f = r.form || {}, b = f.business || {};
    var card = el("section", "h3-panel so-order");
    var top = el("div", "so-otop");
    var nm = el("div");
    nm.appendChild(el("b", null, b.name || r.accountName || r.accountId));
    nm.appendChild(el("span", null, (r.accountName && r.accountName !== b.name ? r.accountName + " · " : "") + (r.email || "") + " · " + new Date(r.createdAt).toLocaleDateString("en-AU", { day: "numeric", month: "short" })));
    top.appendChild(nm);
    top.appendChild(el("em", "so-pillst " + r.status, r.status === "paid" && r.includedWithPlan && !(r.quote && r.quote.totalAUD) ? "New, free with plan" : (LABEL[r.status] || r.status)));
    top.appendChild(el("strong", null, r.includedWithPlan && !(r.quote && r.quote.totalAUD) ? "Free" : money(r.quote && r.quote.totalAUD)));
    card.appendChild(top);
    if (r.dueAt && (r.status === "paid" || r.status === "building")) top.insertBefore(countdown(r, true), top.firstChild);
    if (r.dueAt && r.status !== "delivered" && r.status !== "awaiting_payment") {
      var dl = daysLeft(r.dueAt);
      var due = el("p", "so-due" + (dl < 0 ? " late" : dl <= 2 ? " soon" : ""),
        (dl < 0 ? "Overdue: was due " : "Due live by ") + liveBy(r.dueAt) + (dl >= 0 ? " · " + dl + " day" + (dl === 1 ? "" : "s") + " left" : ""));
      card.appendChild(due);
    }
    if (r.planName) card.appendChild(el("p", "so-muted", r.planName + " plan" + (r.includedWithPlan ? " · website included free" : " · paid order")));
    var meta = el("p", "so-muted", (f.pages || []).join(", ") + (f.addons && f.addons.length ? " · add-ons: " + f.addons.join(", ") : "") + " · bot: " + ((r.bot && r.bot.name) || "Riley"));
    card.appendChild(meta);

    var acts = el("div", "so-row");
    var copy = el("button", "cr-btn primary", "Copy build prompt");
    copy.type = "button";
    copy.addEventListener("click", function () {
      (navigator.clipboard ? navigator.clipboard.writeText(r.buildPrompt) : Promise.reject()).then(function () {
        HL.toast("Build prompt copied. Paste it into Claude in the new repo.");
      }).catch(function () { pre.hidden = false; HL.toast("Select the prompt below and copy it.", true); });
    });
    var view = el("button", "so-ghost", "Show prompt");
    view.type = "button";
    var pre = el("pre", "so-prompt", r.buildPrompt || "");
    pre.hidden = true;
    view.addEventListener("click", function () { pre.hidden = !pre.hidden; view.textContent = pre.hidden ? "Show prompt" : "Hide prompt"; });
    var gh = el("a", "so-ghost", "New GitHub repo ↗");
    gh.href = "https://github.com/new"; gh.target = "_blank"; gh.rel = "noopener";
    var who = el("button", "so-ghost", "Copy contact");
    who.type = "button";
    who.addEventListener("click", function () {
      var t = [b.name, b.phone, b.email || r.email, b.address].filter(Boolean).join("\n");
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { HL.toast("Contact details copied."); })
        .catch(function () { HL.toast(t); });
    });
    if (r.status === "paid") {
      var go = el("button", "cr-btn primary so-go", "Start building");
      go.type = "button";
      go.addEventListener("click", function () {
        go.disabled = true;
        (navigator.clipboard ? navigator.clipboard.writeText(r.buildPrompt) : Promise.reject()).catch(function () {});
        HL.post("/api/hq/site-requests/" + r.id, { status: "building" }).then(function () {
          HL.toast("Started. Build prompt copied, and the customer now sees \"Building\".");
          HL.navigate();
        }).catch(function (e) { go.disabled = false; HL.toast(e.message, true); });
      });
      acts.appendChild(go);
      copy.className = "so-ghost";
    }
    acts.appendChild(copy); acts.appendChild(view); acts.appendChild(gh); acts.appendChild(who);
    card.appendChild(acts);
    card.appendChild(pre);

    var form = el("div", "so-hqf");
    var repo = el("input", "so-in"); repo.placeholder = "GitHub repo link, e.g. https://github.com/you/their-site"; repo.value = r.repoUrl || "";
    var live = el("input", "so-in"); live.placeholder = "Live link, e.g. https://their-site.netlify.app"; live.value = r.liveUrl || "";
    var st = el("select", "so-in");
    ["paid", "building", "delivered", "cancelled", "awaiting_payment"].forEach(function (s) {
      var o = el("option", null, LABEL[s]); o.value = s; if (s === r.status) o.selected = true; st.appendChild(o);
    });
    form.appendChild(field("Repo", repo));
    form.appendChild(field("Live link", live));
    form.appendChild(field("Status", st));
    card.appendChild(form);
    var notes = el("textarea", "so-in so-notes"); notes.rows = 2; notes.value = r.notes || "";
    notes.placeholder = "Team notes, e.g. waiting on their logo. Only HarperLinks sees these.";
    card.appendChild(field("Notes", notes));
    var save = el("div", "so-row");
    function send(patch, msg) {
      return HL.post("/api/hq/site-requests/" + r.id, patch).then(function () { HL.toast(msg); HL.navigate(); })
        .catch(function (e) { HL.toast(e.message, true); });
    }
    var sv = el("button", "so-ghost", "Save");
    sv.type = "button";
    sv.addEventListener("click", function () { send({ repoUrl: repo.value.trim(), liveUrl: live.value.trim(), status: st.value, notes: notes.value }, "Saved"); });
    var dl = el("button", "cr-btn primary", r.status === "delivered" ? "Update live link" : "Mark delivered");
    dl.type = "button";
    dl.addEventListener("click", function () { send({ repoUrl: repo.value.trim(), liveUrl: live.value.trim(), status: "delivered", notes: notes.value }, "Delivered. The customer sees it live and gets an email."); });
    save.appendChild(sv); save.appendChild(dl);
    if (r.liveUrl) { var lv = el("a", "comp3-link", r.liveUrl.replace(/^https?:\/\//, "") + " ↗"); lv.href = r.liveUrl; lv.target = "_blank"; lv.rel = "noopener"; save.appendChild(lv); }
    card.appendChild(save);
    return card;
  }

  /* ---------- Chat bubble page removed (Dec 12) ----------
     Its message list now sits at the bottom of Customers, and old links to
     #/inbox land there. The bot itself is chosen in the Website order. */
  var inbox = HL.pages.inbox;
  if (inbox && !inbox._moved) {
    HL.pages.inbox = { _moved: true, title: "Customers", render: function () { location.replace("#/crm"); return Promise.resolve(el("div")); } };
    var crm = HL.pages.crm;
    if (crm) {
      var crmRender = crm.render;
      crm.render = function () {
        return Promise.resolve(crmRender.apply(this, arguments)).then(function (root) {
          var wrap = el("div", "so-msgs");
          var h = el("div", "h3-sec"); h.appendChild(el("h2", null, "Messages")); h.appendChild(el("span", null, "Website chats and your inbox"));
          wrap.appendChild(h);
          root.appendChild(wrap);
          inbox.render().then(function (box) {
            [].slice.call(box.querySelectorAll(".ibx-head, .ibx-moved")).forEach(function (n) { n.remove(); });
            wrap.appendChild(box);
          }).catch(function () { wrap.remove(); });
          return root;
        });
      };
    }
  }
})();
