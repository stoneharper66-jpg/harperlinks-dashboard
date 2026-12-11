/* The Bot shop: ready-made specialists a business adds to its AI team.
   Catalogue and "added" state come from /api/bots (src/bots.js). Adding a
   bot is free; talking to it uses credits like any teammate. Faces are drawn
   straight on the card, never on a tile. */
(function () {
  "use strict";
  var el = function (t, c, x) { return HL.el(t, c, x); };
  var BASE = { social: "Sage", support: "Riley", receptionist: "Harper", sales: "Flynn", web: "Indi", manager: "Darcy" };

  function face(b, cls) {
    var f = el("span", cls || "bs-face");
    if (window.HLChars) f.innerHTML = HLChars.svg(b.shape, b.color);
    return f;
  }

  HL.pages.bots = {
    title: "Bot shop",
    render: function () {
      return HL.api("/api/bots").then(function (data) {
        var root = el("div", "bs");
        var state = { cat: "all", q: "" };

        /* head */
        var head = el("div", "bs-head");
        var hl = el("div", "bs-head-l");
        hl.appendChild(face({ shape: "robot", color: "#3E7BEA" }, "bs-head-face"));
        var ht = el("div");
        ht.appendChild(el("h1", "bs-title", "Bot shop"));
        ht.appendChild(el("p", "bs-sub", data.bots.length + " ready-made specialists from the HarperLinks team. Add one and it joins your AI team."));
        hl.appendChild(ht);
        head.appendChild(hl);
        root.appendChild(head);

        /* filters */
        var bar = el("div", "bs-bar");
        var chips = el("div", "bs-chips");
        [{ id: "all", name: "All" }].concat(data.categories).forEach(function (c) {
          var b = el("button", "bs-chip" + (c.id === "all" ? " on" : ""), c.name);
          b.type = "button";
          b.addEventListener("click", function () {
            state.cat = c.id;
            [].forEach.call(chips.children, function (x) { x.classList.toggle("on", x === b); });
            draw();
          });
          chips.appendChild(b);
        });
        bar.appendChild(chips);
        var search = el("label", "bs-search");
        search.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';
        var q = document.createElement("input");
        q.type = "search"; q.placeholder = "Search bots"; q.setAttribute("aria-label", "Search bots");
        q.addEventListener("input", function () { state.q = q.value.trim().toLowerCase(); draw(); });
        search.appendChild(q);
        bar.appendChild(search);
        root.appendChild(bar);

        var body = el("div", "bs-body");
        root.appendChild(body);

        function addBtn(b, small) {
          var btn = el("button", "bs-add" + (b.added ? " added" : "") + (small ? " sm" : ""), b.added ? "Chat" : "Add");
          btn.type = "button";
          btn.addEventListener("click", function (ev) {
            ev.stopPropagation();
            if (b.added) { chat(b); return; }
            toggle(b, btn);
          });
          return btn;
        }
        function toggle(b, btn, after) {
          if (btn) btn.disabled = true;
          var p = b.added ? HL.post("/api/bots/" + b.id, {}, "DELETE") : HL.post("/api/bots/" + b.id, {});
          return p.then(function (fresh) {
            data = fresh;
            var now = data.bots.find(function (x) { return x.id === b.id; });
            HL.toast(now.added ? now.name + " joined your team" : now.name + " removed");
            draw();
            if (after) after(now);
          }).catch(function (e) { if (btn) btn.disabled = false; HL.toast(e.message, true); });
        }
        function chat(b, text) {
          if (HL.chatWithBot) HL.chatWithBot(b, text || "");
        }

        function matches(b) {
          if (state.cat !== "all" && b.category !== state.cat) return false;
          if (!state.q) return true;
          return (b.name + " " + b.tagline + " " + b.description).toLowerCase().indexOf(state.q) >= 0;
        }

        function row(b) {
          var r = el("div", "bs-row");
          r.tabIndex = 0;
          r.appendChild(face(b));
          var t = el("div", "bs-row-t");
          var top = el("div", "bs-row-top");
          var nm = el("div");
          nm.appendChild(el("div", "bs-name", b.name));
          nm.appendChild(el("div", "bs-maker", "By " + b.maker + " · works with " + (BASE[b.base] || "your team")));
          top.appendChild(nm);
          top.appendChild(addBtn(b, true));
          t.appendChild(top);
          t.appendChild(el("p", "bs-desc", b.description));
          r.appendChild(t);
          r.addEventListener("click", function () { detail(b); });
          r.addEventListener("keydown", function (e) { if (e.key === "Enter") detail(b); });
          return r;
        }

        function featuredCard(b) {
          var c = el("div", "bs-feat");
          c.tabIndex = 0;
          c.style.setProperty("--bc", b.color);
          var art = el("div", "bs-feat-art");
          art.appendChild(face(b, "bs-feat-face"));
          c.appendChild(art);
          var foot = el("div", "bs-feat-foot");
          var nm = el("div");
          nm.appendChild(el("div", "bs-name", b.name));
          nm.appendChild(el("div", "bs-maker", b.tagline));
          foot.appendChild(nm);
          foot.appendChild(addBtn(b, true));
          c.appendChild(foot);
          c.addEventListener("click", function () { detail(b); });
          c.addEventListener("keydown", function (e) { if (e.key === "Enter") detail(b); });
          return c;
        }

        function section(title, count, list, cls) {
          var s = el("section", "bs-sec");
          var h = el("div", "bs-sec-h");
          var hh = el("h2", null, title);
          if (count != null) hh.appendChild(el("span", null, String(count)));
          h.appendChild(hh);
          s.appendChild(h);
          var g = el("div", cls || "bs-list");
          list.forEach(function (b) { g.appendChild(cls === "bs-feats" ? featuredCard(b) : row(b)); });
          s.appendChild(g);
          return s;
        }

        function draw() {
          body.innerHTML = "";
          var mine = data.bots.filter(function (b) { return b.added; });
          var filtering = state.cat !== "all" || state.q;
          if (mine.length && !filtering) body.appendChild(section("Your bots", mine.length, mine));
          if (!filtering) body.appendChild(section("Featured", null, data.bots.filter(function (b) { return b.featured; }), "bs-feats"));
          var any = false;
          data.categories.forEach(function (c) {
            var list = data.bots.filter(function (b) { return b.category === c.id && matches(b); });
            if (!list.length) return;
            any = true;
            body.appendChild(section(c.name, list.length, list));
          });
          if (!any) body.appendChild(el("div", "bs-empty", "No bots match “" + q.value + "”."));
          body.appendChild(el("p", "bs-note", "Adding a bot is free. Talking to one uses credits, the same as any teammate. Each bot works through one of your six teammates, so it follows that teammate's on/off switch and Assisted mode."));
        }

        function detail(b) {
          var shade = el("div", "bs-shade");
          var m = el("div", "bs-modal");
          m.setAttribute("role", "dialog"); m.setAttribute("aria-label", b.name);
          m.style.setProperty("--bc", b.color);
          function close() { shade.remove(); document.removeEventListener("keydown", esc); }
          function esc(e) { if (e.key === "Escape") close(); }
          document.addEventListener("keydown", esc);
          shade.addEventListener("click", function (e) { if (e.target === shade) close(); });
          var x = el("button", "bs-x", "Close"); x.type = "button"; x.addEventListener("click", close);
          m.appendChild(x);
          var art = el("div", "bs-modal-art"); art.appendChild(face(b, "bs-modal-face")); m.appendChild(art);
          m.appendChild(el("h2", "bs-modal-name", b.name));
          m.appendChild(el("div", "bs-maker", "By " + b.maker + " · " + (data.categories.find(function (c) { return c.id === b.category; }) || {}).name));
          m.appendChild(el("p", "bs-modal-tag", b.tagline));
          m.appendChild(el("p", "bs-modal-desc", b.description));
          m.appendChild(el("div", "bs-mini-h", "Try asking"));
          var tries = el("div", "bs-tries");
          (b.starters || []).forEach(function (s) {
            var t = el("button", "bs-try", s); t.type = "button";
            t.addEventListener("click", function () {
              if (b.added) { close(); chat(b, s); return; }
              toggle(b, null, function (now) { close(); chat(now, s); });
            });
            tries.appendChild(t);
          });
          m.appendChild(tries);
          m.appendChild(el("p", "bs-fine", "Works through " + (BASE[b.base] || "your team") + ", so it uses their tools and follows their on/off switch. Uses credits like any teammate."));
          var acts = el("div", "bs-modal-acts");
          var main = el("button", "bs-add big", b.added ? "Chat with " + b.name : "Add to my team");
          main.type = "button";
          main.addEventListener("click", function () {
            if (b.added) { close(); chat(b); return; }
            toggle(b, main, function (now) { close(); detail(now); });
          });
          acts.appendChild(main);
          if (b.added) {
            var rm = el("button", "bs-remove", "Remove");
            rm.type = "button";
            rm.addEventListener("click", function () { toggle(b, rm, function () { close(); }); });
            acts.appendChild(rm);
          }
          m.appendChild(acts);
          shade.appendChild(m);
          document.body.appendChild(shade);
          requestAnimationFrame(function () { shade.classList.add("in"); });
        }

        draw();
        return root;
      });
    },
  };
})();
