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
      menu.appendChild(item("Help", I.help, function () { HL.openHelp(); }));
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

/* ---------- Help (Dec 12) ----------
   A real help popup: contact the team, ask the AI, take the tour, or read the
   answers to the questions people actually ask. Was: the AI chat opening. */
(function () {
  var HL = window.HL;
  if (!HL || HL.openHelp) return;
  var FAQ = [
    ["How do credits work?", "Every plan comes with credits each month. Writing a post or a reply costs a little, a video costs more (the price is shown before you make it). You only pay for what is actually made. Top up any time in Billing and plan."],
    ["How do I post to my social accounts?", "Connect Instagram, Facebook, TikTok or YouTube in Connections. Until an account is connected, posts are practice runs only and nothing goes out."],
    ["Does anything post without me?", "Only if you choose Auto on the Social page. On Ask me, nothing goes out until you approve it."],
    ["Can my team use HarperLinks?", "Yes. Invite them in Settings, then Team. Owners control everything, Staff can do the work, View only can look but not change anything."],
    ["Is phone answering available?", "Not yet. Harper answering your calls is coming soon, and you will not be charged for it until it is ready."],
    ["How do I cancel?", "Cancel in Billing and plan. During the free trial it costs nothing. Paid plans have a minimum term, shown on the pricing page and in the Terms."],
    ["How do I get a website?", "Open Website, tell us about your business and order it. We build it and put it live within 7 days."],
  ];
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  var ICON = {
    mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7 8 6 8-6"/></svg>',
    ai: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.8 4.6L18 9.4l-4.2 1.8L12 16l-1.8-4.8L6 9.4l4.2-1.8z"/><path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/></svg>',
    tour: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m10 8.5 5 3.5-5 3.5z"/></svg>',
    bug: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4M12 16.5h.01"/><path d="M10.3 3.9 2.6 17.2A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>',
  };

  HL.openHelp = function (start) {
    var old = document.querySelector(".hp-wrap");
    if (old) old.remove();
    var wrap = el("div", "hp-wrap");
    var box = el("div", "hp");
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Help");
    wrap.appendChild(box);
    function close() { wrap.classList.add("out"); setTimeout(function () { wrap.remove(); }, 180); document.removeEventListener("keydown", esc); }
    function esc(e) { if (e.key === "Escape") close(); }
    document.addEventListener("keydown", esc);
    wrap.addEventListener("mousedown", function (e) { if (e.target === wrap) close(); });

    var head = el("div", "hp-head");
    var back = el("button", "hp-back", "\u2039 Back"); back.type = "button"; back.hidden = true;
    head.appendChild(back);
    head.appendChild(el("h2", null, "How can we help?"));
    var x = el("button", "hp-x", "\u00d7"); x.type = "button"; x.setAttribute("aria-label", "Close");
    x.addEventListener("click", close);
    head.appendChild(x);
    box.appendChild(head);
    var body = el("div", "hp-body");
    box.appendChild(body);

    function home() {
      back.hidden = true;
      head.querySelector("h2").textContent = "How can we help?";
      body.innerHTML = "";
      var grid = el("div", "hp-grid");
      [
        ["mail", "Contact us", "Message the HarperLinks team. We reply by email.", function () { contact("question"); }],
        ["ai", "Ask the AI", "Quick answers and help doing something, right now.", function () { close(); if (HL.openAssistant) HL.openAssistant(""); }],
        ["tour", "Take the tour", "A two-minute walk through the dashboard.", function () { close(); if (HL.startTutorial) HL.startTutorial(); }],
        ["bug", "Report a problem", "Something broken or not working? Tell us.", function () { contact("problem"); }],
      ].forEach(function (o) {
        var c = el("button", "hp-opt"); c.type = "button";
        var ic = el("span", "hp-ic"); ic.innerHTML = ICON[o[0]];
        c.appendChild(ic);
        var t = el("span", "hp-opt-t");
        t.appendChild(el("b", null, o[1]));
        t.appendChild(el("span", null, o[2]));
        c.appendChild(t);
        c.addEventListener("click", o[3]);
        grid.appendChild(c);
      });
      body.appendChild(grid);
      body.appendChild(el("h3", "hp-sub", "Common questions"));
      var list = el("div", "hp-faq");
      FAQ.forEach(function (q) {
        var d = el("details");
        d.appendChild(el("summary", null, q[0]));
        d.appendChild(el("p", null, q[1]));
        list.appendChild(d);
      });
      body.appendChild(list);
      var foot = el("p", "hp-foot");
      foot.appendChild(document.createTextNode("Prefer email? "));
      var m = el("a", null, "harperlinksteam@gmail.com"); m.href = "mailto:harperlinksteam@gmail.com";
      foot.appendChild(m);
      body.appendChild(foot);
    }

    function contact(kind) {
      back.hidden = false;
      head.querySelector("h2").textContent = kind === "problem" ? "Report a problem" : "Contact us";
      body.innerHTML = "";
      var f = el("form", "hp-form");
      var kinds = el("div", "hp-kinds");
      var pick = kind;
      [["question", "A question"], ["problem", "Something's broken"], ["billing", "Billing"], ["idea", "An idea"]].forEach(function (k) {
        var b = el("button", "hp-kind" + (k[0] === pick ? " on" : ""), k[1]); b.type = "button";
        b.addEventListener("click", function () { pick = k[0]; kinds.querySelectorAll(".hp-kind").forEach(function (n) { n.classList.toggle("on", n === b); }); });
        kinds.appendChild(b);
      });
      f.appendChild(kinds);
      var ta = el("textarea"); ta.rows = 6; ta.maxLength = 4000;
      ta.placeholder = kind === "problem" ? "What happened, and what did you expect? The page you were on is sent with it." : "How can we help?";
      f.appendChild(ta);
      var row = el("div", "hp-row");
      var who = HL.user && HL.user.email ? "We'll reply to " + HL.user.email : "We'll reply by email";
      row.appendChild(el("span", "hp-note", who));
      var send = el("button", "hp-send", "Send"); send.type = "submit";
      row.appendChild(send);
      f.appendChild(row);
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        if (ta.value.trim().length < 5) { ta.focus(); return; }
        send.disabled = true; send.textContent = "Sending\u2026";
        HL.post("/api/help/contact", { kind: pick, message: ta.value, page: location.hash }).then(function () {
          body.innerHTML = "";
          var ok = el("div", "hp-done");
          ok.appendChild(el("span", "hp-tick", "\u2713"));
          ok.appendChild(el("h3", null, "Sent. Thanks."));
          ok.appendChild(el("p", null, "The HarperLinks team has your message and will reply by email, usually within a day."));
          var d = el("button", "hp-send", "Done"); d.type = "button"; d.addEventListener("click", close);
          ok.appendChild(d);
          body.appendChild(ok);
        }).catch(function (err) { send.disabled = false; send.textContent = "Send"; HL.toast(err.message, true); });
      });
      body.appendChild(f);
      setTimeout(function () { ta.focus(); }, 60);
    }
    back.addEventListener("click", home);
    document.body.appendChild(wrap);
    requestAnimationFrame(function () { wrap.classList.add("in"); });
    if (start === "contact") contact("question"); else home();
  };
})();
