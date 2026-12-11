/* Group call — a video call with your AI teammates, in the dashboard.

   You (camera optional) plus any teammates you invite, each on a tile.
   You talk, the browser turns speech into text, the server picks who should
   answer (the one you named, else the right one for the job), and that
   teammate answers out loud in their own voice while their face talks.

   Speech in: the browser's SpeechRecognition (Chrome, Edge, Safari). Where
   that's missing there's always the type box, so the call still works.
   Speech out: speechSynthesis — on-device, free, nothing leaves the browser
   except the text of what you said. */
(function () {
  "use strict";
  var HL = window.HL;
  if (!HL) return;

  var LOOK = {
    support:      { shape: "bubble", col: "#EF4444", pitch: 1.12 }, // Riley
    receptionist: { shape: "bean",   col: "#3E7BEA", pitch: 1.0 },  // Harper
    sales:        { shape: "flame",  col: "#F59E0B", pitch: 0.92 }, // Flynn
    social:       { shape: "sprout", col: "#22C55E", pitch: 1.05 }, // Sage
    web:          { shape: "star",   col: "#E84393", pitch: 1.22 }, // Indi
    manager:      { shape: "gem",    col: "#8B5CF6", pitch: 0.86 }, // Darcy
  };
  var PERSON = '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/></svg>';
  var ORDER = ["support", "receptionist", "sales", "social", "web", "manager"];
  var Rec = window.SpeechRecognition || window.webkitSpeechRecognition;

  var call = null; // the live call, or null

  function el(tag, cls, text) { return HL.el(tag, cls, text); }
  function face(id) { var l = LOOK[id]; return window.HLChars ? HLChars.svg(l.shape, l.col, "cl-char") : ""; }
  function mmss(ms) { var s = Math.floor(ms / 1000); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
  function speak() { return "speechSynthesis" in window; }

  var ICON = {
    mic: '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
    micOff: '<svg viewBox="0 0 24 24"><path d="M15 9.3V6a3 3 0 0 0-5.7-1.3M9 9v2a3 3 0 0 0 5 2.2M5 11a7 7 0 0 0 11.5 5.4M19 11a7 7 0 0 1-.6 2.8M12 18v3M3 3l18 18"/></svg>',
    cam: '<svg viewBox="0 0 24 24"><rect x="2" y="6" width="14" height="12" rx="3"/><path d="M16 10l6-3v10l-6-3z"/></svg>',
    camOff: '<svg viewBox="0 0 24 24"><path d="M16 16v1a1 1 0 0 1-1 1H5a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3h1M10 6h5a1 1 0 0 1 1 1v3l6-3v10M3 3l18 18"/></svg>',
    cc: '<svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M10 10.5a2.5 2.5 0 1 0 0 3M17 10.5a2.5 2.5 0 1 0 0 3"/></svg>',
    end: '<svg viewBox="0 0 24 24"><path d="M3 15.5c5-4.7 13-4.7 18 0l-2.3 2.3-3.4-1.6v-2.6c-2.2-.7-4.4-.7-6.6 0v2.6l-3.4 1.6z"/></svg>',
    send: '<svg viewBox="0 0 24 24"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
  };
  function iconBtn(cls, icon, label) {
    var b = el("button", "cl-btn " + cls);
    b.type = "button";
    b.innerHTML = icon;
    b.setAttribute("aria-label", label);
    b.title = label;
    return b;
  }

  /* ---------- voices ---------- */
  var voices = [];
  function loadVoices() {
    if (!speak()) return;
    voices = speechSynthesis.getVoices().filter(function (v) { return /^en/i.test(v.lang); });
  }
  if (speak()) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
  function voiceFor(id) {
    if (!voices.length) return null;
    var i = ORDER.indexOf(id);
    return voices[(i < 0 ? 0 : i * 3) % voices.length];
  }

  /* ---------- the page ---------- */
  // Off the menu; #/call goes Home instead of a dead page.
  if (false) HL.pages.call = {
    title: "Group call",
    render: function () {
      return HL.api("/api/employees").then(function (emps) {
        var team = ORDER.map(function (id) { return emps.find(function (e) { return e.id === id; }); }).filter(Boolean);
        return lobby(team);
      });
    },
  };

  function lobby(team) {
    var root = el("div", "cl");
    var head = el("div", "cl-head");
    head.appendChild(el("h2", "cl-title", "Group call"));
    head.appendChild(el("p", "cl-sub", "Talk to your AI team face to face. Ask anyone anything, and the right teammate answers out loud."));
    root.appendChild(head);

    var box = el("div", "cl-lobby");
    // left: your preview
    var prev = el("div", "cl-tile cl-me cl-preview");
    var vid = el("video"); vid.muted = true; vid.playsInline = true; vid.autoplay = true;
    prev.appendChild(vid);
    var meOff = el("div", "cl-me-off"); var dot = el("span", "cl-me-dot"); dot.innerHTML = PERSON; meOff.appendChild(dot);
    prev.appendChild(meOff);
    var tag = el("div", "cl-tag"); tag.appendChild(el("b", null, "You")); prev.appendChild(tag);
    var pbar = el("div", "cl-prev-bar");
    var micB = iconBtn("cl-mic on", ICON.mic, "Microphone");
    var camB = iconBtn("cl-cam", ICON.camOff, "Camera");
    pbar.appendChild(micB); pbar.appendChild(camB);
    prev.appendChild(pbar);
    box.appendChild(prev);

    var opts = { mic: !!Rec, cam: false, stream: null };
    if (!Rec) { micB.classList.remove("on"); micB.innerHTML = ICON.micOff; micB.disabled = true; micB.title = "Voice isn't supported in this browser — you'll type instead"; }
    micB.onclick = function () { opts.mic = !opts.mic; micB.classList.toggle("on", opts.mic); micB.innerHTML = opts.mic ? ICON.mic : ICON.micOff; };
    camB.onclick = function () {
      if (opts.cam) { stopStream(opts.stream); opts.stream = null; opts.cam = false; vid.srcObject = null; prev.classList.remove("live"); camB.classList.remove("on"); camB.innerHTML = ICON.camOff; return; }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { HL.toast && HL.toast("This browser can't use a camera here."); return; }
      navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: false }).then(function (s) {
        opts.stream = s; opts.cam = true; vid.srcObject = s; prev.classList.add("live"); camB.classList.add("on"); camB.innerHTML = ICON.cam;
      }).catch(function () { HL.toast && HL.toast("Camera blocked — allow it in the address bar to turn it on."); });
    };

    // right: who's joining
    var pick = el("div", "cl-pick");
    pick.appendChild(el("h3", null, "Who's joining?"));
    var list = el("div", "cl-pick-list");
    var chosen = {};
    team.forEach(function (e) {
      chosen[e.id] = true; // a call is just talk, so anyone can join, switched on or not
      var row = el("button", "cl-pick-row" + (chosen[e.id] ? " on" : ""));
      row.type = "button";
      var f = el("span", "cl-pick-face"); f.innerHTML = face(e.id); row.appendChild(f);
      var t = el("span", "cl-pick-txt"); t.appendChild(el("b", null, e.name)); t.appendChild(el("small", null, e.role || "")); row.appendChild(t);
      row.appendChild(el("span", "cl-check"));
      row.onclick = function () { chosen[e.id] = !chosen[e.id]; row.classList.toggle("on", chosen[e.id]); go.disabled = !Object.keys(chosen).some(function (k) { return chosen[k]; }); };
      list.appendChild(row);
    });
    pick.appendChild(list);
    var go = el("button", "cl-go", "Start call");
    go.type = "button";
    go.disabled = !Object.keys(chosen).some(function (k) { return chosen[k]; });
    pick.appendChild(go);
    pick.appendChild(el("p", "cl-note", Rec
      ? "Your teammates talk out loud, so turn your sound on. Just speak — they'll hear you."
      : "Voice isn't supported in this browser, so you'll type and they'll talk back. Chrome supports both."));
    box.appendChild(pick);
    root.appendChild(box);

    go.onclick = function () {
      var ids = team.filter(function (e) { return chosen[e.id]; });
      if (!ids.length) return;
      start(root, ids, opts);
    };
    return root;
  }

  function stopStream(s) { if (s) s.getTracks().forEach(function (t) { t.stop(); }); }

  /* ---------- the live call ---------- */
  function start(root, team, opts) {
    root.innerHTML = "";
    root.classList.add("cl-live");
    call = { team: team, mic: opts.mic, cam: opts.cam, stream: opts.stream, cc: true, busy: false, last: null, t0: Date.now(), tiles: {}, rec: null, timer: null };

    var top = el("div", "cl-top");
    var live = el("span", "cl-live-dot"); top.appendChild(live);
    var clock = el("span", "cl-clock", "0:00"); top.appendChild(clock);
    top.appendChild(el("span", "cl-count", (team.length + 1) + " on the call"));
    var meet = el("button", "cl-meet", "Bring them into Google Meet");
    meet.type = "button"; meet.disabled = true; meet.title = "Coming soon — needs a Recall.ai key";
    top.appendChild(meet);
    root.appendChild(top);

    var body = el("div", "cl-body");
    var grid = el("div", "cl-grid cl-n" + Math.min(team.length + 1, 7));
    body.appendChild(grid);
    var side = el("aside", "cl-side");
    side.appendChild(el("h3", null, "Captions"));
    var log = el("div", "cl-log");
    side.appendChild(log);
    body.appendChild(side);
    root.appendChild(body);

    // you
    var me = el("div", "cl-tile cl-me" + (call.cam ? " live" : ""));
    var vid = el("video"); vid.muted = true; vid.playsInline = true; vid.autoplay = true;
    if (call.stream) vid.srcObject = call.stream;
    me.appendChild(vid);
    var meOff = el("div", "cl-me-off"); var dot = el("span", "cl-me-dot"); dot.innerHTML = PERSON; meOff.appendChild(dot); me.appendChild(meOff);
    var meTag = el("div", "cl-tag"); meTag.appendChild(el("b", null, "You"));
    var meMic = el("i", "cl-tag-mic"); meTag.appendChild(meMic); me.appendChild(meTag);
    var heard = el("div", "cl-heard"); me.appendChild(heard);
    grid.appendChild(me);
    call.me = { tile: me, vid: vid, heard: heard, mic: meMic };

    // teammates
    team.forEach(function (e, i) {
      var l = LOOK[e.id];
      var t = el("div", "cl-tile cl-mate");
      t.style.setProperty("--mc", l.col);
      t.style.setProperty("--d", (i * 0.37) + "s");
      var c = el("div", "cl-body-wrap"); c.innerHTML = face(e.id); t.appendChild(c);
      var tagE = el("div", "cl-tag"); tagE.appendChild(el("b", null, e.name)); tagE.appendChild(el("small", null, e.role || "")); t.appendChild(tagE);
      var st = el("div", "cl-state", "Listening"); t.appendChild(st);
      t.title = "Ask " + e.name + " directly";
      t.onclick = function () { call.to = e.id; markTo(); input.focus(); };
      grid.appendChild(t);
      call.tiles[e.id] = { tile: t, state: st, e: e };
    });

    // bar
    var bar = el("div", "cl-bar");
    var micB = iconBtn("cl-mic" + (call.mic ? " on" : ""), call.mic ? ICON.mic : ICON.micOff, "Mute / unmute");
    if (!Rec) { micB.disabled = true; micB.title = "Voice isn't supported in this browser"; }
    var camB = iconBtn("cl-cam" + (call.cam ? " on" : ""), call.cam ? ICON.cam : ICON.camOff, "Camera on / off");
    var ccB = iconBtn("cl-cc on", ICON.cc, "Captions");
    var form = el("form", "cl-type");
    var input = el("input"); input.placeholder = "Type to the call…"; input.setAttribute("aria-label", "Type to the call");
    var toChip = el("span", "cl-to");
    var send = el("button", "cl-send"); send.type = "submit"; send.innerHTML = ICON.send; send.setAttribute("aria-label", "Send");
    form.appendChild(toChip); form.appendChild(input); form.appendChild(send);
    var endB = iconBtn("cl-end", ICON.end, "Leave call");
    bar.appendChild(micB); bar.appendChild(camB); bar.appendChild(ccB); bar.appendChild(form); bar.appendChild(endB);
    root.appendChild(bar);

    function markTo() {
      Object.keys(call.tiles).forEach(function (k) { call.tiles[k].tile.classList.toggle("asked", k === call.to); });
      if (call.to) { toChip.textContent = "To " + call.tiles[call.to].e.name + " ×"; toChip.style.display = ""; }
      else toChip.style.display = "none";
    }
    toChip.onclick = function () { call.to = null; markTo(); };
    markTo();

    micB.onclick = function () {
      call.mic = !call.mic;
      micB.classList.toggle("on", call.mic); micB.innerHTML = call.mic ? ICON.mic : ICON.micOff;
      paintMic();
      if (call.mic) listen(); else stopListening();
    };
    camB.onclick = function () {
      if (call.cam) { stopStream(call.stream); call.stream = null; call.cam = false; vid.srcObject = null; me.classList.remove("live"); camB.classList.remove("on"); camB.innerHTML = ICON.camOff; return; }
      navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: false }).then(function (s) {
        call.stream = s; call.cam = true; vid.srcObject = s; me.classList.add("live"); camB.classList.add("on"); camB.innerHTML = ICON.cam;
      }).catch(function () { HL.toast && HL.toast("Camera blocked — allow it in the address bar."); });
    };
    ccB.onclick = function () { call.cc = !call.cc; ccB.classList.toggle("on", call.cc); root.classList.toggle("cl-nocc", !call.cc); };
    endB.onclick = function () { leave(root); };
    form.onsubmit = function (ev) { ev.preventDefault(); var v = input.value.trim(); if (!v || call.busy) return; input.value = ""; say(v); };

    call.timer = setInterval(function () { clock.textContent = mmss(Date.now() - call.t0); }, 1000);
    call.log = log;
    call.input = input;
    call.markTo = markTo;
    paintMic();

    // the team says hello: the first teammate greets you
    var first = team[0];
    caption("sys", null, "Call started with " + team.map(function (e) { return e.name; }).join(", ") + ".");
    talk(first.id, "Hey! " + (team.length > 1 ? "We're all here." : "I'm here.") + " What do you need?", function () { listen(); });
  }

  function paintMic() {
    if (!call) return;
    call.me.mic.classList.toggle("off", !call.mic);
    call.me.mic.innerHTML = call.mic ? ICON.mic : ICON.micOff;
  }

  function caption(kind, who, text) {
    if (!call) return;
    var row = el("div", "cl-cap cl-cap-" + kind);
    if (who) {
      var f = el("span", "cl-cap-face");
      if (kind === "mate") f.innerHTML = face(who.id);
      else f.classList.add("cl-cap-you");
      row.appendChild(f);
    }
    var txt = el("div", "cl-cap-txt");
    if (who) txt.appendChild(el("b", null, kind === "mate" ? who.name : "You"));
    txt.appendChild(el("span", null, text));
    row.appendChild(txt);
    call.log.appendChild(row);
    call.log.scrollTop = call.log.scrollHeight;
    return row;
  }

  function setState(id, state, label) {
    var t = call && call.tiles[id];
    if (!t) return;
    t.tile.classList.remove("thinking", "talking", "open");
    if (state) t.tile.classList.add(state);
    t.state.textContent = label || "Listening";
  }

  /* you said something (by voice or typed) */
  function say(text) {
    if (!call || call.busy) return;
    call.busy = true;
    stopListening();
    caption("me", {}, text);
    call.me.heard.textContent = "";
    // a quick guess at who'll answer so their tile reacts straight away
    var guess = call.to;
    if (!guess) {
      var low = text.toLowerCase();
      call.team.forEach(function (e) { if (!guess && new RegExp("\\b" + e.name.toLowerCase() + "\\b").test(low)) guess = e.id; });
    }
    if (guess) setState(guess, "thinking", "Thinking…");
    else call.team.forEach(function (e) { call.tiles[e.id].tile.classList.add("perk"); });

    HL.post("/api/call/turn", {
      message: text,
      invited: call.team.map(function (e) { return e.id; }),
      to: call.to || undefined,
      last: call.last || undefined,
    }).then(function (r) {
      if (!call) return;
      var turns = r.turns && r.turns.length ? r.turns : [r];
      call.team.forEach(function (e) { call.tiles[e.id].tile.classList.remove("perk"); if (e.id !== turns[0].employee) setState(e.id, null); });
      call.last = turns[turns.length - 1].employee;
      // play each turn in order; a hand-off gets a note and the next teammate
      // perks up while the first is still talking
      (function next(i) {
        if (!call) return;
        if (i >= turns.length) { call.busy = false; listen(); return; }
        var t = turns[i];
        if (t.handedBy && call.tiles[t.handedBy]) caption("sys", null, call.tiles[t.handedBy].e.name + " handed this to " + t.name + ".");
        if (turns[i + 1]) setState(turns[i + 1].employee, "thinking", "Up next");
        talk(t.employee, t.reply, function () { next(i + 1); });
      })(0);
    }).catch(function (e) {
      if (!call) return;
      call.team.forEach(function (m) { call.tiles[m.id].tile.classList.remove("perk"); setState(m.id, null); });
      caption("sys", null, e.message || "Lost them for a second — say that again.");
      call.busy = false;
      listen();
    });
  }

  /* a teammate talks: caption, talking face, voice */
  function talk(id, text, done) {
    if (!call) return;
    var t = call.tiles[id];
    var clean = String(text || "").replace(/\*\*|__|`|#+\s/g, "").replace(/\s+/g, " ").trim();
    caption("mate", t.e, clean);
    setState(id, "talking", "Talking");
    var flap = setInterval(function () { t.tile.classList.toggle("open"); }, 140);
    var finished = false;
    function end() {
      if (finished) return;
      finished = true;
      clearInterval(flap);
      setState(id, null);
      if (done) done();
    }
    if (!speak() || !call) { setTimeout(end, Math.min(9000, 900 + clean.length * 45)); return; }
    var u = new SpeechSynthesisUtterance(clean);
    var v = voiceFor(id); if (v) u.voice = v;
    u.pitch = LOOK[id].pitch; u.rate = 1.04;
    u.onend = end; u.onerror = end;
    // a stuck synthesiser shouldn't hang the call
    setTimeout(end, 4000 + clean.length * 110);
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }

  /* ---------- listening ---------- */
  function listen() {
    if (!call || !call.mic || !Rec || call.busy || call.rec) return;
    var r = new Rec();
    r.lang = navigator.language || "en-AU";
    r.continuous = true;
    r.interimResults = true;
    call.rec = r;
    call.me.tile.classList.add("hearing");
    r.onresult = function (ev) {
      var interim = "", final = "";
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var s = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) final += s; else interim += s;
      }
      if (call) call.me.heard.textContent = interim;
      if (final.trim()) say(final.trim());
    };
    r.onerror = function (ev) {
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        if (call) { call.mic = false; paintMic(); caption("sys", null, "Microphone blocked — allow it in the address bar, or type instead."); }
      }
    };
    r.onend = function () {
      if (!call) return;
      call.rec = null;
      call.me.tile.classList.remove("hearing");
      // Chrome stops listening on its own after a pause; pick it back up
      if (call.mic && !call.busy) setTimeout(listen, 250);
    };
    try { r.start(); } catch (e) { call.rec = null; }
  }
  function stopListening() {
    if (!call || !call.rec) return;
    var r = call.rec;
    call.rec = null;
    call.me.tile.classList.remove("hearing");
    try { r.onend = null; r.abort(); } catch (e) { /* already stopped */ }
  }

  function leave(root, quiet) {
    if (!call) return;
    var took = Date.now() - call.t0;
    var said = call.log ? call.log.querySelectorAll(".cl-cap-me, .cl-cap-mate").length : 0;
    stopListening();
    if (speak()) speechSynthesis.cancel();
    stopStream(call.stream);
    clearInterval(call.timer);
    call = null;
    if (quiet || !root) return;
    root.classList.remove("cl-live", "cl-nocc");
    root.innerHTML = "";
    var done = el("div", "cl-done");
    done.appendChild(el("h2", null, "Call ended"));
    done.appendChild(el("p", null, mmss(took) + " · " + said + " message" + (said === 1 ? "" : "s") + ". Everything said is in the team's chat history."));
    var again = el("button", "cl-go", "Start another call");
    again.type = "button";
    again.onclick = function () { HL.navigate(); };
    done.appendChild(again);
    root.appendChild(done);
  }

  // leaving the page hangs up
  window.addEventListener("hashchange", function () { if (call && location.hash.indexOf("#/call") !== 0) leave(null, true); });
  window.addEventListener("pagehide", function () { if (call) leave(null, true); });
})();
