/* Customers (Dec 12 redesign).
   One list, one panel. Everything here is real data from /api/leads: no
   sample rows, no made-up numbers. Search, filter by stage, open someone to
   call/email them, move their stage, add notes and follow-ups, archive junk
   (tests, spam sign-ups) without deleting it, or delete for good. */
(function () {
  var HL = window.HL;
  if (!HL || !HL.pages) return;

  var STAGES = [
    ["new", "New"], ["contacted", "Contacted"], ["qualified", "Interested"],
    ["proposal", "Quoted"], ["negotiation", "Deciding"], ["won", "Customer"], ["lost", "Lost"],
  ];
  var LABEL = {}; STAGES.forEach(function (s) { LABEL[s[0]] = s[1]; });
  var TALKING = { contacted: 1, qualified: 1, proposal: 1, negotiation: 1 };
  var FILTERS = [
    ["all", "All", function (l) { return !l.archived; }],
    ["new", "New", function (l) { return !l.archived && l.status === "new"; }],
    ["talking", "Talking", function (l) { return !l.archived && TALKING[l.status]; }],
    ["won", "Customers", function (l) { return !l.archived && l.status === "won"; }],
    ["lost", "Lost", function (l) { return !l.archived && l.status === "lost"; }],
    ["archived", "Archived", function (l) { return !!l.archived; }],
  ];
  var COLORS = ["#2F6BFF", "#8B5CF6", "#E84393", "#F59E0B", "#22C55E", "#0EA5E9", "#EF4444"];

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function initials(n) { return String(n || "?").trim().split(/\s+/).slice(0, 2).map(function (w) { return w[0]; }).join("").toUpperCase(); }
  function colorOf(n) { var h = 0; String(n || "").split("").forEach(function (c) { h = (h * 31 + c.charCodeAt(0)) >>> 0; }); return COLORS[h % COLORS.length]; }
  function ago(iso) {
    if (!iso) return "";
    var s = (Date.now() - new Date(iso)) / 1000;
    if (s < 60) return "Just now";
    if (s < 3600) return Math.floor(s / 60) + "m ago";
    if (s < 86400) return Math.floor(s / 3600) + "h ago";
    if (s < 86400 * 7) return Math.floor(s / 86400) + "d ago";
    return new Date(iso).toLocaleDateString([], { day: "numeric", month: "short" });
  }
  function lastTouch(l) {
    var t = [l.createdAt];
    (l.notes || []).forEach(function (n) { t.push(n.at); });
    (l.history || []).forEach(function (h) { t.push(h.at); });
    return t.filter(Boolean).sort().pop();
  }
  function nextFollow(l) {
    return (l.followUps || []).filter(function (f) { return !f.done; })
      .sort(function (a, b) { return new Date(a.due) - new Date(b.due); })[0];
  }
  function dueText(iso) {
    var d = new Date(iso), t0 = new Date(); t0.setHours(0, 0, 0, 0);
    var days = Math.round((new Date(d).setHours(0, 0, 0, 0) - t0) / 864e5);
    if (days < 0) return { t: "Overdue", late: true };
    if (days === 0) return { t: "Today", late: false, now: true };
    if (days === 1) return { t: "Tomorrow" };
    return { t: d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" }) };
  }
  function avatar(name) {
    var a = el("span", "cu-av", initials(name));
    a.style.setProperty("--c", colorOf(name));
    return a;
  }

  HL.pages.crm = {
    title: "Customers",
    render: function () {
      return HL.api("/api/leads").then(function (leads) {
        leads = leads || [];
        var filter = "all", q = "", openId = null;
        var root = el("div", "cu");

        // head: search, add
        var head = el("div", "cu-head");
        var search = el("label", "cu-search");
        search.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
        var sIn = el("input"); sIn.type = "search"; sIn.placeholder = "Search name, email, phone";
        sIn.addEventListener("input", function () { q = sIn.value.trim().toLowerCase(); paintList(); });
        search.appendChild(sIn);
        head.appendChild(search);
        var addB = el("button", "cu-add", "Add customer"); addB.type = "button";
        addB.addEventListener("click", addModal);
        head.appendChild(addB);
        root.appendChild(head);

        var tabs = el("div", "cu-tabs");
        root.appendChild(tabs);
        var wrap = el("div", "cu-wrap");
        var list = el("div", "cu-list");
        var panel = el("aside", "cu-panel");
        wrap.appendChild(list); wrap.appendChild(panel);
        root.appendChild(wrap);

        function reload(keepOpen) {
          return HL.api("/api/leads").then(function (fresh) {
            leads = fresh || [];
            paintTabs(); paintList();
            if (keepOpen && openId) paintPanel(openId); else if (!leads.some(function (l) { return l.id === openId; })) closePanel();
          });
        }

        function paintTabs() {
          tabs.innerHTML = "";
          FILTERS.forEach(function (f) {
            var n = leads.filter(f[2]).length;
            if (f[0] === "archived" && !n && filter !== "archived") return;
            var b = el("button", "cu-tab" + (filter === f[0] ? " on" : ""));
            b.type = "button";
            b.appendChild(document.createTextNode(f[1]));
            b.appendChild(el("span", null, String(n)));
            b.addEventListener("click", function () { filter = f[0]; paintTabs(); paintList(); });
            tabs.appendChild(b);
          });
        }

        function rows() {
          var f = FILTERS.filter(function (x) { return x[0] === filter; })[0];
          return leads.filter(f[2]).filter(function (l) {
            if (!q) return true;
            return [l.name, l.email, l.phone, l.company, l.interest].join(" ").toLowerCase().indexOf(q) >= 0;
          }).sort(function (a, b) {
            var fa = nextFollow(a), fb = nextFollow(b);
            if (fa && fb) return new Date(fa.due) - new Date(fb.due);
            if (fa) return -1; if (fb) return 1;
            return new Date(lastTouch(b) || 0) - new Date(lastTouch(a) || 0);
          });
        }

        function paintList() {
          list.innerHTML = "";
          var rs = rows();
          if (!leads.length) {
            var e = el("div", "cu-empty");
            e.appendChild(el("b", null, "No customers yet"));
            e.appendChild(el("p", null, "When someone messages your website chat, calls, or you add them here, they show up in this list."));
            var b = el("button", "cu-add", "Add your first customer"); b.type = "button"; b.addEventListener("click", addModal);
            e.appendChild(b);
            list.appendChild(e);
            return;
          }
          if (!rs.length) {
            list.appendChild(el("p", "cu-none", q ? "Nobody matches “" + q + "”." : filter === "archived" ? "Nothing archived." : "Nobody here right now."));
            return;
          }
          rs.forEach(function (l) {
            var r = el("button", "cu-row" + (l.id === openId ? " on" : ""));
            r.type = "button";
            r.dataset.id = l.id;
            r.appendChild(avatar(l.name));
            var mid = el("span", "cu-mid");
            mid.appendChild(el("b", null, l.name));
            mid.appendChild(el("span", null, [l.interest, l.email || l.phone].filter(Boolean).join(" · ") || "No details yet"));
            r.appendChild(mid);
            var right = el("span", "cu-right");
            var nf = nextFollow(l);
            if (nf && !l.archived) {
              var dt = dueText(nf.due);
              right.appendChild(el("span", "cu-due" + (dt.late ? " late" : dt.now ? " now" : ""), dt.t));
            }
            right.appendChild(el("span", "cu-st s-" + l.status, LABEL[l.status] || l.status));
            r.appendChild(right);
            r.addEventListener("click", function () { paintPanel(l.id); });
            list.appendChild(r);
          });
        }

        function closePanel() {
          openId = null;
          wrap.classList.remove("open");
          panel.innerHTML = "";
          [].forEach.call(list.querySelectorAll(".cu-row.on"), function (x) { x.classList.remove("on"); });
        }

        function paintPanel(id) {
          var l = leads.filter(function (x) { return x.id === id; })[0];
          if (!l) return closePanel();
          openId = id;
          wrap.classList.add("open");
          [].forEach.call(list.querySelectorAll(".cu-row"), function (x) { x.classList.toggle("on", x.dataset.id === id); });
          panel.innerHTML = "";

          var top = el("div", "cu-p-top");
          top.appendChild(avatar(l.name));
          var nm = el("div", "cu-p-name");
          nm.appendChild(el("h2", null, l.name));
          nm.appendChild(el("span", null, (l.archived ? "Archived · " : "") + "Added " + ago(l.createdAt) + (l.source ? " from " + l.source : "")));
          top.appendChild(nm);
          var x = el("button", "cu-p-x", "×"); x.type = "button"; x.setAttribute("aria-label", "Close");
          x.addEventListener("click", closePanel);
          top.appendChild(x);
          panel.appendChild(top);

          // quick actions: only the ones that actually work for this person
          var qa = el("div", "cu-qa");
          if (l.phone) { var c = el("a", "cu-qb", "Call"); c.href = "tel:" + l.phone.replace(/\s/g, ""); qa.appendChild(c); var t = el("a", "cu-qb", "Text"); t.href = "sms:" + l.phone.replace(/\s/g, ""); qa.appendChild(t); }
          if (l.email) { var m = el("a", "cu-qb", "Email"); m.href = "mailto:" + l.email; qa.appendChild(m); }
          var ed = el("button", "cu-qb", "Edit"); ed.type = "button"; ed.addEventListener("click", function () { editModal(l); }); qa.appendChild(ed);
          panel.appendChild(qa);

          // details
          var dl = el("div", "cu-dl");
          [["Phone", l.phone], ["Email", l.email], ["Company", l.company], ["Looking for", l.interest], ["Worth", l.value != null ? "A$" + Number(l.value).toLocaleString() : ""]]
            .forEach(function (k) { if (!k[1]) return; var d = el("div"); d.appendChild(el("span", null, k[0])); d.appendChild(el("b", null, k[1])); dl.appendChild(d); });
          if (dl.children.length) panel.appendChild(dl);

          // stage
          panel.appendChild(el("h3", "cu-h", "Stage"));
          var st = el("div", "cu-stages");
          STAGES.forEach(function (s) {
            var b = el("button", "cu-stage" + (l.status === s[0] ? " on s-" + s[0] : ""), s[1]); b.type = "button";
            b.addEventListener("click", function () {
              if (l.status === s[0]) return;
              HL.post("/api/leads/" + l.id, { status: s[0] }, "PATCH").then(function () { HL.toast(l.name + " → " + s[1]); reload(true); }).catch(function (e) { HL.toast(e.message, true); });
            });
            st.appendChild(b);
          });
          panel.appendChild(st);

          // follow-ups
          panel.appendChild(el("h3", "cu-h", "Follow-ups"));
          var fl = el("div", "cu-fu");
          var open = (l.followUps || []).filter(function (f) { return !f.done; }).sort(function (a, b) { return new Date(a.due) - new Date(b.due); });
          if (!open.length) fl.appendChild(el("p", "cu-muted", "Nothing planned."));
          open.forEach(function (f) {
            var r = el("div", "cu-fu-row");
            var chk = el("button", "cu-chk"); chk.type = "button"; chk.setAttribute("aria-label", "Mark done");
            chk.addEventListener("click", function () {
              chk.classList.add("on");
              HL.post("/api/leads/" + l.id + "/followups/" + f.id, { done: true }, "PATCH").then(function () { HL.toast("Done"); reload(true); });
            });
            r.appendChild(chk);
            var dt = dueText(f.due);
            var tx = el("span", "cu-fu-t");
            tx.appendChild(el("b", null, f.note || "Follow up"));
            tx.appendChild(el("em", dt.late ? "late" : "", dt.t));
            r.appendChild(tx);
            fl.appendChild(r);
          });
          var ff = el("form", "cu-fu-add");
          var fNote = el("input"); fNote.placeholder = "Add a follow-up, e.g. Call about the quote";
          var fDate = el("input"); fDate.type = "date";
          var tm = new Date(Date.now() + 864e5); fDate.value = tm.toISOString().slice(0, 10);
          var fGo = el("button", null, "Add"); fGo.type = "submit";
          ff.appendChild(fNote); ff.appendChild(fDate); ff.appendChild(fGo);
          ff.addEventListener("submit", function (e) {
            e.preventDefault();
            if (!fDate.value) return;
            fGo.disabled = true;
            HL.post("/api/leads/" + l.id + "/followups", { note: fNote.value.trim() || "Follow up", due: fDate.value + "T09:00" })
              .then(function () { HL.toast("Follow-up added"); reload(true); })
              .catch(function (err) { fGo.disabled = false; HL.toast(err.message, true); });
          });
          fl.appendChild(ff);
          panel.appendChild(fl);

          // notes + history, newest first
          panel.appendChild(el("h3", "cu-h", "Notes"));
          var nf = el("form", "cu-note-add");
          var nIn = el("textarea"); nIn.rows = 2; nIn.placeholder = "Write a note";
          var nGo = el("button", null, "Save note"); nGo.type = "submit";
          nf.appendChild(nIn); nf.appendChild(nGo);
          nf.addEventListener("submit", function (e) {
            e.preventDefault();
            var v = nIn.value.trim(); if (!v) { nIn.focus(); return; }
            nGo.disabled = true;
            HL.post("/api/leads/" + l.id, { note: v }, "PATCH").then(function () { reload(true); }).catch(function (err) { nGo.disabled = false; HL.toast(err.message, true); });
          });
          panel.appendChild(nf);
          var feed = el("div", "cu-feed");
          var items = (l.notes || []).map(function (n) { return { at: n.at, t: n.text, by: n.by, note: true }; })
            .concat((l.history || []).filter(function (h) { return h.from; }).map(function (h) { return { at: h.at, t: "Moved to " + (LABEL[h.to] || h.to) }; }))
            .concat([{ at: l.createdAt, t: "Added" + (l.source ? " from " + l.source : "") }])
            .filter(function (x) { return x.at; })
            .sort(function (a, b) { return new Date(b.at) - new Date(a.at); });
          items.forEach(function (it) {
            var r = el("div", "cu-feed-i" + (it.note ? " note" : ""));
            r.appendChild(el("p", null, it.t));
            r.appendChild(el("span", null, ago(it.at) + (it.by && it.by !== "you" ? " · " + it.by : "")));
            feed.appendChild(r);
          });
          panel.appendChild(feed);

          // archive / delete
          var foot = el("div", "cu-foot");
          var ar = el("button", "cu-ghost", l.archived ? "Restore" : "Archive"); ar.type = "button";
          ar.addEventListener("click", function () {
            HL.post("/api/leads/" + l.id, { archived: !l.archived }, "PATCH").then(function () {
              HL.toast(l.archived ? l.name + " restored" : l.name + " archived");
              closePanel(); reload();
            }).catch(function (e) { HL.toast(e.message, true); });
          });
          foot.appendChild(ar);
          var del = el("button", "cu-ghost danger", "Delete"); del.type = "button";
          del.addEventListener("click", function () {
            if (!confirm("Delete " + l.name + " for good? This can't be undone. Archive hides them instead.")) return;
            HL.api("/api/leads/" + l.id, { method: "DELETE" }).then(function () { HL.toast("Deleted"); closePanel(); reload(); });
          });
          foot.appendChild(del);
          panel.appendChild(foot);
        }

        function form(l) {
          l = l || {};
          var b = el("div", "cu-form");
          var f = {};
          [["name", "Name", "Full name"], ["phone", "Phone", "04xx xxx xxx"], ["email", "Email", "name@example.com"], ["company", "Company", "Optional"], ["interest", "Looking for", "e.g. A quote for a new deck"], ["value", "Worth (A$)", "Optional"]]
            .forEach(function (k) {
              var i = HL.input(k[2], l[k[0]] != null ? String(l[k[0]]) : "");
              if (k[0] === "value") i.inputMode = "decimal";
              f[k[0]] = i;
              b.appendChild(HL.field(k[1], i));
            });
          return { body: b, f: f };
        }
        function payload(f) {
          var v = f.value.value.trim().replace(/[^\d.]/g, "");
          return { name: f.name.value.trim(), phone: f.phone.value.trim(), email: f.email.value.trim(), company: f.company.value.trim(), interest: f.interest.value.trim(), value: v ? Number(v) : null };
        }
        function addModal() {
          var x = form();
          HL.modal("Add customer", x.body, function () {
            var p = payload(x.f);
            if (!p.name) { HL.toast("Add their name", true); x.f.name.focus(); return true; }
            if (p.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)) { HL.toast("That email doesn't look right", true); return true; }
            p.source = "manual";
            return HL.post("/api/leads", p).then(function (rec) { HL.toast(p.name + " added"); filter = "all"; reload().then(function () { if (rec && rec.id) paintPanel(rec.id); }); });
          }, "Add");
          setTimeout(function () { x.f.name.focus(); }, 60);
        }
        function editModal(l) {
          var x = form(l);
          HL.modal("Edit " + l.name, x.body, function () {
            var p = payload(x.f);
            if (!p.name) { HL.toast("Add their name", true); return true; }
            return HL.post("/api/leads/" + l.id, p, "PATCH").then(function () { HL.toast("Saved"); reload(true); });
          }, "Save");
        }

        // a deep link like #/crm?id=lead_123 opens that person
        var want = (/[?&]id=([^&]+)/.exec(location.hash) || [])[1];
        paintTabs(); paintList();
        if (want) setTimeout(function () { paintPanel(decodeURIComponent(want)); }, 0);
        return root;
      });
    },
  };
})();
