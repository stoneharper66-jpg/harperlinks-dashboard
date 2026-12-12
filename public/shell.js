/* The account corner, the Settings popup and Referrals (Dec 12).

   Settings and Billing left the sidebar. They live behind the profile button
   in the bottom-left corner, the way Claude does it: click your name, a small
   menu opens, and Settings opens as a centred popup over whatever page you
   were on — sections down the left, the chosen one on the right. */
(function () {
  var HL = window.HL;

  function initials(name) {
    var p = String(name || "?").trim().split(/\s+/);
    return ((p[0] || "?")[0] + (p[1] ? p[1][0] : "")).toUpperCase();
  }

  /* ---------- Settings popup ---------- */
  var settingsRender = HL.pages.settings && HL.pages.settings.render;
  var openVeil = null;

  HL.openSettings = function (sec) {
    if (!settingsRender) return;
    if (openVeil) openVeil.remove();
    var veil = HL.el("div", "sp-veil");
    veil.id = "spVeil";
    var box = HL.el("div", "sp-box");
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Settings");
    var head = HL.el("div", "sp-head");
    head.appendChild(HL.el("b", null, "Settings"));
    var x = HL.el("button", "sp-x", "×");
    x.type = "button";
    x.setAttribute("aria-label", "Close settings");
    head.appendChild(x);
    box.appendChild(head);
    var body = HL.el("div", "sp-body");
    body.appendChild(HL.el("div", "sp-load", "Loading…"));
    box.appendChild(body);
    veil.appendChild(box);
    document.body.appendChild(veil);
    openVeil = veil;
    requestAnimationFrame(function () { veil.classList.add("in"); });
    document.body.classList.add("sp-open");

    function close() {
      document.body.classList.remove("sp-open");
      veil.classList.remove("in");
      setTimeout(function () { veil.remove(); }, 220);
      if (openVeil === veil) openVeil = null;
      document.removeEventListener("keydown", esc);
      window.removeEventListener("hashchange", onHash);
      if (/^#\/settings/.test(location.hash)) location.hash = "#/overview";
    }
    // Anything inside Settings that goes to another page closes Settings first.
    function onHash() { if (!/^#\/settings/.test(location.hash)) close(); }
    window.addEventListener("hashchange", onHash);
    function esc(e) {
      if (e.key !== "Escape") return;
      if (document.querySelector(".sh-veil")) return;   // a small box on top closes first
      close();
    }
    x.addEventListener("click", close);
    veil.addEventListener("mousedown", function (e) { if (e.target === veil) close(); });
    document.addEventListener("keydown", esc);
    HL.closeSettings = close;

    Promise.resolve(settingsRender()).then(function (root) {
      body.innerHTML = "";
      body.appendChild(root);
      var shell = root.querySelector(".set-shell");
      if (shell) shell.classList.remove("sf-tabs");
      // always open on the first section unless one was asked for
      var want = sec && root.querySelector('.set-nav-i[data-sec="' + sec + '"]');
      var first = root.querySelector(".set-nav-i");
      (want || first) && (want || first).click();
    }).catch(function (e) {
      body.innerHTML = "";
      body.appendChild(HL.el("p", "sp-load", (e && e.message) || "Couldn't load settings."));
    });
  };

  // #/settings still works (old links, "Go to settings" buttons): it shows
  // Home behind and opens the popup on top.
  if (HL.pages.settings) {
    HL.pages.settings = {
      title: "Home",
      render: function () {
        var m = (location.hash.split("?")[1] || "").match(/s=([a-z-]+)/);
        setTimeout(function () { HL.openSettings(m ? m[1] : null); }, 0);
        return HL.pages.overview.render();
      },
    };
  }

  /* ---------- Referrals (placeholder for now) ---------- */
  HL.pages.referrals = {
    title: "Referrals",
    render: function () {
      var root = HL.el("div", "rf-page");
      root.appendChild(HL.el("h2", null, "Refer a business"));
      root.appendChild(HL.el("p", "rf-sub", "Share HarperLinks with another business owner. When they join, you both get rewarded."));
      var card = HL.el("div", "rf-card");
      card.appendChild(HL.el("span", "rf-k", "Your link"));
      var row = HL.el("div", "rf-row");
      var inp = HL.el("input", "input");
      inp.readOnly = true;
      inp.value = "harperlinks.com/r/your-code";
      row.appendChild(inp);
      var copy = HL.el("button", "btn", "Copy");
      copy.type = "button";
      copy.disabled = true;
      row.appendChild(copy);
      card.appendChild(row);
      card.appendChild(HL.el("p", "rf-note", "Coming soon. Rewards and your personal link are being set up."));
      root.appendChild(card);
      var stats = HL.el("div", "rf-stats");
      [["Invited", "0"], ["Joined", "0"], ["Rewards", "A$0"]].forEach(function (s) {
        var c = HL.el("div", "rf-stat");
        c.appendChild(HL.el("b", null, s[1]));
        c.appendChild(HL.el("span", null, s[0]));
        stats.appendChild(c);
      });
      root.appendChild(stats);
      return root;
    },
  };
  HL.OFF_NAV = (HL.OFF_NAV || []).concat(["referrals", "billing"]);

  /* ---------- profile button + menu ---------- */
  HL.buildProfile = function (me) {
    var foot = document.querySelector(".side-foot");
    if (!foot || document.getElementById("profileBtn")) return;
    var user = (me && me.user) || HL.user || {};
    var btn = HL.el("button", "pf-btn");
    btn.id = "profileBtn";
    btn.type = "button";
    btn.setAttribute("aria-haspopup", "menu");
    var av = HL.el("span", "pf-av", initials(user.name || user.email));
    var tx = HL.el("span", "pf-t");
    tx.appendChild(HL.el("b", null, user.name || "Your account"));
    var ROLE_LABEL = { staff: "Staff", viewer: "View only" };
    var plan = HL.el("span", "pf-plan", user.role === "admin" ? "HarperLinks HQ" : (ROLE_LABEL[user.teamRole] || ""));
    tx.appendChild(plan);
    btn.appendChild(av);
    btn.appendChild(tx);
    btn.appendChild(HL.el("span", "pf-chev", "⌄"));
    foot.appendChild(btn);
    if (user.role !== "admin" && !ROLE_LABEL[user.teamRole]) {
      HL.api("/api/credits").then(function (c) {
        plan.textContent = (c && c.plan && c.plan.name) ? c.plan.name + " plan" : "";
      }).catch(function () {});
    }

    var menu = null;
    function closeMenu() {
      if (!menu) return;
      menu.classList.remove("in");
      var m = menu; menu = null;
      setTimeout(function () { m.remove(); }, 160);
      btn.classList.remove("on");
      document.removeEventListener("mousedown", away, true);
      document.removeEventListener("keydown", escMenu);
    }
    function away(e) { if (menu && !menu.contains(e.target) && !btn.contains(e.target)) closeMenu(); }
    function escMenu(e) { if (e.key === "Escape") closeMenu(); }
    function item(label, icon, fn, cls) {
      var b = HL.el("button", "pf-i" + (cls ? " " + cls : ""));
      b.type = "button";
      b.innerHTML = '<span class="pf-ic">' + icon + "</span>";
      b.appendChild(HL.el("span", null, label));
      b.addEventListener("click", function () { closeMenu(); fn(); });
      return b;
    }
    var I = {
      set: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
      team: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c.6-3.4 3-5 6-5s5.4 1.6 6 5"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.2c2.6.1 4.4 1.7 5 4.8"/></svg>',
      bill: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 10h18"/></svg>',
      ref: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 12v8H4v-8M2 7h20v5H2zM12 20V7M12 7H8a2.5 2.5 0 1 1 0-5c3 0 4 5 4 5zM12 7h4a2.5 2.5 0 1 0 0-5c-3 0-4 5-4 5z"/></svg>',
      help: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 4.9.8c0 1.7-2.4 2.2-2.4 3.7M12 17h.01"/></svg>',
      key: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M15 8l2 2"/></svg>',
      out: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"/></svg>',
    };
    btn.addEventListener("click", function () {
      if (menu) return closeMenu();
      menu = HL.el("div", "pf-menu");
      menu.setAttribute("role", "menu");
      menu.appendChild(HL.el("div", "pf-mail", user.email || user.name || ""));
      menu.appendChild(item("Settings", I.set, function () { HL.openSettings(); }));
      menu.appendChild(item("Your AI team", I.team, function () { location.hash = "#/employees"; }));
      var role = HL.teamRole ? HL.teamRole() : "owner";
      if (role !== "viewer") menu.appendChild(item("Teach your AI", I.help.replace(/<path[^>]*>/, '<path d="M12 7v6M12 16h.01"/>'), function () { HL.openSettings("memory"); }));
      if (role === "owner") {
        menu.appendChild(item("Billing and plan", I.bill, function () { location.hash = "#/billing"; }));
        menu.appendChild(item("Referrals", I.ref, function () { location.hash = "#/referrals"; }));
      }
      if (HL.changePassword) menu.appendChild(item("Change password", I.key, HL.changePassword));
      menu.appendChild(HL.el("hr", "pf-hr"));
      menu.appendChild(item("Help", I.help, function () {
        if (HL.openAssistant) HL.openAssistant("I need help with ");
      }));
      menu.appendChild(item("Sign out", I.out, function () {
        HL.post("/api/auth/logout").then(function () { location.href = "/login.html"; });
      }));
      document.body.appendChild(menu);
      var r = btn.getBoundingClientRect();
      menu.style.left = r.left + "px";
      menu.style.width = Math.max(240, r.width) + "px";
      menu.style.bottom = (window.innerHeight - r.top + 8) + "px";
      btn.classList.add("on");
      requestAnimationFrame(function () { menu && menu.classList.add("in"); });
      setTimeout(function () { document.addEventListener("mousedown", away, true); }, 0);
      document.addEventListener("keydown", escMenu);
    });
  };
})();

/* Billing: a clean header on top of the existing (real-data) page */
(function () {
  var HL = window.HL;
  var b = HL.pages.billing;
  if (!b) return;
  var orig = b.render;
  b.title = "Billing and plan";
  b.render = function () {
    return Promise.resolve(orig()).then(function (root) {
      var page = HL.el("div", "bl-page");
      var h = HL.el("div", "bl-head");
      h.appendChild(HL.el("h2", null, "Billing and plan"));
      h.appendChild(HL.el("p", null, "Your plan, your credits and what each plan gives you."));
      page.appendChild(h);
      page.appendChild(root);
      return page;
    });
  };
})();

/* Activate account (Dec 12). After paying, a new customer lands on this over
   the dashboard: the six teammates, one button. Pressing it switches the team
   on one by one, records the activation (which stops the reminder emails),
   then hands over to the tutorial. */
(function () {
  var HL = window.HL;
  var TEAM = [["receptionist", "Harper", "answers calls and books"], ["social", "Sage", "makes and posts videos"], ["sales", "Flynn", "follows up every lead"],
    ["support", "Riley", "replies to customers"], ["web", "Indi", "runs your website"], ["manager", "Darcy", "watches competitors"]];
  var TOUR = [
    { label: "AI Team", say: "Your six teammates live here. Message any of them like a person." },
    { label: "Social", say: "Describe a post and Sage makes the video and posts it for you." },
    { label: "Customers", say: "Every enquiry lands here. Flynn follows each one up." },
    { label: "Appointments", say: "Harper books people in here and checks for clashes first." },
    { label: "Website", say: "Order or update your website here." },
  ];
  // Harper's full tour (welcome.js) when it is there; the short one otherwise
  HL.startTutorial = function () { if (HL.tutorial && HL.tutorial.start) { location.hash = "#/overview"; setTimeout(HL.tutorial.start, 500); return; } if (HL.tour) { location.hash = "#/overview"; setTimeout(function () { HL.tour(TOUR); }, 500); } };

  HL.showActivate = function (user) {
    if (document.querySelector(".act-veil")) return;
    var first = String((user && user.name) || "").split(/\s+/)[0];
    var v = HL.el("div", "act-veil");
    var box = HL.el("div", "act-box");
    box.appendChild(HL.el("h2", null, (first ? first + ", y" : "Y") + "our AI team is ready"));
    box.appendChild(HL.el("p", "act-sub", "Six teammates, set up for your business. Press Activate and they get to work."));
    var row = HL.el("div", "act-team");
    var faces = TEAM.map(function (t, i) {
      var f = HL.el("div", "act-m");
      f.style.animationDelay = (i * 0.08) + "s";
      var face = HL.el("span", "act-face");
      face.innerHTML = HL.botFace ? HL.botFace(t[0]) : "";
      f.appendChild(face);
      f.appendChild(HL.el("b", null, t[1]));
      f.appendChild(HL.el("small", null, t[2]));
      row.appendChild(f);
      return f;
    });
    box.appendChild(row);
    var status = HL.el("p", "act-status", "");
    box.appendChild(status);
    var go = HL.el("button", "act-go", "Activate my account");
    go.type = "button";
    box.appendChild(go);
    v.appendChild(box);
    document.body.appendChild(v);
    requestAnimationFrame(function () { v.classList.add("in"); });

    go.addEventListener("click", function () {
      go.disabled = true; go.textContent = "Activating…";
      var save = HL.post("/api/account/activate", {});
      faces.forEach(function (f, i) {
        setTimeout(function () {
          f.classList.add("on");
          status.textContent = "Switching on " + TEAM[i][1] + "…";
        }, 350 + i * 420);
      });
      var done = new Promise(function (r) { setTimeout(r, 350 + TEAM.length * 420 + 300); });
      Promise.all([save, done]).then(function () {
        status.textContent = "Your team is on.";
        go.textContent = document.querySelector(".ob") ? "Set up my business" : "Show me around";
        go.disabled = false;
        box.classList.add("done");
        go.onclick = function () {
          v.classList.remove("in");
          // If first-run setup is still open underneath, let it finish: its
          // end opens the welcome box, which offers Harper's tour.
          setTimeout(function () { v.remove(); if (!document.querySelector(".ob")) HL.startTutorial(); }, 300);
        };
      }).catch(function (e) {
        go.disabled = false; go.textContent = "Try again";
        status.textContent = (e && e.message) || "That didn't work. Try again.";
      });
    });
  };

  // after sign-in: paid and not yet activated → the screen
  HL.checkActivation = function (me) {
    var u = (me && me.user) || me || {};
    if (u.role === "admin") return;
    HL.api("/api/account/activation").then(function (r) {
      if (r && r.needsActivation && u.planStatus === "active") HL.showActivate(u);
    }).catch(function () {});
  };
})();
