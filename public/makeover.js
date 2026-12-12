/* Social makeover: opens over the Connections page (not a new page).
   Before (their real profile, phone-shaped) → After (Sage's version), then
   only the few changes that matter: the ones Sage can do herself have a
   "Do it" button, the ones only the owner can do on the platform come with
   the exact text to copy. Drop a picture to post it as a story. Sage's daily
   posting plan and how well she knows the business sit underneath. */
(function () {
  var HL = window.HL;
  var NAMES = { instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", facebook: "Facebook" };
  var EDIT_URL = {
    instagram: "https://www.instagram.com/accounts/edit/",
    tiktok: "https://www.tiktok.com/profile",
    youtube: "https://studio.youtube.com/",
    facebook: "https://www.facebook.com/",
  };
  var KIND_WORD = { bio: "Bio", name: "Name", link: "Link", highlights: "Highlights", pin: "Pin", remove: "Remove",
    story: "Story", post: "Post", video: "Video", photo: "Photo" };

  function el(t, c, txt) { return HL.el(t, c, txt); }
  function n(v) {
    if (v == null) return "–";
    if (v >= 1e6) return (v / 1e6).toFixed(v >= 1e7 ? 0 : 1).replace(/\.0$/, "") + "M";
    if (v >= 1e4) return (v / 1e3).toFixed(v >= 1e5 ? 0 : 1).replace(/\.0$/, "") + "K";
    return String(v);
  }
  function avatarSrc(p) {
    if (p.avatar) return "/api/makeover/img?u=" + encodeURIComponent(p.avatar);
    if (p.accountId) return "/api/connect/avatar/" + encodeURIComponent(p.accountId);
    return "";
  }
  function avatar(p, cls) {
    var w = el("span", "mk-av " + (cls || ""));
    var src = avatarSrc(p);
    var ini = String(p.name || p.handle || "?").trim().charAt(0).toUpperCase();
    if (src) {
      var i = document.createElement("img");
      i.alt = ""; i.src = src;
      i.onerror = function () { if (p.avatar && p.accountId && i.src.indexOf("/api/makeover/") !== -1) { i.src = "/api/connect/avatar/" + encodeURIComponent(p.accountId); } else { i.remove(); w.textContent = ini; } };
      w.appendChild(i);
    } else w.textContent = ini;
    return w;
  }
  // Thin line icons, the way the apps draw their profile tabs.
  var ICON = {
    grid: '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="1.5"/><path d="M9.2 3.5v17M14.8 3.5v17M3.5 9.2h17M3.5 14.8h17"/></svg>',
    reels: '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M3.5 8.5h17M9 3.5l3 5M15 3.5l3 5"/><path d="M10.5 12v5l4-2.5z" class="f"/></svg>',
    tagged: '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="3"/><circle cx="12" cy="10" r="3"/><path d="M6.5 20c1-3 3-4.3 5.5-4.3s4.5 1.3 5.5 4.3"/></svg>',
    lock: '<svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>',
    heart: '<svg viewBox="0 0 24 24"><path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10C19.5 15.4 12 20 12 20z"/></svg>',
    link: '<svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M7 5v14l11-7z" class="f"/></svg>',
  };
  function tabs(names) {
    var t = el("div", "mk-tabs");
    names.forEach(function (k, i) { var s = el("span", i === 0 ? "on" : ""); s.innerHTML = ICON[k]; t.appendChild(s); });
    return t;
  }
  function linkRow(p, extra) {
    var d = el("div", "mk-link" + (extra ? " " + extra : ""));
    var ic = el("i"); ic.innerHTML = ICON.link; d.appendChild(ic);
    d.appendChild(document.createTextNode(String(p.link).replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")));
    return d;
  }
  function tile(g, pinned, ratio) {
    var t = el(g && g.link ? "a" : "div", "mk-tile" + (ratio ? " " + ratio : ""));
    if (g && g.link) { t.href = g.link; t.target = "_blank"; t.rel = "noopener"; t.title = g.caption || ""; }
    if (g && g.cover) {
      var ci = document.createElement("img"); ci.alt = ""; ci.loading = "lazy";
      ci.src = "/api/makeover/img?u=" + encodeURIComponent(g.cover);
      t.appendChild(ci);
      if (g.views != null) { var vw = el("i", "mk-views"); vw.innerHTML = ICON.play; vw.appendChild(document.createTextNode(n(g.views))); t.appendChild(vw); }
    } else if (g) {
      var src = g.file ? "/media/" + (HL.user && HL.user.accountId || "main") + "/" + encodeURIComponent(g.file) : g.url;
      if (src && g.video) {
        var v = document.createElement("video"); v.src = src; v.muted = true; v.preload = "metadata"; v.playsInline = true; t.appendChild(v);
      } else if (src) { var im = document.createElement("img"); im.alt = ""; im.src = src; im.loading = "lazy"; t.appendChild(im); }
      if (g.video) { var pl = el("i", "mk-play"); pl.innerHTML = ICON.play; t.appendChild(pl); }
    }
    if (pinned) t.appendChild(el("b", "mk-pin", "Pinned"));
    return t;
  }
  function gridTiles(p, after, ratio, cols) {
    var grid = el("div", "mk-grid c" + (cols || 3));
    var items = (p.grid || []).slice();
    var pins = after && after.pinned ? after.pinned : [];
    var order = pins.map(function (i) { return items[i]; }).filter(Boolean);
    items.forEach(function (g, i) { if (pins.indexOf(i) === -1) order.push(g); });
    var count = Math.max(order.length, p.gridSource === "platform" ? 0 : (p.posts || 0), 3);
    for (var i = 0; i < Math.min(count, 9); i++) grid.appendChild(tile(order[i], after && i < pins.length, ratio));
    return grid;
  }

  /* ---- phone renderers, one per platform, dark like the real apps ---- */
  function phone(platform, p, after, label) {
    var ph = el("div", "mk-phone mk-" + platform);
    ph.appendChild(el("div", "mk-notch"));
    var sc = el("div", "mk-screen");
    ph.appendChild(sc);
    var name = after ? (after.name || p.name) : p.name;
    var bio = after ? (after.bio || p.bio) : p.bio;
    var handle = p.handle && !/^\d+$/.test(p.handle) ? p.handle.replace(/^@/, "") : (p.name || "");

    if (platform === "instagram") {
      sc.appendChild(el("div", "mk-ig-top", handle));
      var row = el("div", "mk-ig-row");
      var av = avatar(p, "av-ig" + (after ? " ring" : ""));
      row.appendChild(av);
      var st = el("div", "mk-ig-stats");
      [[p.posts, "posts"], [p.followers, "followers"], [p.following, "following"]].forEach(function (s) {
        var c = el("div"); c.appendChild(el("b", null, n(s[0]))); c.appendChild(el("span", null, s[1])); st.appendChild(c);
      });
      row.appendChild(st);
      sc.appendChild(row);
      sc.appendChild(el("div", "mk-name", name || ""));
      if (bio) sc.appendChild(el("div", "mk-bio", bio));
      if (p.link) sc.appendChild(linkRow(p));
      var bt = el("div", "mk-btns"); bt.appendChild(el("span", null, "Edit profile")); bt.appendChild(el("span", null, "Share profile")); sc.appendChild(bt);
      var hl = el("div", "mk-hl");
      var hs = after && after.highlights && after.highlights.length ? after.highlights : null;
      if (hs) hs.forEach(function (h) { var c = el("div"); c.appendChild(el("i", null, h.emoji || "✦")); c.appendChild(el("span", null, h.label)); hl.appendChild(c); });
      else { var c0 = el("div", "new"); c0.appendChild(el("i", null, "+")); c0.appendChild(el("span", null, "New")); hl.appendChild(c0); }
      sc.appendChild(hl);
      sc.appendChild(tabs(["grid", "reels", "tagged"]));
      sc.appendChild(gridTiles(p, after, "sq", 3));
    } else if (platform === "tiktok") {
      sc.appendChild(el("div", "mk-tt-top", name || handle));
      var c1 = el("div", "mk-tt-head");
      c1.appendChild(avatar(p, "av-tt"));
      c1.appendChild(el("div", "mk-handle", "@" + handle));
      var st2 = el("div", "mk-tt-stats");
      [[p.following, "Following"], [p.followers, "Followers"], [p.likes, "Likes"]].forEach(function (s) {
        var c = el("div"); c.appendChild(el("b", null, n(s[0]))); c.appendChild(el("span", null, s[1])); st2.appendChild(c);
      });
      c1.appendChild(st2);
      var bt2 = el("div", "mk-btns mk-ttb"); bt2.appendChild(el("span", null, "Edit profile")); bt2.appendChild(el("span", null, "Share profile")); c1.appendChild(bt2);
      if (bio) c1.appendChild(el("div", "mk-bio c", bio));
      if (p.link) c1.appendChild(linkRow(p, "c"));
      sc.appendChild(c1);
      sc.appendChild(tabs(["grid", "lock", "heart"]));
      sc.appendChild(gridTiles(p, after, "tall", 3));
    } else if (platform === "youtube") {
      sc.appendChild(el("div", "mk-yt-banner"));
      var h3 = el("div", "mk-yt-head");
      h3.appendChild(avatar(p, "av-yt"));
      var tx = el("div");
      tx.appendChild(el("div", "mk-name big", name || ""));
      tx.appendChild(el("div", "mk-sub", "@" + handle + (p.followers != null ? " · " + n(p.followers) + " subscribers" : "")));
      h3.appendChild(tx);
      sc.appendChild(h3);
      if (bio) sc.appendChild(el("div", "mk-bio", bio));
      sc.appendChild(el("div", "mk-yt-tabs", "Home   Videos   Shorts   Posts"));
      sc.appendChild(gridTiles(p, after, "wide", 2));
    } else {
      sc.appendChild(el("div", "mk-fb-cover"));
      var h4 = el("div", "mk-fb-head");
      h4.appendChild(avatar(p, "av-fb"));
      h4.appendChild(el("div", "mk-name big", name || ""));
      if (p.followers != null) h4.appendChild(el("div", "mk-sub", n(p.followers) + " followers"));
      sc.appendChild(h4);
      if (bio) sc.appendChild(el("div", "mk-bio", bio));
      sc.appendChild(gridTiles(p, after, "sq", 3));
    }
    var wrap = el("figure", "mk-fig");
    wrap.appendChild(ph);
    wrap.appendChild(el("figcaption", null, label));
    return wrap;
  }

  /* ---- the overlay ---- */
  HL.openMakeover = function (platform) {
    var shade = el("div", "mk-shade");
    var box = el("div", "mk-box");
    box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-label", NAMES[platform] + " makeover");
    shade.appendChild(box);
    document.body.appendChild(shade);
    document.body.classList.add("mk-open");
    requestAnimationFrame(function () { shade.classList.add("in"); });

    function close() {
      shade.classList.remove("in");
      document.body.classList.remove("mk-open");
      document.removeEventListener("keydown", onKey);
      setTimeout(function () { shade.remove(); }, 260);
    }
    function onKey(e) { if (e.key === "Escape") close(); }
    document.addEventListener("keydown", onKey);
    shade.addEventListener("click", function (e) { if (e.target === shade) close(); });

    var st = { profile: null, report: null, plan: null, learning: null, busy: false };

    function head() {
      var h = el("div", "mk-head");
      var t = el("div", "mk-title");
      t.appendChild(el("b", null, NAMES[platform] + " makeover"));
      var sub = el("span");
      if (st.profile) {
        var hh = st.profile.handle && !/^\d+$/.test(st.profile.handle) ? st.profile.handle : null;
        sub.textContent = hh ? "@" + hh.replace(/^@/, "") : (st.profile.name || "");
        if (st.profile.verified) { var v = el("em", "mk-ok", "Your account ✓"); sub.appendChild(document.createTextNode(" ")); sub.appendChild(v); }
      } else sub.textContent = "Reading your profile…";
      t.appendChild(sub);
      h.appendChild(t);
      var x = el("button", "mk-x", "✕"); x.type = "button"; x.setAttribute("aria-label", "Close"); x.addEventListener("click", close);
      h.appendChild(x);
      return h;
    }

    function draw() {
      box.innerHTML = "";
      box.appendChild(head());
      var body = el("div", "mk-body");
      box.appendChild(body);
      if (!st.profile) { body.appendChild(el("div", "mk-loading", "Capturing your " + NAMES[platform] + " profile…")); return; }
      if (st.profile.needsHandle) { body.appendChild(handleForm()); return; }

      // before → after
      var stage = el("div", "mk-stage");
      stage.appendChild(phone(platform, st.profile, null, "Now"));
      var arrow = el("div", "mk-arrow");
      arrow.innerHTML = '<svg viewBox="0 0 48 24" aria-hidden="true"><path d="M2 12h40M32 3l10 9-10 9"/></svg>';
      stage.appendChild(arrow);
      if (st.report) stage.appendChild(phone(platform, st.profile, st.report.after, "After Sage's changes"));
      else {
        var ph = el("div", "mk-fig mk-ghost");
        var g = el("div", "mk-phone ghost");
        if (st.busy) {
          g.classList.add("mk-looking");
          var sc = el("div", "mk-scan");
          sc.innerHTML = "<i class=\"mk-ring\"></i><i class=\"mk-ring r2\"></i><span class=\"mk-face\">" + (HL.botFace ? HL.botFace("social") : "") + "</span>";
          g.appendChild(sc);
          var msg = el("b", "mk-lmsg", "Sage is looking…");
          g.appendChild(msg);
          var MS = ["Reading your bio…", "Checking your photo…", "Looking at your last posts…", "Comparing with top accounts…", "Writing your changes…"], mi = 0;
          var iv = setInterval(function () { if (!msg.isConnected) return clearInterval(iv); msg.textContent = MS[mi++ % MS.length]; }, 1050);
        }
        var gb = el("button", "mk-btn", st.busy ? "Sage is looking…" : "Show me what to change");
        if (st.busy) gb.style.display = "none";
        gb.type = "button"; gb.disabled = st.busy;
        gb.addEventListener("click", function () { run(""); });
        g.appendChild(gb);
        g.appendChild(el("small", null, "Uses about 30 credits"));
        ph.appendChild(g);
        ph.appendChild(el("figcaption", null, "After"));
        stage.appendChild(ph);
      }
      body.appendChild(stage);
      if (st.profile.readError) body.appendChild(el("p", "mk-note", "Couldn't read everything from " + NAMES[platform] + " just now, so some numbers may be missing."));

      if (st.report) {
        var secHead = el("div", "mk-sec");
        var doneN = st.report.changes.filter(function (c) { return c.status === "done"; }).length;
        secHead.appendChild(el("b", null, "What to change"));
        secHead.appendChild(el("span", null, doneN + " of " + st.report.changes.length + " done"));
        body.appendChild(secHead);
        if (st.report.summary) body.appendChild(el("p", "mk-summary", st.report.summary));
        var list = el("div", "mk-changes");
        st.report.changes.forEach(function (c) { list.appendChild(changeCard(c)); });
        body.appendChild(list);
      }

      // ask for something specific
      var goal = el("form", "mk-goal");
      var gi = document.createElement("input");
      gi.placeholder = st.report ? "Ask for something else, e.g. more bookings" : "What do you want? e.g. more bookings";
      var gs = el("button", "mk-btn" + (st.report ? " ghost" : ""), st.busy ? "Looking…" : st.report ? "Ask Sage" : "Go");
      gs.type = "submit"; gs.disabled = st.busy;
      goal.appendChild(gi); goal.appendChild(gs);
      goal.addEventListener("submit", function (e) { e.preventDefault(); run(gi.value.trim()); });
      body.appendChild(goal);

      body.appendChild(dropZone());
      body.appendChild(planBox());
    }

    function handleForm() {
      var f = el("form", "mk-handle-form");
      f.appendChild(el("b", null, "What's your " + NAMES[platform] + " handle?"));
      f.appendChild(el("span", null, NAMES[platform] + " didn't share it when you connected. Sage checks it matches your connected account (" + (st.profile.name || "") + ") before using it."));
      var row = el("div", "mk-goal");
      var i = document.createElement("input");
      i.placeholder = "@yourname"; i.autocapitalize = "none"; i.spellcheck = false;
      var b = el("button", "mk-btn", "Check");
      b.type = "submit";
      row.appendChild(i); row.appendChild(b);
      f.appendChild(row);
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        var h = i.value.trim().replace(/^@/, "");
        if (!h) return;
        b.disabled = true; b.textContent = "Checking…";
        HL.post("/api/makeover/" + platform + "/capture", { handle: h })
          .then(function (r) { st.profile = r.profile; draw(); })
          .catch(function (er) { HL.toast(er.message, true); b.disabled = false; b.textContent = "Check"; });
      });
      setTimeout(function () { i.focus(); }, 50);
      return f;
    }

    /* One row per change: a tick to mark it done, what to do, the exact
       text, and one button. Copy for what only the owner can change on the
       app, Do it for what Sage can post herself. */
    function changeCard(c) {
      var done = c.status === "done";
      var row = el("div", "mk-change" + (done ? " done" : ""));
      var tick = el("button", "mk-tick" + (done ? " on" : ""));
      tick.type = "button";
      tick.setAttribute("aria-label", done ? "Done" : "Mark as done");
      tick.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9"/></svg>';
      if (!c.auto && !done) tick.addEventListener("click", function () {
        HL.post("/api/makeover/" + platform + "/apply", { changeId: c.id })
          .then(function (r) { Object.assign(c, r.change); draw(); })
          .catch(function (e) { HL.toast(e.message, true); });
      });
      else tick.disabled = true;
      row.appendChild(tick);

      var mid = el("div", "mk-ch-mid");
      mid.appendChild(el("b", null, c.title));
      if (c.value) mid.appendChild(el("span", null, c.value));
      if (c.why) mid.title = c.why;
      row.appendChild(mid);

      if (!done) {
        var btn;
        if (c.auto) {
          btn = el("button", "mk-btn", "Do it");
          btn.addEventListener("click", function () {
            btn.disabled = true; btn.textContent = "Working…";
            HL.post("/api/makeover/" + platform + "/apply", { changeId: c.id })
              .then(function (r) { Object.assign(c, r.change); HL.toast(r.said ? String(r.said).slice(0, 120) : "Done"); draw(); })
              .catch(function (e) { HL.toast(e.message, true); btn.disabled = false; btn.textContent = "Do it"; });
          });
        } else if (c.value) {
          btn = el("button", "mk-btn ghost", "Copy");
          btn.addEventListener("click", function () {
            (navigator.clipboard ? navigator.clipboard.writeText(c.value) : Promise.reject())
              .then(function () { HL.toast("Copied. Paste it in " + NAMES[platform] + ", then tick it off."); window.open(EDIT_URL[platform], "_blank", "noopener"); },
                    function () { HL.toast("Select the text and copy it", true); });
          });
        }
        if (btn) { btn.type = "button"; row.appendChild(btn); }
      }
      return row;
    }

    function dropZone() {
      var z = el("label", "mk-drop");
      var inp = document.createElement("input");
      inp.type = "file"; inp.accept = "image/*"; inp.hidden = true;
      z.appendChild(inp);
      z.appendChild(el("b", null, "Drop a picture to post it as a story"));
      z.appendChild(el("span", null, "Sage writes the caption and posts it to " + NAMES[platform] + " at a good time today."));
      function send(file) {
        if (!file || !/^image\//.test(file.type)) { HL.toast("Pick a picture (JPG or PNG)", true); return; }
        z.classList.add("busy");
        z.querySelector("b").textContent = "Uploading…";
        fetch("/api/uploads", { method: "POST", headers: { "Content-Type": file.type, "X-Filename": String(file.name || "photo").replace(/[^\w. ()-]/g, "") }, body: file })
          .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || "Couldn't upload that."); return d; }); })
          .then(function (up) {
            z.querySelector("b").textContent = "Sage is posting it…";
            return HL.post("/api/makeover/" + platform + "/story", { uploadId: up.id });
          })
          .then(function (r) { HL.toast(String((r && r.reply) || "Done").slice(0, 140)); z.querySelector("b").textContent = "Drop another picture to post it as a story"; })
          .catch(function (e) { HL.toast(e.message, true); z.querySelector("b").textContent = "Drop a picture to post it as a story"; })
          .then(function () { z.classList.remove("busy"); });
      }
      inp.addEventListener("change", function () { send(inp.files[0]); inp.value = ""; });
      z.addEventListener("dragover", function (e) { e.preventDefault(); z.classList.add("over"); });
      z.addEventListener("dragleave", function () { z.classList.remove("over"); });
      z.addEventListener("drop", function (e) { e.preventDefault(); z.classList.remove("over"); send(e.dataTransfer.files[0]); });
      return z;
    }

    function planBox() {
      var p = Object.assign({}, st.plan || {});
      if (!p.platforms || !p.platforms.length) p.platforms = [platform];
      var b = el("section", "mk-plan");
      var h = el("div", "mk-plan-h");
      var t = el("div");
      t.appendChild(el("b", null, "Sage's daily plan"));
      t.appendChild(el("span", null, "What she posts on her own. She paces it so your credits last the month."));
      h.appendChild(t);
      var sw = HL.switchEl(!!p.enabled, function (on) { p.enabled = on; save(); });
      h.appendChild(sw);
      b.appendChild(h);

      var rows = el("div", "mk-steps");
      [["storiesPerDay", "Stories a day, per platform", 0, 5], ["videosPerWeek", "Videos a week", 0, 14], ["postsPerWeek", "Posts a week", 0, 21]].forEach(function (r) {
        var row = el("div", "mk-step");
        row.appendChild(el("span", null, r[1]));
        var ctl = el("div", "mk-stepper");
        var minus = el("button", null, "−"), val = el("b", null, String(p[r[0]] || 0)), plus = el("button", null, "+");
        minus.type = plus.type = "button";
        minus.setAttribute("aria-label", "Fewer"); plus.setAttribute("aria-label", "More");
        minus.addEventListener("click", function () { p[r[0]] = Math.max(r[2], (p[r[0]] || 0) - 1); val.textContent = p[r[0]]; save(); });
        plus.addEventListener("click", function () { p[r[0]] = Math.min(r[3], (p[r[0]] || 0) + 1); val.textContent = p[r[0]]; save(); });
        ctl.appendChild(minus); ctl.appendChild(val); ctl.appendChild(plus);
        row.appendChild(ctl);
        rows.appendChild(row);
      });
      b.appendChild(rows);

      var chips = el("div", "mk-chips");
      (st.connected || [platform]).forEach(function (pl) {
        var c = el("button", "mk-chip" + (p.platforms.indexOf(pl) !== -1 ? " on" : ""), NAMES[pl] || pl);
        c.type = "button";
        c.addEventListener("click", function () {
          var i = p.platforms.indexOf(pl);
          if (i === -1) p.platforms.push(pl); else p.platforms.splice(i, 1);
          c.classList.toggle("on");
          save();
        });
        chips.appendChild(c);
      });
      b.appendChild(chips);

      var dir = document.createElement("textarea");
      dir.className = "mk-dir"; dir.rows = 2; dir.maxLength = 600;
      dir.placeholder = "Directions for Sage, e.g. show the finished work, mention free quotes, no prices";
      dir.value = p.directions || "";
      var tmr = null;
      dir.addEventListener("input", function () { p.directions = dir.value; clearTimeout(tmr); tmr = setTimeout(save, 700); });
      b.appendChild(dir);

      if (st.learning) {
        var L = st.learning;
        var lw = el("div", "mk-learn");
        var top = el("div", "mk-learn-top");
        top.appendChild(el("span", null, "How well Sage knows your business"));
        top.appendChild(el("b", null, L.score + "%"));
        lw.appendChild(top);
        var bar = el("div", "mk-bar"); var fill = el("i"); fill.style.width = L.score + "%"; bar.appendChild(fill); lw.appendChild(bar);
        lw.appendChild(el("p", null, L.level + ". " + L.next));
        b.appendChild(lw);
      }
      if (p.lastNote) b.appendChild(el("p", "mk-note", "Last run: " + p.lastNote));

      function save() {
        HL.post("/api/posting-plan", { enabled: p.enabled, storiesPerDay: p.storiesPerDay, videosPerWeek: p.videosPerWeek, postsPerWeek: p.postsPerWeek, platforms: p.platforms, directions: p.directions }, "PUT")
          .then(function (r) { st.plan = r.plan; })
          .catch(function (e) { HL.toast(e.message, true); });
      }
      return b;
    }

    function run(goal) {
      st.busy = true; draw();
      var minWait = new Promise(function (r) { setTimeout(r, 5200); });  // let the look-over play
      Promise.all([HL.post("/api/makeover/" + platform + "/analyze", { goal: goal }), minWait]).then(function (x) { return x[0]; })
        .then(function (r) { st.report = r.report; })
        .catch(function (e) { HL.toast(e.message, true); })
        .then(function () { st.busy = false; draw(); });
    }

    draw();
    Promise.all([
      HL.api("/api/makeover/" + platform),
      HL.api("/api/integrations").catch(function () { return null; }),
    ]).then(function (r) {
      var s = r[0];
      st.report = s.report; st.plan = s.plan; st.learning = s.learning;
      var ints = r[1] && (r[1].integrations || r[1]);
      st.connected = Array.isArray(ints) ? ints.filter(function (i) { return i.connected && NAMES[i.id]; }).map(function (i) { return i.id; }) : [platform];
      if (st.connected.indexOf(platform) === -1) st.connected.unshift(platform);
      if (s.profile) { st.profile = s.profile; draw(); }
      // always refresh the capture when it's old or missing
      var stale = !s.profile || (Date.now() - new Date(s.profile.capturedAt).getTime() > 6 * 3600 * 1000);
      if (stale) return HL.post("/api/makeover/" + platform + "/capture", {}).then(function (c) { st.profile = c.profile; draw(); });
    }).catch(function (e) { HL.toast(e.message, true); close(); });
  };
})();
