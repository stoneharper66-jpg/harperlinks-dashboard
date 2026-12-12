/* The Social page: one simple creator, four steps.
   1 Describe → 2 Review & change → 3 How many → 4 Post
   with a "Coming up" list underneath. Server side: src/studio.js.

   How involved the owner is comes from one switch at the top:
     auto  — Sage handles it (new pieces are scheduled on their own)
     check — Check with me (nothing posts until they press Post)
     edit  — I'll edit everything (every field editable by hand)

   The old tabbed page lives on as HL.pages.socialClassic in social.js; its
   Brand Profile view is still reachable at #/social?tab=brand. */
(function () {
  var HL = window.HL;
  var el = HL.el;

  var PLATS = [
    { id: "instagram", label: "Instagram" },
    { id: "tiktok", label: "TikTok" },
    { id: "facebook", label: "Facebook" },
    { id: "youtube", label: "YouTube" },
  ];
  var LEVELS = [
    { id: "auto", label: "Auto", hint: "Sage posts it for you." },
    { id: "check", label: "Ask me", hint: "Nothing posts until you say so." },
    { id: "edit", label: "I'll edit", hint: "You can change every detail." },
  ];
  var STEPS = ["Describe", "Review", "How many", "Post"];
  // Minutes each editing style took to make, measured on Dec 12.
  var STYLE_MINUTES = { "": "1-2", premium: "1-2", studio: "1-2", editorial: "1-2", playful: "1-2" };
  var FORMATS = [
    { id: "story", label: "Story", sub: "9:16" },
    { id: "square", label: "Square", sub: "1:1" },
    { id: "wide", label: "Wide", sub: "16:9" },
  ];
  // Each starter says plainly what kind of post it makes, starts the brief,
  // and tells the owner exactly what to add. The old chips ("Our weekend
  // special") pasted their own words in, which made vague posts about nothing.
  var IDEAS = [
    { label: "Promote a deal", text: "A post promoting our deal: ", need: "Add what the deal is, the price or discount, and when it ends." },
    { label: "Share a customer review", text: "A post sharing a happy customer's review: ", need: "Paste the review, or describe the job you did for them." },
    { label: "Give a helpful tip", text: "A post with a helpful tip for our customers about ", need: "Name the topic, like keeping your car running in summer." },
    { label: "Introduce the team", text: "A post introducing our team member ", need: "Add their name, their role and one thing customers would like about them." },
    { label: "Announce something new", text: "A post announcing ", need: "Say what's new and why customers will care." },
  ];
  var KEY = "hl-create";

  function vidSrc(p) { return p && p.mediaFile ? "/api/media/file/" + encodeURIComponent(p.mediaFile) : ""; }
  function platName(id) { var p = PLATS.filter(function (x) { return x.id === id; })[0]; return p ? p.label : id; }
  function when(iso) {
    if (!iso) return "";
    var d = new Date(iso), now = new Date();
    var day = d.toDateString() === now.toDateString() ? "Today"
      : new Date(now.getTime() + 864e5).toDateString() === d.toDateString() ? "Tomorrow"
      : d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
    return day + " " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }
  function save(st) {
    try { sessionStorage.setItem(KEY, JSON.stringify({ step: st.step, id: st.post && st.post.id, extra: st.extra.map(function (p) { return p.id; }), picked: st.picked, moreMode: st.moreMode })); } catch (e) {}
  }
  function load() { try { return JSON.parse(sessionStorage.getItem(KEY) || "null"); } catch (e) { return null; } }

  function video(p, cls) {
    var v = el("video", cls || "cr-video");
    v.src = vidSrc(p) + "?v=" + encodeURIComponent(p.mediaId || "");
    v.muted = true; v.loop = true; v.playsInline = true; v.controls = false;
    v.setAttribute("playsinline", "");
    if (cls === "cr-thumb") {
      // small previews sit still on a frame and only play while you hover:
      // five videos looping at once is what made this step feel laggy
      v.preload = "metadata";
      v.src += "#t=0.8";
      v.addEventListener("mouseenter", function () { v.play().catch(function () {}); });
      v.addEventListener("mouseleave", function () { v.pause(); });
    } else {
      v.autoplay = true;
      v.addEventListener("click", function () { if (v.paused) v.play(); else v.pause(); });
    }
    if (p.studio && p.studio.format) v.dataset.format = p.studio.format;
    return v;
  }

  /* The big video on the Review step: tap it to play or pause (the first tap
     turns the sound on), a scrubber and time underneath, and a button for
     full screen. Sized to fit the window, never taller than the screen. */
  function player(p) {
    var wrap = el("div", "cr-player");
    var v = video(p);
    v.controls = false;
    var cover = el("button", "cr-pl-big");
    cover.type = "button";
    cover.setAttribute("aria-label", "Play");
    cover.innerHTML = '<svg viewBox="0 0 24 24" width="30" height="30"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>';
    var bar = el("div", "cr-pl-bar");
    var pp = el("button", "cr-pl-btn");
    pp.type = "button";
    var range = el("input", "cr-pl-range");
    range.type = "range"; range.min = 0; range.max = 1000; range.value = 0;
    var time = el("span", "cr-pl-time", "0:00");
    var snd = el("button", "cr-pl-btn");
    snd.type = "button";
    var full = el("button", "cr-pl-btn");
    full.type = "button";
    full.setAttribute("aria-label", "Full screen");
    full.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
    var PLAY = '<svg viewBox="0 0 24 24" width="17" height="17"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>';
    var PAUSE = '<svg viewBox="0 0 24 24" width="17" height="17"><rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/></svg>';
    var ON = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
    var OFF = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M17 9l5 6M22 9l-5 6"/></svg>';
    function fmt(t) { t = Math.max(0, Math.floor(t || 0)); return Math.floor(t / 60) + ":" + ("0" + (t % 60)).slice(-2); }
    function sync() {
      pp.innerHTML = v.paused ? PLAY : PAUSE;
      pp.setAttribute("aria-label", v.paused ? "Play" : "Pause");
      snd.innerHTML = v.muted ? OFF : ON;
      snd.setAttribute("aria-label", v.muted ? "Sound on" : "Sound off");
      wrap.classList.toggle("paused", v.paused);
    }
    var touched = false;
    function toggle() {
      if (!touched) { touched = true; v.muted = false; v.currentTime = 0; v.play(); }
      else if (v.paused) v.play(); else v.pause();
    }
    var fresh = v.cloneNode(false);
    v.parentNode && v.parentNode.replaceChild(fresh, v);
    // video() adds its own click toggle; swap in a clean element so taps go through toggle()
    v = fresh;
    v.muted = true; v.loop = true; v.playsInline = true; v.autoplay = true;
    v.addEventListener("click", toggle);
    cover.addEventListener("click", toggle);
    pp.addEventListener("click", toggle);
    snd.addEventListener("click", function () { touched = true; v.muted = !v.muted; if (v.paused) v.play(); sync(); });
    full.addEventListener("click", function () {
      var f = v.requestFullscreen || v.webkitRequestFullscreen || v.webkitEnterFullscreen;
      if (f) { v.muted = false; touched = true; f.call(v); v.play(); }
    });
    range.addEventListener("input", function () { if (v.duration) v.currentTime = v.duration * range.value / 1000; });
    v.addEventListener("timeupdate", function () {
      if (v.duration) range.value = Math.round(1000 * v.currentTime / v.duration);
      time.textContent = fmt(v.currentTime) + " / " + fmt(v.duration);
      range.style.setProperty("--p", (range.value / 10) + "%");
    });
    ["play", "pause", "volumechange"].forEach(function (e) { v.addEventListener(e, sync); });
    bar.appendChild(pp); bar.appendChild(range); bar.appendChild(time); bar.appendChild(snd); bar.appendChild(full);
    var box = el("div", "cr-pl-box");
    box.appendChild(v); box.appendChild(cover);
    wrap.appendChild(box); wrap.appendChild(bar);
    sync();
    return wrap;
  }


  /* Wait estimates. Start from a sensible guess, then learn from how long
     this browser's own jobs really took (blended, so one slow run doesn't
     swing it). Stored per kind of job, per unit (a video). */
  var WAIT_DEFAULT = { create: 18, change: 16, more: 13 };
  /* Signature videos render in the background: the server answers with the
     post straight away (studio.rendering), and we wait here until the video
     is on it. Resolves with the finished post, rejects with the render error. */
  /* The server knows how long its renders really take: follow its estimate. With
     several videos in flight (Make more) the wait is the slowest one. */
  var curBusy = null;
  function followEta(p) {
    if (!curBusy || !curBusy.isConnected || !p || !p.render || !(p.render.eta >= 0)) return;
    curBusy.etas[p.id] = p.render.eta;
    var max = 0;
    for (var k in curBusy.etas) max = Math.max(max, curBusy.etas[k]);
    curBusy.setLeft(max);
  }
  function ready(p) {
    followEta(p);
    if (!p || !p.studio || !p.studio.rendering) {
      if (p && p.studio && p.studio.renderError) return Promise.reject(Object.assign(new Error(p.studio.renderError), { needsCredits: !!p.studio.needsCredits }));
      return Promise.resolve(p);
    }
    return new Promise(function (resolve, reject) {
      var tries = 0;
      (function tick() {
        setTimeout(function () {
          HL.api("/api/studio/" + p.id).then(function (np) {
            if (np.studio && np.studio.rendering) {
              if (++tries < 200) { followEta(np); return tick(); }
              return reject(new Error("Sage is taking too long on this one. Try again."));
            }
            if (curBusy) delete curBusy.etas[np.id];
            if (np.studio && np.studio.renderError) return reject(Object.assign(new Error(np.studio.renderError), { needsCredits: !!np.studio.needsCredits }));
            resolve(np);
          }).catch(function (e) { if (++tries < 240) tick(); else reject(e); });
        }, 2500);
      })();
    });
  }
  // tick every step and fill the bar for a beat before showing the result
  function ticked(x) {
    if (!curBusy || !curBusy.isConnected || !curBusy.finish) return x;
    curBusy.finish();
    return new Promise(function (r) { setTimeout(function () { r(x); }, 450); });
  }
  function readyAll(res) {
    return Promise.all((res.posts || []).map(ready)).then(function (posts) { return Object.assign({}, res, { posts: posts }); });
  }

  function waitEst(kind, units) {
    var v = parseFloat(localStorage.getItem("hl.wait." + kind));
    var per = v > 0 ? v : WAIT_DEFAULT[kind] || 18;
    return Math.max(4, per * (units || 1));
  }
  function waitLearn(kind, started, units) {
    var took = (Date.now() - started) / 1000 / (units || 1);
    if (!(took > 1 && took < 600)) return;
    var old = parseFloat(localStorage.getItem("hl.wait." + kind));
    var next = old > 0 ? old * 0.5 + took * 0.5 : took;
    try { localStorage.setItem("hl.wait." + kind, next.toFixed(1)); } catch (e) { /* private mode */ }
  }
  function leftLabel(sec) {
    if (sec <= 3) return "A few seconds left";
    if (sec < 60) return "About " + (sec > 10 ? Math.ceil(sec / 5) * 5 : Math.ceil(sec)) + " seconds left";
    var m = Math.floor(sec / 60), r = Math.ceil((sec % 60) / 10) * 10;
    if (r === 60) { m++; r = 0; }
    return "About " + m + " min" + (r ? " " + r + " sec" : "") + " left";
  }

  /* The wait, kept calm: a video frame being drawn, the steps Sage is on
     (done ones ticked, the current one with a quiet spinner), a thin bar and
     an honest time left. Steps follow the estimate, not a fixed clock. */
  function busy(msg, steps, shapes, est, onBack) {
    var box = el("div", "cr-busy cr-load");
    if (onBack) box.appendChild(backBtn(onBack));
    var list = steps && steps.length ? steps.filter(function (x) { return !/nearly there/i.test(x); }) : [msg || "Working on it…"];

    var frame = el("div", "cr-lf");
    frame.innerHTML = '<i class="cr-lf-a"></i><i class="cr-lf-b"></i><i class="cr-lf-c"></i><span class="cr-lf-play"></span>';
    var row = el("div", "cr-lrow");
    var side = el("div", "cr-lside");
    row.appendChild(frame);
    row.appendChild(side);
    box.appendChild(row);

    var ol = el("ol", "cr-lsteps");
    var rows = list.map(function (txt) {
      var li = el("li", null);
      li.appendChild(el("span", "cr-st-i"));
      li.appendChild(el("span", "cr-st-t", txt.replace(/…$/, "")));
      ol.appendChild(li);
      return li;
    });
    side.appendChild(ol);

    var bar = el("div", "cr-bar");
    var fill = el("span");
    bar.appendChild(fill);
    side.appendChild(bar);
    var eta = el("p", "cr-eta");
    side.appendChild(eta);

    var started = Date.now();
    box.etas = {};
    box.setLeft = function (left) { est = Math.max(4, (Date.now() - started) / 1000 + left); };
    curBusy = box;

    var at = -1;
    function step(n) {
      if (n === at) return;
      at = n;
      rows.forEach(function (li, k) { li.className = k < n ? "done" : k === n ? "now" : ""; });
    }
    step(0);
    box.finish = function () { clearInterval(tick); fill.style.width = "100%"; step(rows.length); eta.textContent = "Done"; };
    var tick = setInterval(function () {
      if (!box.isConnected) return clearInterval(tick);
      var sec = (Date.now() - started) / 1000;
      var e = est || 30;
      var p = sec <= e ? 94 * sec / e : 94 + 5 * (1 - Math.exp(-(sec - e) / 20));
      fill.style.width = p.toFixed(1) + "%";
      step(Math.min(rows.length - 1, Math.floor((Math.min(p, 93.9) / 94) * rows.length)));
      var txt = !est ? "" : sec <= e ? leftLabel(e - sec) : "Taking a little longer than usual…";
      if (eta.textContent !== txt) eta.textContent = txt;
    }, 200);
    return box;
  }

  /* Owners never see a technical message: out of credits says so (with the way
     to fix it); anything else is one plain line and Try again. The detail is in
     the server log. */
  function backBtn(fn) {
    var b = el("button", "cr-back", "Back");
    b.type = "button";
    b.insertAdjacentHTML("afterbegin", '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>');
    b.addEventListener("click", fn);
    return b;
  }

  function errorBox(e, retry) {
    var box = el("div", "cr-err");
    var credits = e && (e.needsCredits || /credit/i.test(e.message || ""));
    var msg = credits ? "You're out of credits for videos."
      : e && e.status && e.status < 500 && e.message && e.message.length < 120 && !/ffmpeg|render|SIGKILL|code null/i.test(e.message) ? e.message
      : "Sage couldn't finish that one. Try again.";
    box.appendChild(el("p", null, msg));
    if (credits) {
      var b = el("a", "cr-link", "Top up credits");
      b.href = "#/billing";
      box.appendChild(b);
    }
    if (retry) {
      var r = el("button", "cr-btn ghost", "Try again");
      r.type = "button";
      r.addEventListener("click", retry);
      box.appendChild(r);
    }
    return box;
  }

  /* Click a "Coming up" row: the same pop-up as the Home widgets (mx-ov / mx,
     so it fades and lifts the same way), a little narrower, with the video
     playable on the left and everything about the post on the right. */
  function openPreview(p, all, actions) {
    var wrap = el("div", "mx-ov");
    var box = el("div", "mx cr-pv");
    wrap.appendChild(box);
    document.body.appendChild(wrap);
    requestAnimationFrame(function () { wrap.classList.add("in"); });
    function close() {
      wrap.classList.remove("in");
      Array.prototype.forEach.call(box.querySelectorAll("video"), function (v) { v.pause(); });
      setTimeout(function () { wrap.remove(); }, 200);
      document.removeEventListener("keydown", onKey);
    }
    function onKey(e) { if (e.key === "Escape") close(); }
    document.addEventListener("keydown", onKey);
    wrap.addEventListener("click", function (e) { if (e.target === wrap) close(); });

    var x = el("button", "mx-x cr-pv-x", "✕");
    x.type = "button"; x.setAttribute("aria-label", "Close");
    x.addEventListener("click", close);
    box.appendChild(x);

    var grid = el("div", "cr-pv-g");
    var media = el("div", "cr-pv-m");
    if (p.mediaFile && p.isVideo) {
      var v = el("video");
      v.src = vidSrc(p) + "?v=" + encodeURIComponent(p.mediaId || "");
      v.controls = true; v.playsInline = true; v.autoplay = true; v.muted = true; v.loop = true;
      v.setAttribute("playsinline", "");
      media.appendChild(v);
    } else if (p.mediaFile || p.mediaUrl) {
      var im = el("img"); im.src = p.mediaFile ? vidSrc(p) : p.mediaUrl; im.alt = "";
      media.appendChild(im);
    } else {
      media.appendChild(el("div", "cr-pv-none", "No picture or video"));
    }
    grid.appendChild(media);

    var info = el("div", "cr-pv-i");
    var status = { scheduled: "Scheduled", published: p.simulated !== false ? "Preview" : "Posted", failed: "Failed", draft: "Draft", cancelled: "Cancelled" }[p.status] || p.status;
    info.appendChild(el("span", "cr-badge " + status.toLowerCase(), status));
    info.appendChild(el("h3", "cr-pv-t", (p.studio && p.studio.title) || (p.content || "").slice(0, 60)));

    // every platform this same piece is going to
    var root = (p.studio && p.studio.copyOf) || p.id;
    var sibs = all.filter(function (x) { return x.id === root || (x.studio && x.studio.copyOf === root); });
    if (!sibs.length) sibs = [p];
    info.appendChild(el("p", "cr-label", "Where"));
    var where = el("div", "cr-pv-where");
    sibs.forEach(function (x) {
      var chip = el("span", "cr-pv-plat");
      var m = HL.platMark ? HL.platMark(x.platform) : null;
      if (m && m.svg) { var ic = el("span", "cr-pv-ic"); ic.innerHTML = m.svg; chip.appendChild(ic); }
      chip.appendChild(el("span", null, platName(x.platform)));
      if (x.status === "published") chip.appendChild(el("i", null, "posted"));
      where.appendChild(chip);
    });
    info.appendChild(where);

    info.appendChild(el("p", "cr-label", "When"));
    info.appendChild(el("p", "cr-pv-when", p.status === "scheduled" ? when(p.scheduledAt)
      : p.status === "published" ? (p.simulated !== false ? "Preview only, " : "Posted ") + when(p.publishedAt || p.createdAt)
      : p.status === "failed" ? "Tried " + when(p.publishedAt || p.createdAt) + (p.error ? " · " + p.error : "")
      : "Not posted yet"));
    if (p.status === "published" && p.simulated !== false) {
      info.appendChild(el("p", "cr-pv-fine", "This didn't go to " + platName(p.platform) + ". No account is connected, so it was only a practice run. Connect your accounts in Connections and posts go out for real."));
    }

    info.appendChild(el("p", "cr-label", "Caption"));
    info.appendChild(el("p", "cr-pv-cap", p.content || ""));
    if ((p.hashtags || []).length) info.appendChild(el("p", "cr-tags", p.hashtags.map(function (h) { return "#" + h; }).join(" ")));

    var acts = el("div", "cr-acts cr-pv-acts");
    (actions || []).forEach(function (a) {
      var b = el(a.href ? "a" : "button", "cr-btn" + (a.primary ? "" : " ghost"), a.label);
      if (a.href) { b.href = a.href; if (a.download) b.setAttribute("download", a.download); }
      else b.type = "button";
      b.addEventListener("click", function () { if (a.run) { close(); a.run(); } });
      acts.appendChild(b);
    });
    info.appendChild(acts);
    grid.appendChild(info);
    box.appendChild(grid);
  }

  HL.pages.social = {
    title: "Social",
    render: function () {
      // The Brand Profile still lives on the old page.
      if (/tab=brand/.test(location.hash) && HL.pages.socialClassic) {
        HL._socialOnly = "brand";
        return HL.pages.socialClassic.render();
      }
      if (/tab=queue/.test(location.hash) && HL.pages.socialClassic) {
        HL._socialOnly = "queue";
        return HL.pages.socialClassic.render();
      }
      return Promise.all([
        HL.api("/api/studio/settings"),
        HL.api("/api/posts"),
      ]).then(function (res) { return build(res[0], res[1]); });
    },
  };

  function build(settings, posts) {
    var st = { gen: 0, step: 0, post: null, extra: [], picked: [], moreMode: "series", busy: false,
      platforms: settings.platforms.slice(), whenMode: "now", whenAt: "", format: settings.format, idea: "",
      count: 1, song: localStorage.getItem("hl.song") || "upbeat",
      look: localStorage.getItem("hl.look") || "", tone: localStorage.getItem("hl.tone") || "" };
    var root = el("div", "cr");

    // ---- header: title + involvement switch -------------------------------
    var head = el("div", "cr-head");
    var ht = el("div");
    ht.appendChild(el("h1", "h3-date cr-title", "Social"));
    ht.appendChild(el("p", "cr-sub", "Describe it. Sage makes the video. You post it."));
    head.appendChild(ht);
    var inv = el("div", "cr-inv");
    inv.appendChild(el("span", "cr-inv-k", "Posting"));
    var seg = el("div", "cr-seg");
    var thumb = el("span", "cr-seg-thumb");
    seg.appendChild(thumb);
    var invHint = el("p", "cr-inv-hint");
    function paintInv() {
      var on = null;
      Array.prototype.forEach.call(seg.querySelectorAll("button"), function (b) {
        var yes = b.dataset.id === settings.involvement;
        b.classList.toggle("on", yes);
        b.setAttribute("aria-pressed", yes);
        if (yes) on = b;
      });
      // the white pill slides under the chosen option, like iOS
      requestAnimationFrame(function () {
        if (!on || !on.offsetWidth) return;
        thumb.style.width = on.offsetWidth + "px";
        thumb.style.transform = "translateX(" + (on.offsetLeft - 3) + "px)";
      });
      invHint.textContent = LEVELS.filter(function (l) { return l.id === settings.involvement; })[0].hint;
    }
    LEVELS.forEach(function (l) {
      var b = el("button", null, l.label);
      b.type = "button"; b.dataset.id = l.id;
      b.addEventListener("click", function () {
        if (settings.involvement === l.id) return;
        settings.involvement = l.id;
        paintInv(); paint();
        HL.post("/api/studio/settings", { involvement: l.id }, "PATCH").catch(function (e) { HL.toast(e.message, true); });
      });
      seg.appendChild(b);
    });
    inv.appendChild(seg);
    inv.appendChild(invHint);
    head.appendChild(inv);
    root.appendChild(head);
    // totals strip (followers, views, likes, posts) → full results on Analytics
    if (HL.socialStats) root.appendChild(HL.socialStats.summary(el("div")));
    paintInv();

    // ---- stepper ----------------------------------------------------------
    var stepper = el("ol", "cr-steps");
    STEPS.forEach(function (s, i) {
      var li = el("li");
      li.appendChild(el("span", "cr-dot", String(i + 1)));
      li.appendChild(el("span", "cr-step-l", s));
      li.addEventListener("click", function () {
        if (st.busy) return;
        if (i < st.step || (i <= maxStep())) go(i);
      });
      stepper.appendChild(li);
    });
    var makeSec = el("div", "h3-sec cr-sec");
    makeSec.appendChild(el("h2", null, "Make a video"));
    makeSec.appendChild(stepper);
    // two columns: making on the left, what's coming up on the right
    var cols = el("div", "cr-cols");
    var mainCol = el("div", "cr-main");
    cols.appendChild(mainCol);
    root.appendChild(cols);
    mainCol.appendChild(makeSec);

    var card = el("section", "cr-card");
    mainCol.appendChild(card);

    // ---- coming up --------------------------------------------------------
    var list = el("section", "cr-list cr-aside cr-projects");
    cols.insertBefore(list, mainCol);

    function maxStep() { return st.post ? 3 : 0; }
    function go(i) { st.studioId = null; st.step = i; save(st); paint(); }
    function openStudio(id) { st.studioId = id; st.busy = false; st.step = 0; paint(); refreshList(); window.scrollTo({ top: 0, behavior: "smooth" }); }

    function paint() {
      if (st.studioId) { makeSec.style.display = "none"; return renderStudio(); }
      makeSec.style.display = "";
      Array.prototype.forEach.call(stepper.children, function (li, i) {
        li.classList.toggle("on", i === st.step);
        li.classList.toggle("done", i < st.step);
        li.classList.toggle("can", !st.busy && i <= maxStep() && i !== st.step);
      });
      card.innerHTML = "";
      card.className = "cr-card h3-panel step-" + st.step;
      [step1, step2, step3, step4, done][st.step]();
      // every step after Describe can go back one
      if (st.step >= 1 && st.step <= 3 && !st.busy) {
        var to = st.step - 1;
        card.insertBefore(backBtn(function () { go(to); }), card.firstChild);
      }
    }

    // ---- step 1: describe -------------------------------------------------
    function step1() {
      card.appendChild(el("h3", "cr-q", "What should we post?"));
      var ta = el("textarea", "cr-ta");
      ta.placeholder = "e.g. Weekend service special: free safety check, same-day turnaround, book online";
      ta.rows = 3; ta.maxLength = 600; ta.value = st.idea;
      ta.addEventListener("input", function () { st.idea = ta.value; mk.disabled = ta.value.trim().length < 3; });
      ta.addEventListener("keydown", function (e) { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) mk.click(); });
      card.appendChild(ta);

      var need = el("p", "cr-need");
      var chips = el("div", "cr-chips");
      card.appendChild(el("p", "cr-chips-l", "Not sure? Start with one of these:"));
      IDEAS.forEach(function (t) {
        var c = el("button", "cr-chip", t.label);
        c.type = "button";
        c.addEventListener("click", function () {
          ta.value = st.idea = t.text;
          need.textContent = t.need;
          Array.prototype.forEach.call(chips.children, function (x) { x.classList.toggle("on", x === c); });
          mk.disabled = true;               // they still need to fill in the details
          ta.focus();
          ta.setSelectionRange(ta.value.length, ta.value.length);
        });
        chips.appendChild(c);
      });
      card.appendChild(chips);
      card.insertBefore(need, chips.previousSibling);
      ta.addEventListener("input", function () {
        var t = IDEAS.filter(function (x) { return ta.value.indexOf(x.text) === 0; })[0];
        mk.disabled = ta.value.trim().length < 3 || (t && ta.value.trim().length <= t.text.trim().length + 2);
      });

      var row = el("div", "cr-row");
      var fmts = el("div", "cr-pills");
      FORMATS.forEach(function (f) {
        var b = el("button", "cr-pill" + (st.format === f.id ? " on" : ""));
        b.type = "button";
        b.appendChild(el("b", null, f.label));
        b.appendChild(el("span", null, f.sub));
        b.addEventListener("click", function () {
          st.format = f.id;
          Array.prototype.forEach.call(fmts.children, function (x) { x.classList.toggle("on", x === b); });
        });
        fmts.appendChild(b);
      });
      row.appendChild(fmts);

      // how it should look and sound: asked before Sage starts
      var style = el("div", "cr-style");
      function choice(label, key, list) {
        var box = el("div", "cr-opt");
        box.appendChild(el("p", "cr-label", label));
        var pills = el("div", "cr-pills cr-wrap");
        list.forEach(function (o) {
          var b = el("button", "cr-pill cr-sty" + (st[key] === o[0] ? " on" : ""));
          b.type = "button";
          b.appendChild(el("b", null, o[1]));
          if (o[2]) b.appendChild(el("span", null, o[2]));
          b.addEventListener("click", function () {
            st[key] = o[0];
            try { localStorage.setItem("hl." + key, o[0]); } catch (e) { /* private mode */ }
            Array.prototype.forEach.call(pills.children, function (x) { x.classList.toggle("on", x === b); });
          });
          pills.appendChild(b);
        });
        box.appendChild(pills);
        style.appendChild(box);
      }
      choice("What tone?", "tone", [["", "Sage picks"], ["friendly", "Friendly"], ["professional", "Professional"], ["exciting", "Exciting"], ["funny", "Funny"]]);
      card.appendChild(style);

      // how many videos at once (1-5)
      var opts = el("div", "cr-opts");
      var cntBox = el("div", "cr-opt");
      cntBox.appendChild(el("p", "cr-label", "How many"));
      var cnt = el("div", "cr-pills cr-count");
      [1, 2, 3, 4, 5].forEach(function (k) {
        var b = el("button", "cr-pill" + (st.count === k ? " on" : ""), String(k));
        b.type = "button";
        b.addEventListener("click", function () {
          st.count = k;
          Array.prototype.forEach.call(cnt.children, function (x) { x.classList.toggle("on", x === b); });
          mk.textContent = k > 1 ? "Make " + k + " videos" : "Make it";
          cntHint.textContent = countHint(k);
        });
        cnt.appendChild(b);
      });
      cntBox.appendChild(cnt);
      var cntHint = el("p", "cr-hint", countHint(st.count));
      cntBox.appendChild(cntHint);
      opts.appendChild(cntBox);
      function countHint(k) {
        if (k === 1) return "One video.";
        return settings.involvement === "auto" ? k + " different videos. Sage posts one a day, starting tomorrow." : k + " different videos, saved as drafts for you to check.";
      }

      // the song
      var songBox = el("div", "cr-opt cr-songs");
      songBox.appendChild(el("p", "cr-label", "Song"));
      var songList = el("div", "cr-pills cr-songlist");
      songBox.appendChild(songList);
      songBox.appendChild(el("p", "cr-hint", "All copyright-free. Tap ▶ to listen."));
      opts.appendChild(songBox);
      card.appendChild(opts);
      var player = null;
      function playSong(id, btn) {
        if (player) { player.pause(); var was = player._id; player = null; songList.querySelectorAll(".cr-play.on").forEach(function (x) { x.classList.remove("on"); x.textContent = "▶"; }); if (was === id) return; }
        player = new Audio("/api/music/" + encodeURIComponent(id) + "/play");
        player._id = id;
        btn.classList.add("on"); btn.textContent = "❚❚";
        player.play().catch(function () {});
        player.addEventListener("ended", function () { btn.classList.remove("on"); btn.textContent = "▶"; player = null; });
      }
      function paintSongs(lib) {
        songList.innerHTML = "";
        (lib.builtin || []).concat(lib.uploads || []).forEach(function (sg) {
          var b = el("div", "cr-song" + (st.song === sg.id ? " on" : ""));
          b.tabIndex = 0; b.setAttribute("role", "button");
          var tx = el("span", "cr-song-t");
          tx.appendChild(el("b", null, sg.name));
          tx.appendChild(el("i", null, sg.mood));
          b.appendChild(tx);
          if (sg.id !== "none") {
            var pl = el("button", "cr-play", "▶");
            pl.type = "button"; pl.title = "Listen";
            pl.addEventListener("click", function (e) { e.stopPropagation(); playSong(sg.id, pl); });
            b.appendChild(pl);
          }
          if (/^song_/.test(sg.id)) {
            var rm = el("button", "cr-play cr-song-x", "×");
            rm.type = "button"; rm.title = "Remove this song";
            rm.addEventListener("click", function (e) {
              e.stopPropagation();
              HL.api("/api/music/" + encodeURIComponent(sg.id), { method: "DELETE" }).then(function () {
                if (st.song === sg.id) { st.song = "upbeat"; localStorage.setItem("hl.song", "upbeat"); }
                return HL.api("/api/music");
              }).then(paintSongs).catch(function (e2) { HL.toast(e2.message, true); });
            });
            b.appendChild(rm);
          }
          function pick() {
            st.song = sg.id;
            try { localStorage.setItem("hl.song", sg.id); } catch (e) { /* private mode */ }
            Array.prototype.forEach.call(songList.children, function (x) { x.classList.toggle("on", x === b); });
          }
          b.addEventListener("click", pick);
          b.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
          songList.appendChild(b);
        });
        // upload your own
        var up = el("label", "cr-song cr-song-up");
        up.appendChild(el("span", "cr-song-t", "+ Add your own"));
        var fi = el("input"); fi.type = "file"; fi.accept = "audio/*,.mp3,.wav,.m4a,.ogg"; fi.hidden = true;
        up.appendChild(fi);
        fi.addEventListener("change", function () {
          var f = fi.files && fi.files[0];
          fi.value = "";
          if (!f) return;
          var bx = el("div", "cr-rights");
          var lab = el("label");
          var ck = el("input"); ck.type = "checkbox";
          lab.appendChild(ck);
          lab.appendChild(document.createTextNode(" I own \"" + f.name + "\" or it's royalty-free, and can use it on social media."));
          bx.appendChild(lab);
          var go2 = el("button", "cr-mini", "Add song"); go2.type = "button"; go2.disabled = true;
          var no = el("button", "cr-mini", "Cancel"); no.type = "button";
          ck.addEventListener("change", function () { go2.disabled = !ck.checked; });
          no.addEventListener("click", function () { bx.remove(); });
          go2.addEventListener("click", function () {
            go2.disabled = true; go2.textContent = "Adding…";
            fetch("/api/music?rights=1&name=" + encodeURIComponent(f.name), { method: "POST", body: f, headers: { "Content-Type": f.type || "application/octet-stream" }, credentials: "same-origin" })
              .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Couldn't add that song."); return j; }); })
              .then(function (sg) { st.song = sg.id; localStorage.setItem("hl.song", sg.id); bx.remove(); return HL.api("/api/music"); })
              .then(paintSongs)
              .catch(function (e) { HL.toast(e.message, true); go2.disabled = false; go2.textContent = "Add song"; });
          });
          bx.appendChild(go2); bx.appendChild(no);
          songBox.appendChild(bx);
        });
        songList.appendChild(up);
      }
      HL.api("/api/music").then(paintSongs).catch(function () { paintSongs({ builtin: [{ id: "upbeat", name: "Bright Morning", mood: "Upbeat" }] }); });

      var mk = el("button", "cr-btn", st.count > 1 ? "Make " + st.count + " videos" : "Make it");
      mk.type = "button";
      mk.disabled = st.idea.trim().length < 3;
      mk.addEventListener("click", function () {
        var idea = ta.value.trim();
        if (idea.length < 3) return;
        if (player) { player.pause(); player = null; }
        st.busy = true; paint();
        card.innerHTML = "";
        var g = ++st.gen;
        var holder = el("div");
        card.appendChild(holder);
        holder.appendChild(busy("", ["Sage is reading your idea…"], null, 8));
        HL.post("/api/studio/create", { idea: idea, format: st.format, count: st.count, song: st.song, look: st.look, tone: st.tone, plan: true }).then(function (res) {
          if (g !== st.gen) return refreshList();
          st.busy = false; st.idea = "";
          var first = (res.posts || [])[0];
          if (first) openStudio(first.id); else { paint(); refreshList(); }
        }).catch(function (e) {
          if (g !== st.gen) return;
          st.busy = false; paint();
          card.appendChild(errorBox(e, function () { var b = card.querySelector(".cz-go"); if (b && !b.disabled) b.click(); }));
        });
      });
      row.appendChild(mk);
      card.appendChild(row);

      /* One screen, like Claude Design (Dec 12): the idea box with a bar of
         options under it, then the editing styles as tiles, each showing what
         it costs and how long it takes. */
      var est = settings.estimate || { perVideoMin: 120, perVideoMax: 240 };
      var STYLES = [
        { id: "", name: "Sage picks", sub: "Best fit for your idea" },
        { id: "premium", name: "Dark", sub: "Cinematic and glowing" },
        { id: "studio", name: "Clean", sub: "White and calm" },
        { id: "editorial", name: "Bold", sub: "Huge type, punchy" },
        { id: "playful", name: "Fun", sub: "Bright and bouncy" },
      ];
      var TONE_NAMES = { "": "Sage picks", friendly: "Friendly", professional: "Professional", exciting: "Exciting", funny: "Funny" };
      function creditsText(n) {
        var lo = est.perVideoMin * n, hi = est.perVideoMax * n;
        return (lo === hi ? lo.toLocaleString() : "Up to " + hi.toLocaleString()) + " credits";
      }
      card.innerHTML = "";
      card.classList.add("cz");
      card.appendChild(el("h3", "cz-title", "What should we make?"));
      var box = el("div", "cz-box");
      ta.classList.add("cz-ta");
      ta.rows = 2;
      box.appendChild(ta);
      var bar = el("div", "cz-bar");
      var drawer = el("div", "cz-drawer");
      drawer.hidden = true;
      var tabs = [];
      function chip(label, valueFn, content) {
        var b = el("button", "cz-chip");
        b.type = "button";
        b.appendChild(el("span", "cz-chip-k", label));
        var v = el("span", "cz-chip-v", valueFn());
        b.appendChild(v);
        b._sync = function () { v.textContent = valueFn(); };
        b.addEventListener("click", function () {
          var open = !drawer.hidden && drawer._for === b;
          tabs.forEach(function (t) { t.classList.remove("on"); t.setAttribute("aria-expanded", "false"); });
          drawer.innerHTML = "";
          if (open) { drawer.hidden = true; drawer._for = null; return; }
          drawer.appendChild(content);
          drawer.hidden = false; drawer._for = b;
          b.classList.add("on"); b.setAttribute("aria-expanded", "true");
        });
        tabs.push(b);
        bar.appendChild(b);
      }
      chip("Format", function () { var f = FORMATS.filter(function (x) { return x.id === st.format; })[0] || FORMATS[0]; return f.label + " " + f.sub; }, fmts);
      chip("How many", function () { return st.count + (st.count > 1 ? " videos" : " video"); }, cntBox);
      chip("Tone", function () { return TONE_NAMES[st.tone || ""] || "Sage picks"; }, style);
      chip("Song", function () { var on = songList.querySelector(".cr-song.on b"); return on ? on.textContent : "Bright Morning"; }, songBox);
      var send = el("span", "cz-send");
      var cost = el("span", "cz-cost", creditsText(st.count));
      send.appendChild(cost);
      mk.classList.add("cz-go");
      send.appendChild(mk);
      bar.appendChild(send);
      box.appendChild(bar);
      card.appendChild(box);
      card.appendChild(drawer);
      function syncAll() { tabs.forEach(function (t) { t._sync(); }); cost.textContent = creditsText(st.count); }
      drawer.addEventListener("click", function () { setTimeout(syncAll, 0); });
      setTimeout(syncAll, 400);   // the song list arrives a moment later

      var ideas = el("div", "cz-ideas");
      ideas.appendChild(el("span", "cz-ideas-k", "Not sure? Try:"));
      ideas.appendChild(chips);
      card.appendChild(ideas);
      card.appendChild(need);

      var sty = el("div", "cz-styles");
      sty.appendChild(el("p", "cz-k", "Choose a style"));
      var grid = el("div", "cz-grid");
      STYLES.forEach(function (o) {
        var t = el("button", "cz-tile" + ((st.look || "") === o.id ? " on" : ""));
        t.type = "button";
        t.setAttribute("aria-pressed", (st.look || "") === o.id ? "true" : "false");
        var th = el("span", "cz-th cz-th-" + (o.id || "sage"));
        th.setAttribute("aria-hidden", "true");
        th.appendChild(el("i")); th.appendChild(el("i")); th.appendChild(el("i"));
        t.appendChild(th);
        t.appendChild(el("b", "cz-name", o.name));
        t.appendChild(el("span", "cz-sub", o.sub));
        t.appendChild(el("span", "cz-cr", creditsText(1)));
        t.appendChild(el("span", "cz-min", "About " + (STYLE_MINUTES[o.id] || "1-2") + " min"));
        t.addEventListener("click", function () {
          st.look = o.id;
          try { localStorage.setItem("hl.look", o.id); } catch (e) { /* private mode */ }
          Array.prototype.forEach.call(grid.children, function (x) { var on = x === t; x.classList.toggle("on", on); x.setAttribute("aria-pressed", on ? "true" : "false"); });
        });
        grid.appendChild(t);
      });
      sty.appendChild(grid);
      sty.appendChild(el("p", "cz-note", "Videos are charged for their real length, never more than shown. Each one takes under 5 minutes."));
      card.appendChild(sty);
      setTimeout(function () { ta.focus(); }, 30);
    }


    /* ---- the studio (Dec 12), laid out like HyperFrames: Sage's chat on the
       left, the plan and the cut on a canvas on the right. Sage writes a plan
       first; nothing is made (or charged) until it's approved. ------------- */
    var svTimer = null;
    function projState(p) {
      var x = p.studio || {};
      if (x.planning) return "Writing plan";
      if (x.rendering) return "Making cut " + (x.cut || 1);
      if (x.planReady) return "Plan ready";
      if (x.renderError || x.planError) return "Needs a look";
      return p.mediaFile ? "Ready" : "Draft";
    }
    function ago(iso) {
      var m = Math.round((Date.now() - Date.parse(iso || 0)) / 60000);
      if (m < 1) return "Just now";
      if (m < 60) return m + "m";
      if (m < 1440) return Math.round(m / 60) + "h";
      return Math.round(m / 1440) + "d";
    }
    function clock(fromIso) {
      var sec = Math.max(0, Math.round((Date.now() - Date.parse(fromIso || 0)) / 1000));
      return (sec >= 60 ? Math.floor(sec / 60) + "m " : "") + (sec % 60) + "s";
    }
    var SCENE_NAMES = { title: "Title", words: "Words", stat: "A number", list: "A list", end: "End card", headline: "Headline", inbox: "Inbox", chat: "A chat", calendar: "Calendar", feed: "A feed", team: "The team", icons: "Icons", logo: "Logo", image: "Photo" };
    function sceneText(sc) {
      var items = Array.isArray(sc.items) ? sc.items.map(function (x) { return typeof x === "string" ? x : (x.title || x.text || ""); }).filter(Boolean).join(" \u00b7 ") : "";
      return sc.text || sc.value || sc.title || items || sc.sub || (sc.messages && sc.messages[0] && (sc.messages[0].text || sc.messages[0])) || "";
    }

    function renderStudio() {
      clearInterval(svTimer);
      card.innerHTML = "";
      card.className = "cr-card h3-panel sv-card";
      var id = st.studioId, tab = null, sending = false, lastKey = "";
      var wrap = el("div", "sv");
      // left: Sage
      var chat = el("div", "sv-chat");
      var ch = el("div", "sv-chat-h");
      var who = el("span", "sv-who");
      who.appendChild(el("b", null, "Sage"));
      who.appendChild(el("span", null, "Social media"));
      ch.appendChild(who);
      var title = el("span", "sv-title", "");
      ch.appendChild(title);
      chat.appendChild(ch);
      var log = el("div", "sv-log");
      chat.appendChild(log);
      var form = el("div", "sv-input");
      var ti = el("textarea");
      ti.rows = 2; ti.maxLength = 600; ti.placeholder = "Talk to Sage\u2026";
      var send = el("button", "sv-send", "\u2191");
      send.type = "button"; send.setAttribute("aria-label", "Send");
      form.appendChild(ti); form.appendChild(send);
      chat.appendChild(form);
      // right: the canvas
      var canvas = el("div", "sv-canvas");
      var tabs = el("div", "sv-tabs");
      var tPlan = el("button", "sv-tab", "Plan"); tPlan.type = "button";
      var tCut = el("button", "sv-tab", "Cut"); tCut.type = "button";
      tabs.appendChild(tPlan); tabs.appendChild(tCut);
      canvas.appendChild(tabs);
      var stage = el("div", "sv-stage");
      canvas.appendChild(stage);
      wrap.appendChild(chat); wrap.appendChild(canvas);
      card.appendChild(wrap);
      var post = null;
      tPlan.addEventListener("click", function () { tab = "plan"; lastKey = ""; draw(); });
      tCut.addEventListener("click", function () { tab = "cut"; lastKey = ""; draw(); });

      function sageMsg(text) {
        var m = el("div", "sv-m sage");
        m.appendChild(el("p", null, text));
        return m;
      }
      function youMsg(c) {
        if (c.approved) { var a = el("div", "sv-m you"); a.appendChild(el("span", "sv-approved", c.text)); return a; }
        var m = el("div", "sv-m you");
        m.appendChild(el("p", "sv-bubble", c.text));
        return m;
      }
      function statusRow(label, sub, from) {
        var r = el("div", "sv-status");
        r.appendChild(el("span", "sv-spin"));
        var tx = el("div", "sv-status-t");
        var top = el("div", "sv-status-top");
        top.appendChild(el("b", null, label));
        var t = el("span", "sv-clock", from ? clock(from) : "");
        if (from) t.dataset.from = from;
        top.appendChild(t);
        tx.appendChild(top);
        if (sub) tx.appendChild(el("span", "sv-status-s", sub));
        r.appendChild(tx);
        return r;
      }
      function divider(text) { return el("div", "sv-div", text); }

      function drawLog() {
        var x = post.studio;
        log.innerHTML = "";
        (x.chat || [{ from: "you", text: x.idea || post.content }]).forEach(function (c) { log.appendChild(c.from === "sage" ? sageMsg(c.text) : youMsg(c)); });
        if (x.planning) log.appendChild(statusRow("Writing the plan", "Sage is working out the scenes.", post.createdAt));
        if (x.planError) {
          var pe = sageMsg(x.planError);
          var again = el("button", "sv-btn ghost", "Start again"); again.type = "button";
          again.addEventListener("click", function () { st.studioId = null; go(0); });
          pe.appendChild(again);
          log.appendChild(pe);
        }
        if (x.planReady && !x.rendering) {
          log.appendChild(divider("Plan ready for review"));
          var acts = el("div", "sv-acts");
          var est = settings.estimate || { perVideoMax: 240 };
          var ok = el("button", "sv-btn", "Approve plan"); ok.type = "button";
          acts.appendChild(ok);
          acts.appendChild(el("span", "sv-cost", "Up to " + est.perVideoMax + " credits"));
          ok.addEventListener("click", function () {
            ok.disabled = true; ok.textContent = "Starting\u2026";
            HL.post("/api/studio/" + id + "/approve", {}).then(function (p) { post = p; tab = "cut"; lastKey = ""; draw(); poll(); refreshList(); })
              .catch(function (e) { ok.disabled = false; ok.textContent = "Approve plan"; HL.toast(e.message, true); });
          });
          log.appendChild(acts);
        }
        if (x.rendering) {
          var pr = post.render || x.progress || {};
          var sub = pr.state === "queued" || pr.waiting ? "Waiting its turn" + (pr.waiting ? " (" + pr.waiting + " ahead)" : "") + "."
            : pr.scenes ? "Scene " + (pr.scene || 1) + " of " + pr.scenes + (pr.pct != null ? " \u00b7 " + pr.pct + "%" : "") : "Getting started.";
          log.appendChild(statusRow("Making cut " + (x.cut || 1), sub, x.renderStartedAt));
        }
        if (!x.rendering && x.renderError) {
          var er = sageMsg(x.renderError);
          var tr = el("button", "sv-btn ghost", "Try again"); tr.type = "button";
          tr.addEventListener("click", function () { HL.post("/api/studio/" + id + "/approve", {}).then(function (p) { post = p; lastKey = ""; draw(); poll(); }).catch(function (e) { HL.toast(e.message, true); }); });
          er.appendChild(tr);
          log.appendChild(er);
        }
        if (!x.rendering && !x.planReady && post.mediaFile && !x.renderError) {
          var dm = sageMsg("Cut " + (x.cut || 1) + " is ready. Have a look, tell me what to change, or post it.");
          var a2 = el("div", "sv-acts");
          var pb = el("button", "sv-btn", "Post it"); pb.type = "button";
          pb.addEventListener("click", function () { var pp = post; st.studioId = null; st.post = pp; st.extra = []; st.picked = []; go(3); });
          a2.appendChild(pb);
          var dl = el("a", "sv-btn ghost", "Download"); dl.href = vidSrc(post); dl.setAttribute("download", post.mediaFile);
          a2.appendChild(dl);
          dm.appendChild(a2);
          log.appendChild(dm);
        }
        log.scrollTop = log.scrollHeight;
        var busyNow = x.planning || x.rendering || sending;
        ti.disabled = busyNow; send.disabled = busyNow;
        ti.placeholder = busyNow ? "Sage is working\u2026" : (post.mediaFile ? "Ask for a change. Sage updates the plan for a new cut\u2026" : "Tell Sage what to change in the plan\u2026");
      }

      function drawStage() {
        var x = post.studio;
        if (!tab) tab = x.rendering || post.mediaFile ? "cut" : "plan";
        tPlan.classList.toggle("on", tab === "plan");
        tCut.classList.toggle("on", tab === "cut");
        stage.innerHTML = "";
        stage.className = "sv-stage " + tab;
        if (tab === "plan") {
          var scenes = x.scenes || [];
          if (!scenes.length) { stage.appendChild(el("p", "sv-empty", x.planning ? "The scenes show up here as soon as Sage has written them." : "No plan yet.")); return; }
          var row = el("div", "sv-scenes");
          scenes.forEach(function (sc, i) {
            var c = el("div", "sv-scene");
            c.appendChild(el("p", "sv-scene-t", sceneText(sc) || "\u2014"));
            var f = el("div", "sv-scene-f");
            f.appendChild(el("i", null, String(i + 1)));
            f.appendChild(el("span", null, SCENE_NAMES[sc.type] || "Scene"));
            c.appendChild(f);
            row.appendChild(c);
          });
          stage.appendChild(row);
          stage.appendChild(el("p", "sv-cap", (post.content || "") + (post.hashtags && post.hashtags.length ? "  " + post.hashtags.map(function (h) { return "#" + h; }).join(" ") : "")));
          return;
        }
        // the cut
        var frame = el("div", "sv-frame " + (x.format || "story"));
        if (post.mediaFile) {
          var v = el("video");
          v.src = vidSrc(post); v.controls = true; v.playsInline = true; v.preload = "metadata";
          frame.appendChild(v);
        } else {
          var pr = (post.render || x.progress || {});
          if (pr.preview) { var im = el("img"); im.alt = ""; im.src = "/api/media/file/" + encodeURIComponent(pr.preview) + "?t=" + Date.parse(pr.at || 0); frame.appendChild(im); }
          else frame.appendChild(el("p", "sv-empty", x.planReady || x.planning ? "Approve the plan and the video is made here." : "Getting started\u2026"));
        }
        stage.appendChild(frame);
        if (x.rendering) {
          var toast = el("div", "sv-making");
          toast.appendChild(el("span", "sv-spin"));
          var tt = el("div");
          tt.appendChild(el("b", null, "Making cut " + (x.cut || 1)));
          var p2 = post.render || x.progress || {};
          tt.appendChild(el("span", null, p2.pct != null && p2.state !== "queued" ? p2.pct + "% \u00b7 under 5 minutes" : "Under 5 minutes"));
          toast.appendChild(tt);
          stage.appendChild(toast);
        }
      }

      function draw() {
        if (!post) return;
        title.textContent = post.studio.title || "";
        var key = JSON.stringify([tab, post.studio.chat, post.studio.planning, post.studio.planReady, post.studio.rendering, post.mediaFile, post.studio.renderError, post.studio.planError, post.render && post.render.pct, post.render && post.render.scene, post.render && post.render.preview, post.studio.scenes, sending]);
        if (key === lastKey) { tickClocks(); return; }
        lastKey = key;
        drawLog(); drawStage();
      }
      function tickClocks() { log.querySelectorAll(".sv-clock[data-from]").forEach(function (t) { t.textContent = clock(t.dataset.from); }); }
      function poll() {
        clearInterval(svTimer);
        svTimer = setInterval(function () {
          if (st.studioId !== id || !document.body.contains(card)) { clearInterval(svTimer); return; }
          tickClocks();
        }, 1000);
        (function next() {
          if (st.studioId !== id || !document.body.contains(card)) return;
          HL.api("/api/studio/" + id).then(function (p) {
            if (st.studioId !== id) return;
            var was = post && (post.studio.planning || post.studio.rendering);
            post = p; draw();
            if (p.studio.planning || p.studio.rendering) setTimeout(next, 2000);
            else if (was) refreshList();
          }).catch(function () { setTimeout(next, 4000); });
        })();
      }
      function sendIt() {
        var text = ti.value.trim();
        if (!text || sending || !post) return;
        sending = true;
        post.studio.chat = (post.studio.chat || []).concat([{ from: "you", text: text }]);
        lastKey = ""; draw();
        log.appendChild(statusRow("Updating the plan", "", new Date().toISOString()));
        ti.value = "";
        HL.post("/api/studio/" + id + "/plan", { instruction: text }).then(function (p) {
          sending = false; post = p; tab = "plan"; lastKey = ""; draw(); refreshList();
        }).catch(function (e) {
          sending = false; post.studio.chat = post.studio.chat.slice(0, -1); ti.value = text; lastKey = ""; draw(); HL.toast(e.message, true);
        });
      }
      send.addEventListener("click", sendIt);
      ti.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendIt(); } });
      log.appendChild(statusRow("Opening", "", null));
      poll();
    }

    /* ---- the live view while Sage works ------------------------------------
       One row per video: the frame she's drawing right now, what she's doing
       (writing, waiting its turn, animating scene 3 of 6), a real percentage
       from the renderer and time left worked out from how fast it's going. */
    function watchBatch(posts, g, onLeave) {
      return new Promise(function (resolve, reject) {
        card.innerHTML = "";
        var box = el("div", "cr-batch");
        box.appendChild(backBtn(function () { stop = true; onLeave(); }));
        var head = el("div", "cr-bh");
        var htitle = el("h3", "cr-q", posts.length > 1 ? "Sage is making " + posts.length + " videos" : "Sage is making your video");
        var hsub = el("p", "cr-bsub", "");
        head.appendChild(htitle); head.appendChild(hsub);
        var all = el("div", "cr-bbar"); var allFill = el("i"); all.appendChild(allFill);
        head.appendChild(all);
        box.appendChild(head);
        var rows = {};
        posts.forEach(function (p) {
          var r = el("div", "cr-bi");
          var pv = el("div", "cr-bpv " + (st.format || "story"));
          pv.appendChild(el("i", "cr-bpv-sh"));
          var img = el("img"); img.alt = ""; pv.appendChild(img);
          var vid = null;
          r.appendChild(pv);
          var mid = el("div", "cr-bm");
          var t = el("b", "cr-bt", p.studio && p.studio.title || "Video");
          var stg = el("span", "cr-bs", "");
          var bar = el("div", "cr-bbar sm"); var fill = el("i"); bar.appendChild(fill);
          var meta = el("span", "cr-bmeta", "");
          mid.appendChild(t); mid.appendChild(stg); mid.appendChild(bar); mid.appendChild(meta);
          r.appendChild(mid);
          var pc = el("b", "cr-bpc", "0%");
          r.appendChild(pc);
          box.appendChild(r);
          rows[p.id] = { r: r, img: img, pv: pv, t: t, stg: stg, fill: fill, meta: meta, pc: pc, p: p, vid: vid, done: false, secs: null };
        });
        card.appendChild(box);
        var stop = false, tries = 0;
        function left(sec) { return sec == null ? "" : leftLabel(Math.max(1, sec)); }
        function paintRow(o, p) {
          o.p = p;
          var st2 = p.studio || {}, pr = (p.render) || st2.progress || {};
          var stage = st2.rendering ? pr.state || pr.stage || "queued" : st2.renderError ? "failed" : "done";
          var pct = stage === "done" ? 100 : stage === "rendering" ? Math.max(1, pr.pct || 0) : stage === "writing" ? 3 : 0;
          o.t.textContent = st2.title || "Video";
          o.fill.style.width = pct + "%";
          o.pc.textContent = stage === "failed" ? "" : pct + "%";
          o.r.className = "cr-bi " + stage;
          var lbl = { writing: "Writing the script and picking the scenes", queued: "Script ready, waiting its turn", rendering: "Animating scene " + (pr.scene || 1) + " of " + (pr.scenes || "…"),
            finishing: "Finishing up", done: st2.autoPost === undefined && p.status === "scheduled" ? "Ready and scheduled" : "Ready", failed: st2.renderError || "Didn't finish" }[stage] || "Working…";
          if (stage === "queued" && pr.waiting) lbl = "Script ready · " + pr.waiting + " ahead of it";
          o.stg.textContent = lbl;
          // time left from the real speed of this render
          o.secs = null;
          if (stage === "rendering" && pr.startedAt && pct > 3) {
            var spent = (Date.now() - Date.parse(pr.startedAt)) / 1000;
            o.total = spent / (pct / 100);
            o.secs = o.total - spent;
          }
          o.meta.textContent = stage === "rendering" ? left(o.secs) : stage === "queued" && pr.scenes ? pr.scenes + " scenes" : "";
          if (pr.preview && stage === "rendering") {
            o.img.src = "/api/media/file/" + encodeURIComponent(pr.preview) + "?t=" + Date.parse(pr.at || 0);
            o.pv.classList.add("has");
          }
          if (stage === "done" && p.mediaFile && !o.vid) {
            var v = el("video"); v.src = vidSrc(p); v.muted = true; v.loop = true; v.autoplay = true; v.playsInline = true;
            o.pv.innerHTML = ""; o.pv.appendChild(v); o.pv.classList.add("has"); o.vid = v;
            v.play().catch(function () {});
          }
          o.done = stage === "done" || stage === "failed";
        }
        function paintAll() {
          var ids = Object.keys(rows), done = 0, sum = 0, finished = [], current = null, queued = 0;
          ids.forEach(function (id) {
            var o = rows[id], pr = o.p.render || (o.p.studio || {}).progress || {};
            var stg = o.r.classList;
            if (o.done) done++;
            sum += stg.contains("done") || stg.contains("failed") ? 100 : stg.contains("rendering") ? (pr.pct || 0) : 0;
            if (stg.contains("done") && o.total) finished.push(o.total);
            if (stg.contains("rendering")) current = o;
            if (stg.contains("queued") || stg.contains("writing")) queued++;
          });
          var pct = Math.round(sum / ids.length);
          allFill.style.width = Math.max(2, pct) + "%";
          var per = finished.length ? finished.reduce(function (a, b) { return a + b; }, 0) / finished.length : current && current.total ? current.total : null;
          var secs = current && current.secs != null ? current.secs + queued * (per || 0) : per ? queued * per : null;
          hsub.textContent = (ids.length > 1 ? done + " of " + ids.length + " ready · " : "") + pct + "%" + (secs && per ? " · " + left(secs).replace(/^About /, "about ") : "");
          return done === ids.length;
        }
        function tick() {
          if (stop || g !== st.gen || !card.contains(box)) return;
          Promise.all(Object.keys(rows).map(function (id) {
            return HL.api("/api/studio/" + id).then(function (np) { paintRow(rows[id], np); return np; }).catch(function () { return rows[id].p; });
          })).then(function (list) {
            if (stop || g !== st.gen) return;
            if (paintAll()) {
              var ok = list.filter(function (p) { return p && p.mediaFile && !(p.studio || {}).renderError; });
              if (!ok.length) {
                var e = list[0] && list[0].studio && list[0].studio.renderError;
                return reject(Object.assign(new Error(e || "Sage couldn't finish those. Try again."), { needsCredits: !!(list[0] && list[0].studio && list[0].studio.needsCredits) }));
              }
              hsub.textContent = ok.length === list.length ? "All done" : ok.length + " of " + list.length + " made";
              return setTimeout(function () { resolve(ok); }, 700);
            }
            if (++tries > 1200) return reject(new Error("Sage is taking too long on these. They'll keep going in Coming up."));
            setTimeout(tick, 1500);
          });
        }
        posts.forEach(function (p) { paintRow(rows[p.id], p); });
        paintAll();
        setTimeout(tick, 800);
      });
    }

    // ---- step 2: review & change -----------------------------------------
    function step2() {
      var p = st.post;
      if (!p) return go(0);
      var lay = el("div", "cr-review");
      var left = el("div", "cr-stage");
      left.appendChild(player(p));
      lay.appendChild(left);
      var right = el("div", "cr-side");

      if (p.status === "scheduled") {
        var note = el("div", "cr-note");
        note.textContent = "Scheduled for " + when(p.scheduledAt) + " on " + platName(p.platform) + ". Change anything before then.";
        right.appendChild(note);
      }

      var editing = settings.involvement === "edit";
      right.appendChild(el("p", "cr-label", "Caption"));
      var cap, tags;
      if (editing) {
        cap = el("textarea", "cr-ta sm"); cap.rows = 4; cap.value = p.content || "";
        right.appendChild(cap);
        right.appendChild(el("p", "cr-label", "Hashtags"));
        tags = el("input", "cr-in"); tags.value = (p.hashtags || []).map(function (h) { return "#" + h; }).join(" ");
        right.appendChild(tags);
      } else {
        right.appendChild(el("p", "cr-cap", p.content || ""));
        if ((p.hashtags || []).length) right.appendChild(el("p", "cr-tags", p.hashtags.map(function (h) { return "#" + h; }).join(" ")));
      }

      var scenesBox, themeSel;
      var sig = p.studio.engine === "signature";
      if (editing && sig) {
        // Signature videos: the words on screen change by asking Sage below; captions by hand here.
        var saveC = el("button", "cr-btn ghost", "Save caption");
        saveC.type = "button";
        saveC.addEventListener("click", function () {
          run(HL.post("/api/studio/" + p.id + "/edit", { caption: cap.value, hashtags: tags.value.split(/[\s,]+/).filter(Boolean) }), "Saving…");
        });
        right.appendChild(saveC);
      } else if (editing) {
        right.appendChild(el("p", "cr-label", "Scenes"));
        scenesBox = el("div", "cr-scenes");
        (p.studio.scenes || []).forEach(function (sc, i) { scenesBox.appendChild(sceneRow(sc, i)); });
        right.appendChild(scenesBox);
        right.appendChild(el("p", "cr-label", "Look"));
        themeSel = el("div", "cr-pills");
        ["premium", "studio", "editorial", "playful", "light", "dark"].forEach(function (t) {
          var b = el("button", "cr-pill" + ((p.studio.theme || "light") === t ? " on" : ""), { premium: "Dark", studio: "Studio", editorial: "Editorial", playful: "Playful", light: "Plain light", dark: "Plain dark" }[t]);
          b.type = "button"; b.dataset.t = t;
          b.addEventListener("click", function () { Array.prototype.forEach.call(themeSel.children, function (x) { x.classList.toggle("on", x === b); }); });
          themeSel.appendChild(b);
        });
        right.appendChild(themeSel);
        var saveB = el("button", "cr-btn ghost", "Save my edits");
        saveB.type = "button";
        saveB.addEventListener("click", function () {
          var scenes = Array.prototype.map.call(scenesBox.children, readScene);
          var theme = themeSel.querySelector(".on").dataset.t;
          run(HL.post("/api/studio/" + p.id + "/edit", {
            caption: cap.value, hashtags: tags.value.split(/[\s,]+/).filter(Boolean), scenes: scenes, theme: theme,
          }), "Updating your video…");
        });
        right.appendChild(saveB);
      }

      // change it in words — every level
      var ch = el("form", "cr-change");
      var ci = el("input", "cr-in");
      ci.placeholder = "Change something… e.g. make it punchier, use dark, mention Saturdays";
      ci.maxLength = 400;
      var cb = el("button", "cr-send");
      cb.type = "submit"; cb.setAttribute("aria-label", "Send change");
      cb.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
      ch.appendChild(ci); ch.appendChild(cb);
      ch.addEventListener("submit", function (e) {
        e.preventDefault();
        var t = ci.value.trim();
        if (!t) return ci.focus();
        run(HL.post("/api/studio/" + p.id + "/revise", { instruction: t }), "Making that change…");
      });
      right.appendChild(ch);

      var acts = el("div", "cr-acts");
      if ((p.studio.history || []).length) {
        var u = el("button", "cr-btn ghost", "Undo last change");
        u.type = "button";
        u.addEventListener("click", function () { run(HL.post("/api/studio/" + p.id + "/undo"), "Putting it back…"); });
        acts.appendChild(u);
      }
      var start = el("button", "cr-btn ghost", "Start over");
      start.type = "button";
      start.addEventListener("click", function () { st.post = null; st.extra = []; go(0); });
      acts.appendChild(start);
      var next = el("button", "cr-btn", p.status === "scheduled" ? "Looks good" : "Next");
      next.type = "button";
      next.addEventListener("click", function () { go(2); });
      acts.appendChild(next);
      right.appendChild(acts);

      lay.appendChild(right);
      card.appendChild(lay);

      function run(promise, msg) {
        st.busy = true;
        left.innerHTML = "";
        var g = ++st.gen;
        left.appendChild(busy(msg, null, null, waitEst("change"), function () { st.gen++; st.busy = false; paint(); }));
        right.classList.add("cr-dim");
        var t0 = Date.now();
        promise.then(ready).then(ticked).then(function (np) {
          if (g !== st.gen) { st.post = np; return refreshList(); }
          waitLearn("change", t0);
          st.busy = false; st.post = np; refreshList(); paint();
        }).catch(function (e) {
          if (g !== st.gen) return;
          st.busy = false; paint();
          card.insertBefore(errorBox(e), card.firstChild);
        });
      }
    }

    /* Hand edits: every bit of text in a scene is a box. The scene keeps
       everything else it had (its shapes, slots, colours), so editing the
       words never breaks the animation. */
    var SCENE_NAMES = { title: "Headline", words: "Big line", stat: "Number", list: "List", end: "Ending", headline: "Headline",
      inbox: "Inbox", chat: "Chat", calendar: "Booking", feed: "Jobs done", team: "Team", icons: "Services", logo: "Logo", image: "Photo" };
    function sceneRow(sc, i) {
      var r = el("div", "cr-scene");
      r.dataset.type = sc.type;
      r._sc = JSON.parse(JSON.stringify(sc));
      r.appendChild(el("span", "cr-scene-k", (i + 1) + " · " + (SCENE_NAMES[sc.type] || sc.type)));
      function inp(key, val, ph) {
        var x = el("input", "cr-in sm"); x.dataset.k = key; x.value = val || ""; x.placeholder = ph; r.appendChild(x);
      }
      var t = sc.type;
      if (t === "stat") { inp("value", sc.value, "Number"); inp("label", sc.label, "What it means"); }
      else if (t === "list") { inp("items", (sc.items || []).join(" / "), "Items, separated by /"); }
      else if (t === "chat") {
        inp("name", sc.name, "Who answers");
        (sc.messages || []).forEach(function (m, k) { inp("messages." + k + ".text", m.text, m.from === "customer" ? "Customer says" : "You reply"); });
      } else if (t === "calendar") { inp("name", sc.name, "Who books it"); inp("detail", sc.detail, "Booking line"); }
      else if (t === "end") { inp("text", sc.text, "Business name"); inp("sub", sc.sub, "Button"); inp("url", sc.url, "Website"); }
      else {
        inp("text", sc.text, t === "logo" ? "Business name" : "Text");
        if (t !== "words") inp("sub", sc.sub, t === "logo" ? "Tagline" : "Second line (optional)");
        (sc.items || []).forEach(function (it, k) {
          if (typeof it !== "object") return;
          var key = it.title != null && it.title !== "" ? "title" : it.label != null && it.label !== "" ? "label" : it.from ? "text" : "title";
          inp("items." + k + "." + key, it[key], t === "inbox" ? "Message" : "Item " + (k + 1));
        });
      }
      return r;
    }
    function readScene(r) {
      var o = r._sc ? JSON.parse(JSON.stringify(r._sc)) : { type: r.dataset.type };
      Array.prototype.forEach.call(r.querySelectorAll("input"), function (x) {
        var v = x.value.trim(), k = x.dataset.k;
        if (k === "items" && o.type === "list") { o.items = v.split("/").map(function (s) { return s.trim(); }).filter(Boolean); return; }
        var path = k.split("."), obj = o;
        for (var j = 0; j < path.length - 1; j++) { obj = obj[path[j]]; if (!obj) return; }
        var last = path[path.length - 1];
        if (v) obj[last] = v; else delete obj[last];
      });
      return o;
    }

    // ---- step 3: how many -------------------------------------------------
    function step3() {
      var p = st.post;
      if (!p) return go(0);
      card.appendChild(el("h3", "cr-q", "Want more than one?"));
      card.appendChild(el("p", "cr-sub cr-q-sub", "Pick one. You can also skip this and post just the one you made."));
      var modes = el("div", "cr-modes");
      // little pictures make the difference obvious: same post three ways vs three different posts on three days
      var PIC = {
        versions: '<div class="cr-mpic v"><i></i><i></i><i></i><em>Keep the best</em></div>',
        series: '<div class="cr-mpic s"><i><u>Mon</u></i><i><u>Tue</u></i><i><u>Wed</u></i><em>Post them all</em></div>',
      };
      var MODES = [
        { id: "versions", t: "Try it a few ways", s: "Same post, done differently. You choose the one you like and the rest are thrown away." },
        { id: "series", t: "Make a series", s: "Different posts on the same topic. One goes out each day." },
      ];
      function label() {
        var v = st.moreMode === "versions";
        cntK.textContent = v ? "How many to try" : "How many posts";
        mk.textContent = v ? "Try " + n + " ways" : "Make " + n + " posts";
      }
      MODES.forEach(function (m) {
        var b = el("button", "cr-mode" + (st.moreMode === m.id ? " on" : ""));
        b.type = "button";
        b.insertAdjacentHTML("beforeend", PIC[m.id]);
        b.appendChild(el("b", null, m.t));
        b.appendChild(el("span", null, m.s));
        b.addEventListener("click", function () {
          st.moreMode = m.id; save(st);
          Array.prototype.forEach.call(modes.children, function (x) { x.classList.toggle("on", x === b); });
          label();
        });
        modes.appendChild(b);
      });
      card.appendChild(modes);

      var n = st.moreN || 3;
      var row = el("div", "cr-row");
      var cntWrap = el("div", "cr-cnt");
      var cntK = el("span", "cr-cnt-k");
      var stepper = el("div", "cr-count");
      var minus = el("button", null, "−"), plus = el("button", null, "+"), val = el("span", null, String(n));
      minus.type = plus.type = "button";
      minus.setAttribute("aria-label", "One fewer"); plus.setAttribute("aria-label", "One more");
      minus.addEventListener("click", function () { n = st.moreN = Math.max(1, n - 1); val.textContent = n; label(); });
      plus.addEventListener("click", function () { n = st.moreN = Math.min(6, n + 1); val.textContent = n; label(); });
      stepper.appendChild(minus); stepper.appendChild(val); stepper.appendChild(plus);
      cntWrap.appendChild(cntK); cntWrap.appendChild(stepper);
      row.appendChild(cntWrap);
      var acts = el("div", "cr-acts");
      var skip = el("button", "cr-btn ghost", st.extra.length ? "Next" : "Skip, just this one");
      skip.type = "button";
      skip.addEventListener("click", function () { go(3); });
      var mk = el("button", "cr-btn", "Make them");
      mk.type = "button";
      mk.addEventListener("click", function () {
        st.busy = true; paint();
        card.innerHTML = "";
        var g = ++st.gen;
        card.appendChild(busy("", ["Sage is writing " + n + " more…", "Animating them…", "Rendering the videos…", "This one takes a minute…", "Nearly there…"], null, waitEst("more", n),
          function () { st.gen++; st.busy = false; paint(); HL.toast("Sage will keep making them. They'll show up in Coming up."); }));
        var t0 = Date.now();
        HL.post("/api/studio/" + p.id + "/more", { count: n, mode: st.moreMode }).then(readyAll).then(ticked).then(function (res) {
          if (g !== st.gen) return refreshList();
          waitLearn("more", t0, n);
          var made = res.posts || [];
          st.busy = false;
          if (res.note) HL.toast(res.note, true);
          st.extra = st.extra.concat(made);
          // Versions: nothing picked until you choose. Series: all in.
          if (st.moreMode === "series") st.picked = st.picked.concat(made.map(function (x) { return x.id; }));
          refreshList(); paint();
        }).catch(function (e) { if (g !== st.gen) return; st.busy = false; paint(); card.insertBefore(errorBox(e), card.firstChild); });
      });
      acts.appendChild(skip); acts.appendChild(mk);
      row.appendChild(acts);
      label();
      card.appendChild(row);

      if (st.extra.length) {
        card.appendChild(el("p", "cr-label", st.moreMode === "versions" ? "Tap the ones you want to keep" : "Tap any you don't want to post"));
        var grid = el("div", "cr-grid");
        [p].concat(st.extra).forEach(function (x) {
          var isBase = x.id === p.id;
          var on = isBase ? st.picked.indexOf("!" + p.id) === -1 : st.picked.indexOf(x.id) !== -1;
          var c = el("div", "cr-tile" + (on ? " on" : ""));
          c.appendChild(video(x, "cr-thumb"));
          c.appendChild(el("p", "cr-tile-t", (isBase ? "Original · " : "") + (x.studio.title || x.content || "").slice(0, 60)));
          var tick = el("span", "cr-tick");
          tick.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>';
          c.appendChild(tick);
          c.addEventListener("click", function () {
            var key = isBase ? "!" + p.id : x.id;
            var i = st.picked.indexOf(key);
            // base is "in" unless excluded ("!id"); extras are "out" unless picked
            if (i === -1) st.picked.push(key); else st.picked.splice(i, 1);
            c.classList.toggle("on");
            save(st);
          });
          grid.appendChild(c);
        });
        card.appendChild(grid);
      }
    }

    function chosen() {
      var ids = [];
      if (st.picked.indexOf("!" + st.post.id) === -1) ids.push(st.post.id);
      st.extra.forEach(function (x) { if (st.picked.indexOf(x.id) !== -1) ids.push(x.id); });
      return ids;
    }

    // ---- step 4: post -----------------------------------------------------
    function step4() {
      var p = st.post;
      if (!p) return go(0);
      var ids = chosen();
      var already = p.status === "scheduled" && ids.length === 1 && ids[0] === p.id;
      card.appendChild(el("h3", "cr-q", ids.length > 1 ? "Post these " + ids.length + "?" : "Post it?"));
      if (!ids.length) {
        card.appendChild(el("p", "cr-sub", "Nothing's picked. Go back a step and tap the ones you want."));
        return;
      }
      if (already) {
        card.appendChild(el("p", "cr-sub", "Sage already has this scheduled for " + when(p.scheduledAt) + ". You can change where and when below."));
      }
      card.appendChild(el("p", "cr-label", "Where"));
      var where = el("div", "cr-pills");
      PLATS.forEach(function (pl) {
        var b = el("button", "cr-pill" + (st.platforms.indexOf(pl.id) !== -1 ? " on" : ""), pl.label);
        b.type = "button";
        b.addEventListener("click", function () {
          var i = st.platforms.indexOf(pl.id);
          if (i === -1) st.platforms.push(pl.id); else st.platforms.splice(i, 1);
          b.classList.toggle("on");
          go.disabled = !st.platforms.length;
        });
        where.appendChild(b);
      });
      card.appendChild(where);

      card.appendChild(el("p", "cr-label", "When"));
      var whenRow = el("div", "cr-pills");
      var opts = [{ id: "now", t: "Now" }];
      if (ids.length > 1) opts.push({ id: "spread", t: "One a day from tomorrow" });
      opts.push({ id: "at", t: "Pick a time" });
      if (st.whenMode === "spread" && ids.length < 2) st.whenMode = "now";
      var at = el("input", "cr-in cr-at");
      at.type = "datetime-local";
      var soon = new Date(Date.now() + 36e5); soon.setMinutes(0, 0, 0);
      at.value = st.whenAt || new Date(soon.getTime() - soon.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
      at.hidden = st.whenMode !== "at";
      at.addEventListener("change", function () { st.whenAt = at.value; });
      opts.forEach(function (o) {
        var b = el("button", "cr-pill" + (st.whenMode === o.id ? " on" : ""), o.t);
        b.type = "button";
        b.addEventListener("click", function () {
          st.whenMode = o.id;
          Array.prototype.forEach.call(whenRow.children, function (x) { x.classList.toggle("on", x === b); });
          at.hidden = o.id !== "at";
          go.textContent = o.id === "now" ? "Post now" : "Schedule";
        });
        whenRow.appendChild(b);
      });
      card.appendChild(whenRow);
      card.appendChild(at);

      var acts = el("div", "cr-acts end");
      var go = el("button", "cr-btn", st.whenMode === "now" ? "Post now" : "Schedule");
      go.type = "button";
      go.disabled = !st.platforms.length;
      go.addEventListener("click", function () {
        var w = st.whenMode === "at" ? new Date(at.value).toISOString() : st.whenMode;
        go.disabled = true; go.textContent = "Posting…";
        HL.post("/api/studio/publish", { ids: ids, platforms: st.platforms, when: w }).then(function (out) {
          // versions you didn't pick are thrown away
          st.extra.forEach(function (x) {
            if (ids.indexOf(x.id) === -1 && x.studio && x.studio.role === "version") HL.post("/api/studio/" + x.id + "/discard").catch(function () {});
          });
          HL.post("/api/studio/settings", { platforms: st.platforms }, "PATCH").catch(function () {});
          st.result = out; st.step = 4;
          try { sessionStorage.removeItem(KEY); } catch (e) {}
          refreshList(); paint();
        }).catch(function (e) {
          go.disabled = false; go.textContent = st.whenMode === "now" ? "Post now" : "Schedule";
          card.insertBefore(errorBox(e), card.firstChild);
        });
      });
      acts.appendChild(go);
      card.appendChild(acts);
    }

    function done() {
      var out = st.result || [];
      var live = out.filter(function (r) { return r.status === "published" && r.simulated === false; }).length;
      var practice = out.filter(function (r) { return r.status === "published" && r.simulated !== false; }).length;
      var box = el("div", "cr-done");
      var ring = el("div", "cr-done-ring");
      ring.innerHTML = '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>';
      box.appendChild(ring);
      box.appendChild(el("h3", "cr-q", live ? "Posted" : practice ? "Practice run done" : "Scheduled"));
      var n = function (k) { return k + " post" + (k === 1 ? "" : "s"); };
      box.appendChild(el("p", "cr-sub", live ? n(live) + " sent to your accounts."
        : practice ? "Nothing went to your real pages: no Instagram or TikTok account is connected yet. Connect them in Connections and Post sends them for real."
        : n(out.length) + " lined up. They're in Coming up below."));
      if (practice && !live) ring.classList.add("practice");
      var again = el("button", "cr-btn", "Make another");
      again.type = "button";
      again.addEventListener("click", function () { st.post = null; st.extra = []; st.picked = []; st.result = null; go(0); });
      box.appendChild(again);
      card.appendChild(box);
    }

    // ---- coming up list ---------------------------------------------------
    function refreshList() {
      return HL.api("/api/posts").then(function (ps) { posts = ps; paintList(); }).catch(function () {});
    }
    function paintList() {
      list.innerHTML = "";
      var hd = el("div", "h3-sec cr-sec");
      hd.appendChild(el("h2", null, "Projects"));
      var nw = el("button", "cr-link cr-new", "+ New video");
      nw.type = "button";
      nw.addEventListener("click", function () { st.studioId = null; st.post = null; st.extra = []; go(0); });
      hd.appendChild(nw);
      list.appendChild(hd);
      var brand = el("a", "cr-brandlink", "Brand profile");
      brand.href = "#/social?tab=brand";
      list.appendChild(brand);
      // Dec 12: written posts waiting for an OK (not videos) had nowhere to be seen
      var textDrafts = posts.filter(function (p) { return !p.studio && p.status === "draft"; }).length;
      if (textDrafts) {
        var dl = el("a", "cr-brandlink cr-draftlink", textDrafts + " written post" + (textDrafts > 1 ? "s" : "") + " to review");
        dl.href = "#/social?tab=queue";
        list.appendChild(dl);
      }

      var now = Date.now();
      var drafts = posts.filter(function (p) { return p.studio && p.status === "draft"; })
        .sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
      var upcoming = posts.filter(function (p) { return p.status === "scheduled"; })
        .sort(function (a, b) { return new Date(a.scheduledAt) - new Date(b.scheduledAt); });
      var recent = posts.filter(function (p) { return p.status === "published" || p.status === "failed"; })
        .sort(function (a, b) { return new Date(b.publishedAt || b.createdAt) - new Date(a.publishedAt || a.createdAt); }).slice(0, 5);
      var rows = upcoming.map(function (p) { return [p, "Scheduled", when(p.scheduledAt)]; })
        .concat(drafts.slice(0, 12).map(function (p) { return [p, projState(p), ago(p.createdAt)]; }))
        .concat(recent.map(function (p) { return [p, p.status === "failed" ? "Failed" : p.simulated !== false ? "Preview" : "Posted", when(p.publishedAt || p.createdAt)]; }));
      if (!rows.length) {
        list.appendChild(el("p", "cr-empty", "Nothing yet. What you make and schedule shows up here."));
        list.appendChild(brand);
        return;
      }
      var ul = el("div", "cr-rows");
      rows.forEach(function (r) {
        var p = r[0];
        var row = el("div", "cr-r");
        row.tabIndex = 0;
        row.setAttribute("role", "button");
        function show() {
          if (p.studio && p.status === "draft") return openStudio(p.id);
          var a = [];
          if (p.studio && (p.status === "draft" || p.status === "scheduled")) {
            var target = posts.filter(function (x) { return x.id === ((p.studio && p.studio.copyOf) || p.id); })[0] || p;
            a.push({ label: "Change it", primary: true, run: function () { st.post = target; st.extra = []; st.picked = []; go(1); window.scrollTo({ top: 0, behavior: "smooth" }); } });
          }
          if (p.status === "scheduled") a.push({ label: "Cancel post", run: function () {
            HL.post("/api/posts/" + p.id, { status: "draft" }, "PATCH").then(refreshList).catch(function (e) { HL.toast(e.message, true); }); } });
          if (p.mediaFile) a.push({ label: p.isVideo ? "Download video" : "Download", href: vidSrc(p), download: p.mediaFile });
          openPreview(p, posts, a);
        }
        row.addEventListener("click", function (e) { if (!e.target.closest(".cr-mini")) show(); });
        row.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(); } });
        var th = el("div", "cr-r-th");
        if (p.mediaFile && p.isVideo) { var v = el("video"); v.src = vidSrc(p) + "#t=0.8"; v.muted = true; v.preload = "metadata"; th.appendChild(v); }
        else if (p.mediaFile) { var im = el("img"); im.src = vidSrc(p); im.alt = ""; th.appendChild(im); }
        row.appendChild(th);
        var mid = el("div", "cr-r-mid");
        mid.appendChild(el("p", "cr-r-t", (p.studio && p.studio.title) || (p.content || "").slice(0, 70)));
        var x = p.studio || {};
        var busyRow = x.planning || x.rendering;
        var stLine = el("p", "cr-r-s" + (busyRow ? " busy" : ""));
        if (busyRow) stLine.appendChild(el("i", "cr-r-dot"));
        var making = x.rendering && x.progress && x.progress.stage === "rendering";
        var pc = making ? " \u00b7 " + (x.progress.pct || 0) + "%" : "";
        stLine.appendChild(document.createTextNode(p.studio ? r[1] + pc + " \u00b7 " + r[2] : platName(p.platform) + " \u00b7 " + r[2]));
        mid.appendChild(stLine);
        if (making) { var bar = el("div", "cr-r-bar"); var fill = el("i"); fill.style.width = Math.max(4, x.progress.pct || 0) + "%"; bar.appendChild(fill); mid.appendChild(bar); }
        row.appendChild(mid);
        if (!p.studio) row.appendChild(el("span", "cr-badge " + r[1].toLowerCase(), r[1]));
        if (p.studio && p.id === st.studioId) row.classList.add("on");
        var acts = el("div", "cr-r-acts");
        if (p.studio && (p.status === "draft" || p.status === "scheduled")) {
          var open = el("button", "cr-mini", "Open");
          open.type = "button";
          open.addEventListener("click", function () { if (p.status === "draft") return openStudio(p.id); st.post = p; st.extra = []; st.picked = []; go(1); window.scrollTo({ top: 0, behavior: "smooth" }); });
          acts.appendChild(open);
        }
        if (p.status === "scheduled") {
          var cancel = el("button", "cr-mini", "Cancel");
          cancel.type = "button";
          cancel.addEventListener("click", function () {
            HL.post("/api/posts/" + p.id, { status: "draft" }, "PATCH").then(refreshList).catch(function (e) { HL.toast(e.message, true); });
          });
          acts.appendChild(cancel);
        } else if (p.status === "draft" && p.studio) {
          var del = el("button", "cr-mini", "Delete");
          del.type = "button";
          del.addEventListener("click", function () {
            HL.post("/api/studio/" + p.id + "/discard").then(refreshList).catch(function (e) { HL.toast(e.message, true); });
          });
          acts.appendChild(del);
        }
        row.appendChild(acts);
        ul.appendChild(row);
      });
      list.appendChild(ul);
      // while anything is being planned or made, keep its % fresh
      clearTimeout(listTimer);
      if (posts.some(function (q) { return q.studio && (q.studio.rendering || q.studio.planning); }) && document.body.contains(list))
        listTimer = setTimeout(refreshList, 3000);
    }
    var listTimer = null;

    // ---- resume where you were -------------------------------------------
    var saved = load();
    if (saved && saved.id) {
      var p = posts.filter(function (x) { return x.id === saved.id; })[0];
      if (p && p.studio && p.status !== "published") {
        st.post = p;
        st.extra = (saved.extra || []).map(function (id) { return posts.filter(function (x) { return x.id === id; })[0]; }).filter(Boolean);
        st.picked = saved.picked || [];
        st.moreMode = saved.moreMode || "series";
        st.step = Math.min(saved.step || 1, 3);
      }
    }
    paint();
    paintList();
    return root;
  }
})();
