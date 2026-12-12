/* HarperLinks Business OS — core runtime: router, sidebar, shared widgets. */
(function () {
  "use strict";

  var HL = (window.HL = { pages: {} });

  /* ---------- helpers ---------- */
  HL.$ = function (id) { return document.getElementById(id); };
  HL.el = function (tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  HL.esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  HL.sessionId = "web-" + Math.random().toString(36).slice(2, 10);

  /* What this business calls things. Filled from /api/auth/me at boot; the
     generic words stand in until then so nothing renders blank. A missing
     key returns the key itself rather than "undefined" — a new label added
     to a page should degrade to something readable, not to a bug on screen. */
  HL.niche = { id: "generic", words: {}, stages: {}, suggestions: [] };
  /* ---- theme: light only ----
     Dark mode was removed on Stone's call (Dec 12). These stay as light-only
     helpers because other code still calls them; any stored choice is cleared. */
  HL.themeMode = function () { return "light"; };
  HL.setTheme = function () { HL.applyTheme(); };
  HL.applyTheme = function () {
    try { localStorage.removeItem("hl-theme"); } catch (e) {}
    var d = document.documentElement;
    d.removeAttribute("data-theme");
    d.classList.remove("dark");
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", "#F5F5F7");
  };

  // The greyed-out example in a form field, in this trade's own language.
  // Always a pair [a, b] for the two-column rows, so callers can destructure
  // without checking — a missing trade falls back to plain English, never to
  // an empty box the customer has to guess at.
  HL.eg = function (key, fallback) {
    var ex = (HL.niche.examples && HL.niche.examples[key]) || fallback;
    return ex || (Array.isArray(fallback) ? ["", ""] : "");
  };
  HL.word = function (key, fallback) {
    return (HL.niche.words && HL.niche.words[key]) || fallback || key;
  };
  HL.stageLabel = function (id) {
    return (HL.niche.stages && HL.niche.stages[id]) || (id.charAt(0).toUpperCase() + id.slice(1));
  };

  // Reads (GETs) ride out a deploy or a blip: a dropped connection, a
  // 502/503/504 from the host while the new version starts, or a request
  // that hangs for 15s all retry quietly (about 30s in total) instead of
  // leaving a page stuck on its placeholder. Writes never retry by
  // themselves: sending a post twice could do the thing twice.
  function fetchSteady(path, opts) {
    var isRead = !opts || !opts.method || String(opts.method).toUpperCase() === "GET";
    if (!isRead) return fetch(path, opts);
    var waits = [600, 1500, 3000, 5000, 8000];
    function attempt(n) {
      var ctrl = window.AbortController ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 15000) : null;
      var o = Object.assign({}, opts || {}, ctrl ? { signal: ctrl.signal } : {});
      return fetch(path, o).then(function (r) {
        clearTimeout(timer);
        // Only the host's own error pages: the app sometimes answers 503 in
        // JSON on purpose ("not switched on"), and that's a real answer.
        var fromHost = !/json/i.test(r.headers.get("content-type") || "");
        if ((r.status === 502 || r.status === 503 || r.status === 504) && fromHost && n < waits.length) {
          return new Promise(function (ok) { setTimeout(ok, waits[n]); }).then(function () { return attempt(n + 1); });
        }
        return r;
      }, function (e) {
        clearTimeout(timer);
        if (n >= waits.length) throw e;
        return new Promise(function (ok) { setTimeout(ok, waits[n]); }).then(function () { return attempt(n + 1); });
      });
    }
    return attempt(0);
  }

  HL.api = function (path, opts) {
    return fetchSteady(path, opts).then(function (r) {
      return r.json().then(function (d) {
        // session expired or signed out elsewhere → back to the door
        if (r.status === 401 && d.authRequired) { location.href = "/login.html"; throw new Error("Please sign in."); }
        // a team member without the rights for this: say so plainly, once
        if (r.status === 403 && (d.viewOnly || d.ownerOnly)) {
          if (HL.toast) HL.toast(d.error, true);
          var denied = new Error(d.error);
          denied.denied = true;
          throw denied;
        }
        if (!r.ok) {
          // Railway answers for us when the server is restarting (a deploy)
          // or didn't reply: {"status":"error","message":"Application failed to respond"}
          var msg = d.error || (/failed to respond|restart/i.test(d.message || "")
            ? "The server was restarting and dropped that. Press it again."
            : d.message || "Something went wrong");
          // User-friendly error messages for common issues
          if (msg.includes("API key")) msg = "Invalid API key. Check it and try again.";
          if (msg.includes("network")) msg = "Network error. Check your connection and try again.";
          if (msg.includes("timeout")) msg = "That took too long. Please try again.";
          var err = new Error(msg);
          // Extra context the server chose to send — e.g. exactly what a
          // service replied when a connection test failed.
          if (d.detail) err.detail = d.detail;
          throw err;
        }
        return d;
      }).catch(function (e) {
        if (e instanceof SyntaxError) throw new Error("Server returned invalid data");
        throw e;
      });
    }).catch(function (e) {
      if (e.message.includes("Failed to fetch")) {
        throw new Error("Network error — check your connection and try again");
      }
      throw e;
    });
  };
  HL.post = function (path, body, method) {
    return HL.api(path, { method: method || "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
  };

  // POST that reads server-sent events back as they arrive. onEvent fires per
  // event; the promise settles when the stream closes. Rejects if the browser
  // can't stream, so callers can fall back to a plain POST.
  // `signal` lets the caller abort a turn. It stops the stream being read and
  // closes the connection; the server notices and stops writing. Work already
  // handed to a tool still finishes — see the note where Stop is wired up.
  HL.stream = function (path, body, onEvent, signal) {
    if (!window.ReadableStream || !window.TextDecoder) {
      return Promise.reject(new Error("no streaming"));
    }
    return fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body || {}),
      signal: signal,
    }).then(function (r) {
      if (!r.ok || !r.body) throw new Error("Request failed");
      var reader = r.body.getReader();
      var decoder = new TextDecoder();
      var buf = "";
      function pump() {
        return reader.read().then(function (res) {
          if (res.done) return;
          buf += decoder.decode(res.value, { stream: true });
          var parts = buf.split("\n\n"); // events are separated by a blank line
          buf = parts.pop();
          parts.forEach(function (chunk) {
            var line = chunk.split("\n").filter(function (l) { return l.indexOf("data:") === 0; })[0];
            if (!line) return;
            try { onEvent(JSON.parse(line.slice(5).trim())); } catch (e) { /* partial frame */ }
          });
          return pump();
        });
      }
      return pump();
    });
  };

  /* ================= global work tracker =================
     Any AI run registers here. The sidebar shows a pulsing dot on the page
     the work belongs to, a floating status pill narrates what's happening,
     and a popup lands when it finishes — so switching pages never loses
     sight of running work, and nothing resets. */
  var JOBS = {};
  var jobSeq = 0;

  function pillEl() {
    var p = HL.$("workPill");
    if (!p) {
      p = HL.el("div", "work-pill");
      p.id = "workPill";
      p.innerHTML = '<span class="wp-spin"></span><span class="wp-text"></span><span class="wp-page"></span>';
      p.hidden = true;
      document.body.appendChild(p);
    }
    return p;
  }
  function navDot(page, on) {
    var link = document.querySelector('#sideNav [data-page="' + page + '"]');
    if (!link) return;
    var dot = link.querySelector(".workdot");
    var busyHere = Object.keys(JOBS).some(function (k) { return JOBS[k].page === page; });
    if (on || busyHere) {
      if (!dot) {
        dot = HL.el("span", "workdot");
        link.appendChild(dot);
      }
    } else if (dot) {
      dot.remove();
    }
  }
  function refreshPill() {
    var ids = Object.keys(JOBS);
    var p = pillEl();
    if (!ids.length) { p.hidden = true; return; }
    var j = JOBS[ids[ids.length - 1]];
    p.hidden = false;
    p.classList.remove("done");
    p.querySelector(".wp-text").textContent = j.step || j.label;
    var pageChip = p.querySelector(".wp-page");
    var navItem = HL.NAV.filter(function (n) { return n.id === j.page; })[0];
    pageChip.textContent = navItem ? navItem.label : "";
    pageChip.onclick = function () { location.hash = "#/" + j.page; };
    if (ids.length > 1) p.querySelector(".wp-text").textContent += "  (+" + (ids.length - 1) + " more)";
  }

  /* Which AI is genuinely mid-task right now.
     Driven only by real tool-start / turn-finished events from the server,
     so a face that's moving is a face doing something. Reference-counted:
     two jobs for the same employee won't have the first one to finish stop
     the animation while the second is still running. */
  var EMP_BUSY = {};
  HL.employeeBusy = function (id, on) {
    if (!id) return;
    EMP_BUSY[id] = Math.max(0, (EMP_BUSY[id] || 0) + (on ? 1 : -1));
    var busy = EMP_BUSY[id] > 0;
    document.querySelectorAll('[data-emp="' + id + '"]').forEach(function (el) {
      el.classList.toggle("at-work", busy);
    });
  };
  // Re-apply after a re-render, or a face repainted mid-task would go still
  // while its AI is still working.
  HL.repaintBusy = function () {
    Object.keys(EMP_BUSY).forEach(function (id) {
      if (!EMP_BUSY[id]) return;
      document.querySelectorAll('[data-emp="' + id + '"]').forEach(function (el) {
        el.classList.add("at-work");
      });
    });
  };

  HL.jobStart = function (page, label) {
    var id = "job" + (++jobSeq);
    JOBS[id] = { page: page, label: label, step: "Working on it…" };
    navDot(page, true);
    refreshPill();
    return id;
  };
  HL.jobStep = function (id, step) {
    if (!JOBS[id]) return;
    JOBS[id].step = step;
    refreshPill();
  };
  HL.jobDone = function (id, summary, ok) {
    var j = JOBS[id];
    if (!j) return;
    delete JOBS[id];
    navDot(j.page, false);
    refreshPill();
    // the landing popup — brief, celebratory, honest
    var pop = HL.el("div", "work-done" + (ok === false ? " bad" : ""));
    pop.innerHTML = (ok === false ? "!" : "✓") + " <span>" + HL.esc(summary || j.label) + "</span>";
    document.body.appendChild(pop);
    setTimeout(function () { pop.classList.add("out"); }, 3400);
    setTimeout(function () { pop.remove(); }, 3900);
  };

  /* visible AI usage — HQ bookkeeping, so admins only. Customers pay a flat
     plan; showing them an internal cost meter just reads as a worry. */
  HL.refreshBudget = function () {
    var box = HL.$("usageBox");
    if (!box) return;
    if (!HL.user || HL.user.role !== "admin") { box.hidden = true; return; }
    HL.api("/api/budget").then(function (b) {
      var pct = Math.min(100, Math.round((b.spent / Math.max(0.01, b.cap)) * 100));
      box.hidden = false;
      /* Was one grey line reading "AI usage · A$0.86 of A$50", which is a
         number you have to do arithmetic on to feel. The figure that
         actually matters is what is LEFT, so that is the one set large,
         with the arithmetic already done. */
      var left = Math.max(0, b.cap - b.spent);
      box.querySelector(".ub-label").innerHTML =
        '<span class="ub-k">AI budget</span>' +
        '<span class="ub-v">A$' + left.toFixed(2) + ' <em>left</em></span>';
      var bar = box.querySelector(".ub-fill");
      bar.style.width = Math.max(2, pct) + "%";
      bar.className = "ub-fill" + (pct >= 100 ? " over" : pct >= 80 ? " warn" : "");
      var foot = box.querySelector(".ub-foot");
      if (foot) {
        foot.textContent = pct >= 100
          ? "Used up — resets at the start of next month"
          : "A$" + b.spent.toFixed(2) + " of A$" + b.cap + " used this month";
        foot.className = "ub-foot" + (pct >= 100 ? " over" : pct >= 80 ? " warn" : "");
      }
    }).catch(function () { /* not signed in yet */ });
  };

  /* Type a reply in word by word.
     This logic already existed inside social.js, where nothing else could
     reach it — so the assistant panel just dumped whole replies on screen.
     Promoted here rather than copied, because the last two bugs I fixed were
     both "the same code in two files, fixed in one".

     One chunk per word, whitespace kept, so the text reflows exactly as it
     would have if it had been set all at once — no jitter as lines rewrap.
     Returns a handle with finish(), so a new message or a Stop can land the
     text immediately instead of racing it. */
  HL.typeInto = function (el, text, onTick) {
    var reduce = window.matchMedia
      && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var parts = String(text).match(/\S+\s*/g) || [text];
    if (reduce || parts.length <= 1) {
      el.textContent = text;
      if (onTick) onTick();
      return { finish: function () {}, el: el };
    }
    var i = 0, timer = null, done = false;
    el.textContent = "";
    el.classList.add("typing");
    function finish() {
      if (done) return;
      done = true;
      clearTimeout(timer);
      el.textContent = text;
      el.classList.remove("typing");
      if (onTick) onTick();
    }
    function step() {
      if (done) return;
      el.textContent += parts[i++];
      if (onTick) onTick();
      if (i >= parts.length) { finish(); return; }
      // Faster as the message gets longer, so a paragraph doesn't outstay
      // its welcome, and a beat after a full stop so it reads as speech
      // rather than as a machine emitting characters.
      var pace = Math.max(16, 48 - parts.length * 0.3);
      if (/[.!?]\s*$/.test(parts[i - 1])) pace += 170;
      timer = setTimeout(step, pace);
    }
    timer = setTimeout(step, 90);
    return { finish: finish, el: el };
  };

  var lastToast = { msg: "", at: 0 };
  HL.toast = function (msg, isErr) {
    // the same message twice in a row (a page and its caller both reporting
    // one refusal) shows once
    if (msg === lastToast.msg && Date.now() - lastToast.at < 2500) return;
    lastToast = { msg: msg, at: Date.now() };
    var wrap = HL.$("toastWrap");
    var el = HL.el("div", "toast" + (isErr ? " err" : " ok"), msg);
    wrap.appendChild(el);
    setTimeout(function () { el.classList.add("out"); }, 3400);
    setTimeout(function () { el.remove(); }, 3850);
  };

  // Enhanced feedback for user actions
  HL.showLoading = function (msg) {
    var id = "load" + Math.random().toString(36).slice(2, 8);
    var el = HL.el("div", "work-pill");
    el.id = id;
    el.innerHTML = '<span class="wp-spin"></span><span class="wp-text">' + HL.esc(msg || "Loading…") + "</span>";
    document.body.appendChild(el);
    return function (finalMsg, isError) {
      var el2 = document.getElementById(id);
      if (el2) el2.remove();
      if (finalMsg) HL.toast(finalMsg, isError);
    };
  };

  HL.success = function (msg) {
    HL.toast(msg);
  };

  HL.error = function (msg) {
    HL.toast(msg, true);
  };

  HL.fmtWhen = function (iso) {
    if (!iso) return "";
    return new Date(iso).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  };
  HL.fmtTime = function (iso) {
    return new Date(iso).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" });
  };
  HL.fmtDay = function (iso) {
    return new Date(iso).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });
  };

  HL.PLAT_ICONS = {
    instagram: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r="0.8" fill="currentColor"/></svg>',
    facebook: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 8h3V5h-3a4 4 0 0 0-4 4v2H7v3h3v7h3v-7h3l1-3h-4V9a1 1 0 0 1 1-1z"/></svg>',
    tiktok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4v8.5a3.5 3.5 0 1 1-3.5-3.5M14 4c.4 2.4 2 4 4.5 4.3"/></svg>',
    linkedin: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 10v7M8 7v.1M12 17v-4a2 2 0 0 1 4 0v4"/></svg>',
  };

  /* One face per platform, used everywhere a platform is named.
     The real artwork in HL.BRAND_ICONS is the preferred face — Instagram's
     gradient, TikTok's cyan, YouTube's red — so a connection looks like the
     thing it connects to instead of a two-letter abbreviation. PLAT_ICONS is
     the line-drawn fallback for a platform we have no real mark for.
     `brand` is returned because the two need different CSS: the line icons
     inherit a stroke and fill:none, which would outline every brand path.
     BRAND_ICONS is read at call time, not load time — it lives in pages.js,
     which loads after this file. */
  HL.platMark = function (id) {
    var brand = HL.BRAND_ICONS && HL.BRAND_ICONS[id];
    return { svg: brand || HL.PLAT_ICONS[id] || "", brand: !!brand };
  };

  /* The same mark as markup, in a square tile. `cls` sizes it (pm-sm/pm-md). */
  HL.platMarkHTML = function (id, cls) {
    var m = HL.platMark(id);
    return '<span class="pmark' + (m.brand ? " brand" : "") +
      (cls ? " " + cls : "") + '">' + m.svg + "</span>";
  };

  /* ---------- markdown ----------
     The bot writes markdown and the chat was printing it as plain text, so
     replies arrived full of literal ** and - characters. This renders the
     subset the bot actually uses.

     SAFETY: every character is HTML-escaped FIRST, and the only tags that
     exist afterwards are the ones this function writes itself. There is no
     path for markup in a model reply — or in a customer's name quoted back
     by one — to become live HTML. Link hrefs are restricted to http(s) and
     mailto for the same reason. Keep it that way if you extend this. */
  var EMOJI = /[\u{1F000}-\u{1FAFF}\u{2190}-\u{21FF}\u{2300}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE00}-\u{FE0F}\u{1F1E6}-\u{1F1FF}\u{200D}]/gu;

  /* A backstop, not the fix. The prompt tells every employee not to use
     emoji; this catches the times a model does it anyway, so one stray
     pictograph can't undo the look of the whole product. Arrows and the
     check/cross the UI draws itself are not affected — those are markup,
     and this only ever sees text. */
  HL.stripEmoji = function (s) {
    return String(s == null ? "" : s).replace(EMOJI, "").replace(/[ \t]{2,}/g, " ").trim();
  };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /* Inline: code spans are pulled out FIRST so ** inside one stays literal,
     then put back at the end. The placeholder is NUL-delimited rather than
     something like " 1 " — a bare digit between spaces turns up in ordinary
     sentences ("in 5 days") and would have been swapped for a code span.
     NUL cannot survive esc(), so it can never come from the text itself. */
  function inline(s) {
    var out = [];
    s = s.replace(/`([^`\n]+)`/g, function (_, c) {
      return " " + (out.push("<code>" + c + "</code>") - 1) + " ";
    });
    /* trim() on the captured text: stripping an emoji off the front of
       "**\u{1F3A8} Media**" leaves a space inside the bold. */
    s = s.replace(/\*\*([^*\n]+)\*\*/g, function (_, t) { return "<b>" + t.trim() + "</b>"; })
         .replace(/(^|[^*])\*([^*\n]+)\*/g, function (_, p, t) { return p + "<i>" + t.trim() + "</i>"; })
         .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g,
           '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    return s.replace(/ (\d+) /g, function (_, i) { return out[+i]; });
  }

  /* The reading text, with the markdown markers taken out but the line
     structure kept. The chat types this out word by word and swaps in the
     rendered HTML at the end, so nobody sits watching ** appear one word at
     a time, and the words don't jump when it resolves. */
  HL.mdPlain = function (text) {
    return HL.stripEmoji(text)
      .replace(/```[\s\S]*?```/g, "")
      .replace(/^#{1,4}\s+/gm, "")
      .replace(/\*\*([^*\n]+)\*\*/g, "$1")
      .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1$2")
      .replace(/`([^`\n]+)`/g, "$1")
      .replace(/^\s*[-*\u2022]\s+/gm, "\u2022 ")
      .replace(/\[([^\]\n]+)\]\([^)\s]+\)/g, "$1")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  };

  HL.md = function (text) {
    var lines = esc(HL.stripEmoji(text)).split("\n");
    var html = "", list = null, code = false, buf = [];
    function closeList() { if (list) { html += "</" + list + ">"; list = null; } }
    function flush() {
      if (buf.length) { html += "<p>" + inline(buf.join("<br>")) + "</p>"; buf = []; }
    }
    lines.forEach(function (raw) {
      var line = raw.replace(/\s+$/, "");
      if (/^\s*```/.test(line)) {
        flush(); closeList();
        code = !code;
        html += code ? "<pre><code>" : "</code></pre>";
        return;
      }
      if (code) { html += line + "\n"; return; }
      if (!line.trim()) { flush(); closeList(); return; }

      var h = line.match(/^(#{1,4})\s+(.*)$/);
      if (h) { flush(); closeList(); var n = h[1].length + 2; html += "<h" + n + ">" + inline(h[2]) + "</h" + n + ">"; return; }

      var ul = line.match(/^\s*[-*•]\s+(.*)$/);
      var ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
      if (ul || ol) {
        flush();
        var want = ul ? "ul" : "ol";
        if (list !== want) { closeList(); html += "<" + want + ">"; list = want; }
        html += "<li>" + inline((ul || ol)[1]) + "</li>";
        return;
      }
      closeList();
      buf.push(line);
    });
    flush(); closeList();
    if (code) html += "</code></pre>";
    return html;
  };

  /* ---------- modal ---------- */
  HL.modal = function (title, bodyEl, onSave, saveLabel) {
    var back = HL.$("modalBackdrop"), m = HL.$("modal");
    m.innerHTML = "";
    m.classList.remove("scan-modal", "scan-done", "scan-failed", "thinking", "au-modal");
    m.appendChild(HL.el("h3", null, title));
    m.appendChild(bodyEl);
    var foot = HL.el("div", "m-foot");
    // "Close" when the popup itself already has Cancel buttons in it (a day with bookings)
    var cancel = HL.el("button", "btn ghost", bodyEl.querySelector && [].some.call(bodyEl.querySelectorAll("button"), function (b) { return b.textContent.trim() === "Cancel"; }) ? "Close" : "Cancel");
    cancel.addEventListener("click", HL.closeModal);
    foot.appendChild(cancel);
    if (onSave) {
      var save = HL.el("button", "btn", saveLabel || "Save");
      var saving = false;
      save.addEventListener("click", function () {
        if (saving) return;
        saving = true;
        save.disabled = true;
        Promise.resolve(onSave()).then(function (keepOpen) {
          saving = false;
          save.disabled = false;
          if (!keepOpen) HL.closeModal();
        }).catch(function (e) {
          saving = false;
          save.disabled = false;
          var msg = e.message || "Something went wrong";
          HL.toast(msg, true);
          // Add helpful context in buddy
          if (e.action) {
            HL.guide.show("Oops: " + msg + ". " + e.action);
          }
        });
      });
      foot.appendChild(save);
    }
    m.appendChild(foot);
    back.hidden = false;
    var first = m.querySelector("input,select,textarea");
    if (first) first.focus();
  };
  HL.closeModal = function () { if (HL.modalLocked) return; HL.$("modalBackdrop").hidden = true; };

  /* ---------- watching a website scan happen ----------
     Reading a site takes a minute. The server has always written its real
     progress to /api/scan — which page it's on, how many it has read, how
     many photos it found — and nothing watched it, so the owner stared at a
     frozen button and had no idea whether it was working.

     Every row below appears because a page was genuinely fetched and read.
     The counts are the server's counts. If the crawl dies, the real reason
     is what gets shown. */
  HL.scanWatch = function (url, opts) {
    opts = opts || {};
    var back = HL.$("modalBackdrop"), m = HL.$("modal");
    m.innerHTML = "";
    m.classList.add("scan-modal");

    var head = HL.el("div", "scan-head");
    var orb = HL.el("div", "scan-orb");
    orb.innerHTML = '<span class="scan-ring"></span><span class="scan-doc"></span>';
    head.appendChild(orb);
    var ht = HL.el("div");
    ht.appendChild(HL.el("div", "scan-title", "Reading your website"));
    var hostName = url;
    try { hostName = new URL(/^https?:/.test(url) ? url : "https://" + url).hostname; } catch (e) { /* show it raw */ }
    ht.appendChild(HL.el("div", "scan-host", hostName));
    head.appendChild(ht);
    m.appendChild(head);

    var step = HL.el("div", "scan-step", "Opening the site…");
    m.appendChild(step);

    /* A bar and a rough wait, so it's obviously working. It eases toward the
       end on a clock (a typical read is well under half a minute), creeps
       forward with every page actually read, and only fills completely when
       the server says it's finished — then the findings appear. */
    var EXPECT = 30;                       // seconds, a typical site
    var prog = HL.el("div", "scan-prog");
    var bar = HL.el("div", "scan-bar"); bar.appendChild(HL.el("i"));
    var eta = HL.el("div", "scan-eta", "About " + EXPECT + " seconds");
    prog.appendChild(bar); prog.appendChild(eta);
    m.appendChild(prog);
    m.classList.add("scan-running");
    var t0 = Date.now(), pct = 0, pagesNow = 0;
    function tick() {
      var sec = (Date.now() - t0) / 1000;
      var byTime = 90 * (1 - Math.exp(-sec / (EXPECT * 0.45)));
      pct = Math.max(pct, Math.min(94, byTime + pagesNow * 2));
      bar.firstChild.style.width = pct.toFixed(1) + "%";
      var left = Math.round(EXPECT - sec);
      eta.textContent = left > 5 ? "About " + left + " seconds left" : "Almost done…";
    }
    var clock = setInterval(tick, 250);
    tick();
    function finishBar(cb) {
      clearInterval(clock);
      bar.firstChild.style.width = "100%";
      eta.textContent = "Done";
      setTimeout(function () { m.classList.remove("scan-running"); cb(); }, 650);
    }

    var counts = HL.el("div", "scan-counts");
    var cPages = HL.el("div", "scan-count");
    cPages.innerHTML = '<b>0</b><span>pages read</span>';
    var cPhotos = HL.el("div", "scan-count");
    cPhotos.innerHTML = '<b>0</b><span>words read</span>';
    counts.appendChild(cPages); counts.appendChild(cPhotos);
    m.appendChild(counts);

    var list = HL.el("div", "scan-list");
    m.appendChild(list);

    /* Locked while it reads: no clicking out, no Escape. The button only
       appears once there's a result, and "Great" takes you to the Website
       page to see what was learned. */
    var foot = HL.el("div", "m-foot");
    var close = HL.el("button", "btn", "Great");
    close.hidden = true;
    close.addEventListener("click", function () {
      stop();
      HL.modalLocked = false;
      HL.closeModal();
      m.classList.remove("scan-modal", "scan-done", "scan-failed", "thinking");
      if (!close.dataset.fail) {
        if (!/^#\/website/.test(location.hash)) location.hash = "#/website";
        else if (HL.navigate) HL.navigate();
      }
    });
    foot.appendChild(close);
    m.appendChild(foot);
    HL.modalLocked = true;
    back.hidden = false;

    var seen = {};        // url -> row, so a page never lists twice
    var timer = null, stopped = false;
    function stop() { stopped = true; clearInterval(timer); }

    /* Numbers run up to the real count rather than jumping to it. The target
       is always the server's own figure. */
    function countTo(el, to) {
      var from = Number(el.dataset.n || 0);
      if (to === from) return;
      el.dataset.n = to;
      var t0 = performance.now(), dur = Math.min(900, 250 + Math.abs(to - from));
      (function frame(now) {
        var k = Math.min(1, (now - t0) / dur);
        el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))).toLocaleString();
        if (k < 1 && Number(el.dataset.n) === to) requestAnimationFrame(frame);
      })(t0);
    }
    function paint(scan) {
      if (scan.step) step.textContent = scan.step;
      countTo(cPages.querySelector("b"), scan.pagesRead || 0);
      cPages.querySelector("span").textContent = (scan.pagesRead || 0) === 1 ? "page read" : "pages read";
      countTo(cPhotos.querySelector("b"), scan.wordsRead || 0);
      pagesNow = scan.pagesRead || 0;
      (scan.visited || []).forEach(function (v) {
        if (seen[v.url]) return;
        var row = HL.el("div", "scan-row");
        row.innerHTML = '<span class="scan-tick">✓</span>';
        var t = HL.el("div", "scan-rowt");
        t.appendChild(HL.el("div", "scan-rname", v.title || v.url));
        t.appendChild(HL.el("div", "scan-rurl", v.url));
        row.appendChild(t);
        list.appendChild(row);
        list.scrollTop = list.scrollHeight;
        seen[v.url] = row;
      });
      m.classList.toggle("thinking", scan.status === "thinking");
    }

    return new Promise(function (resolve, reject) {
      timer = setInterval(function () {
        if (stopped) return;
        HL.api("/api/scan").then(function (out) {
          var scan = out.scan || {};
          paint(scan);
          if (scan.status === "done") {
            stop();
            finishBar(function () {
              step.textContent = scan.step || "Done";
              m.classList.add("scan-done");
              orb.classList.add("done");
              close.textContent = "Great — show me my website";
              close.hidden = false;
              HL.modalLocked = false;
              close.focus();
              resolve(scan);
            });
          } else if (scan.status === "failed") {
            stop();
            clearInterval(clock);
            m.classList.remove("scan-running");
            prog.hidden = true;
            m.classList.add("scan-failed");
            step.textContent = scan.error || "The scan failed.";
            close.textContent = "Close";
            close.dataset.fail = "1";
            close.hidden = false;
            HL.modalLocked = false;
            reject(new Error(scan.error || "The scan failed."));
          }
        }).catch(function () { /* a dropped poll is not a failed scan */ });
      }, 700);
    });
  };

  /* ---------- shared widgets ---------- */
  HL.stat = function (label, value, sub, accent) {
    var d = HL.el("div", "stat" + (accent ? " accent" : ""));
    d.appendChild(HL.el("div", "s-label", label));
    var v = HL.el("div", "s-value" + (value === null || value === undefined ? " na" : ""));
    v.textContent = value === null || value === undefined ? "Not connected" : value;
    d.appendChild(v);
    if (sub) d.appendChild(HL.el("div", "s-sub", sub));
    return d;
  };

  // Simple multi-series SVG line chart from /api/stats series.
  /* A line chart you can actually read a number off.
     It was drawing its gridlines in rgba(255,255,255,.06) — a dark-theme
     leftover, so on a white page there were no gridlines at all, just two
     lines floating in space with no scale and no dates. It now carries the
     peak value, a zero line, and the first and last day, which is the
     minimum needed to answer "how many, and when". */
  /* A smooth line through [x, y] points (monotone cubic). It never swings
     past a neighbouring value, so a quiet day can't dip below zero and a
     single busy day reads as a soft rise rather than a spike. */
  HL.smoothD = function (p) {
    var n = p.length;
    if (!n) return "";
    if (n < 3) return p.map(function (q, i) { return (i ? "L" : "M") + q[0].toFixed(1) + " " + q[1].toFixed(1); }).join("");
    var d = [], m = [], i;
    for (i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / ((p[i + 1][0] - p[i][0]) || 1));
    m[0] = d[0]; m[n - 1] = d[n - 2];
    for (i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
    for (i = 0; i < n - 1; i++) {
      if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
      var a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b;
      if (h > 9) { var t = 3 / Math.sqrt(h); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
    }
    var out = "M" + p[0][0].toFixed(1) + " " + p[0][1].toFixed(1);
    for (i = 0; i < n - 1; i++) {
      var dx = (p[i + 1][0] - p[i][0]) / 3;
      out += "C" + (p[i][0] + dx).toFixed(1) + " " + (p[i][1] + m[i] * dx).toFixed(1) + " " +
        (p[i + 1][0] - dx).toFixed(1) + " " + (p[i + 1][1] - m[i + 1] * dx).toFixed(1) + " " +
        p[i + 1][0].toFixed(1) + " " + p[i + 1][1].toFixed(1);
    }
    return out;
  };

  HL.lineChart = function (series, keys, colors, height) {
    var W = 720, H = height || 190;
    var L = 30, R = 10, T = 12, B = 22;        // room for the labels
    var max = 1;
    series.forEach(function (d) { keys.forEach(function (k) { if (d[k] > max) max = d[k]; }); });
    // a round number above the peak, so the top label is a figure a person
    // would say out loud rather than whatever the busiest day happened to be
    var step = Math.pow(10, Math.floor(Math.log10(max)));
    var top = Math.ceil(max / step) * step;
    if (top < 2) top = 2;

    var plotW = W - L - R, plotH = H - T - B;
    var stepX = plotW / Math.max(1, series.length - 1);
    var yOf = function (v) { return T + plotH - (v / top) * plotH; };

    var svg = '<svg viewBox="0 0 ' + W + " " + H + '" style="width:100%;height:auto;display:block"'
      + ' role="img" aria-label="' + keys.join(" and ") + ' per day, peak ' + max + '">';

    // gridlines at 0, half and the top — visible, and labelled at the ends
    [0, top / 2, top].forEach(function (v) {
      var y = yOf(v);
      svg += '<line x1="' + L + '" y1="' + y.toFixed(1) + '" x2="' + (W - R) + '" y2="' + y.toFixed(1)
        + '" stroke="var(--border)" stroke-width="1"' + (v === 0 ? "" : ' stroke-dasharray="3 4"') + "/>";
      svg += '<text x="' + (L - 7) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end"'
        + ' font-size="10" fill="var(--dim)">' + (Number.isInteger(v) ? v : v.toFixed(1)) + "</text>";
    });

    keys.forEach(function (k, ki) {
      var xy = series.map(function (d, i) { return [L + i * stepX, yOf(Number(d[k]) || 0)]; });
      var curve = HL.smoothD(xy);
      if (ki === 0 && xy.length) {
        svg += '<path d="' + curve + "L" + xy[xy.length - 1][0].toFixed(1) + " " + yOf(0).toFixed(1) + "L" + L + " " + yOf(0).toFixed(1)
          + 'Z" fill="' + colors[ki] + '" opacity="0.08"/>';
      }
      /* Depth alone isn't enough to tell four lines apart when they're all
         one hue — "appointments, leads, published, scheduled" came out as
         four nearly identical blues. Each series also gets its own dash, so
         they separate even where they overlap, and for anyone who can't
         distinguish the shades at all. */
      var DASH = ["", "7 5", "2 4", "11 4 2 4"];
      svg += '<path d="' + curve + '" fill="none" stroke="' + colors[ki]
        + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"'
        + (DASH[ki % 4] ? ' stroke-dasharray="' + DASH[ki % 4] + '"' : "") + "/>";
    });

    /* Mark the busiest day. On a real account the line carries the story,
       but a quiet month is mostly a flat zero with one spike — and a spike
       with no number on it is a shape, not a fact. The peak gets its value
       printed above it so the chart says something either way. */
    if (max > 0 && series.length) {
      var pk = 0;
      series.forEach(function (d, i) {
        var tot = keys.reduce(function (m, k) { return m + (Number(d[k]) || 0); }, 0);
        var best = keys.reduce(function (m, k) { return m + (Number(series[pk][k]) || 0); }, 0);
        if (tot > best) pk = i;
      });
      var px = L + pk * stepX;
      var py = yOf(max);
      var anchor = px > W - 60 ? "end" : px < L + 40 ? "start" : "middle";
      svg += '<text x="' + px.toFixed(1) + '" y="' + Math.max(10, py - 6).toFixed(1) + '"'
        + ' text-anchor="' + anchor + '" font-size="11" font-weight="700"'
        + ' fill="' + colors[0] + '">' + max + "</text>";
    }

    // the ends of the period, so the x axis means something
    var fmt = function (d) {
      if (!d) return "";
      var dt = new Date(d);
      return isNaN(dt) ? "" : dt.toLocaleDateString(undefined, { day: "numeric", month: "short" });
    };
    var first = fmt(series[0] && series[0].day), last = fmt(series[series.length - 1] && series[series.length - 1].day);
    if (first) svg += '<text x="' + L + '" y="' + (H - 6) + '" font-size="10" fill="var(--dim)">' + first + "</text>";
    if (last) svg += '<text x="' + (W - R) + '" y="' + (H - 6) + '" text-anchor="end" font-size="10" fill="var(--dim)">' + last + "</text>";

    svg += "</svg>";
    var wrap = HL.el("div", "chart-wrap");
    wrap.innerHTML = svg;
    return wrap;
  };

  HL.legend = function (labels, colors) {
    var l = HL.el("div", "chart-legend");
    var DASH = ["", "7 5", "2 4", "11 4 2 4"];
    labels.forEach(function (t, i) {
      var s = HL.el("span");
      // the swatch is a line, not a dot, so it can show the dash the series
      // actually uses — a dot can only ever show the colour
      var i2 = HL.el("i");
      i2.style.background = colors[i];
      if (DASH[i % 4]) {
        i2.style.background = "none";
        i2.innerHTML = '<svg viewBox="0 0 18 2" style="width:18px;height:2px;display:block">'
          + '<line x1="0" y1="1" x2="18" y2="1" stroke="' + colors[i] + '" stroke-width="2"'
          + ' stroke-dasharray="' + DASH[i % 4] + '"/></svg>';
      }
      s.appendChild(i2);
      s.appendChild(document.createTextNode(t));
      l.appendChild(s);
    });
    return l;
  };

  HL.activityFeed = function (items, limit) {
    var box = HL.el("div");
    box.style.padding = "10px 18px";
    if (!items.length) {
      box.appendChild(HL.emptyState("", "Nothing yet — activity from you and your AI team lands here."));
      return box;
    }
    items.slice(0, limit || 14).forEach(function (a) {
      var r = HL.el("div", "act-row" + (a.type === "published" ? " pub" : a.type === "automation" ? " automation" : ""));
      r.appendChild(HL.el("span", "act-time", HL.fmtTime(a.at)));
      r.appendChild(HL.el("span", "act-dot"));
      r.appendChild(HL.el("span", null, a.message));
      box.appendChild(r);
    });
    return box;
  };

  HL.emptyState = function (emoji, text, btnLabel, btnFn) {
    var d = HL.el("div", "empty");
    var ico = HL.el("div", "e-ico");
    ico.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="url(#gradStroke)" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="3.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/></svg>';
    d.appendChild(ico);
    d.appendChild(HL.el("p", null, text));
    if (btnLabel) {
      var b = HL.el("button", "btn sm", btnLabel);
      b.addEventListener("click", btnFn);
      d.appendChild(b);
    }
    return d;
  };

  /* An empty page that teaches.
   *
   * A blank page is honest and useless. Day one, every list here is empty —
   * and what a customer saw was seven blank columns and four zeros, with
   * nothing saying what the page is for or what to do about it.
   *
   * Three parts, in this order, and never more:
   *   what this page is   one line, their words
   *   why it's empty      the real reason, not an apology
   *   the one next thing  a single button, or none at all
   */
  /* The icons the empty pages use. Same line weight as the sidebar, so a
     blank page looks like part of the product rather than a placeholder. */
  var ST = 'fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"';
  HL.ICON_CRM    = '<svg viewBox="0 0 24 24" ' + ST + '><circle cx="12" cy="8" r="3.4"/><path d="M4.5 20c0-3.6 3.4-5.6 7.5-5.6s7.5 2 7.5 5.6"/></svg>';
  HL.ICON_CAL    = '<svg viewBox="0 0 24 24" ' + ST + '><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
  HL.ICON_BOLT   = '<svg viewBox="0 0 24 24" ' + ST + '><path d="M13 3L5 14h6l-1 7 8-11h-6l1-7z"/></svg>';
  HL.ICON_TEAM   = '<svg viewBox="0 0 24 24" ' + ST + '><circle cx="9" cy="9" r="3"/><path d="M3 19c0-3 2.7-4.6 6-4.6S15 16 15 19M16 14.5c2.6.3 5 2 5 4.5M15.5 9.5a3 3 0 0 0 0-5"/></svg>';
  HL.ICON_SOCIAL = '<svg viewBox="0 0 24 24" ' + ST + '><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 9 9 0 0 1-3.2-.6L3 21l1.8-5a8.3 8.3 0 0 1-.8-3.6A8.4 8.4 0 0 1 12.5 3 8.4 8.4 0 0 1 21 11.5z"/></svg>';

  HL.blank = function (opts) {
    var d = HL.el("div", "blank");

    var ico = HL.el("div", "blank-ic");
    ico.innerHTML = opts.icon || "";
    if (opts.icon) d.appendChild(ico);

    d.appendChild(HL.el("h2", "blank-t", opts.title));
    d.appendChild(HL.el("p", "blank-b", opts.body));

    if (opts.action) {
      var b = HL.el("button", "btn", opts.action);
      b.addEventListener("click", opts.onAction);
      d.appendChild(b);
    }
    // A quieter second way out — "ask the team to do it" rather than a form.
    if (opts.aside) {
      var a = HL.el("button", "blank-aside", opts.aside);
      a.addEventListener("click", opts.onAside || function () { location.hash = "#/overview"; });
      d.appendChild(a);
    }
    return d;
  };

  /* A list of two-column rows, instead of a textarea you have to type
   * "Mon-Fri | 9:00 AM - 5:00 PM" into.
   *
   * The pipe format was the least friendly thing in the product: a plumber
   * had to learn a syntax to tell us his opening hours, and one missing bar
   * silently dropped the line. Same data, same payload — two boxes and an
   * Add button.
   */
  HL.rowsField = function (opts) {
    var wrap = HL.el("div", "rowsf");
    wrap.appendChild(HL.el("label", "rowsf-label", opts.label));
    if (opts.hint) wrap.appendChild(HL.el("div", "rowsf-hint", opts.hint));

    var list = HL.el("div", "rowsf-list");
    wrap.appendChild(list);

    function addRow(a, b) {
      var r = HL.el("div", "rowsf-row");
      var left = HL.input(opts.aPlaceholder, a || "");
      var right = HL.input(opts.bPlaceholder, b || "");
      left.className = "input rowsf-a";
      right.className = "input rowsf-b";
      var del = HL.el("button", "rowsf-x", "\u00d7");
      del.type = "button";
      del.title = "Remove";
      del.setAttribute("aria-label", "Remove this row");
      del.addEventListener("click", function () {
        r.remove();
        // Never leave someone with no box to type in.
        if (!list.children.length) addRow("", "");
      });
      r.appendChild(left); r.appendChild(right); r.appendChild(del);
      list.appendChild(r);
      return r;
    }

    (opts.rows && opts.rows.length ? opts.rows : [["", ""]])
      .forEach(function (pair) { addRow(pair[0], pair[1]); });

    var add = HL.el("button", "rowsf-add", "+ " + (opts.addLabel || "Add another"));
    add.type = "button";
    add.addEventListener("click", function () {
      var r = addRow("", "");
      var first = r.querySelector("input");
      if (first) first.focus();
    });
    wrap.appendChild(add);

    // What the caller reads back: [[a, b], …] with blank rows dropped.
    wrap.rows = function () {
      return [].slice.call(list.querySelectorAll(".rowsf-row")).map(function (r) {
        return [r.querySelector(".rowsf-a").value.trim(), r.querySelector(".rowsf-b").value.trim()];
      }).filter(function (pair) { return pair[0] || pair[1]; });
    };
    return wrap;
  };

  HL.panel = function (title, hint) {
    var p = HL.el("section", "panel");
    var h = HL.el("div", "panel-head");
    h.appendChild(HL.el("h2", null, title));
    if (hint !== undefined && hint !== null) h.appendChild(HL.el("span", "hint", hint));
    p.appendChild(h);
    return p;
  };

  HL.setupNote = function (html) {
    var d = HL.el("div", "setup-note");
    d.innerHTML = '<div>' + html + "</div>";
    return d;
  };

  HL.switchEl = function (checked, onChange) {
    var l = HL.el("label", "switch");
    var i = document.createElement("input");
    i.type = "checkbox";
    i.checked = !!checked;
    i.addEventListener("change", function () { onChange(i.checked); });
    l.appendChild(i);
    l.appendChild(HL.el("span", "trk"));
    l.appendChild(HL.el("span", "thb"));
    return l;
  };

  HL.field = function (label, inputEl, hint) {
    var f = HL.el("div", "field");
    var lb = HL.el("label", null, label);
    f.appendChild(lb);
    f.appendChild(inputEl);
    if (hint) f.appendChild(HL.el("span", "field-hint", hint));
    return f;
  };

  HL.fieldError = function (fieldEl, errorMsg) {
    fieldEl.classList.add("error");
    var hint = fieldEl.querySelector(".field-hint");
    if (hint) hint.textContent = errorMsg;
    else fieldEl.appendChild(HL.el("span", "field-hint", errorMsg));
  };

  HL.fieldClear = function (fieldEl) {
    fieldEl.classList.remove("error");
  };

  HL.input = function (placeholder, value) {
    var i = document.createElement("input");
    i.className = "input";
    if (placeholder) i.placeholder = placeholder;
    if (value !== undefined) i.value = value;
    return i;
  };
  HL.select = function (options, value) {
    var s = document.createElement("select");
    s.className = "select";
    options.forEach(function (o) {
      var op = document.createElement("option");
      op.value = o.value !== undefined ? o.value : o;
      op.textContent = o.label !== undefined ? o.label : o;
      s.appendChild(op);
    });
    if (value !== undefined) s.value = value;
    return s;
  };

  /* ---------- navigation ---------- */
  var IC = {
    inbox: '<svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>',
    /* A house, because the item is called Home. It was four rounded boxes —
       a dashboard grid, which is a fine glyph for a dashboard and says
       nothing about home, and which at 17px was near enough identical to
       Connections (also a grid of rounded boxes) that the top and bottom of
       the sidebar wore the same icon. Drawn to the set's rules: 24 box,
       3→21 bounds, single 1.8 outline, round joins, one piece of interior
       detail — the door — so it carries the same weight as the calendar's
       lines and the globe's meridians. */
    overview: '<svg viewBox="0 0 24 24"><path d="M3 9.8L12 3.2l9 6.6V18.8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M9.6 20.8v-6a2.4 2.4 0 0 1 4.8 0v6"/></svg>',
    employees: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5c2.8.3 5 2.7 5 5.5"/></svg>',
    automations: '<svg viewBox="0 0 24 24"><path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z"/></svg>',
    social: '<svg viewBox="0 0 24 24"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4L3 21l1.1-3.3A8.4 8.4 0 1 1 21 11.5z"/></svg>',
    inbox: '<svg viewBox="0 0 24 24"><path d="M3 13h5l2 3h4l2-3h5"/><path d="M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/></svg>',
    phone: '<svg viewBox="0 0 24 24"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.4 2.1L8.1 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.6 2z"/></svg>',
    crm: '<svg viewBox="0 0 24 24"><circle cx="12" cy="7" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/></svg>',
    website: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 2.5 15.4 0 18M12 3c-2.5 2.6-2.5 15.4 0 18"/></svg>',
    appointments: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    email: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 8l9 6 9-6"/></svg>',
    analytics: '<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
    call: '<svg viewBox="0 0 24 24"><rect x="2" y="6" width="14" height="12" rx="3"/><path d="M16 10l6-3v10l-6-3z"/></svg>',
    bots: '<svg viewBox="0 0 24 24"><path d="M5 8h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/><circle cx="10" cy="13" r=".8"/><circle cx="14" cy="13" r=".8"/></svg>',
    integrations: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><path d="M17.5 14v7M14 17.5h7"/></svg>',
    team: '<svg viewBox="0 0 24 24"><circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M2 20c0-3 2.7-5 6-5s6 2 6 5M13.5 15.5c.8-.3 1.6-.5 2.5-.5 3.3 0 6 2 6 5"/></svg>',
    settings: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5h.1a1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    billing: '<svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20M6 15h4"/></svg>',
  };

  // The two pages every trade names differently. Done once, before the
  // sidebar draws, so nothing flickers from "Customers" to "Jobs".
  function applyNicheToNav() {
    HL.NAV.forEach(function (n) {
      if (n.id === "crm") n.label = HL.word("customers", "Customers");
      if (n.id === "appointments") n.label = HL.word("appointments", "Appointments");
    });
  }

  /* Three plain groups. Pages that still need an integration live in a
     collapsed "Coming soon" drawer so the everyday sidebar stays short. */
  HL.NAV = [
    // Four things a one-person business touches on a Tuesday, then a drawer
    // for the rest. Twelve items in a flat list made every page feel equally
    // important, which is the same as none of them being important.
    { id: "overview", label: "Home", icon: IC.overview },
    { id: "employees", label: "AI Team", icon: IC.employees },
    // Group call: removed for now (the phone receptionist comes first).
    // Bot shop: hidden for now; the six teammates and the HarperLinks robot
    // are the whole team. bots.js and #/bots still work, so it can come back.
    // Directly under AI Team because it answers the question you have right
    // after looking at the team: is any of it actually working.
    { sep: "Your business" },
    { id: "social", label: "Social", icon: IC.social },
    { id: "crm", label: "Customers", icon: IC.crm },
    { id: "appointments", label: "Appointments", icon: IC.appointments },
    { id: "phone", label: "Phone", icon: IC.phone },
    // Collapsed by default. Real pages, just not daily ones — and the drawer
    // opens itself when you're on one, so nothing ever hides the page you're
    // looking at.
    { sep: "More" },
    { id: "website", label: "Website", icon: IC.website },
    { id: "automations", label: "Automations", icon: IC.automations },
    { id: "analytics", label: "Analytics", icon: IC.analytics },
    // Customers connect their own calendar, phone and store here; the HQ
    // cards on that page are filtered out server-side for them.
    { id: "integrations", label: "Connections", icon: IC.integrations },
    { sep: "HarperLinks HQ", admin: true },
    { id: "accounts", label: "Customer Accounts", icon: IC.team, admin: true },
    { id: "siteorders", label: "Website orders", icon: IC.website, admin: true },
  ];

  // Reachable, just not in the sidebar. My Team is linked from Settings; the
  // three "coming soon" pages were three nav items advertising things that
  // don't work yet, which is an odd thing to show someone paying you.
  HL.OFF_NAV = ["team", "usage", "employee"];

  /* ---------- the sidebar: a branched menu ----------
     A port of React Bits' BranchedMenu. Same geometry — a trunk line down the
     open section, a curved branch out to each row, and an accent line that
     travels from the top of the trunk to whichever page you're on — but built
     with plain DOM and inline SVG, because this frontend has no build step and
     adding React for one component would be a rewrite.

     Sections fold. The one holding the current page is always opened, so you
     can never be looking at a page whose section is shut. */
  var BM = { pad: 6, trunk: 13, radius: 9, mark: 16 };
  var SVGNS = "http://www.w3.org/2000/svg";

  /* Row height and indent come from CSS, not from constants here: the
     stylesheet raises them for touch, and these paths have to land on the
     rows they point at. Reading them back keeps one source of truth. */
  function bmVar(name, fallback) {
    var nav = HL.$("sideNav");
    var v = nav && parseFloat(getComputedStyle(nav).getPropertyValue(name));
    return v && isFinite(v) ? v : fallback;
  }

  // The curve maths, lifted from the component so the shapes match.
  function bmGeom() {
    var row = bmVar("--bm-row", 34), indent = bmVar("--bm-indent", 38);
    var r = Math.min(BM.radius, row / 2 - 2);
    var endX = indent - 8;
    var rowY = function (k) { return BM.pad + k * row + row / 2; };
    var arc = function (k) {
      return " A " + r + " " + r + " 0 0 0 " + (BM.trunk + r) + " " + rowY(k) + " H " + endX;
    };
    return {
      row: row, indent: indent, r: r, rowY: rowY,
      spine: function (n) { return "M " + BM.trunk + " 0 V " + (rowY(n - 1) - r); },
      branch: function (k) { return "M " + BM.trunk + " " + (rowY(k) - r) + arc(k); },
      // the accent runs from the top of the trunk, so it reads as travel
      reach: function (k) { return "M " + BM.trunk + " 0 V " + (rowY(k) - r) + arc(k); },
      len: function (k) { return rowY(k) - r + (Math.PI * r) / 2 + (endX - BM.trunk - r); },
    };
  }

  function path(cls, d) {
    var p = document.createElementNS(SVGNS, "path");
    p.setAttribute("class", cls);
    p.setAttribute("d", d);
    return p;
  }

  // HL.NAV stays a flat list — it's the lookup other code uses for id → label.
  // The tree is derived from its `sep` markers rather than stored twice.
  function navGroups(isAdmin) {
    var groups = [], cur = null;
    HL.NAV.forEach(function (item) {
      if (item.admin && !isAdmin) return; // customers never see HQ pages
      if (item.sep) { cur = { label: item.sep, kids: [] }; groups.push(cur); return; }
      if (!cur) { groups.push({ leaf: item }); return; } // Home and AI Team
      cur.kids.push(item);
    });
    return groups.filter(function (g) { return g.leaf || g.kids.length; });
  }

  function navLink(item, cls) {
    var a = HL.el("a", cls);
    a.href = "#/" + item.id;
    a.dataset.page = item.id;
    a.innerHTML = item.icon + '<span class="bm-label">' + HL.esc(item.label) + "</span>" +
      (item.badge ? '<span class="nbadge">' + HL.esc(item.badge) + "</span>" : "");
    return a;
  }

  function renderNav() {
    var nav = HL.$("sideNav");
    // remember which sections were open so a re-render (a niche rename, an
    // admin flag landing) doesn't fold the menu back up under the user
    var wasOpen = {};
    nav.querySelectorAll(".bm-sec[data-open]").forEach(function (s) {
      wasOpen[s.dataset.sec] = true;
    });
    nav.innerHTML = "";
    var bm = bmGeom();
    var marker = HL.el("span", "bm-marker");
    marker.setAttribute("aria-hidden", "true");
    nav.appendChild(marker);

    navGroups(HL.user && HL.user.role === "admin").forEach(function (grp) {
      if (grp.leaf) { nav.appendChild(navLink(grp.leaf, "bm-head bm-leaf")); return; }

      var sec = HL.el("div", "bm-sec");
      sec.dataset.sec = grp.label;
      /* Open by default, every section, every load.
         They used to start closed and remember what you had opened, so a
         fresh session showed four headings and two pages — you had to click
         "More" to discover that Website, Automations and Analytics existed
         at all. A sidebar that hides the product is not tidy, it is a
         guessing game. The headings stay, because the grouping is useful;
         it is only the folding that goes. */
      var open = wasOpen[grp.label] !== false;
      if (open) sec.setAttribute("data-open", "");
      var head = HL.el("button", "bm-head");
      head.type = "button";
      head.textContent = grp.label;
      head.setAttribute("aria-expanded", open ? "true" : "false");
      sec.appendChild(head);

      var tree = HL.el("div", "bm-tree");
      var h = BM.pad * 2 + grp.kids.length * bm.row;
      tree.style.height = h + "px";

      var svg = document.createElementNS(SVGNS, "svg");
      svg.setAttribute("class", "bm-lines");
      svg.setAttribute("width", bm.indent);
      svg.setAttribute("height", h);
      svg.setAttribute("aria-hidden", "true");
      svg.appendChild(path("bm-base", bm.spine(grp.kids.length)));
      grp.kids.forEach(function (kid, k) { svg.appendChild(path("bm-base", bm.branch(k))); });
      grp.kids.forEach(function (kid, k) {
        var p = path("bm-reach", bm.reach(k));
        // dasharray + a full offset means "drawn but retracted"; syncNav sets
        // the offset to 0 on the active row and the line travels there.
        p.style.strokeDasharray = bm.len(k);
        p.style.strokeDashoffset = bm.len(k);
        p.dataset.for = kid.id;
        svg.appendChild(p);
      });
      tree.appendChild(svg);
      grp.kids.forEach(function (kid) { tree.appendChild(navLink(kid, "bm-item")); });

      var fold = HL.el("div", "bm-fold");
      fold.appendChild(tree);
      var body = HL.el("div", "bm-body");
      body.appendChild(fold);
      sec.appendChild(body);

      head.addEventListener("click", function () {
        var open = !sec.hasAttribute("data-open");
        sec.toggleAttribute("data-open", open);
        head.setAttribute("aria-expanded", open ? "true" : "false");
        syncMarker();
      });
      nav.appendChild(sec);
    });

    syncNav();
  }

  HL.renderNav = renderNav;

  /* The paths are drawn from the CSS row height, and the stylesheet raises it
     for touch. Redraw when that breakpoint flips so the branches keep landing
     on their rows instead of pointing into the gaps. */
  if (window.matchMedia) {
    var coarse = window.matchMedia("(hover:none)");
    var onCoarse = function () { if (HL.$("sideNav")) renderNav(); };
    if (coarse.addEventListener) coarse.addEventListener("change", onCoarse);
    else if (coarse.addListener) coarse.addListener(onCoarse);
  }

  /* Reflects the current route into the menu: opens the section that owns it,
     marks the row, and sends the accent line to it. */
  function syncNav() {
    var nav = HL.$("sideNav");
    if (!nav || !nav.querySelector(".bm-marker")) return;
    var id = (location.hash || "#/overview").replace(/^#\//, "").split("?")[0] || "overview";

    var link = nav.querySelector('[data-page="' + id + '"]');
    var sec = link && link.closest(".bm-sec");
    if (sec && !sec.hasAttribute("data-open")) {
      sec.setAttribute("data-open", "");
      sec.querySelector(".bm-head").setAttribute("aria-expanded", "true");
    }
    nav.querySelectorAll(".bm-reach").forEach(function (p) {
      p.style.strokeDashoffset = p.dataset.for === id ? 0 : p.style.strokeDasharray;
    });
    nav.querySelectorAll("[data-page]").forEach(function (a) {
      a.toggleAttribute("data-active", a.dataset.page === id);
    });
    syncMarker();
  }

  // The marker rides the rail beside whatever is current — a top-level leaf,
  // or the header of the open section holding the current page.
  function syncMarker() {
    var nav = HL.$("sideNav");
    var m = nav && nav.querySelector(".bm-marker");
    if (!m) return;
    var active = nav.querySelector("[data-page][data-active]");
    var anchor = null;
    if (active && active.classList.contains("bm-leaf")) anchor = active;
    else if (active) {
      var sec = active.closest(".bm-sec");
      if (sec && sec.hasAttribute("data-open")) anchor = sec.querySelector(".bm-head");
    }
    if (!anchor) { m.removeAttribute("data-on"); return; }
    // Measured off rects, not offsetTop: the nav's entrance animation leaves a
    // transform on each section, which makes the section itself the
    // offsetParent and reports every header's offsetTop as 0.
    var a = anchor.getBoundingClientRect(), n = nav.getBoundingClientRect();
    m.style.top = (a.top - n.top + (a.height - BM.mark) / 2) + "px";
    m.setAttribute("data-on", "");
  }

  /* ---------- router ---------- */
  var current = null;
  /* Pages that are mid-something stay alive when you leave them. If a page
     has work running (an AI turn, a build), its builder open, or text you
     typed, leaving it parks the page instead of throwing it away — coming
     back puts it straight back, still running. A page with nothing going on
     is re-rendered as before, so it never shows stale numbers. */
  var kept = {};
  function keepWorthy(el) {
    if (!el || el.nodeType !== 1) return false;
    if (typeof el._keepAlive === "function" && el._keepAlive()) return true;
    if (el.dataset && el.dataset.typed === "1") return true;
    return !!el.querySelector(".wt-dots, .wst-wait, .wt-step.pending, .wst");
  }
  document.addEventListener("input", function (e) {
    var view = HL.$("view");
    if (!view || !view.contains(e.target) || !e.isTrusted) return;
    var pageEl = view.firstElementChild;
    if (pageEl && e.target.matches && e.target.matches("input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea")) pageEl.dataset.typed = "1";
  }, true);
  /* A placeholder shaped like the page that is loading. */
  HL.pageSkeleton = function (id) {
    var w = HL.el("div", "skp" + (id === "website" ? " skp-site" : ""));
    function bar(cls) { var b = HL.el("div", "skel " + cls); w.appendChild(b); return b; }
    if (id === "website") {
      bar("skp-prog"); bar("skp-kick"); bar("skp-h1"); bar("skp-lead");
      var g = HL.el("div", "skp-grid3"); for (var i = 0; i < 6; i++) g.appendChild(HL.el("div", "skel skp-card")); w.appendChild(g);
      return w;
    }
    bar("skp-h1"); bar("skp-lead");
    var r = HL.el("div", "skp-grid3"); for (var j = 0; j < 3; j++) r.appendChild(HL.el("div", "skel skp-stat")); w.appendChild(r);
    for (var k = 0; k < 5; k++) bar("skp-row");
    return w;
  };
  HL.navigate = function () {
    var id = (location.hash || "#/overview").replace(/^#\//, "").split("?")[0] || "overview";
    var page = HL.pages[id] || HL.pages.overview;
    var prev = current;
    var viewNow = HL.$("view");
    var outgoing = viewNow && viewNow.firstElementChild;
    if (prev && prev !== id && outgoing && !outgoing.classList.contains("skel") && !outgoing.classList.contains("skp")) {
      if (keepWorthy(outgoing)) kept[prev] = outgoing; else delete kept[prev];
    }
    // same page again = a deliberate refresh (after a save): always fresh
    if (prev === id) delete kept[id];
    current = id;
    // lets the stylesheet give each page its own accent wash, so they don't
    // all read as the same sheet of white
    document.body.dataset.page = id;
    syncNav();
    var titleEl = HL.$("pageTitle");
    // A page can name itself after the trade — "Jobs" for a builder, "Clients"
    // for a salon — by giving a function instead of a string.
    titleEl.textContent = typeof page.title === "function" ? page.title() : page.title;
    titleEl.classList.remove("tswap");
    void titleEl.offsetWidth;
    titleEl.classList.add("tswap");
    var view = HL.$("view");

    /* The old order was: blank the view, drop in a skeleton, then blank it
       again and append the real page. On anything already cached that is
       three visual states inside 50ms — empty, grey box, content — which
       reads as a flicker rather than as loading. A placeholder you see for
       a twentieth of a second has told you nothing and cost you a flash.

       So the outgoing page stays put until the new one is ready, and the
       skeleton only appears if the render is actually slow enough to need
       one. Most navigations now go straight from the old page to the new
       with nothing in between. */
    if (kept[id]) {
      var back = kept[id];
      delete kept[id];
      view.classList.remove("view-leaving");
      view.innerHTML = "";
      view.appendChild(back);
      document.body.classList.toggle("wst-open", !!back.querySelector(".wst"));
      view.classList.remove("view-in"); void view.offsetWidth; view.classList.add("view-in");
      HL.repaintBusy();
      HL.$("sidebar").classList.remove("open");
      return;
    }
    /* Dec 13: the old page dims the instant you click, so the click always
       feels answered; if the new page still isn't ready a moment later, a
       placeholder shaped like the page takes its place (cards, rows, title),
       so the layout doesn't jump when the real content lands. */
    var SKELETON_AFTER = 90;
    view.classList.add("view-leaving");
    var skelTimer = setTimeout(function () {
      if (current !== id) return;
      view.classList.remove("view-leaving");
      view.innerHTML = "";
      view.appendChild(HL.pageSkeleton(id));
    }, SKELETON_AFTER);

    Promise.resolve(page.render()).then(function (el) {
      clearTimeout(skelTimer);
      if (current !== id) return; // user navigated away mid-load
      view.classList.remove("view-leaving");
      view.innerHTML = "";
      view.appendChild(el);
      document.body.classList.toggle("wst-open", !!el.querySelector(".wst"));
      // one short fade on arrival, so a fast swap still reads as a change
      // of page rather than as a jump cut
      view.classList.remove("view-in");
      void view.offsetWidth;
      view.classList.add("view-in");
      HL.repaintBusy();
    }).catch(function (e) {
      clearTimeout(skelTimer);
      if (current !== id) return;
      view.classList.remove("view-leaving");
      view.innerHTML = "";
      view.appendChild(HL.emptyState("", "This page hit a snag: " + e.message, "Retry", HL.navigate));
    });
    HL.$("sidebar").classList.remove("open");
  };

  /* ---------- the setup checklist ----------
     Bottom-right, above the buddy. Every tick is read from real account
     state on the server — a step goes green because the thing actually
     happened, not because someone clicked "done". */
  HL.refreshHealth = function () {
    HL.api("/api/health").then(function (h) {
      var badge = HL.$("modeBadge"), label = HL.$("modeLabel");
      badge.classList.remove("live", "demo");
      badge.classList.add(h.mode === "live" ? "live" : "demo");
      // A customer is buying their AI team, not a Claude subscription, and
      // the vendor's name in their sidebar invites "why not just use that
      // instead". They still get the honest half — whether it is actually
      // running — because that is the bit that matters to them. Admins keep
      // the full label, where it is a diagnostic.
      var isAdmin = HL.user && HL.user.role === "admin";
      label.textContent = h.mode === "live"
        ? (isAdmin ? "Live · Claude" : "Live")
        : "Demo mode";
      HL.mode = h.mode;
    }).catch(function () { HL.$("modeLabel").textContent = "Offline"; });
  };

  /* ======================= MARKETING SITE LINK =======================
     The public website is a separate deployment now. Put its URL here and
     a "Site ↗" link appears in the top bar; leave it empty and it stays
     hidden rather than pointing at a dead address.
     ==================================================================== */
  HL.SITE_URL = "";

  /* ---------- boot ---------- */
  HL.boot = function () {
    // Who's signed in decides what renders — nothing draws until we know.
    HL.api("/api/auth/me").then(function (me) {
      HL.user = me.user;
      if (me.niche) HL.niche = me.niche;
      applyNicheToNav();

      // Admin working inside a customer's account: unmissable banner + way out
      if (me.impersonating) {
        document.body.classList.add("imp-mode");
        var bar = HL.el("div", "imp-bar");
        bar.innerHTML =
          '<span class="imp-dot"></span><span class="imp-msg">You’re inside <b>' + HL.esc(me.user.name) + "’s</b> account (" +
          HL.esc(me.user.accountId) + ") — everything you do here is theirs.</span>";
        var back = HL.el("button", "imp-back", "← Return to HQ");
        back.addEventListener("click", function () {
          back.disabled = true;
          HL.post("/api/auth/return").then(function () { location.href = "/"; })
            .catch(function (e) { back.disabled = false; HL.toast((e && e.message) || "Couldn't return to HQ. Try again.", true); });
        });
        bar.appendChild(back);
        document.body.prepend(bar);
      }

      var chip = HL.$("userChip");
      if (chip) {
        chip.textContent = me.user.name + (me.user.role === "admin" ? " · HQ" : "");
        chip.hidden = false;
        chip.style.cursor = "pointer";
        chip.title = "Change password";
        chip.addEventListener("click", function () {
          var body = HL.el("div");
          var cur = HL.input("Current password"); cur.type = "password";
          var nxt = HL.input("New password — at least 8 characters"); nxt.type = "password";
          body.appendChild(HL.field("Current password", cur));
          body.appendChild(HL.field("New password", nxt));
          HL.modal("Change password", body, function () {
            return HL.post("/api/auth/password", { current: cur.value, next: nxt.value })
              .then(function () { HL.toast("Password changed"); });
          }, "Change");
        });
      }
      // Settings, Billing and Sign out live in the profile menu (shell.js)
      if (chip) chip.hidden = true;
      if (HL.buildProfile) HL.buildProfile(me);
      if (HL.checkActivation) HL.checkActivation(me);
      var out = HL.$("logoutBtn");
      if (out) {
        out.hidden = true;
        out.addEventListener("click", function () {
          HL.post("/api/auth/logout").then(function () { location.href = "/login.html"; });
        });
      }
      bootShell();
    }).catch(function (e) {
      // A 401 redirects to /login.html inside HL.api, so reaching here with a
      // real error means the shell failed to build. Swallowing that silently
      // meant half the dashboard could be missing with nothing in the console.
      if (e && !/sign in/i.test(e.message || "")) console.error("Dashboard failed to start:", e);
    });
  };

  /* The old ghost guide is gone — Stone asked for it removed, and it was
     also clobbering the pixel robot: both defined window.HL.buddy, and
     whichever script loaded last won. assistant.js owns HL.buddy now.
     These shims keep the handful of old call sites harmless. */
  HL.guide = {
    show: function () {}, hide: function () {}, minimize: function () {},
    thinking: function () {}, happy: function () {}, celebrate: function () {},
    wave: function () {}, confetti: function () {}, tip: function () {}, greet: function () {},
  };

  function bootShell() {
    renderNav();
    if (HL.SITE_URL && HL.SITE_URL.trim()) {
      var sl = HL.$("siteLink");
      sl.href = HL.SITE_URL.trim();
      sl.target = "_blank";
      sl.rel = "noopener";
      sl.hidden = false;
    }

    // Initialize buddy interactions

    HL.$("topDate").textContent = new Date().toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" });
    HL.$("sideToggle").addEventListener("click", function () { HL.$("sidebar").classList.toggle("open"); });
    HL.$("modalBackdrop").addEventListener("click", function (e) { if (e.target === HL.$("modalBackdrop")) HL.closeModal(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") HL.closeModal(); });
    window.addEventListener("hashchange", function () {
      HL.navigate();
      // Buddy gives contextual tips when navigating (occasionally)
      if (!HL.guide.isMinimized && Math.random() < 0.3) {
        var page = (location.hash || "#/overview").replace(/^#\//, "").split("?")[0] || "overview";
        setTimeout(function () { HL.guide.tip(page); }, 1000);
      }
    });
    HL.refreshHealth();
    HL.refreshBudget();
    setInterval(HL.refreshHealth, 30000);
    setInterval(HL.refreshBudget, 45000);

    // Check if this is first time — show welcome or setup wizard
    HL.api("/api/profile").then(function (profile) {
      var setupComplete = localStorage.getItem("hl-setup-complete");
      var setupDismissed = localStorage.getItem("hl-setup-dismissed");

      if (!profile.configured && !setupComplete && !setupDismissed) {
        // First time user — show welcome with setup wizard option
        setTimeout(function () {
          HL.guide.greet(HL.user && HL.user.name ? HL.user.name.split(" ")[0] : null);
        }, 800);
      } else if (profile.configured && !setupDismissed) {
        // Returning user — show minimized buddy
      }
    }).catch(function () {
      // If profile check fails, still show buddy for new users
      setTimeout(function () {
        HL.guide.greet();
      }, 800);
    });

    HL.navigate();
    if (HL.mountCreditBar) HL.mountCreditBar();
    if (HL.mountAssistant) HL.mountAssistant();
  }
})();

/* ---------- unsaved changes: the robot hands you the save button ----------
   Any form that needs saving registers here. While something is unsaved, a
   blue "Save changes" pops out of the robot in the corner; tapping it saves,
   the little × undoes. Entries tied to an element only show while that
   element is on screen, so a form left on another page doesn't nag. */
(function () {
  var HL = window.HL;
  var reg = {}, pill = null, raf = 0;
  function live() {
    return Object.keys(reg).map(function (k) { return reg[k]; })
      .filter(function (e) { return !e.el || document.body.contains(e.el); });
  }
  function build() {
    pill = document.createElement("div");
    pill.className = "bot-save";
    pill.innerHTML = '<button type="button" class="bot-save-x" aria-label="Undo changes">×</button>' +
      '<span class="bot-save-t"></span><button type="button" class="bot-save-go">Save changes</button>';
    document.body.appendChild(pill);
    pill.querySelector(".bot-save-go").addEventListener("click", function () {
      var go = this; go.disabled = true; go.textContent = "Saving…";
      Promise.all(live().map(function (e) { return Promise.resolve(e.save && e.save()); }))
        .then(function () {}, function () {})
        .then(function () { go.disabled = false; go.textContent = "Save changes"; paint(); });
    });
    pill.querySelector(".bot-save-x").addEventListener("click", function () {
      live().forEach(function (e) { if (e.cancel) e.cancel(); });
      paint();
    });
  }
  function place() {
    var fab = document.getElementById("hlFab");
    if (!pill) return;
    if (!fab || !fab.getBoundingClientRect().width) { pill.style.right = "96px"; pill.style.bottom = "28px"; return; }
    var r = fab.getBoundingClientRect();
    pill.style.right = Math.max(8, window.innerWidth - r.left + 6) + "px";
    pill.style.bottom = Math.max(8, window.innerHeight - r.bottom + (r.height - pill.offsetHeight) / 2) + "px";
  }
  function loop() { place(); raf = pill && pill.classList.contains("on") ? requestAnimationFrame(loop) : 0; }
  function paint() {
    var on = live();
    if (!pill) build();
    var n = on.reduce(function (t, e) { return t + (e.count || 1); }, 0);
    pill.querySelector(".bot-save-t").textContent = n + " unsaved change" + (n === 1 ? "" : "s");
    pill.querySelector(".bot-save-x").style.display = on.some(function (e) { return e.cancel; }) ? "" : "none";
    var fab = document.getElementById("hlFab");
    var was = pill.classList.contains("on");
    pill.classList.toggle("on", on.length > 0);
    if (fab) fab.classList.toggle("has-save", on.length > 0);
    if (on.length && !was && fab) { fab.classList.remove("bot-pop"); void fab.offsetWidth; fab.classList.add("bot-pop"); }
    if (on.length && !raf) raf = requestAnimationFrame(loop);
  }
  HL.unsaved = {
    set: function (key, entry) { reg[key] = entry; paint(); },
    clear: function (key) { delete reg[key]; paint(); },
    // Save one pending change now (resolves when done; no-op if nothing pending).
    save: function (key, opts) { return Promise.resolve(reg[key] ? reg[key].save(opts) : null); },
  };
  window.addEventListener("hashchange", function () { setTimeout(paint, 50); });
})();
