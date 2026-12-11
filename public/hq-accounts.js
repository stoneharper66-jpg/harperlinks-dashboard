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
        var sortBy = localStorage.getItem("hq-sort") || "best";
        var filter = "all";

        var root = el("div", "hq");

        /* ---- totals across every customer ---- */
        var tot = { rev: 0, cost: 0, profit: 0, help: 0, thriving: 0, unused: 0 };
        customers.forEach(function (u) {
          var i = u.insight; if (!i) return;
          tot.rev += i.money.revenue; tot.cost += i.money.aiCost; tot.profit += i.money.profit;
          if (i.status === "needs-help") tot.help++;
          if (i.status === "thriving") tot.thriving++;
          if (i.status === "unused") tot.unused++;
        });
        var strip = el("div", "hq-strip");
        [["Customers", num(customers.length), ""],
         ["Monthly revenue", money(tot.rev), ""],
         ["AI cost this month", money(tot.cost), ""],
         ["Profit", money(tot.profit), tot.profit >= 0 ? "pos" : "neg"],
         ["Need help", String(tot.help), tot.help ? "warn" : ""]].forEach(function (k) {
          var c = el("div", "hq-kpi " + k[2]);
          c.appendChild(el("div", "hq-kpi-l", k[0]));
          c.appendChild(el("div", "hq-kpi-v", k[1]));
          strip.appendChild(c);
        });
        root.appendChild(strip);

        /* ---- waiting to claim (people who paid but haven't signed in) ---- */
        var claimWrap = el("div");
        root.appendChild(claimWrap);
        paintClaims(claimWrap, PLAN_LABEL);

        /* ---- toolbar: status filters on the left, sort + new on the right ---- */
        var bar = el("div", "hq-bar");
        var chips = el("div", "hq-chips");
        [["all", "All", customers.length], ["thriving", "Thriving", tot.thriving], ["needs-help", "Needs help", tot.help],
         ["good", "Doing fine", customers.filter(function (u) { return u.insight && u.insight.status === "good"; }).length],
         ["unused", "Not using it", tot.unused]].forEach(function (f) {
          var b = el("button", "hq-chip " + (f[0] === "all" ? "" : (STATUS[f[0]] || {}).cls) + (filter === f[0] ? " on" : ""));
          b.type = "button";
          b.innerHTML = (f[0] === "all" ? "" : '<i></i>') + HL.esc(f[1]) + ' <span>' + f[2] + "</span>";
          b.addEventListener("click", function () {
            filter = f[0];
            chips.querySelectorAll(".hq-chip").forEach(function (x) { x.classList.remove("on"); });
            b.classList.add("on");
            draw();
          });
          chips.appendChild(b);
        });
        bar.appendChild(chips);
        var right = el("div", "hq-right");
        var sortWrap = el("label", "hq-sort");
        sortWrap.appendChild(el("span", null, "Sort"));
        var sortSel = document.createElement("select");
        SORTS.forEach(function (s) { var o = document.createElement("option"); o.value = s[0]; o.textContent = s[1]; if (s[0] === sortBy) o.selected = true; sortSel.appendChild(o); });
        sortSel.addEventListener("change", function () { sortBy = sortSel.value; localStorage.setItem("hq-sort", sortBy); draw(); });
        sortWrap.appendChild(sortSel);
        right.appendChild(sortWrap);
        var addBtn = el("button", "btn", "New customer");
        addBtn.addEventListener("click", function () { newCustomer(catalog, DEFAULT_PLAN); });
        right.appendChild(addBtn);
        bar.appendChild(right);
        root.appendChild(bar);

        var grid = el("div", "hq-grid");
        root.appendChild(grid);

        if (!customers.length) {
          grid.appendChild(HL.emptyState("", "No customers yet. When someone pays, create their account here and set them up within 7 days."));
          return root;
        }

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

        function draw() {
          grid.innerHTML = "";
          var list = sorted();
          if (!list.length) { grid.appendChild(el("div", "hq-none", "Nobody in this group right now.")); return; }
          list.forEach(function (u) { grid.appendChild(card(u)); });
        }

        function card(u) {
          var i = u.insight;
          var st = i ? i.status : "unused";
          var tone = TONE[st];
          var c = el("div", "hq-card " + STATUS[st].cls + (u.disabled ? " off" : ""));
          c.tabIndex = 0;
          c.style.setProperty("--tone", tone);

          var top = el("div", "hq-top");
          var av = el("div", "hq-av", (u.name || "?").charAt(0).toUpperCase());
          top.appendChild(av);
          var who = el("div", "hq-who");
          who.appendChild(el("div", "hq-name", u.name + (u.disabled ? " (disabled)" : "")));
          who.appendChild(el("div", "hq-sub", (PLAN_NAME[u.plan] || PLAN_NAME[DEFAULT_PLAN] || "Plan") + " · " + (u.planStatus || "trial") + " · " + u.email));
          top.appendChild(who);
          top.appendChild(el("span", "hq-badge", STATUS[st].label));
          c.appendChild(top);

          if (i) {
            var stats = el("div", "hq-stats");
            function stat(l, v, cls) { var s = el("div", "hq-stat"); s.appendChild(el("div", "hq-sl", l)); s.appendChild(el("div", "hq-sv " + (cls || ""), v)); stats.appendChild(s); }
            stat("Profit", money(i.money.profit), i.money.profit >= 0 ? "pos" : "neg");
            stat("Growth", signed(i.growth.pct), i.growth.pct > 0 ? "pos" : i.growth.pct < 0 ? "neg" : "");
            stat("Team on", i.teamOn + " of " + i.team.length);
            var sp = el("div", "hq-stat hq-spk");
            sp.innerHTML = '<div class="hq-sl">Last 30 days</div>' + spark(i.activity.series, tone);
            stats.appendChild(sp);
            c.appendChild(stats);

            var cr = i.credits;
            var left = Math.max(0, cr.balance), pct = cr.allowance ? Math.min(1, left / cr.allowance) : 1;
            var cw = el("div", "hq-cred");
            cw.appendChild(el("div", "hq-cred-l", num(left) + " credits left" + (cr.allowance ? " of " + num(cr.allowance) : "")));
            var tr = el("div", "hq-track"); var fl = el("i", pct < 0.1 ? "bad" : pct < 0.25 ? "warn" : "ok"); fl.style.width = Math.round(pct * 100) + "%"; tr.appendChild(fl);
            cw.appendChild(tr);
            c.appendChild(cw);

            var why = el("div", "hq-why");
            var lines = (i.problems.length ? i.problems : i.wins).slice(0, 2);
            if (!lines.length) lines = [st === "unused" ? "No activity in the last two weeks" : "Last active " + ago(i.activity.lastActive)];
            lines.forEach(function (t) { why.appendChild(el("span", i.problems.length ? "bad" : "", t)); });
            c.appendChild(why);
          }

          var sv = u.service;
          if (sv && (sv.doneForYou || sv.cancel || sv.offline)) {
            var line = el("div", "hq-svc" + (sv.offline ? " off" : sv.cancel ? " warn" : ""));
            if (sv.offline) line.textContent = "Website + AI buddy offline";
            else if (sv.cancel) line.textContent = "Cancelled · site goes offline " + HL.fmtWhen(sv.cancel.offlineFrom);
            else line.textContent = "Setup " + sv.progress + "% done" + (sv.setupDue ? " · due " + HL.fmtWhen(sv.setupDue) : "");
            c.appendChild(line);
          }

          var act = el("div", "hq-actions");
          if (sv && (sv.cancel || sv.offline)) {
            var siteBtn = el("button", "btn sm " + (sv.offline ? "ghost" : "ghost danger"), sv.offline ? "Bring site online" : "Take site offline");
            siteBtn.addEventListener("click", function (ev) { ev.stopPropagation(); siteSwitch(u, !sv.offline); });
            act.appendChild(siteBtn);
          }
          var manageBtn = el("button", "btn sm", "Manage");
          manageBtn.addEventListener("click", function (ev) { ev.stopPropagation(); openManage(u); });
          act.appendChild(manageBtn);
          var asBtn = el("button", "btn ghost sm", "Log in as");
          asBtn.addEventListener("click", function (ev) { ev.stopPropagation(); logInAs(u, asBtn); });
          act.appendChild(asBtn);
          var pwBtn = el("button", "btn ghost sm", "Password");
          pwBtn.addEventListener("click", function (ev) { ev.stopPropagation(); resetPw(u); });
          act.appendChild(pwBtn);
          c.appendChild(act);

          c.addEventListener("click", function () { openManage(u); });
          c.addEventListener("keydown", function (ev) { if (ev.key === "Enter") openManage(u); });
          return c;
        }

        /* ---- manage panel ---- */
        function openManage(u) {
          var i = u.insight;
          var st = i ? i.status : "unused";
          var shade = el("div", "hq-shade");
          var panel = el("aside", "hq-panel " + STATUS[st].cls);
          panel.style.setProperty("--tone", TONE[st]);
          function close() { shade.remove(); document.removeEventListener("keydown", esc); }
          function esc(ev) { if (ev.key === "Escape") close(); }
          document.addEventListener("keydown", esc);
          shade.addEventListener("click", function (ev) { if (ev.target === shade) close(); });

          var head = el("div", "hq-ph");
          head.appendChild(el("div", "hq-av big", (u.name || "?").charAt(0).toUpperCase()));
          var hw = el("div", "hq-who");
          hw.appendChild(el("div", "hq-name big", u.name));
          hw.appendChild(el("div", "hq-sub", u.email + " · " + (PLAN_LABEL[u.plan] || PLAN_LABEL[DEFAULT_PLAN] || "") + " · " + (u.planStatus || "trial")));
          head.appendChild(hw);
          head.appendChild(el("span", "hq-badge", STATUS[st].label));
          var x = el("button", "hq-x", "Close"); x.addEventListener("click", close);
          head.appendChild(x);
          panel.appendChild(head);

          var body = el("div", "hq-pb");
          panel.appendChild(body);
          function section(title, hint) {
            var s = el("section", "hq-sec");
            var h = el("div", "hq-sec-h"); h.appendChild(el("h3", null, title)); if (hint) h.appendChild(el("span", null, hint));
            s.appendChild(h); body.appendChild(s); return s;
          }
          function bars(rows, fmt) {
            var box = el("div", "hq-bars");
            var max = Math.max.apply(null, rows.map(function (r) { return r[1]; }).concat([0.0001]));
            rows.forEach(function (r) {
              var row = el("div", "hq-brow");
              row.appendChild(el("span", "hq-bl", r[0]));
              var t = el("div", "hq-track"); var f = el("i", "ok"); f.style.width = Math.max(2, Math.round(r[1] / max * 100)) + "%"; if (r[2]) f.style.background = r[2]; t.appendChild(f);
              row.appendChild(t);
              row.appendChild(el("span", "hq-bv", fmt(r[1])));
              box.appendChild(row);
            });
            return box;
          }

          if (i) {
            if (i.problems.length || i.wins.length) {
              var notes = el("div", "hq-notes");
              i.problems.forEach(function (t) { notes.appendChild(el("div", "hq-note bad", t)); });
              i.wins.forEach(function (t) { notes.appendChild(el("div", "hq-note good", t)); });
              body.appendChild(notes);
            }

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
            var tr = el("div", "hq-track"); var fl = el("i", pct < 0.1 ? "bad" : pct < 0.25 ? "warn" : "ok"); fl.style.width = Math.round(pct * 100) + "%"; tr.appendChild(fl); cw.appendChild(tr);
            cs.appendChild(cw);
            cs.appendChild(el("div", "hq-mini-h", "Who used them"));
            cs.appendChild(cr.byTeammate.length ? bars(cr.byTeammate.map(function (t) { return [t.name, t.credits, LOOK[t.id] ? LOOK[t.id][1] : null]; }), num) : el("div", "hq-empty", "Nothing used yet this cycle."));
            var bRow = el("div", "hq-inline");
            var bIn = HL.input("Credits to add"); bIn.type = "number"; bIn.value = 500;
            var bBtn = el("button", "btn ghost sm", "Add bonus credits");
            bBtn.addEventListener("click", function () { doManage(u, { action: "bonus", credits: Number(bIn.value) }, num(Number(bIn.value)) + " credits added"); });
            bRow.appendChild(bIn); bRow.appendChild(bBtn);
            cs.appendChild(bRow);

            var g = section("Growth", "Last 30 days compared with the 30 before");
            var gk = el("div", "hq-strip mini");
            [["Enquiries", i.growth.leads30, i.growth.leadsPrev], ["Bookings", i.growth.appts30, i.growth.apptsPrev]].forEach(function (k) {
              var d = el("div", "hq-kpi"); d.appendChild(el("div", "hq-kpi-l", k[0]));
              var p = k[2] ? Math.round((k[1] - k[2]) / k[2] * 100) : (k[1] ? 100 : 0);
              d.appendChild(el("div", "hq-kpi-v", num(k[1]) + " "));
              d.lastChild.appendChild(el("small", p > 0 ? "pos" : p < 0 ? "neg" : "", signed(p)));
              gk.appendChild(d);
            });
            [["Posts published", i.growth.posts30], ["Website chats", i.growth.chats30], ["Customers won", i.growth.won]].forEach(function (k) {
              var d = el("div", "hq-kpi"); d.appendChild(el("div", "hq-kpi-l", k[0])); d.appendChild(el("div", "hq-kpi-v", num(k[1]))); gk.appendChild(d);
            });
            g.appendChild(gk);
            var big = el("div", "hq-bigspark"); big.innerHTML = spark(i.activity.series, TONE[st]); g.appendChild(big);
            g.appendChild(el("div", "hq-empty", "Team activity, last 30 days · last active " + ago(i.activity.lastActive)));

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

          var acts = section("Account");
          var ab = el("div", "hq-acts");
          function btn(label, fn, cls) { var b = el("button", "btn " + (cls || "ghost") + " sm", label); b.addEventListener("click", function () { fn(b); }); ab.appendChild(b); }
          btn("Log in as", function (b) { logInAs(u, b); }, "");
          btn("Change plan", function () { changePlan(u, catalog, PLAN_LABEL, DEFAULT_PLAN); });
          if (u.ghlConfigured) btn("Open socials", function () { openSocials(u); });
          btn(u.ghlConfigured ? "Reconnect publishing" : "Connect publishing", function () { connectGhl(u); });
          btn("Reset password", function () { resetPw(u); });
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
            var wrap = section.call(null, s.doneForYou ? "Done-for-you setup" : "Website",
              s.doneForYou ? (s.progress + "% done" + (s.setupDue ? " · due " + HL.fmtWhen(s.setupDue) : "")) : "Starter: self-serve, no hands-on setup");
            holder.appendChild(wrap);   // section() appended to body; keep it in our slot
            if (s.doneForYou) {
              var list = el("div", "hq-check");
              s.checklist.forEach(function (it) {
                var row = el("label", "hq-ck" + (it.done ? " done" : ""));
                var box = document.createElement("input"); box.type = "checkbox"; box.checked = it.done;
                if (it.auto && it.done) box.disabled = true;
                box.addEventListener("change", function () {
                  svc({ action: "tick", item: it.id, done: box.checked }).then(draw).catch(function (e) { HL.toast(e.message, true); box.checked = !box.checked; });
                });
                row.appendChild(box);
                row.appendChild(el("span", null, it.label + (it.auto ? " (checks itself)" : "")));
                list.appendChild(row);
              });
              wrap.appendChild(list);
            }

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
            if (redraw) redraw(x); else HL.navigate();
          }).catch(function (e) { HL.toast(e.message, true); });
        }

        function doManage(u, payload, ok) {
          return HL.post("/api/accounts/" + u.accountId + "/manage", payload)
            .then(function () { HL.toast(ok); document.querySelectorAll(".hq-shade").forEach(function (s) { s.remove(); }); HL.navigate(); })
            .catch(function (e) { HL.toast(e.message, true); });
        }

        draw();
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
    });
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
          HL.navigate();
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
        document.querySelectorAll(".hq-shade").forEach(function (s) { s.remove(); });
        HL.navigate();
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
