/* Team health — can each employee do its job, and is it doing it?
 *
 * This replaced the skill editor that was here. The editor worked, but
 * dragging abilities between staff is not something an owner does weekly,
 * and a page you visit twice should not be the one in the sidebar. The
 * question you DO ask weekly is the one above.
 *
 * Five checks per employee, all computed in src/health.js out of real
 * records — stored state, the working-hours calendar, the guard's ceiling
 * and the activity log. The browser renders them and works nothing out for
 * itself, so this page can't drift from what the server enforces.
 *
 * Every card is identical in size and always holds exactly five rows. That
 * is deliberate and it is why it looks like a board: with variable content
 * the cards were different heights and the tree stopped reading as a tree.
 */
(function () {
  "use strict";
  var HL = window.HL;

  /* Harper at the top — she's the one a customer meets first and the only
     one wearing the crown — then it splits 2 then 3. */
  var TREE = [
    ["receptionist"],
    ["manager", "social"],
    ["sales", "support", "web"],
  ];

  var TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4 4L19 7"/></svg>';
  var DASH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12"/></svg>';
  var BANG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7v6"/><path d="M12 16.5v.5"/></svg>';
  var MARK = { ok: TICK, info: DASH, bad: BANG };

  function byId(team, id) {
    return team.filter(function (t) { return t.id === id; })[0];
  }

  function buildHead(d) {
    var head = HL.el("div", "hx-head");
    var left = HL.el("div");
    left.appendChild(HL.el("h2", "", "Team health"));

    var s = d.summary;
    var line = s.needsYou
      ? s.needsYou + (s.needsYou === 1 ? " needs you." : " need you.")
      : "Nothing needs you.";
    line += " " + s.working + " of " + s.total + " did work this week.";
    left.appendChild(HL.el("p", "", line));
    head.appendChild(left);

    /* The headline number is checks that are plainly fine out of all of
       them. Not a percentage and not a grade — thirty real checks, and the
       cards below say which. */
    var score = HL.el("div", "hx-score" + (s.needsYou ? " warn" : ""));
    score.appendChild(HL.el("b", "", String(s.ok)));
    score.appendChild(HL.el("span", "", "of " + s.checks + " checks clear"));
    head.appendChild(score);
    return head;
  }

  function buildBranch(from, to) {
    var box = HL.el("div", "hx-branch");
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
      p.setAttribute("class", "hx-wire");
      svg.appendChild(p);
    }
    box.appendChild(svg);
    return box;
  }

  function buildCard(t) {
    var card = HL.el("article", "hx-card");
    card.dataset.state = t.state;

    var top = HL.el("div", "hx-who");
    var face = HL.el("span", "hx-face");
    face.innerHTML = HL.botFace(t.id);
    top.appendChild(face);
    var who = HL.el("div", "hx-who-t");
    who.appendChild(HL.el("b", "", t.name));
    who.appendChild(HL.el("span", "", t.role));
    top.appendChild(who);
    card.appendChild(top);

    var pill = HL.el("span", "hx-state", t.stateWord);
    top.appendChild(pill);

    /* The five checks. Always five rows, in the same order, on every card —
       which is what keeps the grid square and lets you read down a column. */
    var list = HL.el("ul", "hx-checks");
    t.checks.forEach(function (c) {
      var li = HL.el("li", "hx-check");
      li.dataset.tone = c.tone;
      var ic = HL.el("span", "hx-mark");
      ic.innerHTML = MARK[c.tone] || DASH;
      li.appendChild(ic);
      var txt = HL.el("span", "hx-check-t");
      txt.appendChild(HL.el("b", "", c.label));
      txt.appendChild(HL.el("span", "", c.detail));
      li.appendChild(txt);
      list.appendChild(li);
    });
    card.appendChild(list);

    /* One action, and only when there is genuinely something to do. A card
       with a Fix button that opens a page where nothing is wrong is worse
       than no button. */
    var foot = HL.el("div", "hx-foot");
    foot.appendChild(HL.el("span", "hx-tally", t.ok + "/" + t.total + " clear"));
    var go = HL.el("a", "hx-go" + (t.needsYou ? " hx-go-act" : ""));
    go.href = "#/employee?emp=" + t.id;
    go.textContent = t.needsYou ? "Fix →" : "Open →";
    foot.appendChild(go);
    card.appendChild(foot);
    return card;
  }

  HL.pages.health = {
    title: "Team health",
    render: function () {
      return HL.api("/api/team-health").then(function (d) {
        var root = HL.el("div", "hx");
        root.appendChild(buildHead(d));

        var tree = HL.el("section", "hx-tree");
        TREE.forEach(function (ids, i) {
          if (i) tree.appendChild(buildBranch(TREE[i - 1].length, ids.length));
          var row = HL.el("div", "hx-row");
          row.style.setProperty("--n", ids.length);
          ids.forEach(function (id) {
            var t = byId(d.team, id);
            if (t) row.appendChild(buildCard(t));
          });
          tree.appendChild(row);
        });
        root.appendChild(tree);

        /* What the checks mean, once, rather than a tooltip per row. */
        var key = HL.el("p", "hx-key");
        key.innerHTML =
          '<span data-tone="ok">' + TICK + "Fine</span>" +
          '<span data-tone="info">' + DASH + "True, and normal</span>" +
          '<span data-tone="bad">' + BANG + "Needs you</span>";
        root.appendChild(key);
        return root;
      });
    },
  };
})();
