/* Social results (Dec 12). Stone's brief: TikTok Studio-style numbers for every
   account, clean and minimal, built from Home's parts (hairline section heads,
   plain white panels). Two views over /api/social/stats:
     HL.socialStats.full(el)     Analytics: totals, one card per platform, and a
                                 Posts / Drafts list (drafts open in Studio)
     HL.socialStats.summary(el)  Social: one strip of totals, links to the full view
   Never a made-up number: anything GoHighLevel doesn't give shows as a dash. */
(function () {
  var el = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  var NAMES = { facebook: "Facebook", instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", linkedin: "LinkedIn", google: "Google Business", pinterest: "Pinterest", twitter: "X" };
  var DOT = { facebook: "#1877F2", instagram: "#E1306C", tiktok: "#111111", youtube: "#FF0000", linkedin: "#0A66C2", google: "#34A853", pinterest: "#E60023", twitter: "#111111" };
  /* the platform's real logo (Connections uses the same marks); a dot only if unknown */
  function logo(p) {
    var svg = window.HL && HL.BRAND_ICONS && HL.BRAND_ICONS[p];
    var s = el("span", "ss-logo");
    if (svg) s.innerHTML = svg;
    else { var d = el("i"); d.style.cssText = "width:8px;height:8px;border-radius:50%;margin:auto;background:" + (DOT[p] || "#8E8E93"); s.appendChild(d); }
    return s;
  }
  var name = function (p) { return NAMES[p] || (p ? p.charAt(0).toUpperCase() + p.slice(1) : "—"); };

  function fmt(n) {
    if (n == null || !isFinite(n)) return "—";
    var a = Math.abs(n);
    if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, "") + "M";
    if (a >= 1e4) return Math.round(n / 1e3) + "K";
    if (a >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
    return String(Math.round(n));
  }
  function when(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    return d.toLocaleDateString("en-AU", { day: "numeric", month: "short" }) + ", " + d.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" });
  }
  function change(v) {
    if (v == null || !isFinite(v) || v === 0) return null;
    var s = el("span", "ss-chg " + (v > 0 ? "up" : "down"), (v > 0 ? "+" : "") + (Math.abs(v) >= 10 ? Math.round(v) : v.toFixed(1)) + "%");
    return s;
  }
  function spark(series) {
    var w = 220, h = 44, v = (series || []).map(Number);
    var box = el("div", "ss-spark");
    if (v.length < 2) return box;
    var max = Math.max.apply(null, v.concat([1])), step = w / (v.length - 1);
    var pts = v.map(function (y, i) { return (i * step).toFixed(1) + "," + (h - 3 - (y / max) * (h - 6)).toFixed(1); }).join(" ");
    box.innerHTML = '<svg viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="none"><line class="base" x1="0" y1="' + (h - 1) + '" x2="' + w + '" y2="' + (h - 1) + '"/><polyline class="ln" points="' + pts + '"/></svg>';
    return box;
  }
  function sec(title, note) {
    var h = el("div", "h3-sec ss-sec");
    h.appendChild(el("h2", null, title));
    if (note) h.appendChild(el("span", null, note));
    return h;
  }
  function seg(days, onPick) {
    var s = el("div", "ss-seg");
    [7, 30, 90, 365].forEach(function (d) {
      var b = el("button", d === days ? "on" : "", d === 365 ? "12 months" : d + " days");
      b.type = "button";
      b.addEventListener("click", function () { if (d !== days) onPick(d); });
      s.appendChild(b);
    });
    return s;
  }
  function thumb(p) {
    var t = el("div", "ss-th");
    var src = p.thumb ? (/^https?:/.test(p.thumb) ? p.thumb : "/api/media/file/" + encodeURIComponent(p.thumb)) : null;
    if (src) {
      var i = el("img"); i.src = src; i.alt = ""; i.loading = "lazy";
      i.onerror = function () { i.remove(); };
      t.appendChild(i);
    } else if (p.video) {
      var v = el("video");
      v.src = (/^https?:/.test(p.video) ? p.video : "/api/media/file/" + encodeURIComponent(p.video)) + "#t=0.8";
      v.muted = true; v.preload = "metadata"; v.playsInline = true;
      t.appendChild(v);
    }
    return t;
  }
  /* Open a draft in Studio's Review step (same as Coming up → Open). */
  function editInStudio(id) {
    try { sessionStorage.setItem("hl-create", JSON.stringify({ step: 1, id: id, extra: [], picked: [], moreMode: "series" })); } catch (e) {}
    location.hash = "#/social";
  }

  function notice(d) {
    if (!d.connected) {
      var n = el("div", "ss-note");
      n.appendChild(el("p", null, "Connect your social accounts to see followers, views and likes here."));
      var a = el("a", null, "Open Connections"); a.href = "#/integrations";
      n.appendChild(a);
      return n;
    }
    if (d.needsScope && d.needsScope.length) {
      var m = el("div", "ss-note");
      m.appendChild(el("p", null, "To show your numbers, your GoHighLevel key needs read access to Social Planner stats. In GoHighLevel: Settings → Private Integrations → your key → turn on " +
        d.needsScope.join(" and ") + "."));
      return m;
    }
    return null;
  }

  function fetchStats(days) { return HL.api("/api/social/stats?days=" + days); }

  /* ---- full view (Analytics) ---- */
  function full(root, opts) {
    var days = (opts && opts.days) || 30, tab = "posts";
    root.classList.add("ss");
    function load() {
      root.innerHTML = "";
      var head = sec("Social", days === 365 ? "Last 12 months" : "Last " + days + " days");
      if (!(opts && opts.noSwitch)) head.appendChild(seg(days, function (d) { days = d; load(); }));
      root.appendChild(head);
      var sk = el("div", "ss-totals");
      for (var i = 0; i < 5; i++) sk.appendChild(el("section", "h3-panel sk ss-total"));
      root.appendChild(sk);
      fetchStats(days).then(draw).catch(function () { draw({ connected: false, posts: [], drafts: [], platforms: [] }); });
    }
    function draw(d) {
      while (root.children.length > 1) root.removeChild(root.lastChild);
      var n = notice(d);
      if (n) root.appendChild(n);

      // totals
      var t = d.totals || {};
      var tot = el("div", "ss-totals");
      [["Followers", t.followers, null], ["Views", t.views, d.change && d.change.views], ["Likes", t.likes, null], ["Comments", t.comments, null], ["Posts", t.posts != null ? t.posts : null, d.change && d.change.posts]]
        .forEach(function (k) {
          var c = el("section", "h3-panel ss-total");
          var top = el("div", "ss-k"); top.appendChild(el("span", null, k[0]));
          var ch = change(k[2]); if (ch) top.appendChild(ch);
          c.appendChild(top);
          c.appendChild(el("b", "ss-v", fmt(k[1])));
          tot.appendChild(c);
        });
      root.appendChild(tot);

      // per platform
      if ((d.platforms || []).length || (d.accounts || []).length) {
        root.appendChild(sec("By platform"));
        var grid = el("div", "ss-plats");
        var seen = {};
        (d.platforms || []).forEach(function (p) { seen[p.platform] = 1; grid.appendChild(platCard(p, d)); });
        (d.accounts || []).forEach(function (a) { if (!seen[a.platform]) { seen[a.platform] = 1; grid.appendChild(platCard({ platform: a.platform }, d)); } });
        root.appendChild(grid);
      }

      // posts / drafts, like TikTok Studio
      var posts = d.posts || [], drafts = d.drafts || [];
      var lh = el("div", "h3-sec ss-sec ss-tabs");
      [["posts", "Posts", posts.length], ["drafts", "Drafts & scheduled", drafts.length]].forEach(function (x) {
        var b = el("button", "ss-tab" + (tab === x[0] ? " on" : ""));
        b.type = "button";
        b.appendChild(document.createTextNode(x[1] + " "));
        b.appendChild(el("span", null, String(x[2])));
        b.addEventListener("click", function () { tab = x[0]; draw(d); });
        lh.appendChild(b);
      });
      root.appendChild(lh);
      root.appendChild(table(tab === "posts" ? posts : drafts, tab));
    }
    function platCard(p, d) {
      var c = el("section", "h3-panel ss-plat");
      var hd = el("div", "ss-ph");
      hd.appendChild(logo(p.platform));
      hd.appendChild(el("b", null, name(p.platform)));
      var acct = (d.accounts || []).filter(function (a) { return a.platform === p.platform; })[0];
      if (acct && acct.username && !/^\d+$/.test(acct.username)) hd.appendChild(el("span", null, "@" + String(acct.username).replace(/^@/, "")));
      c.appendChild(hd);
      var big = el("div", "ss-pbig");
      big.appendChild(el("b", null, fmt(p.followers)));
      big.appendChild(el("span", null, "followers"));
      c.appendChild(big);
      var row = el("div", "ss-pnums");
      [["Views", p.views], ["Likes", p.likes], ["Comments", p.comments], ["Posts", p.posts]].forEach(function (k) {
        var x = el("div"); x.appendChild(el("b", null, fmt(k[1]))); x.appendChild(el("span", null, k[0])); row.appendChild(x);
      });
      c.appendChild(row);
      c.appendChild(spark(p.series && p.series.views));
      return c;
    }
    function table(rows, kind) {
      var wrap = el("section", "h3-panel ss-table");
      if (!rows.length) {
        wrap.appendChild(el("p", "ss-empty", kind === "drafts" ? "No drafts. Videos Sage makes for you to check land here." : "Nothing posted yet. Posts and their numbers show up here."));
        return wrap;
      }
      var hdr = el("div", "ss-tr ss-thd");
      ["Content", "Platform", "Views", "Likes", "Comments", ""].forEach(function (h) { hdr.appendChild(el("span", null, h)); });
      wrap.appendChild(hdr);
      rows.forEach(function (p) {
        var r = el("div", "ss-tr");
        var c = el("div", "ss-tc");
        c.appendChild(thumb(p));
        var tx = el("div", "ss-tt");
        tx.appendChild(el("p", "ss-cap", p.caption || "Untitled"));
        tx.appendChild(el("p", "ss-when", when(p.at) + (p.status === "scheduled" ? " · Scheduled" : p.simulated ? " · Preview" : "")));
        c.appendChild(tx);
        r.appendChild(c);
        var pl = el("span", "ss-pl");
        pl.appendChild(logo(p.platform)); pl.appendChild(document.createTextNode(name(p.platform)));
        r.appendChild(pl);
        [p.views, p.likes, p.comments].forEach(function (v) { r.appendChild(el("span", "ss-n", fmt(v))); });
        var act = el("span", "ss-act");
        if (kind === "drafts" && p.studioId) {
          var e = el("button", "ss-btn", "Edit");
          e.type = "button";
          e.addEventListener("click", function () { editInStudio(p.studioId); });
          act.appendChild(e);
        } else if (p.link) {
          var a = el("a", "ss-btn", "View"); a.href = p.link; a.target = "_blank"; a.rel = "noopener";
          act.appendChild(a);
        } else if (p.studioId && p.status === "scheduled") {
          var o = el("button", "ss-btn", "Edit");
          o.type = "button";
          o.addEventListener("click", function () { editInStudio(p.studioId); });
          act.appendChild(o);
        }
        r.appendChild(act);
        wrap.appendChild(r);
      });
      return wrap;
    }
    load();
    return root;
  }

  /* ---- summary strip (Social) ---- */
  function summary(root) {
    root.classList.add("ss", "ss-sum");
    fetchStats(30).then(function (d) {
      root.innerHTML = "";
      var t = d.totals || {};
      var row = el("a", "h3-panel ss-strip");
      row.href = "#/analytics";
      [["Followers", t.followers], ["Views", t.views], ["Likes", t.likes], ["Posts", t.posts != null ? t.posts : (d.posts || []).length]].forEach(function (k) {
        var x = el("div", "ss-si");
        x.appendChild(el("span", null, k[0]));
        x.appendChild(el("b", null, fmt(k[1])));
        row.appendChild(x);
      });
      row.appendChild(el("span", "ss-more", d.connected && !(d.needsScope || []).length ? "Last 30 days · See all" : "See results"));
      root.appendChild(row);
    }).catch(function () { root.innerHTML = ""; });
    return root;
  }

  window.HL = window.HL || {};
  HL.socialStats = { full: full, summary: summary, _fmt: fmt };
})();
