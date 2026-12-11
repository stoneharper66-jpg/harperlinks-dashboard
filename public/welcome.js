/* After first-run setup: a welcome box over the dashboard (three short
   pages on what HarperLinks does), then an offer of a tutorial.

   The tutorial is Harper walking them round the real pages, pointing at
   each thing to press (HL.tour in assistant.js) and talking as she goes,
   so everything gets wired up: accounts, calendar, business details,
   website. Any teammate can start it again (open_page with
   start_tutorial, handled in assistant.js), and so can #/tutorial. */
(function () {
  if (!window.HL) return;
  var el = HL.el, esc = HL.esc;
  var QUICK = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var TEAM = [
    ["Riley", "Support", "bubble", "#EF4444"], ["Harper", "Bookings", "bean", "#3E7BEA"],
    ["Flynn", "Sales", "flame", "#F59E0B"], ["Sage", "Social", "sprout", "#22C55E"],
    ["Indi", "Website", "star", "#E84393"], ["Darcy", "Automations", "gem", "#8B5CF6"],
  ];
  function face(shape, col, cls) {
    return window.HLChars ? HLChars.svg(shape, col, cls || "hlw-face") : "";
  }
  var HARPER = function () { return face("bean", "#3E7BEA", "hlw-face"); };

  var PAGES = [
    { title: "Meet your AI team",
      body: function () {
        var row = '<div class="hlw-team">' + TEAM.map(function (t) {
          return '<div class="hlw-mate">' + face(t[2], t[3]) + "<b>" + t[0] + "</b><span>" + t[1] + "</span></div>";
        }).join("") + "</div>";
        return row + "<p>Six teammates, each with one job. They already know your business, and they work around the clock.</p>";
      } },
    { title: "What they do for you",
      body: function () {
        var jobs = [
          ["sprout", "#22C55E", "Post for you", "Sage writes and schedules your social posts."],
          ["flame", "#F59E0B", "Chase your leads", "Flynn follows up every enquiry, fast."],
          ["bean", "#3E7BEA", "Book your jobs", "Harper fills your calendar with no clashes."],
          ["bubble", "#EF4444", "Answer customers", "Riley replies day and night, in your voice."],
        ];
        return '<ul class="hlw-jobs">' + jobs.map(function (j) {
          return "<li>" + face(j[0], j[1], "hlw-jface") + "<div><b>" + j[2] + "</b><span>" + j[3] + "</span></div></li>";
        }).join("") + "</ul>";
      } },
    { title: "You stay in charge",
      body: function () {
        return '<ul class="hlw-jobs plain">' +
          "<li><i>1</i><div><b>Nothing big goes out without you</b><span>Posts and replies wait for your OK until you say otherwise.</span></div></li>" +
          "<li><i>2</i><div><b>Talk to them any time</b><span>Tap the little robot in the corner and just ask, like texting a person.</span></div></li>" +
          "<li><i>3</i><div><b>See everything they did</b><span>Home shows what your team did today, and what needs you.</span></div></li>" +
          "</ul>";
      } },
  ];

  var box = null;
  function close() {
    if (!box) return;
    var b = box; box = null;
    b.classList.remove("in");
    document.removeEventListener("keydown", onKey);
    setTimeout(function () { b.remove(); }, 300);
  }
  function onKey(e) { if (e.key === "Escape") { close(); goHome(); } }
  function goHome() { if ((location.hash || "") !== "#/overview") location.hash = "#/overview"; }

  function open() {
    if (box) return;
    box = el("div", "hlw");
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-label", "Welcome to HarperLinks");
    var cardEl = el("div", "hlw-card");
    box.appendChild(cardEl);
    document.body.appendChild(box);
    document.addEventListener("keydown", onKey);
    requestAnimationFrame(function () { box.classList.add("in"); });

    var at = 0, total = PAGES.length + 1;
    function show() {
      var last = at === PAGES.length;
      var dots = "";
      for (var i = 0; i < total; i++) dots += '<i class="' + (i === at ? "on" : "") + '"></i>';
      if (!last) {
        cardEl.innerHTML = '<div class="hlw-page"><h2>' + esc(PAGES[at].title) + "</h2>" + PAGES[at].body() + "</div>" +
          '<div class="hlw-foot"><div class="hlw-dots">' + dots + '</div><div class="hlw-btns">' +
          (at ? '<button type="button" class="hlw-btn ghost" data-a="back">Back</button>' : '<button type="button" class="hlw-btn ghost" data-a="skip">Skip</button>') +
          '<button type="button" class="hlw-btn" data-a="next">Next</button></div></div>';
      } else {
        cardEl.innerHTML = '<div class="hlw-page hlw-ask">' + HARPER() +
          "<h2>Want a quick tutorial?</h2><p>I'll walk you round and help you wire everything up: your accounts, your calendar and your details. About two minutes.</p></div>" +
          '<div class="hlw-foot"><div class="hlw-dots">' + dots + '</div><div class="hlw-btns">' +
          '<button type="button" class="hlw-btn ghost" data-a="no">No thanks</button>' +
          '<button type="button" class="hlw-btn" data-a="yes">Yes, show me</button></div></div>';
      }
      var pg = cardEl.querySelector(".hlw-page");
      if (!QUICK) { pg.classList.add("enter"); requestAnimationFrame(function () { pg.classList.remove("enter"); }); }
      var nb = cardEl.querySelector('[data-a="next"],[data-a="yes"]');
      if (nb) nb.focus();
    }
    cardEl.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-a]");
      if (!b) return;
      var a = b.getAttribute("data-a");
      if (a === "next") { at++; show(); }
      else if (a === "back") { at = Math.max(0, at - 1); show(); }
      else if (a === "skip") { at = PAGES.length; show(); }
      else if (a === "no") { close(); goHome(); }
      else if (a === "yes") { close(); setTimeout(startTutorial, 320); }
    });
    show();
  }

  /* ---------- the tutorial ----------
     A stop per page. Each one opens the page, then Harper points at the
     things to press there, talking as she goes. Labels are the real
     visible text on those pages (the tour finds them by text). */
  var STOPS = [
    { go: "#/integrations", steps: [
      { label: "Where your content goes", say: "This is where your accounts live. Press Connect on any you use. You approve on that platform's own screen, so I never see your password." },
      { label: "Google Calendar", say: "Connect your calendar here too. Then I can book jobs straight into it, with no double bookings." },
    ] },
    { go: "#/settings", steps: [
      { label: "Business name", say: "Your business details. Your whole team answers customers from these, so check they're right." },
      { label: "Save changes", say: "Changed anything? Press Save changes and we all learn it straight away." },
    ] },
    { go: "#/website", steps: [
      { label: "Link & learn", say: "Got a website? Paste it here and press Link & learn. No website? Indi can build you one in about a minute." },
    ] },
    { go: "#/overview", steps: [
      { label: "Home", say: "And this is Home. Every day it shows what your team did, and anything that needs you." },
    ] },
  ];
  var running = false;
  function startTutorial() {
    if (!HL.tour || running) return;
    running = true;
    var of = STOPS.reduce(function (n, s) { return n + s.steps.length; }, 0), at = 1;
    var who = { face: face("bean", "#3E7BEA", ""), name: "Harper" };
    function stop(i) {
      if (i >= STOPS.length) {
        running = false;
        if (HL.assistantSay) setTimeout(function () {
          HL.assistantSay("That's you all set up. Ask me anything, any time. And if you ever want this tour again, just say \"show me around\".");
        }, 500);
        return;
      }
      var st = STOPS[i];
      var here = (location.hash || "#/overview").split("?")[0];
      if (here !== st.go) location.hash = st.go;
      setTimeout(function () {
        HL.tour(st.steps, {
          who: who, count: { at: at, of: of },
          onDone: function () { at += st.steps.length; stop(i + 1); },
          onStop: function () { running = false; },
        });
      }, here === st.go ? 50 : 650);
    }
    stop(0);
  }

  HL.welcome = { open: open };
  HL.tutorial = { start: startTutorial };

  // #/tutorial starts it from anywhere (a link a teammate can give)
  window.addEventListener("hashchange", function () {
    if (location.hash === "#/tutorial") { history.replaceState(null, "", "#/overview"); startTutorial(); }
  });
})();
