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
  var sparkN = 0;
  function spark(series, h) {
    h = h || 44;
    var w = 220, v = (series || []).map(function (x) { return Number(x && typeof x === "object" ? x.value : x) || 0; });
    var box = el("div", "ss-spark");
    box.style.height = h + "px";
    // no data yet: a flat line, the same as Home's empty graphs
    if (v.length < 2) v = new Array(30).fill(0);
    var max = Math.max.apply(null, v.concat([1])), step = w / (v.length - 1), bot = h - 2;
    var xy = v.map(function (y, i) { return [i * step, bot - (y / max) * (h - 8)]; });
    var line = HL.smoothD ? HL.smoothD(xy) : "M" + xy.map(function (q) { return q[0] + " " + q[1]; }).join("L");
    var id = "ssg" + (++sparkN);
    box.innerHTML = '<svg viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="none">' +
      '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="g0"/><stop offset="1" class="g1"/></linearGradient></defs>' +
      '<path class="ar" fill="url(#' + id + ')" d="' + line + "L" + w + " " + bot + "L0 " + bot + 'Z"/>' +
      '<path class="ln" d="' + line + '"/></svg>';
    // Home's hover: a guide, a dot and the day's number
    var guide = el("i", "ss-guide"), dot = el("i", "ss-dot"), tip = el("span", "ss-tip");
    box.appendChild(guide); box.appendChild(dot); box.appendChild(tip);
    box.addEventListener("mousemove", function (e) {
      var r = box.getBoundingClientRect();
      var i = Math.max(0, Math.min(v.length - 1, Math.round(((e.clientX - r.left) / r.width) * (v.length - 1))));
      var x = (i / (v.length - 1)) * r.width, y = (xy[i][1] / h) * r.height;
      guide.style.left = dot.style.left = x + "px";
      dot.style.top = y + "px";
      var ago = v.length - 1 - i;
      tip.textContent = fmt(v[i]) + " \u00b7 " + (ago === 0 ? "Today" : ago === 1 ? "Yesterday" : ago + " days ago");
      tip.style.left = Math.max(40, Math.min(r.width - 40, x)) + "px";
      box.classList.add("hov");
    });
    box.addEventListener("mouseleave", function () { box.classList.remove("hov"); });
    return box;
  }
  // day-by-day sum across platforms, for a total that has no series of its own
  function sumSeries(list) {
    var out = [];
    (list || []).forEach(function (sr) {
      (sr || []).forEach(function (x, i) { out[i] = (out[i] || 0) + (Number(x && typeof x === "object" ? x.value : x) || 0); });
    });
    return out;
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

  /* Dec 12: answers are kept per range, so switching 7/30/90 days redraws at
     once from what we already have, then quietly refreshes. */
  var CACHE = {};
  function fetchStats(days) {
    return HL.api("/api/social/stats?days=" + days).then(function (d) { CACHE[days] = { at: Date.now(), d: d }; return d; });
  }
  function countUp(b) {
    var txt = b.textContent, m = /^([\d.]+)(K|M)?$/.exec(txt);
    if (!m || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var end = parseFloat(m[1]), dec = (m[1].split(".")[1] || "").length, t0 = performance.now();
    function f(now) {
      var p = Math.min(1, (now - t0) / 650), e = 1 - Math.pow(1 - p, 3);
      b.textContent = (end * e).toFixed(dec) + (m[2] || "");
      if (p < 1) requestAnimationFrame(f); else b.textContent = txt;
    }
    requestAnimationFrame(f);
  }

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
      var hit = CACHE[days];
      if (hit) { draw(hit.d, true); if (Date.now() - hit.at < 20000) return; }
      fetchStats(days).then(function (d) { if (root.isConnected) draw(d, !!hit); }).catch(function () { if (!hit) draw({ connected: false, posts: [], drafts: [], platforms: [] }); });
      // the other ranges, ready before you click them
      if (!(opts && opts.noSwitch)) setTimeout(function () { [7, 30, 90, 365].forEach(function (x) { if (x !== days && !CACHE[x]) fetchStats(x).catch(function () {}); }); }, 1200);
    }
    // live: refresh every minute while this page is open and visible
    var live = setInterval(function () {
      if (!root.isConnected) { clearInterval(live); return; }
      if (document.hidden) return;
      fetchStats(days).then(function (d) { if (root.isConnected) draw(d, true); }).catch(function () {});
    }, 60000);
    function draw(d, quiet) {
      while (root.children.length > 1) root.removeChild(root.lastChild);
      root.classList.toggle("ss-quiet", !!quiet);
      var n = notice(d);
      if (n) root.appendChild(n);

      // totals
      var t = d.totals || {};
      var tot = el("div", "ss-totals");
      var ser = d.series || {}, ch0 = d.change || {};
      var folSer = sumSeries((d.platforms || []).map(function (p) { return p.series && p.series.followers; }));
      [["Followers", t.followers, ch0.followers, folSer], ["Views", t.views, ch0.views, ser.views], ["Likes", t.likes, ch0.likes, ser.likes],
        ["Comments", t.comments, ch0.comments, ser.comments], ["Posts", t.posts != null ? t.posts : null, ch0.posts, null]]
        .forEach(function (k) {
          var c = el("section", "h3-panel ss-total");
          c.appendChild(el("span", "ss-k", k[0]));
          var vr = el("div", "ss-vr");
          vr.appendChild(el("b", "ss-v", fmt(k[1])));
          var ch = change(k[2]); if (ch) vr.appendChild(ch);
          c.appendChild(vr);
          c.appendChild(spark(k[3], 30));
          tot.appendChild(c);
        });
      root.appendChild(tot);
      if (!quiet) [].forEach.call(tot.querySelectorAll(".ss-v"), countUp);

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
      var vc = change(p.viewsChange); if (vc) big.appendChild(vc);
      c.appendChild(big);
      var row = el("div", "ss-pnums");
      [["Views", p.views], ["Likes", p.likes], ["Comments", p.comments], ["Posts", p.posts]].forEach(function (k) {
        var x = el("div"); x.appendChild(el("b", null, fmt(k[1]))); x.appendChild(el("span", null, k[0])); row.appendChild(x);
      });
      c.appendChild(spark(p.series && p.series.views, 52));
      c.appendChild(row);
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
