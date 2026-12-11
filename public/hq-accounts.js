/* HQ → Customer Accounts (Dec 10 redesign).

   One card per customer, colour-coded by how they're doing, sortable from the
   top right. Clicking a card opens a manage panel with their money, credits,
   growth, team and activity, and every account action, so HQ can look after
   them without logging in as them. Data comes from /api/accounts, which now
   carries an `insight` per customer (src/account-insights.js). */
(function () {
  var STATUS = {
    "thriving":   { label: "Thriving",   cls: "st-thriving" },
    "good":       { label: "Doing fine", cls: "st-good" },
    "needs-help": { label: "Needs help", cls: "st-help" },
    "unused":     { label: "Not using it", cls: "st-unused" },
  };
  var SORTS = [
    ["best", "Best doing"], ["profit", "Most profit"], ["help", "Needs help first"],
    ["unused", "Not using it first"], ["growth", "Fastest growing"], ["credits", "Lowest credits"], ["newest", "Newest"], ["name", "Name A to Z"],
  ];
  var LOOK = { support: ["bubble", "#EF4444"], receptionist: ["bean", "#3E7BEA"], sales: ["flame", "#F59E0B"],
               social: ["sprout", "#22C55E"], web: ["star", "#E84393"], manager: ["gem", "#8B5CF6"] };

  var el = function (t, c, x) { return HL.el(t, c, x); };
  function money(n) { var v = Math.round((n || 0) * 100) / 100; return (v < 0 ? "-A$" : "A$") + Math.abs(v).toLocaleString("en-AU", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
  function num(n) { return (n || 0).toLocaleString("en-AU"); }
  function signed(p) { return (p > 0 ? "+" : "") + p + "%"; }
  function ago(iso) {
    if (!iso) return "never";
    var h = (Date.now() - new Date(iso).getTime()) / 3600000;
    if (h < 1) return "just now";
    if (h < 24) return Math.round(h) + "h ago";
    var d = Math.round(h / 24);
    return d === 1 ? "yesterday" : d + " days ago";
  }
  function spark(series, colour) {
    var s = series && series.length ? series : [0];
    var max = Math.max.apply(null, s.concat([1])), w = 120, h = 34, step = w / Math.max(1, s.length - 1);
    var pts = s.map(function (v, i) { return (i * step).toFixed(1) + "," + (h - 3 - (v / max) * (h - 6)).toFixed(1); }).join(" ");
    return '<svg class="hq-spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">' +
      '<polyline points="0,' + h + ' ' + pts + ' ' + w + ',' + h + '" fill="' + colour + '" opacity=".14" stroke="none"/>' +
      '<polyline points="' + pts + '" fill="none" stroke="' + colour + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>';
  }
  var TONE = { "thriving": "#22C55E", "good": "#3E7BEA", "needs-help": "#F59E0B", "unused": "#71717A" };

  HL.pages.accounts = {
    title: "Customer Accounts",
    render: function () {
      if (!HL.user || HL.user.role !== "admin") {
        return Promise.resolve(HL.emptyState("", "This page is for the HarperLinks team."));
      }
      return Promise.all([
        HL.api("/api/accounts"),
        HL.api("/api/plans").catch(function () { return null; }),
      ]).then(function (both) {
        var catalog = both[1] || { plans: [], defaultPlan: "starter" };
        var PLAN_LABEL = {}, PLAN_NAME = {};
        catalog.plans.forEach(function (p) { PLAN_LABEL[p.id] = p.name + " · A$" + p.priceAUD; PLAN_NAME[p.id] = p.name; });
        var DEFAULT_PLAN = catalog.defaultPlan;
        var customers = both[0].filter(function (u) { return u.role !== "admin"; });
        var root = el("div", "hx hx-hq");
        var view = localStorage.getItem("hx-view") || "applying";
        var applicants = [], statuses = [], offer = null, appFilter = "all", query = "", loaded = false;

        /* ---- the two sections ---- */
        var head = el("div", "hx-head");
        var seg = el("div", "hx-seg");
        var segApp = el("button", "", ""), segCus = el("button", "", "");
        segApp.type = segCus.type = "button";
        seg.appendChild(segApp); seg.appendChild(segCus);
        head.appendChild(seg);
        var tools = el("div", "hx-tools");
        var search = HL.input("Search name, business, HL number…"); search.className += " hx-search"; search.type = "search";
        search.addEventListener("input", function () { query = search.value.trim().toLowerCase(); paint(); });
        tools.appendChild(search);
        var addBtn = el("button", "hx-btn primary", "New customer");
        addBtn.addEventListener("click", function () { newCustomer(catalog, DEFAULT_PLAN); });
        tools.appendChild(addBtn);
        head.appendChild(tools);
        root.appendChild(head);

        /* ---- real numbers only ---- */
        var kpis = el("div", "hx-kpis");
        root.appendChild(kpis);
        var paid = 0, cost = 0;
        customers.forEach(function (u) { if (u.insight) { paid += u.insight.money.revenue; cost += u.insight.money.aiCost; } });
        function paintKpis() {
          var live = applicants.filter(function (a) { return !a.released; });
          var fresh = live.filter(function (a) { return a.status === "new"; }).length;
          kpis.innerHTML = "";
          [["Applying", loaded ? String(live.length) : "…", !loaded ? "" : fresh ? fresh + " new" : live.length ? "all followed up" : "nobody yet"],
           ["Launch spots left", !loaded ? "…" : offer ? String(offer.spotsLeft) : "0", !loaded ? "" : offer ? "at " + offer.percent + "% off for life" : "all claimed"],
           ["Customers", String(customers.length), customers.filter(function (u) { return u.lastPaidAt; }).length + " paying"],
           ["Paid this month", money(paid), "real Stripe payments"],
           ["AI cost this month", money(cost), "across all customers"]].forEach(function (k) {
            var d = el("div", "hx-kpi");
            d.appendChild(el("span", "hx-kl", k[0])); d.appendChild(el("b", "hx-kv", k[1])); d.appendChild(el("span", "hx-ks", k[2]));
            kpis.appendChild(d);
          });
        }

        var body = el("div", "hx-body");
        root.appendChild(body);

        function paint() {
          var live = applicants.filter(function (a) { return !a.released; }).length;
          segApp.innerHTML = "Applying <span>" + live + "</span>";
          segCus.innerHTML = "Customers <span>" + customers.length + "</span>";
          segApp.className = view === "applying" ? "on" : ""; segCus.className = view === "customers" ? "on" : "";
          paintKpis();
          body.innerHTML = "";
          if (view === "applying") paintApplying(); else paintCustomers();
        }
        segApp.addEventListener("click", function () { view = "applying"; localStorage.setItem("hx-view", view); paint(); });
        segCus.addEventListener("click", function () { view = "customers"; localStorage.setItem("hx-view", view); paint(); });

        function matches(txt) { return !query || String(txt).toLowerCase().indexOf(query) >= 0; }
        var SLABEL = { "new": "New", contacted: "Contacted", approved: "Approved", onboarded: "Onboarded", declined: "Declined", removed: "Removed" };

        /* ---- Applying: everyone who claimed a launch spot ---- */
        function paintApplying() {
          var chips = el("div", "hx-chips");
          ["all"].concat(statuses).concat(["removed"]).forEach(function (s) {
            var n = applicants.filter(function (a) { return s === "all" ? !a.released : a.status === s; }).length;
            if (s === "removed" && !n) return;
            var b = el("button", "hx-chip" + (appFilter === s ? " on" : "") + " s-" + s);
            b.type = "button"; b.innerHTML = (s === "all" ? "" : "<i></i>") + (s === "all" ? "All" : SLABEL[s]) + " <span>" + n + "</span>";
            b.addEventListener("click", function () { appFilter = s; paint(); });
            chips.appendChild(b);
          });
          body.appendChild(chips);

          var list = applicants.filter(function (a) {
            var okStatus = appFilter === "all" ? !a.released : a.status === appFilter;
            var d = a.details || {};
            return okStatus && matches([a.clientNo, a.name, a.email, d.company, d.description, d.phone].join(" "));
          });
          if (!applicants.length) {
            body.appendChild(el("div", "hx-empty", "Nobody has applied yet. When someone claims a launch spot on harperlinks.com they appear here with their client number and everything they told us."));
            return;
          }
          if (!list.length) { body.appendChild(el("div", "hx-empty", "Nobody here right now.")); return; }
          var table = el("div", "hx-table hx-atable");
          var hd = el("div", "hx-tr hx-th");
          ["Applicant", "Client no.", "Where they're up to", "Launch price", "Applied", ""].forEach(function (h) { hd.appendChild(el("span", null, h)); });
          table.appendChild(hd);
          list.forEach(function (a) { table.appendChild(appRow(a)); });
          body.appendChild(table);
        }

        var SDOT = { "new": "#3E7BEA", contacted: "#F59E0B", approved: "#8B5CF6", onboarded: "#22C55E", declined: "#8E8E93", removed: "#C7C7CC" };
        var SNEXT = { "new": "Waiting on Harper's welcome", contacted: "Ready for you to approve", approved: "Waiting for launch", onboarded: "Has an account", declined: "You declined them", removed: "Taken off the list" };
        function statusEl(a, cls) {
          var p = el("div", "hx-chealth" + (cls ? " " + cls : ""));
          p.style.setProperty("--dot", SDOT[a.status] || "#8E8E93");
          p.innerHTML = "<i></i><span>" + HL.esc(SLABEL[a.status] || a.status) + "</span>" + (cls ? "" : "<small class='plain'>" + HL.esc(SNEXT[a.status] || "") + "</small>");
          return p;
        }

        // One line per applicant. Click it to open them in the middle of the screen.
        function appRow(a) {
          var d = a.details || {};
          var r = el("div", "hx-tr hx-row" + (a.released ? " off" : ""));
          r.tabIndex = 0;
          var who = el("div", "hx-cwho");
          who.appendChild(el("span", "hx-av", (a.name || a.email || "?").charAt(0).toUpperCase()));
          var wt = el("div", "hx-who");
          wt.appendChild(el("b", null, a.name || a.email));
          wt.appendChild(el("span", null, bizName(d) || a.email));
          who.appendChild(wt);
          r.appendChild(who);
          r.appendChild(el("div", "hx-cno", a.clientNo || "—"));
          r.appendChild(statusEl(a));
          r.appendChild(el("div", "hx-cdim", a.percent ? a.percent + "% off for life" : "—"));
          r.appendChild(el("div", "hx-cdim", ago(a.at)));
          r.appendChild(el("div", "hx-chev", "›"));
          r.addEventListener("click", function () { openApplicant(a); });
          r.addEventListener("keydown", function (ev) { if (ev.key === "Enter") openApplicant(a); });
          return r;
        }
        function bizName(d) { var b = String(d.company || "").trim(); return /^(https?:\/\/|www\.)/i.test(b) ? "" : b; }

        var openNo = null;
        function openApplicant(a) {
          document.querySelectorAll(".hq-shade.hx-app").forEach(function (x) { x.remove(); });
          openNo = a.clientNo;
          var d = a.details || {};
          var path = "/api/hq/applicants/" + encodeURIComponent(a.clientNo);
          var shade = el("div", "hq-shade hx-center-shade hx-app");
          var panel = el("div", "hx-center");
          panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "true");
          function close() { openNo = null; shade.remove(); document.removeEventListener("keydown", esc); }
          function esc(ev) { if (ev.key === "Escape" && !document.querySelector("#modal .hx-accept")) close(); }
          document.addEventListener("keydown", esc);
          shade.addEventListener("click", function (ev) { if (ev.target === shade) close(); });

          var head = el("div", "hx-mhead");
          head.appendChild(el("span", "hx-av big", (a.name || a.email || "?").charAt(0).toUpperCase()));
          var hw = el("div", "hx-who");
          hw.appendChild(el("b", null, a.name || a.email));
          hw.appendChild(el("span", null, (a.clientNo ? a.clientNo + " · " : "") + a.email));
          head.appendChild(hw);
          head.appendChild(statusEl(a, "pill"));
          var x = el("button", "hx-x", "×"); x.setAttribute("aria-label", "Close"); x.addEventListener("click", close);
          head.appendChild(x);
          panel.appendChild(head);
          var body2 = el("div", "hx-mbody");
          panel.appendChild(body2);

          // Quick actions
          var qa = el("div", "hx-qa");
          if (!a.released && a.status !== "declined" && a.status !== "onboarded") {
            var ap = el("button", "hx-btn primary", a.acceptedEmailAt ? "Send You're in again" : "Approve and email them");
            ap.addEventListener("click", function () { openAccept(a); });
            qa.appendChild(ap);
          }
          var mail = el("a", "hx-btn", "Email them"); mail.href = "mailto:" + a.email; qa.appendChild(mail);
          if (d.phone) { var call = el("a", "hx-btn", "Call"); call.href = "tel:" + d.phone.replace(/[^\d+]/g, ""); qa.appendChild(call); }
          if (!a.released) {
            var dec = el("button", "hx-btn", a.status === "declined" ? "Undo decline" : "Decline");
            dec.addEventListener("click", function () {
              var undo = a.status === "declined";
              if (!undo && !window.confirm("Decline " + a.clientNo + " (" + (a.name || a.email) + ")? No email is sent. You can undo this.")) return;
              HL.post(path, { status: undo ? "undecline" : "declined" })
                .then(function () { HL.toast(a.clientNo + (undo ? " is back in the list" : " declined")); reload(); })
                .catch(function (e) { HL.toast(e.message, true); });
            });
            qa.appendChild(dec);
          }
          body2.appendChild(qa);

          // Where they're up to
          if (!a.released) {
            var when = function (t) { return t ? new Date(t).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : ""; };
            var stages = [
              ["Applied", a.at, "Filled in the form"],
              ["Contacted", a.welcomedAt, a.welcomedAt ? "Harper emailed a welcome" : "Harper emails them when they apply"],
              ["Approved", a.acceptedEmailAt, a.acceptedEmailAt ? "You're in email sent" : "When you send the You're in email"],
              ["Onboarded", a.onboardedAt, a.onboardedAt ? "Has a HarperLinks account" : "When they have an account"],
            ];
            var box = el("div", "hx-tile");
            box.appendChild(el("span", "hx-fl", a.status === "declined" ? "Declined" : "Where they're up to"));
            var tl = el("div", "hx-tl" + (a.status === "declined" ? " off" : ""));
            stages.forEach(function (st, i) {
              var done = !!st[1] || (i === 1 && ["contacted", "approved", "onboarded"].indexOf(a.status) >= 0) || (i === 2 && ["approved", "onboarded"].indexOf(a.status) >= 0) || (i === 3 && a.status === "onboarded");
              var item = el("div", "hx-tl-i" + (done ? " done" : ""));
              item.innerHTML = "<i></i><b>" + st[0] + "</b><span>" + HL.esc(st[1] ? when(st[1]) : st[2]) + "</span>" + (st[1] ? "<small>" + HL.esc(st[2]) + "</small>" : "");
              tl.appendChild(item);
            });
            box.appendChild(tl);
            body2.appendChild(box);
          } else {
            var gone = el("div", "hx-attn");
            gone.appendChild(el("div", "hx-attn-h", "Removed"));
            gone.appendChild(el("div", "hx-attn-i", "Removed " + ago(a.released) + ". Their spot went back to the next person."));
            body2.appendChild(gone);
          }

          // Four tiles: business, contact, price, what they want
          var tiles = el("div", "hx-tiles");
          function tile(label, big, sub, html) {
            var t = el("div", "hx-tile"); t.appendChild(el("span", "hx-fl", label));
            if (big) t.appendChild(el("b", "small", big));
            if (html) { var h = el("div", "hx-tv"); h.innerHTML = html; t.appendChild(h); }
            if (sub) t.appendChild(el("span", "hx-ks", sub));
            tiles.appendChild(t);
          }
          tile("Business", bizName(d) || "No name given", null, d.description ? HL.esc(d.description) : "<em>They didn't say what they do</em>");
          var site = d.website && d.website !== "none yet" ? (/^https?:/i.test(d.website) ? d.website : "https://" + d.website) : "";
          tile("Contact", null, d.verifiedBy ? "Email checked " + (d.verifiedBy === "sms" ? "by text" : "by code") : null,
            '<a href="mailto:' + HL.esc(a.email) + '">' + HL.esc(a.email) + "</a><br>" +
            (d.phone ? '<a href="tel:' + HL.esc(d.phone.replace(/[^\d+]/g, "")) + '">' + HL.esc(d.phone) + "</a>" : "<em>No phone</em>") + "<br>" +
            (site ? '<a href="' + HL.esc(site) + '" target="_blank" rel="noopener">' + HL.esc(d.website.replace(/^https?:\/\//, "").replace(/\/$/, "")) + "</a>" : "<em>" + (d.website ? "No website yet" : "No website given") + "</em>"));
          tile("Launch price", a.percent ? a.percent + "% off for life" : "Standard price", (a.tier === "founding" ? "Founding member" : a.tier ? "Early member" : "") + " · applied " + new Date(a.at).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }));
          tile("Wants help with", null, d.extra ? "Also said: " + d.extra : null,
            (d.needs || []).length ? d.needs.map(function (n) { return '<span class="hx-tag">' + HL.esc(n) + "</span>"; }).join(" ") : "<em>Didn't pick anything</em>");
          body2.appendChild(tiles);

          // Notes
          var notes = el("div", "hx-tile");
          notes.appendChild(el("span", "hx-fl", "Notes"));
          if (!(a.notes || []).length) notes.appendChild(el("span", "hx-ks", "No notes yet."));
          (a.notes || []).slice().reverse().forEach(function (n) {
            var r = el("div", "hx-nline"); r.appendChild(el("p", null, n.text)); r.appendChild(el("time", null, ago(n.at))); notes.appendChild(r);
          });
          var nf = el("form", "hx-noteform");
          var ni = HL.input("Add a note, e.g. called, wants a demo Tuesday");
          var nb = el("button", "hx-btn", "Add note"); nb.type = "submit";
          nf.appendChild(ni); nf.appendChild(nb);
          nf.addEventListener("submit", function (ev) {
            ev.preventDefault(); if (!ni.value.trim()) return;
            HL.post(path, { note: ni.value }).then(reload).catch(function (e) { HL.toast(e.message, true); });
          });
          notes.appendChild(nf);
          body2.appendChild(notes);

          if (!a.released) {
            var rm = el("button", "hx-link danger", "Remove from list");
            rm.addEventListener("click", function () {
              if (!window.confirm("Remove " + a.clientNo + " (" + (a.name || a.email) + ") from the list? Their launch spot goes back to the next person. Their details stay here under Removed.")) return;
              HL.api(path, { method: "DELETE" }).then(function () { HL.toast(a.clientNo + " removed"); reload(); })
                .catch(function (e) { HL.toast(e.message, true); });
            });
            body2.appendChild(rm);
          }

          shade.appendChild(panel);
          document.body.appendChild(shade);
          requestAnimationFrame(function () { shade.classList.add("in"); });
        }

        function reload() {
          return Promise.all([
            HL.api("/api/hq/applicants"),
            HL.api("/api/public/launch-offer").catch(function () { return {}; }),
          ]).then(function (r) {
            applicants = r[0].applicants || []; statuses = r[0].statuses || []; offer = r[1] && r[1].offer; loaded = true;
            paint();
            var again = openNo && applicants.find(function (x) { return x.clientNo === openNo; });
            if (again) openApplicant(again);
          }).catch(function (e) { body.innerHTML = ""; body.appendChild(el("div", "hx-empty", "Couldn't load applicants: " + e.message)); });
        }

        /* ---- Customers: people already on HarperLinks ---- */
        function paintCustomers() {
          var claimWrap = el("div");
          body.appendChild(claimWrap);
          paintClaims(claimWrap, PLAN_LABEL);

          var bar = el("div", "hx-bar");
          var chips = el("div", "hx-chips");
          [["all", "All"], ["thriving", "Thriving"], ["good", "Doing fine"], ["needs-help", "Needs help"], ["unused", "Not using it"]].forEach(function (f) {
            var n = customers.filter(function (u) { return f[0] === "all" || (u.insight && u.insight.status === f[0]); }).length;
            if (f[0] !== "all" && !n) return;
            var b = el("button", "hx-chip h-" + f[0] + (filter === f[0] ? " on" : "")); b.type = "button";
            b.innerHTML = (f[0] === "all" ? "" : "<i></i>") + HL.esc(f[1]) + " <span>" + n + "</span>";
            b.addEventListener("click", function () { filter = f[0]; paint(); });
            chips.appendChild(b);
          });
          bar.appendChild(chips);
          var sortWrap = el("label", "hx-sort");
          sortWrap.appendChild(el("span", null, "Sort"));
          var sortSel = document.createElement("select");
          SORTS.forEach(function (s) { var o = document.createElement("option"); o.value = s[0]; o.textContent = s[1]; if (s[0] === sortBy) o.selected = true; sortSel.appendChild(o); });
          sortSel.addEventListener("change", function () { sortBy = sortSel.value; localStorage.setItem("hq-sort", sortBy); paint(); });
          sortWrap.appendChild(sortSel);
          bar.appendChild(sortWrap);
          body.appendChild(bar);

          if (!customers.length) { body.appendChild(el("div", "hx-empty", "No customers yet. When an applicant signs up and pays, create their account with New customer.")); return; }
          var list = sorted().filter(function (u) { return matches([u.name, u.email, u.accountId].join(" ")); });
          if (!list.length) { body.appendChild(el("div", "hx-empty", "Nobody here right now.")); return; }
          var table = el("div", "hx-table");
          var hd = el("div", "hx-tr hx-th");
          ["Customer", "Plan", "How they're doing", "Credits left", "Profit", "Last active", ""].forEach(function (h) { hd.appendChild(el("span", null, h)); });
          table.appendChild(hd);
          list.forEach(function (u) { table.appendChild(row(u)); });
          body.appendChild(table);
        }

        var sortBy = localStorage.getItem("hq-sort") || "best";
        var filter = "all";
        function sorted() {
          var rank = { "needs-help": 0, "unused": 1, "good": 2, "thriving": 3 };
          var list = customers.filter(function (u) { return filter === "all" || (u.insight && u.insight.status === filter); });
          var I = function (u) { return u.insight || { score: 0, money: { profit: 0 }, growth: { pct: 0 }, status: "unused" }; };
          var cmp = {
            best: function (a, b) { return I(b).score - I(a).score; },
            profit: function (a, b) { return I(b).money.profit - I(a).money.profit; },
            help: function (a, b) { return rank[I(a).status] - rank[I(b).status] || I(a).score - I(b).score; },
            unused: function (a, b) { return (I(b).status === "unused") - (I(a).status === "unused") || I(a).score - I(b).score; },
            growth: function (a, b) { return I(b).growth.pct - I(a).growth.pct; },
            credits: function (a, b) { return ((a.credits && a.credits.balance) || 0) - ((b.credits && b.credits.balance) || 0); },
            newest: function (a, b) { return new Date(b.createdAt || 0) - new Date(a.createdAt || 0); },
            name: function (a, b) { return String(a.name).localeCompare(String(b.name)); },
          }[sortBy] || function () { return 0; };
          return list.slice().sort(cmp);
        }
        function draw() { paint(); reload(); }

        // One line per customer. Click it to open their account in the middle of the screen.
        function row(u) {
          var i = u.insight;
          var st = i ? i.status : "unused";
          var r = el("div", "hx-tr hx-row" + (u.disabled ? " off" : ""));
          r.tabIndex = 0;
          var who = el("div", "hx-cwho");
          who.appendChild(el("span", "hx-av", (u.name || "?").charAt(0).toUpperCase()));
          var wt = el("div", "hx-who");
          wt.appendChild(el("b", null, u.name + (u.disabled ? " (disabled)" : "")));
          wt.appendChild(el("span", null, u.email));
          who.appendChild(wt);
          r.appendChild(who);
          var plan = el("div", "hx-cplan");
          plan.appendChild(el("b", null, PLAN_NAME[u.plan] || PLAN_NAME[DEFAULT_PLAN] || "Plan"));
          var sv0 = u.service;
          plan.appendChild(el("span", sv0 && sv0.steps && sv0.stepsDone < sv0.steps ? "hx-setup-sub" : null,
            sv0 && sv0.steps && sv0.stepsDone < sv0.steps ? "Setup " + sv0.stepsDone + "/" + sv0.steps : cap(u.planStatus || "trial")));
          r.appendChild(plan);
          var hp = el("div", "hx-chealth h-" + st);
          hp.innerHTML = "<i></i><span>" + HL.esc(STATUS[st].label) + "</span>" + (i && i.problems.length ? "<small>" + HL.esc(i.problems[0]) + "</small>" : "");
          r.appendChild(hp);
          var cw = el("div", "hx-ccred");
          if (i) {
            var cr = i.credits, left = Math.max(0, cr.balance), pct = cr.allowance ? Math.min(1, left / cr.allowance) : 1;
            cw.appendChild(el("b", null, num(left)));
            var tr = el("div", "hx-track"); var fl = el("i", pct < 0.1 ? "bad" : pct < 0.25 ? "warn" : "ok"); fl.style.width = Math.round(pct * 100) + "%"; tr.appendChild(fl);
            cw.appendChild(tr);
          } else cw.appendChild(el("span", "hx-dim", "—"));
          r.appendChild(cw);
          var lp = i && i.money.lifetime;
          r.appendChild(el("div", "hx-cnum" + (lp && lp.profit < 0 ? " neg" : ""), lp ? money(lp.profit) : "—"));
          r.appendChild(el("div", "hx-cdim", i && i.activity.lastActive ? ago(i.activity.lastActive) : "Never"));
          r.appendChild(el("div", "hx-chev", "›"));
          r.addEventListener("click", function () { openManage(u); });
          r.addEventListener("keydown", function (ev) { if (ev.key === "Enter") openManage(u); });
          return r;
        }
        function cap(t) { t = String(t || ""); return t.charAt(0).toUpperCase() + t.slice(1); }

        /* ---- manage panel ---- */
        function openManage(u) {
          var i = u.insight;
          var st = i ? i.status : "unused";
          var shade = el("div", "hq-shade hx-center-shade");
          var panel = el("div", "hx-center");
          panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "true");
          function close() { shade.remove(); document.removeEventListener("keydown", esc); }
          function esc(ev) {
            if (ev.key !== "Escape") return;
            var pop = document.getElementById("modalBackdrop");
            if (pop && !pop.hidden) return; // a pop-up is open on top; let it close first
            if (wiz) { closeWizard(); return; }
            close();
          }
          document.addEventListener("keydown", esc);
          shade.addEventListener("click", function (ev) { if (ev.target === shade) close(); });

          var head = el("div", "hx-mhead");
          head.appendChild(el("span", "hx-av big", (u.name || "?").charAt(0).toUpperCase()));
          var hw = el("div", "hx-who");
          hw.appendChild(el("b", null, u.name));
          hw.appendChild(el("span", null, u.email));
          head.appendChild(hw);
          var pill = el("span", "hx-chealth h-" + st); pill.innerHTML = "<i></i><span>" + HL.esc(STATUS[st].label) + "</span>";
          head.appendChild(pill);
          var x = el("button", "hx-x", "×"); x.setAttribute("aria-label", "Close"); x.addEventListener("click", close);
          head.appendChild(x);
          panel.appendChild(head);

          var body = el("div", "hx-mbody");
          panel.appendChild(body);

          // ---- Setup: the step-by-step walkthrough for this customer ----
          var setupCard = el("div", "hx-setup");
          body.appendChild(setupCard);
          var svcState = null, wiz = null;
          function svc(payload) { return HL.post("/api/accounts/" + u.accountId + "/service", payload); }
          function loadSvc() { return HL.api("/api/accounts/" + u.accountId + "/service").then(function (x) { svcState = x; paintSetupCard(); return x; }); }
          function paintSetupCard() {
            var c = svcState.checklist, done = c.filter(function (i) { return i.done; }).length;
            setupCard.innerHTML = "";
            setupCard.classList.toggle("done", done === c.length);
            var top = el("div", "hx-setup-top");
            var tx = el("div");
            tx.appendChild(el("b", null, done === c.length ? "Setup finished" : "Set up their account"));
            var nextItem = c.find(function (i) { return !i.done; });
            tx.appendChild(el("span", null, done + " of " + c.length + " steps done" + (nextItem ? " · next: " + nextItem.label : "") + (svcState.setupDue && done < c.length ? " · due " + HL.fmtWhen(svcState.setupDue) : "")));
            top.appendChild(tx);
            var go = el("button", "hx-btn primary", done === 0 ? "Start setup" : done === c.length ? "Review steps" : "Continue setup");
            go.addEventListener("click", function () { openWizard(nextItem ? c.indexOf(nextItem) : 0); });
            top.appendChild(go);
            setupCard.appendChild(top);
            var bar = el("div", "hx-track"); var f = el("i", "ok"); f.style.width = Math.round(done / c.length * 100) + "%"; bar.appendChild(f);
            setupCard.appendChild(bar);
          }
          loadSvc().catch(function () { setupCard.remove(); });

          function closeWizard() { if (wiz) { wiz.remove(); wiz = null; } body.style.display = ""; loadSvc(); }
          function openWizard(at) {
            if (wiz) wiz.remove();
            body.style.display = "none";
            wiz = el("div", "hx-mbody hx-wiz");
            panel.appendChild(wiz);
            var idx = at;
            function draw() {
              var c = svcState.checklist, step = c[idx];
              var done = c.filter(function (i) { return i.done; }).length;
              wiz.innerHTML = "";
              var back = el("button", "hx-link", "← Back to " + (u.name || "account"));
              back.addEventListener("click", closeWizard);
              wiz.appendChild(back);

              var prog = el("div", "hx-wprog");
              prog.appendChild(el("span", null, done + " of " + c.length + " done"));
              var dots = el("div", "hx-sdots");
              c.forEach(function (it, i) {
                var d = el("button", "hx-sdot" + (it.done ? " done" : "") + (i === idx ? " on" : ""), it.done ? "✓" : String(i + 1));
                d.title = it.label; d.type = "button";
                d.addEventListener("click", function () { idx = i; draw(); });
                dots.appendChild(d);
              });
              prog.appendChild(dots);
              wiz.appendChild(prog);

              var card = el("div", "hx-scard" + (step.done ? " done" : ""));
              card.appendChild(el("span", "hx-fl", "Step " + (idx + 1) + " of " + c.length + (step.done ? " · done" + (step.at ? " " + ago(step.at) : "") : "")));
              card.appendChild(el("h3", null, step.label));
              card.appendChild(el("p", null, step.help || ""));
              var area = el("div", "hx-step-do");
              stepAction(step, area, refresh);
              if (area.childNodes.length) card.appendChild(area);
              if (step.auto) card.appendChild(el("span", "hx-ks", step.done ? "This ticked itself." : "This ticks itself once it's done."));
              wiz.appendChild(card);

              var foot = el("div", "hx-wfoot");
              var prev = el("button", "hx-btn", "Back"); prev.disabled = idx === 0;
              prev.addEventListener("click", function () { if (idx > 0) { idx--; draw(); } });
              foot.appendChild(prev);
              var sp = el("span"); sp.style.flex = "1"; foot.appendChild(sp);
              if (step.done && !step.auto) {
                var undo = el("button", "hx-link", "Mark not done");
                undo.addEventListener("click", function () { svc({ action: "tick", item: step.id, done: false }).then(function (x) { svcState = x; draw(); }).catch(function (e) { HL.toast(e.message, true); }); });
                foot.appendChild(undo);
              }
              if (!step.done && idx < c.length - 1) {
                var skip = el("button", "hx-btn", "Skip for now");
                skip.addEventListener("click", function () { idx++; draw(); });
                foot.appendChild(skip);
              }
              var main = el("button", "hx-btn primary", step.done ? (idx < c.length - 1 ? "Next step" : "Finish") : "Done, next step");
              main.addEventListener("click", function () {
                function advance() {
                  var nx = svcState.checklist.findIndex(function (it, i) { return i > idx && !it.done; });
                  if (nx < 0) nx = svcState.checklist.findIndex(function (it) { return !it.done; });
                  if (nx < 0) { HL.toast("Setup finished for " + u.name); closeWizard(); return; }
                  idx = nx; draw();
                }
                if (step.done) return advance();
                main.disabled = true;
                svc({ action: "tick", item: step.id, done: true }).then(function (x) { svcState = x; advance(); })
                  .catch(function (e) { main.disabled = false; HL.toast(e.message, true); });
              });
              foot.appendChild(main);
              wiz.appendChild(foot);
            }
            function refresh() { return loadSvc().then(draw); }
            draw();
          }

          // What HQ can do right inside each step.
          function stepAction(step, area, refresh) {
            function b(label, cls, fn) { var x = el("button", "hx-btn" + (cls ? " " + cls : ""), label); x.type = "button"; x.addEventListener("click", function () { fn(x); }); area.appendChild(x); return x; }
            function a(label, href, cls) { var x = el("a", "hx-btn" + (cls ? " " + cls : ""), label); x.href = href; if (/^http/.test(href)) { x.target = "_blank"; x.rel = "noopener"; } area.appendChild(x); return x; }
            function line(t, cls) { var x = el("div", "hx-step-line" + (cls ? " " + cls : ""), t); area.appendChild(x); return x; }
            var first = (u.name || "").split(" ")[0] || "there";
            var loginBtn = function () { b("Log in as them", "primary", function (x) { logInAs(u, x); }); };
            switch (step.action) {
              case "email-kickoff":
                a("Write the kick-off email", "mailto:" + encodeURIComponent(u.email) + "?subject=" + encodeURIComponent("Getting your HarperLinks team ready") + "&body=" + encodeURIComponent(
                  "Hi " + first + ",\n\nWelcome to HarperLinks! To get your AI team set up, could you send us:\n\n" +
                  "1. Your logo\n2. A few photos of your work or business\n3. Your services and prices\n4. Your opening hours\n5. The area you cover\n\nJust reply to this email with them.\n\nThanks,\nStone & Terry\nHarperLinks"), "primary");
                line("Opens your email app with the request already written.");
                break;
              case "login":
                if (step.id === "profile") line("Their profile is " + (svcState.profilePct || 0) + "% full.", (svcState.profilePct || 0) >= 80 ? "good" : "");
                loginBtn();
                line("You'll be in their dashboard as them. Come back here after to tick it off.");
                break;
              case "team":
                var i = u.insight;
                if (!i) { line("Their team isn't loaded."); break; }
                var tg = el("div", "hq-team"); area.appendChild(tg);
                i.team.forEach(function (e) {
                  var m = el("button", "hq-mate" + (e.enabled ? " on" : "")); m.type = "button";
                  var face = el("span", "hq-face"); if (window.HLChars && LOOK[e.id]) face.innerHTML = HLChars.svg(LOOK[e.id][0], LOOK[e.id][1]);
                  m.appendChild(face);
                  var tx = el("span", "hq-mt"); tx.appendChild(el("b", null, e.name)); tx.appendChild(el("span", null, e.enabled ? "On" : "Off")); m.appendChild(tx);
                  m.addEventListener("click", function () {
                    m.disabled = true;
                    HL.post("/api/accounts/" + u.accountId + "/manage", { action: "teammate", id: e.id, enabled: !e.enabled }).then(function () {
                      e.enabled = !e.enabled; refresh();
                    }).catch(function (err) { m.disabled = false; HL.toast(err.message, true); });
                  });
                  tg.appendChild(m);
                });
                break;
              case "publishing":
                line(u.ghlConnected ? "Publishing is connected." : u.ghlConfigured ? "Publishing is saved but not working." : "Publishing isn't connected yet.", u.ghlConnected ? "good" : "warn");
                b(u.ghlConfigured ? "Reconnect publishing" : "Connect publishing", u.ghlConnected ? "" : "primary", function () { connectGhl(u); });
                if (u.ghlConfigured) b("Open their socials", "", function () { openSocials(u); });
                break;
              case "github":
                var g = svcState.github || {};
                if (g.repo) line("Connected to " + g.repo + " (" + (g.branch || "main") + ")", "good");
                var row = el("div", "hx-step-form"); area.appendChild(row);
                var repo = HL.input("owner/repo"); repo.value = g.repo || "";
                var br = HL.input("branch"); br.value = g.branch || "main"; br.style.maxWidth = "110px";
                var dir = HL.input("folder (optional)"); dir.value = g.dir || ""; dir.style.maxWidth = "150px";
                [repo, br, dir].forEach(function (n) { row.appendChild(n); });
                var save = el("button", "hx-btn primary", g.repo ? "Save" : "Connect"); row.appendChild(save);
                save.addEventListener("click", function () {
                  save.disabled = true;
                  svc({ action: "repo", repo: repo.value, branch: br.value, dir: dir.value }).then(function () { HL.toast("Repo connected"); refresh(); })
                    .catch(function (e) { save.disabled = false; HL.toast(e.message, true); });
                });
                break;
              case "sync":
                var gh = svcState.github || {};
                if (!gh.repo) { line("Connect their GitHub repo in the step before first.", "warn"); break; }
                var ls = gh.lastSync;
                line(ls ? (ls.ok ? "Live: " + ls.commit + " · " + ls.files + " files · " + HL.fmtWhen(ls.at) : "Last sync failed: " + ls.error) : "Not synced yet.", ls && ls.ok ? "good" : ls ? "warn" : "");
                b("Sync from GitHub", "primary", function (x) {
                  x.disabled = true; x.textContent = "Syncing…";
                  svc({ action: "sync" }).then(function () { HL.toast("Site updated from GitHub"); refresh(); })
                    .catch(function (e) { x.disabled = false; x.textContent = "Sync from GitHub"; HL.toast(e.message, true); });
                });
                a("View their site", "/site/" + u.accountId + "/");
                break;
              case "email-handover":
                a("Write the handover email", "mailto:" + encodeURIComponent(u.email) + "?subject=" + encodeURIComponent("Your HarperLinks team is ready") + "&body=" + encodeURIComponent(
                  "Hi " + first + ",\n\nYour HarperLinks account is all set up.\n\n" +
                  "Log in: https://app.harperlinks.com (with " + u.email + ")\n\n" +
                  "What your team is doing for you:\n- Writing and posting your social media\n- Answering enquiries and website chats\n- Taking bookings into your calendar\n\n" +
                  "Everything they do shows on your Home page, and anything that needs you lands in your inbox there.\n\n" +
                  "Any questions, just reply to this email or write to harperlinksteam@gmail.com.\n\nStone & Terry\nHarperLinks"), "primary");
                line("Opens your email app with the handover already written. Change anything before you send it.");
                break;
              default: break;
            }
          }

          // Quick actions
          var qa = el("div", "hx-qa");
          function qbtn(label, fn, cls) { var b = el("button", "hx-btn" + (cls ? " " + cls : ""), label); b.addEventListener("click", function () { fn(b); }); qa.appendChild(b); }
          qbtn("Log in as", function (b) { logInAs(u, b); }, "primary");
          qbtn("Change plan", function () { changePlan(u, catalog, PLAN_LABEL, DEFAULT_PLAN); });
          qbtn("Reset password", function () { resetPw(u); });
          body.appendChild(qa);

          // What needs doing
          var todo = [];
          if (i) i.problems.forEach(function (t) { todo.push(t); });
          var sv = u.service;
          if (sv && sv.offline) todo.push("Website and AI buddy are offline");
          else if (sv && sv.cancel) todo.push("Cancelled. Site goes offline " + HL.fmtWhen(sv.cancel.offlineFrom));
          if (u.disabled) todo.push("Account is disabled. They can't sign in.");
          var att = el("div", "hx-attn" + (todo.length ? "" : " ok"));
          att.appendChild(el("div", "hx-attn-h", todo.length ? "Needs doing" : "All good"));
          if (todo.length) todo.forEach(function (t) { att.appendChild(el("div", "hx-attn-i", t)); });
          else att.appendChild(el("div", "hx-attn-i", i && i.wins.length ? i.wins[0] : "Nothing to fix right now."));
          body.appendChild(att);

          // Four simple tiles
          var tiles = el("div", "hx-tiles");
          function tile(label, big, sub, extra) {
            var t = el("div", "hx-tile"); t.appendChild(el("span", "hx-fl", label)); t.appendChild(el("b", null, big));
            if (extra) t.appendChild(extra);
            if (sub) t.appendChild(el("span", "hx-ks", sub));
            tiles.appendChild(t);
          }
          var planObj = (catalog.plans || []).find(function (p) { return p.id === (u.plan || DEFAULT_PLAN); });
          tile("Plan", PLAN_NAME[u.plan] || PLAN_NAME[DEFAULT_PLAN] || "Plan", (planObj ? "A$" + planObj.priceAUD + "/month · " : "") + cap(u.planStatus || "trial"));
          var next = u.lastPaidAt && (u.planStatus === "active") ? new Date(new Date(u.lastPaidAt).setMonth(new Date(u.lastPaidAt).getMonth() + 1)) : null;
          var L = i && i.money.lifetime;
          var payN = L ? L.payments : (u.payments || []).length;
          tile("Paid us in total", u.lastPaidAt ? money(L ? L.paid : u.lastPaidAUD) : "Nothing paid yet",
            u.lastPaidAt ? payN + (payN === 1 ? " payment" : " payments") + " · last " + money(u.lastPaidAUD) + " " + ago(u.lastPaidAt) + (next ? " · next about " + next.toLocaleDateString("en-AU", { day: "numeric", month: "short" }) : "") : "No payment on record");
          if (i) {
            var cr0 = i.credits, left0 = Math.max(0, cr0.balance), pct0 = cr0.allowance ? Math.min(1, left0 / cr0.allowance) : 1;
            var tr0 = el("div", "hx-track"); var fl0 = el("i", "blue"); fl0.style.width = Math.round(pct0 * 100) + "%"; tr0.appendChild(fl0);
            tile("Credits left", num(left0), "of " + num(cr0.allowance) + (cr0.resetsAt ? " · resets " + HL.fmtWhen(cr0.resetsAt) : ""), tr0);
            // Profit, all time, with the working shown
            var sum = el("div", "hx-sum");
            [["They paid", L.paid, ""], ["Stripe fees (est.)", -L.stripeFees, ""], ["AI cost, all time", -L.aiCost, ""]].forEach(function (k) {
              var rr = el("div"); rr.appendChild(el("span", null, k[0])); rr.appendChild(el("span", null, (k[1] < 0 ? "− " : "") + money(Math.abs(k[1])))); sum.appendChild(rr);
            });
            var pt = el("div", "hx-tile hx-profit" + (L.profit < 0 ? " neg" : ""));
            pt.appendChild(el("span", "hx-fl", "Our profit from them, all time"));
            pt.appendChild(el("b", null, money(L.profit)));
            pt.appendChild(sum);
            pt.appendChild(el("span", "hx-ks", "AI this month " + money(i.money.aiCost) + " · " + i.money.capUsedPct + "% of their cap"));
            tiles.appendChild(pt);
          }
          body.appendChild(tiles);

          // Activity in one line
          if (i) {
            var acts0 = el("div", "hx-actline");
            [["Last active", i.activity.lastActive ? ago(i.activity.lastActive) : "Never"], ["Team on", i.teamOn + " of " + i.team.length],
             ["Posts", num(i.growth.posts30)], ["Website chats", num(i.growth.chats30)], ["Enquiries", num(i.growth.leads30)]].forEach(function (k) {
              var d = el("div"); d.appendChild(el("span", "hx-fl", k[0])); d.appendChild(el("b", null, k[1])); acts0.appendChild(d);
            });
            body.appendChild(acts0);
            body.appendChild(el("div", "hx-mnote", "Posts, chats and enquiries are the last 30 days."));
          }

          body.appendChild(el("div", "hx-fold-h", "More details"));
          // Everything else, folded away until you want it.
          function section(title, hint) {
            var s = document.createElement("details"); s.className = "hx-fold";
            var h = document.createElement("summary"); h.appendChild(el("b", null, title)); if (hint) h.appendChild(el("span", null, hint));
            s.appendChild(h); body.appendChild(s); return s;
          }
          function bars(rows, fmt) {
            var box = el("div", "hq-bars");
            var max = Math.max.apply(null, rows.map(function (r) { return r[1]; }).concat([0.0001]));
            rows.forEach(function (r) {
              var row = el("div", "hq-brow");
              row.appendChild(el("span", "hq-bl", r[0]));
              var t = el("div", "hq-track"); var f = el("i", "blue"); f.style.width = Math.max(2, Math.round(r[1] / max * 100)) + "%"; t.appendChild(f);
              row.appendChild(t);
              row.appendChild(el("span", "hq-bv", fmt(r[1])));
              box.appendChild(row);
            });
            return box;
          }

          if (i) {

            var m = section("Money this month", "What they pay against what their AI costs");
            var mk = el("div", "hq-strip mini");
            [["They pay", money(i.money.revenue), ""], ["AI cost", money(i.money.aiCost), ""], ["Profit", money(i.money.profit), i.money.profit >= 0 ? "pos" : "neg"],
             ["Spend cap · " + i.money.capUsedPct + "% used", money(i.money.cap), ""]].forEach(function (k) {
              var d = el("div", "hq-kpi " + k[2]); d.appendChild(el("div", "hq-kpi-l", k[0])); d.appendChild(el("div", "hq-kpi-v", k[1])); mk.appendChild(d);
            });
            m.appendChild(mk);
            var kinds = Object.keys(i.money.costByKind).map(function (k) { return [k, i.money.costByKind[k]]; }).sort(function (a, b) { return b[1] - a[1]; });
            m.appendChild(el("div", "hq-mini-h", "Where the AI spend goes"));
            m.appendChild(kinds.length ? bars(kinds, money) : el("div", "hq-empty", "No AI spend yet this month."));
            var capRow = el("div", "hq-inline");
            var capIn = HL.input("Monthly cap in A$"); capIn.type = "number"; capIn.value = i.money.cap;
            var capBtn = el("button", "btn ghost sm", "Set cap");
            capBtn.addEventListener("click", function () { doManage(u, { action: "cap", cap: Number(capIn.value) }, "Spend cap set to " + money(Number(capIn.value))); });
            capRow.appendChild(capIn); capRow.appendChild(capBtn);
            m.appendChild(capRow);

            var cs = section("Credits", i.credits.resetsAt ? "Resets " + HL.fmtWhen(i.credits.resetsAt) : "");
            var cr = i.credits, left = Math.max(0, cr.balance), pct = cr.allowance ? Math.min(1, left / cr.allowance) : 1;
            var cw = el("div", "hq-cred big");
            cw.appendChild(el("div", "hq-cred-l", num(left) + " left of " + num(cr.allowance) + " · " + num(cr.used) + " used this cycle"));
            var tr = el("div", "hq-track"); var fl = el("i", "blue"); fl.style.width = Math.round(pct * 100) + "%"; tr.appendChild(fl); cw.appendChild(tr);
            cs.appendChild(cw);
            cs.appendChild(el("div", "hq-mini-h", "Who used them"));
            cs.appendChild(cr.byTeammate.length ? bars(cr.byTeammate.map(function (t) { return [t.name, t.credits, LOOK[t.id] ? LOOK[t.id][1] : null]; }), num) : el("div", "hq-empty", "Nothing used yet this cycle."));
            var bRow = el("div", "hq-inline");
            var bIn = HL.input("Credits to add"); bIn.type = "number"; bIn.value = 500;
            var bBtn = el("button", "btn ghost sm", "Add bonus credits");
            bBtn.addEventListener("click", function () { doManage(u, { action: "bonus", credits: Number(bIn.value) }, num(Number(bIn.value)) + " credits added"); });
            bRow.appendChild(bIn); bRow.appendChild(bBtn);
            cs.appendChild(bRow);

            var g = section("Growth", "Last 30 days, compared with the 30 days before");
            var gr = i.growth;
            var gk = el("div", "hx-gstats");
            function vs(now, before) {
              if (!now && !before) return "None in either month";
              if (now === before) return "Same as the month before";
              var diff = now - before;
              return (diff > 0 ? "+" : "−") + Math.abs(diff) + " on the month before (" + before + ")";
            }
            [["Enquiries", gr.leads30, gr.leadsPrev], ["Bookings", gr.appts30, gr.apptsPrev],
             ["Posts published", gr.posts30, gr.postsPrev], ["Website chats", gr.chats30, gr.chatsPrev]].forEach(function (k) {
              var d = el("div", "hx-gstat");
              d.appendChild(el("span", "hx-fl", k[0]));
              d.appendChild(el("b", null, num(k[1])));
              d.appendChild(el("span", "hx-ks" + (k[1] > (k[2] || 0) ? " up" : k[1] < (k[2] || 0) ? " down" : ""), k[2] == null ? "" : vs(k[1], k[2])));
              gk.appendChild(d);
            });
            g.appendChild(gk);
            g.appendChild(el("div", "hx-gline", num(gr.won) + (gr.won === 1 ? " enquiry" : " enquiries") + " turned into a customer, " + num(gr.totalLeads) + " enquiries in total."));

            // Day by day: what really happened, one blue bar per day
            var daily = (i.activity.daily || []);
            var keys = [["enquiries", "Enquiries"], ["bookings", "Bookings"], ["posts", "Posts"], ["chats", "Chats"], ["team", "Team actions"]];
            var pick = "team";
            var chartBox = el("div", "hx-gchart");
            var tabs = el("div", "hx-gtabs");
            keys.forEach(function (k) {
              var tot = daily.reduce(function (t, d) { return t + (d[k[0]] || 0); }, 0);
              var tb = el("button", "hx-gtab" + (k[0] === pick ? " on" : ""), k[1] + " · " + tot); tb.type = "button";
              tb.addEventListener("click", function () { pick = k[0]; [].forEach.call(tabs.children, function (c) { c.classList.remove("on"); }); tb.classList.add("on"); drawChart(); });
              tabs.appendChild(tb);
            });
            g.appendChild(tabs);
            g.appendChild(chartBox);
            function drawChart() {
              chartBox.innerHTML = "";
              var vals = daily.map(function (d) { return d[pick] || 0; });
              var max = Math.max.apply(null, vals.concat([1]));
              var tot = vals.reduce(function (t, v) { return t + v; }, 0);
              var bars = el("div", "hx-gbars");
              daily.forEach(function (d, n) {
                var col = el("div", "hx-gcol");
                var bar = el("i"); bar.style.height = (vals[n] ? Math.max(4, Math.round(vals[n] / max * 100)) : 0) + "%";
                col.appendChild(bar);
                col.title = new Date(d.day + "T12:00:00").toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" }) + ": " + vals[n];
                bars.appendChild(col);
              });
              chartBox.appendChild(bars);
              var ax = el("div", "hx-gaxis");
              ax.appendChild(el("span", null, daily.length ? new Date(daily[0].day + "T12:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short" }) : ""));
              ax.appendChild(el("span", null, "Today"));
              chartBox.appendChild(ax);
              if (!tot) chartBox.appendChild(el("div", "hx-gempty", "Nothing in the last 30 days."));
            }
            drawChart();
            g.appendChild(el("div", "hq-empty", "Hover a bar for that day. Last active " + ago(i.activity.lastActive) + "."));


            var t = section("Their AI team", "Switch teammates on or off for them");
            var tg = el("div", "hq-team");
            i.team.forEach(function (e) {
              var b = el("button", "hq-mate" + (e.enabled ? " on" : ""));
              b.type = "button";
              var face = el("span", "hq-face");
              if (window.HLChars && LOOK[e.id]) face.innerHTML = HLChars.svg(LOOK[e.id][0], LOOK[e.id][1]);
              b.appendChild(face);
              var tx = el("span", "hq-mt"); tx.appendChild(el("b", null, e.name)); tx.appendChild(el("span", null, e.enabled ? "On" : "Off"));
              b.appendChild(tx);
              b.addEventListener("click", function () {
                b.disabled = true;
                HL.post("/api/accounts/" + u.accountId + "/manage", { action: "teammate", id: e.id, enabled: !e.enabled }).then(function () {
                  e.enabled = !e.enabled; b.disabled = false;
                  b.classList.toggle("on", e.enabled); tx.lastChild.textContent = e.enabled ? "On" : "Off";
                  HL.toast(e.name + (e.enabled ? " switched on" : " switched off") + " for " + u.name);
                }).catch(function (err) { b.disabled = false; HL.toast(err.message, true); });
              });
              tg.appendChild(b);
            });
            t.appendChild(tg);

            var r = section("Recent activity");
            if (!i.recent.length) r.appendChild(el("div", "hq-empty", "Nothing yet."));
            i.recent.forEach(function (a) {
              var row = el("div", "hq-act"); row.appendChild(el("span", null, a.message)); row.appendChild(el("time", null, ago(a.at))); r.appendChild(row);
            });
          }

          serviceSection(u, section, body);

          var acts = section("Account settings", "Publishing, disable");
          var ab = el("div", "hq-acts");
          function btn(label, fn, cls) { var b = el("button", "btn " + (cls || "ghost") + " sm", label); b.addEventListener("click", function () { fn(b); }); ab.appendChild(b); }
          if (u.ghlConfigured) btn("Open socials", function () { openSocials(u); });
          btn(u.ghlConfigured ? "Reconnect publishing" : "Connect publishing", function () { connectGhl(u); });
          btn(u.disabled ? "Re-enable" : "Disable", function () {
            HL.post("/api/accounts/" + u.id, { disabled: !u.disabled }, "PATCH")
              .then(function () { HL.toast(u.disabled ? "Account re-enabled" : "Account disabled. They can't sign in."); close(); HL.navigate(); });
          }, "ghost danger");
          acts.appendChild(ab);
          acts.appendChild(el("div", "hq-empty", "Account id " + u.accountId + " · publishing " + (u.ghlConnected ? "connected" : u.ghlConfigured ? "saved but not working" : "not connected")));

          shade.appendChild(panel);
          document.body.appendChild(shade);
          requestAnimationFrame(function () { shade.classList.add("in"); });
        }

        /* ---- done-for-you: checklist, GitHub site, online/offline (HQ only) ---- */
        function serviceSection(u, section, body) {
          var holder = el("div");
          body.appendChild(holder);
          function svc(payload) { return HL.post("/api/accounts/" + u.accountId + "/service", payload); }
          function draw(s) {
            holder.innerHTML = "";
            var wrap = section.call(null, "Website", "GitHub, online or offline");
            holder.appendChild(wrap);   // section() appended to body; keep it in our slot

            wrap.appendChild(el("div", "hq-mini-h", "Website from GitHub"));
            var g = s.github || {};
            var gr = el("div", "hq-inline");
            var repo = HL.input("owner/repo"); repo.value = g.repo || "";
            var br = HL.input("branch"); br.value = g.branch || "main"; br.style.maxWidth = "110px";
            var dir = HL.input("folder (optional)"); dir.value = g.dir || ""; dir.style.maxWidth = "150px";
            var save = el("button", "btn ghost sm", g.repo ? "Save" : "Connect");
            save.addEventListener("click", function () {
              save.disabled = true;
              svc({ action: "repo", repo: repo.value, branch: br.value, dir: dir.value })
                .then(function (x) { HL.toast("Repo connected. Press Sync to put the site live."); draw(x); })
                .catch(function (e) { save.disabled = false; HL.toast(e.message, true); });
            });
            [repo, br, dir, save].forEach(function (n) { gr.appendChild(n); });
            wrap.appendChild(gr);
            if (g.repo) {
              var sr = el("div", "hq-inline");
              var sync = el("button", "btn sm", "Sync from GitHub");
              sync.addEventListener("click", function () {
                sync.disabled = true; sync.textContent = "Syncing…";
                svc({ action: "sync" }).then(function (x) { HL.toast("Site updated from GitHub"); draw(x); })
                  .catch(function (e) { HL.toast(e.message, true); sync.disabled = false; sync.textContent = "Sync from GitHub"; });
              });
              sr.appendChild(sync);
              var ls = g.lastSync;
              sr.appendChild(el("span", "hq-empty", ls ? (ls.ok ? "Live: " + ls.commit + " · " + ls.files + " files · " + HL.fmtWhen(ls.at) : "Last sync failed: " + ls.error) : "Not synced yet"));
              var view = el("a", "btn ghost sm", "View site"); view.href = "/site/" + u.accountId + "/"; view.target = "_blank"; view.rel = "noopener";
              sr.appendChild(view);
              wrap.appendChild(sr);
            }

            wrap.appendChild(el("div", "hq-mini-h", "Online"));
            var on = el("div", "hq-inline");
            on.appendChild(el("span", "hq-empty", s.site.offline
              ? "Offline since " + HL.fmtWhen(s.site.offlineAt) + (s.site.reason ? " · " + s.site.reason : "")
              : s.cancel ? "Cancelled. Their site and AI buddy stay up until " + HL.fmtWhen(s.cancel.offlineFrom) + " (14 days' notice)."
              : "Live. Their site and AI buddy are running."));
            var sw = el("button", "btn sm " + (s.site.offline ? "" : "ghost danger"), s.site.offline ? "Bring back online" : "Take site offline");
            sw.addEventListener("click", function () { siteSwitch(u, !s.site.offline, s, draw); });
            on.appendChild(sw);
            wrap.appendChild(on);
          }
          HL.api("/api/accounts/" + u.accountId + "/service").then(draw).catch(function () {});
        }

        function siteSwitch(u, goOffline, s, redraw) {
          var payload = { action: goOffline ? "offline" : "online" };
          var cancel = (s && s.cancel) || (u.service && u.service.cancel);
          var noticeOver = cancel && Date.now() >= new Date(cancel.offlineFrom).getTime();
          if (goOffline && !noticeOver) {
            var why = window.prompt(cancel
              ? "Their 14 days' notice runs until " + new Date(cancel.offlineFrom).toDateString() + ". Our terms only allow taking it down sooner for an unpaid invoice or misuse. What's the reason?"
              : "They haven't cancelled. Our terms only allow this for an unpaid invoice or misuse. What's the reason?");
            if (!why) return;
            payload.reason = why;
          } else if (goOffline && !window.confirm("Take " + u.name + "'s website and AI buddy offline? Nothing is deleted, and you can bring it back any time.")) return;
          HL.post("/api/accounts/" + u.accountId + "/service", payload).then(function (x) {
            HL.toast(goOffline ? "Website and AI buddy are offline. Nothing deleted." : "Website and AI buddy are back online");
            if (redraw) redraw(x); else reopenAfter(u);
          }).catch(function (e) { HL.toast(e.message, true); });
        }

        function doManage(u, payload, ok) {
          return HL.post("/api/accounts/" + u.accountId + "/manage", payload)
            .then(function () { HL.toast(ok); reopenAfter(u); })
            .catch(function (e) { HL.toast(e.message, true); });
        }

        draw();
        // A change made in a customer's window reloads the page; bring the same window back.
        var back = sessionStorage.getItem("hx-reopen");
        if (back) {
          sessionStorage.removeItem("hx-reopen");
          var bu = customers.find(function (c) { return c.id === back; });
          if (bu) {
            view = "customers"; paint(); openManage(bu);
            var opened = []; try { opened = JSON.parse(sessionStorage.getItem("hx-reopen-open") || "[]"); } catch (e) {}
            [].forEach.call(document.querySelectorAll(".hx-center .hx-fold"), function (d, n) { if (opened[n]) d.open = true; });
            var st = Number(sessionStorage.getItem("hx-reopen-scroll") || 0);
            requestAnimationFrame(function () { var mb = document.querySelector(".hx-center .hx-mbody"); if (mb) mb.scrollTop = st; });
          }
        }
        return root;
      });
    },
  };

  /* ---- account actions (moved here unchanged from the old page) ---- */
  function logInAs(u, b) {
    if (b) b.disabled = true;
    HL.post("/api/accounts/" + u.id + "/impersonate")
      .then(function () { location.href = "/"; })
      .catch(function (e) { if (b) b.disabled = false; HL.toast(e.message || "Couldn't sign in", true); });
  }
  function openSocials(u) {
    HL.api("/api/accounts/" + u.accountId + "/connect-info").then(function (ci) {
      if (ci.configured) window.open(ci.url, "_blank", "noopener");
      else HL.toast("No engine on this account yet. Connect first.", true);
    }).catch(function (e) { HL.toast((e && e.message) || "Couldn't open their socials.", true); });
  }
  function connectGhl(u) {
    var body = HL.el("div");
    var note = HL.el("p", null, "Paste their GHL Private Integration token, then the location. The full URL from the browser bar works, the id is pulled out automatically. Saved into their account only, tested immediately, never shown again.");
    note.style.cssText = "color:var(--muted);font-size:13px;line-height:1.55";
    var tok = HL.input("pit-…");
    var loc = HL.input("Location id, or just paste the GHL URL");
    loc.addEventListener("input", function () {
      var m = loc.value.match(/location\/([A-Za-z0-9]{10,})/);
      if (m) { loc.value = m[1]; HL.toast("Location id pulled out of the URL"); }
    });
    body.appendChild(note);
    body.appendChild(HL.field("Private Integration token", tok));
    body.appendChild(HL.field("Location", loc));
    HL.modal("Connect publishing · " + u.accountId, body, function () {
      return HL.post("/api/accounts/" + u.accountId + "/ghl", { token: tok.value, locationId: loc.value })
        .then(function (out) {
          HL.toast(out.connected ? "Connected · " + (out.detail || "working") : "Saved, but not working: " + out.detail, !out.connected);
          reopenAfter(u);
        });
    }, "Save and test");
  }
  /* Set a customer's password from HQ: type one or press Generate, see it in
     plain text, copy it, save. Nothing is emailed; you pass it on yourself. */
  function resetPw(u) {
    var body = HL.el("div", "pw-set");
    var row = HL.el("div", "pw-row");
    var pw = HL.input("At least 8 characters");
    pw.type = "text";
    pw.autocomplete = "new-password";
    pw.spellcheck = false;
    row.appendChild(pw);
    var gen = HL.el("button", "btn ghost sm", "Generate");
    gen.type = "button";
    gen.addEventListener("click", function () {
      var a = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789", out = "";
      var r = new Uint32Array(12);
      crypto.getRandomValues(r);
      for (var i = 0; i < 12; i++) out += a[r[i] % a.length];
      pw.value = out;
      pw.focus(); pw.select();
    });
    row.appendChild(gen);
    var cp = HL.el("button", "btn ghost sm", "Copy");
    cp.type = "button";
    cp.addEventListener("click", function () {
      if (!pw.value) return HL.toast("Nothing to copy yet", true);
      navigator.clipboard.writeText(pw.value).then(function () { HL.toast("Copied"); });
    });
    row.appendChild(cp);
    body.appendChild(HL.field("New password for " + (u.name ? u.name + " · " : "") + u.email, row));
    body.appendChild(HL.el("p", "pw-note", "Takes effect straight away. Their old password stops working. Nothing is emailed, so send it to them yourself."));
    HL.modal("Change password", body, function () {
      if (String(pw.value).length < 8) { return Promise.reject(new Error("Use at least 8 characters")); }
      var val = pw.value;
      return HL.post("/api/accounts/" + u.id, { password: val }, "PATCH").then(function () {
        if (navigator.clipboard) navigator.clipboard.writeText(val).catch(function () {});
        HL.toast("Password changed for " + u.email + " (copied)");
      });
    }, "Save password");
    setTimeout(function () { pw.focus(); }, 50);
  }
  function reopenAfter(u) {
    var mb = document.querySelector(".hx-center .hx-mbody");
    sessionStorage.setItem("hx-reopen", u.id);
    sessionStorage.setItem("hx-reopen-scroll", mb ? String(mb.scrollTop) : "0");
    sessionStorage.setItem("hx-reopen-open", JSON.stringify([].map.call(document.querySelectorAll(".hx-center .hx-fold"), function (d) { return d.open ? 1 : 0; })));
    document.querySelectorAll(".hq-shade").forEach(function (s) { s.remove(); });
    HL.navigate();
  }
  function changePlan(u, catalog, PLAN_LABEL, DEFAULT_PLAN) {
    var body = HL.el("div");
    function sel(options, value, label) {
      var s = document.createElement("select"); s.className = "hl-select";
      options.forEach(function (o) { var op = document.createElement("option"); op.value = o; op.textContent = label ? label(o) : o.charAt(0).toUpperCase() + o.slice(1); if (o === value) op.selected = true; s.appendChild(op); });
      return s;
    }
    var plan = sel(catalog.plans.map(function (p) { return p.id; }), u.plan || DEFAULT_PLAN, function (o) { return PLAN_LABEL[o] || o; });
    var status = sel(["trial", "active", "paused", "cancelled"], u.planStatus || "trial");
    body.appendChild(HL.field("Plan", plan));
    body.appendChild(HL.field("Subscription status", status));
    var hint = HL.el("p", null, "Status is your record of where their payment stands. To actually lock them out, use Disable.");
    hint.style.cssText = "color:var(--muted);font-size:12.5px;line-height:1.5;margin:4px 0 0";
    body.appendChild(hint);
    HL.modal("Subscription · " + u.name, body, function () {
      return HL.post("/api/accounts/" + u.id, { plan: plan.value, planStatus: status.value }, "PATCH").then(function (out) {
        HL.toast(out && out.granted ? "Subscription updated, and their first month's credits granted" : "Subscription updated");
        reopenAfter(u);
      });
    }, "Save");
  }
  function newCustomer(catalog, DEFAULT_PLAN) {
    var body = HL.el("div");
    var biz = HL.input("Business name, e.g. Bella's Cafe");
    var nm = HL.input("Owner's name");
    var em = HL.input("Their email (this is their sign-in)");
    var pw = HL.input("Temporary password (they can change it later)");
    var planSel = document.createElement("select"); planSel.className = "hl-select";
    catalog.plans.forEach(function (p) {
      var op = document.createElement("option"); op.value = p.id;
      op.textContent = p.name + " · A$" + p.priceAUD + " · " + p.monthlyCredits.toLocaleString() + " credits";
      if (p.id === DEFAULT_PLAN) op.selected = true; planSel.appendChild(op);
    });
    body.appendChild(HL.field("Business", biz));
    body.appendChild(HL.field("Owner", nm));
    body.appendChild(HL.field("Email", em));
    body.appendChild(HL.field("Plan they bought", planSel));
    body.appendChild(HL.field("Temporary password, at least 8 characters", pw));
    HL.modal("New customer account", body, function () {
      return HL.post("/api/accounts", { business: biz.value, name: nm.value, email: em.value, password: pw.value, plan: planSel.value })
        .then(function () { HL.toast("Account created. They can sign in now."); HL.navigate(); });
    }, "Create account");
  }
  /* Approving someone: preview the "You're in" email, add a personal note if
     you like, then send it. Sending it is what marks them Approved. */
  function openAccept(a) {
    var path = "/api/hq/applicants/" + encodeURIComponent(a.clientNo);
    var body = HL.el("div", "hx-accept");
    var to = HL.el("div", "hx-acc-to");
    to.innerHTML = "To <b>" + HL.esc(a.name || "") + "</b> &lt;" + HL.esc(a.email) + "&gt;" + (a.acceptedEmailAt ? ' <span class="hx-tag">Already sent once</span>' : "");
    body.appendChild(to);
    var note = document.createElement("textarea");
    note.className = "hx-acc-note"; note.rows = 3; note.maxLength = 1000;
    note.placeholder = "Add a personal note (optional), e.g. Loved hearing about the vans. Can't wait to get your team going!";
    body.appendChild(note);
    var frameBox = HL.el("div", "hx-acc-frame");
    var frame = document.createElement("iframe");
    frame.setAttribute("sandbox", ""); frame.title = "Email preview";
    frameBox.appendChild(frame); body.appendChild(frameBox);
    var t = 0;
    function preview() {
      HL.api(path + "/acceptance?note=" + encodeURIComponent(note.value)).then(function (r) { frame.srcdoc = r.html; })
        .catch(function (e) { frame.srcdoc = "<p style='font-family:sans-serif;padding:20px'>" + HL.esc(e.message) + "</p>"; });
    }
    note.addEventListener("input", function () { clearTimeout(t); t = setTimeout(preview, 350); });
    preview();
    HL.modal("Approve " + a.clientNo + " · " + (a.name || a.email), body, function () {
      return HL.post(path + "/accept", { note: note.value }).then(function () { HL.toast("Sent. " + (a.name || a.email) + " knows they're in."); document.querySelectorAll(".hq-shade.hx-app").forEach(function (s) { s.remove(); }); HL.navigate(); });
    }, a.acceptedEmailAt ? "Send it again" : "Send & approve");
  }
  function paintClaims(wrap, PLAN_LABEL) {
    HL.api("/api/claims/pending").then(function (r) {
      var list = (r && r.claims) || [];
      wrap.innerHTML = "";
      if (!list.length) return;
      var p = HL.el("section", "hq-claims");
      p.appendChild(HL.el("div", "hq-claims-h", list.length === 1 ? "1 person has paid and hasn't signed in yet" : list.length + " people have paid and haven't signed in yet"));
      list.forEach(function (c) {
        var row = HL.el("div", "cw-row");
        var who = HL.el("div", "cw-who");
        who.appendChild(HL.el("b", null, c.business || c.name || c.email));
        who.appendChild(HL.el("span", "cw-sub", c.email + (c.plan ? " · " + (PLAN_LABEL[c.plan] || c.plan) : "")));
        row.appendChild(who);
        var hrs = (Date.now() - new Date(c.createdAt).getTime()) / 3600000;
        row.appendChild(HL.el("span", "cw-age" + (hrs >= 24 ? " stale" : ""), hrs < 1 ? "just now" : hrs < 24 ? Math.round(hrs) + "h ago" : Math.round(hrs / 24) + "d ago"));
        var act = HL.el("button", "btn sm ghost", "Get their link");
        act.addEventListener("click", function () {
          act.disabled = true; act.textContent = "…";
          HL.post("/api/claims/" + encodeURIComponent(c.id) + "/link", {}).then(function (out) {
            act.remove();
            var box = HL.el("div", "cw-link");
            var field = HL.el("input", "input"); field.readOnly = true; field.value = out.link;
            field.addEventListener("focus", function () { field.select(); });
            var copy = HL.el("button", "btn sm", "Copy");
            copy.addEventListener("click", function () {
              field.select();
              var done = function () { copy.textContent = "Copied"; setTimeout(function () { copy.textContent = "Copy"; }, 1400); };
              if (navigator.clipboard) navigator.clipboard.writeText(out.link).then(done, done); else { try { document.execCommand("copy"); } catch (e) {} done(); }
            });
            box.appendChild(field); box.appendChild(copy); row.appendChild(box);
            box.appendChild(HL.el("div", "cw-fine", "Send this to " + out.email + ". It opens the page where they set their password. One use only."));
          }).catch(function (e) { act.disabled = false; act.textContent = "Get their link"; HL.toast(e.message || "Couldn't make a link.", true); });
        });
        row.appendChild(act);
        p.appendChild(row);
      });
      wrap.appendChild(p);
    }).catch(function () {});
  }
})();
