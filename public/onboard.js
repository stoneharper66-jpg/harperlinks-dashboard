/* First-run setup: a short full-screen guide before the dashboard.
   Website → your voice → check your details → how hands-on → connect.
   Every step can be skipped; whatever is skipped stays on the setup
   checklist. The server keeps the step, so a reload resumes where they were.
   (src/onboarding.js is the other half.) */
(function () {
  if (!window.HL) return;
  var el = HL.el, esc = HL.esc;
  var STEPS = ["welcome", "website", "voice", "details", "hands", "connect", "done"];
  var root = null, state = null, idx = 0, only = null, rec = null;

  function api(u) { return HL.api(u); }
  function post(u, b) { return HL.post(u, b || {}); }
  function put(u, b) {
    return fetch(u, { method: "PUT", headers: { "content-type": "application/json" }, credentials: "same-origin", body: JSON.stringify(b) })
      .then(function (r) { return r.json(); });
  }
  function div(cls, html) { var d = el("div", cls); if (html != null) d.innerHTML = html; return d; }
  function btn(cls, text, fn) { var b = el("button", "ob-btn " + cls, text); b.type = "button"; if (fn) b.addEventListener("click", fn); return b; }

  /* ---------- shell ---------- */
  function open(at) {
    if (root) root.remove();
    only = at || null;
    root = div("ob");
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-label", "Set up HarperLinks");
    var top = div("ob-top");
    top.appendChild(div("ob-mark", '<span class="logo-mark brandmark"></span>'));
    top.appendChild(div("ob-dots"));
    var skip = btn("ob-skipall", only ? "Close" : "Skip setup", function () {
      if (only) return close(true);
      post("/api/onboarding/done", { skipped: true }).then(function () { close(true); });
    });
    top.appendChild(skip);
    root.appendChild(top);
    root.appendChild(div("ob-stage"));
    document.body.appendChild(root);
    document.documentElement.classList.add("ob-on");
    requestAnimationFrame(function () { root.classList.add("in"); });
    go(only ? STEPS.indexOf(only) : Math.min(state && state.step || 0, STEPS.length - 1));
  }
  function close(refresh) {
    stopRec();
    if (!root) return;
    var r = root; root = null;
    r.classList.remove("in");
    document.documentElement.classList.remove("ob-on");
    setTimeout(function () { r.remove(); }, 350);
    if (refresh) window.dispatchEvent(new HashChangeEvent("hashchange"));
  }
  function paintDots() {
    var dots = root.querySelector(".ob-dots");
    dots.innerHTML = "";
    if (only || idx === 0 || idx === STEPS.length - 1) return;
    for (var i = 1; i < STEPS.length - 1; i++) dots.appendChild(el("i", i < idx ? "past" : i === idx ? "on" : ""));
  }
  function go(i) {
    stopRec();
    idx = Math.max(0, Math.min(STEPS.length - 1, i));
    if (!only) post("/api/onboarding/step", { step: idx }).catch(function () {});
    paintDots();
    var stage = root.querySelector(".ob-stage");
    var old = stage.firstChild;
    var pane = div("ob-pane");
    SCREENS[STEPS[idx]](pane);
    if (old) { old.classList.add("out"); setTimeout(function () { old.remove(); }, 260); }
    stage.appendChild(pane);
    requestAnimationFrame(function () { requestAnimationFrame(function () { pane.classList.add("in"); }); });
    var f = pane.querySelector("input:not([type=checkbox]):not([type=color]),textarea");
    if (f) setTimeout(function () { f.focus(); }, 380);
  }
  function next() { if (only) return close(true); go(idx + 1); }
  function head(pane, title, sub) {
    pane.appendChild(el("h1", "ob-h", title));
    if (sub) pane.appendChild(el("p", "ob-sub", sub));
  }
  function actions(pane, primary, ghost) {
    var a = div("ob-acts");
    if (primary) a.appendChild(primary);
    if (ghost) a.appendChild(ghost);
    pane.appendChild(a);
    return a;
  }
  function err(pane, msg) {
    var e = pane.querySelector(".ob-err") || pane.appendChild(div("ob-err"));
    e.textContent = msg || "";
  }

  /* ---------- the screens ---------- */
  var SCREENS = {
    welcome: function (p) {
      p.classList.add("center");
      p.appendChild(div("ob-hero", '<span class="logo-mark brandmark big"></span>'));
      head(p, "Let's set up your AI team.", "Five quick steps, about three minutes. When you're done, your team already knows your business.");
      actions(p, btn("pri", "Get started", next));
    },

    website: function (p) {
      head(p, "What's your website?", "We'll read it to learn what you do, your services, your colours and your logo.");
      var inp = el("input", "ob-in big");
      inp.type = "url"; inp.placeholder = "yourbusiness.com"; inp.autocomplete = "url";
      p.appendChild(inp);
      var go_ = btn("pri", "Continue", function () {
        var url = inp.value.trim();
        if (!/\./.test(url)) return err(p, "Type your website's address, like yourbusiness.com.");
        go_.disabled = true; go_.textContent = "Starting…";
        post("/api/ingest", { url: url }).then(function (r) {
          if (r && r.ok === false && !/already/i.test(r.error || "")) { go_.disabled = false; go_.textContent = "Continue"; return err(p, r.error); }
          next();
        }).catch(function () { next(); });
      });
      inp.addEventListener("keydown", function (e) { if (e.key === "Enter") go_.click(); });
      actions(p, go_, btn("ghost", "I don't have one", next));
      p.appendChild(el("p", "ob-note", "It reads in the background while you do the next step."));
    },

    voice: function (p) {
      head(p, "Tell us about your business.", "Talk for about 30 seconds, like you're explaining it to a new customer. Your team learns how you sound.");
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
          // the level halo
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
          // live words, where the browser can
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
        var done = function () {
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
        if (r.mr && r.mr.state !== "inactive") { r.mr.onstop = done; try { r.mr.stop(); } catch (e) { done(); } } else done();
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

      var save = btn("pri", "Continue", function () {
        if (rec && rec.on) stop();
        var text = ta.value.trim();
        if (!text && !audio) return err(p, "Record or type a few lines first, or skip this step.");
        save.disabled = true; save.textContent = "Learning how you sound…";
        var consent = cl.querySelector("input").checked;
        var send = function (b64) {
          post("/api/onboarding/voice", { transcript: text, audio: b64 || null, mime: audio ? audio.type.split(";")[0] : null, consent: consent && !!b64 })
            .then(function (r) {
              if (r && r.ok === false) throw new Error(r.error);
              if (r && r.voice && r.voice.clone && r.voice.clone.note && consent) HL.toast && HL.toast(r.voice.clone.note);
              next();
            })
            .catch(function (e) { save.disabled = false; save.textContent = "Continue"; err(p, (e && e.message) || "Couldn't save that. Try again."); });
        };
        if (!audio) return send(null);
        var fr = new FileReader();
        fr.onload = function () { send(String(fr.result).split(",")[1]); };
        fr.readAsDataURL(audio);
      });
      var row = actions(p, save, btn("ghost", "Skip for now", next));
      var redo = btn("ghost", "Record again", function () { ta.style.display = "none"; redo.style.display = "none"; start(); });
      redo.style.display = "none";
      row.appendChild(redo);
      var typ = el("button", "ob-link", "Type it instead"); typ.type = "button";
      typ.addEventListener("click", function () { if (rec && rec.on) stop(); typeInstead(); });
      p.appendChild(typ);
    },

    details: function (p) {
      head(p, "Check your details.", "We filled in what we found. Fix anything that's wrong; your team answers customers from this.");
      var wait = div("ob-wait", '<span class="ob-spin"></span><span class="ob-wait-t">Reading your website…</span>');
      p.appendChild(wait);
      var form = div("ob-form"); form.style.display = "none";
      p.appendChild(form);
      var cont = btn("pri", "Continue", null);
      actions(p, cont, btn("ghost", "Skip for now", next));
      var tries = 0;
      (function poll() {
        api("/api/scan").then(function (s) {
          var sc = (s && s.scan) || {};
          if ((sc.status === "crawling" || sc.status === "thinking") && tries++ < 90 && root) {
            wait.querySelector(".ob-wait-t").textContent = sc.step || "Reading your website…";
            return setTimeout(poll, 1500);
          }
          build();
        }).catch(build);
      })();

      function field(label, val, ph, key, wide) {
        var w = div("ob-f" + (wide ? " wide" : ""));
        w.appendChild(el("label", null, label));
        var i = el("input", "ob-in"); i.value = val || ""; i.placeholder = ph || ""; i.dataset.k = key;
        w.appendChild(i); form.appendChild(w);
        return i;
      }
      function build() {
        if (!root) return;
        Promise.all([api("/api/profile"), api("/api/knowledge")]).then(function (r) {
          var pr = r[0] || {}, kb = r[1] || {};
          wait.style.display = "none"; form.style.display = "";
          field("Business name", pr.name, "Torque Motorcycles", "name");
          field("What you do", pr.businessType, "Motorcycle servicing and repairs", "businessType");
          field("Services", (pr.services || []).join(", "), "Servicing, tyres, repairs (separate with commas)", "services", true);
          field("Area you serve", pr.location, "Perth, WA", "location");
          field("Phone", pr.phone, "08 1234 5678", "phone");
          field("Email", pr.email, "hello@yourbusiness.com", "email", true);
          // hours, kept to three simple boxes
          var h = kb.hours || {};
          var pick = function (re) { var k = Object.keys(h).filter(function (x) { return re.test(x); })[0]; return k ? h[k] : ""; };
          var hw = div("ob-f wide ob-hours");
          hw.appendChild(el("label", null, "Opening hours"));
          var hr = div("ob-hrow");
          [["Mon–Fri", /mon|week/i], ["Sat", /sat/i], ["Sun", /sun/i]].forEach(function (d) {
            var c = div("ob-hcell"); c.appendChild(el("span", null, d[0]));
            var i = el("input", "ob-in sm"); i.placeholder = d[0] === "Mon–Fri" ? "9am–5pm" : "Closed"; i.value = pick(d[1]); i.dataset.day = d[0];
            c.appendChild(i); hr.appendChild(c);
          });
          hw.appendChild(hr); form.appendChild(hw);
          // brand: their colour (a round swatch), and the logo we found
          var bw = div("ob-f wide ob-brand");
          bw.appendChild(el("label", null, "Brand colour"));
          var brow = div("ob-brow");
          var sw = el("label", "ob-swatch");
          var ci = el("input"); ci.type = "color"; ci.value = (pr.brand && pr.brand.color) || "#0a84ff";
          sw.style.background = ci.value; sw.appendChild(ci);
          var hadColor = !!(pr.brand && pr.brand.color), touched = false;
          ci.addEventListener("input", function () { touched = true; sw.style.background = ci.value; hexT.textContent = ci.value.toUpperCase(); });
          brow.appendChild(sw);
          var hexT = el("span", "ob-hex", ci.value.toUpperCase()); brow.appendChild(hexT);
          if (pr.brand && pr.brand.logo) { var im = el("img", "ob-logo"); im.src = "/api/onboarding/logo"; im.alt = "Your logo"; im.onerror = function () { im.remove(); }; im.onload = function () { if (im.naturalWidth < 100) im.remove(); }; brow.appendChild(im); }
          brow.appendChild(el("span", "ob-hint", pr.brand && pr.brand.color ? "From your website" : "Tap to pick yours"));
          bw.appendChild(brow); form.appendChild(bw);

          cont.onclick = function () {
            var body = {};
            Array.prototype.forEach.call(form.querySelectorAll("input[data-k]"), function (i) { body[i.dataset.k] = i.value.trim(); });
            if (!body.name) return err(p, "Add your business name.");
            var hours = {};
            Array.prototype.forEach.call(form.querySelectorAll("input[data-day]"), function (i) { if (i.value.trim()) hours[i.dataset.day] = i.value.trim(); });
            cont.disabled = true; cont.textContent = "Saving…";
            var jobs = [put("/api/profile", body)];
            if (hadColor || touched) jobs.push(post("/api/onboarding/brand", { color: ci.value }));
            if (Object.keys(hours).length) jobs.push(put("/api/knowledge", { hours: hours }));
            Promise.all(jobs).then(next).catch(function () { cont.disabled = false; cont.textContent = "Continue"; err(p, "Couldn't save. Try again."); });
          };
        }).catch(function () { wait.querySelector(".ob-wait-t").textContent = "Couldn't load your details. You can fill them in later in Settings."; cont.onclick = next; });
      }
    },

    hands: function (p) {
      head(p, "How hands-on do you want to be?", "You can change this any time.");
      var OPTS = [
        ["auto", "Auto", "Your team posts and replies for you. Anything big still asks first."],
        ["check", "Ask me", "They draft everything, but nothing goes out until you say so."],
        ["edit", "I'll edit", "Same as Ask me, and you can change every detail yourself."],
      ];
      var pick = "check";
      var list = div("ob-opts");
      OPTS.forEach(function (o) {
        var b = el("button", "ob-opt" + (o[0] === pick ? " on" : "")); b.type = "button";
        b.innerHTML = '<span class="ob-radio"></span><span><b>' + esc(o[1]) + "</b><i>" + esc(o[2]) + "</i></span>";
        b.addEventListener("click", function () {
          pick = o[0];
          Array.prototype.forEach.call(list.children, function (x) { x.classList.toggle("on", x === b); });
        });
        list.appendChild(b);
      });
      p.appendChild(list);
      api("/api/studio/settings").then(function (s) {
        if (s && s.involvement) { pick = s.involvement; Array.prototype.forEach.call(list.children, function (x, i) { x.classList.toggle("on", OPTS[i][0] === pick); }); }
      }).catch(function () {});
      actions(p, btn("pri", "Continue", function () {
        fetch("/api/studio/settings", { method: "PATCH", headers: { "content-type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ involvement: pick }) })
          .then(next, next);
      }));
    },

    connect: function (p) {
      head(p, "Where should your posts go?", "Connect your accounts so your team can post and book for real. You approve on each platform's own screen.");
      var list = div("ob-plats");
      [["Instagram", "#E1306C"], ["Facebook", "#1877F2"], ["TikTok", "#111111"], ["Google Calendar", "#34A853"]].forEach(function (pl) {
        var r = div("ob-plat");
        r.innerHTML = '<span class="ob-dot" style="background:' + pl[1] + '"></span><b>' + esc(pl[0]) + "</b>";
        list.appendChild(r);
      });
      p.appendChild(list);
      actions(p,
        btn("pri", "Connect my accounts", function () {
          post("/api/onboarding/done", {}).then(function () { close(); location.hash = "#/integrations"; });
        }),
        btn("ghost", "Do this later", next));
    },

    done: function (p) {
      p.classList.add("center");
      var ck = div("ob-done", '<svg viewBox="0 0 64 64" width="84" height="84"><circle cx="32" cy="32" r="30" class="ob-done-c"/><path d="M19 33 L28 42 L46 23" class="ob-done-t"/></svg>');
      p.appendChild(ck);
      head(p, "You're all set.", "Your AI team knows your business.");
      var meter = div("ob-meter");
      p.appendChild(meter);
      api("/api/onboarding").then(function (s) {
        var pc = (s.profile && s.profile.percent) || 0;
        meter.innerHTML = '<div class="ob-meter-h"><span>Business profile</span><b>' + pc + '% filled in</b></div><div class="ob-bar"><i></i></div>' +
          ((s.profile.missing || []).length ? '<p class="ob-note">Still to add: ' + esc(s.profile.missing.slice(0, 3).join(", ").toLowerCase()) + ". It's on your setup list.</p>" : "");
        requestAnimationFrame(function () { requestAnimationFrame(function () { meter.querySelector(".ob-bar i").style.width = pc + "%"; }); });
      }).catch(function () {});
      actions(p, btn("pri", "Go to my dashboard", function () {
        post("/api/onboarding/done", {}).then(function () { close(true); });
      }));
    },
  };

  function stopRec() {
    if (!rec) return;
    var r = rec; rec = null;
    r.on = false;
    try { r.sr && r.sr.abort(); } catch (e) {}
    try { if (r.mr && r.mr.state !== "inactive") r.mr.stop(); } catch (e) {}
    try { r.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    try { cancelAnimationFrame(r.raf); r.ac && r.ac.close(); } catch (e) {}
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
