/* Referrals (Dec 12): colourful, alive — the six teammates bounce on the
   link card the way they do on the sign-in page, soft colour drifts behind,
   three steps with their own teammate, and stats that count up.
   Loaded after settings-art.js (replaces its scene) and before people.js
   (which wraps it with the owner-only note). */
(function () {
  var HL = window.HL;
  if (!HL || !HL.pages) return;
  var TEAM = [["bubble", "#EF4444"], ["bean", "#3E7BEA"], ["flame", "#F59E0B"],
              ["sprout", "#22C55E"], ["star", "#E84393"], ["gem", "#8B5CF6"]];
  function face(k, c) { return window.HLChars ? HLChars.svg(k, c) : ""; }

  HL.pages.referrals = {
    title: "Referrals",
    render: function () {
      var root = HL.el("div", "rf2");

      // colour drifting behind everything
      var bg = HL.el("div", "rf2-bg");
      bg.innerHTML = "<i></i><i></i><i></i><i></i>";
      root.appendChild(bg);
      var dots = HL.el("div", "rf2-confetti");
      for (var d = 0; d < 18; d++) {
        var s = HL.el("i");
        s.style.cssText = "left:" + (4 + (d * 53) % 92) + "%;background:" + TEAM[d % 6][1] +
          ";animation-delay:" + (-d * 0.9).toFixed(1) + "s;animation-duration:" + (9 + (d % 5) * 2) + "s";
        dots.appendChild(s);
      }
      root.appendChild(dots);

      var head = HL.el("div", "rf2-head");
      head.appendChild(HL.el("span", "rf2-pill", "Give a month, get a month"));
      head.appendChild(HL.el("h2", null, "Bring a business. You both win."));
      head.appendChild(HL.el("p", null, "Share your link with another owner. When they join, you both get rewarded."));
      root.appendChild(head);

      // the card, with the team sitting on top
      var card = HL.el("div", "rf2-card");
      var team = HL.el("div", "rf2-team");
      TEAM.forEach(function (c) { var sp = HL.el("span"); sp.innerHTML = face(c[0], c[1]); team.appendChild(sp); });
      card.appendChild(team);
      card.appendChild(HL.el("span", "rf2-k", "Your link"));
      var row = HL.el("div", "rf2-row");
      var link = HL.el("div", "rf2-link");
      link.appendChild(HL.el("span", null, "harperlinks.com/r/"));
      link.appendChild(HL.el("b", null, "your-code"));
      row.appendChild(link);
      var copy = HL.el("button", "btn primary rf2-copy", "Copy link");
      copy.type = "button";
      copy.addEventListener("click", function () {
        HL.toast("Your personal link is nearly ready. We'll let you know.");
        copy.classList.remove("wiggle"); void copy.offsetWidth; copy.classList.add("wiggle");
      });
      row.appendChild(copy);
      card.appendChild(row);
      card.appendChild(HL.el("p", "rf2-note", "Coming soon. Rewards and personal links are being set up."));
      root.appendChild(card);

      // three steps
      var steps = HL.el("div", "rf2-steps");
      [["bubble", "#EF4444", "Share your link", "Send it to a business owner you know."],
       ["bean", "#3E7BEA", "They join", "They pick a plan and set up their team."],
       ["flame", "#F59E0B", "You both get rewarded", "Credit lands on both accounts."]].forEach(function (s, i) {
        var st = HL.el("div", "rf2-step");
        st.style.setProperty("--c", s[1]);
        st.style.animationDelay = (0.15 + i * 0.12) + "s";
        var f = HL.el("span", "rf2-sf");
        f.innerHTML = face(s[0], s[1]);
        f.style.animationDelay = (-i * 0.5) + "s";
        st.appendChild(f);
        st.appendChild(HL.el("em", null, String(i + 1)));
        st.appendChild(HL.el("b", null, s[2]));
        st.appendChild(HL.el("span", null, s[3]));
        steps.appendChild(st);
      });
      root.appendChild(steps);

      // stats
      var stats = HL.el("div", "rf2-stats");
      [["Invited", 0, "", "#E84393"], ["Joined", 0, "", "#22C55E"], ["Rewards", 0, "A$", "#8B5CF6"]].forEach(function (s, i) {
        var c = HL.el("div", "rf2-stat");
        c.style.setProperty("--c", s[3]);
        c.style.animationDelay = (0.45 + i * 0.1) + "s";
        var b = HL.el("b", null, s[2] + "0");
        c.appendChild(b);
        c.appendChild(HL.el("span", null, s[0]));
        stats.appendChild(c);
      });
      root.appendChild(stats);
      return root;
    },
  };
})();
