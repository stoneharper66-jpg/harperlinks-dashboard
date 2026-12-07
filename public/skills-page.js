/* Skills — the editor for what each employee is actually allowed to do.
 *
 * Every chip on this page is a real tool out of src/tools.js. Dropping one on
 * an employee PATCHes their skill list, which is the same list the model is
 * handed on the next turn and the same list the router scores on when it
 * decides who picks up a job. There is nothing decorative here: if a chip
 * moves, behaviour moves.
 *
 * Two things the page has to be honest about, or it becomes a set of
 * controls that look functional and aren't:
 *
 *   1. Ten skills are granted to everyone and can't be removed. They're shown
 *      as a locked row rather than hidden, so "where did Read the knowledge
 *      base go?" has an answer on screen.
 *   2. Holding a skill is not the same as being allowed to use it. The guard
 *      caps each employee at their autonomy level, so a granted skill above
 *      that cap is refused at the moment of use. Those chips are marked, with
 *      the mode that would release them.
 *
 * Drag works, and so does click — drag-and-drop alone is unusable on a phone
 * and invisible to a keyboard, and this is a page a customer has to be able
 * to operate.
 */
(function () {
  "use strict";
  var HL = window.HL;

  /* The tree. Harper sits at the top because she's the one a customer meets
     first — the front desk is the business's face, and she's the only one
     wearing the crown. Below her it splits 2 then 3, which is the shape Stone
     asked for and happens to group sensibly: the two who make things, then
     the three who handle people and the site. */
  var TREE = [
    ["receptionist"],
    ["manager", "social"],
    ["sales", "support", "web"],
  ];

  var state = {
    employees: [],      // live rows from /api/employees
    cat: [],            // editable skills
    shared: [],         // the locked floor
    byKey: {},          // key -> skill
    picked: null,       // skill key "in hand" for click-to-place
    busy: {},           // employee id -> saving
  };

  function skill(key) { return state.byKey[key] || { key: key, label: key, level: "critical" }; }
  function emp(id) { return state.employees.filter(function (e) { return e.id === id; })[0]; }

  /* Does this employee's autonomy actually reach this skill? The server sends
     needsMode per skill (derived from guard.CEILING), so this is a comparison
     of two things the server computed, not a rule restated in the browser. */
  var MODE_RANK = { assisted: 0, supervised: 1, autonomous: 2 };
  function reaches(e, sk) {
    return (MODE_RANK[e.mode] || 0) >= (MODE_RANK[sk.needsMode] || 0);
  }

  /* ---------- saving ---------- */

  function save(id, tools, label) {
    var e = emp(id);
    var before = e.tools.slice();
    e.tools = tools;                       // optimistic: the page is the model
    state.busy[id] = true;
    paint();
    return HL.post("/api/employees/" + id, { tools: tools }, "PATCH")
      .then(function (row) {
        // trust the server's answer over ours — it cleaned and deduped
        e.tools = row.tools || [];
        e.toolsCustomised = !!row.toolsCustomised;
        if (label) HL.toast(label);
      })
      .catch(function (err) {
        e.tools = before;                  // put it back; nothing was saved
        HL.toast(err.message || "Couldn't save that.", true);
      })
      .then(function () { state.busy[id] = false; paint(); });
  }

  function grant(id, key) {
    var e = emp(id);
    if (!e || e.tools.indexOf(key) !== -1) return;
    save(id, e.tools.concat([key]), skill(key).label + " → " + e.name);
  }

  function revoke(id, key) {
    var e = emp(id);
    if (!e) return;
    save(id, e.tools.filter(function (k) { return k !== key; }),
      e.name + " no longer has " + skill(key).label.toLowerCase());
  }

  function resetOne(id) {
    var e = emp(id);
    state.busy[id] = true; paint();
    return HL.post("/api/employees/" + id, { tools: null }, "PATCH")
      .then(function (row) {
        e.tools = row.tools || [];
        e.toolsCustomised = false;
        HL.toast(e.name + " reset to their preset skills");
      })
      .catch(function (err) { HL.toast(err.message || "Couldn't reset.", true); })
      .then(function () { state.busy[id] = false; paint(); });
  }

  function resetAll() {
    var edited = state.employees.filter(function (e) { return e.toolsCustomised; });
    if (!edited.length) { HL.toast("Everyone is already on their preset skills."); return; }
    Promise.all(edited.map(function (e) {
      return HL.post("/api/employees/" + e.id, { tools: null }, "PATCH")
        .then(function (row) { e.tools = row.tools || []; e.toolsCustomised = false; });
    }))
      .then(function () { HL.toast("All " + edited.length + " reset to preset skills"); })
      .catch(function (err) { HL.toast(err.message || "Couldn't reset.", true); })
      .then(paint);
  }

  /* ---------- click-to-place ----------
     The drag path and this one end in the same grant(), so there is only one
     way for a skill to move however you moved it. */

  function pick(key) {
    state.picked = state.picked === key ? null : key;
    paint();
  }

  /* ---------- painting ---------- */

  var root = null;

  function paint() {
    if (!root) return;
    var scroll = root.parentElement ? root.parentElement.scrollTop : 0;
    root.innerHTML = "";
    root.appendChild(buildHead());
    root.appendChild(buildTree());
    root.appendChild(buildLibrary());
    if (root.parentElement) root.parentElement.scrollTop = scroll;
  }

  function buildHead() {
    var head = HL.el("div", "sx-head");
    var left = HL.el("div");
    left.appendChild(HL.el("h2", "", "Skills"));
    var edited = state.employees.filter(function (e) { return e.toolsCustomised; }).length;
    left.appendChild(HL.el("p", "", edited
      ? edited + " of " + state.employees.length + " changed from their presets. Drag a skill onto anyone, or click it then click them."
      : "Everyone is on their preset skills. Drag a skill onto anyone, or click it then click them."));
    head.appendChild(left);

    var reset = HL.el("button", "btn ghost", "Reset all to presets");
    reset.type = "button";
    reset.disabled = !edited;
    reset.addEventListener("click", resetAll);
    head.appendChild(reset);
    return head;
  }

  /* ---- the tree ---- */

  function buildTree() {
    var wrap = HL.el("section", "sx-tree");
    TREE.forEach(function (ids, i) {
      if (i) wrap.appendChild(buildBranch(TREE[i - 1].length, ids.length));
      var row = HL.el("div", "sx-row");
      row.style.setProperty("--n", ids.length);
      ids.forEach(function (id) {
        var e = emp(id);
        if (e) row.appendChild(buildCard(e, i === 0));
      });
      wrap.appendChild(row);
    });
    return wrap;
  }

  /* The connectors. Drawn as an SVG rather than borders because the lines
     have to fan from one point to N evenly spaced ones, and a border can't
     do a diagonal that lands in the right place at every width. */
  function buildBranch(from, to) {
    var box = HL.el("div", "sx-branch");
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 100 10");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("aria-hidden", "true");
    var at = function (n, i) { return ((i + 0.5) / n) * 100; };
    for (var t = 0; t < to; t++) {
      var src = at(from, Math.min(from - 1, Math.floor(t * from / to)));
      var dst = at(to, t);
      var p = document.createElementNS("http://www.w3.org/2000/svg", "path");
      p.setAttribute("d", "M" + src + " 0 C " + src + " 6, " + dst + " 4, " + dst + " 10");
      p.setAttribute("class", "sx-wire");
      svg.appendChild(p);
    }
    box.appendChild(svg);
    return box;
  }

  function buildCard(e, isRoot) {
    var card = HL.el("div", "sx-card" + (isRoot ? " root" : ""));
    card.dataset.emp = e.id;
    if (state.busy[e.id]) card.setAttribute("data-saving", "");

    /* ---- who ---- */
    var top = HL.el("div", "sx-who");
    var face = HL.el("span", "sx-face");
    face.innerHTML = HL.botFace(e.id);
    top.appendChild(face);
    var who = HL.el("div", "sx-who-t");
    who.appendChild(HL.el("b", "", e.name));
    who.appendChild(HL.el("span", "", e.role));
    top.appendChild(who);

    var mode = HL.el("span", "sx-mode", e.mode);
    mode.title = "Autonomy — how far this one may go on its own";
    top.appendChild(mode);
    card.appendChild(top);

    /* ---- the drop zone ---- */
    var zone = HL.el("div", "sx-zone");
    zone.setAttribute("role", "list");

    if (e.generalist) {
      // Darcy's preset is the whole toolbox. Saying so beats rendering 21
      // chips that all mean "yes".
      var note = HL.el("p", "sx-note",
        e.toolsCustomised
          ? "Edited. Darcy normally holds every skill as the fallback."
          : "Holds every skill. Darcy is the fallback for anything the others don't own.");
      zone.appendChild(note);
    }

    if (!e.generalist || e.toolsCustomised) {
      if (!e.tools.length) {
        zone.appendChild(HL.el("p", "sx-note", "No skills beyond the shared ones. Drop one here."));
      }
      e.tools.forEach(function (key) {
        zone.appendChild(buildAssigned(e, key));
      });
    }

    // drop target
    zone.addEventListener("dragover", function (ev) {
      if (!state.picked) return;
      ev.preventDefault();
      ev.dataTransfer.dropEffect = "copy";
      card.setAttribute("data-over", "");
    });
    zone.addEventListener("dragleave", function () { card.removeAttribute("data-over"); });
    zone.addEventListener("drop", function (ev) {
      ev.preventDefault();
      card.removeAttribute("data-over");
      var key = (ev.dataTransfer && ev.dataTransfer.getData("text/plain")) || state.picked;
      state.picked = null;
      if (key) grant(e.id, key);
    });
    // click-to-place: the other half of the same action
    card.addEventListener("click", function (ev) {
      if (!state.picked) return;
      if (ev.target.closest(".sx-x") || ev.target.closest("button[data-reset]")) return;
      var key = state.picked;
      state.picked = null;
      grant(e.id, key);
    });
    card.appendChild(zone);

    /* ---- footer ---- */
    var foot = HL.el("div", "sx-foot");
    var count = e.generalist && !e.toolsCustomised ? state.cat.length : e.tools.length;
    foot.appendChild(HL.el("span", "sx-count",
      count + (count === 1 ? " skill" : " skills") + (e.toolsCustomised ? " · edited" : "")));
    if (e.toolsCustomised) {
      var r = HL.el("button", "sx-reset", "Reset");
      r.type = "button";
      r.dataset.reset = "1";
      r.addEventListener("click", function (ev) { ev.stopPropagation(); resetOne(e.id); });
      foot.appendChild(r);
    }
    card.appendChild(foot);
    return card;
  }

  function buildAssigned(e, key) {
    var sk = skill(key);
    var chip = HL.el("span", "sx-chip on");
    chip.setAttribute("role", "listitem");
    chip.appendChild(HL.el("span", "sx-chip-l", sk.label));

    if (!reaches(e, sk)) {
      // Granted but out of reach. Saying which mode would release it turns a
      // dead end into an instruction.
      var warn = HL.el("span", "sx-warn", "needs " + sk.needsMode);
      warn.title = e.name + " is " + e.mode + ", so this is refused when it's actually used. "
        + "Set them to " + sk.needsMode + " on their own page to allow it.";
      chip.appendChild(warn);
    }

    var x = HL.el("button", "sx-x");
    x.type = "button";
    x.innerHTML = "&times;";
    x.setAttribute("aria-label", "Take " + sk.label + " away from " + e.name);
    x.addEventListener("click", function (ev) { ev.stopPropagation(); revoke(e.id, key); });
    chip.appendChild(x);
    return chip;
  }

  /* ---- the library ---- */

  function buildLibrary() {
    var sec = HL.el("section", "sx-lib");
    var h = HL.el("div", "sx-lib-h");
    var ht = HL.el("div");
    ht.appendChild(HL.el("h3", "", "Skills"));
    ht.appendChild(HL.el("p", "", state.cat.length + " available. Each one is a real thing the AI can do — "
      + "give it to someone and they can do it on the next job."));
    h.appendChild(ht);
    if (state.picked) {
      var cancel = HL.el("button", "btn ghost sm", "Cancel");
      cancel.type = "button";
      cancel.addEventListener("click", function () { state.picked = null; paint(); });
      h.appendChild(cancel);
    }
    sec.appendChild(h);

    if (state.picked) {
      sec.appendChild(HL.el("p", "sx-hint",
        "Holding " + skill(state.picked).label + " — now click whoever should have it."));
    }

    // grouped, in catalogue order so the groups stay in a deliberate sequence
    var order = [], groups = {};
    state.cat.forEach(function (s) {
      if (!groups[s.group]) { groups[s.group] = []; order.push(s.group); }
      groups[s.group].push(s);
    });
    order.forEach(function (name) {
      var g = HL.el("div", "sx-group");
      g.appendChild(HL.el("h4", "", name));
      var list = HL.el("div", "sx-grid");
      groups[name].forEach(function (s) { list.appendChild(buildLibChip(s)); });
      g.appendChild(list);
      sec.appendChild(g);
    });

    /* The locked floor, shown rather than hidden. */
    var floor = HL.el("div", "sx-group sx-floor");
    floor.appendChild(HL.el("h4", "", "Everyone has these"));
    floor.appendChild(HL.el("p", "sx-note",
      "The basics of being useful at all. None of them can change anything a customer sees, so they aren't removable."));
    var fl = HL.el("div", "sx-grid");
    state.shared.forEach(function (s) {
      var c = HL.el("span", "sx-chip locked");
      c.appendChild(HL.el("span", "sx-chip-l", s.label));
      fl.appendChild(c);
    });
    floor.appendChild(fl);
    sec.appendChild(floor);
    return sec;
  }

  function buildLibChip(s) {
    var chip = HL.el("button", "sx-chip lib" + (state.picked === s.key ? " picked" : ""));
    chip.type = "button";
    chip.draggable = true;
    chip.appendChild(HL.el("span", "sx-chip-l", s.label));

    // who already has it — the quickest read on the page
    var holders = state.employees.filter(function (e) {
      return !e.generalist && e.tools.indexOf(s.key) !== -1;
    });
    if (holders.length) {
      chip.appendChild(HL.el("span", "sx-held", holders.map(function (e) { return e.name; }).join(", ")));
    }
    if (s.level === "critical" || s.level === "act") {
      var dot = HL.el("span", "sx-lvl " + s.level);
      dot.title = s.level === "critical"
        ? "Does something that can't be undone — only an autonomous employee may run it"
        : "Acts in the real world — needs supervised or higher";
      chip.appendChild(dot);
    }

    chip.addEventListener("dragstart", function (ev) {
      state.picked = s.key;
      ev.dataTransfer.setData("text/plain", s.key);
      ev.dataTransfer.effectAllowed = "copy";
      document.body.setAttribute("data-sx-drag", "");
    });
    chip.addEventListener("dragend", function () {
      document.body.removeAttribute("data-sx-drag");
      state.picked = null;
      paint();
    });
    chip.addEventListener("click", function () { pick(s.key); });
    return chip;
  }

  /* ---------- the page ---------- */

  HL.pages.skills = {
    title: "Skills",
    render: function () {
      return Promise.all([
        HL.api("/api/employees"),
        HL.api("/api/skills"),
      ]).then(function (res) {
        state.employees = res[0] || [];
        state.cat = (res[1] && res[1].skills) || [];
        state.shared = (res[1] && res[1].shared) || [];
        state.byKey = {};
        state.cat.concat(state.shared).forEach(function (s) { state.byKey[s.key] = s; });
        state.picked = null;
        state.busy = {};

        root = HL.el("div", "sx");
        paint();
        return root;
      });
    },
  };
})();
