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
  var DRAFT = "hl-site-order";
  var VIBES = ["Clean & modern", "Bold & bright", "Warm & friendly", "Luxury", "Classic & trusted", "Fun & playful"];
  var STEPS = ["Your business", "Pages & look", "Add-ons", "Chat bot", "Pay"];

  function money(n) { return "A$" + Number(n || 0).toLocaleString("en-AU", { maximumFractionDigits: 0 }); }
  function loadDraft() { try { return JSON.parse(localStorage.getItem(DRAFT) || "null"); } catch (e) { return null; } }
  function saveDraft(d) { try { localStorage.setItem(DRAFT, JSON.stringify(d)); } catch (e) {} }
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
    i.addEventListener("input", function () { onChange(i.value); });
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
  HL.pages.website = {
    title: "Website",
    render: function () {
      var root = el("div", "so");
      return Promise.all([HL.api("/api/site-offer"), HL.api("/api/site-request")]).then(function (x) {
        var offer = x[0], req = x[1] && x[1].request;
        var head = el("div", "so-head");
        head.appendChild(el("h1", "h3-date", "Website"));
        root.appendChild(head);
        var paidBack = /paid=1/.test(location.hash);
        if (req && req.status !== "awaiting_payment") { tracker(root, req); return root; }
        head.appendChild(el("p", "so-sub", "HarperLinks builds your website for you. Tell us what you want, pick your add-ons and your chat bot, and we do the rest."));
        if (paidBack) HL.toast("Payment received. We're on it.");
        wizard(root, offer, req);
        return root;
      });
    },
  };

  /* Order sent: where it's up to, or the live site once delivered. */
  function tracker(root, r) {
    var f = r.form || {}, b = f.business || {};
    if (r.status === "delivered") {
      root.appendChild(sec("Your website", "Built by HarperLinks"));
      var live = el("section", "h3-panel so-live");
      var t = el("div", "so-live-t");
      t.appendChild(el("b", null, b.name || "Your website"));
      var a = el("a", "so-live-a", (r.liveUrl || "").replace(/^https?:\/\//, "").replace(/\/$/, "") + " ↗");
      a.href = r.liveUrl; a.target = "_blank"; a.rel = "noopener";
      t.appendChild(a);
      live.appendChild(t);
      live.appendChild(el("p", "so-muted", "Live since " + new Date(r.deliveredAt || r.updatedAt).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" }) + ". Your chat bot " + ((r.bot && r.bot.name) || "") + " is on every page and its chats land in Chat bubble."));
      var row = el("div", "so-row");
      var open = el("a", "cr-btn primary", "Open your website"); open.href = r.liveUrl; open.target = "_blank"; open.rel = "noopener";
      row.appendChild(open);
      var chats = el("a", "so-ghost", "See chats"); chats.href = "#/inbox";
      row.appendChild(chats);
      live.appendChild(row);
      root.appendChild(live);
      root.appendChild(summary(r, "What we built"));
      return;
    }
    root.appendChild(sec("Your website order", "Sent " + new Date(r.createdAt).toLocaleDateString("en-AU", { day: "numeric", month: "short" })));
    var card = el("section", "h3-panel so-track");
    var steps = [["Order sent", true], ["Paid", true], ["Being built", r.status === "building"], ["Live", false]];
    var bar = el("ol", "so-steps");
    steps.forEach(function (s, i) {
      var li = el("li", s[1] ? "done" : (i === 2 ? "now" : ""));
      li.appendChild(el("i", null, s[1] ? "✓" : String(i + 1)));
      li.appendChild(el("span", null, s[0]));
      bar.appendChild(li);
    });
    card.appendChild(bar);
    card.appendChild(el("p", "so-muted", r.status === "building"
      ? "Your site is being built now. We'll email you and it'll show up right here when it's live."
      : "Thanks, we've got everything. We'll start building shortly and email you when it's live."));
    root.appendChild(card);
    root.appendChild(summary(r, "What you ordered"));
  }

  function summary(r, title) {
    var f = r.form || {}, b = f.business || {};
    var box = el("section", "h3-panel so-sum");
    box.appendChild(el("h3", null, title));
    var rows = [["Business", b.name], ["Pages", (f.pages || []).join(", ")], ["Look", [f.style && f.style.vibe, f.style && f.style.colours].filter(Boolean).join(" · ")],
      ["Chat bot", r.bot && r.bot.name], ["Extra requests", f.requests]];
    rows.forEach(function (x) {
      if (!x[1]) return;
      var d = el("div", "so-kv"); d.appendChild(el("span", null, x[0])); d.appendChild(el("p", null, x[1])); box.appendChild(d);
    });
    var lines = el("div", "so-lines");
    (r.quote && r.quote.lines || []).forEach(function (l) {
      var d = el("div", "so-line"); d.appendChild(el("span", null, l.name)); d.appendChild(el("b", null, money(l.priceAUD))); lines.appendChild(d);
    });
    var tot = el("div", "so-line tot"); tot.appendChild(el("span", null, r.paidAt ? "Paid" : "Total")); tot.appendChild(el("b", null, money(r.quote && r.quote.totalAUD))); lines.appendChild(tot);
    box.appendChild(lines);
    return box;
  }

  /* The five-step order form. */
  function wizard(root, offer, unpaid) {
    var d = loadDraft() || (unpaid && unpaid.form) || {};
    d.business = d.business || {}; d.style = d.style || {};
    d.pages = d.pages || ["Home", "About", "Services", "Contact"];
    d.addons = d.addons || [];
    var step = Math.min(d.step || 0, 4);
    var p = HL.user && HL.user.profile;
    if (!d.business.name && HL.profileName) d.business.name = HL.profileName;

    var stepper = el("ol", "cr-steps so-stepper");
    STEPS.forEach(function (s, i) {
      var li = el("li"); li.appendChild(el("span", "cr-dot", String(i + 1))); li.appendChild(document.createTextNode(s));
      li.addEventListener("click", function () { if (i < step || valid(step)) go(i); });
      stepper.appendChild(li);
    });
    var h = sec("Get your website built");
    h.appendChild(stepper);
    root.appendChild(h);
    var grid = el("div", "so-grid");
    var card = el("section", "h3-panel so-card");
    var side = el("aside", "h3-panel so-side");
    grid.appendChild(card); grid.appendChild(side);
    root.appendChild(grid);

    function quote() {
      var lines = [{ name: offer.base.name, priceAUD: offer.base.priceAUD }];
      var extra = Math.max(0, d.pages.length - offer.includedPages);
      if (extra) lines.push({ name: extra + " extra page" + (extra === 1 ? "" : "s"), priceAUD: extra * offer.extraPageAUD });
      d.addons.forEach(function (id) { var a = offer.addons.filter(function (x) { return x.id === id; })[0]; if (a) lines.push({ name: a.name, priceAUD: a.priceAUD }); });
      return { lines: lines, total: lines.reduce(function (n, l) { return n + l.priceAUD; }, 0) };
    }
    function paintSide() {
      side.innerHTML = "";
      side.appendChild(el("h3", null, "Your order"));
      var q = quote();
      q.lines.forEach(function (l) { var r = el("div", "so-line"); r.appendChild(el("span", null, l.name)); r.appendChild(el("b", null, money(l.priceAUD))); side.appendChild(r); });
      var t = el("div", "so-line tot"); t.appendChild(el("span", null, "Total")); t.appendChild(el("b", null, money(q.total))); side.appendChild(t);
      side.appendChild(el("small", "so-muted", "One-off price, GST included. " + offer.base.includes.join(" · ") + "."));
    }
    function save() { d.step = step; saveDraft(d); paintSide(); }
    function go(i) { step = i; save(); paint(); window.scrollTo({ top: 0, behavior: "smooth" }); }
    function valid(i) {
      if (i === 0) {
        var miss = [];
        if (!d.business.name) miss.push("your business name");
        if (!d.business.what || d.business.what.length < 10) miss.push("what you do");
        if (!d.business.phone && !d.business.email) miss.push("a phone or email");
        if (miss.length) { HL.toast("Please add " + miss.join(", ") + ".", true); return false; }
      }
      return true;
    }
    function nav(nextLabel, onNext) {
      var row = el("div", "so-nav");
      var n = el("button", "cr-btn primary", nextLabel);
      n.type = "button";
      n.addEventListener("click", onNext || function () { if (valid(step)) go(step + 1); });
      row.appendChild(n);
      return row;
    }

    function paint() {
      [].forEach.call(stepper.children, function (li, i) { li.classList.toggle("on", i === step); li.classList.toggle("done", i < step); });
      card.innerHTML = "";
      if (step > 0) card.appendChild(backBtn(function () { go(step - 1); }));
      var B = d.business;
      if (step === 0) {
        card.appendChild(el("h3", "so-q", "Tell us about your business"));
        var g = el("div", "so-two");
        g.appendChild(field("Business name", inp(B.name, "e.g. Perth Mobile Mechanics", function (v) { B.name = v; save(); })));
        g.appendChild(field("Where you work", inp(B.location, "e.g. Perth, WA", function (v) { B.location = v; save(); })));
        card.appendChild(g);
        card.appendChild(field("What you do", inp(B.what, "What you sell or offer, and what makes you different.", function (v) { B.what = v; save(); }, true)));
        card.appendChild(field("Who your customers are", inp(B.audience, "e.g. busy families and tradies who need their car fixed at home", function (v) { B.audience = v; save(); })));
        var g2 = el("div", "so-two");
        g2.appendChild(field("Phone", inp(B.phone, "04xx xxx xxx", function (v) { B.phone = v; save(); })));
        g2.appendChild(field("Email", inp(B.email, "hello@yourbusiness.com.au", function (v) { B.email = v; save(); })));
        g2.appendChild(field("Address (optional)", inp(B.address, "Shown on the contact page", function (v) { B.address = v; save(); })));
        g2.appendChild(field("Opening hours (optional)", inp(B.hours, "e.g. Mon–Fri 8–5", function (v) { B.hours = v; save(); })));
        g2.appendChild(field("Your current website (optional)", inp(B.currentSite, "We'll take your words and photos from it", function (v) { B.currentSite = v; save(); })));
        g2.appendChild(field("Web address you want (optional)", inp(B.domain, "e.g. perthmobilemechanics.com.au", function (v) { B.domain = v; save(); })));
        card.appendChild(g2);
        card.appendChild(nav("Next"));
      } else if (step === 1) {
        card.appendChild(el("h3", "so-q", "Pages and look"));
        card.appendChild(el("p", "so-muted", offer.includedPages + " pages included, then " + money(offer.extraPageAUD) + " each."));
        var pills = el("div", "so-pills");
        offer.pages.forEach(function (pg) {
          var b = el("button", "so-pill" + (d.pages.indexOf(pg) >= 0 ? " on" : ""), pg);
          b.type = "button";
          b.addEventListener("click", function () {
            var i = d.pages.indexOf(pg);
            if (i >= 0) d.pages.splice(i, 1); else d.pages.push(pg);
            b.classList.toggle("on", i < 0); save();
          });
          pills.appendChild(b);
        });
        card.appendChild(field("Pages", pills));
        var vibes = el("div", "so-pills");
        VIBES.forEach(function (v) {
          var b = el("button", "so-pill" + (d.style.vibe === v ? " on" : ""), v);
          b.type = "button";
          b.addEventListener("click", function () { d.style.vibe = d.style.vibe === v ? "" : v; save(); paint(); });
          vibes.appendChild(b);
        });
        card.appendChild(field("Style", vibes));
        card.appendChild(field("Colours (optional)", inp(d.style.colours, "e.g. navy and orange, or match my logo", function (v) { d.style.colours = v; save(); })));
        card.appendChild(field("Websites you like (optional)", inp(d.style.examples, "Paste a link or two and say what you like about them", function (v) { d.style.examples = v; save(); }, true)));
        card.appendChild(nav("Next"));
      } else if (step === 2) {
        card.appendChild(el("h3", "so-q", "Add anything extra"));
        var list = el("div", "so-addons");
        offer.addons.forEach(function (a) {
          var on = d.addons.indexOf(a.id) >= 0;
          var b = el("button", "so-addon" + (on ? " on" : ""));
          b.type = "button";
          var t = el("div"); t.appendChild(el("b", null, a.name)); t.appendChild(el("span", null, a.blurb));
          b.appendChild(el("i", "so-check"));
          b.appendChild(t);
          b.appendChild(el("em", null, "+" + money(a.priceAUD)));
          b.addEventListener("click", function () {
            var i = d.addons.indexOf(a.id);
            if (i >= 0) d.addons.splice(i, 1); else d.addons.push(a.id);
            b.classList.toggle("on", i < 0); save();
          });
          list.appendChild(b);
        });
        card.appendChild(list);
        card.appendChild(field("Anything else you want?", inp(d.requests, "Tell us in your own words, e.g. a page for each suburb we cover, a quote form with photo upload, our Instagram feed on the home page…", function (v) { d.requests = v; save(); }, true), "We read every word. Anything here is included in your build."));
        card.appendChild(nav("Next"));
      } else if (step === 3) {
        card.appendChild(el("h3", "so-q", "Choose your chat bot"));
        card.appendChild(el("p", "so-muted", "It sits on every page of your new site, answers visitors and sends you the leads. Pick a character, name it and say hello your way."));
        if (HL.lookCard && HL.user) card.appendChild(HL.lookCard(HL.user.accountId));
        // the picker saves through the unsaved-changes bar; save it for them on Next
        card.appendChild(nav("Next", function () {
          (HL.unsaved && HL.unsaved.save ? HL.unsaved.save("look") : Promise.resolve())
            .then(function () { go(4); }, function () { HL.toast("Couldn\u2019t save your chat bot. Try again.", true); });
        }));
      } else {
        card.appendChild(el("h3", "so-q", "Check and pay"));
        var q = quote();
        var rows = [["Business", B.name], ["What you do", B.what], ["Contact", [B.phone, B.email].filter(Boolean).join(" · ")], ["Pages", d.pages.join(", ")],
          ["Look", [d.style.vibe, d.style.colours].filter(Boolean).join(" · ")],
          ["Add-ons", d.addons.map(function (id) { var a = offer.addons.filter(function (x) { return x.id === id; })[0]; return a ? a.name : id; }).join(", ") || "None"],
          ["Extra requests", d.requests || "None"]];
        rows.forEach(function (x) {
          if (!x[1]) return;
          var r = el("div", "so-kv"); r.appendChild(el("span", null, x[0])); r.appendChild(el("p", null, x[1])); card.appendChild(r);
        });
        var payRow = el("div", "so-nav");
        var pay = el("button", "cr-btn primary", "Pay " + money(q.total) + " and send");
        pay.type = "button";
        pay.addEventListener("click", function () {
          pay.disabled = true; pay.textContent = "Opening payment…";
          HL.post("/api/site-request", { business: d.business, pages: d.pages, style: d.style, addons: d.addons, requests: d.requests })
            .then(function (out) {
              try { localStorage.removeItem(DRAFT); } catch (e) {}
              location.href = out.url;
            })
            .catch(function (e) { HL.toast(e.message, true); pay.disabled = false; pay.textContent = "Pay " + money(q.total) + " and send"; });
        });
        payRow.appendChild(pay);
        card.appendChild(payRow);
        card.appendChild(el("small", "so-muted so-fine", "You'll pay securely on Stripe. Once paid, your order goes straight to the HarperLinks team."));
      }
    }
    paintSide();
    paint();
  }

  /* ---------- HQ: Website orders ---------- */
  var LABEL = { awaiting_payment: "Not paid yet", paid: "New, paid", building: "Building", delivered: "Live", cancelled: "Cancelled" };
  HL.pages.siteorders = {
    title: "Website orders",
    render: function () {
      var root = el("div", "so so-hq");
      return HL.api("/api/hq/site-requests").then(function (out) {
        var items = (out.items || []).sort(function (a, b) {
          var rank = { paid: 0, building: 1, awaiting_payment: 2, delivered: 3, cancelled: 4 };
          return (rank[a.status] - rank[b.status]) || (a.createdAt < b.createdAt ? 1 : -1);
        });
        var head = el("div", "so-head");
        head.appendChild(el("h1", "h3-date", "Website orders"));
        head.appendChild(el("p", "so-sub", "Copy the build prompt, make the repo, paste it into Claude, deploy, then add the links here and mark it live."));
        root.appendChild(head);
        root.appendChild(sec("Orders", items.filter(function (r) { return r.status === "paid"; }).length + " new"));
        if (!items.length) { var e = el("section", "h3-panel"); e.appendChild(el("p", "ss-empty", "No website orders yet.")); root.appendChild(e); }
        items.forEach(function (r) { root.appendChild(order(r)); });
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
    top.appendChild(el("em", "so-pillst " + r.status, LABEL[r.status] || r.status));
    top.appendChild(el("strong", null, money(r.quote && r.quote.totalAUD)));
    card.appendChild(top);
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
    acts.appendChild(copy); acts.appendChild(view); acts.appendChild(gh);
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
    var save = el("div", "so-row");
    function send(patch, msg) {
      return HL.post("/api/hq/site-requests/" + r.id, patch).then(function () { HL.toast(msg); HL.navigate(); })
        .catch(function (e) { HL.toast(e.message, true); });
    }
    var sv = el("button", "so-ghost", "Save");
    sv.type = "button";
    sv.addEventListener("click", function () { send({ repoUrl: repo.value.trim(), liveUrl: live.value.trim(), status: st.value }, "Saved"); });
    var dl = el("button", "cr-btn primary", r.status === "delivered" ? "Update live link" : "Mark delivered");
    dl.type = "button";
    dl.addEventListener("click", function () { send({ repoUrl: repo.value.trim(), liveUrl: live.value.trim(), status: "delivered" }, "Delivered. It now shows on their Website page."); });
    save.appendChild(sv); save.appendChild(dl);
    if (r.liveUrl) { var lv = el("a", "comp3-link", r.liveUrl.replace(/^https?:\/\//, "") + " ↗"); lv.href = r.liveUrl; lv.target = "_blank"; lv.rel = "noopener"; save.appendChild(lv); }
    card.appendChild(save);
    return card;
  }
})();
