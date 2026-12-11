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
  function tile(g, pinned, ratio) {
    var t = el("div", "mk-tile" + (ratio ? " " + ratio : ""));
    if (g) {
      var src = g.file ? "/media/" + (HL.user && HL.user.accountId || "main") + "/" + encodeURIComponent(g.file) : g.url;
      if (src && g.video) {
        var v = document.createElement("video"); v.src = src; v.muted = true; v.preload = "metadata"; v.playsInline = true; t.appendChild(v);
      } else if (src) { var im = document.createElement("img"); im.alt = ""; im.src = src; im.loading = "lazy"; t.appendChild(im); }
      if (g.video) t.appendChild(el("i", "mk-play", "▶"));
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
    var count = Math.max(order.length, p.posts || 0, 3);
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
    var handle = p.handle ? p.handle.replace(/^@/, "") : (p.name || "");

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
      if (p.link) sc.appendChild(el("div", "mk-link", "🔗 " + String(p.link).replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")));
      var bt = el("div", "mk-btns"); bt.appendChild(el("span", null, "Edit profile")); bt.appendChild(el("span", null, "Share profile")); sc.appendChild(bt);
      var hl = el("div", "mk-hl");
      var hs = after && after.highlights && after.highlights.length ? after.highlights : null;
      if (hs) hs.forEach(function (h) { var c = el("div"); c.appendChild(el("i", null, h.emoji || "✦")); c.appendChild(el("span", null, h.label)); hl.appendChild(c); });
      else { var c0 = el("div", "new"); c0.appendChild(el("i", null, "+")); c0.appendChild(el("span", null, "New")); hl.appendChild(c0); }
      sc.appendChild(hl);
      sc.appendChild(el("div", "mk-tabs", "▦      ▷      ⧉"));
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
      if (p.link) c1.appendChild(el("div", "mk-link c", "🔗 " + String(p.link).replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")));
      sc.appendChild(c1);
      sc.appendChild(el("div", "mk-tabs", "▦      ♡      🔒"));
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
        sub.textContent = "@" + String(st.profile.handle || st.profile.name || "").replace(/^@/, "");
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
        var gb = el("button", "mk-btn", st.busy ? "Sage is looking…" : "Show me what to change");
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

      // goal
      var goal = el("form", "mk-goal");
      var gi = document.createElement("input");
      gi.placeholder = "What do you want? e.g. get more bookings from my profile";
      gi.value = st.report && st.report.goal && st.report.goal.indexOf("Make this profile look professional") !== 0 ? st.report.goal : "";
      var gs = el("button", "mk-btn", st.report ? "Rescan" : "Go");
      gs.type = "submit"; gs.disabled = st.busy;
      goal.appendChild(gi); goal.appendChild(gs);
      goal.addEventListener("submit", function (e) { e.preventDefault(); run(gi.value.trim()); });
      body.appendChild(goal);

      if (st.report) {
        if (st.report.summary) body.appendChild(el("p", "mk-summary", st.report.summary));
        var list = el("div", "mk-changes");
        st.report.changes.forEach(function (c) { list.appendChild(changeCard(c)); });
        body.appendChild(list);
      }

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

    function changeCard(c) {
      var card = el("div", "mk-change" + (c.status === "done" ? " done" : ""));
      var top = el("div", "mk-ch-top");
      top.appendChild(el("span", "mk-kind" + (c.auto ? " auto" : ""), KIND_WORD[c.kind] || c.kind));
      top.appendChild(el("b", null, c.title));
      card.appendChild(top);
      if (c.why) card.appendChild(el("p", null, c.why));
      if (c.value) {
        var v = el("div", "mk-val");
        v.appendChild(el("span", null, c.value));
        card.appendChild(v);
      }
      var acts = el("div", "mk-ch-acts");
      if (c.status === "done") acts.appendChild(el("span", "mk-done", c.auto ? "Done ✓" : "Marked done ✓"));
      else if (c.auto) {
        var go = el("button", "mk-btn", "Do it");
        go.type = "button";
        go.addEventListener("click", function () {
          go.disabled = true; go.textContent = "Sage is on it…";
          HL.post("/api/makeover/" + platform + "/apply", { changeId: c.id })
            .then(function (r) { Object.assign(c, r.change); HL.toast(r.said ? String(r.said).slice(0, 120) : "Done"); draw(); })
            .catch(function (e) { HL.toast(e.message, true); go.disabled = false; go.textContent = "Do it"; });
        });
        acts.appendChild(go);
      } else {
        if (c.value) {
          var cp = el("button", "mk-btn ghost", "Copy");
          cp.type = "button";
          cp.addEventListener("click", function () {
            (navigator.clipboard ? navigator.clipboard.writeText(c.value) : Promise.reject())
              .then(function () { HL.toast("Copied"); }, function () { HL.toast("Select the text and copy it", true); });
          });
          acts.appendChild(cp);
        }
        var op = el("a", "mk-btn ghost", "Open " + NAMES[platform]);
        op.href = EDIT_URL[platform]; op.target = "_blank"; op.rel = "noopener";
        acts.appendChild(op);
        var dn = el("button", "mk-link", "I've done it");
        dn.type = "button";
        dn.addEventListener("click", function () {
          HL.post("/api/makeover/" + platform + "/apply", { changeId: c.id })
            .then(function (r) { Object.assign(c, r.change); draw(); })
            .catch(function (e) { HL.toast(e.message, true); });
        });
        acts.appendChild(dn);
      }
      card.appendChild(acts);
      return card;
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
      HL.post("/api/makeover/" + platform + "/analyze", { goal: goal })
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
