/* The team window — the AI Team page's top half, laid out like a chat app:
   teammates down the left (the three that matter most as big tiles, the rest
   as a list with their latest line), and a conversation with whoever is
   picked on the right. The conversation is real: what they did (from the
   activity log), anything waiting on you as a card with buttons, and a
   composer that talks to that teammate through /api/chat. */
(function () {
  var HL = window.HL;

  function ago(iso) {
    if (!iso) return "";
    var d = new Date(iso), now = new Date();
    var mins = Math.round((now - d) / 60000);
    if (mins < 1) return "Just now";
    if (mins < 60) return mins + "m ago";
    var sameDay = d.toDateString() === now.toDateString();
    var t = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    if (sameDay) return "Today " + t;
    return d.toLocaleDateString([], { weekday: "long" }) + " " + t;
  }

  function face(id) {
    var s = HL.el("span", "tw-face");
    s.innerHTML = HL.botFace ? HL.botFace(id) : "";
    return s;
  }

  // What each teammate has waiting on the owner, as action cards.
  function cardsFor(e, stats, chats) {
    var t = (stats && stats.totals) || {};
    var out = [];
    if (!e.enabled) out.push({
      title: e.name + " is switched off",
      note: "Nothing gets picked up until you turn " + e.name + " on.",
      go: { label: "Switch on", settings: true }, alt: null,
    });
    if (e.id === "social" && t.drafts) out.push({
      title: t.drafts + " post" + (t.drafts > 1 ? "s" : "") + " ready to go",
      note: "Written in your voice. Nothing goes out until you say so.",
      go: { label: "Review", href: "#/social?tab=queue" }, alt: { label: "Later" },
    });
    if (e.id === "sales" && t.leadsNew) out.push({
      title: t.leadsNew + " customer" + (t.leadsNew > 1 ? "s" : "") + " not contacted yet",
      note: "I can draft a follow-up for each one for you to check.",
      go: { label: "Draft them", ask: "Draft a follow-up message for each customer we haven't contacted yet." },
      alt: { label: "Review first", href: "#/crm" },
    });
    if (e.id === "support" && chats && chats.needs) out.push({
      title: chats.needs + " website chat" + (chats.needs > 1 ? "s need" : " needs") + " you",
      note: "I answered what I could and kept the rest for you.",
      go: { label: "Open messages", href: "#/crm" }, alt: null,
    });
    return out;
  }

  HL.teamWindow = function (emps) {
    // Layout: a team bar across the top (everyone, with a status light),
    // then the conversation with whoever is picked, and beside it one
    // "Waiting on you" stack that gathers every teammate's asks.
    // Laid out like Messages: conversations down the left, the chat on the
    // right. What's waiting on you lives in that teammate's own chat, and
    // their row carries a blue count, so nothing needs a separate panel.
    var root = HL.el("section", "tw tw3");
    var side = HL.el("aside", "tw-list");
    var find = HL.el("input", "tw-find");
    find.type = "search"; find.placeholder = "Search";
    side.appendChild(find);
    var bar = HL.el("div", "tw-rows");
    side.appendChild(bar);
    var right = HL.el("div", "tw-main");
    var queue = HL.el("div");                 // kept so older calls stay harmless
    root.appendChild(side);
    root.appendChild(right);
    find.addEventListener("input", function () { drawSide(); });
    var search = { value: "" }, tiles = bar, list = bar;

    var stats = null, activity = [], chats = null, picked = null, unread = {};

    function lastLine(e) {
      var a = activity.filter(function (x) { return String(x.message).indexOf(e.name) === 0; })[0];
      if (!a) return e.description;
      if (/\) activated$/.test(a.message)) return "Switched on and ready";
      var mode = a.message.match(/operating mode set to (\w+)/);
      if (mode) return "Now working " + ({ supervised: "with your OK on everything", assisted: "with your OK on big things", autonomous: "on their own" }[mode[1]] || mode[1]);
      var line = a.message.replace(new RegExp("^" + e.name + "( \\([^)]*\\))? "), "");
      // Dec 12: previews read like a person, not a log line \u2014 no raw links,
      // no leftover brackets ("Links (https://www.adventurerider\u2026")
      line = line.replace(/https?:\/\/\S+/g, "").replace(/\(\s*\)?|\)/g, "").replace(/[*_#`]/g, "").replace(/\s+/g, " ").trim();
      if (line.split(" ").length < 2) return e.description;
      return line.charAt(0).toUpperCase() + line.slice(1);
    }

    // Who goes first: anyone with something waiting, then whoever is on.
    function weight(e) {
      if (unread[e.id]) return -10;
      return (cardsFor(e, stats, chats).filter(function (c) { return c.alt !== null || c.go.href; }).length ? 0 : 2) - (e.enabled ? 1 : 0);
    }

    function lastAt(e) {
      var a = activity.filter(function (x) { return String(x.message).indexOf(e.name) === 0; })[0];
      return a ? a.at : null;
    }
    function shortWhen(iso) {
      if (!iso) return "";
      var d = new Date(iso), now = new Date();
      if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      if (now - d < 6 * 864e5) return d.toLocaleDateString([], { weekday: "long" });
      return d.toLocaleDateString([], { day: "numeric", month: "numeric", year: "numeric" });
    }
    /* Opening a chat reads it: the action cards waiting there stop counting
       until a NEW one turns up (remembered per teammate in this browser). */
    var seen = {};
    try { seen = JSON.parse(localStorage.getItem("hl-tw-seen") || "{}"); } catch (x) { seen = {}; }
    function cardKeys(e) { return cardsFor(e, stats, chats).map(function (c) { return String(c.title || c.text || c.id || ""); }); }
    function waiting(e) {
      var s0 = seen[e.id] || [];
      var fresh = cardKeys(e).filter(function (k) { return s0.indexOf(k) < 0; }).length;
      return fresh + (unread[e.id] || 0);
    }
    function markSeen(e) {
      seen[e.id] = cardKeys(e);
      try { localStorage.setItem("hl-tw-seen", JSON.stringify(seen)); } catch (x) {}
    }

    function drawSide() {
      if (picked) markSeen(picked);   // the open chat is being read
      bar.innerHTML = "";
      var q = (find.value || "").trim().toLowerCase();
      emps.slice().sort(function (a, b) { return weight(a) - weight(b); }).filter(function (e) {
        return !q || (e.name + " " + (e.role || "")).toLowerCase().indexOf(q) >= 0;
      }).forEach(function (e) {
        var b = HL.el("button", "tw-row" + (picked && picked.id === e.id ? " on" : "") + (e.enabled ? "" : " off"));
        b.type = "button";
        b.dataset.who = e.id;
        b.appendChild(face(e.id));
        var t = HL.el("span", "tw-rt");
        var top = HL.el("span", "tw-rtop");
        top.appendChild(HL.el("b", null, e.name));
        top.appendChild(HL.el("time", null, shortWhen(lastAt(e))));
        t.appendChild(top);
        var prevRow = HL.el("span", "tw-prow");
        prevRow.appendChild(HL.el("span", "tw-prev", e.enabled ? lastLine(e) : "Switched off"));
        var n = waiting(e);
        if (n) prevRow.appendChild(HL.el("span", "tw-cnt", n > 9 ? "9+" : String(n)));
        t.appendChild(prevRow);
        b.appendChild(t);
        b.addEventListener("click", function () { pick(e); });
        bar.appendChild(b);
      });
    }

    function drawQueue() {
      queue.innerHTML = "";
      var h = HL.el("div", "tw-qh");
      h.appendChild(HL.el("b", null, "Waiting on you"));
      queue.appendChild(h);
      var n = 0;
      var offs = emps.filter(function (e) { return !e.enabled; });
      emps.forEach(function (e) {
        cardsFor(e, stats, chats).filter(function (c) { return !c.go.settings; }).forEach(function (c) {
          n++;
          var box = HL.el("div", "tw-qc");
          var top = HL.el("div", "tw-qwho");
          top.appendChild(face(e.id));
          top.appendChild(HL.el("span", null, e.name));
          box.appendChild(top);
          box.appendChild(HL.el("b", null, c.title));
          box.appendChild(HL.el("p", null, c.note));
          var row = HL.el("div", "tw-acts");
          var go = HL.el("button", "tw-go", c.go.label);
          go.type = "button";
          go.addEventListener("click", function () {
            if (c.go.href) location.hash = c.go.href;
            else if (c.go.settings) { var cc = document.querySelector('.hx-card[data-who="' + e.id + '"]'); if (cc) cc.click(); }
            else if (c.go.ask) {
              // stays put with a status instead of vanishing
              var row0 = box.querySelector(".tw-acts"), st0 = HL.el("div", "tw-st");
              st0.innerHTML = "<i class=\"tw-ok\">\u2713</i><span>Sent to " + HL.esc(e.name) + ". They\u2019re on it in the chat.</span>";
              if (row0) row0.replaceWith(st0);
              box.classList.add("done");
              pick(e, c.go.ask);
            }
          });
          row.appendChild(go);
          if (c.alt) {
            var alt = HL.el("button", "tw-ghost", c.alt.label);
            alt.type = "button";
            alt.addEventListener("click", function () { if (c.alt.href) location.hash = c.alt.href; else box.remove(); });
            row.appendChild(alt);
          }
          box.appendChild(row);
          queue.appendChild(box);
        });
      });
      if (offs.length) {
        n++;
        var ob = HL.el("div", "tw-qc");
        var faces = HL.el("div", "tw-qwho");
        offs.forEach(function (e) { faces.appendChild(face(e.id)); });
        ob.appendChild(faces);
        ob.appendChild(HL.el("b", null, offs.length === 1 ? offs[0].name + " is switched off" : offs.length + " teammates are switched off"));
        ob.appendChild(HL.el("p", null, offs.map(function (e) { return e.name; }).join(", ") + (offs.length === 1 ? " won't" : " won't") + " pick anything up until switched on."));
        var r2 = HL.el("div", "tw-acts");
        var sw = HL.el("button", "tw-go", offs.length === 1 ? "Set up " + offs[0].name : "Set them up");
        sw.type = "button";
        sw.addEventListener("click", function () { var t = document.querySelector(".hx-tree"); if (t) t.scrollIntoView({ behavior: "smooth" }); });
        r2.appendChild(sw);
        ob.appendChild(r2);
        queue.appendChild(ob);
      }
      h.appendChild(HL.el("span", "tw-qn", String(n)));
      if (!n) queue.appendChild(HL.el("p", "tw-qempty", "Nothing needs you right now."));
    }

    // right: header, thread, composer
    var head = HL.el("div", "tw-head");
    var who = HL.el("span", "tw-who tw-who-c");
    var settings = HL.el("button", "tw-ghost", "Settings");
    settings.type = "button";
    head.appendChild(who);
    head.appendChild(settings);
    var thread = HL.el("div", "tw-thread");
    var form = HL.el("form", "tw-compose");
    var twStrip = HL.el("div", "pbar-strip tw-strip");
    twStrip.hidden = true;
    var input = HL.el("input");
    input.type = "text";
    input.placeholder = "Message…";
    var send = HL.el("button", "tw-send");
    send.type = "submit";
    send.setAttribute("aria-label", "Send");
    send.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 19V5M5 12l7-7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    // drag anything into the conversation — the whole right side takes it
    var kit = HL.attachKit({
      strip: twStrip,
      focus: function () { input.focus(); },
      onText: function (t) { input.value = (input.value ? input.value + " " : "") + t; },
    });
    form.appendChild(HL.attachButton(kit, "ai-clip tw-clip"));
    form.appendChild(input);
    form.appendChild(send);
    kit.drop(right);
    right.classList.add("tw-dropzone");
    right.appendChild(head);
    right.appendChild(thread);
    // Dec 12: one-tap starters for whoever is open, so it is obvious what
    // each teammate can actually do. Tapping one sends it.
    var starters = HL.el("div", "tw-starters");
    var STARTERS = {
      social: ["Make a video post for this week", "Plan my posts for the next 7 days", "What did best on social this month?"],
      sales: ["Follow up my quiet customers", "Who should I call today?", "Write a reply to my newest enquiry"],
      support: ["Show me today\u2019s website chats", "What are people asking most?", "Update my FAQ answers"],
      receptionist: ["What\u2019s booked this week?", "Find me a free slot tomorrow", "Remind tomorrow\u2019s bookings"],
      web: ["Check my website for problems", "What should I change on my site?", "Write a new page about my services"],
      manager: ["What\u2019s working this month?", "Where am I losing money?", "Give me today\u2019s summary"],
    };
    function paintStarters(e) {
      starters.innerHTML = "";
      (STARTERS[e && e.id] || []).forEach(function (t) {
        var b = HL.el("button", "tw-starter", t); b.type = "button";
        b.addEventListener("click", function () { input.value = t; if (form.requestSubmit) form.requestSubmit(); else form.dispatchEvent(new Event("submit", { cancelable: true })); });
        starters.appendChild(b);
      });
    }
    right.appendChild(twStrip);
    right.appendChild(starters);
    right.appendChild(form);

    settings.addEventListener("click", function () {
      if (picked && HL.teamSettings) HL.teamSettings(picked.id);
    });

    function bubble(role, text, at) {
      if (at) thread.appendChild(HL.el("div", "tw-when", ago(at)));
      var m = HL.el("div", "tw-msg " + (role === "user" ? "me" : "them"));
      if (role === "user" && HL.fillSent) {
        HL.fillSent(m, text);
        thread.appendChild(m);
        return m;
      }
      // light markdown: escape first, then **bold** and "- " bullets
      var safe = String(text || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      m.innerHTML = safe.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/^[-*] /gm, "• ");
      thread.appendChild(m);
      return m;
    }

    /* Dec 12: a card you act on stays where it is and shows the job
       running, then done. It used to be removed on click, so the teammate
       looked like they had vanished. */
    function working(box, p) {
      var row = box.querySelector(".tw-acts");
      var st = HL.el("div", "tw-st");
      st.innerHTML = "<i class=\"tw-spin\"></i><span>Working on it\u2026</span>";
      if (row) row.replaceWith(st); else box.appendChild(st);
      box.classList.add("busy");
      Promise.resolve(p).then(function () {
        box.classList.remove("busy"); box.classList.add("done");
        st.innerHTML = "<i class=\"tw-ok\">\u2713</i><span>Done. The reply is in the chat.</span>";
      }, function () {
        box.classList.remove("busy");
        st.innerHTML = "<span>That didn\u2019t go through. Try again in the chat.</span>";
      });
    }
    HL.teamWorking = working;
    function card(c) {
      var box = HL.el("div", "tw-card");
      box.appendChild(HL.el("b", null, c.title));
      box.appendChild(HL.el("p", null, c.note));
      var row = HL.el("div", "tw-acts");
      var go = HL.el("button", "tw-go", c.go.label);
      go.type = "button";
      go.addEventListener("click", function () {
        if (c.go.href) location.hash = c.go.href;
        else if (c.go.settings) settings.click();
        else if (c.go.ask) { working(box, talk(c.go.ask)); }
      });
      row.appendChild(go);
      if (c.alt) {
        var alt = HL.el("button", "tw-ghost", c.alt.label);
        alt.type = "button";
        alt.addEventListener("click", function () {
          if (c.alt.href) location.hash = c.alt.href; else { box.classList.add("dismissed"); setTimeout(function () { box.remove(); }, 220); }
        });
        row.appendChild(alt);
      }
      box.appendChild(row);
      thread.appendChild(box);
    }

    function pick(e, ask) {
      picked = e;
      markSeen(e);
      if (unread[e.id]) { delete unread[e.id]; HL.post("/api/nudges/read", { employee: e.id }).catch(function () {}); if (HL.nudgeBadge) HL.nudgeBadge(); }
      drawSide();
      who.innerHTML = "";
      who.appendChild(face(e.id));
      var wt = HL.el("span", "tw-wt");
      wt.appendChild(HL.el("b", null, e.name));
      wt.appendChild(HL.el("span", null, e.role));
      who.appendChild(wt);
      input.placeholder = "Message " + e.name + "…";
      paintStarters(e);
      thread.innerHTML = "";
      HL.api("/api/chat/history?employee=" + encodeURIComponent(e.id)).catch(function () { return {}; }).then(function (h) {
        if (picked !== e) return;
        var items = activity.filter(function (x) { return String(x.message).indexOf(e.name) === 0; })
          .slice(0, 6).map(function (x) {
            var t = x.message.replace(new RegExp("^" + e.name + " \\([^)]*\\) activated$"), "I'm switched on and ready.")
              .replace(new RegExp("^" + e.name + " \\([^)]*\\) paused$"), "I've been paused.")
              .replace(new RegExp("^" + e.name + " "), "I ");
            return { role: "bot", text: t, at: x.at };
          });
        items = items.concat(((h && h.transcript) || []).slice(-12));
        items.sort(function (a, b) { return new Date(a.at || 0) - new Date(b.at || 0); });
        if (!items.length) bubble("bot", "Hi, I'm " + e.name + ". " + e.description);
        var prev = 0, last = "";
        // the activity log repeats itself; keep only the latest of each line
        var seen = {};
        items = items.reverse().filter(function (m) { var k = m.role + m.text; if (m.role === "user" || !seen[k]) { seen[k] = 1; return true; } return false; }).reverse();
        items.forEach(function (m) {
          var t = new Date(m.at || 0).getTime();
          bubble(m.role, m.text, m.at && t - prev > 30 * 60000 ? m.at : null);
          prev = t;
        });
        cardsFor(e, stats, chats).forEach(card);
        thread.scrollTop = thread.scrollHeight;
        if (ask) talk(ask);
      });
    }

    function talk(text) {
      if (!picked) return;
      var e = picked;
      var shown = kit.snapshot();
      var files = kit.ids();
      var said = text || kit.fallback();
      text = kit.wrap(said);
      kit.clear();
      HL.attachPreview(bubble("user", said), shown);
      var wait = HL.el("div", "tw-msg them tw-typing");
      wait.innerHTML = "<i></i><i></i><i></i>";
      thread.appendChild(wait);
      thread.scrollTop = thread.scrollHeight;
      return HL.post("/api/chat", { employee: e.id, message: text, attachments: files }).then(function (r) {
        wait.remove();
        if (picked === e) bubble("bot", (r && r.reply) || "Done.");
        thread.scrollTop = thread.scrollHeight;
      }).catch(function () {
        wait.remove();
        if (picked === e) bubble("bot", "I hit a snag there. Try that again?");
      });
    }

    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var v = input.value.trim();
      if (kit.busy()) { if (HL.toast) HL.toast("One sec, still reading your file.", true); return; }
      if (!v && !kit.count()) return;
      input.value = "";
      talk(v);
    });

    Promise.all([
      HL.api("/api/stats?days=30").catch(function () { return null; }),
      HL.api("/api/activity").catch(function () { return []; }),
      HL.api("/api/webchats").catch(function () { return null; }),
      HL.api("/api/nudges").catch(function () { return null; }),
    ]).then(function (r) {
      unread = {};
      ((r[3] && r[3].fresh) || []).slice(0, 2).forEach(function (n) {
        var nm = { support: "Riley", receptionist: "Harper", sales: "Flynn", social: "Sage", web: "Indi", manager: "Darcy" }[n.employee];
        if (HL.toast && n.text) HL.toast((nm || "A teammate") + " messaged you: " + n.text.slice(0, 90) + (n.text.length > 90 ? "…" : ""));
      });
      ((r[3] && r[3].unread) || []).forEach(function (n) { unread[n.employee] = (unread[n.employee] || 0) + 1; });
      stats = r[0];
      activity = r[1] || [];
      var wc = r[2];
      var arr = wc && (wc.items || wc.chats || (Array.isArray(wc) ? wc : []));
      chats = { needs: (arr || []).filter(function (c) { return c.needsYou && !c.done; }).length };
      drawSide();
      var first = emps.slice().sort(function (a, b) { return weight(a) - weight(b); })[0];
      if (first) pick(first);
    });

    return root;
  };
})();

/* Teammates message you first: check every minute (the server writes any due
   message into that teammate's chat; templates, no AI), badge the AI Team nav
   item with the unread count, and pop a toast for anything new. */
(function () {
  if (!window.HL || HL.nudgeBadge) return;
  var count = 0;
  HL.nudgeBadge = function () {
    var a = document.querySelector('#sideNav a[data-page="employees"]');
    if (!a) return;
    var b = a.querySelector(".nstack");
    var old = a.querySelector(".nbadge.nudge"); if (old) old.remove();
    if (!count) { if (b) b.remove(); return; }
    /* Dec 12: who messaged you, as their faces stacked up (newest in front),
       with the count beside them, instead of a bare number. */
    var key = whoFrom.join(",") + ":" + count;
    if (b && b.dataset.k === key) return;
    if (!b) { b = document.createElement("span"); b.className = "nstack"; a.appendChild(b); }
    b.dataset.k = key;
    var faces = whoFrom.slice(0, 3);
    b.innerHTML = faces.map(function (id, i) { return '<span class="nstack-f" style="z-index:' + (10 - i) + ';animation-delay:' + (i * 0.35) + 's">' + (HL.botFace ? HL.botFace(id) : "") + "</span>"; }).join("") +
      '<span class="nstack-n">' + count + "</span>";
    b.title = count + " new message" + (count > 1 ? "s" : "");
  };
  var whoFrom = [];
  function check() {
    if (document.hidden) return;
    HL.api("/api/nudges").then(function (r) {
      if (!r) return;
      count = (r.unread || []).length;
      whoFrom = [];
      (r.unread || []).slice().reverse().forEach(function (n) { if (n.employee && whoFrom.indexOf(n.employee) < 0) whoFrom.push(n.employee); });
      HL.nudgeBadge();
      (r.fresh || []).slice(0, 2).forEach(function (n) {
        var nm = { support: "Riley", receptionist: "Harper", sales: "Flynn", social: "Sage", web: "Indi", manager: "Darcy" }[n.employee];
        HL.toast((nm || "A teammate") + " messaged you: " + n.text.slice(0, 90) + (n.text.length > 90 ? "…" : ""));
      });
    }).catch(function () {});
  }
  setTimeout(check, 2500);
  setInterval(check, 60000);
  window.addEventListener("hashchange", function () { setTimeout(function () { HL.nudgeBadge(); }, 50); });
})();
