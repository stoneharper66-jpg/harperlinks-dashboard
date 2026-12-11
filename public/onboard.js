/* First-run setup, as a chat with Harper.
   Harper asks, the owner answers underneath, and the whole thing reads as
   one conversation instead of a stack of pages:
     website → hands-on (asked while the site is being read) → check details
     → connect → the dashboard, where the welcome box takes over (welcome.js).
   The voice recording is no longer in the first-run flow; it lives on the
   setup checklist, which opens it here on its own (HL.onboard.open("voice")).
   Every step can be skipped; the server keeps the step, so a reload resumes.
   (src/onboarding.js is the other half.) */
(function () {
  if (!window.HL) return;
  var el = HL.el, esc = HL.esc;
  var FLOW = ["welcome", "website", "hands", "details", "connect"];
  var root = null, state = null, idx = 0, only = null, rec = null;
  var thread = null, stage = null, scanDone = null, hadSite = false, scanning = false, gen = 0;
  var QUICK = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function api(u) { return HL.api(u); }
  function post(u, b) { return HL.post(u, b || {}); }
  function put(u, b) {
    return fetch(u, { method: "PUT", headers: { "content-type": "application/json" }, credentials: "same-origin", body: JSON.stringify(b) })
      .then(function (r) { return r.json(); });
  }
  function div(cls, html) { var d = el("div", cls); if (html != null) d.innerHTML = html; return d; }
  function btn(cls, text, fn) { var b = el("button", "ob-btn " + cls, text); b.type = "button"; if (fn) b.addEventListener("click", fn); return b; }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, QUICK ? 0 : ms); }); }
  function err(box, msg) {
    var e = box.querySelector(".ob-err") || box.appendChild(div("ob-err"));
    e.textContent = msg || "";
  }

  /* ---------- shell ---------- */
  function open(at) {
    if (root) root.remove();
    only = at || null;
    gen++;
    root = div("ob");
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-label", "Set up HarperLinks");
    var top = div("ob-top");
    top.appendChild(div("ob-mark", '<span class="logo-mark brandmark"></span>'));
    top.appendChild(div("obc-prog", "<i></i>"));
    top.appendChild(btn("ob-skipall", only ? "Close" : "Skip setup", function () {
      if (only) return close(true);
      post("/api/onboarding/done", { skipped: true }).then(function () { close(true); });
    }));
    root.appendChild(top);
    stage = div("ob-stage");
    thread = div("obc-thread");
    thread.setAttribute("aria-live", "polite");
    stage.appendChild(thread);
    root.appendChild(stage);
    document.body.appendChild(root);
    document.documentElement.classList.add("ob-on");
    requestAnimationFrame(function () { root.classList.add("in"); });

    if (only) return run(only);
    var at0 = Math.min((state && state.step) || 0, FLOW.length - 1);
    if (at0 > FLOW.indexOf("website")) { hadSite = !!(state && state.profile && state.profile.percent); scanDone = Promise.resolve(); }
    greet(at0 > 1).then(function () { run(FLOW[Math.max(1, at0)]); }, function () {});
  }
  function close(refresh) {
    stopRec();
    gen++;
    if (!root) return;
    var r = root; root = null;
    r.classList.remove("in");
    document.documentElement.classList.remove("ob-on");
    setTimeout(function () { r.remove(); }, 350);
    if (refresh) window.dispatchEvent(new HashChangeEvent("hashchange"));
  }
  function progress() {
    var bar = root && root.querySelector(".obc-prog i");
    if (!bar) return;
    root.querySelector(".obc-prog").style.visibility = only ? "hidden" : "";
    bar.style.width = Math.round((idx / (FLOW.length - 1)) * 100) + "%";
  }
  function run(name) {
    if (!root) return;
    var i = FLOW.indexOf(name);
    if (!only && i >= 0) { idx = i; post("/api/onboarding/step", { step: idx }).catch(function () {}); }
    progress();
    STEPS[name]();
  }
  function next(name) {
    if (only) return wait(900).then(function () { close(true); });
    run(FLOW[FLOW.indexOf(name) + 1]);
  }

  /* ---------- the conversation ---------- */
  function scroll() {
    // Bring the newest thing fully into view, and no further, so a short
    // conversation stays put at the top instead of sliding off the screen.
    if (!stage || !thread || !thread.lastElementChild) return;
    var last = thread.lastElementChild;
    var over = last.getBoundingClientRect().bottom - stage.getBoundingClientRect().bottom + 40;
    if (over > 0) stage.scrollBy({ top: over, behavior: QUICK ? "auto" : "smooth" });
  }
  function harper() {
    return window.HLChars ? HLChars.svg("bean", "#3E7BEA", "obc-av") : '<span class="logo-mark brandmark obc-av"></span>';
  }
  // A row on Harper's side. The face shows once per run of her messages.
  // An answer box marked "stick" stays at the bottom while the chat carries
  // on above it (the connect buttons: Harper replies after each one).
  function place(row) {
    var stick = thread.querySelector(".obc-ans.stick");
    if (stick) thread.insertBefore(row, stick); else thread.appendChild(row);
  }
  function botRow() {
    var stick = thread.querySelector(".obc-ans.stick");
    var last = stick ? stick.previousElementSibling : thread.lastElementChild;
    if (last && last.classList.contains("bot")) last.classList.add("cont");
    var row = div("obc-row bot" + (last && last.classList.contains("bot") ? " after" : ""));
    row.appendChild(div("obc-face", harper()));
    var col = div("obc-col");
    row.appendChild(col);
    place(row);
    return col;
  }
  // Harper says something: a moment of "typing", then the words.
  function say(html) {
    var g = gen;
    var col = botRow();
    var b = div("obc-bub typing", "<i></i><i></i><i></i>");
    col.appendChild(b);
    scroll();
    var t = Math.min(900, 320 + String(html).replace(/<[^>]+>/g, "").length * 6);
    return wait(t).then(function () {
      if (g !== gen) return Promise.reject("closed");
      b.classList.remove("typing");
      b.innerHTML = html;
      scroll();
    });
  }
  // A card on Harper's side (the scan, the summary, the voice recorder).
  function card(cls) {
    var col = botRow();
    col.parentNode.classList.add("wide");
    var c = div("obc-card " + (cls || ""));
    col.appendChild(c);
    requestAnimationFrame(function () { c.classList.add("in"); scroll(); });
    return c;
  }
  // The owner's answer, on the right.
  function me(text) {
    var row = div("obc-row me");
    row.appendChild(div("obc-bub", esc(text)));
    place(row);
    scroll();
  }
  // Where the owner answers. It goes away once they have.
  function answerBox() {
    var a = div("obc-ans");
    thread.appendChild(a);
    requestAnimationFrame(function () { a.classList.add("in"); scroll(); });
    a.done = function () { a.remove(); };
    return a;
  }
  function chips(box, list) {
    var row = div("obc-chips");
    list.forEach(function (c) {
      var b = el("button", "obc-chip" + (c.pri ? " pri" : ""), c.label); b.type = "button";
      b.addEventListener("click", function () { c.fn(b); });
      row.appendChild(b);
    });
    box.appendChild(row);
    return row;
  }
  var SEND = '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function greet(back) {
    return back
      ? say("Welcome back. Let's pick up where you left off.")
      : say("Hi, I'm <b>Harper</b>. I'll set up your AI team with you. It takes about two minutes.");
  }

  /* ---------- the steps ---------- */
  var STEPS = {
    welcome: function () { next("welcome"); },

    website: function () {
      say("What's your website? I'll read it to learn what you do, your services, your colours and your logo.").then(function () {
        var a = answerBox();
        var f = el("form", "obc-compose");
        var inp = el("input"); inp.type = "text"; inp.inputMode = "url"; inp.placeholder = "yourbusiness.com"; inp.autocomplete = "url";
        inp.setAttribute("aria-label", "Your website");
        var go = el("button", "obc-send"); go.type = "submit"; go.innerHTML = SEND; go.setAttribute("aria-label", "Send");
        f.appendChild(inp); f.appendChild(go);
        a.appendChild(f);
        chips(a, [{ label: "I don't have one", fn: function () {
          a.done(); me("I don't have a website"); hadSite = false; scanDone = Promise.resolve();
          say("No problem, we'll do it by hand.").then(function () { next("website"); }, function () {});
        } }]);
        f.addEventListener("submit", function (e) {
          e.preventDefault();
          var url = inp.value.trim();
          if (!/\./.test(url)) return err(a, "Type your website's address, like yourbusiness.com.");
          go.disabled = true;
          var started = function () { a.done(); me(url); hadSite = true; scanDone = watchScan(); next("website"); };
          post("/api/ingest", { url: url }).then(function (r) {
            if (r && r.ok === false && !/already/i.test(r.error || "")) { go.disabled = false; return err(a, r.error); }
            started();
          }).catch(started);
        });
        setTimeout(function () { inp.focus(); }, 60);
      }, function () {});
    },

    hands: function () {
      say(scanning && !only ? "I'm reading it now. While I do, how hands-on do you want to be?" : "How hands-on do you want to be? You can change this any time.").then(function () {
        var OPTS = [
          ["auto", "Auto", "Your team posts and replies for you. Anything big still asks first."],
          ["check", "Ask me first", "They draft everything, nothing goes out until you say so."],
          ["edit", "I'll edit", "Like Ask me first, and you can change every detail yourself."],
        ];
        var a = answerBox();
        var list = div("obc-opts");
        OPTS.forEach(function (o) {
          var b = el("button", "obc-opt"); b.type = "button";
          b.innerHTML = "<b>" + esc(o[1]) + "</b><i>" + esc(o[2]) + "</i>";
          b.addEventListener("click", function () {
            a.done(); me(o[1]);
            fetch("/api/studio/settings", { method: "PATCH", headers: { "content-type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ involvement: o[0] }) })
              .catch(function () {});
            next("hands");
          });
          list.appendChild(b);
        });
        a.appendChild(list);
      }, function () {});
    },

    details: function () {
      var g = gen;
      (scanDone || Promise.resolve()).then(function () {
        if (g !== gen) throw "closed";
        return say(hadSite
          ? "Here's what I found. Fix anything that's off, your team answers customers from this."
          : "Tell me the basics. Your team answers customers from this.");
      }).then(function () {
        return Promise.all([api("/api/profile"), api("/api/knowledge")]);
      }).then(function (r) {
        if (g !== gen) return;
        detailsForm(r[0] || {}, r[1] || {});
      }).catch(function (e) {
        if (e === "closed" || g !== gen) return;
        say("I couldn't load your details. You can fill them in later in Settings.").then(function () { next("details"); }, function () {});
      });
    },

    /* Connect, without leaving the chat. Each tiny button runs the same
       sign-in the Connections page does (connect-flow.js), and Harper comes
       back after each one. Skipping asks once, then lets them go. */
    connect: function () {
      var g = gen, asked = false, got = [];
      var PLATS = [
        { id: "instagram", name: "Instagram" }, { id: "facebook", name: "Facebook" },
        { id: "tiktok", name: "TikTok" }, { id: "google", name: "Google Business" },
        { id: "gcal", name: "Google Calendar", app: true },
      ];
      say("Last step. Connect your accounts so your team can post and take bookings for real. Tap any you use.").then(function () {
        return api("/api/integrations").catch(function () { return []; });
      }).then(function (ints) {
        if (g !== gen) return;
        var byId = {};
        (ints || []).forEach(function (x) { byId[x.id] = x; });
        var a = answerBox();
        a.classList.add("stick");
        var row = div("obc-conn");
        PLATS.forEach(function (p) {
          var it = byId[p.id] || { id: p.id, name: p.name };
          var b = el("button", "obc-cbtn" + (it.connected ? " on" : ""));
          b.type = "button";
          b.innerHTML = '<span class="obc-cic">' + ((HL.BRAND_ICONS && HL.BRAND_ICONS[p.id === "gcal" ? "gcal" : p.id]) || esc(p.name.charAt(0))) +
            '</span><span class="obc-cnm">' + esc(p.name) + '</span><span class="obc-ctk">\u2713</span>';
          if (it.connected) got.push(p.name);
          b.addEventListener("click", function () {
            if (b.classList.contains("on") || b.classList.contains("busy")) return;
            // Not something that can be switched on from here yet: say why,
            // in Harper's words, instead of a popup that goes nowhere.
            if (!p.app && !it.connectable) {
              return say(esc(p.name) + " can't connect just yet. Our team is on it.").catch(function () {});
            }
            b.classList.add("busy");
            var finish = function (ok) {
              b.classList.remove("busy");
              if (g !== gen) return;
              if (!ok) return;
              b.classList.add("on");
              got.push(p.name);
              doneBtn.textContent = "That's all";
              doneBtn.classList.add("pri");
              say(esc(p.name) + " is connected. Any others?").catch(function () {});
            };
            if (p.app) HL.connectApp(p.id, finish); else HL.connectSocial(Object.assign({ name: p.name }, it), finish);
          });
          row.appendChild(b);
        });
        a.appendChild(row);
        var chipsRow = div("obc-chips end");
        var doneBtn = el("button", "obc-chip" + (got.length ? " pri" : ""), got.length ? "That's all" : "Skip for now");
        doneBtn.type = "button";
        doneBtn.addEventListener("click", function () {
          if (got.length) { a.done(); me("That's all"); return finishSetup(); }
          if (!asked) {
            asked = true;
            me("Skip for now");
            doneBtn.textContent = "Skip anyway";
            return say("Are you sure? Without these your team can only draft, not post or book. It takes about a minute.").catch(function () {});
          }
          a.done(); me("Skip anyway"); finishSetup();
        });
        chipsRow.appendChild(doneBtn);
        a.appendChild(chipsRow);
        scroll();
      }).catch(function () {});
    },

    // Only from the setup checklist, not in the first-run flow.
    voice: function () {
      say("Tell me about your business in your own words. Talk for about 30 seconds, like you're explaining it to a new customer.").then(function () {
        voiceCard(card("obc-voice"));
      }, function () {});
    },
  };

  /* ---------- reading the website, live ---------- */
  function watchScan() {
    var g = gen;
    var c = card("obc-scan");
    c.innerHTML = '<div class="obc-scan-h"><span class="ob-spin"></span><b>Reading your website</b><span class="obc-scan-n"></span></div><ul class="obc-pages"></ul>';
    var head = c.querySelector("b"), count = c.querySelector(".obc-scan-n"), ul = c.querySelector(".obc-pages");
    var shown = {}, tries = 0;
    scanning = true;
    return new Promise(function (done) {
      var resolve = function () { scanning = false; done(); };
      (function poll() {
        if (g !== gen) return resolve();
        api("/api/scan").then(function (s) {
          var sc = (s && s.scan) || {};
          (sc.visited || []).forEach(function (v) {
            if (shown[v.url]) return;
            shown[v.url] = 1;
            var li = el("li", null, pageName(v));
            ul.appendChild(li);
            while (ul.children.length > 4) ul.removeChild(ul.firstChild);
            requestAnimationFrame(function () { li.classList.add("in"); });
          });
          var bits = [];
          if (sc.pagesRead) bits.push(sc.pagesRead + " page" + (sc.pagesRead === 1 ? "" : "s"));
          if (sc.imagesFound) bits.push(sc.imagesFound + " photo" + (sc.imagesFound === 1 ? "" : "s"));
          count.textContent = bits.join(" · ");
          if (sc.status === "thinking") head.textContent = "Working out what you do";
          if ((sc.status === "crawling" || sc.status === "thinking") && tries++ < 120) return setTimeout(poll, 1000);
          if (sc.status === "failed") {
            c.classList.add("failed");
            c.innerHTML = '<div class="obc-scan-h"><b>I couldn\'t read that site.</b></div><p class="ob-note">' + esc(sc.error || "") + " No problem, you can fill it in below.</p>";
            hadSite = false;
            return resolve();
          }
          return api("/api/profile").then(function (pr) { found(c, pr || {}); resolve(); }, function () { resolve(); });
        }).catch(function () { if (tries++ < 120) setTimeout(poll, 1500); else resolve(); });
      })();
    });
  }
  function pageName(v) {
    var t = (v.title || "").split(/\s[|–—-]\s/)[0].trim();
    if (t && t.length < 48) return t;
    try { var p = new URL(v.url).pathname.replace(/\/$/, ""); return p ? p.split("/").pop().replace(/[-_]/g, " ") : "Home page"; } catch (e) { return "A page"; }
  }
  // The scan card turns into what it found.
  function found(c, pr) {
    c.classList.add("found");
    var color = pr.brand && pr.brand.color;
    var h = '<div class="obc-found">';
    if (pr.brand && pr.brand.logo) h += '<img class="obc-logo" src="/api/onboarding/logo" alt="">';
    h += '<div class="obc-found-t"><b>' + esc(pr.name || "Your business") + "</b><span>" + esc(pr.businessType || "") + "</span></div>";
    if (color) h += '<span class="obc-sw" style="background:' + esc(color) + '" title="Your brand colour"></span>';
    h += "</div>";
    if ((pr.services || []).length) h += '<div class="obc-tags">' + pr.services.slice(0, 6).map(function (s) { return "<span>" + esc(s) + "</span>"; }).join("") + "</div>";
    c.innerHTML = h;
    var im = c.querySelector(".obc-logo");
    if (im) { im.onerror = function () { im.remove(); }; im.onload = function () { if (im.naturalWidth < 60) im.remove(); }; }
    scroll();
  }

  /* ---------- check your details ---------- */
  function detailsForm(pr, kb) {
    var a = answerBox();
    a.classList.add("wide");
    var form = div("ob-form");
    function field(label, val, ph, key, wide) {
      var w = div("ob-f" + (wide ? " wide" : ""));
      w.appendChild(el("label", null, label));
      var i = el("input", "ob-in"); i.value = val || ""; i.placeholder = ph || ""; i.dataset.k = key;
      w.appendChild(i); form.appendChild(w);
      return i;
    }
    field("Business name", pr.name, "Torque Motorcycles", "name");
    field("What you do", pr.businessType, "Motorcycle servicing", "businessType");
    field("Services", (pr.services || []).join(", "), "Servicing, tyres, repairs", "services", true);
    field("Area you serve", pr.location, "Perth, WA", "location");
    field("Phone", pr.phone, "08 1234 5678", "phone");
    field("Email", pr.email, "hello@yourbusiness.com", "email", true);
    var h = kb.hours || {};
    var pick = function (re) { var k = Object.keys(h).filter(function (x) { return re.test(x); })[0]; return k ? h[k] : ""; };
    var hw = div("ob-f wide");
    hw.appendChild(el("label", null, "Opening hours"));
    var hr = div("ob-hrow");
    [["Mon–Fri", /mon|week/i], ["Sat", /sat/i], ["Sun", /sun/i]].forEach(function (d) {
      var c = div("ob-hcell"); c.appendChild(el("span", null, d[0]));
      var i = el("input", "ob-in sm"); i.placeholder = d[0] === "Mon–Fri" ? "9am–5pm" : "Closed"; i.value = pick(d[1]); i.dataset.day = d[0];
      c.appendChild(i); hr.appendChild(c);
    });
    hw.appendChild(hr); form.appendChild(hw);
    var bw = div("ob-f wide");
    bw.appendChild(el("label", null, "Brand colour"));
    var brow = div("ob-brow");
    var sw = el("label", "ob-swatch");
    var ci = el("input"); ci.type = "color"; ci.value = (pr.brand && pr.brand.color) || "#0a84ff";
    sw.style.background = ci.value; sw.appendChild(ci);
    var hadColor = !!(pr.brand && pr.brand.color), touched = false;
    var hexT = el("span", "ob-hex", ci.value.toUpperCase());
    ci.addEventListener("input", function () { touched = true; sw.style.background = ci.value; hexT.textContent = ci.value.toUpperCase(); });
    brow.appendChild(sw); brow.appendChild(hexT);
    brow.appendChild(el("span", "ob-hint", hadColor ? "From your website" : "Tap to pick yours"));
    bw.appendChild(brow); form.appendChild(bw);
    a.appendChild(form);

    var row = chips(a, [
      { label: "Looks right", pri: true, fn: function (b) {
        var body = {};
        Array.prototype.forEach.call(form.querySelectorAll("input[data-k]"), function (i) { body[i.dataset.k] = i.value.trim(); });
        if (!body.name) return err(a, "Add your business name.");
        var hours = {};
        Array.prototype.forEach.call(form.querySelectorAll("input[data-day]"), function (i) { if (i.value.trim()) hours[i.dataset.day] = i.value.trim(); });
        b.disabled = true; b.textContent = "Saving…";
        var jobs = [put("/api/profile", body)];
        if (hadColor || touched) jobs.push(post("/api/onboarding/brand", { color: ci.value }));
        if (Object.keys(hours).length) jobs.push(put("/api/knowledge", { hours: hours }));
        Promise.all(jobs).then(function () { a.done(); me("Looks right"); next("details"); })
          .catch(function () { b.disabled = false; b.textContent = "Looks right"; err(a, "Couldn't save. Try again."); });
      } },
      { label: "Skip for now", fn: function () { a.done(); me("Skip for now"); next("details"); } },
    ]);
    row.classList.add("end");
    if (!hadSite) setTimeout(function () { var f = form.querySelector("input"); f && f.focus(); }, 80);
  }

  /* ---------- your voice (from the checklist) ---------- */
  function voiceCard(p) {
    var prompts = ["What do you do?", "Who are your customers?", "What makes you different?", "When are you open, and where?"];
    var cue = div("ob-cue");
    prompts.forEach(function (t, i) { cue.appendChild(el("span", i ? "" : "on", t)); });
    p.appendChild(cue);
    var mic = div("ob-mic");
    var halo = el("i", "ob-halo"); mic.appendChild(halo);
    var b = el("button", "ob-rec"); b.type = "button"; b.setAttribute("aria-label", "Start recording");
    b.innerHTML = '<svg viewBox="0 0 24 24" width="30" height="30"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>';
    mic.appendChild(b);
    var time = el("div", "ob-time", "Tap to start");
    p.appendChild(mic); p.appendChild(time);
    var live = el("p", "ob-live", "");
    p.appendChild(live);
    var ta = el("textarea", "ob-in ob-ta"); ta.rows = 4; ta.placeholder = "Or type it here…";
    ta.style.display = "none";
    p.appendChild(ta);
    var cl = el("label", "ob-check");
    cl.innerHTML = '<input type="checkbox"><span><b>Also clone my voice</b><i>So your AI team can talk to customers and voice your videos as you. Only with your OK, and you can delete it any time.</i></span>';
    p.appendChild(cl);

    var audio = null, mime = "", finalText = "", sec = 0, timer = null, cueTimer = null;
    function setCue(n) { Array.prototype.forEach.call(cue.children, function (c, i) { c.className = i === n ? "on" : ""; }); }
    function start() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { typeInstead(); return; }
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
        rec = { stream: stream, chunks: [] };
        finalText = ""; sec = 0; audio = null;
        var types = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
        mime = types.filter(function (t) { return window.MediaRecorder && MediaRecorder.isTypeSupported(t); })[0] || "";
        try {
          rec.mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
          rec.mr.ondataavailable = function (e) { if (e.data && e.data.size) rec && rec.chunks.push(e.data); };
          rec.mr.start(500);
        } catch (e) { rec.mr = null; }
        try {
          rec.ac = new (window.AudioContext || window.webkitAudioContext)();
          var an = rec.ac.createAnalyser(); an.fftSize = 512;
          rec.ac.createMediaStreamSource(stream).connect(an);
          var buf = new Uint8Array(an.fftSize);
          (function loop() {
            if (!rec || !rec.ac || !rec.on) return;
            an.getByteTimeDomainData(buf);
            var s = 0; for (var i = 0; i < buf.length; i++) { var v = (buf[i] - 128) / 128; s += v * v; }
            var lvl = Math.min(1, Math.sqrt(s / buf.length) * 5);
            halo.style.transform = "scale(" + (1 + lvl * 0.55).toFixed(3) + ")";
            halo.style.opacity = (0.25 + lvl * 0.6).toFixed(2);
            rec.raf = requestAnimationFrame(loop);
          })();
        } catch (e) { /* no halo */ }
        var R = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (R) {
          rec.sr = new R(); rec.sr.continuous = true; rec.sr.interimResults = true; rec.sr.lang = navigator.language || "en-AU";
          rec.sr.onresult = function (e) {
            var interim = "";
            for (var i = e.resultIndex; i < e.results.length; i++) {
              if (e.results[i].isFinal) finalText += e.results[i][0].transcript + " ";
              else interim += e.results[i][0].transcript;
            }
            live.textContent = (finalText + interim).trim();
          };
          rec.sr.onend = function () { if (rec && rec.sr && rec.on) try { rec.sr.start(); } catch (e) {} };
          try { rec.sr.start(); } catch (e) {}
        }
        rec.on = true;
        mic.classList.add("on");
        b.setAttribute("aria-label", "Stop recording");
        live.textContent = "Listening…";
        timer = setInterval(function () {
          sec++;
          time.textContent = "0:" + (sec < 10 ? "0" : "") + sec + (sec < 30 ? "  ·  aim for 0:30" : "  ·  tap to finish");
          if (sec >= 60) stop();
        }, 1000);
        cueTimer = setInterval(function () { setCue(Math.min(prompts.length - 1, Math.floor(sec / 8))); }, 500);
        time.textContent = "0:00  ·  aim for 0:30";
      }).catch(function () {
        err(p, "Your browser didn't let us use the microphone. You can type it instead.");
        typeInstead();
      });
    }
    function stop() {
      clearInterval(timer); clearInterval(cueTimer);
      if (!rec) return;
      var r = rec;
      r.on = false;
      mic.classList.remove("on");
      halo.style.transform = ""; halo.style.opacity = "";
      var fin = function () {
        if (r.chunks.length) audio = new Blob(r.chunks, { type: (r.mr && r.mr.mimeType) || mime || "audio/webm" });
        stopRec();
        var t = (finalText || "").trim() || (live.textContent === "Listening…" ? "" : live.textContent);
        live.textContent = "";
        ta.style.display = "";
        ta.value = t;
        ta.placeholder = t ? "" : "We couldn't catch the words in this browser. Type what you said, or a few lines about your business.";
        time.textContent = sec + " seconds recorded · fix anything we heard wrong";
        redo.style.display = "";
        b.setAttribute("aria-label", "Record again");
      };
      if (r.mr && r.mr.state !== "inactive") { r.mr.onstop = fin; try { r.mr.stop(); } catch (e) { fin(); } } else fin();
      try { r.sr && r.sr.stop(); } catch (e) {}
    }
    function typeInstead() {
      ta.style.display = ""; mic.style.display = "none"; time.style.display = "none"; cue.style.display = "none";
      cl.style.display = "none";
      live.textContent = "";
      ta.placeholder = "What you do, who your customers are, what makes you different, when you're open…";
      ta.focus();
    }
    b.addEventListener("click", function () { if (rec && rec.on) stop(); else start(); });

    var row = div("obc-chips end");
    var save = el("button", "obc-chip pri", "Save"); save.type = "button";
    save.addEventListener("click", function () {
      if (rec && rec.on) stop();
      var text = ta.value.trim();
      if (!text && !audio) return err(p, "Record or type a few lines first.");
      save.disabled = true; save.textContent = "Learning how you sound…";
      var consent = cl.querySelector("input").checked;
      var send = function (b64) {
        post("/api/onboarding/voice", { transcript: text, audio: b64 || null, mime: audio ? audio.type.split(";")[0] : null, consent: consent && !!b64 })
          .then(function (r) {
            if (r && r.ok === false) throw new Error(r.error);
            if (r && r.voice && r.voice.clone && r.voice.clone.note && consent) HL.toast && HL.toast(r.voice.clone.note);
            p.closest(".obc-row").remove();
            me(text ? (text.length > 90 ? text.slice(0, 90) + "…" : text) : "Recorded");
            say("Got it. Your team will sound like you now.").then(function () { next("voice"); }, function () {});
          })
          .catch(function (e) { save.disabled = false; save.textContent = "Save"; err(p, (e && e.message) || "Couldn't save that. Try again."); });
      };
      if (!audio) return send(null);
      var fr = new FileReader();
      fr.onload = function () { send(String(fr.result).split(",")[1]); };
      fr.readAsDataURL(audio);
    });
    row.appendChild(save);
    var redo = el("button", "obc-chip", "Record again"); redo.type = "button";
    redo.addEventListener("click", function () { ta.style.display = "none"; redo.style.display = "none"; start(); });
    redo.style.display = "none";
    row.appendChild(redo);
    var typ = el("button", "obc-chip", "Type it instead"); typ.type = "button";
    typ.addEventListener("click", function () { if (rec && rec.on) stop(); typeInstead(); typ.remove(); });
    row.appendChild(typ);
    p.appendChild(row);
  }

  function stopRec() {
    if (!rec) return;
    var r = rec; rec = null;
    r.on = false;
    try { r.sr && r.sr.abort(); } catch (e) {}
    try { if (r.mr && r.mr.state !== "inactive") r.mr.stop(); } catch (e) {}
    try { r.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    try { cancelAnimationFrame(r.raf); r.ac && r.ac.close(); } catch (e) {}
  }

  /* The end of first-run setup: straight onto the dashboard, where the
     welcome box picks up (welcome.js). */
  function finishSetup() {
    post("/api/onboarding/done", {}).catch(function () {}).then(function () {
      close(true);
      if (location.hash !== "#/overview") location.hash = "#/overview";
      setTimeout(function () { if (HL.welcome) HL.welcome.open(); }, 450);
    });
  }

  HL.onboard = { open: function (at) { if (state) return open(at); api("/api/onboarding").then(function (s) { state = s; open(at); }); } };

  // #/setup opens it again from anywhere (Settings links here)
  window.addEventListener("hashchange", function () {
    if (location.hash === "#/setup") { history.replaceState(null, "", "#/overview"); post("/api/onboarding/reopen").then(function (s) { state = s; open(); }); }
  });

  // first sign-in: straight in, before they see the dashboard
  api("/api/onboarding").then(function (s) {
    state = s;
    if (!s.done) open();
  }).catch(function () {});
})();
